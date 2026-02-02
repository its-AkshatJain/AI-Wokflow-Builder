"use client";

import { useEffect, useMemo, useState, useCallback } from "react";
import { Handle, Position, type NodeProps, useReactFlow, useStore } from "reactflow";
// NodeResizer removed - nodes are fixed width for consistent layout
import { ChevronDown, ChevronRight, Play, ExternalLink, X, Maximize2, FileText } from "lucide-react";
import { useWorkflowStore } from "@src/stores/workflow-store";
import { getNodeConfig } from "@src/workflows/nodes/registry";
import { validateRequiredInputs, formatMissingInputsMessage } from "@src/workflows/graph";
import { toastError } from "@src/components/ui/Toast";
import { API_ENDPOINTS } from "@src/constants/api";
import type {
  ControlDef,
  NodeColor,
  PortDef,
  PortValueType,
} from "@src/workflows/nodes/types";
// Node resizer styles removed - using fixed width nodes

/**
 * Format error messages to be user-friendly.
 * Extracts key info from verbose API errors.
 */
function formatErrorMessage(error: string): string {
  // Handle "Both providers failed" error from LLM
  if (error.includes("Both providers failed")) {
    // Extract just the core message
    if (error.includes("429") || error.includes("quota") || error.includes("RESOURCE_EXHAUSTED")) {
      return "Rate limit exceeded. Please wait a moment and try again.";
    }
    if (error.includes("401") || error.includes("auth") || error.includes("credentials")) {
      return "API authentication failed. Check your API keys.";
    }
    if (error.includes("404") || error.includes("not found")) {
      return "Model not available. Try a different model.";
    }
    return "LLM request failed. Please try again.";
  }
  
  // Handle OpenRouter/Gemini specific errors
  if (error.includes("Insufficient credits")) {
    return "Insufficient API credits. Add credits to continue.";
  }
  if (error.includes("No endpoints found")) {
    return "Model doesn't support this input type.";
  }
  
  // Truncate very long errors
  if (error.length > 100) {
    // Try to extract meaningful part
    const colonIndex = error.indexOf(":");
    if (colonIndex > 0 && colonIndex < 50) {
      return error.substring(0, Math.min(100, error.indexOf(".", colonIndex) + 1 || 100)).trim();
    }
    return error.substring(0, 100) + "...";
  }
  
  return error;
}

/**
 * Human-readable labels for port value types (for tooltips).
 */
const PORT_TYPE_LABELS: Record<PortValueType, string> = {
  text: "Text",
  image: "Image",
  video: "Video",
  audio: "Audio",
  json: "JSON",
};

/**
 * Default type-to-schema-key mappings.
 * Must match the backend mapping in trigger/utils/graph.ts
 */
const DEFAULT_TYPE_TO_SCHEMA_KEY: Record<string, string> = {
  image: "imageUrl",
  video: "videoUrl",
  audio: "audioUrl",
  text: "text",
  json: "data",
};

/**
 * Get the schema key for storing/retrieving port values.
 * Must match the logic in trigger/utils/graph.ts getSchemaKey()
 * 
 * Priority:
 * 1. Explicit schemaKey from port config
 * 2. Port key if different from type (e.g., "in:text:prompt" → "prompt")
 * 3. Default type-based mapping (e.g., "in:image:image" → "imageUrl")
 */
function getPortSchemaKey(port: PortDef & { schemaKey?: string }): string {
  // 1. Use explicit schemaKey if defined
  if (port.schemaKey) {
    return port.schemaKey;
  }

  // Parse port ID: "in:type:key" or "out:type"
  const parts = port.id.split(":");
  const portType = parts[1] ?? "text";
  const portKey = parts[2]; // May be undefined

  // 2. Use port key if different from type (indicates custom naming)
  if (portKey && portKey !== portType) {
    return portKey;
  }

  // 3. Default type-based mapping
  return DEFAULT_TYPE_TO_SCHEMA_KEY[portType] ?? portType;
}

/**
 * Color mapping for node accent bars.
 */
