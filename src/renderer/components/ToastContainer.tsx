import React from 'react';
import { Bell, X } from 'lucide-react';
import { useCalendar } from '@renderer/context/CalendarContext';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useCalendar();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2.5 max-w-sm w-full pointer-events-none">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto rounded-xl bg-surface-elevated border border-line-strong shadow-2xl p-3.5 flex items-start gap-3 animate-in fade-in slide-in-from-bottom-2"
          style={{ borderLeftWidth: '4px', borderLeftColor: toast.color }}
        >
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-white"
            style={{ backgroundColor: toast.color }}
          >
            <Bell className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-bold text-content-primary truncate">
              {toast.title}
            </div>
            <p className="text-[11px] text-content-secondary mt-0.5 leading-snug">
              {toast.body}
            </p>
          </div>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            className="p-1 rounded-md text-content-muted hover:text-content-primary hover:bg-surface-hover"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
