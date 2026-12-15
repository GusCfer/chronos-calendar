import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, MapPin } from 'lucide-react';
import type { CalendarAgenda, CalendarEvent } from '@shared/types';
import { hexToRgba } from '@shared/colors';
import {
  eventOccursOnDay,
  formatMinutesAsTime,
  formatTime,
  getWeekDays,
  isSameDay,
  pad2,
  toDateKey,
  WEEKDAY_SHORT_SUN_PT,
} from '@shared/dateUtils';

const HOUR_HEIGHT = 60; // 1px = 1 minute -> exact 15-min snap = 15px
const TOTAL_HEIGHT = HOUR_HEIGHT * 24;
const SNAP_MINUTES = 15;

interface WeekViewProps {
  anchorDate: Date;
  weekStartsOn: 0 | 1;
  calendars: CalendarAgenda[];
  events: CalendarEvent[];
  onCreateDraft: (draft: { start: Date; end: Date; allDay?: boolean }) => void;
  onEditEvent: (event: CalendarEvent) => void;
  onQuickUpdateEvent: (id: string, start: string, end: string) => Promise<void>;
}

interface PositionedEvent {
  event: CalendarEvent;
  topMin: number;
  bottomMin: number;
  colIndex: number;
  colCount: number;
}

type DragInteraction =
  | {
      type: 'create';
      dayIndex: number;
      startMin: number;
      currentMin: number;
      moved: boolean;
    }
  | {
      type: 'move';
      event: CalendarEvent;
      origDayIndex: number;
      targetDayIndex: number;
      durationMin: number;
      pointerOffsetMin: number;
      topMin: number;
      moved: boolean;
    }
  | {
      type: 'resize';
      event: CalendarEvent;
      dayIndex: number;
      topMin: number;
      bottomMin: number;
      moved: boolean;
    };

function snapTo(minutes: number, step = SNAP_MINUTES): number {
  return Math.round(minutes / step) * step;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function layoutDayEvents(day: Date, dayEvents: CalendarEvent[]): PositionedEvent[] {
  const dayStartMs = new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    0,
    0,
    0,
    0
  ).getTime();
  const dayEndMs = dayStartMs + 24 * 60 * 60 * 1000;

  const items = dayEvents
    .map((event) => {
      const s = Math.max(new Date(event.start).getTime(), dayStartMs);
      const e = Math.min(new Date(event.end).getTime(), dayEndMs);
      const topMin = clamp((s - dayStartMs) / 60_000, 0, 24 * 60 - 15);
      const bottomMin = clamp(
        Math.max((e - dayStartMs) / 60_000, topMin + 20),
        topMin + 20,
        24 * 60
      );
      return { event, topMin, bottomMin };
    })
    .sort((a, b) => a.topMin - b.topMin || b.bottomMin - a.bottomMin);

  // Cluster overlapping events and assign columns greedily (Google Calendar style)
  const result: PositionedEvent[] = [];
  let cluster: typeof items = [];
  let clusterEnd = -1;

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const colEndTimes: number[] = [];
    const assigned: Array<{ item: (typeof items)[number]; col: number }> = [];

    for (const item of cluster) {
      let col = colEndTimes.findIndex((endTime) => endTime <= item.topMin);
      if (col === -1) {
        col = colEndTimes.length;
        colEndTimes.push(item.bottomMin);
      } else {
        colEndTimes[col] = item.bottomMin;
      }
      assigned.push({ item, col });
    }

    const totalCols = Math.max(1, colEndTimes.length);
    for (const { item, col } of assigned) {
      result.push({
        event: item.event,
        topMin: item.topMin,
        bottomMin: item.bottomMin,
        colIndex: col,
        colCount: totalCols,
      });
    }
    cluster = [];
    clusterEnd = -1;
  };

  for (const item of items) {
    if (cluster.length === 0 || item.topMin < clusterEnd) {
      cluster.push(item);
      clusterEnd = Math.max(clusterEnd, item.bottomMin);
    } else {
      flushCluster();
      cluster.push(item);
      clusterEnd = item.bottomMin;
    }
  }
  flushCluster();
  return result;
}

