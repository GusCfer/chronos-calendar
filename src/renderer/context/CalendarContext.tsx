import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppNotificationPayload,
  AppSettings,
  CalendarAgenda,
  CalendarEvent,
  CalendarViewType,
  CreateCalendarInput,
  CreateEventInput,
  GlobalTodoTask,
  ProjectsState,
  SyncStatus,
  ThemeMode,
  UpdateCalendarInput,
  UpdateEventInput,
} from '@shared/types';
import { chronosClient } from '@renderer/services/chronosClient';
import { chronosEventBus } from '@renderer/core/eventBus';

interface ToastItem {
  id: string;
  title: string;
  body: string;
  color: string;
}

interface CalendarContextValue {
  loading: boolean;
  calendars: CalendarAgenda[];
  events: CalendarEvent[];
  visibleEvents: CalendarEvent[];
  settings: AppSettings;
  syncStatus: SyncStatus;
  projectsState: ProjectsState;
  updateProjectsState: (next: ProjectsState) => void;
  setProjectsStateDirect: (next: ProjectsState) => void;
  applySettingsDirect: (next: AppSettings) => void;
  todos: GlobalTodoTask[];
  updateTodos: (next: GlobalTodoTask[]) => void;
  activeView: CalendarViewType;
  anchorDate: Date;
  searchQuery: string;
  resolvedTheme: 'light' | 'dark';
  toasts: ToastItem[];
  setActiveView: (view: CalendarViewType) => void;
  setAnchorDate: (date: Date) => void;
  setSearchQuery: (q: string) => void;
  goToToday: () => void;
  dismissToast: (id: string) => void;
  createCalendar: (input: CreateCalendarInput) => Promise<CalendarAgenda>;
  updateCalendar: (input: UpdateCalendarInput) => Promise<CalendarAgenda>;
  deleteCalendar: (id: string) => Promise<void>;
  createEvent: (input: CreateEventInput) => Promise<CalendarEvent>;
  updateEvent: (input: UpdateEventInput) => Promise<CalendarEvent>;
  deleteEvent: (id: string) => Promise<void>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  setTheme: (theme: ThemeMode) => Promise<void>;
  saveGoogleCredentials: (clientId: string, clientSecret: string) => Promise<void>;
  importGoogleCredentialsFile: () => Promise<{ ok: boolean; cancelled?: boolean; error?: string }>;
  importGoogleCredentialsText: (rawJson: string) => Promise<{ ok: boolean; error?: string }>;
  connectGoogle: () => Promise<{ ok: boolean; email?: string; error?: string }>;
  disconnectGoogle: () => Promise<void>;
  syncNow: () => Promise<SyncStatus>;
  sendTestNotification: () => Promise<void>;
}

const DEFAULT_SETTINGS: AppSettings = {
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
};

const CalendarContext = createContext<CalendarContextValue | null>(null);

