"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

type ErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

/**
 * Global error boundary for runtime errors.
 */
export default function GlobalError({ error, reset }: ErrorProps) {
  const router = useRouter();

  useEffect(() => {
    // Log error to console in development
    console.error("Runtime error:", error);
  }, [error]);

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary grid place-items-center px-6">
      <div className="max-w-md w-full rounded-[26px] border border-border bg-bg-secondary p-8 shadow-[var(--shadow)] text-center">
        <div className="text-6xl mb-4">⚠️</div>
        <div className="text-xl font-semibold">Something went wrong</div>
        <div className="mt-2 text-sm text-text-secondary">
          An unexpected error occurred. Please try again.
        </div>
        {process.env.NODE_ENV === "development" && error.message && (
          <div className="mt-4 rounded-xl border border-border bg-bg-primary p-3 text-left">
            <div className="text-xs font-mono text-red-500 break-all">
              {error.message}
            </div>
          </div>
        )}
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="flex-1 rounded-2xl border border-border bg-bg-primary px-4 py-3 text-sm font-semibold hover:bg-bg-tertiary"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => router.push("/workflow")}
            className="flex-1 rounded-2xl border border-border bg-text-primary px-4 py-3 text-sm font-semibold text-bg-secondary hover:opacity-95"
          >
            Go home
          </button>
        </div>
      </div>
    </div>
  );
}
