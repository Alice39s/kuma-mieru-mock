import { INCIDENT_SCENARIOS, PAGE_BLUEPRINTS, type IncidentScenario } from './fixtures.ts';
import { diurnalWave, seededPick, seededUnit } from './prng.ts';
import type {
  Heartbeat,
  Incident,
  Maintenance,
  Monitor,
  MonitorBlueprint,
  MonitorGroup,
  MonitoringData,
  PageBlueprint,
  PreloadData,
} from './types.ts';

const SLOT_MS = 60_000;
const HEARTBEAT_WINDOW_MINUTES = 60;
const UPTIME_24H_MINUTES = 1_440;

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

function buildDailyIncident(nowSlot: number, dayKey: string): ActiveIncidentWindow | null {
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

  const isVisible = nowSlot >= startSlot && nowSlot <= endSlot + 360;
  if (!isVisible) {
    return null;
  }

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

  const activeIncident = buildDailyIncident(nowSlot, dayKey);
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
        const beat = synthesizeHeartbeat(monitor, slot, activeIncident, activeMaint);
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
      uptimeList[`${monitor.id}_24`] = ratio24;
      uptimeList[`${monitor.id}_720`] = ratio720;
    }
  }

  const incidents: Incident[] = [];
  if (activeIncident && activeIncident.scenario.pageId === blueprint.pageId) {
    const isResolved = nowSlot >= activeIncident.endSlot;
    incidents.push({
      id: activeIncident.id,
      style: isResolved ? 'info' : activeIncident.scenario.style,
      title: isResolved
        ? `[Resolved] ${activeIncident.scenario.title}`
        : activeIncident.scenario.title,
      content: isResolved
        ? activeIncident.scenario.resolvedContent
        : activeIncident.scenario.activeContent,
      pin: !isResolved,
      createdDate: formatUtcTimestamp(activeIncident.startSlot * SLOT_MS),
      lastUpdatedDate: isResolved
        ? formatUtcTimestamp(activeIncident.endSlot * SLOT_MS)
        : generatedAtUtc,
      active: true,
      status_page_id: blueprint.statusPageNumericId,
    });
  }

  const basePath = normalizeBasePath(process.env.BASE_PATH);
  const preload: PreloadData = {
    config: {
      ...blueprint.config,
      icon: `${basePath}/icon.svg`,
    },
    publicGroupList,
    maintenanceList: pageMaintenance.map(item => item.maintenance),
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
