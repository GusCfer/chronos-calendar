import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  shell,
  Tray,
} from 'electron';
import type {
  AppBootstrapData,
  AppSettings,
  CreateCalendarInput,
  CreateEventInput,
  GlobalTodoTask,
  ProjectsState,
  UpdateCalendarInput,
  UpdateCheckResult,
  UpdateEventInput,
} from '../shared/types';
import { JsonFileStorage } from './storage/StorageAdapter';
import { GoogleCalendarProvider } from './sync/GoogleCalendarProvider';
import { saveBundledGoogleJson } from './sync/googleOAuthConfig';
import { NotificationScheduler } from './notifications/NotificationScheduler';

const isDevMode =
  process.argv.includes('--dev') || Boolean(process.env.VITE_DEV_SERVER_URL);
const DEV_URL = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5173';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let autoSyncTimer: NodeJS.Timeout | null = null;

let storage: JsonFileStorage;
let googleProvider: GoogleCalendarProvider;
let notificationScheduler: NotificationScheduler;
let trayShortcutRegistered = false;

// Required on Windows for native desktop notifications to show app name cleanly
app.setAppUserModelId('com.chronos.calendar');

function getPublicSettings(): AppSettings {
  const s = storage.getSettings();
  return {
    ...s,
    googleAuth: {
      ...s.googleAuth,
      configured: googleProvider.isConfigured(),
    },
  };
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function buildBootstrapData(): AppBootstrapData {
  return {
    calendars: storage.getCalendars(),
    events: storage.getEvents(),
    settings: getPublicSettings(),
    syncStatus: googleProvider.getStatus(),
    projectsState: storage.getProjectsState(),
    todos: storage.getTodos(),
  };
}

function sendToRenderer(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function applyNativeTheme(mode: AppSettings['theme']): void {
  nativeTheme.themeSource = mode;
}

function toggleWindowVisibility(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isVisible() && !mainWindow.isMinimized() && mainWindow.isFocused()) {
    mainWindow.hide();
  } else {
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.focus();
  }
}

function registerTrayGlobalShortcut(): boolean {
  globalShortcut.unregisterAll();
  trayShortcutRegistered = false;
  const settings = storage.getSettings();
  const accelerator = (settings.trayShortcut || '').trim();
  if (!settings.trayShortcutEnabled || !accelerator) {
    tray?.setToolTip('Chronos Calendar');
    return false;
  }
  try {
    trayShortcutRegistered = globalShortcut.register(accelerator, () => {
      toggleWindowVisibility();
    });
    tray?.setToolTip(
      trayShortcutRegistered
        ? `Chronos Calendar (${accelerator})`
        : 'Chronos Calendar'
    );
  } catch {
    trayShortcutRegistered = false;
  }
  return trayShortcutRegistered;
}

function restartAutoSyncTimer(): void {
  if (autoSyncTimer) {
    clearInterval(autoSyncTimer);
    autoSyncTimer = null;
  }
  const minutes = storage.getSettings().autoSyncIntervalMinutes;
  if (minutes > 0) {
    autoSyncTimer = setInterval(() => {
      if (googleProvider.isConnected()) {
        void googleProvider.syncAll();
      }
    }, minutes * 60_000);
  }
}

function resolveAppIconPath(): string | undefined {
  // Prefer PNG for Electron nativeImage (BrowserWindow/Tray), which always decodes cleanly on Windows
  const candidates = [
    process.resourcesPath
      ? path.join(process.resourcesPath, 'assets', 'icon.png')
      : '',
    path.resolve(__dirname, '../../assets/icon.png'),
    path.resolve(__dirname, '../../dist/logo.png'),
    process.resourcesPath
      ? path.join(process.resourcesPath, 'assets', 'icon.ico')
      : '',
    path.resolve(__dirname, '../../assets/icon.ico'),
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

function loadAppIcon() {
  const iconPath = resolveAppIconPath();
  if (iconPath) {
    const img = nativeImage.createFromPath(iconPath);
    if (!img.isEmpty()) return img;
  }
  return nativeImage.createEmpty();
}

function createTrayIcon(): Tray {
  const appIcon = loadAppIcon();
  const icon = appIcon.isEmpty()
    ? nativeImage.createEmpty()
    : appIcon.resize({ width: 16, height: 16 });
  const t = new Tray(icon);
  t.setToolTip('Chronos Calendar');
  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Abrir Chronos Calendar',
      click: () => {
        mainWindow?.show();
        mainWindow?.focus();
      },
    },
    {
      label: 'Sincronizar com Google agora',
      click: () => {
        void googleProvider.syncAll();
      },
    },
    { type: 'separator' },
    {
      label: 'Sair',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  t.setContextMenu(contextMenu);
  t.on('double-click', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });
  return t;
}

function createMainWindow(): BrowserWindow {
  const settings = storage.getSettings();
  applyNativeTheme(settings.theme);

  const appIcon = loadAppIcon();
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: 'Chronos Calendar',
    icon: appIcon.isEmpty() ? undefined : appIcon,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#141414' : '#ffffff',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.on('focus', () => {
    if (!win.isDestroyed()) {
      win.webContents.focus();
    }
  });

  win.on('close', (e) => {
    if (!isQuitting && storage.getSettings().minimizeToTray) {
      e.preventDefault();
      win.hide();
    }
  });

  if (isDevMode) {
    void win.loadURL(DEV_URL);
  } else {
    void win.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  return win;
}

function registerIpcHandlers(): void {
  ipcMain.handle('chronos:bootstrap', () => buildBootstrapData());

  // Calendars
  ipcMain.handle('chronos:calendars:list', () => storage.getCalendars());
  ipcMain.handle('chronos:calendars:create', (_e, input: CreateCalendarInput) => {
    const created = storage.createCalendar(input);
    if (googleProvider.isConnected() && created.syncEnabled) {
      void googleProvider.syncAll();
    }
    return created;
  });
  ipcMain.handle('chronos:calendars:update', (_e, input: UpdateCalendarInput) => {
    const updated = storage.updateCalendar(input);
    if (googleProvider.isConnected() && updated.syncState === 'pending_update') {
      void googleProvider.syncAll();
    }
    return updated;
  });
  ipcMain.handle('chronos:calendars:delete', (_e, id: string) => {
    storage.deleteCalendar(id);
    if (googleProvider.isConnected()) {
      void googleProvider.syncAll();
    }
    return { ok: true };
  });

  // Events
  ipcMain.handle('chronos:events:list', () => storage.getEvents());
  ipcMain.handle('chronos:events:create', (_e, input: CreateEventInput) => {
    const created = storage.createEvent(input);
    if (googleProvider.isConnected() && created.syncState === 'pending_create') {
      void googleProvider.syncAll();
    }
    return created;
  });
  ipcMain.handle('chronos:events:update', (_e, input: UpdateEventInput) => {
    const updated = storage.updateEvent(input);
    notificationScheduler.resetEvent(updated.id);
    if (
      googleProvider.isConnected() &&
      (updated.syncState === 'pending_update' || updated.syncState === 'pending_create')
    ) {
      void googleProvider.syncAll();
    }
    return updated;
  });
  ipcMain.handle('chronos:events:delete', (_e, id: string) => {
    storage.deleteEvent(id);
    notificationScheduler.resetEvent(id);
    if (googleProvider.isConnected()) {
      void googleProvider.syncAll();
    }
    return { ok: true };
  });

  // Settings
  ipcMain.handle('chronos:settings:get', () => getPublicSettings());
  ipcMain.handle('chronos:settings:update', (_e, partial: Partial<AppSettings>) => {
    storage.updateSettings(partial);
    if (partial.theme) {
      applyNativeTheme(partial.theme);
    }
    if (partial.autoSyncIntervalMinutes !== undefined) {
      restartAutoSyncTimer();
    }
    if (
      partial.trayShortcut !== undefined ||
      partial.trayShortcutEnabled !== undefined
    ) {
      registerTrayGlobalShortcut();
    }
    return getPublicSettings();
  });

  // Google Calendar Sync & OAuth
  ipcMain.handle(
    'chronos:google:saveCredentials',
    (_e, clientId: string, clientSecret: string) => {
      const current = storage.getSettings();
      storage.updateSettings({
        googleAuth: {
          ...current.googleAuth,
          clientId: clientId.trim(),
          clientSecret: clientSecret.trim(),
        },
      });
      return getPublicSettings();
    }
  );

  ipcMain.handle('chronos:google:importCredentialsFile', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'Selecionar arquivo JSON de credenciais do Google Cloud',
      filters: [{ name: 'Google OAuth JSON', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, cancelled: true };
    }
    try {
      const raw = fs.readFileSync(result.filePaths[0], 'utf-8');
      const saved = saveBundledGoogleJson(raw);
      if (saved.ok) {
        sendToRenderer('chronos:sync:dataUpdated', buildBootstrapData());
      }
      return saved;
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Erro ao ler arquivo JSON.',
      };
    }
  });

  ipcMain.handle('chronos:google:importCredentialsText', (_e, rawJson: string) => {
    const saved = saveBundledGoogleJson(rawJson);
    if (saved.ok) {
      sendToRenderer('chronos:sync:dataUpdated', buildBootstrapData());
    }
    return saved;
  });

  ipcMain.handle('chronos:google:connect', async () => {
    return googleProvider.connect();
  });

  ipcMain.handle('chronos:google:disconnect', async () => {
    await googleProvider.disconnect();
    return { ok: true };
  });

  ipcMain.handle('chronos:google:syncNow', async () => {
    return googleProvider.syncAll();
  });

  ipcMain.handle('chronos:google:getStatus', () => googleProvider.getStatus());

  // Notifications
  ipcMain.handle('chronos:notifications:sendTest', () => {
    notificationScheduler.sendTestNotification();
    return { ok: true };
  });

  // Projects Module
  ipcMain.handle('chronos:projects:getState', () => storage.getProjectsState());
  ipcMain.handle('chronos:projects:saveState', (_e, next: ProjectsState) => {
    return storage.saveProjectsState(next);
  });
  ipcMain.handle('chronos:projects:pickNotesDirectory', async () => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Selecionar pasta para salvar as notas (ex: OneDrive / Google Drive)',
      defaultPath: storage.getNotesStorageDir(),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) {
      return { canceled: true };
    }
    const dirPath = res.filePaths[0];
    const info = storage.inspectNotesDirectory(dirPath);
    return {
      canceled: false,
      dirPath,
      ...info,
    };
  });
  ipcMain.handle(
    'chronos:projects:setNotesDirectory',
    (_e, dirPath: string, mode: 'migrate' | 'load') => {
      try {
        const res = storage.setNotesStorageDir(dirPath, mode);
        return {
          ok: true,
          settings: getPublicSettings(),
          projectsState: res.projectsState,
        };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Não foi possível configurar o diretório de notas.',
        };
      }
    }
  );
  ipcMain.handle('chronos:projects:resetNotesDirectory', () => {
    const res = storage.resetNotesStorageDir();
    return {
      ok: true,
      settings: getPublicSettings(),
      projectsState: res.projectsState,
    };
  });
  ipcMain.handle('chronos:projects:reloadNotesFromDirectory', () => {
    return storage.reloadProjectsFromExternalDir();
  });
  ipcMain.handle('chronos:projects:openNotesDirectory', async () => {
    const dir = storage.getNotesStorageDir();
    fs.mkdirSync(dir, { recursive: true });
    await shell.openPath(dir);
    return { ok: true };
  });

  // Todos Module
  ipcMain.handle('chronos:todos:list', () => storage.getTodos());
  ipcMain.handle('chronos:todos:saveAll', (_e, todos: GlobalTodoTask[]) => {
    return storage.saveTodos(todos);
  });

  // System & Auto-update check via GitHub Releases
  ipcMain.handle('chronos:system:openExternal', async (_e, url: string) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      await shell.openExternal(url);
    }
  });

  ipcMain.handle('chronos:system:getAppVersion', () => app.getVersion());

  ipcMain.handle('chronos:system:getTrayShortcutStatus', () => ({
    registered: trayShortcutRegistered,
    accelerator: storage.getSettings().trayShortcut || '',
  }));

  ipcMain.handle('chronos:system:checkForUpdates', async (): Promise<UpdateCheckResult> => {
    const currentVersion = app.getVersion();
    const repoReleasesUrl = 'https://github.com/GusCfer/chronos-calendar/releases';
    try {
      const res = await fetch(
        'https://api.github.com/repos/GusCfer/chronos-calendar/releases/latest',
        {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'Chronos-Calendar-Desktop',
          },
        }
      );
      if (!res.ok) {
        return {
          currentVersion,
          latestVersion: currentVersion,
          updateAvailable: false,
          releaseUrl: repoReleasesUrl,
          error: `GitHub respondeu HTTP ${res.status}`,
        };
      }
      const data = (await res.json()) as {
        tag_name?: string;
        html_url?: string;
        body?: string;
        assets?: Array<{ name?: string; browser_download_url?: string }>;
      };
      const latestVersion = (data.tag_name ?? currentVersion).replace(/^v/i, '');
      const exeAsset = data.assets?.find((a) => a.name?.toLowerCase().endsWith('.exe'));
      return {
        currentVersion,
        latestVersion,
        updateAvailable: compareSemver(latestVersion, currentVersion) > 0,
        releaseUrl: data.html_url || repoReleasesUrl,
        downloadUrl: exeAsset?.browser_download_url,
        releaseNotes: data.body,
      };
    } catch (err) {
      return {
        currentVersion,
        latestVersion: currentVersion,
        updateAvailable: false,
        releaseUrl: repoReleasesUrl,
        error: err instanceof Error ? err.message : 'Falha ao consultar atualizações.',
      };
    }
  });
}

app.whenReady().then(() => {
  storage = new JsonFileStorage();
  googleProvider = new GoogleCalendarProvider(storage, {
    onStatusChange: (status) => sendToRenderer('chronos:sync:status', status),
    onDataChanged: () => sendToRenderer('chronos:sync:dataUpdated', buildBootstrapData()),
  });

  notificationScheduler = new NotificationScheduler(
    storage,
    (payload) => sendToRenderer('chronos:notifications:fired', payload),
    () => {
      if (mainWindow) {
        mainWindow.show();
        mainWindow.focus();
        mainWindow.webContents.focus();
      }
    }
  );

  registerIpcHandlers();
  mainWindow = createMainWindow();
  tray = createTrayIcon();
  registerTrayGlobalShortcut();
  notificationScheduler.start();
  restartAutoSyncTimer();

  // Background sync on startup if connected
  if (googleProvider.isConnected()) {
    setTimeout(() => void googleProvider.syncAll(), 2_500);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    } else {
      mainWindow?.show();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  globalShortcut.unregisterAll();
  notificationScheduler?.stop();
  if (autoSyncTimer) {
    clearInterval(autoSyncTimer);
  }
  tray?.destroy();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !storage?.getSettings().minimizeToTray) {
    app.quit();
  }
});
