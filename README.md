# kuma-mieru-mock

Deterministic hourly mock Uptime Kuma status pages and heartbeat APIs built with Hono and published to GitHub Pages.

Live base URL: `https://alice39s.github.io/kuma-mieru-mock`

## Endpoints

| Path                                 | Description                                                                            |
| ------------------------------------ | -------------------------------------------------------------------------------------- |
| `/`                                  | Index page listing available status pages and API paths                                |
| `/status/default`                    | Primary status page with embedded `<script id="preload-data" type="application/json">` |
| `/status/infra`                      | Secondary status page covering databases, cache, runtime, and backups                  |
| `/api/status-page/:pageId`           | Fallback `PreloadData` JSON matching `#preload-data`                                   |
| `/api/status-page/heartbeat/:pageId` | `heartbeatList` (60 one-minute entries) and `uptimeList` (`_24`, `_720`)               |
| `/api/health`                        | Runtime health snapshot with active `pageIds` and current UTC timestamp                |
| `/icon.svg`                          | Shared icon served from `public/icon.svg`                                              |

All timestamps are generated in `UTC+0` (`YYYY-MM-DD HH:mm:ss`).

## How Data Stays Continuous

Each monitor heartbeat is derived from a deterministic hash of `(monitorId, utcMinuteSlot)`. Two builds an hour apart produce identical values for their overlapping minutes without committing state back into Git.

Each UTC day may trigger one contextual incident scenario from `src/fixtures.ts`, keeping latency spikes, pending/down statuses, and incident banners aligned. One daily maintenance window is scheduled on the `infra` page for `Primary PostgreSQL`.

## Local Commands

```bash
bun install
bun run dev         # start local Hono server on http://localhost:3882
bun run validate    # verify Hono routes, headers, and payload shapes
bun run build       # render Hono routes into dist/ for GitHub Pages
bun run check       # oxlint --type-aware --type-check
bun run lint:fix    # oxlint --fix && oxfmt
```

To reproduce a specific timestamp or subpath:

```bash
MOCK_NOW="2026-12-20T12:00:00Z" BASE_PATH="/kuma-mieru-mock" bun run build
```

## Using with Kuma Mieru

```bash
UPTIME_KUMA_URLS=https://alice39s.github.io/kuma-mieru-mock/status/default|https://alice39s.github.io/kuma-mieru-mock/status/infra
```

## Deployment

`.github/workflows/deploy-pages.yml` runs on every push to `main`, on `workflow_dispatch`, and at `0 * * * *` UTC, building `dist/` with `BASE_PATH=/kuma-mieru-mock` and deploying via GitHub Pages.

## License

MPL-2.0
