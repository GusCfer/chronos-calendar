import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { app, safeStorage } from 'electron';
import type {
  AppSettings,
  CalendarAgenda,
  CalendarEvent,
  CreateCalendarInput,
  CreateEventInput,
  GlobalTodoTask,
  GoogleTokens,
  ProjectsState,
  UpdateCalendarInput,
  UpdateEventInput,
} from '../../shared/types';

export interface DatabaseSchema {
  version: number;
  calendars: CalendarAgenda[];
  events: CalendarEvent[];
  settings: AppSettings;
  projectsState: ProjectsState;
  todos: GlobalTodoTask[];
}

export interface StorageAdapter {
  getCalendars(): CalendarAgenda[];
  getAllCalendarsIncludingDeleted(): CalendarAgenda[];
  getCalendarById(id: string): CalendarAgenda | undefined;
  createCalendar(input: CreateCalendarInput): CalendarAgenda;
  updateCalendar(input: UpdateCalendarInput): CalendarAgenda;
  upsertExternalCalendar(calendar: CalendarAgenda): CalendarAgenda;
  deleteCalendar(id: string): void;
  hardDeleteCalendar(id: string): void;

  getEvents(): CalendarEvent[];
  getAllEventsIncludingDeleted(): CalendarEvent[];
  getEventById(id: string): CalendarEvent | undefined;
  createEvent(input: CreateEventInput): CalendarEvent;
  updateEvent(input: UpdateEventInput): CalendarEvent;
  upsertExternalEvent(event: CalendarEvent): CalendarEvent;
  deleteEvent(id: string): void;
  hardDeleteEvent(id: string): void;

  getSettings(): AppSettings;
  updateSettings(partial: Partial<AppSettings>): AppSettings;

  getGoogleTokens(): GoogleTokens | null;
  saveGoogleTokens(tokens: GoogleTokens | null): void;
  getPendingChangesCount(): number;

  getProjectsState(): ProjectsState;
  saveProjectsState(state: ProjectsState): ProjectsState;
  getNotesStorageDir(): string;
  inspectNotesDirectory(dirPath: string): {
    hasExistingFile: boolean;
    existingProjectsCount: number;
    existingNotesCount: number;
  };
  setNotesStorageDir(
    dirPath: string,
    mode: 'migrate' | 'load'
  ): { settings: AppSettings; projectsState: ProjectsState };
  resetNotesStorageDir(): { settings: AppSettings; projectsState: ProjectsState };
  reloadProjectsFromExternalDir(): { ok: boolean; error?: string; projectsState?: ProjectsState };

  getTodos(): GlobalTodoTask[];
  saveTodos(todos: GlobalTodoTask[]): GlobalTodoTask[];
}

