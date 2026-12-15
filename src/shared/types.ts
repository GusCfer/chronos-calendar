import type { ProjectsState, UpdateCheckResult } from './projectTypes';
export * from './projectTypes';

export type ThemeMode = 'light' | 'dark' | 'system';

export type CalendarViewType = 'week' | 'month' | 'year' | string;

export type SyncState =
  | 'local_only'
  | 'synced'
  | 'pending_create'
  | 'pending_update'
  | 'pending_delete';

export type ProviderType = 'local' | 'google';

export interface CalendarAgenda {
  id: string;
  name: string;
  description: string;
  color: string;
  visible: boolean;
  isPrimary?: boolean;
  defaultReminderMinutes: number;
  provider: ProviderType;
  externalId?: string;
  syncEnabled: boolean;
  syncState: SyncState;
  deleted?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarEvent {
  id: string;
  calendarId: string;
  title: string;
  description: string;
  location?: string;
  /** ISO 8601 datetime for timed events, or YYYY-MM-DD for all-day events */
  start: string;
  /** ISO 8601 datetime for timed events, or YYYY-MM-DD (inclusive) for all-day events */
  end: string;
  allDay: boolean;
  colorOverride?: string;
  /** Minutes before event start to trigger desktop notifications */
  reminders: number[];
  provider: ProviderType;
  externalId?: string;
  externalCalendarId?: string;
  etag?: string;
  syncState: SyncState;
  deleted?: boolean;
  /** Extension point for future feature modules */
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface GoogleAuthPublicConfig {
  clientId: string;
  clientSecret: string;
  configured?: boolean;
  connected: boolean;
  userEmail?: string;
  userName?: string;
  lastSyncAt?: string;
}

export interface GoogleTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  scope?: string;
}

export interface AppSettings {
  theme: ThemeMode;
  weekStartsOn: 0 | 1;
  defaultView: 'week' | 'month' | 'year';
  defaultReminderMinutes: number;
  notificationsEnabled: boolean;
  notificationSound: boolean;
  minimizeToTray: boolean;
  trayShortcut: string;
  trayShortcutEnabled: boolean;
  autoSyncIntervalMinutes: number;
  enabledModules: Record<string, boolean>;
  googleAuth: GoogleAuthPublicConfig;
}

export interface SyncStatus {
  state: 'idle' | 'syncing' | 'error' | 'success';
  message?: string;
  lastSyncAt?: string;
  pendingChanges: number;
}

export interface AppNotificationPayload {
  eventId: string;
  calendarId: string;
  title: string;
  body: string;
  color: string;
  start: string;
  minutesBefore: number;
}

export interface CreateCalendarInput {
  name: string;
  description: string;
  color: string;
  defaultReminderMinutes?: number;
  syncEnabled?: boolean;
}

export interface UpdateCalendarInput {
  id: string;
  name?: string;
  description?: string;
  color?: string;
  visible?: boolean;
  defaultReminderMinutes?: number;
  syncEnabled?: boolean;
}

export interface CreateEventInput {
  calendarId: string;
  title: string;
  description?: string;
  location?: string;
  start: string;
  end: string;
  allDay?: boolean;
  colorOverride?: string;
  reminders?: number[];
  metadata?: Record<string, unknown>;
}

export interface UpdateEventInput {
  id: string;
  calendarId?: string;
  title?: string;
  description?: string;
  location?: string;
  start?: string;
  end?: string;
  allDay?: boolean;
  colorOverride?: string | null;
  reminders?: number[];
  metadata?: Record<string, unknown>;
}

export interface AppBootstrapData {
  calendars: CalendarAgenda[];
  events: CalendarEvent[];
  settings: AppSettings;
  syncStatus: SyncStatus;
  projectsState: ProjectsState;
}

export interface TerminalCreateInput {
  shell?: 'powershell' | 'cmd';
  cwd?: string;
}

export interface TerminalSessionInfo {
  id: string;
  shell: 'powershell' | 'cmd';
  cwd: string;
  pid?: number;
}

export interface TerminalOutputEvent {
  id: string;
  data: string;
  stream: 'stdout' | 'stderr' | 'system';
}

export interface TerminalExitEvent {
  id: string;
  code: number | null;
}

export interface ChronosAPI {
  bootstrap: () => Promise<AppBootstrapData>;
  calendars: {
    list: () => Promise<CalendarAgenda[]>;
    create: (input: CreateCalendarInput) => Promise<CalendarAgenda>;
    update: (input: UpdateCalendarInput) => Promise<CalendarAgenda>;
    delete: (id: string) => Promise<{ ok: boolean }>;
  };
  events: {
    list: () => Promise<CalendarEvent[]>;
    create: (input: CreateEventInput) => Promise<CalendarEvent>;
    update: (input: UpdateEventInput) => Promise<CalendarEvent>;
    delete: (id: string) => Promise<{ ok: boolean }>;
  };
  settings: {
    get: () => Promise<AppSettings>;
    update: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  };
  google: {
    saveCredentials: (clientId: string, clientSecret: string) => Promise<AppSettings>;
    importCredentialsFile: () => Promise<{ ok: boolean; cancelled?: boolean; error?: string }>;
    connect: () => Promise<{ ok: boolean; email?: string; error?: string }>;
    disconnect: () => Promise<{ ok: boolean }>;
    syncNow: () => Promise<SyncStatus>;
    getStatus: () => Promise<SyncStatus>;
  };
  notifications: {
    sendTest: () => Promise<{ ok: boolean }>;
    onReminderFired: (cb: (payload: AppNotificationPayload) => void) => () => void;
  };
  sync: {
    onStatusChanged: (cb: (status: SyncStatus) => void) => () => void;
    onDataUpdated: (cb: (data: AppBootstrapData) => void) => () => void;
  };
  projects: {
    getState: () => Promise<ProjectsState>;
    saveState: (next: ProjectsState) => Promise<ProjectsState>;
  };
  terminals: {
    create: (input?: TerminalCreateInput) => Promise<TerminalSessionInfo>;
    write: (id: string, input: string) => Promise<{ ok: boolean }>;
    interrupt: (id: string) => Promise<{ ok: boolean }>;
    kill: (id: string) => Promise<{ ok: boolean }>;
    pickDirectory: () => Promise<{ canceled: boolean; path?: string }>;
    onOutput: (cb: (ev: TerminalOutputEvent) => void) => () => void;
    onExit: (cb: (ev: TerminalExitEvent) => void) => () => void;
  };
  system: {
    openExternal: (url: string) => Promise<void>;
    getAppVersion: () => Promise<string>;
    checkForUpdates: () => Promise<UpdateCheckResult>;
    getTrayShortcutStatus: () => Promise<{ registered: boolean; accelerator: string }>;
  };
}
