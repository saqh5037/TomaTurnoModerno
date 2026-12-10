/**
 * Plan the announcer queue update without reading or mutating React state.
 *
 * @param {{currentCallId: string|number|null, isCalling: boolean, queueIds: Array<string|number>}} state
 * @param {Array<{id: string|number}>} inCallingTurns
 * @param {boolean} paused
 * @returns {{action: string, start?: object, enqueue?: Array<object>}}
 */
export function planIngest(state, inCallingTurns, paused) {
  if (paused) return { action: "reset" };
  if (!inCallingTurns || inCallingTurns.length === 0) return { action: "none" };

  const { currentCallId, isCalling, queueIds } = state;
  const seen = new Set([currentCallId, ...queueIds].filter(Boolean));

  if (!isCalling && !currentCallId) {
    const [first, ...rest] = inCallingTurns;
    return {
      action: "start",
      start: first,
      enqueue: rest.filter((patient) => !seen.has(patient.id)),
    };
  }

  const additions = inCallingTurns.filter((patient) => !seen.has(patient.id));
  return additions.length ? { action: "enqueue", enqueue: additions } : { action: "none" };
}
