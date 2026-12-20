import { app } from '../src/app.ts';
import { PAGE_IDS } from '../src/mock.ts';
import type { MonitoringData, PreloadData } from '../src/types.ts';

const PRELOAD_SCRIPT_REGEX = /<script\b[^>]*\bid=["']preload-data["'][^>]*>([\s\S]*?)<\/script>/i;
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
    data.config.theme === 'light' || data.config.theme === 'dark' || data.config.theme === 'system',
    `[${pageId}] invalid theme`
  );
  assert(
    Array.isArray(data.publicGroupList) && data.publicGroupList.length > 0,
    `[${pageId}] empty publicGroupList`
  );
  assert(Array.isArray(data.maintenanceList), `[${pageId}] maintenanceList must be an array`);
  assert(Array.isArray(data.incidents), `[${pageId}] incidents must be an array`);

  for (const incident of data.incidents) {
    assert(
      UTC_TIME_REGEX.test(incident.createdDate),
      `[${pageId}] incident.createdDate not UTC format`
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
      Array.isArray(beats) && beats.length === 60,
      `[${pageId}] monitor ${monitorId} expected 60 heartbeats`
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
  const indexRes = await app.request('/');
  assert(indexRes.status === 200, `GET / expected 200, got ${indexRes.status}`);
  assert(
    (indexRes.headers.get('content-type') ?? '').includes('text/html'),
    'GET / missing text/html content-type'
  );

  const healthRes = await app.request('/api/health');
  assert(healthRes.status === 200, `GET /api/health expected 200, got ${healthRes.status}`);

  const missingRes = await app.request('/status/does-not-exist');
  assert(missingRes.status === 404, `GET unknown page expected 404, got ${missingRes.status}`);

  for (const pageId of PAGE_IDS) {
    const htmlRes = await app.request(`/status/${pageId}`);
    assert(htmlRes.status === 200, `GET /status/${pageId} expected 200, got ${htmlRes.status}`);
    assert(
      (htmlRes.headers.get('content-type') ?? '').includes('text/html'),
      `[${pageId}] HTML missing text/html content-type`
    );

    const html = await htmlRes.text();
    const match = html.match(PRELOAD_SCRIPT_REGEX);
    assert(match?.[1], `[${pageId}] missing #preload-data script in HTML`);

    const htmlPreload = JSON.parse(match[1]) as PreloadData;

    const apiRes = await app.request(`/api/status-page/${pageId}`);
    assert(apiRes.status === 200, `GET /api/status-page/${pageId} expected 200`);
    assert(
      (apiRes.headers.get('content-type') ?? '').includes('application/json'),
      `[${pageId}] status-page API missing application/json content-type`
    );
    const apiPreload = (await apiRes.json()) as PreloadData;

    const hbRes = await app.request(`/api/status-page/heartbeat/${pageId}`);
    assert(hbRes.status === 200, `GET /api/status-page/heartbeat/${pageId} expected 200`);
    assert(
      (hbRes.headers.get('content-type') ?? '').includes('application/json'),
      `[${pageId}] heartbeat API missing application/json content-type`
    );
    const monitoring = (await hbRes.json()) as MonitoringData;

    validatePreloadShape(pageId, htmlPreload);
    validatePreloadShape(pageId, apiPreload);
    validateMonitoringShape(pageId, apiPreload, monitoring);
    assert(
      JSON.stringify(htmlPreload) === JSON.stringify(apiPreload),
      `[${pageId}] HTML preload-data diverges from API JSON`
    );
  }

  console.log(`Validated Hono routes for ${PAGE_IDS.length} mock status pages successfully.`);
}

await main();
