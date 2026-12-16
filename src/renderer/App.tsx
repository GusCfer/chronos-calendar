import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { CalendarAgenda, CalendarEvent } from '@shared/types';
import { CalendarProvider, useCalendar } from '@renderer/context/CalendarContext';
import { moduleRegistry } from '@renderer/core/moduleRegistry';
import { Header } from '@renderer/components/Header';
import { Sidebar } from '@renderer/components/Sidebar';
import { WeekView } from '@renderer/views/WeekView';
import { MonthView } from '@renderer/views/MonthView';
import { YearView } from '@renderer/views/YearView';
import { EventModal, type EventDraft } from '@renderer/components/EventModal';
import { CalendarModal } from '@renderer/components/CalendarModal';
import { SettingsModal, type SettingsTab } from '@renderer/components/SettingsModal';
import { ToastContainer } from '@renderer/components/ToastContainer';
import { ProjectsWorkspace } from '@renderer/modules/projects/ProjectsWorkspace';
import { TodoWorkspace } from '@renderer/modules/todos/TodoWorkspace';

const CalendarShell: React.FC = () => {
  const {
    loading,
    calendars,
    visibleEvents,
    settings,
    activeView,
    setActiveView,
    anchorDate,
    setAnchorDate,
    goToToday,
    createEvent,
    updateEvent,
    projectsState,
    updateProjectsState,
    todos,
    updateTodos,
  } = useCalendar();

  const [appSection, setAppSection] = useState<'calendar' | 'projects' | 'todos'>('calendar');
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const handleChangeAppSection = useCallback(
    (section: 'calendar' | 'projects' | 'todos') => {
      setAppSection(section);
    },
    []
  );
  const [eventModalState, setEventModalState] = useState<{
    open: boolean;
    event: CalendarEvent | null;
    draft: EventDraft | null;
  }>({ open: false, event: null, draft: null });

  const [calendarModalState, setCalendarModalState] = useState<{
    open: boolean;
    calendar: CalendarAgenda | null;
  }>({ open: false, calendar: null });

  const [settingsModal, setSettingsModal] = useState<{
    open: boolean;
    tab: SettingsTab;
  }>({ open: false, tab: 'general' });

  const openNewEventModal = useCallback((draft?: EventDraft) => {
    const start = draft?.start ?? new Date(new Date().setMinutes(0, 0, 0) + 3600_000);
    const end = draft?.end ?? new Date(start.getTime() + 3600_000);
    setEventModalState({
      open: true,
      event: null,
      draft: { start, end, allDay: draft?.allDay ?? false },
    });
  }, []);

  const openEditEventModal = useCallback((ev: CalendarEvent) => {
    setEventModalState({ open: true, event: ev, draft: null });
  }, []);

  const handleQuickUpdateEvent = useCallback(
    async (id: string, start: string, end: string) => {
      await updateEvent({ id, start, end });
    },
    [updateEvent]
  );

  const handleCopyEvent = useCallback(
    async (ev: CalendarEvent, start: string, end: string) => {
      await createEvent({
        calendarId: ev.calendarId,
        title: ev.title,
        description: ev.description,
        location: ev.location,
        start,
        end,
        allDay: ev.allDay,
        colorOverride: ev.colorOverride,
        reminders: [...ev.reminders],
        metadata: ev.metadata,
      });
    },
    [createEvent]
  );

  const handleJumpToDayInWeek = useCallback(
    (date: Date) => {
      setAnchorDate(date);
      setActiveView('week');
    },
    [setAnchorDate, setActiveView]
  );

  const handleSelectMonthFromYear = useCallback(
    (year: number, month: number) => {
      setAnchorDate(new Date(year, month, 1));
      setActiveView('month');
    },
    [setAnchorDate, setActiveView]
  );

  // Keyboard shortcuts module support
  const shortcutsEnabled =
    settings.enabledModules['keyboard-shortcuts'] !== undefined
      ? settings.enabledModules['keyboard-shortcuts']
      : true;

  useEffect(() => {
    if (!shortcutsEnabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === 'escape') {
        setEventModalState({ open: false, event: null, draft: null });
        setCalendarModalState({ open: false, calendar: null });
        setSettingsModal((prev) => ({ ...prev, open: false }));
      } else if (
        eventModalState.open ||
        calendarModalState.open ||
        settingsModal.open
      ) {
        return;
      } else if (key === 'w') {
        setAppSection('calendar');
        setActiveView('week');
      } else if (key === 'm') {
        setAppSection('calendar');
        setActiveView('month');
      } else if (key === 'y') {
        setAppSection('calendar');
        setActiveView('year');
      } else if (key === 'p') {
        setAppSection((s) => (s === 'calendar' ? 'projects' : 'calendar'));
      } else if (key === 't') {
        goToToday();
      } else if (key === 'n' && appSection === 'calendar') {
        e.preventDefault();
        openNewEventModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    shortcutsEnabled,
    eventModalState.open,
    calendarModalState.open,
    settingsModal.open,
    setActiveView,
    goToToday,
    openNewEventModal,
    appSection,
  ]);

  const activeCustomView = useMemo(() => {
    const enabled = moduleRegistry.getEnabled(settings.enabledModules);
    for (const mod of enabled) {
      const found = mod.customViews?.find((v) => v.id === activeView);
      if (found) return found;
    }
    return null;
  }, [activeView, settings.enabledModules]);

  if (loading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-surface-base text-content-secondary text-sm">
        Carregando Chronos Calendar...
      </div>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-surface-base text-content-primary overflow-hidden">
      <Header
        appSection={appSection}
        onChangeAppSection={handleChangeAppSection}
        onToggleSidebar={() => setSidebarOpen((o) => !o)}
        onOpenSettings={(tab = 'general') => setSettingsModal({ open: true, tab })}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Keep ProjectsWorkspace & TodoWorkspace mounted so expanded folders, open notes, and active tabs persist across section switches */}
        <div
          className={
            appSection === 'projects'
              ? 'flex-1 min-w-0 min-h-0 flex'
              : 'hidden'
          }
        >
          <ProjectsWorkspace
            state={projectsState}
            notesStorageDir={settings.notesStorageDir}
            onOpenStorageSettings={() => setSettingsModal({ open: true, tab: 'general' })}
            onChangeState={updateProjectsState}
          />
        </div>

        <div
          className={
            appSection === 'todos'
              ? 'flex-1 min-w-0 min-h-0 flex'
              : 'hidden'
          }
        >
          <TodoWorkspace
            todos={todos}
            weekStartsOn={settings.weekStartsOn}
            onChangeTodos={updateTodos}
          />
        </div>

        {appSection === 'calendar' && (
          <>
            <Sidebar
              open={sidebarOpen}
              onNewEvent={() => openNewEventModal()}
              onNewCalendar={() => setCalendarModalState({ open: true, calendar: null })}
              onEditCalendar={(cal) => setCalendarModalState({ open: true, calendar: cal })}
              onEditEvent={openEditEventModal}
              onCreateEventDraft={openNewEventModal}
            />

            <main className="flex-1 min-w-0 min-h-0 overflow-hidden">
              {activeView === 'week' && (
                <WeekView
                  anchorDate={anchorDate}
                  weekStartsOn={settings.weekStartsOn}
                  calendars={calendars}
                  events={visibleEvents}
                  onCreateDraft={openNewEventModal}
                  onEditEvent={openEditEventModal}
                  onQuickUpdateEvent={handleQuickUpdateEvent}
                />
              )}

              {activeView === 'month' && (
                <MonthView
                  anchorDate={anchorDate}
                  weekStartsOn={settings.weekStartsOn}
                  calendars={calendars}
                  events={visibleEvents}
                  onCreateDraft={openNewEventModal}
                  onEditEvent={openEditEventModal}
                  onJumpToDayInWeek={handleJumpToDayInWeek}
                  onMoveEvent={handleQuickUpdateEvent}
                  onCopyEvent={handleCopyEvent}
                />
              )}

              {activeView === 'year' && (
                <YearView
                  anchorDate={anchorDate}
                  weekStartsOn={settings.weekStartsOn}
                  calendars={calendars}
                  events={visibleEvents}
                  onSelectMonth={handleSelectMonthFromYear}
                  onJumpToDayInWeek={handleJumpToDayInWeek}
                  onCreateDraft={openNewEventModal}
                  onEditEvent={openEditEventModal}
                />
              )}

              {activeCustomView && (
                <activeCustomView.component
                  calendars={calendars}
                  events={visibleEvents}
                  anchorDate={anchorDate}
                  activeView={activeView}
                  onSelectDate={handleJumpToDayInWeek}
                  onEditEvent={openEditEventModal}
                  onCreateEvent={openNewEventModal}
                />
              )}
            </main>
          </>
        )}
      </div>

      {eventModalState.open && (
        <EventModal
          event={eventModalState.event}
          draft={eventModalState.draft}
          onClose={() => setEventModalState({ open: false, event: null, draft: null })}
        />
      )}

      {calendarModalState.open && (
        <CalendarModal
          calendar={calendarModalState.calendar}
          onClose={() => setCalendarModalState({ open: false, calendar: null })}
        />
      )}

      {settingsModal.open && (
        <SettingsModal
          initialTab={settingsModal.tab}
          onClose={() => setSettingsModal((prev) => ({ ...prev, open: false }))}
        />
      )}

      <ToastContainer />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <CalendarProvider>
      <CalendarShell />
    </CalendarProvider>
  );
};
