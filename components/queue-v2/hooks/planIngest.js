import { announcementKey } from "./recentFinishes";

/**
 * Plan the announcer queue update without reading or mutating React state.
 *
 * Actions:
 *  - "reset":   calls are paused; drop the current call and the queue.
 *  - "none":    nothing to do.
 *  - "start":   idle with an empty queue; announce `start`, enqueue `enqueue`.
 *  - "promote": idle but patients are still queued; enqueue `enqueue` and
 *               promote the queue head (FIFO), never start a duplicate of it.
 *  - "enqueue": a call is active; append `enqueue` to the queue.
 *
 * Ids are compared with `== null`, so an id of 0 is a real patient. A patient
 * appears at most once across the current call, the queue and the plan, even
 * when one poll batch repeats it. Calls listed in `finishedKeys` (see
 * recentFinishes) were just finished and come from a stale poll: skipped.
 *
 * @param {{currentCallId: string|number|null, isCalling: boolean, queueIds: Array<string|number>, finishedKeys?: Array<string>}} state
 * @param {Array<{id: string|number}>} inCallingTurns
 * @param {boolean} paused
 * @returns {{action: string, start?: object, enqueue?: Array<object>}}
 */
export function planIngest(state, inCallingTurns, paused) {
  if (paused) return { action: "reset" };
  if (!inCallingTurns || inCallingTurns.length === 0) return { action: "none" };

  const { currentCallId = null, isCalling = false, queueIds = [], finishedKeys = [] } = state;
  const queued = queueIds.filter((id) => id != null);
  const seen = new Set(queued);
  if (currentCallId != null) seen.add(currentCallId);
  const finished = new Set(finishedKeys);

  const additions = [];
  for (const patient of inCallingTurns) {
    if (!patient || patient.id == null || seen.has(patient.id)) continue;
    if (finished.has(announcementKey(patient))) continue;
    seen.add(patient.id);
    additions.push(patient);
  }

  if (!isCalling && currentCallId == null) {
    if (queued.length) return { action: "promote", enqueue: additions };
    if (!additions.length) return { action: "none" };
    const [start, ...rest] = additions;
    return { action: "start", start, enqueue: rest };
  }

  return additions.length ? { action: "enqueue", enqueue: additions } : { action: "none" };
}
