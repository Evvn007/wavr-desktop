import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  BrowserWindow: class {},
  ipcMain: { on: () => {}, handle: () => {} },
  session: { defaultSession: { cookies: { get: async () => [] } } },
}));
vi.mock('../../extension/lib/spotify', () => ({
  playOnDevice: async () => ({ ok: true, status: 204, attempts: 1, deviceSeen: true }),
}));
vi.mock('./configStore', () => ({
  configGet: () => ({}),
  configSet: () => {},
}));

const { observedProgress, currentLicenceRequest, shouldPauseStray, aheadOfLocal, buildMirrorList, consoleMessageText, drmRetryDue, isLanded, isSpotifyCardActive, landWaitExpired, licenceRefused, mayControl, mirrorEnabledFromConfig, notLandedReason, NO_WIDEVINE_REASON, pagePositionAt, pageStateStale, parseSpotifyTrackUri, PAUSE_SCRIPT, playsOnAfterStop, rateLimitRetryMs, reassertBudget, refusedRetryMs, restarted, RESUME_SCRIPT, shouldAlign, startRefusalReason, stopsAtEnd, stopsBeforeStart, trackIdOfUri, untilStop, wentOnByItself, yieldedRetryDue } =
  await import('./spotifyPlayMirror');
const { PLAY_COUNT_CONSOLE_PREFIX, spotifyPlayMirrorPageScript } = await import('./spotifyPlayMirrorPage');

const ID = '4uLU6hMCjMI75M1A2tKUQC';
const URI = `spotify:track:${ID}`;

describe('parseSpotifyTrackUri', () => {
  it('accepts a full track URI', () => {
    expect(parseSpotifyTrackUri(URI)).toBe(URI);
  });

  it('accepts a pending Spotify row videoId', () => {
    expect(parseSpotifyTrackUri(`spotify:${ID}`)).toBe(URI);
  });

  it('accepts an open.spotify.com track link', () => {
    expect(parseSpotifyTrackUri(`https://open.spotify.com/track/${ID}?si=abc`)).toBe(URI);
  });

  it('refuses anything that is not a track', () => {
    expect(parseSpotifyTrackUri(null)).toBeNull();
    expect(parseSpotifyTrackUri('')).toBeNull();
    expect(parseSpotifyTrackUri('dQw4w9WgXcQ')).toBeNull();
    expect(parseSpotifyTrackUri(`spotify:album:${ID}`)).toBeNull();
    expect(parseSpotifyTrackUri(`https://open.spotify.com/playlist/${ID}`)).toBeNull();
    expect(parseSpotifyTrackUri('spotify:track:short')).toBeNull();
  });
});

describe('trackIdOfUri', () => {
  it('extracts the id', () => {
    expect(trackIdOfUri(URI)).toBe(ID);
    expect(trackIdOfUri('spotify:track:nope')).toBeNull();
  });
});

describe('pagePositionAt', () => {
  const page = { positionMs: 10_000, timestampMs: 1_000, paused: false, buffering: false, durationMs: 200_000 };

  it('extrapolates the anchored position while playing', () => {
    expect(pagePositionAt(page, 6_000)).toBe(15_000);
  });

  it('does not extrapolate while paused or buffering', () => {
    expect(pagePositionAt({ ...page, paused: true }, 6_000)).toBe(10_000);
    expect(pagePositionAt({ ...page, buffering: true }, 6_000)).toBe(10_000);
  });

  it('caps at the duration and reports no media as -1', () => {
    expect(pagePositionAt(page, 999_000)).toBe(200_000);
    expect(pagePositionAt({ ...page, positionMs: -1 }, 6_000)).toBe(-1);
  });
});

describe('shouldAlign', () => {
  it('leaves the landing offset alone', () => {
    // Page landed 5 s behind and plays at the same speed: not drift.
    expect(shouldAlign(15_000, 20_000, 5_000, 60_000)).toBe(false);
  });

  it('aligns divergence beyond the offset, past the interval', () => {
    expect(shouldAlign(10_000, 20_000, 5_000, 60_000)).toBe(true);
    expect(shouldAlign(10_000, 20_000, 5_000, 5_000)).toBe(false);
  });
});

