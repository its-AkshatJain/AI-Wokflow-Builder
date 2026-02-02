import { Spinner } from "@src/components/ui/Spinner";

/**
 * Loading state for workflow builder page.
 * Shown during route transitions.
 */
export default function WorkflowBuilderLoading() {
  return (
    <div className="min-h-screen bg-bg-primary text-text-primary grid place-items-center">
      <Spinner size="lg" label="Loading workflow..." />
    </div>
  );
}
