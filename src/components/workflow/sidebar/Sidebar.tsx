"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useWorkflowStore } from "@src/stores/workflow-store";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Box,
  FileImage,
  History,
  LayoutGrid,
  Layers,
  Search,
  Settings,
  Sparkles,
  Trash2,
} from "lucide-react";

// Dynamic import to prevent hydration mismatch
const UserButton = dynamic(
  () => import("@clerk/nextjs").then((mod) => mod.UserButton),
  { ssr: false }
);
import { getPaletteItems, createDefaultNodeData, NODE_TYPES } from "@src/workflows/nodes/registry";
import { formatUtcTimestamp } from "@src/lib/utils/date";
import { createNodeId } from "@src/lib/utils/id";
import { randomNodePosition } from "@src/lib/utils/position";
import { Modal } from "@src/components/ui/Modal";
import { Spinner } from "@src/components/ui/Spinner";
import { toastError, toastSuccess } from "@src/components/ui/Toast";
import { workflowsApi, type WorkflowListItem } from "@src/lib/api/workflows";
import { QUERY_KEYS } from "@src/constants/query-keys";
import { MESSAGES } from "@src/constants/messages";
import type { WorkflowNodeData } from "@src/stores/workflow-store";

export type SidebarSection = "workflows" | "palette" | "history" | "assets" | "models" | "settings";

// All node types from the config-driven registry
export type NodeTypeItem = (typeof NODE_TYPES)[number];

export type SidebarProps = {
  open: boolean;
  section: SidebarSection;
  onOpenChange: (open: boolean) => void;
  onSectionChange: (section: SidebarSection) => void;
  currentWorkflowId: string | null;
  onOpenWorkflow: (workflowId: string) => void;
  onCreateWorkflow: () => void;
};

type RailButtonProps = {
  active: boolean;
  title: string;
  onClick: () => void;
  children: React.ReactNode;
};

function RailButton({ active, title, onClick, children }: RailButtonProps) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={[
        "h-10 w-10 rounded-xl grid place-items-center border transition-colors",
        active
          ? "border-[color:var(--accent-soft)] bg-[color:var(--accent)] text-[color:var(--accent-ink)]"
          : "border-transparent text-text-secondary hover:border-border hover:bg-bg-secondary",
      ].join(" ")}
    >
      {children}
    </button>
  );
}

/**
 * Color mapping for node palette items.
 */
const NODE_COLOR_MAP: Record<string, string> = {
  sky: "bg-sky-500",
  fuchsia: "bg-fuchsia-500",
  emerald: "bg-emerald-500",
  amber: "bg-amber-500",
  rose: "bg-rose-500",
  violet: "bg-violet-500",
  cyan: "bg-cyan-500",
  slate: "bg-slate-500",
  orange: "bg-orange-500",
  lime: "bg-lime-500",
};

type NodePaletteItemProps = {
  item: {
    type: string;
    title: string;
    subtitle: string;
    color: string;
  };
  Icon: React.ComponentType<{ className?: string }>;
  onAdd: () => void;
  onDragStart: (e: React.DragEvent) => void;
};

function NodePaletteItem({ item, Icon, onAdd, onDragStart }: NodePaletteItemProps) {
  const colorClass = NODE_COLOR_MAP[item.color] ?? "bg-slate-500";
  
  return (
    <button
      type="button"
      draggable
      onClick={onAdd}
      onDragStart={onDragStart}
      title={item.subtitle}
      className={[
        "group relative rounded-2xl border border-border bg-bg-primary p-3 transition-all",
        "hover:bg-bg-tertiary hover:shadow-[var(--shadow-sm)] hover:border-[color:var(--border-hover)]",
        "active:scale-[0.98]",
      ].join(" ")}
    >
      <div className="flex flex-col items-center justify-center gap-2">
        {/* Icon with color indicator */}
        <div className="relative">
          <div className="h-10 w-10 rounded-xl border border-border bg-bg-secondary grid place-items-center group-hover:bg-bg-primary transition-colors">
            <Icon className="h-4.5 w-4.5 text-text-secondary group-hover:text-text-primary transition-colors" />
          </div>
          {/* Color dot indicator */}
          <span className={`absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full ${colorClass} ring-2 ring-bg-primary`} />
        </div>
        <div className="text-[11px] font-medium leading-tight text-text-primary text-center line-clamp-2">
          {item.title}
        </div>
      </div>
    </button>
  );
}

/**
 * Sidebar component with navigation rail and expandable panel.
 */
