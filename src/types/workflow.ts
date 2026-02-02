export type WorkflowIdParams = { id: string };

export type WorkflowListItem = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
};

export type WorkflowApiModel = {
  id: string;
  name: string;
  nodes: unknown;
  edges: unknown;
  viewport: unknown;
};

