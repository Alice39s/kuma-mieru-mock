import { app } from '../src/app.ts';
import { PAGE_IDS } from '../src/mock.ts';
import type {
  IncidentHistoryResponse,
  MonitoringData,
  PreloadData,
  StatusPageManifest,
} from '../src/types.ts';

const WINDOW_PRELOAD_REGEX = /window\.preloadData\s*=\s*({[\s\S]*?});/;
const UTC_TIME_REGEX = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function validatePreloadShape(pageId: string, data: PreloadData): void {
  assert(data.config && data.config.slug === pageId, `[${pageId}] config.slug mismatch`);
  assert(
    typeof data.config.title === 'string' && data.config.title.length > 0,
    `[${pageId}] missing title`
  );
  assert(typeof data.config.description === 'string', `[${pageId}] missing description`);
  assert(
    typeof data.config.icon === 'string' && data.config.icon.length > 0,
    `[${pageId}] missing icon`
  );
  assert(
    typeof data.config.autoRefreshInterval === 'number',
    `[${pageId}] missing autoRefreshInterval`
  );
  assert('googleAnalyticsId' in data.config, `[${pageId}] missing legacy googleAnalyticsId`);
  assert('analyticsId' in data.config, `[${pageId}] missing analyticsId`);
  assert('showOnlyLastHeartbeat' in data.config, `[${pageId}] missing showOnlyLastHeartbeat`);
  assert('rssTitle' in data.config, `[${pageId}] missing rssTitle`);
  assert(
    Array.isArray(data.publicGroupList) && data.publicGroupList.length > 0,
    `[${pageId}] empty publicGroupList`
  );
  assert(Array.isArray(data.maintenanceList), `[${pageId}] maintenanceList must be an array`);
  assert(Array.isArray(data.incidents), `[${pageId}] incidents must be an array`);

  for (const incident of data.incidents) {
    assert(
      incident.pin && incident.active,
      `[${pageId}] main payload incident must be pinned active`
    );
    assert(
      UTC_TIME_REGEX.test(incident.createdDate),
      `[${pageId}] incident.createdDate not UTC format`
    );
  }
  for (const maint of data.maintenanceList) {
    assert(
      maint.status === 'under-maintenance',
      `[${pageId}] main payload maintenance must be under-maintenance`
    );
  }
}

function validateMonitoringShape(
  pageId: string,
  preload: PreloadData,
  monitoring: MonitoringData
): void {
  const monitorIds = preload.publicGroupList.flatMap(group =>
    group.monitorList.map(monitor => monitor.id)
  );

  for (const monitorId of monitorIds) {
    const beats = monitoring.heartbeatList[String(monitorId)];
    assert(
      Array.isArray(beats) && beats.length === 100,
      `[${pageId}] monitor ${monitorId} expected 100 heartbeats`
    );

    for (const beat of beats) {
      assert(
        beat.status === 0 || beat.status === 1 || beat.status === 2 || beat.status === 3,
        `[${pageId}] invalid status for monitor ${monitorId}`
      );
      assert(
        UTC_TIME_REGEX.test(beat.time),
        `[${pageId}] heartbeat.time not UTC format: ${beat.time}`
      );
    }

    const u24 = monitoring.uptimeList[`${monitorId}_24`];
    const u720 = monitoring.uptimeList[`${monitorId}_720`];
    assert(
      typeof u24 === 'number' && u24 >= 0 && u24 <= 1,
      `[${pageId}] invalid uptime_24 for ${monitorId}`
    );
    assert(
      typeof u720 === 'number' && u720 >= 0 && u720 <= 1,
      `[${pageId}] invalid uptime_720 for ${monitorId}`
    );
  }
}

async function main(): Promise<void> {
  for (const path of ['/', '/status', '/status-page']) {
    const res = await app.request(path);
    assert(res.status === 200, `GET ${path} expected 200, got ${res.status}`);
  }

  const healthRes = await app.request('/api/health');
  assert(healthRes.status === 200, `GET /api/health expected 200`);

  const missingRes = await app.request('/status/does-not-exist');
  assert(missingRes.status === 404, `GET unknown page expected 404`);

  for (const pageId of PAGE_IDS) {
    const htmlRes = await app.request(`/status/${pageId}`);
    assert(htmlRes.status === 200, `GET /status/${pageId} expected 200`);
    const html = await htmlRes.text();
    assert(html.includes('property="og:title"'), `[${pageId}] missing og:title`);
    assert(html.includes('rel="manifest"'), `[${pageId}] missing manifest link`);

    const match = html.match(WINDOW_PRELOAD_REGEX);
    assert(match?.[1], `[${pageId}] missing window.preloadData in HTML`);
    const htmlPreload = JSON.parse(match[1]) as PreloadData;

    const apiRes = await app.request(`/api/status-page/${pageId}`);
    assert(apiRes.status === 200, `GET /api/status-page/${pageId} expected 200`);
    const apiPreload = (await apiRes.json()) as PreloadData;

    const hbRes = await app.request(`/api/status-page/heartbeat/${pageId}`);
    assert(hbRes.status === 200, `GET /api/status-page/heartbeat/${pageId} expected 200`);
    const monitoring = (await hbRes.json()) as MonitoringData;

    const manifestRes = await app.request(`/api/status-page/${pageId}/manifest.json`);
    assert(manifestRes.status === 200, `[${pageId}] manifest.json expected 200`);
    const manifest = (await manifestRes.json()) as StatusPageManifest;
    assert(manifest.display === 'standalone', `[${pageId}] manifest display mismatch`);

    const historyRes = await app.request(`/api/status-page/${pageId}/incident-history`);
    assert(historyRes.status === 200, `[${pageId}] incident-history expected 200`);
    const history = (await historyRes.json()) as IncidentHistoryResponse;
    assert(history.ok === true && Array.isArray(history.incidents), `[${pageId}] invalid history`);

    const badgeRes = await app.request(`/api/status-page/${pageId}/badge?label=status`);
    assert(badgeRes.status === 200, `[${pageId}] badge expected 200`);
    assert(
      (badgeRes.headers.get('content-type') ?? '').includes('image/svg+xml'),
      `[${pageId}] badge missing svg content-type`
    );

    const rssRes = await app.request(`/status/${pageId}/rss`);
    assert(rssRes.status === 200, `[${pageId}] rss expected 200`);
    assert(
      (rssRes.headers.get('content-type') ?? '').includes('application/rss+xml'),
      `[${pageId}] rss missing rss+xml content-type`
    );
    const rssXml = await rssRes.text();
    assert(rssXml.includes('<rss version="2.0">'), `[${pageId}] invalid RSS XML`);

    validatePreloadShape(pageId, htmlPreload);
    validatePreloadShape(pageId, apiPreload);
    validateMonitoringShape(pageId, apiPreload, monitoring);
    assert(
      JSON.stringify(htmlPreload) === JSON.stringify(apiPreload),
      `[${pageId}] HTML preloadData diverges from API JSON`
    );
  }

  console.log(`Validated Uptime Kuma 2.5.13 routes for ${PAGE_IDS.length} mock status pages.`);
}

await main();
