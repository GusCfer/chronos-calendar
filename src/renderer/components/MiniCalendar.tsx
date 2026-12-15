import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  addMonths,
  getMonthGridDays,
  getWeekdayLabels,
  isSameDay,
  MONTH_NAMES_PT,
  toDateKey,
} from '@shared/dateUtils';

interface MiniCalendarProps {
  selectedDate: Date;
  weekStartsOn: 0 | 1;
  onSelectDate: (date: Date) => void;
}

export const MiniCalendar: React.FC<MiniCalendarProps> = ({
  selectedDate,
  weekStartsOn,
  onSelectDate,
}) => {
  const [viewMonth, setViewMonth] = useState(
    () => new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1)
  );
  const today = useMemo(() => new Date(), []);

  useEffect(() => {
    setViewMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
  }, [selectedDate]);

  const days = useMemo(
    () => getMonthGridDays(viewMonth.getFullYear(), viewMonth.getMonth(), weekStartsOn),
    [viewMonth, weekStartsOn]
  );

  const weekdayLabels = useMemo(
    () => getWeekdayLabels(weekStartsOn, true),
    [weekStartsOn]
  );

  return (
    <div className="select-none">
      <div className="flex items-center justify-between px-1 mb-2">
        <span className="text-xs font-semibold text-content-primary">
          {MONTH_NAMES_PT[viewMonth.getMonth()]} {viewMonth.getFullYear()}
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setViewMonth((m) => addMonths(m, -1))}
            className="p-1 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary transition-colors"
            title="Mês anterior"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewMonth((m) => addMonths(m, 1))}
            className="p-1 rounded-md text-content-secondary hover:bg-surface-hover hover:text-content-primary transition-colors"
            title="Próximo mês"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 mb-1">
        {weekdayLabels.map((lbl, i) => (
          <div
            key={i}
            className="text-center text-[10px] font-semibold text-content-muted py-0.5"
          >
            {lbl}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-y-0.5">
        {days.map((day) => {
          const inMonth = day.getMonth() === viewMonth.getMonth();
          const isToday = isSameDay(day, today);
          const isSelected = isSameDay(day, selectedDate);
          return (
            <button
              key={toDateKey(day)}
              type="button"
              onClick={() => onSelectDate(day)}
              className={`h-7 w-7 mx-auto rounded-full text-[11px] flex items-center justify-center transition-colors ${
                isToday
                  ? 'bg-accent text-white font-bold shadow-sm'
                  : isSelected
                    ? 'bg-accent-soft text-accent font-bold'
                    : inMonth
                      ? 'text-content-primary hover:bg-surface-hover'
                      : 'text-content-muted/60 hover:bg-surface-hover'
              }`}
            >
              {day.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
};