describe('wentOnByItself / isLanded', () => {
  it('pauses a page playing another track', () => {
    expect(wentOnByItself('spotify:track:other', URI, false, false)).toBe(true);
    expect(wentOnByItself(URI, URI, false, false)).toBe(false);
    expect(wentOnByItself('spotify:ad:1', URI, true, false)).toBe(false);
    expect(wentOnByItself('spotify:track:other', URI, false, true)).toBe(false);
  });

  it('lands only on the right track, playing, on an active device', () => {
    expect(isLanded(URI, URI, false, true)).toBe(true);
    expect(isLanded(URI, URI, false, null)).toBe(true);
    expect(isLanded(URI, URI, false, false)).toBe(false);
    expect(isLanded(URI, URI, true, true)).toBe(false);
    expect(isLanded(null, URI, false, true)).toBe(false);
  });
});

describe('landWaitExpired', () => {
  it('gives up a start that never lands, after the deadline', () => {
    expect(landWaitExpired(1_000, 30_000, false)).toBe(false);
    expect(landWaitExpired(1_000, 62_000, false)).toBe(true);
  });

  it('never expires while an ad is playing or before waiting starts', () => {
    expect(landWaitExpired(1_000, 999_000, true)).toBe(false);
    expect(landWaitExpired(0, 999_000, false)).toBe(false);
  });
});

describe('spotifyPlayMirrorPageScript', () => {
  it('bakes in the device name and short-ads flag and parses', () => {
    const script = spotifyPlayMirrorPageScript('Web Player (Chrome)', true);
    expect(script).toContain('var DEVICE_NAME = "Web Player (Chrome)";');
    expect(script).toContain('var shortAds = true;');
    expect(script).toContain(PLAY_COUNT_CONSOLE_PREFIX);
    expect(script).not.toContain('__DEVICE_NAME_JSON__');
    expect(script).toContain('com.widevine.alpha');
    expect(script).toContain('skipAd');
    expect(script).toContain('probeDrm');
    expect(script).toContain('"drm"');
    expect(() => new Function(script)).not.toThrow();
  });
});

describe('consoleMessageText', () => {
  it('reads the current Electron event-object shape', () => {
    expect(consoleMessageText([{ message: '__WAVR_PLAY_COUNT__{"t":"ready"}' }])).toBe(
      '__WAVR_PLAY_COUNT__{"t":"ready"}',
    );
  });

  it('still reads the old positional shape', () => {
    expect(consoleMessageText([{}, 'info', 'hello', 1, ''])).toBe('hello');
  });

  it('answers null when neither shape carries a message', () => {
    expect(consoleMessageText([{}])).toBeNull();
    expect(consoleMessageText([])).toBeNull();
  });
});

describe('notLandedReason', () => {
  const base = {
    enabled: true,
    status: 'loading' as const,
    landed: false,
    wantUri: URI,
    drmSupported: null,
    pageError: null,
    hasWindow: true,
    shellLoading: false,
    pageReady: true,
    deviceRegistered: true,
    pageHasDevices: true,
    ad: false,
    pageUri: null,
    pagePaused: null,
    pageActive: null,
    lastStartStatus: null,
    starts: 0,
  };

  it('names missing Widevine first: no retry can fix it', () => {
    expect(notLandedReason({ ...base, drmSupported: false, pageReady: false })).toBe(NO_WIDEVINE_REASON);
  });

  it('walks the start path: shell, services, device, refusal, paused page', () => {
    expect(notLandedReason({ ...base, shellLoading: true })).toContain('shell');
    expect(notLandedReason({ ...base, pageReady: false })).toContain('services not found');
    expect(notLandedReason({ ...base, deviceRegistered: false })).toContain('not registered');
    expect(notLandedReason({ ...base, deviceRegistered: false, pageHasDevices: false })).toContain(
      'ConnectDevicesAPI',
    );
    expect(notLandedReason({ ...base, lastStartStatus: 403, starts: 1 })).toContain('HTTP 403');
    expect(notLandedReason({ ...base, pageUri: URI, pagePaused: true, starts: 1 })).toContain('stays paused');
    expect(notLandedReason({ ...base, pageUri: URI, pagePaused: false, pageActive: false })).toContain(
      'not the active one',
    );
  });

  it('is null once landed', () => {
    expect(notLandedReason({ ...base, landed: true, status: 'counting' })).toBeNull();
  });
});

