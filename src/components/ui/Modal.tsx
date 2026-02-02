"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export type ModalProps = {
  /** Whether the modal is open */
  open: boolean;
  /** Modal title */
  title: string;
  /** Optional description below title */
  description?: string;
  /** Modal body content */
  children?: React.ReactNode;

  /** Primary action button text */
  primaryActionText?: string;
  /** Primary action button variant */
  primaryActionVariant?: "primary" | "danger";
  /** Primary action click handler */
  onPrimaryAction?: () => void | Promise<void>;
  /** Whether primary action is loading */
  primaryActionLoading?: boolean;

  /** Secondary action button text */
  secondaryActionText?: string;
  /** Secondary action click handler */
  onSecondaryAction?: () => void;

  /** Close handler (called on backdrop click, X button, or Escape) */
  onClose: () => void;
};

/**
 * Lock body scroll when modal is open.
 */
function useLockBodyScroll(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [locked]);
}

/**
 * Modal dialog component with customizable actions.
 */
export function Modal(props: ModalProps) {
  useLockBodyScroll(props.open);

  // Handle Escape key
  useEffect(() => {
    if (!props.open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") props.onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [props]);

  if (!props.open) return null;
  if (typeof document === "undefined") return null;

  const primaryVariant = props.primaryActionVariant ?? "primary";
  const primaryClass =
    primaryVariant === "danger"
      ? "bg-[color:var(--danger,#ef4444)] text-white hover:opacity-90"
      : "bg-text-primary text-bg-secondary hover:opacity-95";

  return createPortal(
    <div className="fixed inset-0 z-50">
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close modal"
        className="absolute inset-0 bg-black/40"
        onClick={() => props.onClose()}
      />

      {/* Modal content */}
      <div className="absolute inset-0 grid place-items-center p-4">
        <div className="w-full max-w-lg rounded-[26px] border border-border bg-bg-secondary shadow-[var(--shadow)]">
          {/* Header */}
          <div className="flex items-start gap-3 border-b border-border px-5 py-4">
            <div className="min-w-0 flex-1">
              <div className="text-base font-semibold text-text-primary">{props.title}</div>
              {props.description ? (
                <div className="mt-1 text-sm text-text-secondary">{props.description}</div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => props.onClose()}
              className="rounded-xl border border-transparent p-2 text-text-secondary hover:border-border hover:bg-bg-tertiary hover:text-text-primary"
              title="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Body */}
          {props.children ? <div className="px-5 py-4">{props.children}</div> : null}

          {/* Footer actions */}
          {(props.primaryActionText || props.secondaryActionText) && (
            <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-4">
              {props.secondaryActionText ? (
                <button
                  type="button"
                  onClick={() => props.onSecondaryAction?.()}
                  className="rounded-2xl border border-border bg-bg-primary px-4 py-2 text-sm font-semibold text-text-primary hover:bg-bg-tertiary"
                  disabled={props.primaryActionLoading}
                >
                  {props.secondaryActionText}
                </button>
              ) : null}
              {props.primaryActionText ? (
                <button
                  type="button"
                  onClick={() => props.onPrimaryAction?.()}
                  className={`rounded-2xl px-4 py-2 text-sm font-semibold ${primaryClass}`}
                  disabled={props.primaryActionLoading}
                >
                  {props.primaryActionLoading ? "Working…" : props.primaryActionText}
                </button>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