export function Sidebar(props: SidebarProps) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const addNode = useWorkflowStore((s) => s.addNode);
  const resetWorkflow = useWorkflowStore((s) => s.reset);
  const queryClient = useQueryClient();

  // Delete modal state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [workflowToDelete, setWorkflowToDelete] = useState<WorkflowListItem | null>(null);

  // Fetch workflows list
  const workflowsQuery = useQuery({
    queryKey: QUERY_KEYS.workflows,
    enabled: props.open && props.section === "workflows",
    queryFn: () => workflowsApi.list(),
    staleTime: 5_000,
    refetchOnMount: "always",
  });

  // Delete workflow mutation
  const deleteWorkflowMutation = useMutation({
    mutationFn: (id: string) => workflowsApi.delete(id),
    onSuccess: (_, deletedId) => {
      // Remove from cache
      queryClient.setQueryData<WorkflowListItem[] | undefined>(
        QUERY_KEYS.workflows,
        (old) => old?.filter((w) => w.id !== deletedId)
      );
      // Remove single workflow query
      queryClient.removeQueries({ queryKey: QUERY_KEYS.workflow(deletedId) });
      
      toastSuccess(MESSAGES.success.workflowDeleted);
      setDeleteModalOpen(false);
      setWorkflowToDelete(null);

      // If we deleted the currently open workflow, redirect to list
      if (props.currentWorkflowId === deletedId) {
        resetWorkflow();
        router.push("/workflow");
      }
    },
    onError: (err) => {
      toastError(MESSAGES.error.workflowDeleteFailed, err instanceof Error ? err.message : undefined);
    },
  });

  // Config-driven palette items from registry
  const registryPaletteItems = useMemo(() => {
    return getPaletteItems().map((item) => ({
      ...item,
      isLegacy: false,
    }));
  }, []);

  // Combined palette items with search filter
  const paletteItems = useMemo(() => {
    const allItems = [...registryPaletteItems];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter(
      (x) => (x.title + " " + x.subtitle).toLowerCase().includes(q)
    );
  }, [searchQuery, registryPaletteItems]);

  // Handle adding a node from palette
  const handleAddNode = (type: NodeTypeItem) => {
    const id = createNodeId(type);
    const position = randomNodePosition();

    // Config-driven node handling
    const data = createDefaultNodeData(type) as WorkflowNodeData;
    addNode({ id, type, position, data });
  };

  // Filter workflows by search query
  const filteredWorkflows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = workflowsQuery.data ?? [];
    if (!q) return base;
    return base.filter(
      (w) => (w.name || MESSAGES.labels.untitled).toLowerCase().includes(q) || w.id.toLowerCase().includes(q)
    );
  }, [searchQuery, workflowsQuery.data]);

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
    <>
      <div className="h-screen flex text-text-primary">
        {/* Left icon rail */}
        <div className="w-14 border-r border-border bg-bg-secondary flex flex-col items-center py-3 gap-2">
          <button
            type="button"
            title={props.open ? "Close sidebar" : "Open sidebar"}
            onClick={() => props.onOpenChange(!props.open)}
            className={[
              "h-10 w-10 rounded-xl border grid place-items-center shadow-[var(--shadow-sm)] transition-all duration-300",
              props.open
                ? "border-text-primary bg-text-primary text-bg-primary"
                : "border-border bg-bg-tertiary text-text-primary hover:bg-bg-secondary",
            ].join(" ")}
          >
            <span className="text-sm font-bold font-display">X</span>
          </button>

          <div className="mt-2 flex flex-col gap-2">
            <RailButton
              title="Workflows"
              active={props.section === "workflows"}
              onClick={() => {
                props.onSectionChange("workflows");
                props.onOpenChange(props.section === "workflows" && props.open ? false : true);
              }}
            >
              <LayoutGrid className="h-4 w-4" />
            </RailButton>
            <RailButton
              title="Search / Palette"
              active={props.section === "palette"}
              onClick={() => {
                props.onSectionChange("palette");
                props.onOpenChange(props.section === "palette" && props.open ? false : true);
              }}
            >
              <Search className="h-4 w-4" />
            </RailButton>
            <RailButton
              title="History"
              active={props.section === "history"}
              onClick={() => {
                props.onSectionChange("history");
                props.onOpenChange(props.section === "history" && props.open ? false : true);
              }}
            >
              <History className="h-4 w-4" />
            </RailButton>
            <RailButton
              title="Assets"
              active={props.section === "assets"}
              onClick={() => {
                props.onSectionChange("assets");
                props.onOpenChange(props.section === "assets" && props.open ? false : true);
              }}
            >
              <FileImage className="h-4 w-4" />
            </RailButton>
            <RailButton
              title="Models"
              active={props.section === "models"}
              onClick={() => {
                props.onSectionChange("models");
                props.onOpenChange(props.section === "models" && props.open ? false : true);
              }}
            >
              <Layers className="h-4 w-4" />
            </RailButton>
            <RailButton
              title="Settings"
              active={props.section === "settings"}
              onClick={() => {
                props.onSectionChange("settings");
                props.onOpenChange(props.section === "settings" && props.open ? false : true);
              }}
            >
              <Settings className="h-4 w-4" />
            </RailButton>
          </div>

          <div className="flex-1" />
          
          {/* User profile / logout */}
          <div className="pb-3 flex flex-col items-center gap-2">
            <UserButton 
              appearance={{
                elements: {
                  avatarBox: "h-9 w-9",
                },
              }}
            />
            <div className="text-[10px] text-text-muted">v0</div>
          </div>
        </div>

        {/* Expandable panel */}
        {props.open ? (
          <div className="w-[320px] border-r border-border bg-bg-secondary flex flex-col h-screen">
            {/* Header - Fixed */}
            <div className="flex-shrink-0 px-4 pt-4 pb-3 border-b border-border">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => props.onOpenChange(false)}
                  className="flex items-center gap-2 group"
                  title="Close sidebar"
                >
                  <div className="w-8 h-8 bg-text-primary rounded-lg flex items-center justify-center transition-transform group-hover:scale-105">
                    <span className="text-bg-primary text-sm font-bold font-display">X</span>
                  </div>
                  <div className="text-left">
                    <div className="text-sm font-bold text-text-primary font-display tracking-tight">WorkflowX</div>
                    <div className="text-[10px] text-text-secondary font-medium uppercase tracking-wider opacity-60">
                      {props.section === "workflows" ? "Workflows" : "Node Palette"}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => props.onOpenChange(false)}
                  className="h-7 w-7 rounded-lg border border-transparent hover:border-border hover:bg-bg-tertiary grid place-items-center text-text-secondary hover:text-text-primary transition-colors"
                  title="Close panel"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
              </div>
              
              {/* Search */}
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-border bg-bg-primary px-3 py-2 focus-within:ring-2 focus-within:ring-[color:var(--ring)] transition-shadow">
                <Search className="h-4 w-4 text-text-secondary flex-shrink-0" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={props.section === "workflows" ? "Search workflows..." : "Search nodes..."}
                  className="w-full bg-transparent text-sm outline-none placeholder:text-text-muted"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="text-text-muted hover:text-text-secondary"
                  >
                    <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </div>

              {/* Section tabs */}
              <div className="mt-3 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => props.onSectionChange("workflows")}
                  className={[
                    "rounded-lg px-2.5 py-1.5 text-xs font-medium border transition-colors",
                    props.section === "workflows"
                      ? "border-[color:var(--accent-soft)] bg-[color:var(--accent)] text-[color:var(--accent-ink)]"
                      : "border-transparent text-text-secondary hover:border-border hover:bg-bg-tertiary hover:text-text-primary",
                  ].join(" ")}
                >
                  Workflows
                </button>
                <button
                  type="button"
                  onClick={() => props.onSectionChange("palette")}
                  className={[
                    "rounded-lg px-2.5 py-1.5 text-xs font-medium border transition-colors",
                    props.section === "palette"
                      ? "border-[color:var(--accent-soft)] bg-[color:var(--accent)] text-[color:var(--accent-ink)]"
                      : "border-transparent text-text-secondary hover:border-border hover:bg-bg-tertiary hover:text-text-primary",
                  ].join(" ")}
                >
                  Nodes
                </button>
              </div>
            </div>

            {/* Scrollable content */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent hover:scrollbar-thumb-text-muted">
              {props.section === "workflows" ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        props.onCreateWorkflow();
                        props.onOpenChange(false);
                      }}
                      className="flex-1 rounded-xl border border-border bg-bg-primary px-3 py-2 text-xs font-semibold text-text-primary hover:bg-bg-tertiary"
                    >
                      New workflow
                    </button>
                    <button
                      type="button"
                      onClick={() => void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.workflows })}
                      className="rounded-xl border border-border bg-bg-primary px-3 py-2 text-xs font-semibold text-text-primary hover:bg-bg-tertiary"
                      title="Refresh"
                    >
                      ↻
                    </button>
                  </div>

                  {workflowsQuery.isLoading ? (
                    <div className="rounded-xl border border-border bg-bg-primary px-3 py-4 flex justify-center">
                      <Spinner size="sm" label={MESSAGES.labels.loading} />
                    </div>
                  ) : workflowsQuery.error ? (
                    <div className="rounded-xl border border-border bg-bg-primary px-3 py-2 text-xs text-text-secondary">
                      Error:{" "}
                      {workflowsQuery.error instanceof Error
                        ? workflowsQuery.error.message
                        : MESSAGES.error.workflowLoadFailed}
                    </div>
                  ) : null}

                  <div className="space-y-2">
                    {filteredWorkflows.map((w) => {
                      const active = props.currentWorkflowId === w.id;
                      const isDeleting = deleteWorkflowMutation.isPending && deleteWorkflowMutation.variables === w.id;
                      return (
                        <div
                          key={w.id}
                          className={[
                            "group relative w-full rounded-2xl border px-3 py-2 transition-colors cursor-pointer",
                            active
                              ? "border-[color:var(--accent-soft)] bg-[color:var(--accent)] text-[color:var(--accent-ink)]"
                              : "border-border bg-bg-primary hover:bg-bg-tertiary",
                          ].join(" ")}
                          onClick={() => {
                            props.onOpenWorkflow(w.id);
                            props.onOpenChange(false);
                          }}
                        >
                          <div className="text-sm font-semibold truncate pr-6">{w.name || MESSAGES.labels.untitled}</div>
                          <div className="text-[11px] opacity-80 truncate">
                            {formatUtcTimestamp(w.updatedAt)}
                          </div>
                          <button
                            type="button"
                            title="Delete workflow"
                            disabled={isDeleting}
                            onClick={(e) => openDeleteModal(e, w)}
                            className={[
                              "absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg",
                              "opacity-0 group-hover:opacity-100 transition-opacity",
                              active
                                ? "hover:bg-[color:var(--accent-soft)] text-[color:var(--accent-ink)]"
                                : "hover:bg-bg-secondary text-text-secondary hover:text-red-500",
                              isDeleting ? "opacity-50" : "",
                            ].join(" ")}
                          >
                            {isDeleting ? <Spinner size="sm" /> : <Trash2 className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      );
                    })}
                    {!filteredWorkflows.length && !workflowsQuery.isLoading ? (
                      <div className="rounded-xl border border-border bg-bg-primary px-3 py-2 text-xs text-text-secondary">
                        No workflows yet.
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : (
                <>
                  {/* Source nodes */}
                  <div className="flex items-center gap-2 mb-3">
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
                      Source
                    </span>
                    <span className="text-[10px] text-text-muted">
                      ({paletteItems.filter((item) => item.category === "source").length})
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {paletteItems
                      .filter((item) => item.category === "source")
                      .map((item) => {
                        const Icon = item.icon;
                        return (
                          <NodePaletteItem
                            key={item.type}
                            item={item}
                            Icon={Icon}
                            onAdd={() => handleAddNode(item.type)}
                            onDragStart={(e) => {
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData("application/reactflow", item.type);
                            }}
                          />
                        );
                      })}
                  </div>

                  {/* Transform nodes */}
                  <div className="flex items-center gap-2 mt-5 mb-3">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
                      Transform
                    </span>
                    <span className="text-[10px] text-text-muted">
                      ({paletteItems.filter((item) => item.category === "transform").length})
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {paletteItems
                      .filter((item) => item.category === "transform")
                      .map((item) => {
                        const Icon = item.icon;
                        return (
                          <NodePaletteItem
                            key={item.type}
                            item={item}
                            Icon={Icon}
                            onAdd={() => handleAddNode(item.type)}
                            onDragStart={(e) => {
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData("application/reactflow", item.type);
                            }}
                          />
                        );
                      })}
                  </div>

                  {/* Media nodes */}
                  <div className="flex items-center gap-2 mt-5 mb-3">
                    <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
                      Media
                    </span>
                    <span className="text-[10px] text-text-muted">
                      ({paletteItems.filter((item) => item.category === "media").length})
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {paletteItems
                      .filter((item) => item.category === "media")
                      .map((item) => {
                        const Icon = item.icon;
                        return (
                          <NodePaletteItem
                            key={item.type}
                            item={item}
                            Icon={Icon}
                            onAdd={() => handleAddNode(item.type)}
                            onDragStart={(e) => {
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData("application/reactflow", item.type);
                            }}
                          />
                        );
                      })}
                  </div>

                  {/* Bottom padding for scroll */}
                  <div className="h-4" />
                </>
              )}
            </div>
          </div>
        ) : null}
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
    </>
  );
}
