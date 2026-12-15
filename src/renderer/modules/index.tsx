import React, { useMemo } from 'react';
import { Clock, MapPin, CalendarDays } from 'lucide-react';
import { moduleRegistry, type ModuleContextProps } from '@renderer/core/moduleRegistry';
import { formatTime, MONTH_SHORT_PT, parseEventDate } from '@shared/dateUtils';

const UpcomingWidget: React.FC<ModuleContextProps> = ({
  calendars,
  events,
  onEditEvent,
}) => {
  const calMap = useMemo(
    () => new Map(calendars.map((c) => [c.id, c])),
    [calendars]
  );

  const upcoming = useMemo(() => {
    const now = Date.now();
    return events
      .filter((ev) => {
        const end = parseEventDate(ev.end, ev.allDay);
        if (ev.allDay) end.setHours(23, 59, 59, 999);
        return end.getTime() >= now;
      })
      .sort(
        (a, b) =>
          parseEventDate(a.start, a.allDay).getTime() -
          parseEventDate(b.start, b.allDay).getTime()
      )
      .slice(0, 4);
  }, [events]);

  return (
    <div className="pt-3 border-t border-line-subtle">
      <div className="flex items-center justify-between px-1 mb-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-content-muted">
          Próximas Atividades
        </span>
        <Clock className="w-3.5 h-3.5 text-content-muted" />
      </div>
      {upcoming.length === 0 ? (
        <p className="text-xs text-content-muted px-1 py-2">
          Nenhuma atividade próxima agendada.
        </p>
      ) : (
        <div className="space-y-1.5">
          {upcoming.map((ev) => {
            const cal = calMap.get(ev.calendarId);
            const color = ev.colorOverride || cal?.color || '#2563EB';
            const start = parseEventDate(ev.start, ev.allDay);
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => onEditEvent(ev)}
                className="w-full text-left px-2.5 py-2 rounded-lg bg-surface-subtle hover:bg-surface-hover transition-colors flex items-start gap-2 border border-transparent hover:border-line-subtle"
              >
                <span
                  className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                  style={{ backgroundColor: color }}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-content-primary truncate">
                    {ev.title}
                  </div>
                  <div className="text-[11px] text-content-secondary mt-0.5">
                    {start.getDate()} {MONTH_SHORT_PT[start.getMonth()]} •{' '}
                    {ev.allDay ? 'Dia inteiro' : formatTime(start)}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

const AgendaListView: React.FC<ModuleContextProps> = ({
  calendars,
  events,
  onEditEvent,
  onSelectDate,
}) => {
  const calMap = useMemo(
    () => new Map(calendars.map((c) => [c.id, c])),
    [calendars]
  );

  const grouped = useMemo(() => {
    const sorted = [...events].sort(
      (a, b) =>
        parseEventDate(a.start, a.allDay).getTime() -
        parseEventDate(b.start, b.allDay).getTime()
    );

    const groups = new Map<string, { date: Date; items: typeof events }>();
    for (const ev of sorted) {
      const dt = parseEventDate(ev.start, ev.allDay);
      const key = `${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}`;
      let group = groups.get(key);
      if (!group) {
        group = { date: dt, items: [] };
        groups.set(key, group);
      }
      group.items.push(ev);
    }
    return Array.from(groups.values());
  }, [events]);

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center gap-2 text-content-secondary text-sm">
          <CalendarDays className="w-4 h-4 text-accent" />
          <span>Lista cronológica de todas as atividades visíveis ({events.length})</span>
        </div>

        {grouped.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line-strong p-12 text-center text-content-muted">
            Nenhum evento encontrado para as agendas selecionadas.
          </div>
        ) : (
          grouped.map(({ date, items }) => (
            <div key={date.toISOString()} className="flex gap-4">
              <button
                type="button"
                onClick={() => onSelectDate(date)}
                className="w-20 shrink-0 text-left pt-1 group"
              >
                <div className="text-xs uppercase font-semibold text-content-muted group-hover:text-accent">
                  {MONTH_SHORT_PT[date.getMonth()]} {date.getFullYear()}
                </div>
                <div className="text-2xl font-bold text-content-primary leading-tight">
                  {date.getDate()}
                </div>
              </button>

              <div className="flex-1 space-y-2">
                {items.map((ev) => {
                  const cal = calMap.get(ev.calendarId);
                  const color = ev.colorOverride || cal?.color || '#2563EB';
                  const start = parseEventDate(ev.start, ev.allDay);
                  const end = parseEventDate(ev.end, ev.allDay);

                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => onEditEvent(ev)}
                      className="w-full text-left p-3.5 rounded-xl bg-surface-elevated border border-line-subtle hover:border-line-strong transition-all flex items-start gap-3 shadow-sm"
                    >
                      <div
                        className="w-1.5 self-stretch rounded-full shrink-0"
                        style={{ backgroundColor: color }}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-content-primary truncate">
                            {ev.title}
                          </span>
                          <span className="text-xs text-content-secondary shrink-0">
                            {ev.allDay
                              ? 'Dia inteiro'
                              : `${formatTime(start)} – ${formatTime(end)}`}
                          </span>
                        </div>
                        {ev.description && (
                          <p className="text-xs text-content-secondary mt-1 line-clamp-2">
                            {ev.description}
                          </p>
                        )}
                        <div className="flex items-center gap-3 mt-2 text-[11px] text-content-muted">
                          {cal && (
                            <span className="inline-flex items-center gap-1">
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{ backgroundColor: cal.color }}
                              />
                              {cal.name}
                            </span>
                          )}
                          {ev.location && (
                            <span className="inline-flex items-center gap-1 truncate">
                              <MapPin className="w-3 h-3" />
                              {ev.location}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export function registerBuiltInModules(): void {
  moduleRegistry.register({
    id: 'upcoming-widget',
    name: 'Próximas Atividades',
    description: 'Exibe um resumo rápido dos próximos eventos na barra lateral.',
    version: '1.0.0',
    defaultEnabled: true,
    sidebarWidget: UpcomingWidget,
  });

  moduleRegistry.register({
    id: 'agenda-list-view',
    name: 'Visualização em Lista (Agenda)',
    description: 'Adiciona uma aba extra de lista cronológica ao seletor de visualizações.',
    version: '1.0.0',
    defaultEnabled: false,
    customViews: [
      {
        id: 'agenda',
        label: 'Lista',
        component: AgendaListView,
      },
    ],
  });

  moduleRegistry.register({
    id: 'keyboard-shortcuts',
    name: 'Atalhos de Teclado',
    description:
      'Permite navegar rapidamente: W (Semana), M (Mês), Y (Ano), T (Hoje), N (Novo evento).',
    version: '1.0.0',
    defaultEnabled: true,
  });
}
