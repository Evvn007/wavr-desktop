/**
 * Spotishit PageAdFilter + page-filter.txt (ported from
 * obeliskbots/spotishit, AGPL-3.0; original rules adapted from Revera
 * bridge/page-filter.txt, GPL-3.0).
 *
 * Scoped strictly to the hidden Spotify Web Player webContentsId so the
 * main wavr window is never affected:
 * - [interface] rules are always declined (hidden page never draws UI);
 *   `.css` stylesheets are answered with an empty stylesheet via redirect
 *   to `data:text/css,` so Spotify's chunks never stall on failed CSS.
 * - [trackers] rules are declined while "Leave out advertisements" is on.
 * - [ad-servers] rules are declined only outside an ad window (20 s
 *   around any queued/playing ad) and until an ad stalls for 75 s
 *   (passThrough), so an already-scheduled ad never hangs playback.
 */

export interface FilterRule {
  host: string;
  path: string | null;
}

export interface FilterRules {
  interfaceParts: FilterRule[];
  trackers: FilterRule[];
  adServers: FilterRule[];
}

export type FilterKind = 'none' | 'interface' | 'tracker' | 'ad-server';

export const PAGE_AD_FILTER_AD_WINDOW_MS = 20_000;
export const PAGE_AD_FILTER_STALL_MS = 75_000;

export const PAGE_FILTER_TEXT = `
[interface]
encore.scdn.co/fonts/
open.spotifycdn.com/cdn/images/
cdn.cookielaw.org
geolocation.onetrust.com
gstatic.com/cv/js/sender/
ingest.sentry.io

[trackers]
googletagmanager.com
google-analytics.com
fastly-insights.com
spotifycdn.com/cdn/js/retargeting-pixels.

[ad-servers]
pubads.g.doubleclick.net
securepubads.g.doubleclick.net
googleads.g.doubleclick.net
pagead2.googlesyndication.com
imasdk.googleapis.com
2mdn.net
adxcel.com
amillionads.com
scorecardresearch.com
`;

function matchesRule(rule: FilterRule, urlHost: string, urlPath: string): boolean {
  return (
    (urlHost === rule.host || urlHost.endsWith(`.${rule.host}`)) &&
    (rule.path === null || urlPath.startsWith(rule.path))
  );
}

export function parsePageFilterRules(text: string): FilterRules {
  const interfaceParts: FilterRule[] = [];
  const trackers: FilterRule[] = [];
  const adServers: FilterRule[] = [];
  let into: FilterRule[] | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split('#')[0]?.trim() ?? '';
    if (!line) continue;
    if (line.startsWith('[') && line.endsWith(']')) {
      into =
        line === '[interface]'
          ? interfaceParts
          : line === '[trackers]'
            ? trackers
            : line === '[ad-servers]'
              ? adServers
              : null;
      continue;
    }
    if (!into) continue;
    const slash = line.indexOf('/');
    into.push(
      slash < 0
        ? { host: line.toLowerCase(), path: null }
        : { host: line.slice(0, slash).toLowerCase(), path: line.slice(slash) },
    );
  }
  return { interfaceParts, trackers, adServers };
}

export function isFilterStylesheet(url: string): boolean {
  const base = url.split('?')[0]?.split('#')[0] ?? '';
  return base.endsWith('.css');
}

export function classifyFilterUrl(rules: FilterRules, url: string): FilterKind {
  const schemeIdx = url.indexOf('://');
  if (schemeIdx < 0) return 'none';
  const rest = url.slice(schemeIdx + 3);
  if (!rest) return 'none';
  const authorityEnd = rest.search(/[/?#]/);
  const authority = authorityEnd < 0 ? rest : rest.slice(0, authorityEnd);
  const atIdx = authority.lastIndexOf('@');
  const hostPort = atIdx < 0 ? authority : authority.slice(atIdx + 1);
  const colonIdx = hostPort.indexOf(':');
  const host = (colonIdx < 0 ? hostPort : hostPort.slice(0, colonIdx)).toLowerCase();
  const pathRaw = authorityEnd < 0 ? '/' : rest.slice(authorityEnd).split('?')[0]?.split('#')[0] ?? '/';
  const path = pathRaw || '/';
  if (rules.interfaceParts.some((r) => matchesRule(r, host, path))) return 'interface';
  if (rules.trackers.some((r) => matchesRule(r, host, path))) return 'tracker';
  if (rules.adServers.some((r) => matchesRule(r, host, path))) return 'ad-server';
  return 'none';
}

export class PageAdFilter {
  private adsQueued = false;
  private adPlayingSince = 0;
  private adWindowUntil = 0;
  public passThrough = false;

  constructor(private readonly rules: FilterRules = parsePageFilterRules(PAGE_FILTER_TEXT)) {}

  noteQueue(queued: boolean, nowMs: number): void {
    this.adsQueued = queued;
    if (queued) this.adWindowUntil = Math.max(this.adWindowUntil, nowMs + PAGE_AD_FILTER_AD_WINDOW_MS);
  }

  noteItem(playing: boolean, nowMs: number): boolean {
    if (playing) {
      if (this.adPlayingSince === 0) this.adPlayingSince = nowMs;
      this.adWindowUntil = Math.max(this.adWindowUntil, nowMs + PAGE_AD_FILTER_AD_WINDOW_MS);
      if (!this.passThrough && nowMs - this.adPlayingSince >= PAGE_AD_FILTER_STALL_MS) {
        this.passThrough = true;
        return true;
      }
    } else if (this.adPlayingSince !== 0) {
      this.adPlayingSince = 0;
      this.adWindowUntil = Math.max(this.adWindowUntil, nowMs + PAGE_AD_FILTER_AD_WINDOW_MS);
    }
    return false;
  }

  inAdWindow(nowMs: number): boolean {
    return this.adsQueued || this.adPlayingSince !== 0 || nowMs < this.adWindowUntil;
  }

  declines(url: string, nowMs: number, leaveOutAds: boolean): boolean {
    switch (classifyFilterUrl(this.rules, url)) {
      case 'interface':
        return true;
      case 'tracker':
        return leaveOutAds;
      case 'ad-server':
        return leaveOutAds && !this.passThrough && !this.inAdWindow(nowMs);
      case 'none':
        return false;
    }
  }

  reset(): void {
    this.adsQueued = false;
    this.adPlayingSince = 0;
    this.adWindowUntil = 0;
    this.passThrough = false;
  }
}