describe('drmRetryDue', () => {
  it('always re-probes on the next track, so one failed probe is not permanent', () => {
    expect(drmRetryDue(1_000, 2_000, true)).toBe(true);
  });

  it('waits out the cooldown on the same track', () => {
    expect(drmRetryDue(1_000, 2_000, false)).toBe(false);
    expect(drmRetryDue(1_000, 32_000, false)).toBe(true);
    expect(drmRetryDue(0, 2_000, false)).toBe(true);
  });
});

describe('startRefusalReason', () => {
  it('classifies the refusals the mirror logs', () => {
    expect(startRefusalReason(401)).toContain('sign in');
    expect(startRefusalReason(403)).toContain('pressing play in the page');
    expect(startRefusalReason(404)).toContain('does not know the page device yet');
    expect(startRefusalReason(429)).toContain('rate-limited');
    expect(startRefusalReason(503)).toContain('server error');
  });

  it('names a missing sp_key once the start path is otherwise ready', () => {
    const base = {
      enabled: true,
      status: 'loading' as const,
      landed: false,
      wantUri: URI,
      drmSupported: true,
      pageError: null,
      hasWindow: true,
      shellLoading: false,
      pageReady: true,
      deviceRegistered: true,
      pageHasDevices: true,
      ad: false,
      pageUri: null,
      pagePaused: null,
      pageActive: null,
      lastStartStatus: null,
      starts: 0,
    };
    expect(notLandedReason({ ...base, spKeyPresent: false })).toContain('sp_key is missing');
    expect(notLandedReason({ ...base, spKeyPresent: true })).not.toContain('sp_key');
  });
});

describe('refusedRetryMs', () => {
  it('Spotishit: refused start retries in 2s, a 429 Retry-After clamped to 1-8s', () => {
    expect(refusedRetryMs(undefined)).toBe(2_000);
    expect(refusedRetryMs(0)).toBe(2_000);
    expect(refusedRetryMs(500)).toBe(1_000);
    expect(refusedRetryMs(3_000)).toBe(3_000);
    expect(refusedRetryMs(60_000)).toBe(8_000);
  });

  it('names a paused ad as the reason', () => {
    const base = {
      enabled: true, status: 'loading' as const, landed: false, wantUri: URI,
      drmSupported: true, pageError: null, hasWindow: true, shellLoading: false,
      pageReady: true, deviceRegistered: true, pageHasDevices: true,
      ad: true, adPaused: true, pageUri: 'spotify:ad:1', pagePaused: true,
      pageActive: true, lastStartStatus: null, starts: 1,
    };
    expect(notLandedReason(base)).toContain('ad is paused');
  });
});


