import Link from "next/link";
import { ArrowRight, LayoutGrid } from "lucide-react";
import { SignedIn, SignedOut, SignInButton, UserButton } from "@clerk/nextjs";

export default function Home() {
  return (
    <div className="min-h-screen bg-bg-primary text-text-primary">
      <div className="mx-auto max-w-5xl px-6 py-14">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl border border-border bg-bg-secondary shadow-[var(--shadow-sm)] grid place-items-center">
              <LayoutGrid className="h-4 w-4 opacity-90" />
            </div>
            <div>
              <div className="text-base font-semibold leading-5">Workflow</div>
              <div className="text-xs text-text-secondary">Studio</div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <SignedOut>
              <SignInButton mode="modal">
                <button className="inline-flex items-center justify-center rounded-2xl border border-border bg-bg-secondary px-4 py-2 text-sm font-semibold hover:opacity-90 shadow-[var(--shadow-sm)]">
                  Sign in
                </button>
              </SignInButton>
            </SignedOut>
            <SignedIn>
              <Link
                href="/workflow"
                className="inline-flex items-center justify-center rounded-2xl border border-border bg-bg-secondary px-4 py-2 text-sm font-semibold hover:opacity-90 shadow-[var(--shadow-sm)]"
              >
                Open builder <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
              <UserButton afterSignOutUrl="/" />
            </SignedIn>
          </div>
        </div>

        <div className="mt-12 grid gap-10 md:grid-cols-2">
          <div>
            <h1 className="text-3xl font-semibold leading-tight tracking-tight">
              Production-grade visual workflows for AI pipelines.
            </h1>
            <p className="mt-3 text-base leading-7 text-text-secondary">
              Compose nodes on a canvas, run via Trigger.dev, and inspect a durable execution history.
            </p>
            <div className="mt-6 flex gap-3">
              <Link
                href="/workflow"
                className="inline-flex items-center justify-center rounded-2xl border border-border bg-text-primary px-4 py-2 text-sm font-semibold text-bg-secondary hover:opacity-95"
              >
                Start building
              </Link>
              <Link
                href="/workflow"
                className="inline-flex items-center justify-center rounded-2xl border border-border bg-bg-secondary px-4 py-2 text-sm font-semibold hover:opacity-90"
              >
                View demo
              </Link>
            </div>
          </div>

          <div className="rounded-[26px] border border-border bg-bg-secondary p-5 shadow-[var(--shadow)]">
            <div className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
              What we wire next
            </div>
            <ul className="mt-3 space-y-2 text-sm text-text-secondary">
              <li>Config-driven nodes (UI + handles + Zod schemas from one file)</li>
              <li>DB-backed workflows + versions + auto-save</li>
              <li>Trigger.dev orchestration + realtime + history</li>
              <li>Credits ledger + public REST API</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
