import React, { useState } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import type { CalendarAgenda } from '@shared/types';
import { AGENDA_COLOR_PRESETS } from '@shared/colors';
import { useCalendar } from '@renderer/context/CalendarContext';
import { ConfirmDialog } from '@renderer/components/ConfirmDialog';

interface CalendarModalProps {
  calendar: CalendarAgenda | null;
  onClose: () => void;
}

export const CalendarModal: React.FC<CalendarModalProps> = ({ calendar, onClose }) => {
  const { createCalendar, updateCalendar, deleteCalendar, settings } = useCalendar();
  const isEditing = Boolean(calendar);

  const [name, setName] = useState(calendar?.name ?? '');
  const [description, setDescription] = useState(calendar?.description ?? '');
  const [color, setColor] = useState(calendar?.color ?? AGENDA_COLOR_PRESETS[0].hex);
  const [defaultReminderMinutes, setDefaultReminderMinutes] = useState(
    calendar?.defaultReminderMinutes ?? settings.defaultReminderMinutes
  );
  const [syncEnabled, setSyncEnabled] = useState(calendar?.syncEnabled ?? true);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      if (calendar) {
        await updateCalendar({
          id: calendar.id,
          name: name.trim(),
          description: description.trim(),
          color,
          defaultReminderMinutes,
          syncEnabled,
        });
      } else {
        await createCalendar({
          name: name.trim(),
          description: description.trim(),
          color,
          defaultReminderMinutes,
          syncEnabled,
        });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!calendar) return;
    setConfirmDeleteOpen(false);
    await deleteCalendar(calendar.id);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-surface-elevated border border-line-subtle shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-line-subtle">
          <div className="flex items-center gap-2.5">
            <span
              className="w-3.5 h-3.5 rounded-full"
              style={{ backgroundColor: color }}
            />
            <h2 className="font-bold text-sm text-content-primary">
              {isEditing ? 'Editar Agenda' : 'Nova Agenda'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-content-muted hover:text-content-primary hover:bg-surface-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-content-secondary mb-1.5">
              Nome da Agenda *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Faculdade, Projetos, Saúde..."
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-line-subtle text-sm text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-content-secondary mb-1.5">
              Descrição
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Descreva o propósito desta agenda..."
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-line-subtle text-sm text-content-primary placeholder:text-content-muted focus:outline-none focus:border-accent resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-content-secondary mb-2">
              Cor da Agenda
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {AGENDA_COLOR_PRESETS.map((preset) => {
                const selected = color.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() => setColor(preset.hex)}
                    title={preset.name}
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform ${
                      selected ? 'scale-110 ring-2 ring-offset-2 ring-accent' : 'hover:scale-105'
                    }`}
                    style={{ backgroundColor: preset.hex }}
                  >
                    {selected && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                  </button>
                );
              })}

              {/* Custom Hex Color Picker */}
              <label
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-line-strong text-[11px] font-medium text-content-secondary hover:bg-surface-hover cursor-pointer"
                title="Escolher cor personalizada"
              >
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="w-4 h-4 rounded border-0 bg-transparent cursor-pointer p-0"
                />
                <span>{color.toUpperCase()}</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-content-secondary mb-1.5">
                Lembrete padrão
              </label>
              <select
                value={defaultReminderMinutes}
                onChange={(e) => setDefaultReminderMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-line-subtle text-xs text-content-primary focus:outline-none focus:border-accent"
              >
                <option value={0}>No horário</option>
                <option value={5}>5 min antes</option>
                <option value={10}>10 min antes</option>
                <option value={15}>15 min antes</option>
                <option value={30}>30 min antes</option>
                <option value={60}>1 hora antes</option>
              </select>
            </div>

            <div className="flex items-end">
              <label className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-surface-subtle border border-line-subtle cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncEnabled}
                  onChange={(e) => setSyncEnabled(e.target.checked)}
                  className="rounded accent-blue-600"
                />
                <span className="text-xs font-medium text-content-primary">
                  Sync Google
                </span>
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-line-subtle">
            {isEditing && !calendar?.isPrimary ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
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
                disabled={saving || !name.trim()}
                className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                {saving ? 'Salvando...' : isEditing ? 'Salvar alterações' : 'Criar Agenda'}
              </button>
            </div>
          </div>
        </form>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Excluir Agenda"
        message={`Excluir a agenda "${calendar?.name ?? ''}" e todas as suas atividades?`}
        confirmLabel="Excluir"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
};