describe('mayControl / reassertBudget (Spotishit + phone takeover recovery)', () => {
  it('page controls are left out only while another device is known active', () => {
    expect(mayControl(true)).toBe(true);
    expect(mayControl(null)).toBe(true);
    expect(mayControl(false)).toBe(false);
  });

  it('reclaims a takeover every 10 s, never yielding the slot for good', () => {
    expect(reassertBudget(0, 0, 100_000)).toBe(1);
    expect(reassertBudget(1, 100_000, 105_000)).toBeNull();
    expect(reassertBudget(1, 100_000, 110_000)).toBe(2);
    // No per-track cap: the 4th, 10th reclaim still fires after the gap.
    expect(reassertBudget(3, 100_000, 110_000)).toBe(4);
    expect(reassertBudget(9, 100_000, 130_000)).toBe(10);
  });

  it('mirror defaults on when unset; only an explicit off is off', () => {
    expect(mirrorEnabledFromConfig(undefined)).toBe(true);
    expect(mirrorEnabledFromConfig(true)).toBe(true);
    expect(mirrorEnabledFromConfig(false)).toBe(false);
  });

  it('page script fresh-reads active and guards controls with here()', () => {
    const script = spotifyPlayMirrorPageScript('Web Player (Chrome)', true);
    expect(script).toContain('function refresh(force)');
    expect(script).toContain('left out: another device is active');
    expect(script).toContain('here("pause"');
    expect(script).toContain('here("seek"');
    expect(() => new Function(script)).not.toThrow();
  });
});

describe('pageStateStale / rateLimitRetryMs / yieldedRetryDue (keepalive)', () => {
  it('stale only after two missed forced heartbeats + margin; never-reported is not stale', () => {
    expect(pageStateStale(0, 999_000)).toBe(false);
    expect(pageStateStale(100_000, 125_000)).toBe(false);
    expect(pageStateStale(100_000, 125_001)).toBe(true);
  });

  it('429 waits escalate 8/16/32/60 on the unchanged Spotishit clamp', () => {
    expect(rateLimitRetryMs(60_000, 1)).toBe(8_000);
    expect(rateLimitRetryMs(60_000, 2)).toBe(16_000);
    expect(rateLimitRetryMs(60_000, 3)).toBe(32_000);
    expect(rateLimitRetryMs(60_000, 4)).toBe(60_000);
    expect(rateLimitRetryMs(60_000, 9)).toBe(60_000);
    expect(rateLimitRetryMs(undefined, 1)).toBe(2_000);
    expect(rateLimitRetryMs(undefined, 3)).toBe(8_000);
    expect(refusedRetryMs(60_000)).toBe(8_000);
  });

  it('yielded retry is due for went-on, stall and paused pages, not only inactive', () => {
    expect(yieldedRetryDue({ uri: 'spotify:track:other', paused: false, active: true }, URI)).toBe(true);
    expect(yieldedRetryDue({ uri: URI, paused: false, active: false }, URI)).toBe(true);
    expect(yieldedRetryDue({ uri: URI, paused: true, active: true }, URI)).toBe(true);
    expect(yieldedRetryDue({ uri: URI, paused: true, active: null }, URI)).toBe(true);
    expect(yieldedRetryDue({ uri: null, paused: true, active: null }, URI)).toBe(true);
    expect(yieldedRetryDue({ uri: URI, paused: false, active: true }, URI)).toBe(false);
    expect(yieldedRetryDue({ uri: URI, paused: false, active: null }, URI)).toBe(false);
  });

  it('page script spoofs focus, swallows pagehide/freeze, sequences readActive', () => {
    const script = spotifyPlayMirrorPageScript('Web Player (Chrome)', true);
    expect(script).toContain('hasFocus');
    expect(script).toContain('"pagehide"');
    expect(script).toContain('"freeze"');
    expect(script).toContain('activeSeq');
    expect(script).toContain('expireStaleActive');
    expect(script).toContain('__wavrQuietMedia');
    expect(script).not.toContain('Math.min(Number(v) || 0, INAUDIBLE)');
    expect(() => new Function(script)).not.toThrow();
  });

  it('host DOM scripts never store asked-muted=true', () => {
    expect(PAUSE_SCRIPT).not.toContain('muted');
    expect(RESUME_SCRIPT).toContain('m.muted = false');
    expect(RESUME_SCRIPT).not.toContain('m.muted = true');
    expect(() => new Function(PAUSE_SCRIPT)).not.toThrow();
    expect(() => new Function(RESUME_SCRIPT)).not.toThrow();
  });
});

