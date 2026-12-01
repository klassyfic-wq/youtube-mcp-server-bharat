export function reconcileCloudRunResult(record, execution) {
  const conditions = Array.isArray(execution.conditions) ? execution.conditions : [];
  const completed = conditions.find(condition => condition.type === "Completed");
  const terminal = Boolean(execution.completionTime) ||
    ["CONDITION_SUCCEEDED", "CONDITION_FAILED"].includes(completed?.state);
  if (!terminal) return { record, persist: false };

  const succeeded = completed?.state === "CONDITION_SUCCEEDED";
  const details = conditions
    .filter(condition => condition.message || condition.reason)
    .map(condition => ({
      type: condition.type,
      state: condition.state,
      reason: condition.reason || null,
      message: condition.message || null
    }));

  // A worker-written terminal record is authoritative. Do not replace it with
  // a dispatcher-side snapshot from a potentially stale GCSFuse mount.
  if (["preview_ready", "failed"].includes(record.status)) {
    return {
      record: { ...record, executionState: succeeded ? "succeeded" : "failed", executionConditions: details },
      persist: false
    };
  }

  // Cloud Run can report success before the service mount sees the worker's
  // final GCSFuse write. Keep polling for preview_ready; never persist this
  // stale queued/rendering snapshot over the worker's result.
  if (succeeded) {
    return {
      record: { ...record, executionState: "succeeded", resultVisibilityPending: true, executionConditions: details },
      persist: false
    };
  }

  return {
    record: {
      ...record,
      status: "failed",
      error: "Cloud Run execution failed or was cancelled before a preview result was persisted.",
      executionState: "failed",
      executionConditions: details,
      updatedAt: new Date().toISOString()
    },
    persist: true
  };
}
