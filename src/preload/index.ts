import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppBootstrapData,
  AppNotificationPayload,
  AppSettings,
  ChronosAPI,
  CreateCalendarInput,
  CreateEventInput,
  ProjectsState,
  SyncStatus,
  TerminalCreateInput,
  TerminalExitEvent,
  TerminalOutputEvent,
  UpdateCalendarInput,
  UpdateEventInput,
} from '../shared/types';

const chronosApi: ChronosAPI = {
  bootstrap: () => ipcRenderer.invoke('chronos:bootstrap'),

  calendars: {
    list: () => ipcRenderer.invoke('chronos:calendars:list'),
    create: (input: CreateCalendarInput) =>
      ipcRenderer.invoke('chronos:calendars:create', input),
    update: (input: UpdateCalendarInput) =>
      ipcRenderer.invoke('chronos:calendars:update', input),
    delete: (id: string) => ipcRenderer.invoke('chronos:calendars:delete', id),
  },

  events: {
    list: () => ipcRenderer.invoke('chronos:events:list'),
    create: (input: CreateEventInput) => ipcRenderer.invoke('chronos:events:create', input),
    update: (input: UpdateEventInput) => ipcRenderer.invoke('chronos:events:update', input),
    delete: (id: string) => ipcRenderer.invoke('chronos:events:delete', id),
  },

  settings: {
    get: () => ipcRenderer.invoke('chronos:settings:get'),
    update: (partial: Partial<AppSettings>) =>
      ipcRenderer.invoke('chronos:settings:update', partial),
  },

  google: {
    saveCredentials: (clientId: string, clientSecret: string) =>
      ipcRenderer.invoke('chronos:google:saveCredentials', clientId, clientSecret),
    importCredentialsFile: () =>
      ipcRenderer.invoke('chronos:google:importCredentialsFile'),
    connect: () => ipcRenderer.invoke('chronos:google:connect'),
    disconnect: () => ipcRenderer.invoke('chronos:google:disconnect'),
    syncNow: () => ipcRenderer.invoke('chronos:google:syncNow'),
    getStatus: () => ipcRenderer.invoke('chronos:google:getStatus'),
  },

  notifications: {
    sendTest: () => ipcRenderer.invoke('chronos:notifications:sendTest'),
    onReminderFired: (cb) => {
      const listener = (_e: Electron.IpcRendererEvent, payload: AppNotificationPayload) =>
        cb(payload);
      ipcRenderer.on('chronos:notifications:fired', listener);
      return () => ipcRenderer.removeListener('chronos:notifications:fired', listener);
    },
  },

  sync: {
    onStatusChanged: (cb) => {
      const listener = (_e: Electron.IpcRendererEvent, status: SyncStatus) => cb(status);
      ipcRenderer.on('chronos:sync:status', listener);
      return () => ipcRenderer.removeListener('chronos:sync:status', listener);
    },
    onDataUpdated: (cb) => {
      const listener = (_e: Electron.IpcRendererEvent, data: AppBootstrapData) => cb(data);
      ipcRenderer.on('chronos:sync:dataUpdated', listener);
      return () => ipcRenderer.removeListener('chronos:sync:dataUpdated', listener);
    },
  },

  projects: {
    getState: () => ipcRenderer.invoke('chronos:projects:getState'),
    saveState: (next: ProjectsState) =>
      ipcRenderer.invoke('chronos:projects:saveState', next),
  },

  terminals: {
    create: (input?: TerminalCreateInput) =>
      ipcRenderer.invoke('chronos:terminals:create', input),
    write: (id: string, input: string) =>
      ipcRenderer.invoke('chronos:terminals:write', id, input),
    interrupt: (id: string) => ipcRenderer.invoke('chronos:terminals:interrupt', id),
    kill: (id: string) => ipcRenderer.invoke('chronos:terminals:kill', id),
    pickDirectory: () => ipcRenderer.invoke('chronos:terminals:pickDirectory'),
    onOutput: (cb) => {
      const listener = (_e: Electron.IpcRendererEvent, ev: TerminalOutputEvent) => cb(ev);
      ipcRenderer.on('chronos:terminals:output', listener);
      return () => ipcRenderer.removeListener('chronos:terminals:output', listener);
    },
    onExit: (cb) => {
      const listener = (_e: Electron.IpcRendererEvent, ev: TerminalExitEvent) => cb(ev);
      ipcRenderer.on('chronos:terminals:exit', listener);
      return () => ipcRenderer.removeListener('chronos:terminals:exit', listener);
    },
  },

  system: {
    openExternal: (url: string) => ipcRenderer.invoke('chronos:system:openExternal', url),
    getAppVersion: () => ipcRenderer.invoke('chronos:system:getAppVersion'),
    checkForUpdates: () => ipcRenderer.invoke('chronos:system:checkForUpdates'),
    getTrayShortcutStatus: () =>
      ipcRenderer.invoke('chronos:system:getTrayShortcutStatus'),
  },
};

contextBridge.exposeInMainWorld('chronos', chronosApi);
