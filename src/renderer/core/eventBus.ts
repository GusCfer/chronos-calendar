import type {
  AppNotificationPayload,
  CalendarAgenda,
  CalendarEvent,
  CalendarViewType,
} from '@shared/types';

export interface ChronosEventMap {
  'event:created': CalendarEvent;
  'event:updated': CalendarEvent;
  'event:deleted': { id: string };
  'calendar:created': CalendarAgenda;
  'calendar:updated': CalendarAgenda;
  'calendar:deleted': { id: string };
  'view:changed': { view: CalendarViewType };
  'notification:fired': AppNotificationPayload;
}

type Listener<T> = (payload: T) => void;

class TypedEventBus {
  private listeners = new Map<keyof ChronosEventMap, Set<Listener<unknown>>>();

  on<K extends keyof ChronosEventMap>(
    event: K,
    listener: Listener<ChronosEventMap[K]>
  ): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as Listener<unknown>);
    return () => {
      set?.delete(listener as Listener<unknown>);
    };
  }

  emit<K extends keyof ChronosEventMap>(event: K, payload: ChronosEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const listener of set) {
      try {
        listener(payload);
      } catch (err) {
        console.error(`[ChronosEventBus] Error in "${String(event)}" listener:`, err);
      }
    }
  }
}

export const chronosEventBus = new TypedEventBus();
