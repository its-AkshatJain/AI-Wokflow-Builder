/**
 * Position bounds for random node placement.
 */
export type PositionBounds = {
  minX?: number;
  maxX?: number;
  minY?: number;
  maxY?: number;
};

/**
 * Generate a random position for a new node within specified bounds.
 */
export function randomNodePosition(bounds?: PositionBounds): { x: number; y: number } {
  const { minX = 100, maxX = 500, minY = 100, maxY = 500 } = bounds ?? {};
  return {
    x: Math.random() * (maxX - minX) + minX,
    y: Math.random() * (maxY - minY) + minY,
  };
}

/**
 * Calculate the canvas position from a drop event.
 * Uses React Flow's project function to convert screen coordinates to canvas coordinates.
 */
export function getDropPosition(
  event: { clientX: number; clientY: number },
  containerBounds: DOMRect,
  project: (point: { x: number; y: number }) => { x: number; y: number }
): { x: number; y: number } {
  return project({
    x: event.clientX - containerBounds.left,
    y: event.clientY - containerBounds.top,
  });
}
