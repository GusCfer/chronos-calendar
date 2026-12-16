import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Copy, X } from 'lucide-react';
import type { CalendarAgenda, CalendarEvent } from '@shared/types';
import { hexToRgba } from '@shared/colors';
import {
  addDays,
  eventOccursOnDay,
  formatTime,
  getMonthGridDays,
  getWeekdayLabels,
  isSameDay,
  MONTH_NAMES_PT,
  parseEventDate,
  toDateKey,
} from '@shared/dateUtils';

interface MonthViewProps {
  anchorDate: Date;
  weekStartsOn: 0 | 1;
  calendars: CalendarAgenda[];
  events: CalendarEvent[];
  onCreateDraft: (draft: { start: Date; end: Date; allDay?: boolean }) => void;
  onEditEvent: (event: CalendarEvent) => void;
  onJumpToDayInWeek: (date: Date) => void;
  onMoveEvent: (id: string, start: string, end: string) => Promise<void>;
  onCopyEvent: (event: CalendarEvent, start: string, end: string) => Promise<void>;
}

const MAX_VISIBLE_PILLS = 3;

export const MonthView: React.FC<MonthViewProps> = ({
  anchorDate,
  weekStartsOn,
  calendars,
  events,
  onCreateDraft,
  onEditEvent,
  onJumpToDayInWeek,
  onMoveEvent,
  onCopyEvent,
}) => {
  const [overflowDay, setOverflowDay] = useState<Date | null>(null);
  const [draggedEventId, setDraggedEventId] = useState<string | null>(null);
  const [dragOverDayKey, setDragOverDayKey] = useState<string | null>(null);
  const [pendingDrop, setPendingDrop] = useState<{
    event: CalendarEvent;
    targetDay: Date;
    newStart: string;
    newEnd: string;
  } | null>(null);
  const [dropBusy, setDropBusy] = useState(false);
  const today = useMemo(() => new Date(), []);

  useEffect(() => {
    if (!pendingDrop) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPendingDrop(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingDrop]);

  const year = anchorDate.getFullYear();
  const month = anchorDate.getMonth();

  const days = useMemo(
    () => getMonthGridDays(year, month, weekStartsOn),
    [year, month, weekStartsOn]
  );

  const weekdayLabels = useMemo(
    () => getWeekdayLabels(weekStartsOn, false),
    [weekStartsOn]
  );

  const calMap = useMemo(
    () => new Map(calendars.map((c) => [c.id, c])),
    [calendars]
  );

  const eventsByDayKey = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const day of days) {
      const key = toDateKey(day);
      const dayEvents = events
        .filter((ev) => eventOccursOnDay(ev, day))
        .sort((a, b) => {
          if (a.allDay && !b.allDay) return -1;
          if (!a.allDay && b.allDay) return 1;
          return new Date(a.start).getTime() - new Date(b.start).getTime();
        });
      map.set(key, dayEvents);
    }
    return map;
  }, [days, events]);

  const handleCellClick = (day: Date) => {
    const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, 0);
    const end = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 10, 0);
    onCreateDraft({ start, end, allDay: false });
  };

  const computeShiftedRange = (
    ev: CalendarEvent,
    targetDay: Date
  ): { newStart: string; newEnd: string } => {
    if (ev.allDay) {
      const origStart = parseEventDate(ev.start, true);
      const origEnd = parseEventDate(ev.end, true);
      const diffDays = Math.max(
        0,
        Math.round((origEnd.getTime() - origStart.getTime()) / 86_400_000)
      );
      const nextStartKey = toDateKey(targetDay);
      const nextEndKey = toDateKey(addDays(targetDay, diffDays));
      return { newStart: nextStartKey, newEnd: nextEndKey };
    }

    const origStart = new Date(ev.start);
    const origEnd = new Date(ev.end);
    const durationMs = Math.max(15 * 60_000, origEnd.getTime() - origStart.getTime());
    const nextStartDate = new Date(
      targetDay.getFullYear(),
      targetDay.getMonth(),
      targetDay.getDate(),
      origStart.getHours(),
      origStart.getMinutes(),
      origStart.getSeconds(),
      0
    );
    const nextEndDate = new Date(nextStartDate.getTime() + durationMs);
    return {
      newStart: nextStartDate.toISOString(),
      newEnd: nextEndDate.toISOString(),
    };
  };

  const handleDropOnDay = (e: React.DragEvent, targetDay: Date) => {
    e.preventDefault();
    const evId = draggedEventId || e.dataTransfer.getData('text/plain');
    setDraggedEventId(null);
    setDragOverDayKey(null);
    if (!evId) return;

    const ev = events.find((item) => item.id === evId);
    if (!ev) return;

    const origStartDate = parseEventDate(ev.start, ev.allDay);
    if (isSameDay(origStartDate, targetDay)) return;

    const { newStart, newEnd } = computeShiftedRange(ev, targetDay);
    setPendingDrop({ event: ev, targetDay, newStart, newEnd });
  };

  const handleConfirmMove = async () => {
    if (!pendingDrop || dropBusy) return;
    setDropBusy(true);
    try {
      await onMoveEvent(pendingDrop.event.id, pendingDrop.newStart, pendingDrop.newEnd);
      setPendingDrop(null);
    } finally {
      setDropBusy(false);
    }
  };

  const handleConfirmCopy = async () => {
    if (!pendingDrop || dropBusy) return;
    setDropBusy(true);
    try {
      await onCopyEvent(pendingDrop.event, pendingDrop.newStart, pendingDrop.newEnd);
      setPendingDrop(null);
    } finally {
      setDropBusy(false);
    }
  };

  const overflowEvents = overflowDay
    ? eventsByDayKey.get(toDateKey(overflowDay)) ?? []
    : [];

  return (
    <div className="flex flex-col h-full bg-surface-base relative overflow-hidden">
      {/* Weekday Header */}
      <div className="grid grid-cols-7 border-b border-line-subtle bg-surface-subtle/60 shrink-0">
        {weekdayLabels.map((label) => (
          <div
            key={label}
            className="py-2 text-center text-[11px] font-semibold uppercase tracking-wider text-content-muted border-r border-line-subtle last:border-r-0"
          >
            {label}
          </div>
        ))}
      </div>

      {/* 6x7 Month Grid */}
      <div className="flex-1 grid grid-cols-7 grid-rows-6 min-h-0">
        {days.map((day) => {
          const key = toDateKey(day);
          const isCurrentMonth = day.getMonth() === month;
          const isToday = isSameDay(day, today);
          const dayEvents = eventsByDayKey.get(key) ?? [];
          const visible = dayEvents.slice(0, MAX_VISIBLE_PILLS);
          const remaining = dayEvents.length - visible.length;

          return (
            <div
              key={key}
              onClick={() => handleCellClick(day)}
              onDragOver={(e) => {
                if (!draggedEventId) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverDayKey !== key) setDragOverDayKey(key);
              }}
              onDragLeave={() => {
                if (dragOverDayKey === key) setDragOverDayKey(null);
              }}
              onDrop={(e) => handleDropOnDay(e, day)}
              className={`border-r border-b border-line-subtle last:border-r-0 p-1.5 flex flex-col min-h-0 cursor-pointer transition-colors ${
                dragOverDayKey === key
                  ? 'bg-accent-soft/50 ring-2 ring-inset ring-accent'
                  : !isCurrentMonth
                    ? 'bg-surface-subtle/40 hover:bg-surface-hover/40'
                    : 'bg-surface-base hover:bg-surface-hover/40'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onJumpToDayInWeek(day);
                  }}
                  title="Abrir este dia na visualização semanal"
                  className={`w-7 h-7 rounded-full inline-flex items-center justify-center text-xs font-semibold transition-colors ${
                    isToday
                      ? 'bg-accent text-white shadow-sm'
                      : isCurrentMonth
                        ? 'text-content-primary hover:bg-surface-active'
                        : 'text-content-muted hover:bg-surface-active'
                  }`}
                >
                  {day.getDate()}
                </button>
              </div>

              <div className="space-y-1 overflow-hidden flex-1">
                {visible.map((ev) => {
                  const cal = calMap.get(ev.calendarId);
                  const color = ev.colorOverride || cal?.color || '#2563EB';
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.stopPropagation();
                        setDraggedEventId(ev.id);
                        e.dataTransfer.effectAllowed = 'copyMove';
                        e.dataTransfer.setData('text/plain', ev.id);
                      }}
                      onDragEnd={() => {
                        setDraggedEventId(null);
                        setDragOverDayKey(null);
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditEvent(ev);
                      }}
                      title="Arraste para outro dia para mover ou copiar"
                      className={`w-full text-left px-1.5 py-0.5 rounded text-[11px] flex items-center gap-1.5 truncate transition cursor-grab active:cursor-grabbing hover:brightness-95 dark:hover:brightness-110 ${
                        draggedEventId === ev.id ? 'opacity-45' : ''
                      }`}
                      style={{
                        backgroundColor: ev.allDay ? color : hexToRgba(color, 0.16),
                        color: ev.allDay ? '#ffffff' : 'var(--text-primary)',
                        borderLeft: ev.allDay ? undefined : `3px solid ${color}`,
                      }}
                    >
                      {!ev.allDay && (
                        <span className="text-[10px] font-semibold opacity-75 shrink-0">
                          {formatTime(new Date(ev.start))}
                        </span>
                      )}
                      <span className="truncate font-medium">{ev.title}</span>
                    </button>
                  );
                })}

                {remaining > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOverflowDay(day);
                    }}
                    className="w-full text-left px-1.5 py-0.5 text-[11px] font-semibold text-accent hover:bg-accent-soft rounded transition-colors"
                  >
                    +{remaining} mais
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Day Overflow Modal/Popover */}
      {overflowDay && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setOverflowDay(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-surface-elevated border border-line-subtle shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-line-subtle">
              <div>
                <h3 className="font-semibold text-sm text-content-primary">
                  {overflowDay.getDate()} de {MONTH_NAMES_PT[overflowDay.getMonth()]} de{' '}
                  {overflowDay.getFullYear()}
                </h3>
                <p className="text-xs text-content-muted">
                  {overflowEvents.length} atividades neste dia
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOverflowDay(null)}
                className="p-1.5 rounded-lg text-content-muted hover:text-content-primary hover:bg-surface-hover"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 max-h-80 overflow-y-auto space-y-1.5">
              {overflowEvents.map((ev) => {
                const cal = calMap.get(ev.calendarId);
                const color = ev.colorOverride || cal?.color || '#2563EB';
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => {
                      setOverflowDay(null);
                      onEditEvent(ev);
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg flex items-center justify-between gap-2 transition hover:brightness-95 dark:hover:brightness-110"
                    style={{
                      backgroundColor: hexToRgba(color, 0.14),
                      borderLeft: `4px solid ${color}`,
                    }}
                  >
                    <span className="text-xs font-semibold text-content-primary truncate">
                      {ev.title}
                    </span>
                    <span className="text-[11px] text-content-secondary shrink-0">
                      {ev.allDay
                        ? 'Dia todo'
                        : `${formatTime(new Date(ev.start))} – ${formatTime(new Date(ev.end))}`}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="px-4 py-2.5 border-t border-line-subtle flex justify-between items-center bg-surface-subtle/50">
              <button
                type="button"
                onClick={() => {
                  const target = overflowDay;
                  setOverflowDay(null);
                  onJumpToDayInWeek(target);
                }}
                className="text-xs font-medium text-accent hover:underline"
              >
                Ver na grade semanal
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = overflowDay;
                  setOverflowDay(null);
                  handleCellClick(target);
                }}
                className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition-colors"
              >
                + Nova atividade
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Move or Copy Event Modal on Drop */}
      {pendingDrop && (
        <div
          className="fixed inset-0 z-[80] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !dropBusy && setPendingDrop(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-surface-elevated border border-line-subtle shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-line-subtle">
              <h3 className="font-bold text-sm text-content-primary">
                Mover ou copiar atividade?
              </h3>
              <button
                type="button"
                onClick={() => !dropBusy && setPendingDrop(null)}
                className="p-1.5 rounded-lg text-content-muted hover:text-content-primary hover:bg-surface-hover"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-surface-subtle border border-line-subtle space-y-1">
                <div className="text-xs font-bold text-content-primary truncate">
                  {pendingDrop.event.title}
                </div>
                <div className="text-[11px] text-content-secondary">
                  Destino:{' '}
                  <strong>
                    {pendingDrop.targetDay.getDate()} de{' '}
                    {MONTH_NAMES_PT[pendingDrop.targetDay.getMonth()]} de{' '}
                    {pendingDrop.targetDay.getFullYear()}
                  </strong>
                  {!pendingDrop.event.allDay && (
                    <> • {formatTime(new Date(pendingDrop.newStart))}</>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={dropBusy}
                  onClick={() => void handleConfirmMove()}
                  className="px-3.5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  Mover
                </button>
                <button
                  type="button"
                  disabled={dropBusy}
                  onClick={() => void handleConfirmCopy()}
                  className="px-3.5 py-2.5 rounded-xl border border-line-strong bg-surface-subtle hover:bg-surface-hover disabled:opacity-50 text-content-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copiar
                </button>
              </div>

              <button
                type="button"
                disabled={dropBusy}
                onClick={() => setPendingDrop(null)}
                className="w-full py-1.5 rounded-xl text-xs font-medium text-content-muted hover:text-content-primary hover:bg-surface-hover transition-colors"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