describe('isSpotifyCardActive (a fact about the active device, not the card choice)', () => {
  const active = {
    enabled: true,
    landed: true,
    wantPlaying: true,
    wantUri: URI,
    pageUri: URI,
    pagePaused: false,
    pageAd: false,
    pageActive: true,
    pageStale: false,
  };
  it('is up only while the page really plays wavr\'s track as the active device', () => {
    expect(isSpotifyCardActive(active)).toBe(true);
    expect(isSpotifyCardActive({ ...active, pageActive: null })).toBe(true);
    expect(isSpotifyCardActive({ ...active, landed: false })).toBe(false);
    expect(isSpotifyCardActive({ ...active, pagePaused: true })).toBe(false);
    expect(isSpotifyCardActive({ ...active, pageActive: false })).toBe(false);
    expect(isSpotifyCardActive({ ...active, pageUri: 'spotify:track:other' })).toBe(false);
    expect(isSpotifyCardActive({ ...active, pageAd: true })).toBe(false);
    expect(isSpotifyCardActive({ ...active, pageStale: true })).toBe(false);
    expect(isSpotifyCardActive({ ...active, wantPlaying: false })).toBe(false);
  });
  it('only the explicit counting switch takes it down', () => {
    expect(isSpotifyCardActive({ ...active, enabled: false })).toBe(false);
  });
});

describe('Spotishit PlayCountRules parity', () => {
  const NEXT = 'spotify:track:1111111111111111111111';
  const LEFT = 'spotify:track:2222222222222222222222';

  it('stopsAtEnd pauses when Spotify next is unknown or differs, unless repeating one song', () => {
    expect(stopsAtEnd(null, NEXT, false)).toBe(true);
    expect(stopsAtEnd(LEFT, NEXT, false)).toBe(true);
    expect(stopsAtEnd(NEXT, NEXT, false)).toBe(false);
    expect(stopsAtEnd(null, NEXT, true)).toBe(false);
  });

  it('untilStop accounts for stopBeforeEndMs and playback rate', () => {
    expect(untilStop(190_000, 200_000, 1)).toBe(8_800);
    expect(untilStop(190_000, 200_000, 2)).toBe(4_400);
    expect(untilStop(199_500, 200_000, 1)).toBe(0);
  });

  it('aheadOfLocal lets the page stay on wavr\'s exact next song near the end', () => {
    expect(aheadOfLocal(NEXT, NEXT, 5_000)).toBe(true);
    expect(aheadOfLocal(NEXT, NEXT, 12_000)).toBe(false);
    expect(aheadOfLocal(LEFT, NEXT, 5_000)).toBe(false);
    expect(aheadOfLocal(NEXT, null, 5_000)).toBe(false);
  });

  it('stopsBeforeStart pauses a stray third track but leaves the previous song alone', () => {
    expect(stopsBeforeStart('spotify:track:other', URI, LEFT, false, false)).toBe(true);
    expect(stopsBeforeStart(LEFT, URI, LEFT, false, false)).toBe(false);
    expect(stopsBeforeStart(URI, URI, LEFT, false, false)).toBe(false);
  });

  it('playsOnAfterStop resumes when seeking back inside the track', () => {
    expect(playsOnAfterStop(120_000, 200_000)).toBe(true);
    expect(playsOnAfterStop(190_000, 200_000)).toBe(false);
  });

  it('restarted detects repeat-one wrap at the end of a track', () => {
    expect(restarted(197_000, 200_000, 500, 1_000)).toBe(true);
    expect(restarted(60_000, 200_000, 500, 1_000)).toBe(false);
    expect(restarted(197_000, 200_000, 198_000, 1_000)).toBe(false);
  });

  it('licenceRefused matches only HTTP 403 on Widevine licence endpoint', () => {
    expect(licenceRefused('https://spclient.wg.spotify.com/widevine-license/v1/audio/license?x=1', 403)).toBe(true);
    expect(licenceRefused('https://spclient.wg.spotify.com/widevine-license/v1/audio/license', 500)).toBe(false);
    expect(licenceRefused('https://api.spotify.com/v1/me/player', 403)).toBe(false);
  });

  it('page script includes Spotishit unrendered, video-codec, queue, licence, rate, shuffle, and repeat hooks', () => {
    const script = spotifyPlayMirrorPageScript('Web Player (Chrome)', true);
    expect(script).toContain('display:none!important');
    expect(script).toContain('VIDEO_CODEC');
    expect(script).toContain('watchQueue');
    expect(script).toContain('licenceRefused');
    expect(script).toContain('musicRate');
    expect(script).toContain('setShuffle');
    expect(script).toContain('setRepeat');
  });

  it('buildMirrorList slices 25 before / 75 after, filters invalid URIs, and preserves album/playlist context', () => {
    const makeUri = (n: number) => `spotify:track:${String(n).padStart(22, '0')}`;
    const queue = Array.from({ length: 120 }, (_, i) => makeUri(i));
    const current = makeUri(40);
    const list = buildMirrorList(current, queue, 40, 'spotify:album:1234567890123456789012');
    expect(list).not.toBeNull();
    expect(list!.contextUri).toBe('spotify:album:1234567890123456789012');
    expect(list!.index).toBe(25);
    expect(list!.tracks.length).toBe(101);
    expect(list!.tracks[0]).toBe(makeUri(15));
    expect(list!.tracks[25]).toBe(current);
    expect(list!.tracks[100]).toBe(makeUri(115));

    // Falls back to track URI when context is not an album or playlist.
    const fallback = buildMirrorList(URI, ['invalid', URI, NEXT], 1, 'spotify:artist:1234567890123456789012');
    expect(fallback).toEqual({ contextUri: URI, tracks: [URI, NEXT], index: 0 });

    // Returns null when there are no valid surrounding tracks.
    expect(buildMirrorList(URI, [URI], 0)).toBeNull();
    expect(buildMirrorList(URI, [URI, 'bad'], 0)).toBeNull();
  });
});



