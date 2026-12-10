/**
 * Regression tests for R4 "updateCall has no timeout": a hung PUT kept the
 * finish gate in flight, so the call stayed on screen until the 50 s watchdog.
 */
import { putUpdateCall } from "../components/queue-v2/hooks/updateCall";

const PENDING = "still pending";
const within = (promise, ms) =>
  Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(PENDING), ms))]);

describe("putUpdateCall", () => {
  test("sends the call id with isCalled=true and reports success", async () => {
    const fetchImpl = jest.fn(() => Promise.resolve({ ok: true, status: 200 }));

    await expect(putUpdateCall(7, { fetchImpl })).resolves.toEqual({ ok: true, status: 200 });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("/api/queue/updateCall");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ id: 7, isCalled: true });
  });

  test("reports a server error without throwing", async () => {
    const fetchImpl = jest.fn(() => Promise.resolve({ ok: false, status: 500 }));
    await expect(putUpdateCall(7, { fetchImpl })).resolves.toEqual({ ok: false, status: 500 });
  });

  test("aborts a hung request after the timeout", async () => {
    let aborted = false;
    const fetchImpl = jest.fn(
      (url, { signal }) =>
        new Promise((resolve, reject) => {
          signal?.addEventListener("abort", () => {
            aborted = true;
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          });
        })
    );

    const result = await within(putUpdateCall(7, { fetchImpl, timeoutMs: 20 }), 500);

    expect(result).not.toBe(PENDING);
    expect(result.ok).toBe(false);
    expect(aborted).toBe(true);
  });

  test("resolves even when the request ignores the abort signal", async () => {
    const fetchImpl = jest.fn(() => new Promise(() => {}));
    const result = await within(putUpdateCall(7, { fetchImpl, timeoutMs: 20 }), 500);

    expect(result).not.toBe(PENDING);
    expect(result).toEqual(expect.objectContaining({ ok: false, timedOut: true }));
  });
});
