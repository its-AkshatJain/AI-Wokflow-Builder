import { Spinner } from "@src/components/ui/Spinner";

/**
 * Loading state for workflow routes.
 * Shown during route transitions.
 */
export default function WorkflowLoading() {
  return (
    <div className="min-h-screen bg-bg-primary text-text-primary grid place-items-center">
      <Spinner size="lg" label="Loading..." />
    </div>
  );
}