it('only pauses stray playback on the active Wavr device', () => {
  const state = { uri: 'spotify:track:wrong', active: true, paused: false, ad: false };
  expect(shouldPauseStray(state, URI, true, false)).toBe(true);
  expect(shouldPauseStray(state, null, true, false)).toBe(true);
  expect(shouldPauseStray(state, state.uri, true, false)).toBe(false);
  expect(shouldPauseStray(state, state.uri, true, true)).toBe(true);
  expect(shouldPauseStray(state, null, false, false)).toBe(false);
  for (const change of [{ active: false }, { active: null }, { paused: true }, { ad: true }]) {
    expect(shouldPauseStray({ ...state, ...change }, URI, true, true)).toBe(false);
  }
});

it('attributes a licence status to the selection active at request time', () => {
  expect(currentLicenceRequest(100, 101)).toBe(false);
  expect(currentLicenceRequest(105, 101)).toBe(true);
  expect(currentLicenceRequest(101, 101)).toBe(true);
  expect(currentLicenceRequest(undefined, 101)).toBe(false);
  expect(currentLicenceRequest(101, 0)).toBe(false);
});

it('requires observed, active, advancing samples for the selected song', () => {
  const a = { uri: URI, active: true, paused: false, ad: false, buffering: false,
    positionMs: 1000, timestampMs: 1000, durationMs: 180000 };
  const b = { ...a, positionMs: 4000, timestampMs: 4000 };
  expect(observedProgress(a, b, URI)).toBe(true);
  expect(observedProgress(null, b, URI)).toBe(false);
  for (const patch of [{ active: null }, { active: false }, { ad: true }, { paused: true },
    { buffering: true }, { uri: null }, { positionMs: 1000 }, { positionMs: 60000 }]) {
    expect(observedProgress(a, { ...b, ...patch }, URI)).toBe(false);
  }
});