function resolveThemeMode(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export const CalendarProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [calendars, setCalendars] = useState<CalendarAgenda[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    state: 'idle',
    pendingChanges: 0,
  });
  const [projectsState, setProjectsState] = useState<ProjectsState>({
    projects: [],
    projectLinks: [],
    notes: [],
    noteLinks: [],
    todoCategories: [],
    todoItems: [],
  });
  const [todos, setTodos] = useState<GlobalTodoTask[]>([]);
  const projectsSaveTimer = useRef<number | null>(null);
  const todosSaveTimer = useRef<number | null>(null);
  const [activeView, setActiveViewState] = useState<CalendarViewType>('week');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [searchQuery, setSearchQuery] = useState('');
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() =>
    resolveThemeMode('system')
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((payload: AppNotificationPayload) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [
      ...prev,
      { id, title: payload.title, body: payload.body, color: payload.color },
    ]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 8000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Bootstrap from Electron Main Process
  useEffect(() => {
    let active = true;
    chronosClient
      .bootstrap()
      .then((data) => {
        if (!active) return;
        setCalendars(data.calendars);
        setEvents(data.events);
        setSettings(data.settings);
        setSyncStatus(data.syncStatus);
        if (data.projectsState) {
          setProjectsState(data.projectsState);
        }
        if (Array.isArray(data.todos)) {
          setTodos(data.todos);
        }
        setActiveViewState(data.settings.defaultView || 'week');
        setLoading(false);
      })
      .catch((err) => {
        console.error('Failed to bootstrap Chronos:', err);
        setLoading(false);
      });

    const unsubSyncStatus = chronosClient.sync.onStatusChanged((nextStatus) => {
      setSyncStatus(nextStatus);
    });

    const unsubData = chronosClient.sync.onDataUpdated((data) => {
      setCalendars(data.calendars);
      setEvents(data.events);
      setSettings(data.settings);
      setSyncStatus(data.syncStatus);
    });

    const unsubReminder = chronosClient.notifications.onReminderFired((payload) => {
      pushToast(payload);
      chronosEventBus.emit('notification:fired', payload);
    });

    return () => {
      active = false;
      unsubSyncStatus();
      unsubData();
      unsubReminder();
    };
  }, [pushToast]);

  // Apply light/dark class on <html>
  useEffect(() => {
    const apply = () => {
      const next = resolveThemeMode(settings.theme);
      setResolvedTheme(next);
      document.documentElement.classList.toggle('dark', next === 'dark');
    };
    apply();

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (settings.theme === 'system') apply();
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [settings.theme]);

  const setActiveView = useCallback((view: CalendarViewType) => {
    setActiveViewState(view);
    chronosEventBus.emit('view:changed', { view });
  }, []);

  const goToToday = useCallback(() => {
    setAnchorDate(new Date());
  }, []);

  const createCalendar = useCallback(async (input: CreateCalendarInput) => {
    const created = await chronosClient.calendars.create(input);
    setCalendars((prev) => [...prev, created]);
    chronosEventBus.emit('calendar:created', created);
    return created;
  }, []);

  const updateCalendar = useCallback(async (input: UpdateCalendarInput) => {
    const updated = await chronosClient.calendars.update(input);
    setCalendars((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    chronosEventBus.emit('calendar:updated', updated);
    return updated;
  }, []);

  const deleteCalendar = useCallback(async (id: string) => {
    await chronosClient.calendars.delete(id);
    setCalendars((prev) => prev.filter((c) => c.id !== id));
    setEvents((prev) => prev.filter((e) => e.calendarId !== id));
    chronosEventBus.emit('calendar:deleted', { id });
  }, []);

  const createEvent = useCallback(async (input: CreateEventInput) => {
    const created = await chronosClient.events.create(input);
    setEvents((prev) => [...prev, created]);
    chronosEventBus.emit('event:created', created);
    return created;
  }, []);

  const updateEvent = useCallback(async (input: UpdateEventInput) => {
    const updated = await chronosClient.events.update(input);
    setEvents((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    chronosEventBus.emit('event:updated', updated);
    return updated;
  }, []);

  const deleteEvent = useCallback(async (id: string) => {
    await chronosClient.events.delete(id);
    setEvents((prev) => prev.filter((e) => e.id !== id));
    chronosEventBus.emit('event:deleted', { id });
  }, []);

  const updateSettings = useCallback(async (partial: Partial<AppSettings>) => {
    const updated = await chronosClient.settings.update(partial);
    setSettings(updated);
    return updated;
  }, []);

  const setTheme = useCallback(
    async (theme: ThemeMode) => {
      await updateSettings({ theme });
    },
    [updateSettings]
  );

  const saveGoogleCredentials = useCallback(async (clientId: string, clientSecret: string) => {
    const updated = await chronosClient.google.saveCredentials(clientId, clientSecret);
    setSettings(updated);
  }, []);

  const importGoogleCredentialsFile = useCallback(async () => {
    const res = await chronosClient.google.importCredentialsFile();
    if (res.ok) {
      const fresh = await chronosClient.bootstrap();
      setSettings(fresh.settings);
    }
    return res;
  }, []);

  const importGoogleCredentialsText = useCallback(async (rawJson: string) => {
    const res = await chronosClient.google.importCredentialsText(rawJson);
    if (res.ok) {
      const fresh = await chronosClient.bootstrap();
      setSettings(fresh.settings);
    }
    return res;
  }, []);

  const connectGoogle = useCallback(async () => {
    const res = await chronosClient.google.connect();
    const fresh = await chronosClient.bootstrap();
    setCalendars(fresh.calendars);
    setEvents(fresh.events);
    setSettings(fresh.settings);
    setSyncStatus(fresh.syncStatus);
    return res;
  }, []);

  const disconnectGoogle = useCallback(async () => {
    await chronosClient.google.disconnect();
    const fresh = await chronosClient.bootstrap();
    setCalendars(fresh.calendars);
    setEvents(fresh.events);
    setSettings(fresh.settings);
    setSyncStatus(fresh.syncStatus);
  }, []);

  const syncNow = useCallback(async () => {
    const status = await chronosClient.google.syncNow();
    setSyncStatus(status);
    return status;
  }, []);

  const sendTestNotification = useCallback(async () => {
    await chronosClient.notifications.sendTest();
  }, []);

  const updateProjectsState = useCallback((next: ProjectsState) => {
    setProjectsState(next);
    if (projectsSaveTimer.current !== null) {
      window.clearTimeout(projectsSaveTimer.current);
    }
    projectsSaveTimer.current = window.setTimeout(() => {
      void chronosClient.projects.saveState(next);
    }, 180);
  }, []);

  const setProjectsStateDirect = useCallback((next: ProjectsState) => {
    setProjectsState(next);
  }, []);

  const applySettingsDirect = useCallback((next: AppSettings) => {
    setSettings(next);
  }, []);

  const updateTodos = useCallback((next: GlobalTodoTask[]) => {
    setTodos(next);
    if (todosSaveTimer.current !== null) {
      window.clearTimeout(todosSaveTimer.current);
    }
    todosSaveTimer.current = window.setTimeout(() => {
      void chronosClient.todos.saveAll(next);
    }, 120);
  }, []);

  const visibleEvents = useMemo(() => {
    const visibleCalIds = new Set(calendars.filter((c) => c.visible).map((c) => c.id));
    const q = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (ev.deleted) return false;
      if (!visibleCalIds.has(ev.calendarId)) return false;
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.description.toLowerCase().includes(q) ||
        (ev.location && ev.location.toLowerCase().includes(q))
      );
    });
  }, [calendars, events, searchQuery]);

  const value = useMemo<CalendarContextValue>(
    () => ({
      loading,
      calendars,
      events,
      visibleEvents,
      settings,
      syncStatus,
      projectsState,
      updateProjectsState,
      setProjectsStateDirect,
      applySettingsDirect,
      todos,
      updateTodos,
      activeView,
      anchorDate,
      searchQuery,
      resolvedTheme,
      toasts,
      setActiveView,
      setAnchorDate,
      setSearchQuery,
      goToToday,
      dismissToast,
      createCalendar,
      updateCalendar,
      deleteCalendar,
      createEvent,
      updateEvent,
      deleteEvent,
      updateSettings,
      setTheme,
      saveGoogleCredentials,
      importGoogleCredentialsFile,
      importGoogleCredentialsText,
      connectGoogle,
      disconnectGoogle,
      syncNow,
      sendTestNotification,
    }),
    [
      loading,
      calendars,
      events,
      visibleEvents,
      settings,
      syncStatus,
      projectsState,
      updateProjectsState,
      setProjectsStateDirect,
      applySettingsDirect,
      todos,
      updateTodos,
      activeView,
      anchorDate,
      searchQuery,
      resolvedTheme,
      toasts,
      setActiveView,
      goToToday,
      dismissToast,
      createCalendar,
      updateCalendar,
      deleteCalendar,
      createEvent,
      updateEvent,
      deleteEvent,
      updateSettings,
      setTheme,
      saveGoogleCredentials,
      importGoogleCredentialsFile,
      importGoogleCredentialsText,
      connectGoogle,
      disconnectGoogle,
      syncNow,
      sendTestNotification,
    ]
  );

  return <CalendarContext.Provider value={value}>{children}</CalendarContext.Provider>;
};

export function useCalendar(): CalendarContextValue {
  const ctx = useContext(CalendarContext);
  if (!ctx) {
    throw new Error('useCalendar must be used inside CalendarProvider');
  }
  return ctx;
}