export const WeekView: React.FC<WeekViewProps> = ({
  anchorDate,
  weekStartsOn,
  calendars,
  events,
  onCreateDraft,
  onEditEvent,
  onQuickUpdateEvent,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [drag, setDrag] = useState<DragInteraction | null>(null);
  const dragRef = useRef<DragInteraction | null>(null);

  const weekDays = useMemo(
    () => getWeekDays(anchorDate, weekStartsOn),
    [anchorDate, weekStartsOn]
  );

  const calMap = useMemo(
    () => new Map(calendars.map((c) => [c.id, c])),
    [calendars]
  );

  const defaultAccentColor = useMemo(() => {
    const primary = calendars.find((c) => c.visible) ?? calendars[0];
    return primary?.color || '#2563EB';
  }, [calendars]);

  // Keep current time line ticking
  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(interval);
  }, []);

  // Scroll to ~07:30 on mount
  useEffect(() => {
    if (scrollRef.current) {
      const currentHour = new Date().getHours();
      const targetHour = currentHour >= 7 && currentHour <= 20 ? Math.max(0, currentHour - 2) : 7;
      scrollRef.current.scrollTop = targetHour * HOUR_HEIGHT;
    }
  }, []);

  const { allDayByDay, positionedByDay } = useMemo(() => {
    const allDay: CalendarEvent[][] = weekDays.map(() => []);
    const positioned: PositionedEvent[][] = weekDays.map(() => []);

    weekDays.forEach((day, idx) => {
      const dayEvents = events.filter((ev) => eventOccursOnDay(ev, day));
      allDay[idx] = dayEvents.filter((ev) => ev.allDay);
      positioned[idx] = layoutDayEvents(
        day,
        dayEvents.filter((ev) => !ev.allDay)
      );
    });

    return { allDayByDay: allDay, positionedByDay: positioned };
  }, [weekDays, events]);

  const getPointerPositionInGrid = (clientX: number, clientY: number) => {
    const grid = gridRef.current;
    if (!grid) return { dayIndex: 0, minutes: 0 };
    const rect = grid.getBoundingClientRect();
    const relX = clamp(clientX - rect.left, 0, rect.width - 1);
    const relY = clamp(clientY - rect.top, 0, TOTAL_HEIGHT);
    const dayIndex = clamp(Math.floor((relX / rect.width) * 7), 0, 6);
    const minutes = clamp((relY / TOTAL_HEIGHT) * 24 * 60, 0, 24 * 60);
    return { dayIndex, minutes };
  };

  // Global mousemove / mouseup listeners while dragging
  useEffect(() => {
    if (!drag) return;

    const handleMouseMove = (e: MouseEvent) => {
      const current = dragRef.current;
      if (!current) return;
      const { dayIndex, minutes } = getPointerPositionInGrid(e.clientX, e.clientY);

      if (current.type === 'create') {
        const snapped = clamp(snapTo(minutes), 0, 24 * 60);
        const moved = current.moved || Math.abs(snapped - current.startMin) >= SNAP_MINUTES;
        const next: DragInteraction = {
          ...current,
          currentMin: snapped,
          moved,
        };
        dragRef.current = next;
        setDrag(next);
      } else if (current.type === 'move') {
        const rawTop = minutes - current.pointerOffsetMin;
        const snappedTop = clamp(
          snapTo(rawTop),
          0,
          24 * 60 - Math.max(15, current.durationMin)
        );
        const moved =
          current.moved ||
          dayIndex !== current.origDayIndex ||
          Math.abs(snappedTop - current.topMin) >= SNAP_MINUTES;
        const next: DragInteraction = {
          ...current,
          targetDayIndex: dayIndex,
          topMin: snappedTop,
          moved,
        };
        dragRef.current = next;
        setDrag(next);
      } else if (current.type === 'resize') {
        const snappedBottom = clamp(
          snapTo(minutes),
          current.topMin + SNAP_MINUTES,
          24 * 60
        );
        const moved = current.moved || snappedBottom !== current.bottomMin;
        const next: DragInteraction = {
          ...current,
          bottomMin: snappedBottom,
          moved,
        };
        dragRef.current = next;
        setDrag(next);
      }
    };

    const handleMouseUp = () => {
      const current = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (!current) return;

      if (current.type === 'create') {
        const day = weekDays[current.dayIndex];
        let startMin = Math.min(current.startMin, current.currentMin);
        let endMin = Math.max(current.startMin, current.currentMin);

        if (!current.moved || endMin - startMin < SNAP_MINUTES) {
          // Single click -> default 60 min slot
          startMin = clamp(current.startMin, 0, 23 * 60);
          endMin = Math.min(startMin + 60, 24 * 60);
        }

        const startDate = new Date(
          day.getFullYear(),
          day.getMonth(),
          day.getDate(),
          Math.floor(startMin / 60),
          startMin % 60
        );
        const endDate = new Date(
          day.getFullYear(),
          day.getMonth(),
          day.getDate(),
          Math.floor(endMin / 60),
          endMin % 60
        );
        onCreateDraft({ start: startDate, end: endDate, allDay: false });
      } else if (current.type === 'move') {
        if (!current.moved) {
          onEditEvent(current.event);
          return;
        }
        const day = weekDays[current.targetDayIndex];
        const startDate = new Date(
          day.getFullYear(),
          day.getMonth(),
          day.getDate(),
          Math.floor(current.topMin / 60),
          current.topMin % 60
        );
        const endMin = Math.min(current.topMin + current.durationMin, 24 * 60);
        const endDate = new Date(
          day.getFullYear(),
          day.getMonth(),
          day.getDate(),
          Math.floor(endMin / 60),
          endMin % 60
        );
        void onQuickUpdateEvent(
          current.event.id,
          startDate.toISOString(),
          endDate.toISOString()
        );
      } else if (current.type === 'resize') {
        if (!current.moved) return;
        const day = weekDays[current.dayIndex];
        const startDate = new Date(current.event.start);
        const endDate = new Date(
          day.getFullYear(),
          day.getMonth(),
          day.getDate(),
          Math.floor(current.bottomMin / 60),
          current.bottomMin % 60
        );
        if (endDate.getTime() > startDate.getTime()) {
          void onQuickUpdateEvent(
            current.event.id,
            startDate.toISOString(),
            endDate.toISOString()
          );
        }
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [drag !== null, weekDays, onCreateDraft, onEditEvent, onQuickUpdateEvent]);

  const handleColumnMouseDown = (dayIndex: number, e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const { minutes } = getPointerPositionInGrid(e.clientX, e.clientY);
    const startMin = clamp(Math.floor(minutes / SNAP_MINUTES) * SNAP_MINUTES, 0, 24 * 60 - 15);
    const initial: DragInteraction = {
      type: 'create',
      dayIndex,
      startMin,
      currentMin: startMin + 30,
      moved: false,
    };
    dragRef.current = initial;
    setDrag(initial);
  };

  const handleEventMouseDown = (
    item: PositionedEvent,
    dayIndex: number,
    e: React.MouseEvent<HTMLDivElement>
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const { minutes } = getPointerPositionInGrid(e.clientX, e.clientY);
    const startMs = new Date(item.event.start).getTime();
    const endMs = new Date(item.event.end).getTime();
    const durationMin = Math.max(15, Math.round((endMs - startMs) / 60_000));
    const initial: DragInteraction = {
      type: 'move',
      event: item.event,
      origDayIndex: dayIndex,
      targetDayIndex: dayIndex,
      durationMin,
      pointerOffsetMin: clamp(minutes - item.topMin, 0, durationMin),
      topMin: item.topMin,
      moved: false,
    };
    dragRef.current = initial;
    setDrag(initial);
  };

  const handleResizeMouseDown = (
    item: PositionedEvent,
    dayIndex: number,
    e: React.MouseEvent<HTMLDivElement>
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const initial: DragInteraction = {
      type: 'resize',
      event: item.event,
      dayIndex,
      topMin: item.topMin,
      bottomMin: item.bottomMin,
      moved: false,
    };
    dragRef.current = initial;
    setDrag(initial);
  };

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const hasAnyAllDay = allDayByDay.some((arr) => arr.length > 0);

  return (
    <div className="flex flex-col h-full bg-surface-base overflow-hidden">
      {/* Header: Weekdays + All-day strip */}
      <div className="shrink-0 border-b border-line-subtle bg-surface-base pr-[8px]">
        <div className="grid grid-cols-[64px_repeat(7,minmax(0,1fr))]">
          <div className="flex items-end justify-center pb-2 text-[10px] font-medium text-content-muted border-r border-line-subtle">
            GMT{now.getTimezoneOffset() <= 0 ? '+' : '-'}
            {Math.abs(Math.floor(now.getTimezoneOffset() / 60))}
          </div>
          {weekDays.map((day) => {
            const today = isSameDay(day, now);
            return (
              <div
                key={toDateKey(day)}
                className="py-2.5 px-2 text-center border-r border-line-subtle last:border-r-0"
              >
                <div
                  className={`text-[11px] font-semibold uppercase tracking-wider ${
                    today ? 'text-accent' : 'text-content-muted'
                  }`}
                >
                  {WEEKDAY_SHORT_SUN_PT[day.getDay()]}
                </div>
                <div className="mt-1 flex justify-center">
                  <span
                    className={`w-9 h-9 rounded-full inline-flex items-center justify-center text-lg font-semibold transition-colors ${
                      today
                        ? 'bg-accent text-white shadow-sm'
                        : 'text-content-primary hover:bg-surface-hover'
                    }`}
                  >
                    {day.getDate()}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* All-day row */}
        <div
          className={`grid grid-cols-[64px_repeat(7,minmax(0,1fr))] border-t border-line-subtle ${
            hasAnyAllDay ? 'min-h-[34px]' : 'h-[26px]'
          }`}
        >
          <div className="flex items-center justify-center text-[10px] text-content-muted border-r border-line-subtle px-1 text-center leading-tight">
            Dia todo
          </div>
          {weekDays.map((day, idx) => (
            <div
              key={`allday-${toDateKey(day)}`}
              onClick={() => {
                const start = new Date(day.getFullYear(), day.getMonth(), day.getDate());
                onCreateDraft({ start, end: start, allDay: true });
              }}
              className="p-1 border-r border-line-subtle last:border-r-0 space-y-1 cursor-pointer hover:bg-surface-hover/50 transition-colors"
            >
              {allDayByDay[idx].map((ev) => {
                const cal = calMap.get(ev.calendarId);
                const color = ev.colorOverride || cal?.color || '#2563EB';
                return (
                  <div
                    key={ev.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditEvent(ev);
                    }}
                    className="px-2 py-0.5 rounded text-[11px] font-medium text-white truncate shadow-sm hover:brightness-110 transition"
                    style={{ backgroundColor: color }}
                    title={ev.title}
                  >
                    {ev.title}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Scrollable 24-hour Time Grid */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto overflow-x-hidden relative">
        <div
          className="grid grid-cols-[64px_1fr] relative"
          style={{ height: `${TOTAL_HEIGHT}px` }}
        >
          {/* Left Time Gutter */}
          <div className="relative border-r border-line-subtle bg-surface-base select-none">
            {Array.from({ length: 24 }, (_, hour) => (
              <div
                key={hour}
                className="absolute right-2.5 text-[11px] font-medium text-content-muted -translate-y-1/2"
                style={{ top: `${hour * HOUR_HEIGHT}px` }}
              >
                {hour === 0 ? '' : `${pad2(hour)}:00`}
              </div>
            ))}
          </div>

          {/* 7 Day Columns */}
          <div
            ref={gridRef}
            className="grid grid-cols-7 relative"
            style={{ height: `${TOTAL_HEIGHT}px` }}
          >
            {/* Horizontal hour & half-hour lines */}
            <div className="absolute inset-0 pointer-events-none">
              {Array.from({ length: 24 }, (_, hour) => (
                <React.Fragment key={hour}>
                  <div
                    className="absolute left-0 right-0 border-t border-line-subtle"
                    style={{ top: `${hour * HOUR_HEIGHT}px` }}
                  />
                  <div
                    className="absolute left-0 right-0 border-t border-line-subtle/40 border-dashed"
                    style={{ top: `${hour * HOUR_HEIGHT + HOUR_HEIGHT / 2}px` }}
                  />
                </React.Fragment>
              ))}
            </div>

            {weekDays.map((day, dayIndex) => {
              const today = isSameDay(day, now);
              const items = positionedByDay[dayIndex];

              const isCreateGhostHere =
                drag?.type === 'create' && drag.dayIndex === dayIndex;
              const createStart = isCreateGhostHere
                ? Math.min(drag.startMin, drag.currentMin)
                : 0;
              const createEnd = isCreateGhostHere
                ? Math.max(
                    Math.max(drag.startMin, drag.currentMin),
                    createStart + SNAP_MINUTES
                  )
                : 0;

              const isMoveGhostHere =
                drag?.type === 'move' && drag.moved && drag.targetDayIndex === dayIndex;

              return (
                <div
                  key={toDateKey(day)}
                  onMouseDown={(e) => handleColumnMouseDown(dayIndex, e)}
                  className={`relative border-r border-line-subtle last:border-r-0 cursor-crosshair ${
                    today ? 'bg-accent/[0.025]' : ''
                  }`}
                  style={{ height: `${TOTAL_HEIGHT}px` }}
                >
                  {/* Existing Timed Events */}
                  {items.map((item) => {
                    const cal = calMap.get(item.event.calendarId);
                    const color = item.event.colorOverride || cal?.color || '#2563EB';
                    const isBeingMoved =
                      drag?.type === 'move' &&
                      drag.moved &&
                      drag.event.id === item.event.id;
                    const isBeingResized =
                      drag?.type === 'resize' &&
                      drag.event.id === item.event.id;

                    const topMin = item.topMin;
                    const bottomMin = isBeingResized ? drag.bottomMin : item.bottomMin;
                    const heightPx = Math.max(22, bottomMin - topMin);
                    const widthPct = 100 / item.colCount;
                    const leftPct = item.colIndex * widthPct;
                    const compact = heightPx < 44;

                    return (
                      <div
                        key={item.event.id}
                        onMouseDown={(e) => handleEventMouseDown(item, dayIndex, e)}
                        className={`group absolute rounded-lg overflow-hidden cursor-grab active:cursor-grabbing transition-shadow select-none border ${
                          isBeingMoved
                            ? 'opacity-30 pointer-events-none'
                            : 'hover:shadow-md hover:z-20 z-10'
                        }`}
                        style={{
                          top: `${topMin}px`,
                          height: `${heightPx}px`,
                          left: `calc(${leftPct}% + 2px)`,
                          width: `calc(${widthPct}% - 5px)`,
                          backgroundColor: hexToRgba(color, 0.16),
                          borderColor: hexToRgba(color, 0.38),
                          borderLeftWidth: '4px',
                          borderLeftColor: color,
                        }}
                        title={`${item.event.title}\n${formatTime(new Date(item.event.start))} – ${formatTime(new Date(item.event.end))}`}
                      >
                        <div className="px-2 py-1 h-full flex flex-col overflow-hidden">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-semibold text-content-primary truncate leading-tight">
                              {item.event.title}
                            </span>
                            {item.event.reminders.length > 0 && !compact && (
                              <Bell
                                className="w-3 h-3 shrink-0 opacity-70"
                                style={{ color }}
                              />
                            )}
                          </div>
                          <div className="text-[11px] font-medium text-content-secondary truncate leading-tight mt-0.5">
                            {formatTime(new Date(item.event.start))} –{' '}
                            {isBeingResized
                              ? formatMinutesAsTime(bottomMin)
                              : formatTime(new Date(item.event.end))}
                          </div>
                          {!compact && heightPx >= 64 && item.event.location && (
                            <div className="text-[10px] text-content-muted truncate flex items-center gap-1 mt-1">
                              <MapPin className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">{item.event.location}</span>
                            </div>
                          )}
                        </div>

                        {/* Bottom resize handle */}
                        <div
                          onMouseDown={(e) => handleResizeMouseDown(item, dayIndex, e)}
                          className="absolute bottom-0 left-0 right-0 h-2 cursor-ns-resize flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <div
                            className="w-8 h-1 rounded-full"
                            style={{ backgroundColor: color }}
                          />
                        </div>
                      </div>
                    );
                  })}

                  {/* Drag-to-Create Live Ghost Preview (Google Calendar style!) */}
                  {isCreateGhostHere && (
                    <div
                      className="absolute left-1 right-1 rounded-lg pointer-events-none z-30 shadow-lg border-2 px-2.5 py-1.5 flex flex-col justify-between"
                      style={{
                        top: `${createStart}px`,
                        height: `${Math.max(24, createEnd - createStart)}px`,
                        backgroundColor: hexToRgba(defaultAccentColor, 0.25),
                        borderColor: defaultAccentColor,
                      }}
                    >
                      <div className="text-xs font-semibold text-content-primary truncate">
                        (Novo evento)
                      </div>
                      <div className="text-[11px] font-semibold text-content-primary">
                        {formatMinutesAsTime(createStart)} – {formatMinutesAsTime(createEnd)}
                      </div>
                    </div>
                  )}

                  {/* Drag-to-Move Ghost Preview */}
                  {isMoveGhostHere && drag.type === 'move' && (
                    <div
                      className="absolute left-1 right-1 rounded-lg pointer-events-none z-30 shadow-xl border-2 px-2.5 py-1"
                      style={{
                        top: `${drag.topMin}px`,
                        height: `${Math.max(24, drag.durationMin)}px`,
                        backgroundColor: hexToRgba(
                          drag.event.colorOverride ||
                            calMap.get(drag.event.calendarId)?.color ||
                            '#2563EB',
                          0.3
                        ),
                        borderColor:
                          drag.event.colorOverride ||
                          calMap.get(drag.event.calendarId)?.color ||
                          '#2563EB',
                      }}
                    >
                      <div className="text-xs font-semibold text-content-primary truncate">
                        {drag.event.title}
                      </div>
                      <div className="text-[11px] font-medium text-content-primary">
                        {formatMinutesAsTime(drag.topMin)} –{' '}
                        {formatMinutesAsTime(
                          Math.min(drag.topMin + drag.durationMin, 24 * 60)
                        )}
                      </div>
                    </div>
                  )}

                  {/* Current Time Red Line */}
                  {today && (
                    <div
                      className="absolute left-0 right-0 z-20 pointer-events-none flex items-center"
                      style={{ top: `${nowMinutes}px` }}
                    >
                      <div className="w-2.5 h-2.5 rounded-full bg-rose-500 -ml-1.5 shadow-sm" />
                      <div className="flex-1 h-[2px] bg-rose-500" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
