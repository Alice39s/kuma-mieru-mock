import { INCIDENT_SCENARIOS, PAGE_BLUEPRINTS, type IncidentScenario } from './fixtures.ts';
import { diurnalWave, seededPick, seededUnit } from './prng.ts';
import type {
  Heartbeat,
  Incident,
  IncidentHistoryResponse,
  Maintenance,
  Monitor,
  MonitorBlueprint,
  MonitorGroup,
  MonitoringData,
  PageBlueprint,
  PreloadData,
  StatusPageManifest,
} from './types.ts';

const SLOT_MS = 60_000;
/** Matches `LIMIT 100` in status-page-router.js#L91. */
const HEARTBEAT_WINDOW_MINUTES = 100;
const UPTIME_24H_MINUTES = 1_440;
const INCIDENT_PAGE_SIZE = 5;
const HISTORY_LOOKBACK_DAYS = 14;

interface ActiveIncidentWindow {
  scenario: IncidentScenario;
  startSlot: number;
  endSlot: number;
  id: number;
}

interface MaintenanceWindow {
  pageId: string;
  startSlot: number;
  endSlot: number;
  maintenance: Maintenance;
}

export interface PageSnapshot {
  preload: PreloadData;
  monitoring: MonitoringData;
  generatedAtUtc: string;
}

export interface BadgeOptions {
  label?: string;
  upColor?: string;
  downColor?: string;
  partialColor?: string;
  maintenanceColor?: string;
}

export const PAGE_IDS: readonly string[] = PAGE_BLUEPRINTS.map(bp => bp.pageId);

export function formatUtcTimestamp(ms: number): string {
  return new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
}

function formatUtcDateKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function floorToMinute(ms: number): number {
  return Math.floor(ms / SLOT_MS) * SLOT_MS;
}

export function resolveNowMs(nowOverride?: string): number {
  const parsedNow = nowOverride ? Date.parse(nowOverride) : Date.now();
  if (Number.isNaN(parsedNow)) {
    throw new Error(`Invalid MOCK_NOW timestamp: ${nowOverride}`);
  }
  return floorToMinute(parsedNow);
}