const NODE_COLOR_MAP: Record<NodeColor, string> = {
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

/**
 * Icon text color mapping (for node header icons).
 */
const NODE_ICON_COLOR_MAP: Record<NodeColor, string> = {
  sky: "text-sky-400",
  fuchsia: "text-fuchsia-400",
  emerald: "text-emerald-400",
  amber: "text-amber-400",
  rose: "text-rose-400",
  violet: "text-violet-400",
  cyan: "text-cyan-400",
  slate: "text-slate-400",
  orange: "text-orange-400",
  lime: "text-lime-400",
};

/**
 * Icon background color mapping (for node header icon container).
 */
const NODE_ICON_BG_MAP: Record<NodeColor, string> = {
  sky: "bg-sky-500/10",
  fuchsia: "bg-fuchsia-500/10",
  emerald: "bg-emerald-500/10",
  amber: "bg-amber-500/10",
  rose: "bg-rose-500/10",
  violet: "bg-violet-500/10",
  cyan: "bg-cyan-500/10",
  slate: "bg-slate-500/10",
  orange: "bg-orange-500/10",
  lime: "bg-lime-500/10",
};

/**
 * Hex color mapping for port value types.
 * Using hex values directly for consistency with edge colors.
 * These match the CSS variables in globals.css.
 */
const PORT_COLORS: Record<PortValueType, string> = {
  text: "#3882f6",    // Blue
  image: "#885cf6",   // Purple
  video: "#f97316",   // Orange (red reserved for invalid connections)
  audio: "#22c55e",   // Green
  json: "#687288",    // Gray
};

type NumberControlProps = {
  inputId: string;
  control: Extract<ControlDef, { type: "number" }>;
  value: unknown;
  onCommit: (value: number) => void;
  disabled?: boolean;
};

/**
 * Performance-friendly numeric input:
 * - Allows clearing while typing
 * - Commits on blur/Enter
 * - Avoids forcing `0` while user is mid-edit
 *
 * This scales better than a fully controlled <input type="number"> for 1000+ nodes.
 */
function NumberControl({ inputId, control, value, onCommit, disabled = false }: NumberControlProps) {
  const step = control.step ?? 1;
  const isInteger = Number.isInteger(step);
  const min = control.min;
  const max = control.max;

  const initialText = useMemo(() => {
    if (typeof value === "number") return String(value);
    if (value == null) return String(control.defaultValue);
    return String(value);
  }, [value, control.defaultValue]);

  const [text, setText] = useState<string>(initialText);

  useEffect(() => {
    setText(initialText);
  }, [initialText]);

  const clampAndCommit = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === "" || trimmed === "-" || trimmed === "." || trimmed === "-.") {
      onCommit(control.defaultValue);
      setText(String(control.defaultValue));
      return;
    }

    let num = Number(trimmed);
    if (Number.isNaN(num)) {
      onCommit(control.defaultValue);
      setText(String(control.defaultValue));
      return;
    }

    if (isInteger) num = Math.round(num);
    if (min != null) num = Math.max(min, num);
    if (max != null) num = Math.min(max, num);

    onCommit(num);
    setText(String(num));
  };

  const baseClass = "nodrag w-full rounded-lg border border-border/60 bg-bg-primary/50 px-3 py-2 text-sm text-text-primary outline-none transition-all duration-150 hover:border-border focus:border-[color:var(--accent)]/50 focus:ring-2 focus:ring-[color:var(--accent)]/20 focus:bg-bg-primary";
  const disabledClass = "!opacity-60 !cursor-not-allowed !bg-bg-tertiary/50 !text-text-muted !border-border/40";

  return (
    <input
      id={inputId}
      type="text"
      inputMode={isInteger ? "numeric" : "decimal"}
      value={text}
      onChange={(e) => {
        if (disabled) return;
        const next = e.target.value;
        // Allow empty / partial while typing
        if (next.trim() === "" || next === "-" || next === "." || next === "-.") {
          setText(next);
          return;
        }
        // Allow only parseable numbers (prevents random characters)
        if (Number.isNaN(Number(next))) return;
        setText(next);
      }}
      onBlur={() => !disabled && clampAndCommit(text)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !disabled) {
          e.preventDefault();
          clampAndCommit(text);
        }
      }}
      className={`${baseClass} ${disabled ? disabledClass : ""}`}
      title={control.description ?? control.label}
      disabled={disabled}
    />
  );
}

/**
 * Render a single control based on its definition (settings like dropdowns, toggles, numbers).
 * Supports connected state - when isConnected=true, the control is disabled but still visible.
 */