function createDefaultSettings(): AppSettings {
  return {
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
}

function createDefaultProjectsState(): ProjectsState {
  const now = new Date().toISOString();
  const demoProjectId = 'proj-chronos';
  const noteOverviewId = 'note-visao-geral';
  const noteArchId = 'note-arquitetura';
  const noteIdeasId = 'note-ideias';

  return {
    projects: [
      {
        id: demoProjectId,
        parentProjectId: null,
        name: 'Meu Primeiro Projeto',
        description:
          'Projeto inicial — crie subprojetos, folhas em Markdown e conecte tudo no grafo de nodos.',
        color: '#4F46E5',
        x: 340,
        y: 220,
        createdAt: now,
        updatedAt: now,
      },
    ],
    projectLinks: [],
    notes: [
      {
        id: noteOverviewId,
        projectId: demoProjectId,
        folder: '',
        title: 'Visão Geral',
        content: `# Visão Geral do Projeto\n\nBem-vindo ao módulo de **Projetos** do Chronos!\n\n- Digite \`# \` para títulos, \`---\` + Enter para divisão, \`- \` para listas e \`[] \` para checklists.\n- Use \`[[Nome da Folha]]\` para conectar folhas automaticamente no grafo de nodos.\n- Veja também [[Arquitetura]] e [[Ideias Futuras]].\n`,
        x: 240,
        y: 180,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: noteArchId,
        projectId: demoProjectId,
        folder: '',
        title: 'Arquitetura',
        content: `# Arquitetura\n\nLigado a [[Visão Geral]].\n\n---\n\n## Módulos\n- [x] Calendário + Google Sync\n- [x] Projetos, Subprojetos e Grafo de Nodos\n- [x] Terminais em Abas\n`,
        x: 490,
        y: 120,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: noteIdeasId,
        projectId: demoProjectId,
        folder: '',
        title: 'Ideias Futuras',
        content: `# Ideias Futuras\n\nRelacionado à [[Visão Geral]] e [[Arquitetura]].\n\nAnote aqui novas ideias, subprojetos e decisões técnicas.\n`,
        x: 480,
        y: 310,
        createdAt: now,
        updatedAt: now,
      },
    ],
    noteLinks: [],
    todoCategories: [],
    todoItems: [],
  };
}

function createSeedData(): DatabaseSchema {
  const now = new Date();
  const isoNow = now.toISOString();

  const personalId = 'cal-pessoal';
  const workId = 'cal-trabalho';
  const studiesId = 'cal-estudos';

  const calendars: CalendarAgenda[] = [
    {
      id: personalId,
      name: 'Pessoal',
      description: 'Compromissos pessoais, rotina e lazer',
      color: '#2563EB',
      visible: true,
      isPrimary: true,
      defaultReminderMinutes: 15,
      provider: 'local',
      syncEnabled: true,
      syncState: 'local_only',
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      id: workId,
      name: 'Trabalho',
      description: 'Reuniões, entregas e projetos profissionais',
      color: '#059669',
      visible: true,
      defaultReminderMinutes: 10,
      provider: 'local',
      syncEnabled: true,
      syncState: 'local_only',
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      id: studiesId,
      name: 'Estudos & Projetos',
      description: 'Blocos de foco, cursos e desenvolvimento pessoal',
      color: '#7C3AED',
      visible: true,
      defaultReminderMinutes: 15,
      provider: 'local',
      syncEnabled: true,
      syncState: 'local_only',
      createdAt: isoNow,
      updatedAt: isoNow,
    },
  ];

  const todayAt = (hour: number, minute = 0, dayOffset = 0): string => {
    const d = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + dayOffset,
      hour,
      minute,
      0,
      0
    );
    return d.toISOString();
  };

  const events: CalendarEvent[] = [
    {
      id: crypto.randomUUID(),
      calendarId: workId,
      title: 'Planejamento da Semana',
      description: 'Alinhar prioridades, metas e entregas principais.',
      location: 'Google Meet',
      start: todayAt(9, 30, 0),
      end: todayAt(10, 30, 0),
      allDay: false,
      reminders: [15],
      provider: 'local',
      syncState: 'local_only',
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      id: crypto.randomUUID(),
      calendarId: studiesId,
      title: 'Bloco de Foco — Arquitetura',
      description: 'Experimente arrastar na grade semanal para criar ou redimensionar eventos!',
      start: todayAt(14, 0, 0),
      end: todayAt(15, 30, 0),
      allDay: false,
      reminders: [15, 5],
      provider: 'local',
      syncState: 'local_only',
      createdAt: isoNow,
      updatedAt: isoNow,
    },
    {
      id: crypto.randomUUID(),
      calendarId: personalId,
      title: 'Treino / Caminhada',
      description: 'Atividade física ao fim do dia.',
      start: todayAt(18, 0, 1),
      end: todayAt(19, 0, 1),
      allDay: false,
      reminders: [30],
      provider: 'local',
      syncState: 'local_only',
      createdAt: isoNow,
      updatedAt: isoNow,
    },
  ];

  return {
    version: 3,
    calendars,
    events,
    settings: createDefaultSettings(),
    projectsState: createDefaultProjectsState(),
    todos: [],
  };
}

export class JsonFileStorage implements StorageAdapter {
  private readonly defaultDataDir: string;
  private readonly dataFile: string;
  private readonly tokensFile: string;
  private db: DatabaseSchema;

  constructor(baseDir?: string) {
    const dir = baseDir ?? path.join(app.getPath('userData'), 'chronos-data');
    fs.mkdirSync(dir, { recursive: true });
    this.defaultDataDir = dir;
    this.dataFile = path.join(dir, 'database.json');
    this.tokensFile = path.join(dir, 'google-tokens.dat');
    this.db = this.loadDatabase();
  }

  private normalizeProjectsState(raw: Partial<ProjectsState> | undefined): ProjectsState {
    if (!raw) return createDefaultProjectsState();
    return {
      projects: Array.isArray(raw.projects) ? raw.projects : [],
      projectLinks: Array.isArray(raw.projectLinks) ? raw.projectLinks : [],
      notes: Array.isArray(raw.notes) ? raw.notes : [],
      noteLinks: Array.isArray(raw.noteLinks) ? raw.noteLinks : [],
      todoCategories: Array.isArray(raw.todoCategories) ? raw.todoCategories : [],
      todoItems: Array.isArray(raw.todoItems) ? raw.todoItems : [],
    };
  }

