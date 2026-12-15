import React, { useMemo, useState } from 'react';
import { Bell, Calendar as CalendarIcon, Check, Clock, MapPin, Plus, Trash2, X } from 'lucide-react';
import type { CalendarEvent } from '@shared/types';
import { AGENDA_COLOR_PRESETS } from '@shared/colors';
import {
  combineLocalDateAndTime,
  formatReminderLabel,
  toDateKey,
  toLocalDateTimeInput,
} from '@shared/dateUtils';
import { useCalendar } from '@renderer/context/CalendarContext';

export interface EventDraft {
  start: Date;
  end: Date;
  allDay?: boolean;
}

interface EventModalProps {
  event: CalendarEvent | null;
  draft: EventDraft | null;
  onClose: () => void;
}

const REMINDER_OPTIONS = [0, 5, 10, 15, 30, 60, 120, 1440];

export const EventModal: React.FC<EventModalProps> = ({ event, draft, onClose }) => {
  const { calendars, settings, createEvent, updateEvent, deleteEvent } = useCalendar();
  const isEditing = Boolean(event);

  const defaultCalendarId = useMemo(() => {
    if (event) return event.calendarId;
    const firstVisible = calendars.find((c) => c.visible) ?? calendars[0];
    return firstVisible?.id ?? '';
  }, [event, calendars]);

  const initialDates = useMemo(() => {
    if (event) {
      if (event.allDay) {
        return {
          startDate: event.start.slice(0, 10),
          startTime: '09:00',
          endDate: event.end.slice(0, 10),
          endTime: '10:00',
        };
      }
      const s = toLocalDateTimeInput(new Date(event.start));
      const e = toLocalDateTimeInput(new Date(event.end));
      return {
        startDate: s.dateStr,
        startTime: s.timeStr,
        endDate: e.dateStr,
        endTime: e.timeStr,
      };
    }

    const baseStart = draft?.start ?? new Date(new Date().setMinutes(0, 0, 0) + 3600_000);
    const baseEnd = draft?.end ?? new Date(baseStart.getTime() + 3600_000);
    const s = toLocalDateTimeInput(baseStart);
    const e = toLocalDateTimeInput(baseEnd);
    return {
      startDate: s.dateStr,
      startTime: s.timeStr,
      endDate: e.dateStr,
      endTime: e.timeStr,
    };
  }, [event, draft]);

  const [title, setTitle] = useState(event?.title ?? '');
  const [calendarId, setCalendarId] = useState(defaultCalendarId);
  const [allDay, setAllDay] = useState(event?.allDay ?? draft?.allDay ?? false);
  const [startDate, setStartDate] = useState(initialDates.startDate);
  const [startTime, setStartTime] = useState(initialDates.startTime);
  const [endDate, setEndDate] = useState(initialDates.endDate);
  const [endTime, setEndTime] = useState(initialDates.endTime);
  const [location, setLocation] = useState(event?.location ?? '');
  const [description, setDescription] = useState(event?.description ?? '');
  const [colorOverride, setColorOverride] = useState<string>(event?.colorOverride ?? '');
  const [reminders, setReminders] = useState<number[]>(() => {
    if (event) return [...event.reminders];
    const cal = calendars.find((c) => c.id === defaultCalendarId);
    return [cal?.defaultReminderMinutes ?? settings.defaultReminderMinutes];
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedCalendar = calendars.find((c) => c.id === calendarId);
  const effectiveColor = colorOverride || selectedCalendar?.color || '#2563EB';

  const handleAddReminder = () => {
    const next = REMINDER_OPTIONS.find((opt) => !reminders.includes(opt)) ?? 15;
    setReminders((prev) => [...prev, next].sort((a, b) => a - b));
  };

  const handleUpdateReminder = (idx: number, val: number) => {
    setReminders((prev) => {
      const copy = [...prev];
      copy[idx] = val;
      return Array.from(new Set(copy)).sort((a, b) => a - b);
    });
  };

  const handleRemoveReminder = (idx: number) => {
    setReminders((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!calendarId) {
      setError('Crie ou selecione uma agenda primeiro.');
      return;
    }

    const startVal = allDay
      ? startDate
      : combineLocalDateAndTime(startDate, startTime);
    const endVal = allDay
      ? endDate < startDate
        ? startDate
        : endDate
      : combineLocalDateAndTime(endDate, endTime);

    if (!allDay && new Date(endVal).getTime() <= new Date(startVal).getTime()) {
      setError('O horário de término deve ser posterior ao horário de início.');
      return;
    }

    setSaving(true);
    try {
      if (event) {
        await updateEvent({
          id: event.id,
          calendarId,
          title: title.trim() || '(Sem título)',
          description: description.trim(),
          location: location.trim(),
          start: startVal,
          end: endVal,
          allDay,
          colorOverride: colorOverride ? colorOverride : null,
          reminders,
        });
      } else {
        await createEvent({
          calendarId,
          title: title.trim() || '(Sem título)',
          description: description.trim(),
          location: location.trim(),
          start: startVal,
          end: endVal,
          allDay,
          colorOverride: colorOverride || undefined,
          reminders,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar evento.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!event) return;
    await deleteEvent(event.id);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-surface-elevated border border-line-subtle shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Colored Top Accent */}
        <div className="h-1.5 w-full" style={{ backgroundColor: effectiveColor }} />

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line-subtle">
          <h2 className="font-bold text-sm text-content-primary">
            {isEditing ? 'Editar Atividade' : 'Nova Atividade'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-content-muted hover:text-content-primary hover:bg-surface-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* Title */}
          <div>
            <input
              type="text"
              autoFocus
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Adicionar título da atividade"
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line-subtle text-base font-semibold text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent"
            />
          </div>

          {/* Agenda Selector */}
          <div className="flex items-center gap-3">
            <CalendarIcon className="w-4 h-4 text-content-muted shrink-0" />
            <div className="flex-1 flex items-center gap-2">
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: selectedCalendar?.color || '#2563EB' }}
              />
              <select
                value={calendarId}
                onChange={(e) => setCalendarId(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl bg-surface-subtle border border-line-subtle text-xs font-medium text-content-primary focus:outline-none focus:border-accent"
              >
                {calendars.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.provider === 'google' ? '(Google)' : '(Local)'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Date & Time */}
          <div className="flex items-start gap-3">
            <Clock className="w-4 h-4 text-content-muted shrink-0 mt-2.5" />
            <div className="flex-1 space-y-2.5">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allDay}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setAllDay(next);
                    if (next && !endDate) setEndDate(toDateKey(new Date()));
                  }}
                  className="rounded accent-blue-600"
                />
                <span className="text-xs font-medium text-content-secondary">
                  Dia inteiro
                </span>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="block text-[10px] font-semibold uppercase text-content-muted mb-1">
                    Início
                  </span>
                  <div className="flex gap-1.5">
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => {
                        setStartDate(e.target.value);
                        if (endDate < e.target.value) setEndDate(e.target.value);
                      }}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-subtle border border-line-subtle text-xs text-content-primary focus:outline-none focus:border-accent"
                    />
                    {!allDay && (
                      <input
                        type="time"
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                        className="w-[88px] px-2 py-1.5 rounded-lg bg-surface-subtle border border-line-subtle text-xs text-content-primary focus:outline-none focus:border-accent"
                      />
                    )}
                  </div>
                </div>

                <div>
                  <span className="block text-[10px] font-semibold uppercase text-content-muted mb-1">
                    Término
                  </span>
                  <div className="flex gap-1.5">
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-subtle border border-line-subtle text-xs text-content-primary focus:outline-none focus:border-accent"
                    />
                    {!allDay && (
                      <input
                        type="time"
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                        className="w-[88px] px-2 py-1.5 rounded-lg bg-surface-subtle border border-line-subtle text-xs text-content-primary focus:outline-none focus:border-accent"
                      />
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Location */}
          <div className="flex items-center gap-3">
            <MapPin className="w-4 h-4 text-content-muted shrink-0" />
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Adicionar local ou link de reunião"
              className="flex-1 px-3 py-2 rounded-xl bg-surface-subtle border border-line-subtle text-xs text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-content-secondary mb-1.5">
              Descrição
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Anotações, pauta ou detalhes da atividade..."
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-line-subtle text-xs text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent resize-none"
            />
          </div>

          {/* Reminders */}
          <div className="flex items-start gap-3">
            <Bell className="w-4 h-4 text-content-muted shrink-0 mt-1.5" />
            <div className="flex-1 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-content-secondary">
                  Notificações perto do horário
                </span>
                <button
                  type="button"
                  onClick={handleAddReminder}
                  className="text-[11px] font-semibold text-accent hover:underline inline-flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  Adicionar lembrete
                </button>
              </div>

              {reminders.length === 0 ? (
                <p className="text-[11px] text-content-muted">
                  Nenhum lembrete configurado para esta atividade.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {reminders.map((min, idx) => (
                    <div key={`${min}-${idx}`} className="flex items-center gap-2">
                      <select
                        value={min}
                        onChange={(e) => handleUpdateReminder(idx, Number(e.target.value))}
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-surface-subtle border border-line-subtle text-xs text-content-primary focus:outline-none focus:border-accent"
                      >
                        {REMINDER_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {formatReminderLabel(opt)}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleRemoveReminder(idx)}
                        className="p-1.5 rounded-lg text-content-muted hover:text-rose-500 hover:bg-rose-500/10"
                        title="Remover lembrete"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Optional Event Color Override */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-content-secondary">
                Cor específica (opcional)
              </span>
              {colorOverride && (
                <button
                  type="button"
                  onClick={() => setColorOverride('')}
                  className="text-[11px] text-accent hover:underline"
                >
                  Usar cor da agenda
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {AGENDA_COLOR_PRESETS.slice(0, 10).map((preset) => {
                const selected = colorOverride.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() => setColorOverride(selected ? '' : preset.hex)}
                    title={preset.name}
                    className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform ${
                      selected ? 'scale-110 ring-2 ring-offset-2 ring-accent' : 'hover:scale-105'
                    }`}
                    style={{ backgroundColor: preset.hex }}
                  >
                    {selected && <Check className="w-3 h-3 text-white stroke-[3]" />}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500">
              {error}
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center justify-between pt-3 border-t border-line-subtle">
            {isEditing ? (
              <button
                type="button"
                onClick={handleDelete}
                className="px-3 py-2 rounded-xl text-xs font-semibold text-rose-500 hover:bg-rose-500/10 inline-flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-content-secondary hover:bg-surface-hover transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                {saving ? 'Salvando...' : isEditing ? 'Salvar' : 'Criar Atividade'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
