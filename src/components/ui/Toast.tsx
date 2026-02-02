"use client";

import toast from "react-hot-toast";
import { CheckCircle, XCircle, AlertCircle, Info, X } from "lucide-react";

export type ToastType = "success" | "error" | "warning" | "info";

export type ToastOptions = {
  title: string;
  description?: string;
  type?: ToastType;
  duration?: number;
};

const icons: Record<ToastType, React.ReactNode> = {
  success: <CheckCircle className="h-5 w-5 text-emerald-500" />,
  error: <XCircle className="h-5 w-5 text-red-500" />,
  warning: <AlertCircle className="h-5 w-5 text-amber-500" />,
  info: <Info className="h-5 w-5 text-sky-500" />,
};

/**
 * Custom toast component for consistent styling.
 */
function CustomToastContent({ 
  title, 
  description, 
  type = "info",
  onDismiss,
}: ToastOptions & { onDismiss?: () => void }) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex-shrink-0 pt-0.5">{icons[type]}</div>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-text-primary">{title}</div>
        {description ? (
          <div className="mt-1 text-sm text-text-secondary">{description}</div>
        ) : null}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="flex-shrink-0 p-0.5 rounded-md text-text-muted hover:text-text-primary hover:bg-bg-tertiary transition-colors"
          aria-label="Dismiss"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

/**
 * Show a toast notification.
 */
export function showToast(options: ToastOptions) {
  const { duration = 5000 } = options;

  return toast.custom(
    (t) => (
      <div 
        className={`rounded-2xl border border-border bg-bg-secondary px-4 py-3 shadow-[var(--shadow)] transition-opacity ${
          t.visible ? "opacity-100" : "opacity-0"
        }`}
      >
        <CustomToastContent {...options} onDismiss={() => toast.dismiss(t.id)} />
      </div>
    ),
    { duration }
  );
}

/**
 * Shorthand toast functions.
 */
export const toastSuccess = (title: string, description?: string) =>
  showToast({ title, description, type: "success" });

export const toastError = (title: string, description?: string) =>
  showToast({ title, description, type: "error" });

export const toastWarning = (title: string, description?: string) =>
  showToast({ title, description, type: "warning" });

export const toastInfo = (title: string, description?: string) =>
  showToast({ title, description, type: "info" });
