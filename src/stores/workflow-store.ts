"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type Viewport,
} from "reactflow";
import type { NodeResultStatus, WorkflowStatus } from "@src/constants/trigger";
import {
  CURRENT_SCHEMA_VERSION,
  createWorkflowExport,
  validateWorkflowExport,
  migrateWorkflowExport,
  type WorkflowExportV1,
} from "@src/lib/utils/workflow-export";

/**
 * Valid LLM models - must match llm/config.ts
 * Used to normalize old/invalid model values on load.
 * NOTE: Some free models may be temporarily unavailable - Gemma is most reliable.
 */
const VALID_LLM_MODELS = [
  "google/gemma-3-27b-it:free",
  "google/gemma-3-12b-it:free",
  "qwen/qwen3-4b:free",
  "mistralai/mistral-small-3.1-24b-instruct:free",
] as const;

const DEFAULT_LLM_MODEL = "google/gemma-3-27b-it:free";

/**
 * Normalize edges to ensure they have the correct type for TypedEdge rendering.
 * This fixes edges loaded from the database that might not have the type set.
 * Uses "typed" as the edge type to avoid conflicts with React Flow's built-in "default" type.
 */
function normalizeEdges(edges: Edge[]): Edge[] {
  return edges.map((edge) => ({
    ...edge,
    // Always use "typed" to ensure our TypedEdge component is used
    // This overwrites any existing type including "default" which conflicts with React Flow internals
    type: "typed",
  }));
}

/**
 * Normalize nodes to fix invalid/outdated data.
 * This handles migrations when node configs change (e.g., model options updated).
 */
function normalizeNodes(nodes: Node<WorkflowNodeData>[]): Node<WorkflowNodeData>[] {
  return nodes.map((node) => {
    // Fix LLM nodes with invalid model values
    if (node.type === "llm" && "model" in node.data) {
      const currentModel = node.data.model as string;
      const isValidModel = VALID_LLM_MODELS.includes(currentModel as typeof VALID_LLM_MODELS[number]);
      
      if (!isValidModel) {
        console.log(`[WorkflowStore] Migrating LLM node ${node.id}: "${currentModel}" -> "${DEFAULT_LLM_MODEL}"`);
        return {
          ...node,
          data: {
            ...node.data,
            model: DEFAULT_LLM_MODEL,
          },
        };
      }
    }
    return node;
  });
}

export type WorkflowNodeType = "text" | "image" | "llm";

/**
 * Execution progress data from the orchestrator.
 */
export type ExecutionProgress = {
  current: number;
  total: number;
  percentage: number;
  currentNode: string | null;
};

/**
 * Active workflow run state for real-time subscriptions.
 * Centralized here so only ONE subscription is needed per run.
 */
export type WorkflowRunState = {
  runId: string | null;
  accessToken: string | null;
  status: WorkflowStatus | null;
  /** Who triggered this run: "global" for Run All button, or a specific nodeId */
  triggerSource: "global" | string | null;
  /** Per-node execution status for progress tracking */
  nodeStatuses: Record<string, NodeResultStatus | "running">;
  /** Execution progress info */
  progress: ExecutionProgress | null;
  /** Error message if the run failed */
  error: string | null;
};

export type TextNodeData = {
  label: string;
  content: string;
};

export type ImageNodeData = {
  label: string;
  imageUrl: string;
  /**
   * Local-only preview URL (usually a `blob:` URL).
   * This must NOT be persisted to the DB (we strip it before saving).
   */
  imagePreviewUrl?: string;
  imageFileName?: string;
  isUploading?: boolean;
  uploadError?: string | null;
  transloaditAssemblyId?: string;
  transloaditFileId?: string;
};

/**
 * Generic config-driven node data.
 * Used for all nodes created from the registry.
 */
export type ConfigNodeData = {
  label: string;
  isLoading?: boolean;
  error?: string | null;
  output?: unknown;
  [key: string]: unknown;
};

export type WorkflowNodeData = TextNodeData | ImageNodeData | ConfigNodeData;

export interface WorkflowState {
  /** Current workflow ID (for execution history) */
  currentWorkflowId: string | null;
  nodes: Node<WorkflowNodeData>[];
  edges: Edge[];
  viewport: Viewport;
  preview: null | { type: "image"; url: string } | { type: "text"; content: string; title?: string };
  history: {
    past: Array<{ nodes: Node<WorkflowNodeData>[]; edges: Edge[] }>;
    future: Array<{ nodes: Node<WorkflowNodeData>[]; edges: Edge[] }>;
  };
  /** Active workflow run state (centralized for single subscription) */
  workflowRun: WorkflowRunState;

