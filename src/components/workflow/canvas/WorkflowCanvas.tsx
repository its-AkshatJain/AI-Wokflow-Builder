"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReactFlow, {
  Background,
  BackgroundVariant,
  MiniMap,
  ReactFlowProvider,
  type KeyCode,
  type Connection,
  type NodeTypes,
  type EdgeTypes,
  type OnConnectStartParams,
  useReactFlow,
  useStore,
} from "reactflow";
import { TypedEdge } from "@src/components/workflow/edges/TypedEdge";
import { Hand, MousePointer2, Play, Redo2, Undo2, ZoomIn, ZoomOut, History, Download, Upload, ChevronDown } from "lucide-react";
import { validateConnection, validateRequiredInputs, formatMissingInputsMessage } from "@src/workflows/graph";
import { useWorkflowStore, type WorkflowNodeData } from "@src/stores/workflow-store";
import { API_ENDPOINTS } from "@src/constants/api";
import { createNodeId } from "@src/lib/utils/id";
import { getDropPosition } from "@src/lib/utils/position";
import { ThemeToggle } from "@src/components/workflow/ThemeToggle";
import { ConfigDrivenNode } from "@src/components/workflow/nodes/ConfigDrivenNode";
import { WorkflowRunSubscriber } from "@src/components/workflow/WorkflowRunSubscriber";
import { NODE_TYPES, createDefaultNodeData, isRegisteredNodeType, estimateCredits } from "@src/workflows/nodes/registry";
import { toastError, toastSuccess } from "@src/components/ui/Toast";
import { Modal } from "@src/components/ui/Modal";
import { RunHistoryPanel } from "@src/components/workflow/history";

type CanvasToolMode = "select" | "pan";

type FlowInnerProps = {
  sidebarOpen: boolean;
  workflowId: string;
  workflowNameDraft: string;
  onWorkflowNameDraftChange: (name: string) => void;
  onWorkflowNameCommit: () => void;
};

