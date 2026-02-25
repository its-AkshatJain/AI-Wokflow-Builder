"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { Sidebar, type SidebarSection } from "@src/components/workflow/sidebar/Sidebar";
import { Spinner } from "@src/components/ui/Spinner";
import { Modal } from "@src/components/ui/Modal";
import { toastError, toastSuccess } from "@src/components/ui/Toast";
import { formatUtcTimestamp } from "@src/lib/utils/date";
import { workflowsApi, type WorkflowListItem } from "@src/lib/api/workflows";
import { QUERY_KEYS } from "@src/constants/query-keys";
import { MESSAGES } from "@src/constants/messages";

export default function WorkflowsListPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarSection, setSidebarSection] = useState<SidebarSection>("workflows");
  
  // Delete confirmation modal state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [workflowToDelete, setWorkflowToDelete] = useState<WorkflowListItem | null>(null);

  const workflowsQuery = useQuery({
    queryKey: QUERY_KEYS.workflows,
    queryFn: () => workflowsApi.list(),
    staleTime: 15_000,
  });

  const createWorkflowMutation = useMutation({
    mutationFn: () => workflowsApi.create(),
    onSuccess: (newWorkflow) => {
      // Add to workflows list cache
      queryClient.setQueryData<WorkflowListItem[] | undefined>(
        QUERY_KEYS.workflows,
        (old) => old ? [newWorkflow, ...old] : [newWorkflow]
      );
      toastSuccess(MESSAGES.success.workflowCreated);
      router.push(`/workflow/${newWorkflow.id}`);
    },
    onError: (err) => {
      toastError(MESSAGES.error.workflowCreateFailed, err instanceof Error ? err.message : undefined);
    },
  });

  const deleteWorkflowMutation = useMutation({
    mutationFn: (id: string) => workflowsApi.delete(id),
    onSuccess: (_, deletedId) => {
      queryClient.setQueryData<WorkflowListItem[] | undefined>(
        QUERY_KEYS.workflows,
        (old) => old?.filter((w) => w.id !== deletedId)
      );
      // Also invalidate single workflow query
      queryClient.removeQueries({ queryKey: QUERY_KEYS.workflow(deletedId) });
      toastSuccess(MESSAGES.success.workflowDeleted);
      setDeleteModalOpen(false);
      setWorkflowToDelete(null);
    },
    onError: (err) => {
      toastError(MESSAGES.error.workflowDeleteFailed, err instanceof Error ? err.message : undefined);
    },
  });

  const workflows = workflowsQuery.data ?? [];

  const openDeleteModal = (e: React.MouseEvent, workflow: WorkflowListItem) => {
    e.stopPropagation();
    setWorkflowToDelete(workflow);
    setDeleteModalOpen(true);
  };

  const handleDelete = async () => {
    if (!workflowToDelete) return;
    await deleteWorkflowMutation.mutateAsync(workflowToDelete.id);
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-bg-primary text-text-primary">
      <div className="hidden md:block">
        <Sidebar
          open={sidebarOpen}
          section={sidebarSection}
          onOpenChange={setSidebarOpen}
          onSectionChange={setSidebarSection}
          currentWorkflowId={null}
          onOpenWorkflow={(id) => router.push(`/workflow/${id}`)}
          onCreateWorkflow={() => void createWorkflowMutation.mutateAsync()}
        />
      </div>

      <div className="flex-1 min-w-0">
        <div className="mx-auto max-w-4xl px-6 py-10">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xl font-semibold">Workflows</div>
              <div className="text-sm text-text-secondary">
                Pick a workflow or create a new one.
              </div>
            </div>
            <button
              type="button"
              onClick={() => void createWorkflowMutation.mutateAsync()}
              className="rounded-2xl border border-border bg-bg-secondary px-4 py-2 text-sm font-semibold hover:opacity-90 shadow-[var(--shadow-sm)] flex items-center gap-2"
              disabled={createWorkflowMutation.isPending}
            >
              {createWorkflowMutation.isPending ? (
                <>
                  <Spinner size="sm" />
                  <span>{MESSAGES.labels.creating}</span>
                </>
              ) : (
                "New workflow"
              )}
            </button>
          </div>

          {workflowsQuery.isLoading ? (
            <div className="mt-6 rounded-[26px] border border-border bg-bg-secondary p-8 shadow-[var(--shadow)] flex justify-center">
              <Spinner size="lg" label={MESSAGES.labels.loadingWorkflows} />
            </div>
          ) : workflowsQuery.error ? (
            <div className="mt-6 rounded-[26px] border border-border bg-bg-secondary p-6 shadow-[var(--shadow)]">
              <div className="text-red-500 font-semibold">Error loading workflows</div>
              <div className="mt-2 text-sm text-text-secondary">
                {workflowsQuery.error instanceof Error
                  ? workflowsQuery.error.message
                  : MESSAGES.error.workflowLoadFailed}
              </div>
              <button
                type="button"
                onClick={() => workflowsQuery.refetch()}
                className="mt-4 rounded-2xl border border-border bg-bg-primary px-4 py-2 text-sm font-semibold hover:bg-bg-tertiary"
              >
                Retry
              </button>
            </div>
          ) : workflows.length === 0 ? (
            <div className="mt-6 rounded-[26px] border border-border bg-bg-secondary p-8 shadow-[var(--shadow)]">
              <div className="text-lg font-semibold">No workflows yet</div>
              <div className="mt-2 text-sm text-text-secondary">
                Create your first workflow to start building.
              </div>
              <button
                type="button"
                onClick={() => void createWorkflowMutation.mutateAsync()}
                className="mt-5 rounded-2xl border border-border bg-text-primary px-4 py-2 text-sm font-semibold text-bg-secondary hover:opacity-95 flex items-center gap-2"
                disabled={createWorkflowMutation.isPending}
              >
                {createWorkflowMutation.isPending ? (
                  <>
                    <Spinner size="sm" />
                    <span>{MESSAGES.labels.creating}</span>
                  </>
                ) : (
                  "New workflow"
                )}
              </button>
            </div>
          ) : (
            <div className="mt-6 grid gap-3">
              {workflows.map((w) => {
                const isDeleting = deleteWorkflowMutation.isPending && deleteWorkflowMutation.variables === w.id;
                return (
                  <div
                    key={w.id}
                    className="group relative rounded-2xl border border-border bg-bg-secondary p-4 hover:bg-bg-tertiary shadow-[var(--shadow-sm)] cursor-pointer"
                    onClick={() => router.push(`/workflow/${w.id}`)}
                  >
                    <div className="text-sm font-semibold truncate pr-10">{w.name || MESSAGES.labels.untitled}</div>
                    <div className="mt-1 text-[11px] text-text-secondary">
                      Updated {formatUtcTimestamp(w.updatedAt)}
                    </div>
                    <button
                      type="button"
                      title="Delete workflow"
                      disabled={isDeleting}
                      onClick={(e) => openDeleteModal(e, w)}
                      className={[
                        "absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-xl",
                        "opacity-0 group-hover:opacity-100 transition-opacity",
                        "hover:bg-bg-primary text-text-secondary hover:text-red-500",
                        isDeleting ? "opacity-50 cursor-not-allowed" : "",
                      ].join(" ")}
                    >
                      {isDeleting ? <Spinner size="sm" /> : <Trash2 className="h-4 w-4" />}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Delete confirmation modal */}
      <Modal
        open={deleteModalOpen}
        title="Delete workflow"
        description={MESSAGES.confirm.deleteWorkflow(workflowToDelete?.name || MESSAGES.labels.untitled)}
        primaryActionText="Delete"
        primaryActionVariant="danger"
        primaryActionLoading={deleteWorkflowMutation.isPending}
        onPrimaryAction={handleDelete}
        secondaryActionText="Cancel"
        onSecondaryAction={() => {
          setDeleteModalOpen(false);
          setWorkflowToDelete(null);
        }}
        onClose={() => {
          setDeleteModalOpen(false);
          setWorkflowToDelete(null);
        }}
      />
    </div>
  );
}