  /** Flag to indicate viewport needs to be synced to React Flow (set when loading from DB) */
  viewportNeedsSync: boolean;
  
  /** Counter that increments when history should be refreshed (e.g., after run completes) */
  historyInvalidationKey: number;
}

interface WorkflowStore extends WorkflowState {
  setCurrentWorkflowId: (id: string | null) => void;
  setNodes: (nodes: Node<WorkflowNodeData>[]) => void;
  setEdges: (edges: Edge[]) => void;
  setViewport: (viewport: Viewport) => void;

  onNodesChange: (changes: NodeChange[]) => void;
  onEdgesChange: (changes: EdgeChange[]) => void;
  onConnect: (connection: Connection) => void;

  addNode: (node: Node<WorkflowNodeData>) => void;
  deleteNode: (nodeId: string) => void;
  deleteEdge: (edgeId: string) => void;
  updateNodeData: (nodeId: string, data: Partial<WorkflowNodeData>) => void;
  duplicateSelectedNodes: () => void;

  saveToHistory: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;

  reset: () => void;
  loadWorkflow: (nodes: Node<WorkflowNodeData>[], edges: Edge[], viewport?: Viewport) => void;
  exportWorkflow: () => WorkflowExportV1;
  importWorkflow: (workflow: unknown) => { success: boolean; errors: string[]; warnings: string[] };

  /** Mark viewport as synced (called by WorkflowCanvas after syncing to React Flow) */
  markViewportSynced: () => void;

  openImagePreview: (url: string) => void;
  openTextPreview: (content: string, title?: string) => void;
  closePreview: () => void;

  // Workflow run actions (centralized subscription)
  /** Start a workflow run. triggerSource: "global" for Run All, or nodeId for single node run */
  startWorkflowRun: (runId: string, accessToken: string, triggerSource: "global" | string) => void;
  updateWorkflowRunStatus: (status: WorkflowStatus) => void;
  updateNodeRunStatus: (nodeId: string, status: NodeResultStatus | "running") => void;
  updateWorkflowProgress: (progress: ExecutionProgress) => void;
  completeWorkflowRun: (error?: string) => void;
  resetWorkflowRun: () => void;
  
  /** Invalidate history to trigger refetch in RunHistoryPanel */
  invalidateHistory: () => void;
}

const initialWorkflowRunState: WorkflowRunState = {
  runId: null,
  accessToken: null,
  status: null,
  triggerSource: null,
  nodeStatuses: {},
  progress: null,
  error: null,
};

const initialState: WorkflowState = {
  currentWorkflowId: null,
  nodes: [],
  edges: [],
  viewport: { x: 0, y: 0, zoom: 1 },
  preview: null,
  history: { past: [], future: [] },
  workflowRun: initialWorkflowRunState,
  viewportNeedsSync: false,
  historyInvalidationKey: 0,
};

function cloneNodes(nodes: Node<WorkflowNodeData>[]) {
  return nodes.map((n) => ({ ...n, data: structuredClone<WorkflowNodeData>(n.data) }));
}

