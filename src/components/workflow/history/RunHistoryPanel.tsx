"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { 
  X, 
  History, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  ChevronRight,
  AlertCircle,
  Loader2,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Play,
  Layers,
  Box,
  Image as ImageIcon,
  Video,
  Music,
  FileText,
  Download,
  ExternalLink,
} from "lucide-react";
import { API_ENDPOINTS } from "@src/constants/api";
import { useWorkflowStore } from "@src/stores/workflow-store";
import type { WorkflowRun, WorkflowRunSummary, NodeRun, TriggerScope } from "./types";

type RunHistoryPanelProps = {
  workflowId: string;
  open: boolean;
  onClose: () => void;
};

/**
 * Status badge component
 */
function StatusBadge({ status }: { status: string }) {
  const config: Record<string, { icon: React.ReactNode; className: string; label: string }> = {
    completed: {
      icon: <CheckCircle2 className="h-3.5 w-3.5" />,
      className: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
      label: "Completed",
    },
    failed: {
      icon: <XCircle className="h-3.5 w-3.5" />,
      className: "bg-red-500/10 text-red-400 border-red-500/30",
      label: "Failed",
    },
    running: {
      icon: <Loader2 className="h-3.5 w-3.5 animate-spin" />,
      className: "bg-sky-500/10 text-sky-400 border-sky-500/30",
      label: "Running",
    },
    partial: {
      icon: <AlertCircle className="h-3.5 w-3.5" />,
      className: "bg-amber-500/10 text-amber-400 border-amber-500/30",
      label: "Partial",
    },
    pending: {
      icon: <Clock className="h-3.5 w-3.5" />,
      className: "bg-slate-500/10 text-slate-400 border-slate-500/30",
      label: "Pending",
    },
    skipped: {
      icon: <ChevronRight className="h-3.5 w-3.5" />,
      className: "bg-slate-500/10 text-slate-400 border-slate-500/30",
      label: "Skipped",
    },
  };

  const { icon, className, label } = config[status] ?? config.pending;

  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-xs font-medium ${className}`}>
      {icon}
      {label}
    </span>
  );
}

/**
 * Scope badge component - shows what kind of run it was
 */
function ScopeBadge({ scope, nodeCount }: { scope: TriggerScope; nodeCount?: number }) {
  const config: Record<TriggerScope, { icon: React.ReactNode; label: string }> = {
    full: {
      icon: <Play className="h-3 w-3" />,
      label: "Full Workflow",
    },
    selected: {
      icon: <Layers className="h-3 w-3" />,
      label: nodeCount ? `${nodeCount} Nodes` : "Selected Nodes",
    },
    single: {
      icon: <Box className="h-3 w-3" />,
      label: "Single Node",
    },
  };

  const { icon, label } = config[scope] ?? config.full;

  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-bg-tertiary text-text-secondary">
      {icon}
      {label}
    </span>
  );
}

/**
 * Media preview component - renders image, video, or audio preview
 */
function MediaPreview({ url, type }: { url: string; type: "image" | "video" | "audio" }) {
  if (!url) return null;

  return (
    <div className="relative group">
      {type === "image" && (
        <div className="relative">
          <img 
            src={url} 
            alt="Output" 
            className="w-full max-h-32 object-contain rounded bg-bg-tertiary" 
          />
          <div className="absolute top-1 right-1 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="p-1 rounded bg-black/60 text-white hover:bg-black/80"
              title="Open in new tab"
            >
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href={url}
              download
              className="p-1 rounded bg-black/60 text-white hover:bg-black/80"
              title="Download"
            >
              <Download className="h-3 w-3" />
            </a>
          </div>
        </div>
      )}
      {type === "video" && (
        <div className="relative">
          <video 
            src={url} 
            controls 
            className="w-full max-h-40 rounded bg-bg-tertiary"
            preload="metadata"
          />
          <div className="absolute top-1 right-1 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <a
              href={url}
              download
              className="p-1 rounded bg-black/60 text-white hover:bg-black/80"
              title="Download"
            >
              <Download className="h-3 w-3" />
            </a>
          </div>
        </div>
      )}
      {type === "audio" && (
        <div className="flex items-center gap-2">
          <audio src={url} controls className="w-full h-8" preload="metadata" />
          <a
            href={url}
            download
            className="p-1.5 rounded bg-bg-tertiary text-text-muted hover:text-text-primary shrink-0"
            title="Download"
          >
            <Download className="h-4 w-4" />
          </a>
        </div>
      )}
    </div>
  );
}

/**
 * Output display component - intelligently renders outputs based on type
 */
function OutputDisplay({ outputs, nodeType }: { outputs: Record<string, unknown> | null; nodeType: string }) {
  if (!outputs || Object.keys(outputs).length === 0) return null;

  // Extract media URLs from outputs
  const imageUrl = outputs.imageUrl as string | undefined;
  const videoUrl = outputs.videoUrl as string | undefined;
  const audioUrl = outputs.audioUrl as string | undefined;
  const text = outputs.text as string | undefined;

  // Check for provider info
  const provider = outputs.provider as string | undefined;
  const model = outputs.model as string | undefined;

  return (
    <div className="space-y-2">
      {/* Provider/Model info */}
      {(provider || model) && (
        <div className="flex items-center gap-2 text-xs text-text-muted">
          <span className="font-medium">Provider:</span>
          <span className="text-text-secondary">
            {provider}{model ? ` (${model})` : ""}
          </span>
        </div>
      )}

      {/* Image output */}
      {imageUrl && <MediaPreview url={imageUrl} type="image" />}

      {/* Video output */}
      {videoUrl && <MediaPreview url={videoUrl} type="video" />}

      {/* Audio output */}
      {audioUrl && <MediaPreview url={audioUrl} type="audio" />}

      {/* Text output */}
      {text && (
        <div className="relative">
          <div className="flex items-center gap-1 text-xs text-text-muted mb-1">
            <FileText className="h-3 w-3" />
            <span>Text Output</span>
          </div>
          <div className="text-xs text-text-secondary bg-bg-tertiary/50 rounded border border-border/30 px-2.5 py-2 max-h-32 overflow-y-auto scrollbar-thin whitespace-pre-wrap break-words">
            {text.length > 500 ? text.slice(0, 500) + "..." : text}
          </div>
        </div>
      )}

      {/* Fallback: show JSON for other data */}
      {!imageUrl && !videoUrl && !audioUrl && !text && (
        <div className="bg-bg-tertiary/50 rounded border border-border/30">
          <pre className="text-[10px] text-text-muted px-2.5 py-2 overflow-auto max-h-32 scrollbar-thin whitespace-pre-wrap break-words">
            {JSON.stringify(outputs, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}

/**
 * Format duration in human-readable format
 */
function formatDuration(ms: number | null): string {
  if (ms === null) return "-";
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`;
}

