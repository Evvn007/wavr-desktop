import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type StartResult = { ok: boolean; status: number };
type Report = Record<string, unknown>;
const mock = vi.hoisted(() => ({
  windows: [] as { closed: boolean; report(message: Report): void }[],
  requests: [] as unknown[][],
  start: async (): Promise<StartResult> => ({ ok: true, status: 204 }),
  handlers: new Map<string, (event: object) => unknown>(),
}));

vi.mock('electron', () => ({
  BrowserWindow: class {
    closed = false;
    send: (event: object) => void = () => {};
    webContents = {
      id: 1,
      setAudioMuted() {},
      setBackgroundThrottling() {},
      setWindowOpenHandler() {},
      on: (name: string, run: (event: object) => void) => {
        if (name === 'console-message') this.send = run;
      },
      executeJavaScript: async () => null,
      getURL: () => 'https://open.spotify.com/preferences',
    };
    constructor() { mock.windows.push(this); }
    on() {}
    async loadURL() {}
    isDestroyed() { return this.closed; }
    destroy() { this.closed = true; }
    report(message: Report) { this.send({ message: '__WAVR_PLAY_COUNT__' + JSON.stringify(message) }); }
  },
  ipcMain: {
    on() {},
    handle: (name: string, cb: (event: object) => unknown) => mock.handlers.set(name, cb),
  },
  session: { defaultSession: { cookies: { get: async () => [{}] }, webRequest: { onBeforeRequest() {} } } },
}));
vi.mock('../../extension/lib/spotify', () => ({
  playOnDevice: (...args: unknown[]) => {
    mock.requests.push(args);
    return mock.start();
  },
}));
vi.mock('./configStore', () => ({ configGet: () => ({}), configSet() {} }));

const a = 'spotify:track:' + 'A'.repeat(22);
const b = 'spotify:track:' + 'B'.repeat(22);
const local = { uri: a, sourceVideoId: 'one', playing: true, positionMs: 0, durationMs: 200_000 };
const next = { ...local, uri: b, sourceVideoId: 'two' };
const state = { t: 'state', uri: a, active: true, buffering: false, paused: false, durationMs: 200_000 };
const refusal = (requestedAt = Date.now()) => ({
  t: 'licenceRefused', url: 'https://spclient.wg.spotify.com/widevine-license/v1/audio/license', requestedAt,
});
let player: typeof import('./spotifyPlayMirror');
const page = () => mock.windows.at(-1)!;
const snapshot = () => mock.handlers.get('wavr-spotify-mirror:state')!({}) as import('./spotifyPlayMirror').SpotifyMirrorSnapshot;
const ready = () => {
  page().report({ t: 'drm', ok: true });
  page().report({ t: 'ready', devices: true });
  page().report({ t: 'device', id: 'test-page' });
};

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
  vi.resetModules();
  mock.windows.length = 0;
  mock.requests.length = 0;
  mock.start = async () => ({ ok: true, status: 204 });
  player = await import('./spotifyPlayMirror');
  player.serveSpotifyPlayMirror(() => true);
  await player.mirrorTrack(local);
  ready();
});
afterEach(() => {
  player.disposeSpotifyPlayMirror();
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe('Spotify background player lifecycle', () => {
  it('stops on a licence denial before landing, even if a different song starts', async () => {
    await vi.advanceTimersByTimeAsync(410);
    expect(mock.requests[0]?.[1]).toBe(a);
    expect(mock.requests[0]?.[3]).toBeNull();
    page().report({ ...state, uri: b });
    page().report(refusal());
    expect(page().closed).toBe(true);
    expect(snapshot().failure).toBe('licence');
    expect(snapshot().failedPageUri).toBe(b);
    expect(snapshot().reason).toContain('403');
    expect(snapshot().landed).toBe(false);
    page().report(state);
    await player.mirrorTrack({ ...local, playing: false });
    await player.mirrorTrack({ ...local, positionMs: 12_000 });
    await vi.advanceTimersByTimeAsync(65_000);
    expect(mock.requests.length).toBe(1);
    expect(mock.windows.length).toBe(1);
    expect(snapshot().status).toBe('error');
    expect(player.spotifyMirrorCardActive()).toBe(false);
  });

  it('withdraws the Spotify match immediately on a stray, and closes only the offending page', async () => {
    await vi.advanceTimersByTimeAsync(410);
    page().report(state);
    expect(snapshot().status).toBe('counting');
    expect(player.spotifyMirrorCardActive({ videoId: 'two' })).toBe(false);
    expect(player.spotifyMirrorCardActive({ videoId: 'one' })).toBe(true);
    page().report({ ...state, uri: b });
    expect(snapshot().landed).toBe(false);
    expect(snapshot().status).toBe('loading');
    await vi.advanceTimersByTimeAsync(1_001);
    expect(snapshot().failure).toBe('wrong-track');
    const old = page();
    await player.mirrorTrack(next);
    ready();
    await vi.advanceTimersByTimeAsync(410);
    old.report(refusal());
    page().report({ ...state, uri: b });
    expect(snapshot().status).toBe('counting');
    expect(snapshot().failure).toBeNull();
  });

  it('allows transient state changes and ignores an unrelated prefetch denial during healthy playback', async () => {
    await vi.advanceTimersByTimeAsync(410);
    page().report({ ...state, uri: b });
    await vi.advanceTimersByTimeAsync(600);
    page().report(state);
    page().report(refusal());
    await vi.advanceTimersByTimeAsync(7_000);
    expect(snapshot().status).toBe('counting');
    page().report({ ...state, buffering: true });
    expect(player.spotifyMirrorCardActive()).toBe(false);
    page().report({ ...state, active: null });
    expect(snapshot().landed).toBe(false);
    page().report({ ...state, active: false, uri: b });
    await vi.advanceTimersByTimeAsync(1_001);
    expect(page().closed).toBe(false);
    expect(player.spotifyMirrorCardActive()).toBe(false);
  });

  it('separates a command refusal from a licence refusal', async () => {
    mock.start = async () => ({ ok: false, status: 403 });
    await vi.advanceTimersByTimeAsync(410);
    expect(snapshot().failure).toBe('control');
    expect(snapshot().lastError).toContain('remote playback');
    expect(snapshot().landed).toBe(false);
  });

  it('drops a superseded response and an earlier licence request after a skip', async () => {
    let finish!: (result: StartResult) => void;
    mock.start = () => new Promise((resolve) => { finish = resolve; });
    await vi.advanceTimersByTimeAsync(410);
    const old = refusal();
    mock.start = async () => ({ ok: true, status: 204 });
    await player.mirrorTrack(next);
    await vi.advanceTimersByTimeAsync(410);
    page().report(old);
    finish({ ok: false, status: 403 });
    await vi.advanceTimersByTimeAsync(10);
    page().report({ ...state, uri: b });
    expect(snapshot().uri).toBe(b);
    expect(snapshot().lastError).toBeNull();
    expect(snapshot().status).toBe('counting');
  });
});
