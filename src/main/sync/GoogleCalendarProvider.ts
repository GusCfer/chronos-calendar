import crypto from 'node:crypto';
import http from 'node:http';
import { shell } from 'electron';
import type { AddressInfo } from 'node:net';
import type {
  CalendarAgenda,
  CalendarEvent,
  GoogleTokens,
  SyncStatus,
} from '../../shared/types';
import type { StorageAdapter } from '../storage/StorageAdapter';
import type { SyncProvider } from './SyncProvider';
import { resolveGoogleOAuthConfig } from './googleOAuthConfig';
import {
  googleEventColorIdToHex,
  hexToClosestGoogleEventColorId,
} from '../../shared/colors';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_CALENDAR_API = 'https://www.googleapis.com/calendar/v3';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo';
const OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
].join(' ');

interface GoogleCalendarListItem {
  id: string;
  summary?: string;
  description?: string;
  colorId?: string;
  backgroundColor?: string;
  foregroundColor?: string;
  primary?: boolean;
  accessRole?: string;
  defaultReminders?: Array<{ method: string; minutes: number }>;
}

interface GoogleEventResource {
  id: string;
  etag?: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  colorId?: string;
  start?: { dateTime?: string; date?: string; timeZone?: string };
  end?: { dateTime?: string; date?: string; timeZone?: string };
  reminders?: {
    useDefault?: boolean;
    overrides?: Array<{ method: string; minutes: number }>;
  };
  updated?: string;
}

interface GoogleColorsResponse {
  calendar?: Record<string, { background: string; foreground?: string }>;
  event?: Record<string, { background: string; foreground?: string }>;
}

function base64UrlEncode(buf: Buffer): string {
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function addOneDayToDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + 1));
  return dt.toISOString().slice(0, 10);
}

function subtractOneDayFromDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) - 1));
  return dt.toISOString().slice(0, 10);
}

export class GoogleCalendarProvider implements SyncProvider {
  readonly id = 'google';
  readonly displayName = 'Google Calendar';

  private status: SyncStatus;
  private syncing = false;
  private remoteEventColors?: Record<string, { background: string; foreground?: string }>;
  private remoteCalendarColors?: Record<string, { background: string; foreground?: string }>;
  private onStatusChange?: (status: SyncStatus) => void;
  private onDataChanged?: () => void;

  constructor(
    private readonly storage: StorageAdapter,
    callbacks?: {
      onStatusChange?: (status: SyncStatus) => void;
      onDataChanged?: () => void;
    }
  ) {
    this.onStatusChange = callbacks?.onStatusChange;
    this.onDataChanged = callbacks?.onDataChanged;
    const settings = this.storage.getSettings();
    this.status = {
      state: 'idle',
      lastSyncAt: settings.googleAuth.lastSyncAt,
      pendingChanges: this.storage.getPendingChangesCount(),
    };
  }

  private emitStatus(next: Partial<SyncStatus>): SyncStatus {
    this.status = {
      ...this.status,
      ...next,
      pendingChanges: this.storage.getPendingChangesCount(),
    };
    this.onStatusChange?.(this.status);
    return this.status;
  }

  isConnected(): boolean {
    const settings = this.storage.getSettings();
    const tokens = this.storage.getGoogleTokens();
    return Boolean(settings.googleAuth.connected && tokens?.accessToken);
  }

  getStatus(): SyncStatus {
    return {
      ...this.status,
      pendingChanges: this.storage.getPendingChangesCount(),
    };
  }

  isConfigured(): boolean {
    const settings = this.storage.getSettings();
    return Boolean(resolveGoogleOAuthConfig(settings.googleAuth));
  }

