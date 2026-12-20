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

export interface SiteConfig {
  slug: string;
  title: string;
  description: string;
  icon: string;
  theme: 'light' | 'dark' | 'system';
  published: boolean;
  showTags: boolean;
  customCSS: string;
  footerText: string;
  showPoweredBy: boolean;
  googleAnalyticsId: string | null;
  showCertificateExpiry: boolean;
}

export interface PreloadData {
  config: SiteConfig;
  publicGroupList: MonitorGroup[];
  maintenanceList: Maintenance[];
  incidents: Incident[];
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
