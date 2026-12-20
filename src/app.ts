import { Hono } from 'hono';
import {
  PAGE_IDS,
  buildPageSnapshot,
  formatUtcTimestamp,
  normalizeBasePath,
  resolveNowMs,
} from './mock.ts';
import { renderIndexHtml, renderStatusPageHtml } from './render-html.ts';

const CACHE_CONTROL_DATA = 'public, max-age=60, s-maxage=300, stale-while-revalidate=600';
const NETLIFY_CDN_CACHE_DATA = 'public, s-maxage=300, stale-while-revalidate=600, durable';

function applySharedHeaders(headers: Headers): void {
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Cache-Control', CACHE_CONTROL_DATA);
  headers.set('Netlify-CDN-Cache-Control', NETLIFY_CDN_CACHE_DATA);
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

app.get('/api/status-page/heartbeat/:pageId', c => {
  const pageId = c.req.param('pageId');
  const snapshot = buildPageSnapshot(pageId);
  if (!snapshot) {
    return c.json({ error: `Unknown status page id: ${pageId}` }, 404);
  }

  const res = c.json(snapshot.monitoring);
  applySharedHeaders(res.headers);
  return res;
});

app.get('/api/status-page/:pageId', c => {
  const pageId = c.req.param('pageId');
  const snapshot = buildPageSnapshot(pageId);
  if (!snapshot) {
    return c.json({ error: `Unknown status page id: ${pageId}` }, 404);
  }

  const res = c.json(snapshot.preload);
  applySharedHeaders(res.headers);
  return res;
});

app.get('/status/:pageId', c => {
  const pageId = c.req.param('pageId');
  const snapshot = buildPageSnapshot(pageId);
  if (!snapshot) {
    return c.text(`Unknown status page id: ${pageId}`, 404);
  }

  const html = renderStatusPageHtml(snapshot.preload, normalizeBasePath(process.env.BASE_PATH));
  const res = c.html(html);
  applySharedHeaders(res.headers);
  return res;
});

app.get('/', c => {
  const res = c.html(renderIndexHtml(PAGE_IDS, normalizeBasePath(process.env.BASE_PATH)));
  applySharedHeaders(res.headers);
  return res;
});
