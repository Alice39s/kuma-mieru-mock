import { Hono, type Context } from 'hono';
import {
  PAGE_IDS,
  buildIncidentHistory,
  buildManifest,
  buildPageSnapshot,
  buildRssXml,
  buildStatusBadgeSvg,
  formatUtcTimestamp,
  normalizeBasePath,
  resolveNowMs,
} from './mock.ts';
import { renderIndexHtml, renderStatusPageHtml } from './render-html.ts';

const CACHE_CONTROL_DATA = 'public, max-age=60, s-maxage=300, stale-while-revalidate=600';

function applySharedHeaders(headers: Headers): void {
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Cache-Control', CACHE_CONTROL_DATA);
  headers.set('X-Content-Type-Options', 'nosniff');
}

export const app = new Hono();

app.get('/api/health', c => {
  const nowMs = resolveNowMs(process.env.MOCK_NOW);
  const res = c.json({
    ok: true,
    pageIds: PAGE_IDS,
    generatedAtUtc: formatUtcTimestamp(nowMs),
  });
  res.headers.set('Access-Control-Allow-Origin', '*');
  res.headers.set('Cache-Control', 'no-store');
  return res;
});

/**
 * Heartbeat polling API (LIMIT 100, uptime_24):
 * https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/routers/status-page-router.js#L64-L110
 */
app.get('/api/status-page/heartbeat/:pageId', c => {
  const pageId = c.req.param('pageId').toLowerCase();
  const snapshot = buildPageSnapshot(pageId);
  if (!snapshot) {
    return c.json({ error: `Unknown status page id: ${pageId}` }, 404);
  }

  const res = c.json(snapshot.monitoring);
  applySharedHeaders(res.headers);
  return res;
});

/**
 * Web app manifest:
 * https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/routers/status-page-router.js#L113-L143
 */
app.get('/api/status-page/:pageId/manifest.json', c => {
  const pageId = c.req.param('pageId').toLowerCase();
  const manifest = buildManifest(pageId);
  if (!manifest) {
    return c.json({ error: `Unknown status page id: ${pageId}` }, 404);
  }

  const res = c.json(manifest);
  applySharedHeaders(res.headers);
  return res;
});

/**
 * Cursor-paginated incident history:
 * https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/routers/status-page-router.js#L145-L168
 */
app.get('/api/status-page/:pageId/incident-history', c => {
  const pageId = c.req.param('pageId').toLowerCase();
  const cursor = c.req.query('cursor') ?? null;
  const history = buildIncidentHistory(pageId, cursor);
  if (!history) {
    return c.json({ error: `Unknown status page id: ${pageId}` }, 404);
  }

  const res = c.json(history);
  applySharedHeaders(res.headers);
  return res;
});

/**
 * Overall status badge SVG:
 * https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/routers/status-page-router.js#L170-L255
 */
app.get('/api/status-page/:pageId/badge', c => {
  const pageId = c.req.param('pageId').toLowerCase();
  const svg = buildStatusBadgeSvg(pageId, {
    label: c.req.query('label'),
    upColor: c.req.query('upColor'),
    downColor: c.req.query('downColor'),
    partialColor: c.req.query('partialColor'),
    maintenanceColor: c.req.query('maintenanceColor'),
  });
  if (!svg) {
    return c.text(`Unknown status page id: ${pageId}`, 404);
  }

  const res = c.body(svg, 200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
  applySharedHeaders(res.headers);
  return res;
});

/**
 * Status page public config, pinned incidents, groups, and active maintenances:
 * https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/routers/status-page-router.js#L39-L60
 */
app.get('/api/status-page/:pageId', c => {
  const pageId = c.req.param('pageId').toLowerCase();
  const snapshot = buildPageSnapshot(pageId);
  if (!snapshot) {
    return c.json({ error: `Unknown status page id: ${pageId}` }, 404);
  }

  const res = c.json(snapshot.preload);
  applySharedHeaders(res.headers);
  return res;
});

/**
 * RSS 2.0 feed:
 * https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/routers/status-page-router.js#L22-L26
 */
app.get('/status/:pageId/rss', c => {
  const pageId = c.req.param('pageId').toLowerCase();
  const url = new URL(c.req.url);
  const basePath = normalizeBasePath(process.env.BASE_PATH);
  const feedUrl = `${url.origin}${basePath}/status/${pageId}`;
  const xml = buildRssXml(pageId, feedUrl);
  if (!xml) {
    return c.text(`Unknown status page id: ${pageId}`, 404);
  }

  const res = c.body(xml, 200, { 'Content-Type': 'application/rss+xml; charset=utf-8' });
  applySharedHeaders(res.headers);
  return res;
});

/**
 * Status page HTML (and default aliases /status, /status-page):
 * https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/routers/status-page-router.js#L16-L37
 */
function handleStatusPageHtml(pageId: string, c: Context): Response {
  const snapshot = buildPageSnapshot(pageId.toLowerCase());
  if (!snapshot) {
    return c.text(`Unknown status page id: ${pageId}`, 404);
  }

  const html = renderStatusPageHtml(snapshot.preload, normalizeBasePath(process.env.BASE_PATH));
  const res = c.html(html);
  applySharedHeaders(res.headers);
  return res;
}

app.get('/status/:pageId', c => handleStatusPageHtml(c.req.param('pageId'), c));
app.get('/status', c => handleStatusPageHtml('default', c));
app.get('/status-page', c => handleStatusPageHtml('default', c));

app.get('/', c => {
  const res = c.html(renderIndexHtml(PAGE_IDS, normalizeBasePath(process.env.BASE_PATH)));
  applySharedHeaders(res.headers);
  return res;
});
