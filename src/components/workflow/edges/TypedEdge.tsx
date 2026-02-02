"use client";

import { getBezierPath } from "reactflow";
import type { EdgeProps } from "reactflow";
import type { PortValueType } from "@src/workflows/nodes/types";

/**
 * Hex color mapping for port value types.
 * Using hex values directly for SVG compatibility.
 * These match the CSS variables in globals.css.
 */
const TYPE_COLORS: Record<PortValueType, string> = {
  text: "#3882f6",    // Blue
  image: "#885cf6",   // Purple
  video: "#f97316",   // Orange (red reserved for invalid connections)
  audio: "#22c55e",   // Green
  json: "#687288",    // Gray
};

/** Default edge color when type is unknown */
const DEFAULT_EDGE_COLOR = "#6b7280";

/**
 * Extract the data type from a handle ID.
 * Handle IDs follow the format: "out:type" or "in:type:key"
 * Examples: "out:video", "in:image:imageUrl", "out:text", "in:text:xPercent"
 */
function getTypeFromHandleId(handleId: string | null | undefined): PortValueType | null {
  if (!handleId) return null;
  const parts = handleId.split(":");
  // Format: "out:type" or "in:type:key"
  if (parts.length >= 2) {
    const type = parts[1] as PortValueType;
    if (type in TYPE_COLORS) {
      return type;
    }
  }
  return null;
}

/**
 * Custom edge component that colors the connection line based on the data type.
 * The data type is determined from the source handle ID.
 * Includes a custom colored arrow marker that matches the edge color.
 */
export function TypedEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  sourceHandleId,
  selected,
}: EdgeProps) {
  const [edgePath] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  // Determine the data type from the source handle
  const dataType = getTypeFromHandleId(sourceHandleId);
  const strokeColor = dataType ? TYPE_COLORS[dataType] : DEFAULT_EDGE_COLOR;

  // Edge width - thicker for better visibility (4px default, 5px selected)
  const strokeWidth = selected ? 5 : 4;

  // Unique marker ID per edge to avoid conflicts
  const markerId = `typed-arrow-${id}`;

  return (
    <>
      {/* Define a custom marker for this edge with the correct color */}
      <defs>
        <marker
          id={markerId}
          markerWidth="8"
          markerHeight="8"
          viewBox="-10 -10 20 20"
          refX="0"
          refY="0"
          orient="auto-start-reverse"
          markerUnits="strokeWidth"
        >
          <polyline
            points="-5,-4 0,0 -5,4 -5,-4"
            fill={strokeColor}
            stroke={strokeColor}
            strokeWidth="1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </marker>
      </defs>

      {/* Selection highlight glow - only visible when selected */}
      {selected && (
        <path
          d={edgePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth + 6}
          opacity={0.25}
          className="typed-edge-glow"
        />
      )}

      {/* Main edge path with colored stroke */}
      <path
        id={id}
        d={edgePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        markerEnd={`url(#${markerId})`}
        style={{
          transition: "stroke-width 0.15s ease",
          cursor: "pointer",
        }}
        className="typed-edge-path"
      />

      {/* Invisible wider path for easier selection (keeps edge easy to click) */}
      <path
        d={edgePath}
        fill="none"
        stroke="transparent"
        strokeWidth={16}
        style={{ cursor: "pointer" }}
        className="react-flow__edge-interaction"
      />
    </>
  );
}