export function normalizeBasePath(raw?: string): string {
  if (!raw || raw === '/') {
    return '';
  }
  const trimmed = raw.trim().replace(/^\/+|\/+$/g, '');
  return trimmed ? `/${trimmed}` : '';
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function buildDailyIncident(dayKey: string): ActiveIncidentWindow | null {
  const triggerRoll = seededUnit(`incident-trigger:${dayKey}`);
  if (triggerRoll > 0.72) {
    return null;
  }

  const scenario = seededPick(INCIDENT_SCENARIOS, `incident-scenario:${dayKey}`);
  const dayStartMs = Date.parse(`${dayKey}T00:00:00Z`);
  const dayStartSlot = Math.floor(dayStartMs / SLOT_MS);
  const offsetMinutes = 60 + Math.floor(seededUnit(`incident-offset:${dayKey}`) * 1_140);
  const startSlot = dayStartSlot + offsetMinutes;
  const endSlot = startSlot + scenario.durationMinutes;

  return {
    scenario,
    startSlot,
    endSlot,
    id: dayStartSlot % 100_000,
  };
}

function buildMaintenanceWindows(nowSlot: number): MaintenanceWindow[] {
  const nowMs = nowSlot * SLOT_MS;
  const dayStartMs = Date.parse(`${formatUtcDateKey(nowMs)}T00:00:00Z`);
  const startMs = dayStartMs + 2 * 3_600_000;
  const endMs = startMs + 35 * SLOT_MS;

  const startSlot = Math.floor(startMs / SLOT_MS);
  const endSlot = Math.floor(endMs / SLOT_MS);

  const status: Maintenance['status'] =
    nowSlot >= startSlot && nowSlot < endSlot
      ? 'under-maintenance'
      : nowSlot < startSlot
        ? 'scheduled'
        : 'ended';

  const maintenance: Maintenance = {
    id: 1,
    title: 'Scheduled database index vacuum',
    description:
      'Routine PostgreSQL index maintenance and connection pool rotation in ap-northeast.',
    strategy: 'single',
    intervalDay: 1,
    active: true,
    dateRange: [formatUtcTimestamp(startMs).slice(0, 16), formatUtcTimestamp(endMs).slice(0, 16)],
    timeRange: [
      { hours: 2, minutes: 0 },
      { hours: 2, minutes: 35 },
    ],
    weekdays: [],
    daysOfMonth: [],
    timeslotList: [
      {
        startDate: formatUtcTimestamp(startMs),
        endDate: formatUtcTimestamp(endMs),
      },
    ],
    cron: '',
    durationMinutes: 35,
    timezone: 'UTC',
    timezoneOption: 'UTC',
    timezoneOffset: '+00:00',
    status,
  };

  return [{ pageId: 'infra', startSlot, endSlot, maintenance }];
}

function synthesizeHeartbeat(
  monitor: MonitorBlueprint,
  slot: number,
  activeIncident: ActiveIncidentWindow | null,
  maintenanceWindow: MaintenanceWindow | undefined
): Heartbeat {
  const tsMs = slot * SLOT_MS;
  const key = `${monitor.id}:${slot}`;
  const wave = diurnalWave(tsMs, monitor.id * 0.7);
  const jitter = (seededUnit(`jit:${key}`) - 0.5) * 2 * monitor.jitterMs;
  const basePing = Math.max(
    2,
    Math.round(monitor.basePingMs + wave * (monitor.basePingMs * 0.12) + jitter)
  );

  if (
    maintenanceWindow &&
    monitor.id === 201 &&
    slot >= maintenanceWindow.startSlot &&
    slot < maintenanceWindow.endSlot
  ) {
    return {
      status: 3,
      time: formatUtcTimestamp(tsMs),
      msg: 'Under scheduled maintenance',
      ping: null,
    };
  }

  if (
    activeIncident &&
    activeIncident.scenario.monitorId === monitor.id &&
    slot >= activeIncident.startSlot &&
    slot < activeIncident.endSlot
  ) {
    if (activeIncident.scenario.mode === 'down') {
      return {
        status: 0,
        time: formatUtcTimestamp(tsMs),
        msg: activeIncident.scenario.pingMsg,
        ping: null,
      };
    }

    return {
      status: seededUnit(`inc-pend:${key}`) < 0.35 ? 2 : 1,
      time: formatUtcTimestamp(tsMs),
      msg: activeIncident.scenario.pingMsg,
      ping: Math.round(basePing * activeIncident.scenario.spikeFactor),
    };
  }

  const roll = seededUnit(`stat:${key}`);
  if (roll < monitor.downChance) {
    return {
      status: 0,
      time: formatUtcTimestamp(tsMs),
      msg: monitor.downMessage,
      ping: null,
    };
  }

  if (roll < monitor.downChance + monitor.pendingChance) {
    return {
      status: 2,
      time: formatUtcTimestamp(tsMs),
      msg: monitor.slowMessage,
      ping: Math.round(basePing * 2.3),
    };
  }

  if (roll < monitor.downChance + monitor.pendingChance + monitor.spikeChance) {
    return {
      status: 1,
      time: formatUtcTimestamp(tsMs),
      msg: monitor.slowMessage,
      ping: Math.round(basePing * 1.75),
    };
  }

  return {
    status: 1,
    time: formatUtcTimestamp(tsMs),
    msg: monitor.okMessage,
    ping: basePing,
  };
}

function stripMonitorBlueprint(monitor: MonitorBlueprint): Monitor {
  const result: Monitor = {
    id: monitor.id,
    name: monitor.name,
    sendUrl: monitor.sendUrl,
    type: monitor.type,
  };
  if (monitor.url !== undefined) {
    result.url = monitor.url;
  }
  if (monitor.certExpiryDaysRemaining !== undefined) {
    result.certExpiryDaysRemaining = monitor.certExpiryDaysRemaining;
  }
  if (monitor.validCert !== undefined) {
    result.validCert = monitor.validCert;
  }
  if (monitor.tags !== undefined) {
    result.tags = monitor.tags;
  }
  return result;
}

function findBlueprint(pageId: string): PageBlueprint | null {
  return PAGE_BLUEPRINTS.find(bp => bp.pageId === pageId) ?? null;
}

export function buildPageSnapshot(pageId: string, nowMsInput?: number): PageSnapshot | null {
  const blueprint = findBlueprint(pageId);
  if (!blueprint) {
    return null;
  }

  const nowMs = floorToMinute(nowMsInput ?? resolveNowMs(process.env.MOCK_NOW));
  const nowSlot = Math.floor(nowMs / SLOT_MS);
  const generatedAtUtc = formatUtcTimestamp(nowMs);
  const dayKey = formatUtcDateKey(nowMs);

  const todayIncident = buildDailyIncident(dayKey);
  const maintenanceWindows = buildMaintenanceWindows(nowSlot);
  const pageMaintenance = maintenanceWindows.filter(item => item.pageId === blueprint.pageId);
  const activeMaint = pageMaintenance[0];

  const publicGroupList: MonitorGroup[] = blueprint.groups.map(group => ({
    id: group.id,
    name: group.name,
    weight: group.weight,
    monitorList: group.monitorList.map(stripMonitorBlueprint),
  }));

  const heartbeatList: MonitoringData['heartbeatList'] = {};
  const uptimeList: MonitoringData['uptimeList'] = {};

  for (const group of blueprint.groups) {
    for (const monitor of group.monitorList) {
      const recentBeats: Heartbeat[] = [];
      let up24 = 0;

      for (let offset = UPTIME_24H_MINUTES - 1; offset >= 0; offset -= 1) {
        const slot = nowSlot - offset;
        const beat = synthesizeHeartbeat(monitor, slot, todayIncident, activeMaint);
        if (beat.status === 1 || beat.status === 3) {
          up24 += 1;
        }
        if (offset < HEARTBEAT_WINDOW_MINUTES) {
          recentBeats.push(beat);
        }
      }

      const ratio24 = Number((up24 / UPTIME_24H_MINUTES).toFixed(4));
      const monthDrift = seededUnit(`uptime720:${monitor.id}:${dayKey}`) * 0.0025;
      const ratio720 = Number(
        Math.min(1, Math.max(0.95, ratio24 - monthDrift + 0.0012)).toFixed(4)
      );

      heartbeatList[String(monitor.id)] = recentBeats;
      /**
       * Uptime Kuma 2.5.13 returns `{monitorID}_24`:
       * https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/routers/status-page-router.js#L100
       * `{monitorID}_720` is also retained for older v1/v2 consumers.
       */
      uptimeList[`${monitor.id}_24`] = ratio24;
      uptimeList[`${monitor.id}_720`] = ratio720;
    }
  }

  /**
   * Uptime Kuma 2.5.13 only includes pinned active incidents in getStatusPageData:
   * https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/model/status_page.js#L314-L323
   */
  const incidents: Incident[] = [];
  if (
    todayIncident &&
    todayIncident.scenario.pageId === blueprint.pageId &&
    nowSlot >= todayIncident.startSlot &&
    nowSlot < todayIncident.endSlot
  ) {
    incidents.push({
      id: todayIncident.id,
      style: todayIncident.scenario.style,
      title: todayIncident.scenario.title,
      content: todayIncident.scenario.activeContent,
      pin: true,
      createdDate: formatUtcTimestamp(todayIncident.startSlot * SLOT_MS),
      lastUpdatedDate: generatedAtUtc,
      active: true,
      status_page_id: blueprint.statusPageNumericId,
    });
  }

  /**
   * Uptime Kuma 2.5.13 only returns maintenances currently under maintenance:
   * https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/model/status_page.js#L563-L580
   */
  const activeMaintenanceList = pageMaintenance
    .filter(item => item.maintenance.status === 'under-maintenance')
    .map(item => item.maintenance);

  const basePath = normalizeBasePath(process.env.BASE_PATH);
  const preload: PreloadData = {
    config: {
      ...blueprint.config,
      icon: `${basePath}/icon.svg`,
    },
    publicGroupList,
    maintenanceList: activeMaintenanceList,
    incidents,
  };

  if (incidents[0]) {
    preload.incident = incidents[0];
  }

  return {
    preload,
    monitoring: { heartbeatList, uptimeList },
    generatedAtUtc,
  };
}

/**
 * Cursor-paginated incident history matching:
 * https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/model/status_page.js#L517-L554
 */
export function buildIncidentHistory(
  pageId: string,
  cursor: string | null = null,
  nowMsInput?: number
): IncidentHistoryResponse | null {
  const blueprint = findBlueprint(pageId);
  if (!blueprint) {
    return null;
  }

  const nowMs = floorToMinute(nowMsInput ?? resolveNowMs(process.env.MOCK_NOW));
  const nowSlot = Math.floor(nowMs / SLOT_MS);
  const allIncidents: Incident[] = [];

  for (let dayOffset = 0; dayOffset < HISTORY_LOOKBACK_DAYS; dayOffset += 1) {
    const dayMs = nowMs - dayOffset * 86_400_000;
    const dayKey = formatUtcDateKey(dayMs);
    const window = buildDailyIncident(dayKey);
    if (!window || window.scenario.pageId !== blueprint.pageId) {
      continue;
    }
    if (window.startSlot > nowSlot) {
      continue;
    }

    const isOngoing = nowSlot < window.endSlot;
    allIncidents.push({
      id: window.id,
      style: isOngoing ? window.scenario.style : 'info',
      title: isOngoing ? window.scenario.title : `[Resolved] ${window.scenario.title}`,
      content: isOngoing ? window.scenario.activeContent : window.scenario.resolvedContent,
      pin: isOngoing,
      createdDate: formatUtcTimestamp(window.startSlot * SLOT_MS),
      lastUpdatedDate: isOngoing
        ? formatUtcTimestamp(nowSlot * SLOT_MS)
        : formatUtcTimestamp(window.endSlot * SLOT_MS),
      active: isOngoing,
      status_page_id: blueprint.statusPageNumericId,
    });
  }

  allIncidents.sort((a, b) => (a.createdDate < b.createdDate ? 1 : -1));
  const total = allIncidents.length;
  const filtered = cursor ? allIncidents.filter(item => item.createdDate < cursor) : allIncidents;
  const pageItems = filtered.slice(0, INCIDENT_PAGE_SIZE);
  const last = pageItems.at(-1);
  const hasMore = last ? filtered.length > pageItems.length : false;

  return {
    ok: true,
    incidents: pageItems,
    total,
    nextCursor: hasMore && last ? last.createdDate : null,
    hasMore,
  };
}

/**
 * Web app manifest matching:
 * https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/routers/status-page-router.js#L113-L143
 */
export function buildManifest(pageId: string): StatusPageManifest | null {
  const blueprint = findBlueprint(pageId);
  if (!blueprint) {
    return null;
  }

  const basePath = normalizeBasePath(process.env.BASE_PATH);
  return {
    name: blueprint.config.title,
    start_url: `${basePath}/status/${blueprint.pageId}`,
    display: 'standalone',
    icons: [
      {
        src: `${basePath}/icon.svg`,
        sizes: '128x128',
        type: 'image/svg+xml',
      },
    ],
  };
}

/**
 * Status badge SVG matching overall status logic in:
 * https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/routers/status-page-router.js#L170-L255
 */
export function buildStatusBadgeSvg(
  pageId: string,
  options: BadgeOptions = {},
  nowMsInput?: number
): string | null {
  const snapshot = buildPageSnapshot(pageId, nowMsInput);
  if (!snapshot) {
    return null;
  }

  let hasUp = false;
  let hasDown = false;
  let hasMaintenance = false;

  for (const beats of Object.values(snapshot.monitoring.heartbeatList)) {
    const latest = beats.at(-1);
    if (!latest) {
      continue;
    }
    if (latest.status === 3) {
      hasMaintenance = true;
    } else if (latest.status === 2) {
      // pending ignored in upstream badge calculation
    } else if (latest.status === 1) {
      hasUp = true;
    } else {
      hasDown = true;
    }
  }

  let message = 'N/A';
  let color = '#9f9f9f';

  if (hasMaintenance) {
    message = 'Maintenance';
    color = options.maintenanceColor ?? '#808080';
  } else if (hasUp && !hasDown) {
    message = 'Up';
    color = options.upColor ?? '#66c20a';
  } else if (hasUp && hasDown) {
    message = 'Degraded';
    color = options.partialColor ?? '#F6BE00';
  } else if (hasDown) {
    message = 'Down';
    color = options.downColor ?? '#c2290a';
  }

  const label = options.label ?? '';
  const hasLabel = label.length > 0;
  const labelWidth = hasLabel ? Math.max(40, label.length * 7 + 16) : 0;
  const msgWidth = Math.max(44, message.length * 7 + 16);
  const totalWidth = labelWidth + msgWidth;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="20" role="img" aria-label="${escapeXml(label ? `${label}: ${message}` : message)}">
  <linearGradient id="s" x2="0" y2="100%">
    <stop offset="0" stop-color="#bbb" stop-opacity=".1"/>
    <stop offset="1" stop-opacity=".1"/>
  </linearGradient>
  <clipPath id="r"><rect width="${totalWidth}" height="20" rx="3" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    ${hasLabel ? `<rect width="${labelWidth}" height="20" fill="#555"/>` : ''}
    <rect x="${labelWidth}" width="${msgWidth}" height="20" fill="${escapeXml(color)}"/>
    <rect width="${totalWidth}" height="20" fill="url(#s)"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" text-rendering="geometricPrecision" font-size="11">
    ${hasLabel ? `<text x="${labelWidth / 2}" y="14">${escapeXml(label)}</text>` : ''}
    <text x="${labelWidth + msgWidth / 2}" y="14">${escapeXml(message)}</text>
  </g>
</svg>
`;
}

/**
 * RSS 2.0 feed matching StatusPage.renderRSS & StatusPage.getRSSPageData:
 * https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/model/status_page.js#L79-L119
 */
export function buildRssXml(pageId: string, feedUrl: string, nowMsInput?: number): string | null {
  const snapshot = buildPageSnapshot(pageId, nowMsInput);
  if (!snapshot) {
    return null;
  }

  const { config, incidents, publicGroupList } = snapshot.preload;
  const feedTitle = config.rssTitle || `${config.title} RSS Feed`;

  const items: string[] = [];

  for (const incident of incidents) {
    const updated = incident.lastUpdatedDate ?? incident.createdDate;
    const pubDate = new Date(`${updated.replace(' ', 'T')}Z`).toUTCString();
    items.push(`    <item>
      <title>${escapeXml(incident.title)}</title>
      <description>${escapeXml(incident.content)}</description>
      <guid isPermaLink="false">${escapeXml(`i${incident.id}-${updated}`)}</guid>
      <link>${escapeXml(feedUrl)}</link>
      <pubDate>${pubDate}</pubDate>
    </item>`);
  }

  for (const group of publicGroupList) {
    for (const monitor of group.monitorList) {
      const latest = snapshot.monitoring.heartbeatList[String(monitor.id)]?.at(-1);
      if (latest && latest.status === 0) {
        const pubDate = new Date(`${latest.time.replace(' ', 'T')}Z`).toUTCString();
        items.push(`    <item>
      <title>${escapeXml(`${monitor.name} is down`)}</title>
      <description>${escapeXml(`${monitor.name} has been down since ${latest.time} UTC`)}</description>
      <guid isPermaLink="false">${escapeXml(`${monitor.id}-${latest.time}`)}</guid>
      <link>${escapeXml(feedUrl)}</link>
      <pubDate>${pubDate}</pubDate>
    </item>`);
      }
    }
  }

  const hasDown = items.length > incidents.length;
  const hasMaintenance = snapshot.preload.maintenanceList.length > 0;
  const statusDescription = hasMaintenance
    ? 'Under maintenance'
    : hasDown
      ? 'Partially Degraded Service'
      : 'All Systems Operational';

  return `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(feedTitle)}</title>
    <description>${escapeXml(`Current status: ${statusDescription}`)}</description>
    <link>${escapeXml(feedUrl)}</link>
    <language>en</language>
    <lastBuildDate>${new Date(`${snapshot.generatedAtUtc.replace(' ', 'T')}Z`).toUTCString()}</lastBuildDate>
${items.join('\n')}
  </channel>
</rss>
`;
}
