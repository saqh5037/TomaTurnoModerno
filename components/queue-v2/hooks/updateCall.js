/**
 * How long finishCurrent waits for updateCall. With the announcement closing
 * at ~27 s and E1 at 40 s, both finishes settle before the 50 s watchdog.
 */
export const UPDATE_CALL_TIMEOUT_MS = 8000;

/**
 * Mark a call as announced on the server (PUT /api/queue/updateCall).
 * Never throws and never waits longer than `timeoutMs`: a hung request is
 * aborted and reported as `{ ok: false, timedOut: true }`.
 *
 * @param {string|number} id
 * @param {{fetchImpl?: Function, timeoutMs?: number}} [options]
 * @returns {Promise<{ok: boolean, status?: number, error?: Error, timedOut?: boolean}>}
 */
export async function putUpdateCall(
  id,
  { fetchImpl = (...args) => fetch(...args), timeoutMs = UPDATE_CALL_TIMEOUT_MS } = {}
) {
  const controller = new AbortController();
  let timer = null;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve({ ok: false, timedOut: true });
    }, timeoutMs);
  });

  const request = Promise.resolve()
    .then(() =>
      fetchImpl("/api/queue/updateCall", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, isCalled: true }),
        signal: controller.signal,
      })
    )
    .then(
      (response) => ({ ok: response.ok, status: response.status }),
      (error) => ({ ok: false, error })
    );

  try {
    return await Promise.race([request, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