/**
 * Format date in relative or absolute format
 */
function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}

/**
 * Get node type display name
 */
function getNodeTypeLabel(nodeType: string): string {
  const labels: Record<string, string> = {
    "text": "Text",
    "image": "Image",
    "audio": "Audio",
    "video": "Video",
    "llm": "LLM",
    "image-gen": "Image Gen",
    "video-gen": "Video Gen",
    "tts": "Text to Speech",
    "lipsync": "Lipsync",
    "video-edit": "Video Edit",
    "crop-image": "Crop Image",
    "merge-audio-video": "Merge Audio/Video",
    "merge-videos": "Merge Videos",
    "extract-audio": "Extract Audio",
  };
  return labels[nodeType] ?? nodeType;
}

/**
 * Node run detail component
 */
function NodeRunDetail({ nodeRun, isExpanded, onToggle }: { 
  nodeRun: NodeRun; 
  isExpanded: boolean;
  onToggle: () => void;
}) {
  const successfulProvider = nodeRun.providerAttempts.find(a => a.success);

  return (
    <div className="border border-border/60 rounded-lg overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center justify-between gap-3 px-3 py-2 bg-bg-primary/50 hover:bg-bg-primary transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          <StatusBadge status={nodeRun.status} />
          <span className="text-sm font-medium text-text-primary truncate">
            {getNodeTypeLabel(nodeRun.nodeType)}
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {successfulProvider && (
            <span className="text-[10px] text-text-muted bg-bg-tertiary px-1.5 py-0.5 rounded">
              {successfulProvider.providerName}
            </span>
          )}
          <span className="text-xs text-text-muted">
            {formatDuration(nodeRun.durationMs)}
          </span>
          {isExpanded ? (
            <ChevronUp className="h-4 w-4 text-text-muted" />
          ) : (
            <ChevronDown className="h-4 w-4 text-text-muted" />
          )}
        </div>
      </button>

      {isExpanded && (
        <div className="px-3 py-2 space-y-3 border-t border-border/40 bg-bg-secondary/50">
          {/* Outputs with media previews */}
          {nodeRun.outputs && Object.keys(nodeRun.outputs).length > 0 && (
            <div>
              <div className="text-xs font-medium text-text-secondary mb-1.5">Output</div>
              <OutputDisplay outputs={nodeRun.outputs} nodeType={nodeRun.nodeType} />
            </div>
          )}

          {/* Provider attempts (if multiple or failed) */}
          {nodeRun.providerAttempts.length > 1 || (nodeRun.providerAttempts.length === 1 && !nodeRun.providerAttempts[0]?.success) ? (
            <div>
              <div className="text-xs font-medium text-text-secondary mb-1">Provider Attempts</div>
              <div className="space-y-1">
                {nodeRun.providerAttempts.map((attempt, idx) => (
                  <div 
                    key={attempt.id}
                    className={`flex items-center justify-between text-xs px-2 py-1 rounded ${
                      attempt.success 
                        ? "bg-emerald-500/10 text-emerald-400" 
                        : "bg-red-500/10 text-red-400"
                    }`}
                  >
                    <span>
                      {idx + 1}. {attempt.providerName}
                    </span>
                    <span>
                      {attempt.success ? "✓ Success" : "✗ Failed"} ({formatDuration(attempt.durationMs)})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* Error */}
          {nodeRun.error && (
            <div>
              <div className="text-xs font-medium text-red-400 mb-1">Error</div>
              <div className="text-xs text-red-400 bg-red-500/10 rounded px-2 py-1.5 break-words">
                {nodeRun.error}
              </div>
            </div>
          )}

          {/* Inputs (collapsed by default) */}
          {nodeRun.inputs && Object.keys(nodeRun.inputs).length > 0 && (
            <details className="group">
              <summary className="text-xs font-medium text-text-muted cursor-pointer hover:text-text-secondary flex items-center gap-1">
                <ChevronRight className="h-3 w-3 group-open:rotate-90 transition-transform" />
                View Inputs
              </summary>
              <div className="mt-1.5 bg-bg-tertiary/50 rounded border border-border/30">
                <pre className="text-[10px] text-text-muted px-2.5 py-2 overflow-auto max-h-40 scrollbar-thin whitespace-pre-wrap break-words">
                  {JSON.stringify(nodeRun.inputs, null, 2)}
                </pre>
              </div>
            </details>
          )}

          {/* Credits and Duration footer */}
          <div className="flex items-center justify-between text-xs text-text-muted pt-1 border-t border-border/30">
            <span>Duration: {formatDuration(nodeRun.durationMs)}</span>
            {nodeRun.creditsUsed > 0 && (
              <span>Credits: {nodeRun.creditsUsed.toLocaleString()}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Run detail view component
 */
function RunDetailView({ 
  workflowId, 
  runId, 
  onBack 
}: { 
  workflowId: string; 
  runId: string; 
  onBack: () => void;
}) {
  const [run, setRun] = useState<WorkflowRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());
  
  // Watch for history invalidation (triggered when runs complete)
  const historyInvalidationKey = useWorkflowStore((s) => s.historyInvalidationKey);
  const prevInvalidationKeyRef = useRef(historyInvalidationKey);

  const fetchRun = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setError(null);
    try {
      const res = await fetch(API_ENDPOINTS.WORKFLOW_RUN(workflowId, runId));
      const data = await res.json();
      if (data.status === "success") {
        setRun(data.data);
      } else {
        setError(data.error ?? "Failed to load run details");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load run details");
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [workflowId, runId]);

  // Initial fetch
  useEffect(() => {
    fetchRun();
  }, [fetchRun]);
  
  // Refetch when history is invalidated (run completed) - smooth update without loading spinner
  useEffect(() => {
    if (historyInvalidationKey !== prevInvalidationKeyRef.current) {
      prevInvalidationKeyRef.current = historyInvalidationKey;
      fetchRun(false); // Don't show loading spinner for background refresh
    }
  }, [historyInvalidationKey, fetchRun]);

  const toggleNode = (nodeId: string) => {
    setExpandedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-text-muted" />
      </div>
    );
  }

  if (error || !run) {
    return (
      <div className="text-center py-8">
        <XCircle className="h-8 w-8 text-red-400 mx-auto mb-2" />
        <p className="text-sm text-red-400">{error ?? "Run not found"}</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-3 text-xs text-text-muted hover:text-text-primary"
        >
          Go back
        </button>
      </div>
    );
  }

  // Format the run date for display
  const runDate = new Date(run.startedAt);
  const formattedDate = runDate.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const formattedTime = runDate.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

  // Get scope label
  const scopeLabels: Record<string, string> = {
    full: "Full Workflow",
    selected: `${run.triggerNodeIds?.length ?? 0} Nodes Selected`,
    single: "Single Node",
  };
  const scopeLabel = scopeLabels[run.triggerScope] ?? "Full Workflow";

  return (
    <div className="space-y-4">
      {/* Back button */}
      <button
        type="button"
        onClick={onBack}
        className="flex items-center gap-1 text-xs text-text-muted hover:text-text-primary transition-colors"
      >
        <ChevronRight className="h-3 w-3 rotate-180" />
        Back to runs
      </button>

      {/* Run header */}
      <div className="bg-bg-primary/50 rounded-lg p-3 space-y-3">
        {/* Title line */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-sm font-medium text-text-primary">
              {formattedDate} · {formattedTime}
            </div>
            <div className="text-xs text-text-muted mt-0.5">
              {scopeLabel}
            </div>
          </div>
          <StatusBadge status={run.status} />
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-2 text-center pt-2 border-t border-border/30">
          <div>
            <div className="text-lg font-semibold text-text-primary">
              {run.nodeRuns.length}
            </div>
            <div className="text-[10px] text-text-muted">Nodes</div>
          </div>
          <div>
            <div className="text-lg font-semibold text-text-primary">
              {formatDuration(run.durationMs)}
            </div>
            <div className="text-[10px] text-text-muted">Duration</div>
          </div>
          <div>
            <div className="text-lg font-semibold text-text-primary">
              {run.totalCredits.toLocaleString()}
            </div>
            <div className="text-[10px] text-text-muted">Credits</div>
          </div>
        </div>
      </div>

      {/* Node runs */}
      <div>
        <div className="text-xs font-medium text-text-secondary mb-2">Node Executions</div>
        <div className="space-y-2">
          {run.nodeRuns.map((nodeRun) => (
            <NodeRunDetail
              key={nodeRun.id}
              nodeRun={nodeRun}
              isExpanded={expandedNodes.has(nodeRun.id)}
              onToggle={() => toggleNode(nodeRun.id)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Run history panel - slide-over panel showing execution history
 */
export function RunHistoryPanel({ workflowId, open, onClose }: RunHistoryPanelProps) {
  const [runs, setRuns] = useState<WorkflowRunSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState<number>(0);
  
  // Ref for infinite scroll sentinel element
  const loadMoreRef = useRef<HTMLDivElement>(null);
  
  // Watch for history invalidation (triggered when runs complete)
  const historyInvalidationKey = useWorkflowStore((s) => s.historyInvalidationKey);
  const prevInvalidationKeyRef = useRef(historyInvalidationKey);

  const fetchRuns = useCallback(async (cursor?: string) => {
    if (!workflowId) return;
    
    if (cursor) {
      setLoadingMore(true);
    } else {
      setLoading(true);
      setError(null);
    }
    
    try {
      const url = cursor 
        ? `${API_ENDPOINTS.WORKFLOW_RUNS(workflowId)}?cursor=${cursor}`
        : API_ENDPOINTS.WORKFLOW_RUNS(workflowId);
      const res = await fetch(url);
      const data = await res.json();
      if (data.status === "success") {
        if (cursor) {
          // Append to existing runs
          setRuns(prev => [...prev, ...data.data.runs]);
        } else {
          // Replace runs (initial load or refresh)
          setRuns(data.data.runs);
          // Update total count only on initial load
          if (typeof data.data.pagination?.totalCount === "number") {
            setTotalCount(data.data.pagination.totalCount);
          }
        }
        setHasMore(data.data.pagination?.hasMore ?? false);
        setNextCursor(data.data.pagination?.nextCursor ?? null);
      } else {
        setError(data.error ?? "Failed to load runs");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load runs");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [workflowId]);

  // Infinite scroll with Intersection Observer
  useEffect(() => {
    if (!open || !hasMore || loadingMore || loading) return;
    
    const sentinel = loadMoreRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry?.isIntersecting && hasMore && !loadingMore && nextCursor) {
          fetchRuns(nextCursor);
        }
      },
      { 
        root: null, // Use viewport
        rootMargin: "100px", // Trigger 100px before reaching the sentinel
        threshold: 0 
      }
    );

    observer.observe(sentinel);

    return () => {
      observer.disconnect();
    };
  }, [open, hasMore, loadingMore, loading, nextCursor, fetchRuns]);

  // Fetch when panel opens
  useEffect(() => {
    if (open) {
      fetchRuns(); // Initial load without cursor
      setSelectedRunId(null);
    }
  }, [open, fetchRuns]);
  
  // Refetch when history is invalidated (run completed) and panel is open
  useEffect(() => {
    if (open && historyInvalidationKey !== prevInvalidationKeyRef.current) {
      prevInvalidationKeyRef.current = historyInvalidationKey;
      fetchRuns(); // Refresh from start
    }
  }, [open, historyInvalidationKey, fetchRuns]);

  // Handle escape key
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-50">
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close panel"
        className="absolute inset-0 bg-black/40"
        onClick={onClose}
      />

      {/* Panel */}
      <div className="absolute right-0 top-0 bottom-0 w-full max-w-md bg-bg-secondary border-l border-border shadow-xl flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border bg-bg-primary">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-text-secondary" />
            <span className="font-semibold text-text-primary">Execution History</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => fetchRuns()}
              className="p-2 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-tertiary transition-colors"
              title="Refresh"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-tertiary transition-colors"
              title="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 scrollbar-visible">
          {selectedRunId ? (
            <RunDetailView
              workflowId={workflowId}
              runId={selectedRunId}
              onBack={() => setSelectedRunId(null)}
            />
          ) : (
            <>
              {loading && runs.length === 0 ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-text-muted" />
                </div>
              ) : error ? (
                <div className="text-center py-8">
                  <XCircle className="h-8 w-8 text-red-400 mx-auto mb-2" />
                  <p className="text-sm text-red-400">{error}</p>
                </div>
              ) : runs.length === 0 ? (
                <div className="text-center py-12">
                  <History className="h-10 w-10 text-text-muted mx-auto mb-3" />
                  <p className="text-sm text-text-secondary">No execution history yet</p>
                  <p className="text-xs text-text-muted mt-1">
                    Run your workflow to see execution details here
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {runs.map((run, index) => {
                    // Use totalCount for correct run numbering
                    // Run #N where N counts down from total (most recent = highest number)
                    const runNumber = totalCount - index;
                    return (
                      <button
                        key={run.id}
                        type="button"
                        onClick={() => setSelectedRunId(run.id)}
                        className="w-full flex items-center justify-between gap-3 p-3 rounded-lg border border-border/60 bg-bg-primary/50 hover:bg-bg-primary transition-colors text-left"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-mono text-text-muted">#{runNumber}</span>
                            <StatusBadge status={run.status} />
                            <ScopeBadge 
                              scope={run.triggerScope ?? "full"} 
                              nodeCount={run.triggerScope === "selected" ? run.triggerNodeIds?.length : undefined}
                            />
                          </div>
                          <div className="text-xs text-text-muted mt-1.5">
                            {run.nodeCount} nodes · {run.totalCredits.toLocaleString()} credits
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs text-text-muted">
                            {formatDate(run.startedAt)}
                          </span>
                          <ChevronRight className="h-4 w-4 text-text-muted" />
                        </div>
                      </button>
                    );
                  })}
                  
                  {/* Infinite scroll sentinel & loading indicator */}
                  {hasMore && (
                    <div 
                      ref={loadMoreRef}
                      className="flex items-center justify-center py-4"
                    >
                      {loadingMore ? (
                        <div className="flex items-center gap-2 text-text-muted">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span className="text-xs">Loading more...</span>
                        </div>
                      ) : (
                        <span className="text-xs text-text-muted">
                          Scroll for more
                        </span>
                      )}
                    </div>
                  )}
                  
                  {/* End of list indicator */}
                  {!hasMore && runs.length > 0 && (
                    <div className="text-center py-3 text-xs text-text-muted">
                      Showing all {totalCount} runs
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
