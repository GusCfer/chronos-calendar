import { Notification } from 'electron';
import type { AppNotificationPayload } from '../../shared/types';
import { formatReminderLabel, formatTime, parseEventDate } from '../../shared/dateUtils';
import type { StorageAdapter } from '../storage/StorageAdapter';

export class NotificationScheduler {
  private timer: NodeJS.Timeout | null = null;
  private firedKeys = new Set<string>();

  constructor(
    private readonly storage: StorageAdapter,
    private readonly onReminderFired: (payload: AppNotificationPayload) => void,
    private readonly onNotificationClicked: (eventId: string) => void
  ) {}

  start(): void {
    if (this.timer) return;
    // Check every 15 seconds so reminders fire accurately near the scheduled minute
    this.timer = setInterval(() => this.tick(), 15_000);
    // Run an initial check shortly after boot
    setTimeout(() => this.tick(), 3_000);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Clear dedupe keys if an event is rescheduled */
  resetEvent(eventId: string): void {
    for (const key of this.firedKeys) {
      if (key.startsWith(`${eventId}:`)) {
        this.firedKeys.delete(key);
      }
    }
  }

  sendTestNotification(): void {
    const settings = this.storage.getSettings();
    const payload: AppNotificationPayload = {
      eventId: 'test',
      calendarId: 'test',
      title: 'Chronos Calendar — Teste de Notificação',
      body: 'As notificações próximas ao horário das suas atividades estão funcionando!',
      color: '#2563EB',
      start: new Date().toISOString(),
      minutesBefore: 0,
    };

    if (Notification.isSupported()) {
      const notif = new Notification({
        title: payload.title,
        body: payload.body,
        silent: !settings.notificationSound,
      });
      notif.show();
    }

    this.onReminderFired(payload);
  }

  private tick(): void {
    const settings = this.storage.getSettings();
    if (!settings.notificationsEnabled) return;

    const nowMs = Date.now();
    const calendarsById = new Map(
      this.storage.getCalendars().map((c) => [c.id, c])
    );
    const events = this.storage.getEvents();

    for (const event of events) {
      if (!event.reminders || event.reminders.length === 0) continue;
      const calendar = calendarsById.get(event.calendarId);
      if (calendar && !calendar.visible) continue;

      const startDate = parseEventDate(event.start, event.allDay);
      // For all-day events, trigger reminders relative to 09:00 local time
      if (event.allDay) {
        startDate.setHours(9, 0, 0, 0);
      }
      const startMs = startDate.getTime();
      if (Number.isNaN(startMs)) continue;

      // Skip events that ended/started more than 10 minutes ago
      if (startMs < nowMs - 10 * 60_000) continue;

      for (const minutesBefore of event.reminders) {
        const triggerMs = startMs - minutesBefore * 60_000;
        const deltaMs = nowMs - triggerMs;

        // Fire if we are within [0, 90s] after the reminder trigger time
        if (deltaMs >= 0 && deltaMs <= 90_000) {
          const dedupeKey = `${event.id}:${event.start}:${minutesBefore}`;
          if (this.firedKeys.has(dedupeKey)) continue;
          this.firedKeys.add(dedupeKey);

          const timeLabel = event.allDay ? 'Dia inteiro' : `às ${formatTime(startDate)}`;
          const leadLabel = formatReminderLabel(minutesBefore);
          const bodyParts = [
            `${leadLabel} • ${timeLabel}`,
            calendar ? `Agenda: ${calendar.name}` : '',
            event.location ? `Local: ${event.location}` : '',
          ].filter(Boolean);

          const payload: AppNotificationPayload = {
            eventId: event.id,
            calendarId: event.calendarId,
            title: event.title,
            body: bodyParts.join(' — '),
            color: event.colorOverride ?? calendar?.color ?? '#2563EB',
            start: event.start,
            minutesBefore,
          };

          if (Notification.isSupported()) {
            const notif = new Notification({
              title: `📅 ${payload.title}`,
              body: payload.body,
              silent: !settings.notificationSound,
              urgency: 'normal',
            });
            notif.on('click', () => {
              this.onNotificationClicked(event.id);
            });
            notif.show();
          }

          this.onReminderFired(payload);
        }
      }
    }

    // Prevent unbounded memory growth on long-running desktop sessions
    if (this.firedKeys.size > 2000) {
      this.firedKeys.clear();
    }
  }
}
