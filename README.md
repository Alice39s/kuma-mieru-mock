# kuma-mieru-mock

Deterministic hourly mock Uptime Kuma status pages and public APIs built with Hono and published to GitHub Pages.

Aligned with `louislam/uptime-kuma` **v2.5.13** (`949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05`), while preserving legacy v1 / early-v2 compatibility fields (`googleAnalyticsId`, single `incident`, and `{monitorId}_720`).

Live base URL: `https://alice39s.github.io/kuma-mieru-mock`

## Endpoints

| Path                                         | Upstream Reference                                                                                                                                                        |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/status`, `/status-page`, `/status/:pageId` | [`status-page-router.js#L16-L37`](https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/routers/status-page-router.js#L16-L37)     |
| `/status/:pageId/rss`                        | [`status-page-router.js#L22-L26`](https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/routers/status-page-router.js#L22-L26)     |
| `/api/status-page/:pageId`                   | [`status-page-router.js#L39-L60`](https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/routers/status-page-router.js#L39-L60)     |
| `/api/status-page/heartbeat/:pageId`         | [`status-page-router.js#L64-L110`](https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/routers/status-page-router.js#L64-L110)   |
| `/api/status-page/:pageId/manifest.json`     | [`status-page-router.js#L113-L143`](https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/routers/status-page-router.js#L113-L143) |
| `/api/status-page/:pageId/incident-history`  | [`status-page-router.js#L145-L168`](https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/routers/status-page-router.js#L145-L168) |
| `/api/status-page/:pageId/badge`             | [`status-page-router.js#L170-L255`](https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/routers/status-page-router.js#L170-L255) |
| `/api/health`                                | Mock runtime metadata                                                                                                                                                     |
| `/icon.svg`                                  | Shared icon served from `public/icon.svg`                                                                                                                                 |

All timestamps are generated in `UTC+0` (`YYYY-MM-DD HH:mm:ss`).

## Compatibility Notes

- `config` includes 2.5.13 fields (`autoRefreshInterval`, `analyticsId`, `analyticsScriptUrl`, `analyticsType`, `showOnlyLastHeartbeat`, `rssTitle`) from [`status_page.js#L467-L486`](https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/model/status_page.js#L467-L486) alongside legacy `googleAnalyticsId`.
- Main payload `incidents` only includes pinned active incidents ([`status_page.js#L314-L323`](https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/model/status_page.js#L314-L323)); resolved history is served via `incident-history` ([`status_page.js#L517-L554`](https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/model/status_page.js#L517-L554)). Legacy `incident` is populated when an active incident exists.
- Main payload `maintenanceList` only includes active `under-maintenance` entries ([`status_page.js#L563-L580`](https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/model/status_page.js#L563-L580)).
- `heartbeatList` contains 100 one-minute entries (`LIMIT 100`); `uptimeList` includes both `{monitorId}_24` and legacy `{monitorId}_720`.
- HTML embeds `<script id="preload-data" data-json="{}">window.preloadData = ...;</script>` plus `og:*` and `manifest` tags ([`status_page.js#L160-L212`](https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/model/status_page.js#L160-L212)).

## Local Commands

```bash
bun install
bun run dev         # start local Hono server on http://localhost:3882
bun run validate    # verify all Hono routes and payload shapes
bun run build       # render Hono routes into dist/ for GitHub Pages
bun run check       # oxlint --type-aware --type-check
bun run lint:fix    # oxlint --fix && oxfmt
```

## Using with Kuma Mieru

```bash
UPTIME_KUMA_URLS=https://alice39s.github.io/kuma-mieru-mock/status/default|https://alice39s.github.io/kuma-mieru-mock/status/infra
```

## License

MPL-2.0