function ControlRenderer({
  control,
  value,
  onChange,
  inputId,
  isConnected = false,
}: {
  control: ControlDef;
  value: unknown;
  onChange: (value: unknown) => void;
  inputId: string;
  isConnected?: boolean;
}) {
  const baseInputClass =
    "nodrag w-full rounded-lg border border-border/60 bg-bg-primary/50 px-3 py-2 text-sm text-text-primary outline-none transition-all duration-150 hover:border-border focus:border-[color:var(--accent)]/50 focus:ring-2 focus:ring-[color:var(--accent)]/20 focus:bg-bg-primary";
  
  const disabledClass = "!opacity-60 !cursor-not-allowed !bg-bg-tertiary/50 !text-text-muted !border-border/40 !hover:border-border/40";

  switch (control.type) {
    case "select":
      return (
        <select
          value={String(value ?? control.defaultValue)}
          onChange={(e) => onChange(e.target.value)}
          className={`${baseInputClass} ${isConnected ? disabledClass : ""}`}
          disabled={isConnected}
        >
          {control.options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      );

    case "number":
      return (
        <NumberControl
          inputId={inputId}
          control={control}
          value={value}
          onCommit={(num) => onChange(num)}
          disabled={isConnected}
        />
      );

    case "text":
      return (
        <input
          id={inputId}
          type="text"
          value={String(value ?? control.defaultValue)}
          placeholder={control.placeholder}
          onChange={(e) => onChange(e.target.value)}
          className={`${baseInputClass} ${isConnected ? disabledClass : ""}`}
          title={control.description ?? control.label}
          disabled={isConnected}
        />
      );

    case "textarea":
      return (
        <textarea
          id={inputId}
          value={String(value ?? control.defaultValue)}
          placeholder={control.placeholder}
          rows={control.rows ?? 3}
          onChange={(e) => onChange(e.target.value)}
          className={`${baseInputClass} resize-none ${isConnected ? disabledClass : ""}`}
          title={control.description ?? control.label}
          disabled={isConnected}
        />
      );

    case "fileUpload": {
      // This control uploads via Transloadit and writes URL into `control.key` (e.g. imageUrl, audioUrl, videoUrl)
      const updateNodeData = useWorkflowStore((s) => s.updateNodeData);
      const nodeId = inputId.split(":")[0] ?? "";
      const fileUrl = String((value as string | undefined) ?? "");
      const isUploading = Boolean((useWorkflowStore((s) => s.nodes.find((n) => n.id === nodeId)?.data as any)?.isUploading));
      const uploadError = (useWorkflowStore((s) => s.nodes.find((n) => n.id === nodeId)?.data as any)?.uploadError) as string | null | undefined;
      const mediaType = control.mediaType;

      const onFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        // Local preview immediately
        const localUrl = URL.createObjectURL(file);
        updateNodeData(nodeId, {
          [control.key]: localUrl,
          fileName: file.name,
          isUploading: true,
          uploadError: null,
        } as any);

        try {
          const signedRes = await fetch("/api/transloadit/assembly", { method: "POST" });
          if (!signedRes.ok) throw new Error("Failed to create Transloadit assembly signature");

          const signed = (await signedRes.json()) as {
            endpoint: string;
            params: string;
            signature: string;
          };

          const form = new FormData();
          form.append("params", signed.params);
          form.append("signature", signed.signature);
          form.append("file", file, file.name);

          const uploadRes = await fetch(signed.endpoint, { method: "POST", body: form });
          if (!uploadRes.ok) throw new Error("Transloadit upload failed");

          const assembly = (await uploadRes.json()) as {
            ok?: string;
            assembly_id?: string;
            uploads?: Array<{ id?: string; ssl_url?: string; url?: string }>;
            results?: { original?: Array<{ id?: string; ssl_url?: string; url?: string }> };
          };

          const uploadedFile = assembly.uploads?.[0];
          const resultFile = assembly.results?.original?.[0];
          const remoteFile = uploadedFile ?? resultFile;
          const remoteUrl = remoteFile?.ssl_url ?? remoteFile?.url ?? null;

          if (!remoteUrl) {
            throw new Error(
              assembly.ok === "ASSEMBLY_EXECUTING"
                ? "Upload processing - please try again in a moment"
                : "Transloadit response missing file URL"
            );
          }

          updateNodeData(nodeId, {
            [control.key]: remoteUrl,
            isUploading: false,
            uploadError: null,
            transloaditAssemblyId: String(assembly.assembly_id ?? ""),
            transloaditFileId: String(remoteFile?.id ?? ""),
          } as any);
        } catch (err) {
          updateNodeData(nodeId, {
            isUploading: false,
            uploadError: err instanceof Error ? err.message : "Upload failed",
          } as any);
        }
      };

      // Render preview based on media type
      const renderPreview = () => {
        if (!fileUrl) {
          const typeLabel = mediaType === "image" ? "an image" : mediaType === "audio" ? "an audio file" : "a video";
          return (
            <div className="rounded-2xl border border-dashed border-border p-4 text-xs text-text-secondary">
              Upload {typeLabel} to use as input.
            </div>
          );
        }

        switch (mediaType) {
          case "audio":
            return (
              <div className="rounded-2xl border border-border bg-bg-primary p-2">
                <audio src={fileUrl} controls className="nodrag w-full h-10" />
              </div>
            );
          case "video":
            return (
              <div className="overflow-hidden rounded-2xl border border-border bg-bg-primary">
                <video src={fileUrl} controls className="nodrag w-full max-h-[150px] object-contain" />
              </div>
            );
          case "image":
          default:
            return (
              <div className="overflow-hidden rounded-2xl border border-border bg-bg-primary">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={fileUrl} alt="Preview" className="w-full h-auto max-h-[200px] object-contain" />
              </div>
            );
        }
      };

      return (
        <div className="space-y-2">
          <input
            id={inputId}
            type="file"
            accept={control.accept ?? "*/*"}
            className="nodrag block w-full text-sm text-text-secondary file:mr-3 file:rounded-2xl file:border file:border-border file:bg-bg-primary file:px-3 file:py-2 file:text-sm file:font-medium file:text-text-primary hover:file:opacity-90"
            disabled={isUploading}
            onChange={(e) => void onFileChange(e)}
            title={control.description ?? control.label}
          />

          {isUploading ? (
            <div className="rounded-2xl border border-border bg-bg-primary px-3 py-2 text-xs text-text-secondary">
              Uploading to Transloadit…
            </div>
          ) : null}

          {uploadError ? (
            <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              Upload error: {uploadError}
            </div>
          ) : null}

          {renderPreview()}
        </div>
      );
    }

    case "toggle":
      return (
        <label className={`flex items-center gap-2 ${isConnected ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
          <input
            id={inputId}
            type="checkbox"
            checked={Boolean(value ?? control.defaultValue)}
            onChange={(e) => onChange(e.target.checked)}
            className="nodrag h-4 w-4 rounded border-border text-[color:var(--accent)] focus:ring-[color:var(--ring)]"
            title={control.description ?? control.label}
            disabled={isConnected}
          />
          <span className="text-sm text-text-primary">{control.label}</span>
        </label>
      );

    case "slider":
      return (
        <div className={`flex items-center gap-3 ${isConnected ? "opacity-50" : ""}`}>
          <input
            id={inputId}
            type="range"
            min={control.min}
            max={control.max}
            step={control.step ?? 0.1}
            value={Number(value ?? control.defaultValue)}
            onChange={(e) => onChange(Number(e.target.value))}
            className={`nodrag flex-1 h-2 rounded-lg appearance-none bg-bg-tertiary ${isConnected ? "cursor-not-allowed" : "cursor-pointer"}`}
            title={control.description ?? control.label}
            disabled={isConnected}
          />
          <span className="text-xs text-text-secondary w-10 text-right">
            {Number(value ?? control.defaultValue).toFixed(control.step && control.step < 1 ? 1 : 0)}
          </span>
        </div>
      );

    default:
      return null;
  }
}

/**
 * Wrapper component that renders a control field with an inline handle.
 * Handle is positioned at the left border of the node, vertically centered on the input.
 */
function ControlWithHandle({
  control,
  nodeId,
  value,
  isConnected,
  onChange,
}: {
  control: ControlDef;
  nodeId: string;
  value: unknown;
  isConnected: boolean;
  onChange: (value: unknown) => void;
}) {
  const inputId = `${nodeId}:${control.key}`;
  const handleId = `in:text:${control.key}`;

  return (
    <div className="relative">
      {/* Label and description (not for toggles - they have inline labels) */}
      {control.type !== "toggle" && (
        <div className="mb-1.5">
          <label htmlFor={inputId} className="text-xs font-medium text-text-primary">
            {control.label}
            {isConnected && (
              <span className="ml-1.5 text-[9px] text-emerald-400 font-normal">(connected)</span>
            )}
          </label>
          {control.description && (
            <p className="text-[10px] text-text-secondary mt-0.5">{control.description}</p>
          )}
        </div>
      )}
      
      {/* Input with inline handle */}
      <div className="relative">
        {/* Handle positioned at node's left border, centered on this input */}
        <Handle
          id={handleId}
          type="target"
          position={Position.Left}
          title={`${control.label} (Text)`}
          style={{
            position: 'absolute',
            left: '-20px', // Position at node border (accounts for p-4 padding)
            top: '50%',
            transform: 'translateY(-50%)',
            backgroundColor: PORT_COLORS.text,
          }}
          className="!h-3 !w-3 !border-2 !border-bg-secondary !rounded-full hover:!scale-125 !transition-all !duration-150 cursor-crosshair !shadow-sm hover:!shadow-md"
        />
        <ControlRenderer
          control={control}
          value={value}
          onChange={onChange}
          inputId={inputId}
          isConnected={isConnected}
        />
      </div>
    </div>
  );
}

/**
 * Port input field - renders an upload/input field for an input port.
 * When connected via handle, the field is disabled.
 * Supports media uploads (image, video, audio) and text input.
 * Handles are rendered at the node level for proper border positioning.
 */
function PortInputField({
  port,
  nodeId,
  value,
  isConnected,
  onChange,
  updateNodeData,
}: {
  port: PortDef;
  nodeId: string;
  value: unknown;
  isConnected: boolean;
  onChange: (value: unknown) => void;
  updateNodeData: (nodeId: string, data: Record<string, unknown>) => void;
}) {
  const fileUrl = typeof value === "string" ? value : "";
  const inputId = `${nodeId}:${port.id}`;
  
  // Get the schema key for this port - must match backend logic
  const schemaKey = getPortSchemaKey(port as PortDef & { schemaKey?: string });
  
  // Get upload state from node data
  const nodeData = useWorkflowStore((s) => s.nodes.find((n) => n.id === nodeId)?.data) as Record<string, unknown> | undefined;
  const isUploading = Boolean(nodeData?.[`${schemaKey}_isUploading`]);
  const uploadError = nodeData?.[`${schemaKey}_error`] as string | undefined;

  // Handle file upload for media types
  const onFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    console.log("[PortInputField] Starting upload:", { nodeId, schemaKey, fileName: file.name });

    // Local preview immediately
    const localUrl = URL.createObjectURL(file);
    updateNodeData(nodeId, {
      [`${schemaKey}_local`]: localUrl,
      [`${schemaKey}_fileName`]: file.name,
      [`${schemaKey}_isUploading`]: true,
      [`${schemaKey}_error`]: undefined, // Clear previous error
    });

    try {
      console.log("[PortInputField] Fetching signed assembly...");
      const signedRes = await fetch("/api/transloadit/assembly", { method: "POST" });
      if (!signedRes.ok) {
        const errorText = await signedRes.text();
        throw new Error(`Failed to create upload: ${signedRes.status} ${errorText}`);
      }

      const signed = (await signedRes.json()) as {
        endpoint: string;
        params: string;
        signature: string;
      };
      console.log("[PortInputField] Got signed assembly, uploading to:", signed.endpoint);

      const form = new FormData();
      form.append("params", signed.params);
      form.append("signature", signed.signature);
      form.append("file", file, file.name);

      const uploadRes = await fetch(signed.endpoint, { method: "POST", body: form });
      if (!uploadRes.ok) {
        const errorText = await uploadRes.text();
        throw new Error(`Upload failed: ${uploadRes.status} ${errorText}`);
      }

      const assembly = (await uploadRes.json()) as {
        uploads?: Array<{ ssl_url?: string; url?: string }>;
        results?: { original?: Array<{ ssl_url?: string; url?: string }> };
      };
      console.log("[PortInputField] Upload response:", assembly);

      const uploadedFile = assembly.uploads?.[0] ?? assembly.results?.original?.[0];
      const remoteUrl = uploadedFile?.ssl_url ?? uploadedFile?.url;

      if (!remoteUrl) {
        console.error("[PortInputField] No URL in response:", assembly);
        throw new Error("No URL in response");
      }

      console.log("[PortInputField] Upload successful:", { remoteUrl, schemaKey });

      // For array inputs (like videos), append to array
      if (port.acceptsMultiple) {
        const currentUrls = Array.isArray(value) ? value : [];
        onChange([...currentUrls, remoteUrl]);
      } else {
        onChange(remoteUrl);
      }

      updateNodeData(nodeId, {
        [`${schemaKey}_isUploading`]: false,
        [`${schemaKey}_local`]: undefined,
        [`${schemaKey}_error`]: undefined,
      });
    } catch (err) {
      console.error("[PortInputField] Upload error:", err);
      updateNodeData(nodeId, {
        [`${schemaKey}_isUploading`]: false,
        [`${schemaKey}_error`]: err instanceof Error ? err.message : "Upload failed",
      });
    }
  };

  // Render based on port value type
  const renderInput = () => {
    const disabledClass = "!opacity-50 !cursor-not-allowed";

    switch (port.valueType) {
      case "image":
      case "video":
      case "audio": {
        const acceptMap = {
          image: "image/*",
          video: "video/*",
          audio: "audio/*",
        };

        // Determine status for fixed-height indicator
        const hasFile = Boolean(fileUrl);
        const statusText = isUploading 
          ? "Uploading..." 
          : uploadError 
            ? "Error" 
            : hasFile 
              ? "✓ Ready" 
              : "No file";
        const statusColor = isUploading 
          ? "text-sky-400" 
          : uploadError 
            ? "text-red-400" 
            : hasFile 
              ? "text-emerald-400" 
              : "text-text-secondary/50";

        return (
          <div className={`${isConnected ? disabledClass : ""}`}>
            {/* File input + status in a single row */}
            <div className="flex items-center gap-2">
              <input
                id={inputId}
                type="file"
                accept={acceptMap[port.valueType]}
                className="nodrag flex-1 min-w-0 text-xs text-text-secondary file:mr-2 file:rounded-lg file:border file:border-border file:bg-bg-primary file:px-2 file:py-1 file:text-xs file:font-medium file:text-text-primary hover:file:opacity-90 disabled:cursor-not-allowed"
                onChange={(e) => void onFileChange(e)}
                disabled={isConnected || isUploading}
              />
              {/* Fixed-width status indicator */}
              <span className={`text-[10px] whitespace-nowrap ${statusColor}`}>
                {isUploading && <span className="inline-block h-2 w-2 rounded-full border border-sky-400/30 border-t-sky-400 animate-spin mr-1" />}
                {statusText}
              </span>
            </div>
          </div>
        );
      }

      case "text":
        return (
          <textarea
            id={inputId}
            value={fileUrl}
            onChange={(e) => onChange(e.target.value)}
            placeholder={port.description ?? `Enter ${port.label.toLowerCase()}...`}
            rows={2}
            className={`nodrag w-full rounded-xl border border-border bg-bg-secondary px-3 py-2 text-sm text-text-primary outline-none focus:ring-2 focus:ring-[color:var(--ring)] resize-none ${isConnected ? disabledClass : ""}`}
            disabled={isConnected}
          />
        );

      case "json":
        return (
          <textarea
            id={inputId}
            value={typeof value === "string" ? value : JSON.stringify(value ?? {}, null, 2)}
            onChange={(e) => {
              try {
                onChange(JSON.parse(e.target.value));
              } catch {
                onChange(e.target.value);
              }
            }}
            placeholder="Enter JSON..."
            rows={3}
            className={`nodrag w-full rounded-xl border border-border bg-bg-secondary px-3 py-2 text-xs font-mono text-text-primary outline-none focus:ring-2 focus:ring-[color:var(--ring)] resize-none ${isConnected ? disabledClass : ""}`}
            disabled={isConnected}
          />
        );

      default:
        return (
          <input
            id={inputId}
            type="text"
            value={fileUrl}
            onChange={(e) => onChange(e.target.value)}
            placeholder={port.description ?? port.label}
            className={`nodrag w-full rounded-xl border border-border bg-bg-secondary px-3 py-2 text-sm text-text-primary outline-none focus:ring-2 focus:ring-[color:var(--ring)] ${isConnected ? disabledClass : ""}`}
            disabled={isConnected}
          />
        );
    }
  };

  return (
    <div className="relative" data-port-id={port.id}>
      <div className="text-xs font-medium text-text-primary mb-1.5 flex items-center gap-1">
        <label htmlFor={inputId}>{port.label}</label>
        {port.required && <span className="text-red-400">*</span>}
        {isConnected && (
          <span className="text-[10px] text-emerald-400 font-normal">(connected)</span>
        )}
      </div>
      {/* Input with inline handle */}
      <div className="relative">
        {/* Handle positioned at node's left border, centered on this input */}
        <Handle
          id={port.id}
          type="target"
          position={Position.Left}
          title={`${port.label} (${PORT_TYPE_LABELS[port.valueType]})`}
          style={{
            position: 'absolute',
            left: '-20px', // Position at node border (accounts for p-4 padding)
            top: '50%',
            transform: 'translateY(-50%)',
            backgroundColor: PORT_COLORS[port.valueType],
          }}
          className="!h-3 !w-3 !border-2 !border-bg-secondary !rounded-full hover:!scale-125 !transition-all !duration-150 cursor-crosshair !shadow-sm hover:!shadow-md"
        />
        {renderInput()}
      </div>
    </div>
  );
}

/**
 * Output preview component - renders different output types appropriately.
 * Fixed height with clear "click to preview" UX.
 */
function OutputPreview({ output }: { output: Record<string, unknown> }) {
  const openImagePreview = useWorkflowStore((s) => s.openImagePreview);
  const openTextPreview = useWorkflowStore((s) => s.openTextPreview);

  // Check for image output
  const imageUrl = output.imageUrl as string | undefined;
  if (imageUrl && typeof imageUrl === "string") {
    return (
      <div className="space-y-2">
        {/* Clickable image with hover overlay */}
        <button
          type="button"
          className="nodrag relative group block w-full rounded-lg overflow-hidden border border-border bg-bg-primary"
          onClick={() => openImagePreview(imageUrl)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl}
            alt="Output"
            className="w-full h-auto max-h-[120px] object-contain"
          />
          {/* Hover overlay */}
          <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
            <Maximize2 className="h-5 w-5 text-white" />
            <span className="text-sm font-medium text-white">Click to enlarge</span>
          </div>
        </button>
        <div className="flex items-center justify-between">
          <a
            href={imageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="nodrag flex items-center gap-1 text-[10px] text-text-muted hover:text-emerald-400 transition-colors"
          >
            <ExternalLink className="h-3 w-3" />
            Open in new tab
          </a>
          {output.width != null && output.height != null ? (
            <div className="text-[10px] text-text-muted">
              {String(output.width)} × {String(output.height)}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  // Check for video output
  const videoUrl = output.videoUrl as string | undefined;
  if (videoUrl && typeof videoUrl === "string") {
    return (
      <div className="space-y-2">
        <video
          src={videoUrl}
          controls
          className="w-full max-h-[120px] rounded-lg border border-border bg-bg-primary"
        />
        <a
          href={videoUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="nodrag flex items-center gap-1 text-[10px] text-text-muted hover:text-emerald-400 transition-colors"
        >
          <ExternalLink className="h-3 w-3" />
          Open video in new tab
        </a>
      </div>
    );
  }

  // Check for audio output
  const audioUrl = output.audioUrl as string | undefined;
  if (audioUrl && typeof audioUrl === "string") {
    return (
      <div className="space-y-2">
        <audio src={audioUrl} controls className="w-full h-10" />
        <a
          href={audioUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="nodrag flex items-center gap-1 text-[10px] text-text-muted hover:text-emerald-400 transition-colors"
        >
          <ExternalLink className="h-3 w-3" />
          Download audio
        </a>
      </div>
    );
  }

  // Check for text output (LLM responses, etc.)
  const text = output.text as string | undefined;
  if (text && typeof text === "string") {
    // Strip basic markdown formatting for cleaner preview
    const cleanText = text
      .replace(/\*\*([^*]+)\*\*/g, "$1") // **bold** -> bold
      .replace(/\*([^*]+)\*/g, "$1")     // *italic* -> italic
      .replace(/^#+\s+/gm, "")           // # headers -> plain text
      .replace(/`([^`]+)`/g, "$1")       // `code` -> code
      .replace(/\n+/g, " ")              // newlines -> space (for compact preview)
      .trim();

    return (
      <div className="space-y-2">
        {/* Text preview with fixed height */}
        <div className="text-xs text-text-secondary rounded-lg bg-bg-primary p-2 border border-border max-h-[80px] overflow-hidden">
          <p className="line-clamp-3 leading-relaxed">{cleanText}</p>
        </div>
        {/* Always show "Read more" button for text - makes it discoverable */}
        <button
          type="button"
          onClick={() => openTextPreview(text, "LLM Response")}
          className="nodrag w-full flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-medium text-emerald-400 hover:bg-emerald-500/20 transition-colors"
        >
          <FileText className="h-3.5 w-3.5" />
          Read full response
        </button>
      </div>
    );
  }

  // Fallback: JSON preview (exclude internal fields)
  const displayOutput = { ...output };
  delete displayOutput.creditsUsed;
  delete displayOutput.durationMs;
  
  return (
    <div className="text-[10px] text-text-muted max-h-[80px] overflow-auto rounded-lg bg-bg-primary p-2 border border-border">
      <pre className="whitespace-pre-wrap">{JSON.stringify(displayOutput, null, 2)}</pre>
    </div>
  );
}

/**
 * Generic config-driven node component.
 * Renders any node based on its config from the registry.
 * 
 * Note: Real-time subscription is handled centrally by WorkflowRunSubscriber.
 * This node just reads its run status from the store.
 */
export function ConfigDrivenNode(props: NodeProps<Record<string, unknown>>) {
  const rf = useReactFlow();
  const [advancedOpen, setAdvancedOpen] = useState(false);

  // Access store for node data updates and centralized workflow run state
  const updateNodeData = useWorkflowStore((s) => s.updateNodeData);
  const storeNodes = useWorkflowStore((s) => s.nodes);
  const storeEdges = useWorkflowStore((s) => s.edges);
  const currentWorkflowId = useWorkflowStore((s) => s.currentWorkflowId);
  const nodeRunStatus = useWorkflowStore((s) => s.workflowRun.nodeStatuses[props.id]);
  const workflowRunStatus = useWorkflowStore((s) => s.workflowRun.status);
  const triggerSource = useWorkflowStore((s) => s.workflowRun.triggerSource);
  const startWorkflowRun = useWorkflowStore((s) => s.startWorkflowRun);

  // Get config for this node type
  const config = getNodeConfig(props.type);
  const Icon = config.icon;
  const colorClass = NODE_COLOR_MAP[config.color];
  const iconColorClass = NODE_ICON_COLOR_MAP[config.color];
  const iconBgClass = NODE_ICON_BG_MAP[config.color];

  // Determine running state - only show loading for THIS specific node
  // Either: this node triggered the run, or orchestrator is executing this node
  const isRunning = 
    (workflowRunStatus === "running" && triggerSource === props.id) || 
    nodeRunStatus === "running";

  // Determine visual state for node frame styling
  // "pending" state shows the node is queued for execution (amber indicator)
  const isNodePending = nodeRunStatus === "pending";
  const isNodeCompleted = nodeRunStatus === "completed";
  const isNodeFailed = nodeRunStatus === "failed" || nodeRunStatus === "skipped";

  // Trigger SINGLE NODE execution
  // Runs only this node, but uses inputs from connected upstream nodes' last outputs
  const runNode = useCallback(async () => {
    if (isRunning) return;

    try {
      // Get THIS node from store (has latest data including uploads)
      const currentNode = storeNodes.find((n) => n.id === props.id);
      if (!currentNode) {
        throw new Error("Node not found in canvas");
      }

      // Get all edges coming INTO this node
      const incomingEdges = storeEdges.filter((e) => e.target === props.id);

      // Validate required inputs (uses store nodes which have latest uploaded data)
      const missingInputs = validateRequiredInputs(storeNodes, storeEdges, props.id);
      if (missingInputs.length > 0) {
        const message = formatMissingInputsMessage(missingInputs);
        toastError("Missing connection", message);
        return;
      }

      // Get source nodes that are connected to this node's inputs
      const sourceNodeIds = new Set(incomingEdges.map((e) => e.source));
      
      // Build the node set: this node + directly connected source nodes
      const nodesToSend = storeNodes
        .filter((n) => n.id === props.id || sourceNodeIds.has(n.id))
        .map((n) => {
          const nodeData = n.data as Record<string, unknown>;
          
          // For source nodes, inject their output as their data so orchestrator can use it
          // This allows the orchestrator's gatherNodeInputs to find the values
          if (sourceNodeIds.has(n.id) && nodeData.output) {
            // Merge output into data so it's treated as source node data
            return {
              id: n.id,
              type: n.type ?? "unknown",
              position: n.position,
              data: { ...nodeData, ...(nodeData.output as Record<string, unknown>) },
            };
          }
          
          return {
            id: n.id,
            type: n.type ?? "unknown",
            position: n.position,
            data: nodeData,
          };
        });

      // Only include edges that connect our source nodes to this node
      const edgesToSend = incomingEdges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle,
        targetHandle: e.targetHandle,
      }));

      console.log("[ConfigDrivenNode] Single node run:", {
        nodeId: props.id,
        workflowId: currentWorkflowId,
        sourceNodes: Array.from(sourceNodeIds),
        edgeCount: edgesToSend.length,
      });

      // Trigger single node - orchestrator will gather inputs from source nodes
      const res = await fetch(API_ENDPOINTS.WORKFLOW_TRIGGER, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workflowId: currentWorkflowId,
          executionMode: "single",
          targetNodeIds: [props.id],
          nodes: nodesToSend,
          edges: edgesToSend,
        }),
      });

      const data = await res.json() as {
        status: "success" | "error";
        data?: { runId: string; publicAccessToken: string };
        error?: { code: string; message: string };
      };

      if (!res.ok || data.status !== "success") {
        throw new Error(data.error?.message ?? "Failed to trigger node");
      }

      console.log("[ConfigDrivenNode] Triggered run:", data.data?.runId);

      // Start centralized subscription via store (WorkflowRunSubscriber handles the rest)
      // Pass this node's ID as triggerSource to track which node triggered the run
      if (data.data?.runId && data.data?.publicAccessToken) {
        startWorkflowRun(data.data.runId, data.data.publicAccessToken, props.id);
      }
    } catch (err) {
      toastError(
        "Failed to run node",
        err instanceof Error ? err.message : undefined
      );
    }
  }, [props.id, isRunning, startWorkflowRun, currentWorkflowId, storeNodes, storeEdges]);

  // Separate basic and advanced controls
  const basicControls = config.controls.filter((c) => !c.advanced);
  const advancedControls = config.controls.filter((c) => c.advanced);

  // Separate input and output ports
  const inputPorts = config.ports.filter((p) => p.dir === "in" && !p.advanced);
  const advancedInputPorts = config.ports.filter((p) => p.dir === "in" && p.advanced);
  const outputPorts = config.ports.filter((p) => p.dir === "out");

  // Get connected handles REACTIVELY using useStore
  // This ensures the component re-renders when edges change (connect/disconnect)
  const connectedHandleIds = useStore((state) => {
    const incomingEdges = state.edges.filter((e) => e.target === props.id);
    return new Set(incomingEdges.map((e) => e.targetHandle ?? ""));
  });

  // Calculate handle positions
  const getHandleTop = (index: number, total: number) => {
    // Distribute handles evenly across node height for cleaner placement
    const pct = ((index + 1) / (total + 1)) * 100;
    return `${pct}%`;
  };

  // Fixed node width - prevents expansion from content
  const NODE_WIDTH = 320;

  return (
    <div className="relative" style={{ width: NODE_WIDTH }}>
      {/* Node resizer removed - nodes are fixed width for consistent layout */}

      {/* Frame with enhanced styling - includes execution state indicators */}
      <div
        className={[
          "rounded-2xl border bg-bg-secondary text-text-primary",
          "shadow-lg shadow-black/5 overflow-hidden flex flex-col",
          "transition-all duration-300",
          // Execution state styling (takes priority over selection)
          isRunning
            ? "border-cyan-500/80 ring-2 ring-cyan-500/50 ring-offset-1 ring-offset-bg-primary shadow-lg shadow-cyan-500/20 animate-pulse"
            : isNodePending
              ? "border-amber-500/60 ring-2 ring-amber-500/30 ring-offset-1 ring-offset-bg-primary shadow-lg shadow-amber-500/15"
              : isNodeFailed
                ? "border-red-500/80 ring-2 ring-red-500/40 ring-offset-1 ring-offset-bg-primary shadow-lg shadow-red-500/20"
                : isNodeCompleted
                  ? "border-emerald-500/60 ring-2 ring-emerald-500/30 ring-offset-1 ring-offset-bg-primary shadow-lg shadow-emerald-500/15"
                  : "border-border/80", // Default idle state
          // Selection styling (only when not in execution state)
          !isRunning && !isNodePending && !isNodeFailed && !isNodeCompleted && props.selected 
            ? "ring-2 ring-[color:var(--accent)] ring-offset-2 ring-offset-bg-primary shadow-xl shadow-black/10" 
            : !isRunning && !isNodePending && !isNodeFailed && !isNodeCompleted ? "hover:shadow-xl hover:shadow-black/8" : "",
        ].join(" ")}
      >
        {/* Header with gradient accent */}
        <div className="relative flex items-center justify-between gap-3 border-b border-border/60 bg-gradient-to-r from-bg-primary to-bg-secondary px-4 py-3">
          {/* Color accent bar */}
          <div className={`absolute left-0 top-0 bottom-0 w-1 ${colorClass}`} />
          
          <div className="flex items-center gap-2.5 pl-2">
            <div className={`p-1.5 rounded-lg ${iconBgClass} relative`}>
              <Icon className={`h-4 w-4 ${iconColorClass}`} />
              {/* Execution state indicator dot */}
              {isRunning && (
                <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-cyan-400 animate-ping" />
              )}
              {isNodePending && !isRunning && (
                <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-amber-400 animate-pulse" />
              )}
              {isNodeCompleted && !isRunning && !isNodePending && (
                <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400" />
              )}
              {isNodeFailed && !isRunning && !isNodePending && (
                <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-red-400" />
              )}
            </div>
            <span className="text-sm font-semibold text-text-primary">
              {config.title}
            </span>
          </div>
          
          <div className="flex items-center gap-2">
            {/* Run button - only show for non-source nodes */}
            {config.category !== "source" && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void runNode();
                }}
                disabled={isRunning}
                className="nodrag flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-[10px] font-semibold text-emerald-400 hover:bg-emerald-500/20 hover:border-emerald-500/60 disabled:opacity-50 transition-all duration-150"
              >
                {isRunning ? (
                  <span className="h-3 w-3 rounded-full border-2 border-emerald-400/30 border-t-emerald-400 animate-spin" />
                ) : (
                  <Play className="h-3 w-3" />
                )}
                {isRunning ? "Running..." : "Run"}
              </button>
            )}
            {/* Category badge */}
            <span className="px-2 py-0.5 rounded-md bg-bg-tertiary/50 text-[10px] font-medium text-text-muted capitalize">
              {config.category}
            </span>
          </div>
        </div>

        {/* Body - consistent padding on all sides */}
        <div className="p-4 space-y-3 flex-1 min-h-0 overflow-y-auto scrollbar-thin">
        
        {/* Input port fields (media/text inputs with inline handles) */}
        {inputPorts.length > 0 && (
          <div className="space-y-3">
            {inputPorts.map((port) => {
              const isPortConnected = connectedHandleIds.has(port.id);
              // Get schema key for value storage - must match backend logic
              const schemaKey = getPortSchemaKey(port as PortDef & { schemaKey?: string });
              return (
                <PortInputField
                  key={port.id}
                  port={port}
                  nodeId={props.id}
                  value={props.data[schemaKey]}
                  isConnected={isPortConnected}
                  onChange={(value) => updateNodeData(props.id, { [schemaKey]: value })}
                  updateNodeData={updateNodeData}
                />
              );
            })}
          </div>
        )}

        {/* Separator between inputs and controls */}
        {inputPorts.length > 0 && basicControls.length > 0 && (
          <div className="border-t border-border/40 my-1" />
        )}

        {/* Basic controls (settings) - each with text type handle */}
        {basicControls.map((control) => {
          const controlHandleId = `in:text:${control.key}`; // Text type for type-safe connections
          const isControlConnected = connectedHandleIds.has(controlHandleId);
          return (
            <ControlWithHandle
              key={control.key}
              control={control}
              nodeId={props.id}
              value={props.data[control.key]}
              isConnected={isControlConnected}
              onChange={(value) => updateNodeData(props.id, { [control.key]: value })}
            />
          );
        })}

        {/* Advanced section */}
        {(advancedControls.length > 0 || advancedInputPorts.length > 0) && (
          <div className="border-t border-border/40 pt-3">
            <button
              type="button"
              onClick={() => setAdvancedOpen(!advancedOpen)}
              className="flex items-center gap-1.5 text-xs text-text-muted hover:text-text-primary transition-colors duration-150 group"
            >
              <span className="p-0.5 rounded bg-bg-tertiary/50 group-hover:bg-bg-tertiary transition-colors">
                {advancedOpen ? (
                  <ChevronDown className="h-3 w-3" />
                ) : (
                  <ChevronRight className="h-3 w-3" />
                )}
              </span>
              <span className="font-medium">Advanced</span>
            </button>

            {advancedOpen && (
              <div className="mt-3 space-y-3">
                {/* Advanced input ports - with inline handles */}
                {advancedInputPorts.map((port) => {
                  const isPortConnected = connectedHandleIds.has(port.id);
                  // Get schema key for value storage - must match backend logic
                  const schemaKey = getPortSchemaKey(port as PortDef & { schemaKey?: string });
                  return (
                    <PortInputField
                      key={port.id}
                      port={port}
                      nodeId={props.id}
                      value={props.data[schemaKey]}
                      isConnected={isPortConnected}
                      onChange={(value) => updateNodeData(props.id, { [schemaKey]: value })}
                      updateNodeData={updateNodeData}
                    />
                  );
                })}
                
                {/* Advanced controls - each with text type handle */}
                {advancedControls.map((control) => {
                  const controlHandleId = `in:text:${control.key}`; // Text type for type-safe connections
                  const isControlConnected = connectedHandleIds.has(controlHandleId);
                  return (
                    <ControlWithHandle
                      key={control.key}
                      control={control}
                      nodeId={props.id}
                      value={props.data[control.key]}
                      isConnected={isControlConnected}
                      onChange={(value) => updateNodeData(props.id, { [control.key]: value })}
                    />
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Status indicators */}
        {Boolean(props.data.isLoading) && (
          <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 px-3 py-2.5 text-xs text-sky-400 flex items-center gap-2">
            <span className="h-3 w-3 rounded-full border-2 border-sky-400/30 border-t-sky-400 animate-spin" />
            <span>Processing...</span>
          </div>
        )}

        {props.data.error != null && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2.5 text-xs text-red-400 flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <span className="shrink-0 mt-0.5">⚠</span>
              <span className="line-clamp-2 break-words" title={String(props.data.error)}>
                {formatErrorMessage(String(props.data.error))}
              </span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                updateNodeData(props.id, { error: null });
              }}
              className="nodrag shrink-0 p-1 rounded-md hover:bg-red-500/20 transition-colors"
              title="Dismiss"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        {/* Output preview - only for non-source nodes */}
        {props.data.output != null && config.category !== "source" && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 overflow-hidden min-w-0">
            <div className="px-3 py-2 text-[10px] font-semibold text-emerald-400 border-b border-emerald-500/20 bg-emerald-500/10 flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Output ready
            </div>
            <div className="p-2.5 min-w-0 overflow-hidden">
              <OutputPreview output={props.data.output as Record<string, unknown>} />
            </div>
          </div>
        )}

      </div>
      </div>

      {/* Input handles are now rendered inline with each control/port component */}
      {/* This ensures handles are always aligned with their input fields */}

      {/* Output handles */}
      {outputPorts.map((port, index) => (
        <Handle
          key={port.id}
          id={port.id}
          type="source"
          position={Position.Right}
          title={`${port.label} (${PORT_TYPE_LABELS[port.valueType]})`}
          style={{
            top: getHandleTop(index, outputPorts.length),
            transform: "translateY(-50%)",
            backgroundColor: PORT_COLORS[port.valueType],
          }}
          className="!h-3 !w-3 !border-2 !border-bg-secondary !rounded-full hover:!scale-125 !transition-all !duration-150 cursor-crosshair !shadow-sm hover:!shadow-md"
        />
      ))}
    </div>
  );
}
