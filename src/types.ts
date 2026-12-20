/**
 * Types aligned with louislam/uptime-kuma@949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05 (v2.5.13).
 *
 * - Status page routes:
 *   https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/routers/status-page-router.js#L16-L255
 * - Status page model & toPublicJSON:
 *   https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/model/status_page.js#L314-L580
 */

export type HeartbeatStatus = 0 | 1 | 2 | 3;

export interface Heartbeat {
  status: HeartbeatStatus;
  time: string;
  msg: string;
  ping: number | null;
}

export interface UptimeData {
  [key: string]: number;
}

export interface MonitorTag {
  id: number;
  monitor_id: number;
  tag_id: number;
  name: string;
  value?: string;
  color: string;
}

export interface Monitor {
  id: number;
  name: string;
  sendUrl: 0 | 1;
  type: string;
  url?: string;
  certExpiryDaysRemaining?: number;
  validCert?: boolean;
  tags?: MonitorTag[];
}

export interface MonitorGroup {
  id: number;
  name: string;
  weight: number;
  monitorList: Monitor[];
}

export interface HeartbeatData {
  [key: string]: Heartbeat[];
}

export interface MonitoringData {
  heartbeatList: HeartbeatData;
  uptimeList: UptimeData;
}

export interface Incident {
  id: number;
  style: 'info' | 'warning' | 'danger' | 'primary' | 'light' | 'dark';
  title: string;
  content: string;
  pin: boolean;
  createdDate: string;
  lastUpdatedDate: string | null;
  active: boolean;
  status_page_id: number;
}

/**
 * Paginated incident history shape from:
 * https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/model/status_page.js#L517-L554
 */
export interface IncidentHistoryResponse {
  ok: true;
  incidents: Incident[];
  total: number;
  nextCursor: string | null;
  hasMore: boolean;
}

/**
 * Web app manifest shape from:
 * https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/routers/status-page-router.js#L113-L143
 */
export interface StatusPageManifest {
  name: string;
  start_url: string;
  display: 'standalone';
  icons: Array<{
    src: string;
    sizes: string;
    type: string;
  }>;
}

export interface TimeObject {
  hours: number;
  minutes: number;
}

export interface TimeSlot {
  startDate: string;
  endDate: string;
}

export interface Maintenance {
  id: number;
  title: string;
  description: string;
  strategy: 'manual' | 'single' | 'scheduled' | 'recurring-interval';
  intervalDay: number;
  active: boolean;
  dateRange: string[];
  timeRange: TimeObject[];
  weekdays: number[];
  daysOfMonth: number[];
  timeslotList: TimeSlot[];
  cron: string;
  durationMinutes: number | null;
  timezone: string;
  timezoneOption: string;
  timezoneOffset: string;
  status: 'inactive' | 'under-maintenance' | 'scheduled' | 'ended' | 'unknown';
}

/**
 * Public status page config from StatusPage.prototype.toPublicJSON:
 * https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/model/status_page.js#L467-L486
 */
export interface SiteConfig {
  slug: string;
  title: string;
  description: string;
  icon: string;
  autoRefreshInterval: number;
  theme: 'light' | 'dark' | 'system';
  published: boolean;
  showTags: boolean;
  customCSS: string;
  footerText: string;
  showPoweredBy: boolean;
  /** Legacy v1/early-v2 field kept for downstream compatibility alongside analytics*. */
  googleAnalyticsId: string | null;
  analyticsId: string | null;
  analyticsScriptUrl: string | null;
  analyticsType: string | null;
  showCertificateExpiry: boolean;
  showOnlyLastHeartbeat: boolean;
  rssTitle: string | null;
}

/**
 * Payload returned by StatusPage.getStatusPageData:
 * https://github.com/louislam/uptime-kuma/blob/949f45d0deb5a2d16631e8b4cf1c3e0ac25a8b05/server/model/status_page.js#L314-L343
 */
export interface PreloadData {
  config: SiteConfig;
  publicGroupList: MonitorGroup[];
  maintenanceList: Maintenance[];
  incidents: Incident[];
  /** Legacy single-incident shape kept for v1/early-v2 consumers. */
  incident?: Incident;
}

export interface MonitorBlueprint extends Monitor {
  basePingMs: number;
  jitterMs: number;
  okMessage: string;
  slowMessage: string;
  downMessage: string;
  spikeChance: number;
  pendingChance: number;
  downChance: number;
}

export interface GroupBlueprint {
  id: number;
  name: string;
  weight: number;
  monitorList: MonitorBlueprint[];
}

export interface PageBlueprint {
  pageId: string;
  statusPageNumericId: number;
  config: SiteConfig;
  groups: GroupBlueprint[];
}
