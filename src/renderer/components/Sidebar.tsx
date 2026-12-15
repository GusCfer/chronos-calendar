import React from 'react';
import { Check, Cloud, Pencil, Plus } from 'lucide-react';
import type { CalendarAgenda, CalendarEvent } from '@shared/types';
import { useCalendar } from '@renderer/context/CalendarContext';
import { moduleRegistry, type ModuleContextProps } from '@renderer/core/moduleRegistry';
import { MiniCalendar } from './MiniCalendar';

interface SidebarProps {
  open: boolean;
  onNewEvent: () => void;
  onNewCalendar: () => void;
  onEditCalendar: (cal: CalendarAgenda) => void;
  onEditEvent: (event: CalendarEvent) => void;
  onCreateEventDraft: (draft?: { start: Date; end: Date; allDay?: boolean }) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  onNewEvent,
  onNewCalendar,
  onEditCalendar,
  onEditEvent,
  onCreateEventDraft,
}) => {
  const {
    calendars,
    visibleEvents,
    settings,
    anchorDate,
    activeView,
    setAnchorDate,
    updateCalendar,
  } = useCalendar();

  if (!open) return null;

  const enabledModules = moduleRegistry.getEnabled(settings.enabledModules);
  const moduleProps: ModuleContextProps = {
    calendars,
    events: visibleEvents,
    anchorDate,
    activeView,
    onSelectDate: setAnchorDate,
    onEditEvent,
    onCreateEvent: onCreateEventDraft,
  };

  return (
    <aside className="w-[264px] shrink-0 border-r border-line-subtle bg-surface-base flex flex-col overflow-hidden">
      <div className="p-4 pb-3">
        <button
          type="button"
          onClick={onNewEvent}
          className="w-full py-2.5 px-4 rounded-xl bg-accent hover:bg-accent-hover text-white font-semibold text-sm shadow-sm hover:shadow transition-all inline-flex items-center justify-center gap-2"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          Criar Atividade
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-5">
        <MiniCalendar
          selectedDate={anchorDate}
          weekStartsOn={settings.weekStartsOn}
          onSelectDate={setAnchorDate}
        />

        {/* Minhas Agendas */}
        <div className="pt-3 border-t border-line-subtle">
          <div className="flex items-center justify-between px-1 mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-content-muted">
              Minhas Agendas
            </span>
            <button
              type="button"
              onClick={onNewCalendar}
              title="Criar nova agenda"
              className="p-1 rounded-md text-content-secondary hover:text-accent hover:bg-accent-soft transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1">
            {calendars.map((cal) => (
              <div
                key={cal.id}
                className="group flex items-center gap-2 px-1.5 py-1.5 rounded-lg hover:bg-surface-hover transition-colors"
              >
                <button
                  type="button"
                  onClick={() =>
                    void updateCalendar({ id: cal.id, visible: !cal.visible })
                  }
                  className="w-4 h-4 rounded flex items-center justify-center shrink-0 transition-all border"
                  style={{
                    backgroundColor: cal.visible ? cal.color : 'transparent',
                    borderColor: cal.color,
                  }}
                  title={cal.visible ? 'Ocultar agenda' : 'Exibir agenda'}
                >
                  {cal.visible && <Check className="w-3 h-3 text-white stroke-[3]" />}
                </button>

                <div
                  className="flex-1 min-w-0 cursor-pointer"
                  onClick={() =>
                    void updateCalendar({ id: cal.id, visible: !cal.visible })
                  }
                  title={cal.description || cal.name}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium text-content-primary truncate">
                      {cal.name}
                    </span>
                    {cal.provider === 'google' && (
                      <Cloud className="w-3 h-3 text-content-muted shrink-0" />
                    )}
                  </div>
                  {cal.description && (
                    <div className="text-[10px] text-content-muted truncate">
                      {cal.description}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onEditCalendar(cal)}
                  className="p-1 rounded-md text-content-muted opacity-0 group-hover:opacity-100 hover:text-content-primary hover:bg-surface-active transition-all"
                  title="Editar agenda"
                >
                  <Pencil className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={onNewCalendar}
            className="mt-2 w-full py-1.5 px-2.5 rounded-lg border border-dashed border-line-strong text-xs font-medium text-content-secondary hover:text-accent hover:border-accent hover:bg-accent-soft/40 transition-colors inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Nova Agenda
          </button>
        </div>

        {/* Dynamic Module Sidebar Widgets */}
        {enabledModules.map((mod) =>
          mod.sidebarWidget ? (
            <mod.sidebarWidget key={mod.id} {...moduleProps} />
          ) : null
        )}
      </div>
    </aside>
  );
};
