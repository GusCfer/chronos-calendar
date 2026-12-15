import type { CalendarEvent } from './types';

export const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export const MONTH_SHORT_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

export const WEEKDAY_SHORT_SUN_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const WEEKDAY_MINI_SUN_PT = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

export function parseEventDate(value: string, allDay: boolean): Date {
  if (allDay && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return parseDateKey(value);
  }
  return new Date(value);
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

export function endOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

export function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

export function addMonths(date: Date, months: number): Date {
  const copy = new Date(date);
  copy.setMonth(copy.getMonth() + months);
  return copy;
}

export function startOfWeek(date: Date, weekStartsOn: 0 | 1): Date {
  const d = startOfDay(date);
  const day = d.getDay();
  const diff = (day - weekStartsOn + 7) % 7;
  return addDays(d, -diff);
}

export function getWeekDays(anchor: Date, weekStartsOn: 0 | 1): Date[] {
  const start = startOfWeek(anchor, weekStartsOn);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function getMonthGridDays(year: number, month: number, weekStartsOn: 0 | 1): Date[] {
  const firstOfMonth = new Date(year, month, 1);
  const gridStart = startOfWeek(firstOfMonth, weekStartsOn);
  return Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
}

export function formatTime(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatMinutesAsTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, totalMinutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

export function toLocalDateTimeInput(date: Date): { dateStr: string; timeStr: string } {
  return {
    dateStr: toDateKey(date),
    timeStr: formatTime(date),
  };
}

export function combineLocalDateAndTime(dateStr: string, timeStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0).toISOString();
}

export function eventOccursOnDay(event: CalendarEvent, day: Date): boolean {
  if (event.deleted) return false;
  if (event.allDay) {
    const key = toDateKey(day);
    const startKey = event.start.slice(0, 10);
    const endKey = event.end.slice(0, 10);
    return key >= startKey && key <= endKey;
  }
  const evStart = new Date(event.start);
  const evEnd = new Date(event.end);
  const dayStart = startOfDay(day);
  const dayEnd = endOfDay(day);
  return evStart <= dayEnd && evEnd > dayStart;
}

export function getWeekdayLabels(weekStartsOn: 0 | 1, mini = false): string[] {
  const base = mini ? WEEKDAY_MINI_SUN_PT : WEEKDAY_SHORT_SUN_PT;
  if (weekStartsOn === 0) return base;
  return [...base.slice(1), base[0]];
}

export function formatReminderLabel(minutes: number): string {
  if (minutes === 0) return 'No horário do evento';
  if (minutes < 60) return `${minutes} min antes`;
  if (minutes === 60) return '1 hora antes';
  if (minutes < 1440) {
    const hours = Math.round((minutes / 60) * 10) / 10;
    return `${hours} horas antes`;
  }
  const days = Math.round(minutes / 1440);
  return days === 1 ? '1 dia antes' : `${days} dias antes`;
}