  async connect(): Promise<{ ok: boolean; email?: string; error?: string }> {
    const settings = this.storage.getSettings();
    const oauthConfig = resolveGoogleOAuthConfig(settings.googleAuth);

    if (!oauthConfig) {
      return {
        ok: false,
        error:
          'Arquivo de credenciais do Google Cloud (google-oauth.json) ainda não foi configurado no aplicativo.',
      };
    }

    const { clientId, clientSecret } = oauthConfig;

    const codeVerifier = base64UrlEncode(crypto.randomBytes(32));
    const codeChallenge = base64UrlEncode(
      crypto.createHash('sha256').update(codeVerifier).digest()
    );
    const oauthState = base64UrlEncode(crypto.randomBytes(16));

    try {
      const { code, redirectUri } = await this.runLoopbackAuthFlow({
        clientId,
        codeChallenge,
        oauthState,
      });

      const tokenBody = new URLSearchParams({
        client_id: clientId,
        code,
        code_verifier: codeVerifier,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
      });
      if (clientSecret) {
        tokenBody.set('client_secret', clientSecret);
      }

      const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: tokenBody.toString(),
      });

      if (!tokenRes.ok) {
        const errText = await tokenRes.text();
        return {
          ok: false,
          error: `Falha ao trocar código OAuth (${tokenRes.status}): ${errText}`,
        };
      }

      const tokenJson = (await tokenRes.json()) as {
        access_token: string;
        refresh_token?: string;
        expires_in: number;
        scope?: string;
      };

      const tokens: GoogleTokens = {
        accessToken: tokenJson.access_token,
        refreshToken: tokenJson.refresh_token,
        expiresAt: Date.now() + (tokenJson.expires_in - 60) * 1000,
        scope: tokenJson.scope,
      };
      this.storage.saveGoogleTokens(tokens);

      // Fetch profile info
      let userEmail: string | undefined;
      let userName: string | undefined;
      try {
        const profileRes = await fetch(GOOGLE_USERINFO_URL, {
          headers: { Authorization: `Bearer ${tokens.accessToken}` },
        });
        if (profileRes.ok) {
          const profile = (await profileRes.json()) as {
            email?: string;
            name?: string;
          };
          userEmail = profile.email;
          userName = profile.name;
        }
      } catch {
        // non-fatal
      }

      this.storage.updateSettings({
        googleAuth: {
          ...this.storage.getSettings().googleAuth,
          connected: true,
          userEmail,
          userName,
        },
      });

      // Immediately perform initial synchronization
      await this.syncAll();

