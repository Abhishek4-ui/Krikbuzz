import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useToastStore } from '../../store/toastStore';

export function ToastContainer() {
  const { toasts, removeToast } = useToastStore();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg backdrop-blur animate-fade-in ${
            toast.type === 'success'
              ? 'border-pitch-500/40 bg-pitch-900/95 text-pitch-50'
              : toast.type === 'error'
              ? 'border-red-500/40 bg-red-950/95 text-red-50'
              : 'border-navy-600 bg-navy-900/95 text-slate-100'
          }`}
        >
          {toast.type === 'success' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-pitch-400" />}
          {toast.type === 'error' && <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />}
          {toast.type === 'info' && <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />}
          <span className="flex-1 leading-snug">{toast.message}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => removeToast(toast.id)}
            className="opacity-70 transition hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