  private getExternalNotesFilePath(dirPath?: string): string | null {
    const target = (dirPath ?? this.db?.settings?.notesStorageDir ?? '').trim();
    if (!target) return null;
    return path.join(target, 'chronos-notes.json');
  }

  private loadExternalProjectsState(dirPath: string): ProjectsState | null {
    const filePath = path.join(dirPath, 'chronos-notes.json');
    if (!fs.existsSync(filePath)) return null;
    try {
      const raw = fs.readFileSync(filePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<ProjectsState>;
      return this.normalizeProjectsState(parsed);
    } catch {
      return null;
    }
  }

  private loadDatabase(): DatabaseSchema {
    if (!fs.existsSync(this.dataFile)) {
      const seeded = createSeedData();
      this.writeAtomic(this.dataFile, JSON.stringify(seeded, null, 2));
      return seeded;
    }
    try {
      const raw = fs.readFileSync(this.dataFile, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      const defaults = createDefaultSettings();
      const mergedSettings: AppSettings = {
        ...defaults,
        ...(parsed.settings ?? {}),
        enabledModules: {
          ...defaults.enabledModules,
          ...(parsed.settings?.enabledModules ?? {}),
        },
        googleAuth: {
          ...defaults.googleAuth,
          ...(parsed.settings?.googleAuth ?? {}),
        },
      };
      const defaultProjects = createDefaultProjectsState();
      let projectsState: ProjectsState = parsed.projectsState
        ? this.normalizeProjectsState(parsed.projectsState)
        : defaultProjects;

      // If a custom cloud-synced notes directory is configured, prefer its chronos-notes.json
      const customNotesDir = mergedSettings.notesStorageDir?.trim();
      if (customNotesDir) {
        const externalState = this.loadExternalProjectsState(customNotesDir);
        if (externalState) {
          projectsState = externalState;
        }
      }

      return {
        version: Math.max(3, parsed.version ?? 1),
        calendars: Array.isArray(parsed.calendars) ? parsed.calendars : [],
        events: Array.isArray(parsed.events) ? parsed.events : [],
        settings: mergedSettings,
        projectsState,
        todos: Array.isArray(parsed.todos) ? parsed.todos : [],
      };
    } catch {
      const backup = `${this.dataFile}.corrupted.${Date.now()}`;
      try {
        fs.copyFileSync(this.dataFile, backup);
      } catch {
        // ignore backup failure
      }
      const seeded = createSeedData();
      this.writeAtomic(this.dataFile, JSON.stringify(seeded, null, 2));
      return seeded;
    }
  }

  private persist(): void {
    this.writeAtomic(this.dataFile, JSON.stringify(this.db, null, 2));
  }

  private writeAtomic(targetPath: string, content: string | Buffer): void {
    const tempPath = `${targetPath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tempPath, content);
    try {
      fs.renameSync(tempPath, targetPath);
    } catch {
      // Fallback for cloud-synced folders (OneDrive / Google Drive) that momentarily lock rename
      fs.writeFileSync(targetPath, content);
      try {
        fs.unlinkSync(tempPath);
      } catch {
        // ignore cleanup failure
      }
    }
  }

  getCalendars(): CalendarAgenda[] {
    return this.db.calendars.filter((c) => !c.deleted);
  }

  getAllCalendarsIncludingDeleted(): CalendarAgenda[] {
    return [...this.db.calendars];
  }

  getCalendarById(id: string): CalendarAgenda | undefined {
    return this.db.calendars.find((c) => c.id === id);
  }

  createCalendar(input: CreateCalendarInput): CalendarAgenda {
    const now = new Date().toISOString();
    const shouldSync =
      (input.syncEnabled ?? true) && this.db.settings.googleAuth.connected;

    const calendar: CalendarAgenda = {
      id: crypto.randomUUID(),
      name: input.name.trim() || 'Nova Agenda',
      description: input.description?.trim() ?? '',
      color: input.color || '#2563EB',
      visible: true,
      defaultReminderMinutes:
        input.defaultReminderMinutes ?? this.db.settings.defaultReminderMinutes,
      provider: shouldSync ? 'google' : 'local',
      syncEnabled: input.syncEnabled ?? true,
      syncState: shouldSync ? 'pending_create' : 'local_only',
      createdAt: now,
      updatedAt: now,
    };

    this.db.calendars.push(calendar);
    this.persist();
    return calendar;
  }

  updateCalendar(input: UpdateCalendarInput): CalendarAgenda {
    const idx = this.db.calendars.findIndex((c) => c.id === input.id);
    if (idx === -1) {
      throw new Error(`Agenda não encontrada: ${input.id}`);
    }
    const existing = this.db.calendars[idx];
    const now = new Date().toISOString();

    const metadataChanged =
      (input.name !== undefined && input.name !== existing.name) ||
      (input.description !== undefined && input.description !== existing.description) ||
      (input.color !== undefined && input.color !== existing.color);

    let syncState = existing.syncState;
    if (metadataChanged && existing.provider === 'google' && existing.syncState === 'synced') {
      syncState = 'pending_update';
    }

    const updated: CalendarAgenda = {
      ...existing,
      name: input.name !== undefined ? input.name.trim() : existing.name,
      description:
        input.description !== undefined ? input.description.trim() : existing.description,
      color: input.color !== undefined ? input.color : existing.color,
      visible: input.visible !== undefined ? input.visible : existing.visible,
      defaultReminderMinutes:
        input.defaultReminderMinutes !== undefined
          ? input.defaultReminderMinutes
          : existing.defaultReminderMinutes,
      syncEnabled:
        input.syncEnabled !== undefined ? input.syncEnabled : existing.syncEnabled,
      syncState,
      updatedAt: now,
    };

    this.db.calendars[idx] = updated;
    this.persist();
    return updated;
  }

  upsertExternalCalendar(calendar: CalendarAgenda): CalendarAgenda {
    const idx = this.db.calendars.findIndex(
      (c) =>
        c.id === calendar.id ||
        (calendar.externalId && c.externalId === calendar.externalId)
    );
    if (idx === -1) {
      this.db.calendars.push(calendar);
    } else {
      this.db.calendars[idx] = {
        ...this.db.calendars[idx],
        ...calendar,
        visible: this.db.calendars[idx].visible,
      };
    }
    this.persist();
    return idx === -1 ? calendar : this.db.calendars[idx];
  }

  deleteCalendar(id: string): void {
    const cal = this.db.calendars.find((c) => c.id === id);
    if (!cal) return;

    if (cal.externalId && cal.provider === 'google' && !cal.isPrimary) {
      cal.deleted = true;
      cal.syncState = 'pending_delete';
      cal.updatedAt = new Date().toISOString();
    } else {
      this.db.calendars = this.db.calendars.filter((c) => c.id !== id);
    }

    // Soft-delete or remove child events
    this.db.events = this.db.events
      .map((ev) => {
        if (ev.calendarId !== id) return ev;
        if (ev.externalId && ev.provider === 'google') {
          return {
            ...ev,
            deleted: true,
            syncState: 'pending_delete' as const,
            updatedAt: new Date().toISOString(),
          };
        }
        return null;
      })
      .filter((ev): ev is CalendarEvent => ev !== null);

    this.persist();
  }

  hardDeleteCalendar(id: string): void {
    this.db.calendars = this.db.calendars.filter((c) => c.id !== id);
    this.persist();
  }

  getEvents(): CalendarEvent[] {
    return this.db.events.filter((e) => !e.deleted);
  }

  getAllEventsIncludingDeleted(): CalendarEvent[] {
    return [...this.db.events];
  }

  getEventById(id: string): CalendarEvent | undefined {
    return this.db.events.find((e) => e.id === id);
  }

  createEvent(input: CreateEventInput): CalendarEvent {
    const now = new Date().toISOString();
    const calendar = this.getCalendarById(input.calendarId);
    const shouldSync = Boolean(
      this.db.settings.googleAuth.connected &&
        calendar &&
        calendar.syncEnabled &&
        calendar.provider === 'google'
    );

    const event: CalendarEvent = {
      id: crypto.randomUUID(),
      calendarId: input.calendarId,
      title: input.title.trim() || '(Sem título)',
      description: input.description?.trim() ?? '',
      location: input.location?.trim() || undefined,
      start: input.start,
      end: input.end,
      allDay: Boolean(input.allDay),
      colorOverride: input.colorOverride || undefined,
      reminders:
        input.reminders !== undefined
          ? input.reminders
          : [calendar?.defaultReminderMinutes ?? this.db.settings.defaultReminderMinutes],
      provider: shouldSync ? 'google' : 'local',
      externalCalendarId: calendar?.externalId,
      syncState: shouldSync ? 'pending_create' : 'local_only',
      metadata: input.metadata,
      createdAt: now,
      updatedAt: now,
    };

    this.db.events.push(event);
    this.persist();
    return event;
  }

  updateEvent(input: UpdateEventInput): CalendarEvent {
    const idx = this.db.events.findIndex((e) => e.id === input.id);
    if (idx === -1) {
      throw new Error(`Evento não encontrado: ${input.id}`);
    }
    const existing = this.db.events[idx];
    const now = new Date().toISOString();
    const nextCalendarId = input.calendarId ?? existing.calendarId;
    const calendar = this.getCalendarById(nextCalendarId);

    let syncState = existing.syncState;
    if (existing.provider === 'google' && existing.syncState === 'synced') {
      syncState = 'pending_update';
    } else if (
      existing.provider === 'local' &&
      this.db.settings.googleAuth.connected &&
      calendar?.provider === 'google' &&
      calendar.syncEnabled
    ) {
      syncState = 'pending_create';
    }

    const updated: CalendarEvent = {
      ...existing,
      calendarId: nextCalendarId,
      externalCalendarId: calendar?.externalId ?? existing.externalCalendarId,
      provider:
        calendar?.provider === 'google' && calendar.syncEnabled
          ? 'google'
          : existing.provider,
      title: input.title !== undefined ? input.title.trim() || '(Sem título)' : existing.title,
      description:
        input.description !== undefined ? input.description.trim() : existing.description,
      location:
        input.location !== undefined ? input.location.trim() || undefined : existing.location,
      start: input.start !== undefined ? input.start : existing.start,
      end: input.end !== undefined ? input.end : existing.end,
      allDay: input.allDay !== undefined ? input.allDay : existing.allDay,
      colorOverride:
        input.colorOverride === null
          ? undefined
          : input.colorOverride !== undefined
            ? input.colorOverride
            : existing.colorOverride,
      reminders: input.reminders !== undefined ? input.reminders : existing.reminders,
      metadata: input.metadata !== undefined ? input.metadata : existing.metadata,
      syncState,
      updatedAt: now,
    };

    this.db.events[idx] = updated;
    this.persist();
    return updated;
  }

  upsertExternalEvent(event: CalendarEvent): CalendarEvent {
    const idx = this.db.events.findIndex(
      (e) =>
        e.id === event.id ||
        (event.externalId &&
          e.externalId === event.externalId &&
          e.externalCalendarId === event.externalCalendarId)
    );
    if (idx === -1) {
      this.db.events.push(event);
      this.persist();
      return event;
    }

    const existing = this.db.events[idx];
    // Preserve local pending changes unless caller explicitly passed synced state from push
    if (
      (existing.syncState === 'pending_update' || existing.syncState === 'pending_delete') &&
      event.syncState === 'synced' &&
      existing.id !== event.id
    ) {
      return existing;
    }

    this.db.events[idx] = {
      ...existing,
      ...event,
      id: existing.id,
      metadata: existing.metadata ?? event.metadata,
    };
    this.persist();
    return this.db.events[idx];
  }

  deleteEvent(id: string): void {
    const ev = this.db.events.find((e) => e.id === id);
    if (!ev) return;

    if (ev.externalId && ev.provider === 'google') {
      ev.deleted = true;
      ev.syncState = 'pending_delete';
      ev.updatedAt = new Date().toISOString();
    } else {
      this.db.events = this.db.events.filter((e) => e.id !== id);
    }
    this.persist();
  }

  hardDeleteEvent(id: string): void {
    this.db.events = this.db.events.filter((e) => e.id !== id);
    this.persist();
  }

  getSettings(): AppSettings {
    return this.db.settings;
  }

  updateSettings(partial: Partial<AppSettings>): AppSettings {
    this.db.settings = {
      ...this.db.settings,
      ...partial,
      enabledModules: {
        ...this.db.settings.enabledModules,
        ...(partial.enabledModules ?? {}),
      },
      googleAuth: {
        ...this.db.settings.googleAuth,
        ...(partial.googleAuth ?? {}),
      },
    };
    this.persist();
    return this.db.settings;
  }

  getGoogleTokens(): GoogleTokens | null {
    if (!fs.existsSync(this.tokensFile)) return null;
    try {
      const raw = fs.readFileSync(this.tokensFile);
      let jsonStr: string;
      if (safeStorage.isEncryptionAvailable()) {
        jsonStr = safeStorage.decryptString(raw);
      } else {
        jsonStr = raw.toString('utf-8');
      }
      return JSON.parse(jsonStr) as GoogleTokens;
    } catch {
      return null;
    }
  }

  saveGoogleTokens(tokens: GoogleTokens | null): void {
    if (!tokens) {
      if (fs.existsSync(this.tokensFile)) {
        fs.unlinkSync(this.tokensFile);
      }
      return;
    }
    const jsonStr = JSON.stringify(tokens);
    if (safeStorage.isEncryptionAvailable()) {
      const encrypted = safeStorage.encryptString(jsonStr);
      this.writeAtomic(this.tokensFile, encrypted);
    } else {
      this.writeAtomic(this.tokensFile, jsonStr);
    }
  }

  getPendingChangesCount(): number {
    const pendingCal = this.db.calendars.filter((c) =>
      c.syncState.startsWith('pending_')
    ).length;
    const pendingEv = this.db.events.filter((e) =>
      e.syncState.startsWith('pending_')
    ).length;
    return pendingCal + pendingEv;
  }

  getProjectsState(): ProjectsState {
    return this.db.projectsState;
  }

  saveProjectsState(state: ProjectsState): ProjectsState {
    this.db.projectsState = state;
    this.persist();
    const externalFile = this.getExternalNotesFilePath();
    if (externalFile) {
      try {
        fs.mkdirSync(path.dirname(externalFile), { recursive: true });
        this.writeAtomic(externalFile, JSON.stringify(state, null, 2));
      } catch {
        // Keep local database.json updated even if cloud folder is temporarily unavailable
      }
    }
    return this.db.projectsState;
  }

  getNotesStorageDir(): string {
    return this.db.settings.notesStorageDir?.trim() || this.defaultDataDir;
  }

  inspectNotesDirectory(dirPath: string): {
    hasExistingFile: boolean;
    existingProjectsCount: number;
    existingNotesCount: number;
  } {
    const loaded = this.loadExternalProjectsState(dirPath);
    if (!loaded) {
      return {
        hasExistingFile: false,
        existingProjectsCount: 0,
        existingNotesCount: 0,
      };
    }
    return {
      hasExistingFile: true,
      existingProjectsCount: loaded.projects.length,
      existingNotesCount: loaded.notes.length,
    };
  }

  setNotesStorageDir(
    dirPath: string,
    mode: 'migrate' | 'load'
  ): { settings: AppSettings; projectsState: ProjectsState } {
    const cleanDir = dirPath.trim();
    fs.mkdirSync(cleanDir, { recursive: true });
    const targetFile = path.join(cleanDir, 'chronos-notes.json');

    if (mode === 'load') {
      const external = this.loadExternalProjectsState(cleanDir);
      if (external) {
        this.db.projectsState = external;
      } else {
        this.writeAtomic(targetFile, JSON.stringify(this.db.projectsState, null, 2));
      }
    } else {
      // 'migrate': copy all current notes & projects to the new directory
      this.writeAtomic(targetFile, JSON.stringify(this.db.projectsState, null, 2));
    }

    this.db.settings = {
      ...this.db.settings,
      notesStorageDir: cleanDir,
    };
    this.persist();

    return {
      settings: this.db.settings,
      projectsState: this.db.projectsState,
    };
  }

  resetNotesStorageDir(): { settings: AppSettings; projectsState: ProjectsState } {
    this.db.settings = {
      ...this.db.settings,
      notesStorageDir: undefined,
    };
    this.persist();
    return {
      settings: this.db.settings,
      projectsState: this.db.projectsState,
    };
  }

  reloadProjectsFromExternalDir(): {
    ok: boolean;
    error?: string;
    projectsState?: ProjectsState;
  } {
    const customDir = this.db.settings.notesStorageDir?.trim();
    if (!customDir) {
      return { ok: false, error: 'Nenhuma pasta personalizada configurada.' };
    }
    const loaded = this.loadExternalProjectsState(customDir);
    if (!loaded) {
      return {
        ok: false,
        error: 'Arquivo chronos-notes.json não encontrado ou inválido nessa pasta.',
      };
    }
    this.db.projectsState = loaded;
    this.persist();
    return { ok: true, projectsState: loaded };
  }

  getTodos(): GlobalTodoTask[] {
    return this.db.todos;
  }

  saveTodos(todos: GlobalTodoTask[]): GlobalTodoTask[] {
    this.db.todos = todos;
    this.persist();
    return this.db.todos;
  }
}
