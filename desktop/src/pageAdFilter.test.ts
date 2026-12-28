import { describe, expect, it } from 'vitest';
import {
  classifyFilterUrl,
  isFilterStylesheet,
  PAGE_AD_FILTER_AD_WINDOW_MS,
  PAGE_AD_FILTER_STALL_MS,
  PAGE_FILTER_TEXT,
  PageAdFilter,
  parsePageFilterRules,
} from './pageAdFilter';
import { spclientPlayBody } from '../../extension/lib/spotify';

describe('PageAdFilter', () => {
  const rules = parsePageFilterRules(PAGE_FILTER_TEXT);

  it('parses [interface], [trackers], and [ad-servers] rules and classifies URLs', () => {
    expect(rules.interfaceParts.length).toBeGreaterThan(0);
    expect(rules.trackers.length).toBeGreaterThan(0);
    expect(rules.adServers.length).toBeGreaterThan(0);

    expect(classifyFilterUrl(rules, 'https://encore.scdn.co/fonts/Circular.woff2')).toBe('interface');
    expect(classifyFilterUrl(rules, 'https://sub.cdn.cookielaw.org/script.js')).toBe('interface');
    expect(classifyFilterUrl(rules, 'https://www.googletagmanager.com/gtm.js')).toBe('tracker');
    expect(classifyFilterUrl(rules, 'https://spotifycdn.com/cdn/js/retargeting-pixels.abc.js')).toBe('tracker');
    expect(classifyFilterUrl(rules, 'https://pubads.g.doubleclick.net/gampad/ads')).toBe('ad-server');
    expect(classifyFilterUrl(rules, 'https://open.spotify.com/api/player')).toBe('none');
  });

  it('identifies stylesheets ignoring query and hash', () => {
    expect(isFilterStylesheet('https://open.spotifycdn.com/cdn/build/app.css?v=1#top')).toBe(true);
    expect(isFilterStylesheet('https://open.spotifycdn.com/cdn/build/app.js?file=a.css')).toBe(false);
  });

  it('always declines interface, gates trackers on leaveOutAds, and gates ad-servers on ad window and 75s stall', () => {
    const filter = new PageAdFilter(rules);
    const ifaceUrl = 'https://ingest.sentry.io/api/1/envelope/';
    const trackerUrl = 'https://www.google-analytics.com/collect';
    const adUrl = 'https://pubads.g.doubleclick.net/gampad/ads';

    // Interface is always declined regardless of leaveOutAds.
    expect(filter.declines(ifaceUrl, 1_000, false)).toBe(true);
    expect(filter.declines(ifaceUrl, 1_000, true)).toBe(true);

    // Trackers respect leaveOutAds only.
    expect(filter.declines(trackerUrl, 1_000, false)).toBe(false);
    expect(filter.declines(trackerUrl, 1_000, true)).toBe(true);

    // Ad servers are declined outside an ad window when leaveOutAds is on.
    expect(filter.declines(adUrl, 1_000, true)).toBe(true);
    expect(filter.declines(adUrl, 1_000, false)).toBe(false);

    // Queued ad opens a 20s ad window.
    filter.noteQueue(true, 10_000);
    expect(filter.declines(adUrl, 15_000, true)).toBe(false);
    filter.noteQueue(false, 15_000);
    expect(filter.declines(adUrl, 10_000 + PAGE_AD_FILTER_AD_WINDOW_MS - 1, true)).toBe(false);
    expect(filter.declines(adUrl, 10_000 + PAGE_AD_FILTER_AD_WINDOW_MS, true)).toBe(true);

    // Playing ad opens window, and after 75s flips passThrough permanently until reset().
    expect(filter.noteItem(true, 50_000)).toBe(false);
    expect(filter.declines(adUrl, 60_000, true)).toBe(false);
    expect(filter.noteItem(true, 50_000 + PAGE_AD_FILTER_STALL_MS)).toBe(true);
    expect(filter.passThrough).toBe(true);
    expect(filter.noteItem(false, 130_000)).toBe(false);
    expect(filter.declines(adUrl, 200_000, true)).toBe(false);

    filter.reset();
    expect(filter.passThrough).toBe(false);
    expect(filter.declines(adUrl, 200_000, true)).toBe(true);
  });
});

describe('spclientPlayBody', () => {
  const U1 = 'spotify:track:1111111111111111111111';
  const U2 = 'spotify:track:2222222222222222222222';
  const U3 = 'spotify:track:3333333333333333333333';

  it('builds a single-track play command when no list is provided', () => {
    const parsed = JSON.parse(spclientPlayBody(U2, 5_000)) as { command: Record<string, any> };
    expect(parsed.command.context).toEqual({ uri: U2, url: `context://${U2}`, metadata: {} });
    expect(parsed.command.options.skip_to).toEqual({ track_uri: U2 });
    expect(parsed.command.options.seek_to).toBe(5_000);
    expect(parsed.command.options.player_options_override).toEqual({});
  });

  it('builds a MirrorPlayList pages command with player_options_override', () => {
    const parsed = JSON.parse(
      spclientPlayBody(
        U2,
        1_000,
        { contextUri: 'spotify:playlist:1234567890123456789012', tracks: [U1, U2, U3], index: 1 },
        { shuffle: true, repeat: 2 },
      ),
    ) as { command: Record<string, any> };

    expect(parsed.command.context).toEqual({
      uri: 'spotify:playlist:1234567890123456789012',
      metadata: {},
      pages: [{ tracks: [{ uri: U1 }, { uri: U2 }, { uri: U3 }] }],
    });
    expect(parsed.command.options.skip_to).toEqual({ page_index: 0, track_index: 1, track_uri: U2 });
    expect(parsed.command.options.seek_to).toBeUndefined();
    expect(parsed.command.options.player_options_override).toEqual({
      shuffling_context: true,
      repeating_context: false,
      repeating_track: true,
    });
  });
});