      return { ok: true, email: userEmail };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, error: message };
    }
  }

  private runLoopbackAuthFlow(params: {
    clientId: string;
    codeChallenge: string;
    oauthState: string;
  }): Promise<{ code: string; redirectUri: string }> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const server = http.createServer((req, res) => {
        if (!req.url) return;
        const url = new URL(req.url, 'http://127.0.0.1');
        if (url.pathname !== '/oauth/callback') {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }

        const error = url.searchParams.get('error');
        const code = url.searchParams.get('code');
        const state = url.searchParams.get('state');

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        if (error || !code || state !== params.oauthState) {
          res.end(`
            <html><body style="font-family:Segoe UI,sans-serif;text-align:center;padding:48px;background:#0f172a;color:#f8fafc;">
              <h2>Autenticação cancelada ou inválida</h2>
              <p>Você já pode fechar esta aba e retornar ao Chronos Calendar.</p>
            </body></html>
          `);
          cleanup();
          if (!settled) {
            settled = true;
            reject(
              new Error(
                error
                  ? `Google recusou o acesso: ${error}`
                  : 'Resposta OAuth inválida ou estado incorreto.'
              )
            );
          }
          return;
        }

        res.end(`
          <html><body style="font-family:Segoe UI,sans-serif;text-align:center;padding:48px;background:#0f172a;color:#f8fafc;">
            <h2 style="color:#34d399;">Conta Google conectada com sucesso!</h2>
            <p>A sincronização foi iniciada. Você pode fechar esta aba e voltar ao Chronos Calendar.</p>
          </body></html>
        `);

        const addr = server.address() as AddressInfo;
        const redirectUri = `http://127.0.0.1:${addr.port}/oauth/callback`;
        cleanup();
        if (!settled) {
          settled = true;
          resolve({ code, redirectUri });
        }
      });

      const timeout = setTimeout(() => {
        cleanup();
        if (!settled) {
          settled = true;
          reject(new Error('Tempo limite excedido aguardando autorização no navegador.'));
        }
      }, 3 * 60 * 1000);

      const cleanup = () => {
        clearTimeout(timeout);
        try {
          server.close();
        } catch {
          // ignore
        }
      };

      server.on('error', (err) => {
        cleanup();
        if (!settled) {
          settled = true;
          reject(err);
        }
      });

      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        const redirectUri = `http://127.0.0.1:${addr.port}/oauth/callback`;
        const authUrl = new URL(GOOGLE_AUTH_URL);
        authUrl.searchParams.set('client_id', params.clientId);
        authUrl.searchParams.set('redirect_uri', redirectUri);
        authUrl.searchParams.set('response_type', 'code');
        authUrl.searchParams.set('scope', OAUTH_SCOPES);
        authUrl.searchParams.set('access_type', 'offline');
        authUrl.searchParams.set('prompt', 'consent');
        authUrl.searchParams.set('state', params.oauthState);
        authUrl.searchParams.set('code_challenge', params.codeChallenge);
        authUrl.searchParams.set('code_challenge_method', 'S256');

        void shell.openExternal(authUrl.toString());
      });
    });
  }

  async disconnect(): Promise<void> {
    this.storage.saveGoogleTokens(null);
    const settings = this.storage.getSettings();
    this.storage.updateSettings({
      googleAuth: {
        ...settings.googleAuth,
        connected: false,
        userEmail: undefined,
        userName: undefined,
      },
    });
    this.emitStatus({
      state: 'idle',
      message: 'Desconectado do Google Calendar',
    });
    this.onDataChanged?.();
  }

  private async getValidAccessToken(): Promise<string> {
    const tokens = this.storage.getGoogleTokens();
    if (!tokens?.accessToken) {
      throw new Error('Conta Google não conectada.');
    }

    if (Date.now() < tokens.expiresAt) {
      return tokens.accessToken;
    }

    if (!tokens.refreshToken) {
      throw new Error('Sessão do Google expirou. Reconecte sua conta nas Configurações.');
    }

    const settings = this.storage.getSettings();
    const oauthConfig = resolveGoogleOAuthConfig(settings.googleAuth);
    if (!oauthConfig) {
      throw new Error('Credenciais do Google não encontradas.');
    }
    const body = new URLSearchParams({
      client_id: oauthConfig.clientId,
      grant_type: 'refresh_token',
      refresh_token: tokens.refreshToken,
    });
    if (oauthConfig.clientSecret) {
      body.set('client_secret', oauthConfig.clientSecret);
    }

    const res = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Falha ao renovar token do Google (${res.status}): ${text}`);
    }

    const refreshed = (await res.json()) as {
      access_token: string;
      expires_in: number;
      scope?: string;
    };

    const nextTokens: GoogleTokens = {
      ...tokens,
      accessToken: refreshed.access_token,
      expiresAt: Date.now() + (refreshed.expires_in - 60) * 1000,
      scope: refreshed.scope ?? tokens.scope,
    };
    this.storage.saveGoogleTokens(nextTokens);
    return nextTokens.accessToken;
  }

  private async apiRequest<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T | null> {
    const token = await this.getValidAccessToken();
    const res = await fetch(`${GOOGLE_CALENDAR_API}${endpoint}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(options.headers ?? {}),
      },
    });

    if (res.status === 204) {
      return null;
    }

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Google Calendar API (${res.status}): ${text}`);
    }

    return (await res.json()) as T;
  }

  async syncAll(): Promise<SyncStatus> {
    if (!this.isConnected()) {
      return this.emitStatus({
        state: 'idle',
        message: 'Google Calendar não conectado (modo local ativo)',
      });
    }

    if (this.syncing) {
      return this.getStatus();
    }

    this.syncing = true;
    this.emitStatus({ state: 'syncing', message: 'Sincronizando com o Google Calendar...' });

    try {
      // 0. Fetch Google's official calendar/event color palette for accurate color mapping
      await this.fetchColorPalette();

      // 1. Push pending local calendar changes
      await this.pushPendingCalendars();

      // 2. Pull Google calendars list
      await this.pullCalendars();

      // 3. Push pending local event changes
      await this.pushPendingEvents();

      // 4. Pull remote events for all visible/synced Google calendars (window: -6 months to +18 months)
      await this.pullEvents();

      const nowIso = new Date().toISOString();
      const settings = this.storage.getSettings();
      this.storage.updateSettings({
        googleAuth: {
          ...settings.googleAuth,
          lastSyncAt: nowIso,
        },
      });

      this.onDataChanged?.();
      return this.emitStatus({
        state: 'success',
        lastSyncAt: nowIso,
        message: 'Sincronizado com o Google Calendar',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return this.emitStatus({
        state: 'error',
        message,
      });
    } finally {
      this.syncing = false;
    }
  }

  private async fetchColorPalette(): Promise<void> {
    if (this.remoteEventColors && this.remoteCalendarColors) return;
    try {
      const palette = await this.apiRequest<GoogleColorsResponse>('/colors');
      if (palette?.event) {
        this.remoteEventColors = palette.event;
      }
      if (palette?.calendar) {
        this.remoteCalendarColors = palette.calendar;
      }
    } catch {
      // Fall back to built-in Google Calendar color palette in shared/colors.ts
    }
  }

  private async pushPendingCalendars(): Promise<void> {
    const allCalendars = this.storage.getAllCalendarsIncludingDeleted();

    for (const cal of allCalendars) {
      if (cal.provider !== 'google') continue;

      if (cal.syncState === 'pending_create') {
        const created = await this.apiRequest<{ id: string; summary?: string }>(
          '/calendars',
          {
            method: 'POST',
            body: JSON.stringify({
              summary: cal.name,
              description: cal.description,
              timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            }),
          }
        );

        if (created?.id) {
          // Also apply color on calendarList
          try {
            await this.apiRequest(
              `/users/me/calendarList/${encodeURIComponent(created.id)}?colorRgbFormat=true`,
              {
                method: 'PATCH',
                body: JSON.stringify({
                  backgroundColor: cal.color,
                  foregroundColor: '#ffffff',
                }),
              }
            );
          } catch {
            // Color update is optional
          }

          this.storage.upsertExternalCalendar({
            ...cal,
            externalId: created.id,
            syncState: 'synced',
            updatedAt: new Date().toISOString(),
          });
        }
      } else if (cal.syncState === 'pending_update' && cal.externalId) {
        // Update calendar name/description (may be read-only on shared calendars)
        try {
          await this.apiRequest(`/calendars/${encodeURIComponent(cal.externalId)}`, {
            method: 'PATCH',
            body: JSON.stringify({
              summary: cal.name,
              description: cal.description,
            }),
          });
        } catch {
          // Proceed to update user's personal calendarList color even if calendar metadata is read-only
        }
        // Always update calendar color on user's calendarList (RGB hex format supported by Google Calendar API)
        try {
          await this.apiRequest(
            `/users/me/calendarList/${encodeURIComponent(cal.externalId)}?colorRgbFormat=true`,
            {
              method: 'PATCH',
              body: JSON.stringify({
                backgroundColor: cal.color,
                foregroundColor: '#ffffff',
              }),
            }
          );
        } catch {
          // ignore color error if rejected
        }
        this.storage.upsertExternalCalendar({
          ...cal,
          syncState: 'synced',
          updatedAt: new Date().toISOString(),
        });
      } else if (cal.syncState === 'pending_delete' && cal.externalId) {
        try {
          await this.apiRequest(`/calendars/${encodeURIComponent(cal.externalId)}`, {
            method: 'DELETE',
          });
        } catch {
          // May already be deleted remotely
        }
        this.storage.hardDeleteCalendar(cal.id);
      }
    }
  }

  private async pullCalendars(): Promise<void> {
    const data = await this.apiRequest<{ items?: GoogleCalendarListItem[] }>(
      '/users/me/calendarList'
    );
    const items = data?.items ?? [];
    const nowIso = new Date().toISOString();

    for (const item of items) {
      const defaultReminder = item.defaultReminders?.[0]?.minutes ?? 15;
      const existing = this.storage
        .getAllCalendarsIncludingDeleted()
        .find((c) => c.externalId === item.id);

      if (existing && existing.syncState.startsWith('pending_')) {
        continue;
      }

      const resolvedColor =
        item.backgroundColor ||
        (item.colorId ? this.remoteCalendarColors?.[item.colorId]?.background : undefined) ||
        existing?.color ||
        '#2563EB';

      const agenda: CalendarAgenda = {
        id: existing?.id ?? `gcal-${crypto.createHash('sha1').update(item.id).digest('hex').slice(0, 12)}`,
        name: item.summary || 'Google Calendar',
        description: item.description || '',
        color: resolvedColor,
        visible: existing?.visible ?? true,
        isPrimary: Boolean(item.primary),
        defaultReminderMinutes: existing?.defaultReminderMinutes ?? defaultReminder,
        provider: 'google',
        externalId: item.id,
        syncEnabled: existing?.syncEnabled ?? true,
        syncState: 'synced',
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
      };
      this.storage.upsertExternalCalendar(agenda);
    }
  }

  private buildGoogleEventPayload(ev: CalendarEvent, isPatch = false) {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const start = ev.allDay
      ? { date: ev.start.slice(0, 10) }
      : { dateTime: new Date(ev.start).toISOString(), timeZone };
    const end = ev.allDay
      ? { date: addOneDayToDateKey(ev.end.slice(0, 10)) }
      : { dateTime: new Date(ev.end).toISOString(), timeZone };

    const mappedColorId = ev.colorOverride
      ? hexToClosestGoogleEventColorId(ev.colorOverride, this.remoteEventColors)
      : undefined;

    const payload: Record<string, unknown> = {
      summary: ev.title,
      description: ev.description || undefined,
      location: ev.location || undefined,
      start,
      end,
      reminders: {
        useDefault: false,
        overrides: ev.reminders.map((minutes) => ({
          method: 'popup',
          minutes,
        })),
      },
    };

    if (mappedColorId) {
      payload.colorId = mappedColorId;
    } else if (isPatch) {
      // Clear event-level color override on Google Calendar so it uses the calendar's color
      payload.colorId = null;
    }

    return payload;
  }

  private async pushPendingEvents(): Promise<void> {
    const allEvents = this.storage.getAllEventsIncludingDeleted();

    for (const ev of allEvents) {
      const cal = this.storage.getCalendarById(ev.calendarId);
      const targetExternalCalId = cal?.externalId ?? ev.externalCalendarId;
      if (!targetExternalCalId) continue;

      if (ev.syncState === 'pending_create') {
        const created = await this.apiRequest<GoogleEventResource>(
          `/calendars/${encodeURIComponent(targetExternalCalId)}/events`,
          {
            method: 'POST',
            body: JSON.stringify(this.buildGoogleEventPayload(ev)),
          }
        );

        if (created?.id) {
          this.storage.upsertExternalEvent({
            ...ev,
            provider: 'google',
            externalId: created.id,
            externalCalendarId: targetExternalCalId,
            etag: created.etag,
            syncState: 'synced',
            updatedAt: new Date().toISOString(),
          });
        }
      } else if (ev.syncState === 'pending_update' && ev.externalId) {
        const updated = await this.apiRequest<GoogleEventResource>(
          `/calendars/${encodeURIComponent(targetExternalCalId)}/events/${encodeURIComponent(ev.externalId)}`,
          {
            method: 'PATCH',
            body: JSON.stringify(this.buildGoogleEventPayload(ev, true)),
          }
        );

        this.storage.upsertExternalEvent({
          ...ev,
          etag: updated?.etag ?? ev.etag,
          syncState: 'synced',
          updatedAt: new Date().toISOString(),
        });
      } else if (ev.syncState === 'pending_delete' && ev.externalId) {
        try {
          await this.apiRequest(
            `/calendars/${encodeURIComponent(targetExternalCalId)}/events/${encodeURIComponent(ev.externalId)}`,
            { method: 'DELETE' }
          );
        } catch {
          // Ignore 404/410 already deleted remotely
        }
        this.storage.hardDeleteEvent(ev.id);
      }
    }
  }

  private async pullEvents(): Promise<void> {
    const googleCalendars = this.storage
      .getCalendars()
      .filter((c) => c.provider === 'google' && c.externalId && c.syncEnabled);

    const now = new Date();
    const timeMin = new Date(now.getFullYear(), now.getMonth() - 6, 1).toISOString();
    const timeMax = new Date(now.getFullYear(), now.getMonth() + 18, 1).toISOString();

    for (const cal of googleCalendars) {
      if (!cal.externalId) continue;

      const remoteIds = new Set<string>();
      let pageToken: string | undefined;

      do {
        const query = new URLSearchParams({
          singleEvents: 'true',
          orderBy: 'startTime',
          timeMin,
          timeMax,
          maxResults: '500',
        });
        if (pageToken) {
          query.set('pageToken', pageToken);
        }

        const response = await this.apiRequest<{
          items?: GoogleEventResource[];
          nextPageToken?: string;
        }>(`/calendars/${encodeURIComponent(cal.externalId)}/events?${query.toString()}`);

        const items = response?.items ?? [];
        pageToken = response?.nextPageToken;

        for (const item of items) {
          if (item.status === 'cancelled' || !item.start || !item.end) continue;
          remoteIds.add(item.id);

          const allDay = Boolean(item.start.date && !item.start.dateTime);
          const start = allDay
            ? item.start.date!
            : new Date(item.start.dateTime!).toISOString();
          const end = allDay
            ? subtractOneDayFromDateKey(item.end.date || item.start.date!)
            : new Date(item.end.dateTime!).toISOString();

          const reminders = item.reminders?.useDefault
            ? [cal.defaultReminderMinutes]
            : (item.reminders?.overrides ?? [])
                .filter((r) => r.method === 'popup')
                .map((r) => r.minutes);

          const event: CalendarEvent = {
            id: `gev-${crypto.createHash('sha1').update(`${cal.externalId}:${item.id}`).digest('hex').slice(0, 16)}`,
            calendarId: cal.id,
            title: item.summary || '(Sem título)',
            description: item.description || '',
            location: item.location,
            start,
            end: allDay && end < start ? start : end,
            allDay,
            colorOverride: googleEventColorIdToHex(item.colorId, this.remoteEventColors),
            reminders,
            provider: 'google',
            externalId: item.id,
            externalCalendarId: cal.externalId,
            etag: item.etag,
            syncState: 'synced',
            createdAt: item.updated ?? new Date().toISOString(),
            updatedAt: item.updated ?? new Date().toISOString(),
          };

          this.storage.upsertExternalEvent(event);
        }
      } while (pageToken);

      // Remove locally cached synced events that were deleted on Google within the sync window
      const localEvents = this.storage
        .getEvents()
        .filter(
          (e) =>
            e.calendarId === cal.id &&
            e.provider === 'google' &&
            e.syncState === 'synced' &&
            e.externalId
        );

      for (const localEv of localEvents) {
        const evStartIso = localEv.allDay
          ? `${localEv.start.slice(0, 10)}T00:00:00.000Z`
          : localEv.start;
        if (
          evStartIso >= timeMin &&
          evStartIso <= timeMax &&
          localEv.externalId &&
          !remoteIds.has(localEv.externalId)
        ) {
          this.storage.hardDeleteEvent(localEv.id);
        }
      }
    }
  }
}
