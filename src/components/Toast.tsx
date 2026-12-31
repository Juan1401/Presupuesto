import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import type { ToastMessage } from '../types/budget';

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) return null;

  const styles =
    toast.tone === 'success'
      ? 'border-emerald-500/40 bg-emerald-950/95 text-emerald-100'
      : toast.tone === 'error'
        ? 'border-rose-500/40 bg-rose-950/95 text-rose-100'
        : toast.tone === 'warning'
          ? 'border-amber-500/40 bg-amber-950/95 text-amber-100'
          : 'border-teal-500/40 bg-slate-900/95 text-teal-100';

  const Icon =
    toast.tone === 'success'
      ? CheckCircle2
      : toast.tone === 'error' || toast.tone === 'warning'
        ? AlertCircle
        : Info;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-4">
      <div
        role="alert"
        className={`pointer-events-auto flex w-full max-w-md items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm shadow-xl backdrop-blur-md ${styles}`}
      >
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        <p className="flex-1 leading-snug">{toast.text}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Descartar notificación"
          className="rounded-md p-1 opacity-75 hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
