"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { notFound, useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Edge, Node, Viewport } from "reactflow";

import { Sidebar, type SidebarSection } from "@src/components/workflow/sidebar/Sidebar";
import { Spinner } from "@src/components/ui/Spinner";
import { toastError, toastSuccess } from "@src/components/ui/Toast";
import { useWorkflowStore, type WorkflowNodeData } from "@src/stores/workflow-store";
import { workflowsApi, ApiError, type WorkflowListItem, type WorkflowData } from "@src/lib/api/workflows";
import { QUERY_KEYS } from "@src/constants/query-keys";
import { MESSAGES } from "@src/constants/messages";

// React Flow is not SSR-safe; render it client-only to avoid hydration mismatches.
const WorkflowCanvas = dynamic(
  () => import("@src/components/workflow/canvas/WorkflowCanvas").then((m) => m.WorkflowCanvas),
  { ssr: false, loading: () => <CanvasLoadingState /> }
);

function CanvasLoadingState() {
  return (
    <div className="flex-1 grid place-items-center bg-bg-primary">
      <Spinner size="lg" label="Loading canvas..." />
    </div>
  );
}

function toStringParam(value: string | string[] | undefined): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? null;
  return null;
}

export default function WorkflowBuilderPage() {
  const router = useRouter();
  const params = useParams();
  const workflowId = toStringParam((params as Record<string, string | string[] | undefined>)["id"]);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarSection, setSidebarSection] = useState<SidebarSection>("palette");

  const [workflowName, setWorkflowName] = useState<string>(MESSAGES.labels.untitled);
  const [workflowNameDraft, setWorkflowNameDraft] = useState<string>(MESSAGES.labels.untitled);

  const nodes = useWorkflowStore((s) => s.nodes);
  const edges = useWorkflowStore((s) => s.edges);
  const viewport = useWorkflowStore((s) => s.viewport);
  const loadWorkflow = useWorkflowStore((s) => s.loadWorkflow);
  const resetWorkflow = useWorkflowStore((s) => s.reset);
  const setCurrentWorkflowId = useWorkflowStore((s) => s.setCurrentWorkflowId);

  // Set current workflow ID in store when it changes
  useEffect(() => {
    setCurrentWorkflowId(workflowId);
    return () => setCurrentWorkflowId(null);
  }, [workflowId, setCurrentWorkflowId]);

  const queryClient = useQueryClient();
  const skipNextAutosaveRef = useRef(false);
  const hydratedWorkflowIdRef = useRef<string | null>(null);

  // Adjust sidebar on mount based on screen width
  useEffect(() => {
    setSidebarOpen(window.innerWidth >= 768);
  }, []);

  // Create workflow mutation
  const createWorkflowMutation = useMutation({
    mutationFn: () => workflowsApi.create(),
    onSuccess: (newWorkflow) => {
      // Add to workflows list cache
      queryClient.setQueryData<WorkflowListItem[] | undefined>(
        QUERY_KEYS.workflows,
        (old) => old ? [newWorkflow, ...old] : [newWorkflow]
      );
      toastSuccess(MESSAGES.success.workflowCreated);
    },
    onError: (err) => {
      toastError(MESSAGES.error.workflowCreateFailed, err instanceof Error ? err.message : undefined);
    },
  });

  const openWorkflow = (id: string) => {
    // Reset hydration ref when switching workflows
    if (id !== workflowId) {
      hydratedWorkflowIdRef.current = null;
    }
    router.push(`/workflow/${id}`);
  };

  const createWorkflow = async () => {
    const newWorkflow = await createWorkflowMutation.mutateAsync();
    router.push(`/workflow/${newWorkflow.id}`);
  };

  // Fetch workflow data
  const workflowQuery = useQuery({
    queryKey: QUERY_KEYS.workflow(workflowId ?? ""),
    enabled: Boolean(workflowId),
    retry: (failureCount, error) => {
      // Don't retry on 404
      if (error instanceof ApiError && error.status === 404) {
        return false;
      }
      return failureCount < 2;
    },
    queryFn: () => workflowsApi.get(workflowId as string),
    staleTime: 30_000,
  });

  // Handle workflow not found - redirect to list
  useEffect(() => {
    if (workflowQuery.error) {
      const isNotFound =
        (workflowQuery.error instanceof ApiError && workflowQuery.error.status === 404) ||
        (workflowQuery.error instanceof Error && workflowQuery.error.message.includes("404"));

      if (isNotFound) {
        // Reset store and redirect
        resetWorkflow();
        notFound();
      }
    }
  }, [workflowQuery.error, resetWorkflow]);

  // Hydrate store from fetched workflow
  useEffect(() => {
    const wf = workflowQuery.data;
    if (!wf) return;
    if (hydratedWorkflowIdRef.current === wf.id) return;
    hydratedWorkflowIdRef.current = wf.id;

    const loadedNodes = (Array.isArray(wf.nodes) ? wf.nodes : []) as Node<WorkflowNodeData>[];
    const loadedEdges = (Array.isArray(wf.edges) ? wf.edges : []) as Edge[];
    const loadedViewport = (
      wf.viewport && typeof wf.viewport === "object" ? wf.viewport : undefined
    ) as Viewport | undefined;

    loadWorkflow(loadedNodes, loadedEdges, loadedViewport);
    const name = wf.name?.trim() ? wf.name : MESSAGES.labels.untitled;
    setWorkflowName(name);
    setWorkflowNameDraft(name);
    skipNextAutosaveRef.current = true;
  }, [loadWorkflow, workflowQuery.data]);

  // Save name mutation
  const saveNameMutation = useMutation({
    mutationFn: (args: { id: string; name: string }) =>
      workflowsApi.update(args.id, { name: args.name }),
    onSuccess: (result, args) => {
      if (!workflowId) return;
      queryClient.setQueryData<WorkflowData | undefined>(
        QUERY_KEYS.workflow(workflowId),
        (old) => old ? { ...old, name: args.name } : old
      );
      queryClient.setQueryData<WorkflowListItem[] | undefined>(
        QUERY_KEYS.workflows,
        (old) => {
          if (!old) return old;
          return old.map((w) =>
            w.id === workflowId ? { ...w, name: args.name, updatedAt: result.updatedAt } : w
          );
        }
      );
    },
    onError: (err) => {
      toastError(MESSAGES.error.nameSaveFailed, err instanceof Error ? err.message : undefined);
    },
  });

  const commitName = () => {
    if (!workflowId) return;
    const next = workflowNameDraft.trim() || MESSAGES.labels.untitled;
    if (next === workflowName) return;
    setWorkflowName(next);
    void saveNameMutation.mutateAsync({ id: workflowId, name: next });
  };

  // Ref to track if we have unsaved changes
  const hasUnsavedChangesRef = useRef(false);
  const lastSavedRef = useRef<string | null>(null);

  // Function to save workflow immediately
  const saveWorkflowNow = useCallback(() => {
    if (!workflowId || !hasUnsavedChangesRef.current) return;
    
    // Ensure viewport is always a valid object
    const viewportToSave = viewport && typeof viewport === "object" 
      ? viewport 
      : { x: 0, y: 0, zoom: 1 };
    
    const currentState = JSON.stringify({ nodes, edges, viewport: viewportToSave });
    if (currentState === lastSavedRef.current) return;
    
    lastSavedRef.current = currentState;
    hasUnsavedChangesRef.current = false;
    void workflowsApi.update(workflowId, { nodes, edges, viewport: viewportToSave, schemaVer: 1 });
  }, [workflowId, nodes, edges, viewport]);

  // Debounced graph auto-save
  useEffect(() => {
    if (!workflowId) return;
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      lastSavedRef.current = JSON.stringify({ nodes, edges, viewport });
      return;
    }
    
    hasUnsavedChangesRef.current = true;
    const t = window.setTimeout(() => {
      saveWorkflowNow();
    }, 700);
    return () => window.clearTimeout(t);
  }, [workflowId, nodes, edges, viewport, saveWorkflowNow]);

  // Save on page unload (browser close, refresh, navigation away)
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChangesRef.current && workflowId) {
        // Try to save synchronously (may not complete)
        saveWorkflowNow();
        // Show browser's "unsaved changes" dialog
        e.preventDefault();
        e.returnValue = "";
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [workflowId, saveWorkflowNow]);

  // Save on visibility change (tab switch, minimize)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden" && hasUnsavedChangesRef.current) {
        saveWorkflowNow();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [saveWorkflowNow]);

  // Missing workflow ID state
  if (!workflowId) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary grid place-items-center px-6">
        <div className="max-w-md w-full rounded-[26px] border border-border bg-bg-secondary p-6 shadow-[var(--shadow)]">
          <div className="text-lg font-semibold">Missing workflow id</div>
          <div className="mt-2 text-sm text-text-secondary">
            Go back to workflows list and open a workflow.
          </div>
          <button
            type="button"
            onClick={() => router.push("/workflow")}
            className="mt-4 w-full rounded-2xl border border-border bg-bg-primary px-4 py-2 text-sm font-semibold hover:bg-bg-tertiary"
          >
            Back to workflows
          </button>
        </div>
      </div>
    );
  }

  // Loading state
  if (workflowQuery.isLoading) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary grid place-items-center">
        <Spinner size="lg" label={MESSAGES.labels.loadingWorkflow} />
      </div>
    );
  }

  // Error state (non-404 errors)
  if (workflowQuery.error && !(workflowQuery.error instanceof ApiError && workflowQuery.error.status === 404)) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary grid place-items-center px-6">
        <div className="max-w-md w-full rounded-[26px] border border-border bg-bg-secondary p-6 shadow-[var(--shadow)]">
          <div className="text-lg font-semibold text-red-500">Error loading workflow</div>
          <div className="mt-2 text-sm text-text-secondary">
            {workflowQuery.error instanceof Error ? workflowQuery.error.message : MESSAGES.error.unknownError}
          </div>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => workflowQuery.refetch()}
              className="flex-1 rounded-2xl border border-border bg-bg-primary px-4 py-2 text-sm font-semibold hover:bg-bg-tertiary"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => router.push("/workflow")}
              className="flex-1 rounded-2xl border border-border bg-bg-primary px-4 py-2 text-sm font-semibold hover:bg-bg-tertiary"
            >
              Back to workflows
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full overflow-hidden bg-bg-primary text-text-primary">
      {/* Desktop sidebar */}
      <div className="hidden md:block">
        <Sidebar
          open={sidebarOpen}
          section={sidebarSection}
          onOpenChange={setSidebarOpen}
          onSectionChange={setSidebarSection}
          currentWorkflowId={workflowId}
          onOpenWorkflow={(id) => openWorkflow(id)}
          onCreateWorkflow={() => void createWorkflow()}
        />
      </div>

      {/* Mobile overlay */}
      <div className="md:hidden fixed inset-0 z-30 pointer-events-none">
        <div className="pointer-events-auto absolute left-0 top-0 bottom-0">
          <Sidebar
            open={sidebarOpen}
            section={sidebarSection}
            onOpenChange={setSidebarOpen}
            onSectionChange={setSidebarSection}
            currentWorkflowId={workflowId}
            onOpenWorkflow={(id) => openWorkflow(id)}
            onCreateWorkflow={() => void createWorkflow()}
          />
        </div>
        {sidebarOpen ? (
          <div
            className="pointer-events-auto absolute inset-0 bg-black/40"
            onClick={() => setSidebarOpen(false)}
          />
        ) : null}
      </div>

      {/* Canvas */}
      <div className="flex-1 flex h-screen min-w-0">
        <WorkflowCanvas
          sidebarOpen={sidebarOpen}
          workflowId={workflowId}
          workflowNameDraft={workflowNameDraft}
          onWorkflowNameDraftChange={setWorkflowNameDraft}
          onWorkflowNameCommit={commitName}
        />
      </div>
    </div>
  );
}
