import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastVariant = 'success' | 'info' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  title: string;
  detail?: string;
  variant: ToastVariant;
}

interface ToastHostProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastHost({ toasts, onDismiss }: ToastHostProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed bottom-16 right-4 z-[80] flex max-w-sm flex-col gap-2 sm:bottom-5"
    >
      {toasts.map((toast) => {
        const style =
          toast.variant === 'success'
            ? 'border-emerald-500/35 bg-[#121815] text-emerald-100'
            : toast.variant === 'warning'
            ? 'border-amber-500/35 bg-[#1a1612] text-amber-100'
            : toast.variant === 'error'
            ? 'border-rose-500/40 bg-[#1a1214] text-rose-100'
            : 'border-[#2e2f36] bg-[#141519] text-[#f4f4f5]';

        const Icon =
          toast.variant === 'success'
            ? CheckCircle2
            : toast.variant === 'warning'
            ? AlertTriangle
            : toast.variant === 'error'
            ? XCircle
            : Info;

        const iconColor =
          toast.variant === 'success'
            ? 'text-emerald-400'
            : toast.variant === 'warning'
            ? 'text-amber-400'
            : toast.variant === 'error'
            ? 'text-rose-400'
            : 'text-[#d4d4d8]';

        return (
          <div
            key={toast.id}
            role={toast.variant === 'error' || toast.variant === 'warning' ? 'alert' : 'status'}
            className={`studio-modal-enter pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 shadow-2xl ${style}`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} strokeWidth={1.5} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold leading-snug">{toast.title}</p>
              {toast.detail && (
                <p className="mt-0.5 text-[11px] leading-snug opacity-85">{toast.detail}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-white/60 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
