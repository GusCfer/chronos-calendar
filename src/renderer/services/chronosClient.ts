import type {
  AppBootstrapData,
  AppSettings,
  CalendarAgenda,
  CalendarEvent,
  ChronosAPI,
  CreateCalendarInput,
  CreateEventInput,
  GlobalTodoTask,
  ProjectsState,
  SyncStatus,
  UpdateCalendarInput,
  UpdateEventInput,
} from '@shared/types';

const FALLBACK_KEY = 'chronos-web-fallback-v1';

function createFallbackClient(): ChronosAPI {
  const load = (): AppBootstrapData => {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (raw) {
      return JSON.parse(raw) as AppBootstrapData;
    }
    const now = new Date().toISOString();
    const initial: AppBootstrapData = {
      calendars: [
        {
          id: 'cal-pessoal',
          name: 'Pessoal',
          description: 'Compromissos pessoais',
          color: '#2563EB',
          visible: true,
          isPrimary: true,
          defaultReminderMinutes: 15,
          provider: 'local',
          syncEnabled: true,
          syncState: 'local_only',
          createdAt: now,
          updatedAt: now,
        },
      ],
      events: [],
      settings: {
        theme: 'system',
        weekStartsOn: 0,
        defaultView: 'week',
        defaultReminderMinutes: 15,
        notificationsEnabled: true,
        notificationSound: true,
        minimizeToTray: true,
        trayShortcut: 'Alt+Shift+C',
        trayShortcutEnabled: true,
        autoSyncIntervalMinutes: 5,
        enabledModules: {
          'upcoming-widget': true,
          'quick-search': true,
          'keyboard-shortcuts': true,
        },
        googleAuth: {
          clientId: '',
          clientSecret: '',
          connected: false,
        },
      },
      syncStatus: { state: 'idle', pendingChanges: 0 },
      projectsState: {
        projects: [],
        projectLinks: [],
        notes: [],
        noteLinks: [],
        todoCategories: [],
        todoItems: [],
      },
      todos: [],
    };
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(initial));
    return initial;
  };

  const save = (data: AppBootstrapData) => {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(data));
  };

  return {
    bootstrap: async () => load(),
    calendars: {
      list: async () => load().calendars,
      create: async (input: CreateCalendarInput) => {
        const db = load();
        const now = new Date().toISOString();
        const cal: CalendarAgenda = {
          id: crypto.randomUUID(),
          name: input.name,
          description: input.description,
          color: input.color,
          visible: true,
          defaultReminderMinutes: input.defaultReminderMinutes ?? 15,
          provider: 'local',
          syncEnabled: input.syncEnabled ?? true,
          syncState: 'local_only',
          createdAt: now,
          updatedAt: now,
        };
        db.calendars.push(cal);
        save(db);
        return cal;
      },
      update: async (input: UpdateCalendarInput) => {
        const db = load();
        const idx = db.calendars.findIndex((c) => c.id === input.id);
        if (idx === -1) throw new Error('Agenda não encontrada');
        db.calendars[idx] = {
          ...db.calendars[idx],
          ...input,
          updatedAt: new Date().toISOString(),
        };
        save(db);
        return db.calendars[idx];
      },
      delete: async (id: string) => {
        const db = load();
        db.calendars = db.calendars.filter((c) => c.id !== id);
        db.events = db.events.filter((e) => e.calendarId !== id);
        save(db);
        return { ok: true };
      },
    },
    events: {
      list: async () => load().events,
      create: async (input: CreateEventInput) => {
        const db = load();
        const now = new Date().toISOString();
        const ev: CalendarEvent = {
          id: crypto.randomUUID(),
          calendarId: input.calendarId,
          title: input.title,
          description: input.description ?? '',
          location: input.location,
          start: input.start,
          end: input.end,
          allDay: Boolean(input.allDay),
          colorOverride: input.colorOverride,
          reminders: input.reminders ?? [15],
          provider: 'local',
          syncState: 'local_only',
          metadata: input.metadata,
          createdAt: now,
          updatedAt: now,
        };
        db.events.push(ev);
        save(db);
        return ev;
      },
      update: async (input: UpdateEventInput) => {
        const db = load();
        const idx = db.events.findIndex((e) => e.id === input.id);
        if (idx === -1) throw new Error('Evento não encontrado');
        const next: CalendarEvent = {
          ...db.events[idx],
          ...input,
          colorOverride:
            input.colorOverride === null
              ? undefined
              : input.colorOverride ?? db.events[idx].colorOverride,
          updatedAt: new Date().toISOString(),
        };
        db.events[idx] = next;
        save(db);
        return next;
      },
      delete: async (id: string) => {
        const db = load();
        db.events = db.events.filter((e) => e.id !== id);
        save(db);
        return { ok: true };
      },
    },
    settings: {
      get: async () => load().settings,
      update: async (partial: Partial<AppSettings>) => {
        const db = load();
        db.settings = {
          ...db.settings,
          ...partial,
          enabledModules: {
            ...db.settings.enabledModules,
            ...(partial.enabledModules ?? {}),
          },
          googleAuth: {
            ...db.settings.googleAuth,
            ...(partial.googleAuth ?? {}),
          },
        };
        save(db);
        return db.settings;
      },
    },
    google: {
      saveCredentials: async (clientId: string, clientSecret: string) => {
        const db = load();
        db.settings.googleAuth = {
          ...db.settings.googleAuth,
          clientId,
          clientSecret,
        };
        save(db);
        return db.settings;
      },
      importCredentialsFile: async () => ({
        ok: false,
        error: 'Disponível apenas no aplicativo desktop Electron.',
      }),
      importCredentialsText: async () => ({
        ok: false,
        error: 'Disponível apenas no aplicativo desktop Electron.',
      }),
      connect: async () => ({
        ok: false,
        error: 'Conexão OAuth disponível apenas no aplicativo desktop Electron.',
      }),
      disconnect: async () => ({ ok: true }),
      syncNow: async (): Promise<SyncStatus> => ({
        state: 'idle',
        message: 'Modo navegador (apenas local)',
        pendingChanges: 0,
      }),
      getStatus: async (): Promise<SyncStatus> => ({
        state: 'idle',
        pendingChanges: 0,
      }),
    },
    notifications: {
      sendTest: async () => ({ ok: true }),
      onReminderFired: () => () => {},
    },
    sync: {
      onStatusChanged: () => () => {},
      onDataUpdated: () => () => {},
    },
    projects: {
      getState: async () =>
        load().projectsState ?? {
          projects: [],
          projectLinks: [],
          notes: [],
          noteLinks: [],
          todoCategories: [],
          todoItems: [],
        },
      saveState: async (next: ProjectsState) => {
        const db = load();
        db.projectsState = next;
        save(db);
        return next;
      },
      pickNotesDirectory: async () => ({ canceled: true }),
      setNotesDirectory: async () => ({
        ok: false,
        error: 'Disponível apenas no aplicativo desktop Electron.',
      }),
      resetNotesDirectory: async () => {
        const db = load();
        return { ok: true, settings: db.settings, projectsState: db.projectsState };
      },
      reloadNotesFromDirectory: async () => ({
        ok: false,
        error: 'Disponível apenas no aplicativo desktop Electron.',
      }),
      openNotesDirectory: async () => ({ ok: false }),
    },
    todos: {
      list: async () => load().todos ?? [],
      saveAll: async (todos: GlobalTodoTask[]) => {
        const db = load();
        db.todos = todos;
        save(db);
        return todos;
      },
    },
    system: {
      openExternal: async (url: string) => {
        window.open(url, '_blank', 'noopener,noreferrer');
      },
      getAppVersion: async () => '1.2.0',
      checkForUpdates: async () => ({
        currentVersion: '1.2.0',
        latestVersion: '1.2.0',
        updateAvailable: false,
        releaseUrl: 'https://github.com/GusCfer/chronos-calendar/releases',
      }),
      getTrayShortcutStatus: async () => ({
        registered: false,
        accelerator: 'Alt+Shift+C',
      }),
    },
  };
}

export const chronosClient: ChronosAPI = window.chronos ?? createFallbackClient();
