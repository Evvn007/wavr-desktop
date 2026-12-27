import { execFile } from 'node:child_process';
import { createServer, type Server, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { TrayPlaybackAction } from './tray';

export interface UsbCompanionDevice {
  serial: string;
  model: string;
}

export const COMPANION_PORT = 4848;

const ALLOWED_ACTIONS = new Set<TrayPlaybackAction>([
  'togglePlay',
  'previous',
  'next',
  'toggleShuffle',
  'cycleRepeat',
  'toggleMute',
  'toggleLike',
]);

let server: Server | null = null;
let watcherTimer: ReturnType<typeof setInterval> | null = null;
let activeDevice: UsbCompanionDevice | null = null;
const clients = new Set<ServerResponse>();
let lastPayload: Record<string, unknown> = { hasTrack: false, playing: false };

export function currentUsbDevice(): UsbCompanionDevice | null {
  return activeDevice;
}

function parseAdbDevices(stdout: string): UsbCompanionDevice | null {
  for (const raw of stdout.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('List of devices')) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 2 || parts[1] !== 'device') continue;
    const serial = parts[0]!;
    const modelMatch = /\bmodel:([^\s]+)/.exec(line);
    const model = modelMatch ? modelMatch[1]!.replaceAll('_', ' ') : 'Android Phone';
    return { serial, model };
  }
  return null;
}

export function startUsbDeviceWatcher(onChange: (device: UsbCompanionDevice | null) => void): void {
  if (watcherTimer) return;
  const poll = () => {
    execFile('adb', ['devices', '-l'], { timeout: 2200, windowsHide: true }, (err, stdout) => {
      if (err) {
        if (activeDevice !== null) {
          activeDevice = null;
          onChange(null);
        }
        return;
      }
      const next = parseAdbDevices(String(stdout ?? ''));
      const changed = (next?.serial ?? null) !== (activeDevice?.serial ?? null);
      if (changed) {
        activeDevice = next;
        onChange(next);
      }
    });
  };
  poll();
  watcherTimer = setInterval(poll, 3000);
}

export function launchCompanionOnDevice(serial: string): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    if (!serial.trim()) return resolve({ ok: false, error: 'Missing device serial' });
    execFile('adb', ['-s', serial, 'reverse', `tcp:${COMPANION_PORT}`, `tcp:${COMPANION_PORT}`], { timeout: 4000, windowsHide: true }, (revErr) => {
      if (revErr) return resolve({ ok: false, error: revErr.message });
      execFile(
        'adb',
        ['-s', serial, 'shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', `http://127.0.0.1:${COMPANION_PORT}`],
        { timeout: 4000, windowsHide: true },
        (launchErr) => {
          if (launchErr) return resolve({ ok: false, error: launchErr.message });
          resolve({ ok: true });
        },
      );
    });
  });
}

function broadcast(payload: Record<string, unknown>): void {
  lastPayload = payload;
  if (!clients.size) return;
  const line = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of [...clients]) {
    try {
      res.write(line);
    } catch {
      clients.delete(res);
    }
  }
}

export function pushCompanionState(payload: Record<string, unknown>): void {
  broadcast(payload);
}

export function startCompanionServer(opts: {
  getState: () => Record<string, unknown>;
  onAction: (action: TrayPlaybackAction) => void;
  onSeek: (fraction: number) => void;
}): void {
  if (server) return;
  const htmlPath = join(__dirname, 'companion.html');
  lastPayload = opts.getState();

  const srv = createServer(async (req, res) => {
    const url = req.url ?? '/';
    res.setHeader('Cache-Control', 'no-store');

    if (req.method === 'GET' && (url === '/' || url.startsWith('/?'))) {
      try {
        const html = await readFile(htmlPath, 'utf8');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
      } catch {
        res.writeHead(500);
        res.end('companion.html missing');
      }
      return;
    }

    if (req.method === 'GET' && url === '/state') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(opts.getState()));
      return;
    }

    if (req.method === 'GET' && url === '/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write(`data: ${JSON.stringify(opts.getState() ?? lastPayload)}\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }

    if (req.method === 'POST' && url === '/action') {
      let body = '';
      req.on('data', (chunk) => {
        if (body.length < 1024) body += String(chunk);
      });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}') as { action?: unknown };
          if (typeof parsed.action === 'string' && ALLOWED_ACTIONS.has(parsed.action as TrayPlaybackAction)) {
            opts.onAction(parsed.action as TrayPlaybackAction);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end('{"ok":true}');
            return;
          }
        } catch {
          // fall through
        }
        res.writeHead(400);
        res.end('{"ok":false}');
      });
      return;
    }

    if (req.method === 'POST' && url === '/seek') {
      let body = '';
      req.on('data', (chunk) => {
        if (body.length < 1024) body += String(chunk);
      });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}') as { fraction?: unknown };
          if (typeof parsed.fraction === 'number' && Number.isFinite(parsed.fraction)) {
            opts.onSeek(Math.min(1, Math.max(0, parsed.fraction)));
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end('{"ok":true}');
            return;
          }
        } catch {
          // fall through
        }
        res.writeHead(400);
        res.end('{"ok":false}');
      });
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  });

  srv.on('error', (err) => {
    console.warn('wavr: companion server unavailable:', err.message);
  });

  srv.listen(COMPANION_PORT, '127.0.0.1', () => {
    console.log(`wavr: USB companion display ready at http://127.0.0.1:${COMPANION_PORT}`);
  });

  server = srv;
}

export function stopCompanionServer(): void {
  if (watcherTimer) {
    clearInterval(watcherTimer);
    watcherTimer = null;
  }
  for (const res of clients) {
    try { res.end(); } catch {}
  }
  clients.clear();
  if (server) {
    server.close();
    server = null;
  }
}
