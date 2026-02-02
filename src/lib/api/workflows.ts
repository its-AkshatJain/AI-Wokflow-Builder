import { API_ENDPOINTS } from "@src/constants/api";
import type { ApiResponse, ApiErrorResponse } from "@src/lib/api/response";

/**
 * Workflow list item from API.
 */
export type WorkflowListItem = {
  id: string;
  name: string;
  updatedAt: string;
  createdAt: string;
};

/**
 * Full workflow data from API.
 */
export type WorkflowData = {
  id: string;
  name: string;
  nodes: unknown;
  edges: unknown;
  viewport: unknown;
  createdAt: string;
  updatedAt: string;
};

/**
 * Workflow create/update input.
 */
export type WorkflowInput = {
  name?: string;
  nodes?: unknown;
  edges?: unknown;
  viewport?: unknown;
  schemaVer?: number;
};

/**
 * API error with status code and error code.
 */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Helper to handle standardized API responses.
 * Expects format: { status: "success", data: T } or { status: "error", error: { code, message } }
 */
async function handleResponse<T>(res: Response): Promise<T> {
  const json = await res.json() as ApiResponse<T>;

  if (!res.ok || json.status !== "success") {
    const errResponse = json as ApiErrorResponse;
    throw new ApiError(
      errResponse.error?.message ?? `Request failed (${res.status})`,
      res.status,
      errResponse.error?.code
    );
  }

  return json.data;
}

/**
 * Workflows API service.
 */
export const workflowsApi = {
  /**
   * List all workflows.
   */
  async list(): Promise<WorkflowListItem[]> {
    const res = await fetch(API_ENDPOINTS.WORKFLOWS);
    const data = await handleResponse<{ workflows: WorkflowListItem[] }>(res);
    return data.workflows ?? [];
  },

  /**
   * Get a single workflow by ID.
   */
  async get(id: string): Promise<WorkflowData> {
    const res = await fetch(API_ENDPOINTS.WORKFLOW(id));
    const data = await handleResponse<{ workflow: WorkflowData }>(res);
    if (!data.workflow) {
      throw new ApiError("Workflow response missing workflow.", 500);
    }
    return data.workflow;
  },

  /**
   * Create a new workflow.
   */
  async create(input: WorkflowInput = {}): Promise<WorkflowListItem> {
    const res = await fetch(API_ENDPOINTS.WORKFLOWS, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: input.name ?? "untitled",
        nodes: input.nodes ?? [],
        edges: input.edges ?? [],
        viewport: input.viewport ?? { x: 0, y: 0, zoom: 1 },
        schemaVer: input.schemaVer ?? 1,
      }),
    });

    const data = await handleResponse<{
      workflow: { id: string; name: string; createdAt: string; updatedAt: string };
    }>(res);

    if (!data.workflow?.id) {
      throw new ApiError("Workflow create response missing id.", 500);
    }

    return {
      id: data.workflow.id,
      name: data.workflow.name ?? "untitled",
      createdAt: data.workflow.createdAt ?? new Date().toISOString(),
      updatedAt: data.workflow.updatedAt ?? new Date().toISOString(),
    };
  },

  /**
   * Update an existing workflow.
   */
  async update(
    id: string,
    input: WorkflowInput
  ): Promise<{ id: string; updatedAt: string }> {
    const res = await fetch(API_ENDPOINTS.WORKFLOW(id), {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });

    return handleResponse<{ id: string; updatedAt: string }>(res);
  },

  /**
   * Delete a workflow.
   */
  async delete(id: string): Promise<{ deleted: boolean }> {
    const res = await fetch(API_ENDPOINTS.WORKFLOW(id), {
      method: "DELETE",
    });

    return handleResponse<{ deleted: boolean }>(res);
  },
};
