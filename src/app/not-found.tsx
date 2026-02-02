"use client";

import { useRouter } from "next/navigation";

/**
 * Global 404 page for the app.
 */
export default function NotFound() {
  const router = useRouter();

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary grid place-items-center px-6">
      <div className="max-w-md w-full rounded-[26px] border border-border bg-bg-secondary p-8 shadow-[var(--shadow)] text-center">
        <div className="text-6xl mb-4">404</div>
        <div className="text-xl font-semibold">Page not found</div>
        <div className="mt-2 text-sm text-text-secondary">
          The page you're looking for doesn't exist or has been moved.
        </div>
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="flex-1 rounded-2xl border border-border bg-bg-primary px-4 py-3 text-sm font-semibold hover:bg-bg-tertiary"
          >
            Go back
          </button>
          <button
            type="button"
            onClick={() => router.push("/workflow")}
            className="flex-1 rounded-2xl border border-border bg-text-primary px-4 py-3 text-sm font-semibold text-bg-secondary hover:opacity-95"
          >
            Workflows
          </button>
        </div>
      </div>
    </div>
  );
}
