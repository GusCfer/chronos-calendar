import type React from 'react';
import type { CalendarAgenda, CalendarEvent, CalendarViewType } from '@shared/types';

export interface ModuleContextProps {
  calendars: CalendarAgenda[];
  events: CalendarEvent[];
  anchorDate: Date;
  activeView: CalendarViewType;
  onSelectDate: (date: Date) => void;
  onEditEvent: (event: CalendarEvent) => void;
  onCreateEvent: (draft?: { start: Date; end: Date; allDay?: boolean }) => void;
}

export interface CustomViewDefinition {
  id: string;
  label: string;
  component: React.FC<ModuleContextProps>;
}

/**
 * Modular plugin/extension contract.
 * To add a new feature in the future (e.g., Pomodoro, Tasks, Habit Tracker, AI Assistant),
 * create a folder under src/renderer/modules/<your-module>/ and register a CalendarModule here.
 */
export interface CalendarModule {
  id: string;
  name: string;
  description: string;
  version: string;
  defaultEnabled: boolean;
  /** Optional widgets rendered in the left sidebar */
  sidebarWidget?: React.FC<ModuleContextProps>;
  /** Optional action button or widget in the top toolbar */
  toolbarWidget?: React.FC<ModuleContextProps>;
  /** Optional additional calendar views (e.g., Agenda list, Timeline, Kanban) */
  customViews?: CustomViewDefinition[];
}

class ModuleRegistry {
  private modules = new Map<string, CalendarModule>();

  register(mod: CalendarModule): void {
    this.modules.set(mod.id, mod);
  }

  unregister(id: string): void {
    this.modules.delete(id);
  }

  getAll(): CalendarModule[] {
    return Array.from(this.modules.values());
  }

  getEnabled(enabledMap: Record<string, boolean>): CalendarModule[] {
    return this.getAll().filter((m) =>
      enabledMap[m.id] !== undefined ? enabledMap[m.id] : m.defaultEnabled
    );
  }
}

export const moduleRegistry = new ModuleRegistry();