function FlowInner({
  sidebarOpen,
  workflowId,
  workflowNameDraft,
  onWorkflowNameDraftChange,
  onWorkflowNameCommit,
}: FlowInnerProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const rf = useReactFlow();
  const [tool, setTool] = useState<CanvasToolMode>("select");
  const [historyPanelOpen, setHistoryPanelOpen] = useState(false);
  const multiSelectKeyCode = useMemo<KeyCode>((): KeyCode => ["Shift", "Control", "Meta"], []);

  // Connection validation state - tracks the currently dragging connection
  const [connectingFrom, setConnectingFrom] = useState<{
    nodeId: string;
    handleId: string;
    handleType: "source" | "target";
  } | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  // Get current connection target from React Flow internal state
  const connectionNodeId = useStore((state) => state.connectionNodeId);
  const connectionHandleId = useStore((state) => state.connectionHandleId);

  // Export/Import workflow
  const exportWorkflow = useWorkflowStore((s) => s.exportWorkflow);
  const importWorkflow = useWorkflowStore((s) => s.importWorkflow);

  // Access store for centralized workflow run state
  const workflowRunStatus = useWorkflowStore((s) => s.workflowRun.status);
  const triggerSource = useWorkflowStore((s) => s.workflowRun.triggerSource);
  const startWorkflowRun = useWorkflowStore((s) => s.startWorkflowRun);
  const executionProgress = useWorkflowStore((s) => s.workflowRun.progress);

  // Separate loading states for each run button
  const isRunningAll = workflowRunStatus === "running" && triggerSource === "global";
  const isRunningSelected = workflowRunStatus === "running" && triggerSource === "selected";
  const isRunning = isRunningAll || isRunningSelected;
  
  // Track selected nodes for "Run Selected" functionality using React Flow's nodes
  const selectedNodeCount = useStore((state) => 
    state.getNodes().filter((n: { selected?: boolean }) => n.selected).length
  );
  
  // State for run selected dropdown
  const [showRunSelectedMenu, setShowRunSelectedMenu] = useState(false);
  
  // Credit balance state
  const [creditBalance, setCreditBalance] = useState<number | null>(null);
  
  // Watch for history invalidation to refetch credits after runs complete
  const historyInvalidationKey = useWorkflowStore((s) => s.historyInvalidationKey);
  
  // Fetch credit balance on mount and after runs complete
  useEffect(() => {
    async function fetchCredits() {
      try {
        const res = await fetch(API_ENDPOINTS.CREDITS);
        const data = await res.json();
        if (data.status === "success") {
          setCreditBalance(data.data.balance);
        }
      } catch (err) {
        console.error("Failed to fetch credits:", err);
      }
    }
    fetchCredits();
  }, [historyInvalidationKey]);
  
  // Calculate estimated credits for current workflow
  const storeNodes = useWorkflowStore((s) => s.nodes);
  const estimatedCreditsForRun = useMemo(() => {
    let total = 0;
    for (const node of storeNodes) {
      if (node.type) {
        try {
          total += estimateCredits(node.type, node.data as Record<string, unknown>);
        } catch {
          // If estimation fails, use a small default
          total += 1000;
        }
      }
    }
    return total;
  }, [storeNodes]);

  // Export workflow as JSON file
  const handleExport = useCallback(() => {
    const workflow = exportWorkflow();
    const json = JSON.stringify(workflow, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${workflowNameDraft || "workflow"}-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [exportWorkflow, workflowNameDraft]);

  // Import workflow from JSON file
  const handleImport = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const json = e.target?.result as string;
        const workflow = JSON.parse(json);
        
        // Import with full validation (validates structure, node types, edge connections)
        const result = importWorkflow(workflow);
        
        if (!result.success) {
          // Show first error for user-friendly message
          const errorSummary = result.errors.length > 1 
            ? `${result.errors[0]} (+${result.errors.length - 1} more errors)`
            : result.errors[0];
          toastError("Import failed", errorSummary);
          console.error("Workflow import errors:", result.errors);
          return;
        }

        // Show warnings if any
        if (result.warnings.length > 0) {
          console.warn("Workflow import warnings:", result.warnings);
        }

        const nodeCount = workflow.nodes?.length ?? 0;
        const edgeCount = workflow.edges?.length ?? 0;
        toastSuccess("Workflow imported", `Loaded ${nodeCount} nodes and ${edgeCount} connections`);
        
        // Fit view after import
        setTimeout(() => {
          rf.fitView({ padding: 0.2, duration: 300 });
        }, 100);
      } catch (err) {
        toastError("Import failed", err instanceof Error ? err.message : "Invalid JSON file");
      }
    };
    reader.readAsText(file);
    
    // Reset input so same file can be imported again
    event.target.value = "";
  }, [importWorkflow, rf]);

  // Trigger workflow run - uses centralized subscription via WorkflowRunSubscriber
  const runWorkflow = useCallback(async () => {
    if (isRunning) return;

    try {
      // Get all nodes and edges from the canvas
      const allNodes = rf.getNodes();
      const allEdges = rf.getEdges();

      // Validate required inputs before running
      const missingInputs = validateRequiredInputs(allNodes, allEdges);
      if (missingInputs.length > 0) {
        const message = formatMissingInputsMessage(missingInputs);
        toastError("Missing connections", message);
        return;
      }

      // Prepare payload
      const nodesPayload = allNodes.map((n) => ({
        id: n.id,
        type: n.type ?? "unknown",
        position: n.position,
        data: n.data as Record<string, unknown>,
      }));
      const edgesPayload = allEdges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle,
        targetHandle: e.targetHandle,
      }));

      // Trigger the workflow - returns immediately with runId + token
      const res = await fetch(API_ENDPOINTS.WORKFLOW_TRIGGER, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workflowId,
          nodes: nodesPayload,
          edges: edgesPayload,
        }),
      });

      const data = await res.json() as {
        status: "success" | "error";
        data?: { runId: string; publicAccessToken: string };
        error?: { code: string; message: string };
      };

      if (!res.ok || data.status !== "success") {
        throw new Error(data.error?.message ?? "Failed to trigger workflow");
      }

      console.log("[WorkflowCanvas] Triggered workflow run:", data.data?.runId);

      // Start centralized subscription via store (WorkflowRunSubscriber handles the rest)
      // Pass "global" as triggerSource to indicate this was triggered by Run All button
      if (data.data?.runId && data.data?.publicAccessToken) {
        startWorkflowRun(data.data.runId, data.data.publicAccessToken, "global");
      }
    } catch (err) {
      toastError(
        "Failed to trigger workflow",
        err instanceof Error ? err.message : undefined
      );
    }
  }, [workflowId, rf, isRunning, startWorkflowRun]);

  // Run selected nodes with configurable execution mode
  const runSelectedNodes = useCallback(async (withDependencies: boolean) => {
    if (isRunning || selectedNodeCount < 2) return;
    setShowRunSelectedMenu(false);

    try {
      const allNodes = rf.getNodes();
      const allEdges = rf.getEdges();
      const selectedNodeIds = allNodes.filter((n) => n.selected).map((n) => n.id);

      // When running with dependencies, validation happens on the backend
      // When running selected-only, validate inputs for selected nodes
      if (!withDependencies) {
        const missingInputs = validateRequiredInputs(allNodes, allEdges);
        // Filter to only show errors for selected nodes
        const selectedMissing = missingInputs.filter((m) => selectedNodeIds.includes(m.nodeId));
        
        if (selectedMissing.length > 0) {
          const message = formatMissingInputsMessage(selectedMissing);
          toastError("Missing connections", message);
          return;
        }
      }

      // Prepare payload
      const nodesPayload = allNodes.map((n) => ({
        id: n.id,
        type: n.type ?? "unknown",
        position: n.position,
        data: n.data as Record<string, unknown>,
      }));
      const edgesPayload = allEdges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle,
        targetHandle: e.targetHandle,
      }));

      // Trigger with selected execution mode
      const requestBody = {
        workflowId,
        executionMode: withDependencies ? "selected" : "selected-only",
        targetNodeIds: selectedNodeIds,
        nodes: nodesPayload,
        edges: edgesPayload,
      };
      
      console.log("[WorkflowCanvas] Running selected nodes:", {
        withDependencies,
        executionMode: requestBody.executionMode,
        targetNodeIds: selectedNodeIds,
        selectedNodeCount: selectedNodeIds.length,
      });
      
      const res = await fetch(API_ENDPOINTS.WORKFLOW_TRIGGER, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });

      const data = await res.json() as {
        status: "success" | "error";
        data?: { runId: string; publicAccessToken: string; executionMode: string };
        error?: { code: string; message: string };
      };

      if (!res.ok || data.status !== "success") {
        throw new Error(data.error?.message ?? "Failed to trigger selected nodes");
      }

      console.log("[WorkflowCanvas] Triggered selected nodes run:", {
        runId: data.data?.runId,
        mode: data.data?.executionMode,
        selectedCount: selectedNodeIds.length,
      });

      // Start subscription - use "selected" as trigger source
      if (data.data?.runId && data.data?.publicAccessToken) {
        startWorkflowRun(data.data.runId, data.data.publicAccessToken, "selected");
      }
      
      toastSuccess(
        "Running selected nodes",
        `${selectedNodeIds.length} node${selectedNodeIds.length > 1 ? "s" : ""} ${withDependencies ? "(with dependencies)" : "(selected only)"}`
      );
    } catch (err) {
      toastError(
        "Failed to run selected nodes",
        err instanceof Error ? err.message : undefined
      );
    }
  }, [workflowId, rf, isRunning, selectedNodeCount, startWorkflowRun]);

  const {
    nodes,
    edges,
    viewport,
    preview,
    closePreview,
    onNodesChange,
    onEdgesChange,
    onConnect,
    setViewport,
    addNode,
    undo,
    redo,
    canUndo,
    canRedo,
    duplicateSelectedNodes,
  } = useWorkflowStore();

  // Node type registry for React Flow
  // All nodes use ConfigDrivenNode component
  const nodeTypes = useMemo<NodeTypes>(() => {
    const types: NodeTypes = {};

    // Register all node types from the registry
    NODE_TYPES.forEach((type) => {
      types[type] = ConfigDrivenNode;
    });

    return types;
  }, []);

  // Edge type registry - uses custom TypedEdge for data-type-based coloring
  // Using "typed" as the key instead of "default" to avoid React Flow internals
  const edgeTypes = useMemo<EdgeTypes>(
    () => ({
      typed: TypedEdge,
    }),
    []
  );

  // Sync viewport when loaded from DB (flag-based, not watching all viewport changes)
  const viewportNeedsSync = useWorkflowStore((s) => s.viewportNeedsSync);
  const markViewportSynced = useWorkflowStore((s) => s.markViewportSynced);

  useEffect(() => {
    if (viewportNeedsSync) {
      rf.setViewport(viewport, { duration: 0 });
      markViewportSynced();
    }
  }, [viewportNeedsSync, viewport, rf, markViewportSynced]);

  // Keyboard shortcuts for undo/redo
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is typing in an input/textarea
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) {
        return;
      }

      const isMod = e.metaKey || e.ctrlKey;

      // Undo: Ctrl/Cmd + Z
      if (isMod && e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      }

      // Redo: Ctrl/Cmd + Shift + Z or Ctrl/Cmd + Y
      if ((isMod && e.key === "z" && e.shiftKey) || (isMod && e.key === "y")) {
        e.preventDefault();
        redo();
      }

      // Delete selected nodes and edges: Delete or Backspace
      if (e.key === "Delete" || e.key === "Backspace") {
        const selectedNodes = rf.getNodes().filter((n) => n.selected);
        const selectedEdges = rf.getEdges().filter((edge) => edge.selected);
        
        if (selectedNodes.length > 0 || selectedEdges.length > 0) {
          e.preventDefault();
          rf.deleteElements({
            nodes: selectedNodes.map((n) => ({ id: n.id })),
            edges: selectedEdges.map((edge) => ({ id: edge.id })),
          });
        }
      }

      // Duplicate selected nodes: Ctrl/Cmd + D
      if (isMod && e.key === "d") {
        e.preventDefault();
        duplicateSelectedNodes();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [undo, redo, rf, duplicateSelectedNodes]);

  // Connection validation with error tracking
  const isValidConnection = useCallback(
    (c: Connection) => {
      const result = validateConnection({
        nodes,
        edges,
        source: c.source,
        target: c.target,
        sourceHandle: c.sourceHandle,
        targetHandle: c.targetHandle,
      });
      
      // Update error state for visual feedback
      if (!result.ok) {
        setConnectionError(result.reason);
      } else {
        setConnectionError(null);
      }
      
      return result.ok;
    },
    [nodes, edges]
  );

  // Track connection start (when user begins dragging from a handle)
  const onConnectStart = useCallback(
    (_: React.MouseEvent | React.TouchEvent, params: OnConnectStartParams) => {
      setConnectingFrom({
        nodeId: params.nodeId ?? "",
        handleId: params.handleId ?? "",
        handleType: params.handleType ?? "source",
      });
      setConnectionError(null);
    },
    []
  );

  // Track connection end (when user releases the drag)
  const onConnectEnd = useCallback(() => {
    setConnectingFrom(null);
    setConnectionError(null);
  }, []);

  // Live validation as user hovers over potential targets
  useEffect(() => {
    if (!connectingFrom || !connectionNodeId || !connectionHandleId) {
      setConnectionError(null);
      return;
    }

    // Build the connection object based on whether we're dragging from source or target
    const connection: Connection = connectingFrom.handleType === "source"
      ? {
          source: connectingFrom.nodeId,
          sourceHandle: connectingFrom.handleId,
          target: connectionNodeId,
          targetHandle: connectionHandleId,
        }
      : {
          source: connectionNodeId,
          sourceHandle: connectionHandleId,
          target: connectingFrom.nodeId,
          targetHandle: connectingFrom.handleId,
        };

    const result = validateConnection({
      nodes,
      edges,
      source: connection.source,
      target: connection.target,
      sourceHandle: connection.sourceHandle,
      targetHandle: connection.targetHandle,
    });

    setConnectionError(result.ok ? null : result.reason);
  }, [connectingFrom, connectionNodeId, connectionHandleId, nodes, edges]);

  // Handle drop from palette
  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const type = event.dataTransfer.getData("application/reactflow");
      if (!type) return;

      const bounds = wrapperRef.current?.getBoundingClientRect();
      if (!bounds) return;

      const position = getDropPosition(event, bounds, rf.project);
      const id = createNodeId(type);

      // Config-driven node handling - all nodes use their config's createDefaultData
      if (isRegisteredNodeType(type)) {
        const data = createDefaultNodeData(type) as WorkflowNodeData;
        addNode({ id, type, position, data });
      }
    },
    [addNode, rf]
  );

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const onMoveEnd = useCallback(() => {
    setViewport(rf.getViewport());
  }, [rf, setViewport]);

  return (
    <div className="relative flex-1 min-w-0" ref={wrapperRef}>
      {/* Centralized workflow run subscription - handles all real-time updates */}
      <WorkflowRunSubscriber />

      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        defaultEdgeOptions={{
          type: "typed",
          animated: true,
        }}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onConnectStart={onConnectStart}
        onConnectEnd={onConnectEnd}
        isValidConnection={isValidConnection}
        onDrop={onDrop}
        onDragOver={onDragOver}
        onMoveEnd={onMoveEnd}
        selectionOnDrag={tool === "select"}
        multiSelectionKeyCode={multiSelectKeyCode}
        panActivationKeyCode="Space"
        panOnDrag={tool === "pan" ? [0, 1, 2] : [2]}
        panOnScroll
        zoomOnScroll={false}
        // Edge selection & deletion
        edgesFocusable
        elementsSelectable
        selectNodesOnDrag={false}
        deleteKeyCode={["Backspace", "Delete"]}
        attributionPosition="bottom-left"
        fitView
        className={`bg-bg-primary ${connectionError ? "connecting-invalid" : connectingFrom ? "connecting-valid" : ""}`}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1.6} color="currentColor" />
        <MiniMap pannable zoomable position="bottom-right" />
      </ReactFlow>

      {/* Execution Progress Indicator - shows during workflow runs */}
      {isRunning && executionProgress && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20">
          <div className="flex items-center gap-3 rounded-xl border border-cyan-500/40 bg-bg-secondary/95 backdrop-blur px-4 py-2.5 shadow-lg shadow-cyan-500/10">
            {/* Animated spinner */}
            <div className="relative">
              <span className="h-4 w-4 rounded-full border-2 border-cyan-400/30 border-t-cyan-400 animate-spin block" />
              <span className="absolute inset-0 h-4 w-4 rounded-full bg-cyan-400/20 animate-ping" />
            </div>
            
            {/* Progress info */}
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-cyan-400">
                Running {executionProgress.current}/{executionProgress.total} nodes
              </span>
              {executionProgress.currentNode && (
                <span className="text-[10px] text-text-muted truncate max-w-[200px]">
                  Current: {executionProgress.currentNode}
                </span>
              )}
            </div>
            
            {/* Progress bar */}
            <div className="w-24 h-1.5 bg-bg-tertiary rounded-full overflow-hidden">
              <div 
                className="h-full bg-gradient-to-r from-cyan-500 to-cyan-400 rounded-full transition-all duration-300 ease-out"
                style={{ width: `${executionProgress.percentage}%` }}
              />
            </div>
            
            {/* Percentage */}
            <span className="text-xs font-mono text-cyan-400 w-10 text-right">
              {executionProgress.percentage}%
            </span>
          </div>
        </div>
      )}

      {/* Global output preview - Image */}
      <Modal
        open={preview?.type === "image"}
        title="Output image"
        description="Full-size preview"
        onClose={() => closePreview()}
        secondaryActionText="Close"
        onSecondaryAction={() => closePreview()}
      >
        {preview?.type === "image" ? (
          <div className="max-h-[70vh] overflow-auto scrollbar-thin">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={preview.url}
              alt="Output full size"
              className="w-full h-auto object-contain"
            />
          </div>
        ) : null}
      </Modal>

      {/* Global output preview - Text */}
      <Modal
        open={preview?.type === "text"}
        title={preview?.type === "text" ? (preview.title ?? "LLM Response") : ""}
        description="Full text output"
        onClose={() => closePreview()}
        secondaryActionText="Close"
        onSecondaryAction={() => closePreview()}
      >
        {preview?.type === "text" ? (
          <div className="max-h-[60vh] overflow-auto scrollbar-thin">
            <div className="bg-bg-primary rounded-lg p-4 border border-border">
              <p className="whitespace-pre-wrap break-words overflow-wrap-anywhere text-sm text-text-primary leading-relaxed">
                {/* Strip markdown formatting for clean display */}
                {preview.content
                  .replace(/\*\*([^*]+)\*\*/g, "$1")
                  .replace(/\*([^*]+)\*/g, "$1")
                  .replace(/^#+\s+/gm, "")
                  .replace(/`([^`]+)`/g, "$1")
                }
              </p>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Floating top-left name field */}
      <div
        className={[
          "absolute top-3 left-3 z-20 rounded-xl border border-border bg-bg-secondary/80 backdrop-blur px-3 py-2 shadow-[var(--shadow-sm)]",
          sidebarOpen ? "ml-[0px]" : "",
        ].join(" ")}
      >
        <input
          value={workflowNameDraft}
          onChange={(e) => onWorkflowNameDraftChange(e.target.value)}
          onBlur={() => onWorkflowNameCommit()}
          placeholder="untitled"
          className="nodrag w-56 bg-transparent text-sm font-semibold outline-none placeholder:text-text-muted"
        />
      </div>

      {/* Floating top-right actions */}
      <div className="absolute top-3 right-3 z-20 rounded-xl border border-border bg-bg-secondary/80 backdrop-blur shadow-[var(--shadow-sm)]">
        <div className="px-3 py-2 flex items-center gap-2">
          <div className="text-xs text-text-secondary">
            <span className="font-semibold text-text-primary">
              {creditBalance !== null ? creditBalance.toLocaleString() : "..."}
            </span> credits
          </div>
          <div className="h-4 w-px bg-[color:var(--border)]" />
          <ThemeToggle />
          <button
            type="button"
            onClick={() => void runWorkflow()}
            disabled={isRunning}
            title={`Estimated cost: ~${estimatedCreditsForRun.toLocaleString()} credits`}
            className="rounded-lg border border-emerald-500/50 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-400 hover:bg-emerald-500/20 disabled:opacity-50 flex items-center gap-1.5"
          >
            {isRunningAll ? (
              <>
                <span className="h-3 w-3 rounded-full border-2 border-emerald-400/30 border-t-emerald-400 animate-spin" />
                Running...
              </>
            ) : (
              <>
                <Play className="h-3 w-3" />
                Run All
                <span className="text-emerald-400/60 font-normal">~{estimatedCreditsForRun.toLocaleString()}</span>
              </>
            )}
          </button>
          
          {/* Run Selected - only show when ≥2 nodes selected */}
          {selectedNodeCount >= 2 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowRunSelectedMenu(!showRunSelectedMenu)}
                disabled={isRunning}
                className="rounded-lg border border-amber-500/50 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-400 hover:bg-amber-500/20 disabled:opacity-50 flex items-center gap-1.5"
              >
                {isRunningSelected ? (
                  <>
                    <span className="h-3 w-3 rounded-full border-2 border-amber-400/30 border-t-amber-400 animate-spin" />
                    Running {selectedNodeCount}...
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3" />
                    Run Selected ({selectedNodeCount})
                    <ChevronDown className={`h-3 w-3 transition-transform ${showRunSelectedMenu ? "rotate-180" : ""}`} />
                  </>
                )}
              </button>
              
              {/* Dropdown menu for execution mode */}
              {showRunSelectedMenu && !isRunning && (
                <>
                  {/* Backdrop to close dropdown on outside click */}
                  <div 
                    className="fixed inset-0 z-[60]" 
                    onClick={() => setShowRunSelectedMenu(false)}
                  />
                  <div className="absolute top-full right-0 mt-1 w-56 rounded-lg border border-border bg-bg-secondary shadow-xl z-[70] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => void runSelectedNodes(true)}
                      className="w-full px-3 py-2.5 text-left text-xs bg-bg-secondary hover:bg-amber-500/20 active:bg-amber-500/30 transition-colors cursor-pointer"
                    >
                      <div className="font-semibold text-text-primary">With Dependencies</div>
                      <div className="text-text-muted mt-0.5">Include required upstream nodes</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void runSelectedNodes(false)}
                      className="w-full px-3 py-2.5 text-left text-xs bg-bg-secondary hover:bg-amber-500/20 active:bg-amber-500/30 border-t border-border transition-colors cursor-pointer"
                    >
                      <div className="font-semibold text-text-primary">Selected Only</div>
                      <div className="text-text-muted mt-0.5">Use cached inputs from upstream</div>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          
          <button
            type="button"
            onClick={() => setHistoryPanelOpen(true)}
            className="rounded-lg border border-border bg-bg-tertiary px-3 py-1.5 text-xs font-semibold text-text-primary hover:opacity-90 flex items-center gap-1.5"
            title="View execution history"
          >
            <History className="h-3 w-3" />
            History
          </button>
          <div className="h-4 w-px bg-[color:var(--border)]" />
          <button
            type="button"
            onClick={handleExport}
            className="rounded-lg border border-border bg-bg-tertiary px-3 py-1.5 text-xs font-semibold text-text-primary hover:opacity-90 flex items-center gap-1.5"
            title="Export workflow as JSON"
          >
            <Download className="h-3 w-3" />
            Export
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="rounded-lg border border-border bg-bg-tertiary px-3 py-1.5 text-xs font-semibold text-text-primary hover:opacity-90 flex items-center gap-1.5"
            title="Import workflow from JSON"
          >
            <Upload className="h-3 w-3" />
            Import
          </button>
          {/* Hidden file input for import */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImport}
            className="hidden"
          />
        </div>
      </div>

      {/* Execution History Panel */}
      <RunHistoryPanel
        workflowId={workflowId}
        open={historyPanelOpen}
        onClose={() => setHistoryPanelOpen(false)}
      />

      {/* Bottom toolbar */}
      <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-20">
        <div className="flex items-center gap-1 rounded-xl border border-border bg-bg-secondary/80 backdrop-blur shadow-[var(--shadow-sm)] px-2 py-2">
          <button
            type="button"
            title="Select"
            onClick={() => setTool("select")}
            className={[
              "h-9 w-9 rounded-lg grid place-items-center border",
              tool === "select"
                ? "border-[color:var(--accent-soft)] bg-[color:var(--accent)] text-[color:var(--accent-ink)]"
                : "border-transparent text-text-secondary hover:border-border hover:bg-bg-tertiary",
            ].join(" ")}
          >
            <MousePointer2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Pan"
            onClick={() => setTool("pan")}
            className={[
              "h-9 w-9 rounded-lg grid place-items-center border",
              tool === "pan"
                ? "border-[color:var(--accent-soft)] bg-[color:var(--accent)] text-[color:var(--accent-ink)]"
                : "border-transparent text-text-secondary hover:border-border hover:bg-bg-tertiary",
            ].join(" ")}
          >
            <Hand className="h-4 w-4" />
          </button>

          <div className="mx-1 h-7 w-px bg-[color:var(--border)]" />

          <button
            type="button"
            title="Undo"
            onClick={() => undo()}
            disabled={!canUndo()}
            className="h-9 w-9 rounded-lg grid place-items-center border border-transparent text-text-secondary hover:border-border hover:bg-bg-tertiary disabled:opacity-40"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Redo"
            onClick={() => redo()}
            disabled={!canRedo()}
            className="h-9 w-9 rounded-lg grid place-items-center border border-transparent text-text-secondary hover:border-border hover:bg-bg-tertiary disabled:opacity-40"
          >
            <Redo2 className="h-4 w-4" />
          </button>

          <div className="mx-1 h-7 w-px bg-[color:var(--border)]" />

          <button
            type="button"
            title="Zoom out"
            onClick={() => rf.zoomOut({ duration: 120 })}
            className="h-9 w-9 rounded-lg grid place-items-center border border-transparent text-text-secondary hover:border-border hover:bg-bg-tertiary"
          >
            <ZoomOut className="h-4 w-4" />
          </button>

          <select
            aria-label="Zoom"
            value={`${Math.round(rf.getViewport().zoom * 100)}`}
            onChange={(e) => rf.zoomTo(Number(e.target.value) / 100, { duration: 120 })}
            className="h-9 rounded-lg border border-transparent bg-transparent px-2 text-xs font-semibold text-text-primary hover:border-border hover:bg-bg-tertiary outline-none"
          >
            <option value="50">50%</option>
            <option value="75">75%</option>
            <option value="100">100%</option>
            <option value="125">125%</option>
            <option value="150">150%</option>
          </select>

          <button
            type="button"
            title="Zoom in"
            onClick={() => rf.zoomIn({ duration: 120 })}
            className="h-9 w-9 rounded-lg grid place-items-center border border-transparent text-text-secondary hover:border-border hover:bg-bg-tertiary"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export type WorkflowCanvasProps = {
  sidebarOpen: boolean;
  workflowId: string;
  workflowNameDraft: string;
  onWorkflowNameDraftChange: (name: string) => void;
  onWorkflowNameCommit: () => void;
};

/**
 * Workflow canvas component with React Flow.
 */
export function WorkflowCanvas(props: WorkflowCanvasProps) {
  return (
    <ReactFlowProvider>
      <FlowInner
        sidebarOpen={props.sidebarOpen}
        workflowId={props.workflowId}
        workflowNameDraft={props.workflowNameDraft}
        onWorkflowNameDraftChange={props.onWorkflowNameDraftChange}
        onWorkflowNameCommit={props.onWorkflowNameCommit}
      />
    </ReactFlowProvider>
  );
}