export const useWorkflowStore = create<WorkflowStore>()(
  persist(
    (set, get) => ({
      ...initialState,

      setCurrentWorkflowId: (id) => set({ currentWorkflowId: id }),

      setNodes: (nodes) => {
        set({ nodes });
        get().saveToHistory();
      },

      setEdges: (edges) => {
        set({ edges });
        get().saveToHistory();
      },

      setViewport: (viewport) => {
        set({ viewport });
      },

      onNodesChange: (changes) => {
        // Check if this is a significant change BEFORE applying
        const significant = changes.some(
          (c) => c.type === "remove" || c.type === "add",
        );
        // Save history BEFORE applying significant changes
        if (significant) get().saveToHistory();

        const { nodes } = get();
        const nextNodes = applyNodeChanges(changes, nodes);
        set({ nodes: nextNodes });
      },

      onEdgesChange: (changes) => {
        // Check if this is a significant change BEFORE applying
        const significant = changes.some((c) => c.type === "remove" || c.type === "add");
        // Save history BEFORE applying significant changes
        if (significant) get().saveToHistory();

        const { edges } = get();
        const nextEdges = applyEdgeChanges(changes, edges);
        set({ edges: nextEdges });
      },

      onConnect: (connection) => {
        // Save state BEFORE making the change
        get().saveToHistory();
        const { edges } = get();
        // Explicitly set type: "typed" so our TypedEdge component is used
        const newEdge = { ...connection, type: "typed" };
        set({ edges: addEdge(newEdge, edges) });
      },

      addNode: (node) => {
        // Save state BEFORE making the change
        get().saveToHistory();
        const { nodes } = get();
        set({ nodes: [...nodes, node] });
      },

      deleteNode: (nodeId) => {
        // Save state BEFORE making the change
        get().saveToHistory();
        const { nodes, edges } = get();
        const nextNodes = nodes.filter((n) => n.id !== nodeId);
        const nextEdges = edges.filter((e) => e.source !== nodeId && e.target !== nodeId);
        set({ nodes: nextNodes, edges: nextEdges });
      },

      deleteEdge: (edgeId) => {
        // Save state BEFORE making the change
        get().saveToHistory();
        const { edges } = get();
        set({ edges: edges.filter((e) => e.id !== edgeId) });
      },

      updateNodeData: (nodeId, data) => {
        // Don't save to history for data updates (prevents spam during typing/dragging)
        const { nodes } = get();
        const nextNodes = nodes.map((n) =>
          n.id === nodeId ? { ...n, data: { ...n.data, ...data } as WorkflowNodeData } : n,
        );
        set({ nodes: nextNodes });
      },

      duplicateSelectedNodes: () => {
        const { nodes, edges } = get();
        const selectedNodes = nodes.filter((n) => n.selected);
        
        if (selectedNodes.length === 0) return;

        // Save state BEFORE making the change
        get().saveToHistory();

        // Create a mapping from old node IDs to new node IDs
        const idMapping = new Map<string, string>();
        const timestamp = Date.now();
        
        // Create duplicated nodes with new IDs and offset position
        const newNodes: Node<WorkflowNodeData>[] = selectedNodes.map((node, index) => {
          const newId = `${node.type}_${timestamp}_${index}`;
          idMapping.set(node.id, newId);
          
          return {
            ...node,
            id: newId,
            position: {
              x: node.position.x + 50, // Offset to make duplicates visible
              y: node.position.y + 50,
            },
            data: structuredClone<WorkflowNodeData>(node.data),
            selected: true, // Select the new nodes
          };
        });

        // Deselect original nodes
        const updatedNodes = nodes.map((n) => 
          n.selected ? { ...n, selected: false } : n
        );

        // Duplicate edges that connect selected nodes to each other
        const selectedNodeIds = new Set(selectedNodes.map((n) => n.id));
        const newEdges: Edge[] = edges
          .filter((e) => selectedNodeIds.has(e.source) && selectedNodeIds.has(e.target))
          .map((edge, index) => ({
            ...edge,
            id: `edge_${timestamp}_${index}`,
            source: idMapping.get(edge.source) ?? edge.source,
            target: idMapping.get(edge.target) ?? edge.target,
          }));

        set({
          nodes: [...updatedNodes, ...newNodes],
          edges: [...edges, ...newEdges],
        });
      },

      saveToHistory: () => {
        const { nodes, edges, history } = get();
        const snapshot = { nodes: cloneNodes(nodes), edges: [...edges] };
        // Clear future on new action (can't redo after making a new change)
        const past = [...history.past, snapshot].slice(-50);
        set({ history: { past, future: [] } });
      },

      undo: () => {
        const { history, nodes, edges } = get();
        if (history.past.length === 0) return;
        
        // Get the last saved state
        const previous = history.past[history.past.length - 1];
        const newPast = history.past.slice(0, -1);
        
        // Save current state to future for redo
        const current = { nodes: cloneNodes(nodes), edges: [...edges] };
        
        set({
          nodes: previous.nodes,
          edges: previous.edges,
          history: { past: newPast, future: [current, ...history.future] },
        });
      },

      redo: () => {
        const { history, nodes, edges } = get();
        if (history.future.length === 0) return;
        
        const next = history.future[0];
        const newFuture = history.future.slice(1);
        
        // Save current state to past
        const current = { nodes: cloneNodes(nodes), edges: [...edges] };
        
        set({
          nodes: next.nodes,
          edges: next.edges,
          history: { past: [...history.past, current], future: newFuture },
        });
      },

      canUndo: () => get().history.past.length > 0,
      canRedo: () => get().history.future.length > 0,

      reset: () => set(initialState),

      loadWorkflow: (nodes, edges, viewport) => {
        // Save current state BEFORE loading so user can undo the load
        get().saveToHistory();
        // Normalize nodes and edges to fix invalid data
        set({
          nodes: normalizeNodes(nodes), 
          edges: normalizeEdges(edges), 
          viewport: viewport ?? { x: 0, y: 0, zoom: 1 },
          viewportNeedsSync: true, // Signal to WorkflowCanvas to sync viewport to React Flow
        });
      },

      markViewportSynced: () => {
        set({ viewportNeedsSync: false });
      },

      exportWorkflow: () => {
        const { nodes, edges, viewport } = get();
        // Create export with schema version for future migrations
        return createWorkflowExport(
          nodes as WorkflowExportV1["nodes"],
          edges as WorkflowExportV1["edges"],
          viewport
        );
      },

      importWorkflow: (workflow: unknown) => {
        // Validate the workflow structure and content
        const validationResult = validateWorkflowExport(workflow);

        if (!validationResult.valid || !validationResult.data) {
          return {
            success: false,
            errors: validationResult.errors,
            warnings: validationResult.warnings,
          };
        }

        // Migrate if needed (currently no-op for v1)
        const inputVersion = (workflow as { schemaVersion?: number }).schemaVersion ?? 1;
        const migratedData = migrateWorkflowExport(validationResult.data, inputVersion);

        set({
          // Normalize nodes and edges to fix invalid data
          nodes: normalizeNodes(migratedData.nodes as Node<WorkflowNodeData>[]),
          edges: normalizeEdges(migratedData.edges),
          viewport: migratedData.viewport ?? { x: 0, y: 0, zoom: 1 },
          // Clear stale state on import
          preview: null,
          workflowRun: initialWorkflowRunState,
        });
        get().saveToHistory();

        return {
          success: true,
          errors: [],
          warnings: validationResult.warnings,
        };
      },

      openImagePreview: (url) => set({ preview: { type: "image", url } }),
      openTextPreview: (content, title) => set({ preview: { type: "text", content, title } }),
      closePreview: () => set({ preview: null }),

      // Workflow run actions
      startWorkflowRun: (runId, accessToken, triggerSource) =>
        set({
          workflowRun: {
            runId,
            accessToken,
            status: "running",
            triggerSource,
            nodeStatuses: {},
            progress: null,
            error: null,
          },
        }),

      updateWorkflowRunStatus: (status) =>
        set((state) => ({
          workflowRun: { ...state.workflowRun, status },
        })),

      updateNodeRunStatus: (nodeId, status) =>
        set((state) => ({
          workflowRun: {
            ...state.workflowRun,
            nodeStatuses: { ...state.workflowRun.nodeStatuses, [nodeId]: status },
          },
        })),

      updateWorkflowProgress: (progress) =>
        set((state) => ({
          workflowRun: { ...state.workflowRun, progress },
        })),

      completeWorkflowRun: (error) =>
        set((state) => ({
          workflowRun: {
            ...state.workflowRun,
            status: error ? "failed" : "completed",
            error: error ?? null,
          },
          // Invalidate history so RunHistoryPanel refetches
          historyInvalidationKey: state.historyInvalidationKey + 1,
        })),

      resetWorkflowRun: () => set((state) => ({ 
        workflowRun: {
          ...initialWorkflowRunState,
          // Preserve node statuses so completed/failed states remain visible
          nodeStatuses: state.workflowRun.nodeStatuses,
        }
      })),
      
      invalidateHistory: () => set((state) => ({ 
        historyInvalidationKey: state.historyInvalidationKey + 1 
      })),
    }),
    {
      name: "workflowx-workflow-storage",
      partialize: (state) => ({
        nodes: state.nodes,
        edges: state.edges,
        viewport: state.viewport,
      }),
      // Normalize nodes and edges when hydrating from localStorage
      onRehydrateStorage: () => (state) => {
        if (state?.nodes) {
          state.nodes = normalizeNodes(state.nodes);
        }
        if (state?.edges) {
          state.edges = normalizeEdges(state.edges);
        }
      },
    },
  ),
);

