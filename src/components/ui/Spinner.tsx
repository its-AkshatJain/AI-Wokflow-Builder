"use client";

export type SpinnerProps = {
  /** Optional label text to display next to spinner */
  label?: string;
  /** Size variant */
  size?: "sm" | "md" | "lg";
};

/**
 * Loading spinner component with optional label.
 */
export function Spinner({ label, size = "md" }: SpinnerProps) {
  const sizeClasses = {
    sm: "h-4 w-4",
    md: "h-5 w-5",
    lg: "h-6 w-6",
  };

  return (
    <div className="inline-flex items-center gap-2 text-text-secondary">
      <span
        className={`${sizeClasses[size]} rounded-full border-2 border-[color:var(--border)] border-t-transparent animate-spin`}
      />
      {label ? <span className="text-sm">{label}</span> : null}
    </div>
  );
}
