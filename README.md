<div align="center">

<img src="assets/logo.svg" alt="wavr" width="148" />

# wavr

**Feel every frequency.**

<br />

[![Latest Release](https://img.shields.io/github/v/release/flamex111/wavr-desktop?style=for-the-badge&color=09090b&labelColor=18181b&label=Release)](https://github.com/flamex111/wavr-desktop/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/flamex111/wavr-desktop/total?style=for-the-badge&color=09090b&labelColor=18181b&label=Downloads)](https://github.com/flamex111/wavr-desktop/releases)
[![Android](https://img.shields.io/badge/Android-wavr-09090b?style=for-the-badge&labelColor=18181b)](https://github.com/flamex111/wavr/releases/latest)
[![Discord](https://img.shields.io/badge/Discord-Join-09090b?style=for-the-badge&labelColor=18181b)](https://discord.gg/s6CJGhwfEP)

</div>

<br />

## Features

✦ **Spotify catalogue** &nbsp;Home, Search, and Library synced directly from your Spotify account. No YouTube login required.

✦ **Play count sync** &nbsp;Listens count on Spotify through the quiet background player.

✦ **Lossless audio** &nbsp;High fidelity playback with addon support, including Monochrome.

✦ **Animated covers** &nbsp;Apple Music animated artwork first, with Spotify Canvas fallback.

✦ **Synced lyrics** &nbsp;Classic, Cinema, Code, Aurora, Chat, Dispatch, and Celestial star trail modes.

✦ **AutoMix and Karaoke** &nbsp;Beat matched DJ transitions and vocal models downloaded on first use inside Settings → Playback.

✦ **Glass desktop UI** &nbsp;Opaque frosted surfaces tinted by the active album cover, with a subtle Winter northern lights theme.

✦ **Mini player** &nbsp;Floating, movable, and hideable while music keeps playing.

✦ **Discord presence** &nbsp;Live listening card with album artwork.

✦ **Stats and Replay** &nbsp;Track your listening history inside the app.

✦ **In app updates** &nbsp;New builds download and install directly over the current version.

<br />

## Download

Grab the latest Windows installer (`.exe` or `.msi`) from [Releases](https://github.com/flamex111/wavr-desktop/releases/latest).

✦ Unsigned build, so Windows SmartScreen may show a prompt on first launch. Click **More info → Run anyway**.

✦ Updates arrive inside the app with no uninstall needed.

✦ macOS (`.dmg`) and Linux (`.AppImage` / `.deb`) release workflows are prepared in `.github/workflows/desktop-release.yml`. Official builds are currently Windows only until those assets are published.

<br />

## Build from source

Requires **Node 22+** and **pnpm**.

```bash
pnpm install
pnpm --dir app typecheck
pnpm --dir desktop typecheck
```

Windows installers are built through the **Build wavr for Windows** GitHub Actions workflow. Cross platform bundles run through **Desktop release installers** on published releases.

<br />

## Credits

✦ [flamex111](https://github.com/flamex111) · Creator & Developer

✦ [ftgamer2](https://github.com/ftgamer2) · Contributor

<br />

## Licence

Released under **GPL 3.0**. See [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md) for open source credits.
