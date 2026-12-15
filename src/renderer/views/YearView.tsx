import React, { useMemo, useState } from 'react';
import { CalendarDays, Plus, X } from 'lucide-react';
import type { CalendarAgenda, CalendarEvent } from '@shared/types';
import { hexToRgba } from '@shared/colors';
import {
  eventOccursOnDay,
  formatTime,
  getMonthGridDays,
  getWeekdayLabels,
  isSameDay,
  MONTH_NAMES_PT,
  toDateKey,
} from '@shared/dateUtils';

interface YearViewProps {
  anchorDate: Date;
  weekStartsOn: 0 | 1;
  calendars: CalendarAgenda[];
  events: CalendarEvent[];
  onSelectMonth: (year: number, month: number) => void;
  onJumpToDayInWeek: (date: Date) => void;
  onCreateDraft: (draft: { start: Date; end: Date; allDay?: boolean }) => void;
  onEditEvent: (event: CalendarEvent) => void;
}

export const YearView: React.FC<YearViewProps> = ({
  anchorDate,
  weekStartsOn,
  calendars,
  events,
  onSelectMonth,
  onJumpToDayInWeek,
  onCreateDraft,
  onEditEvent,
}) => {
  const year = anchorDate.getFullYear();
  const today = useMemo(() => new Date(), []);
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);

  const weekdayMini = useMemo(
    () => getWeekdayLabels(weekStartsOn, true),
    [weekStartsOn]
  );

  const calMap = useMemo(
    () => new Map(calendars.map((c) => [c.id, c])),
    [calendars]
  );

  // Index events by YYYY-MM-DD across the displayed year for fast O(1) rendering
  const eventsByDayKey = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    const yearStart = new Date(year, 0, 1);
    const yearEnd = new Date(year, 11, 31, 23, 59, 59, 999);

    for (const ev of events) {
      if (ev.deleted) continue;
      const start = ev.allDay
        ? new Date(
            Number(ev.start.slice(0, 4)),
            Number(ev.start.slice(5, 7)) - 1,
            Number(ev.start.slice(8, 10))
          )
        : new Date(ev.start);
      const end = ev.allDay
        ? new Date(
            Number(ev.end.slice(0, 4)),
            Number(ev.end.slice(5, 7)) - 1,
            Number(ev.end.slice(8, 10))
          )
        : new Date(ev.end);

      if (end < yearStart || start > yearEnd) continue;

      const cursor = new Date(
        Math.max(start.getTime(), yearStart.getTime())
      );
      cursor.setHours(0, 0, 0, 0);
      const limit = new Date(Math.min(end.getTime(), yearEnd.getTime()));
      limit.setHours(23, 59, 59, 999);

      let safety = 0;
      while (cursor <= limit && safety < 370) {
        if (eventOccursOnDay(ev, cursor)) {
          const key = toDateKey(cursor);
          const list = map.get(key) ?? [];
          list.push(ev);
          map.set(key, list);
        }
        cursor.setDate(cursor.getDate() + 1);
        safety++;
      }
    }
    return map;
  }, [events, year]);

  const selectedDayEvents = useMemo(() => {
    if (!selectedDay) return [];
    const list = eventsByDayKey.get(toDateKey(selectedDay)) ?? [];
    return [...list].sort((a, b) => {
      if (a.allDay && !b.allDay) return -1;
      if (!a.allDay && b.allDay) return 1;
      return new Date(a.start).getTime() - new Date(b.start).getTime();
    });
  }, [selectedDay, eventsByDayKey]);

  return (
    <div className="flex h-full overflow-hidden bg-surface-base">
      {/* 12-Month Responsive Grid */}
      <div className="flex-1 overflow-y-auto p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 max-w-[1440px] mx-auto">
          {Array.from({ length: 12 }, (_, monthIdx) => {
            const monthDays = getMonthGridDays(year, monthIdx, weekStartsOn);
            return (
              <div
                key={monthIdx}
                className="rounded-2xl bg-surface-elevated border border-line-subtle p-3.5 shadow-sm hover:border-line-strong transition-colors"
              >
                <div className="flex items-center justify-between mb-2.5">
                  <button
                    type="button"
                    onClick={() => onSelectMonth(year, monthIdx)}
                    className="text-sm font-bold text-content-primary hover:text-accent transition-colors"
                  >
                    {MONTH_NAMES_PT[monthIdx]}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectMonth(year, monthIdx)}
                    className="text-[10px] font-medium text-content-muted hover:text-accent"
                  >
                    Abrir mês →
                  </button>
                </div>

                {/* Weekday Mini Labels */}
                <div className="grid grid-cols-7 mb-1">
                  {weekdayMini.map((lbl, i) => (
                    <div
                      key={`${monthIdx}-${i}`}
                      className="text-center text-[10px] font-semibold text-content-muted py-0.5"
                    >
                      {lbl}
                    </div>
                  ))}
                </div>

                {/* Days */}
                <div className="grid grid-cols-7 gap-y-0.5">
                  {monthDays.map((day) => {
                    const inMonth = day.getMonth() === monthIdx;
                    const key = toDateKey(day);
                    const dayEvs = inMonth ? eventsByDayKey.get(key) ?? [] : [];
                    const isToday = isSameDay(day, today);
                    const isSelected = selectedDay ? isSameDay(day, selectedDay) : false;

                    // Deduplicate up to 3 agenda colors for indicator dots
                    const dots = Array.from(
                      new Set(
                        dayEvs.map(
                          (ev) =>
                            ev.colorOverride ||
                            calMap.get(ev.calendarId)?.color ||
                            '#2563EB'
                        )
                      )
                    ).slice(0, 3);

                    return (
                      <button
                        key={`${monthIdx}-${key}`}
                        type="button"
                        disabled={!inMonth}
                        onClick={() => setSelectedDay(day)}
                        onDoubleClick={() => onJumpToDayInWeek(day)}
                        title={
                          inMonth && dayEvs.length > 0
                            ? `${day.getDate()} ${MONTH_NAMES_PT[monthIdx]}: ${dayEvs.length} atividade(s)`
                            : undefined
                        }
                        className={`h-8 rounded-lg flex flex-col items-center justify-center relative transition-colors ${
                          !inMonth
                            ? 'opacity-0 pointer-events-none'
                            : isToday
                              ? 'bg-accent text-white font-bold shadow-sm'
                              : isSelected
                                ? 'bg-accent-soft text-accent font-bold ring-1 ring-accent'
                                : dayEvs.length > 0
                                  ? 'hover:bg-surface-hover text-content-primary font-semibold'
                                  : 'hover:bg-surface-hover text-content-secondary'
                        }`}
                      >
                        <span className="text-[11px] leading-none">{day.getDate()}</span>
                        {dots.length > 0 && (
                          <span className="flex items-center gap-0.5 mt-1">
                            {dots.map((hex, i) => (
                              <span
                                key={i}
                                className="w-1.5 h-1.5 rounded-full"
                                style={{
                                  backgroundColor: isToday ? '#ffffff' : hex,
                                }}
                              />
                            ))}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Contextual Day Inspector Panel */}
      {selectedDay && (
        <aside className="w-80 shrink-0 border-l border-line-subtle bg-surface-subtle/60 flex flex-col">
          <div className="p-4 border-b border-line-subtle flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-accent">
                {MONTH_NAMES_PT[selectedDay.getMonth()]} {selectedDay.getFullYear()}
              </div>
              <h3 className="text-xl font-bold text-content-primary">
                Dia {selectedDay.getDate()}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDay(null)}
              className="p-1.5 rounded-lg text-content-muted hover:text-content-primary hover:bg-surface-hover"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3 flex gap-2 border-b border-line-subtle">
            <button
              type="button"
              onClick={() => {
                const start = new Date(
                  selectedDay.getFullYear(),
                  selectedDay.getMonth(),
                  selectedDay.getDate(),
                  9,
                  0
                );
                const end = new Date(
                  selectedDay.getFullYear(),
                  selectedDay.getMonth(),
                  selectedDay.getDate(),
                  10,
                  0
                );
                onCreateDraft({ start, end, allDay: false });
              }}
              className="flex-1 py-2 px-3 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Novo evento
            </button>
            <button
              type="button"
              onClick={() => onJumpToDayInWeek(selectedDay)}
              className="py-2 px-3 rounded-lg bg-surface-elevated border border-line-subtle hover:bg-surface-hover text-content-primary text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <CalendarDays className="w-3.5 h-3.5" />
              Semana
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {selectedDayEvents.length === 0 ? (
              <div className="text-center py-10 text-xs text-content-muted">
                Nenhuma atividade agendada para este dia.
              </div>
            ) : (
              selectedDayEvents.map((ev) => {
                const cal = calMap.get(ev.calendarId);
                const color = ev.colorOverride || cal?.color || '#2563EB';
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onEditEvent(ev)}
                    className="w-full text-left p-3 rounded-xl transition hover:brightness-95 dark:hover:brightness-110"
                    style={{
                      backgroundColor: hexToRgba(color, 0.14),
                      borderLeft: `4px solid ${color}`,
                    }}
                  >
                    <div className="text-xs font-semibold text-content-primary truncate">
                      {ev.title}
                    </div>
                    <div className="text-[11px] text-content-secondary mt-0.5">
                      {ev.allDay
                        ? 'Dia inteiro'
                        : `${formatTime(new Date(ev.start))} – ${formatTime(new Date(ev.end))}`}
                    </div>
                    {ev.description && (
                      <p className="text-[11px] text-content-muted mt-1 line-clamp-2">
                        {ev.description}
                      </p>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </aside>
      )}
    </div>
  );
};
