/**
 * Finish gate for the announcer FIFO.
 *
 * Guards finishCurrent() against the double-finish race (review finding C1):
 * when the announcement cycle and a safety timer both try to finish the same
 * patient, the second shift() would silently skip the next patient in queue.
 *
 * Rules enforced:
 *  - A caller must name the patient it intends to finish (expectedId). Calls
 *    that arrive after another path already promoted the queue are stale and
 *    must be ignored.
 *  - While a finish for patient X is in flight (awaiting updateCall), any
 *    other finish attempt for X is rejected.
 *  - After the in-flight call resolves, the queue is only promoted if the
 *    current patient is still the one that was finished (a 30s watchdog may
 *    have force-cleared it meanwhile).
 */
export function createFinishGate() {
  let inFlight = null;

  return {
    /**
     * @param {string|number|null} currentId - the announcer's current patient
     * @param {string|number|null|undefined} expectedId - the patient the caller intends to finish
     * @returns {boolean} true if the caller may proceed with the finish
     */
    begin(currentId, expectedId) {
      if (currentId == null) return false;
      if (expectedId != null && expectedId !== currentId) return false;
      if (inFlight === currentId) return false;
      inFlight = currentId;
      return true;
    },

    /** Release the gate after the finish flow (success or error). */
    end() {
      inFlight = null;
    },

    /**
     * Whether the queue should be promoted after finishing `finishedId`.
     * @returns {boolean}
     */
    shouldPromote(currentId, finishedId) {
      return currentId != null && currentId === finishedId;
    },
  };
}
