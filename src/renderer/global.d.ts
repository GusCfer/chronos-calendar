import type { ChronosAPI } from '@shared/types';

declare global {
  interface Window {
    chronos?: ChronosAPI;
  }
}

export {};
