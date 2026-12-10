/**
 * Regression tests for the announcer finish gate (review finding C1).
 *
 * Bug scenario: the announcement cycle and the safety timers (13s/20s) could
 * both call finishCurrent() for the same patient. Without the gate, the second
 * call would shift() the FIFO queue a second time and silently SKIP the next
 * patient — that patient would never be announced on the hospital TV.
 */
import { createFinishGate } from "../components/queue-v2/hooks/finishGate";

describe("createFinishGate", () => {
  test("allows a finish for the current patient", () => {
    const gate = createFinishGate();
    expect(gate.begin("A", "A")).toBe(true);
  });

  test("rejects when there is no current patient", () => {
    const gate = createFinishGate();
    expect(gate.begin(null, "A")).toBe(false);
    expect(gate.begin(undefined, undefined)).toBe(false);
  });

  test("an id of 0 is a real patient (R3-falsy-id-zero)", () => {
    const gate = createFinishGate();
    expect(gate.begin(0, 0)).toBe(true);
    expect(gate.begin(0, 0)).toBe(false); // in flight
  });

  test("rejects a stale finish: caller targets a patient already promoted", () => {
    const gate = createFinishGate();
    // E1 fired for A, queue promoted to B. The late normal-flow call still
    // targets A — it must be ignored, otherwise B gets finished prematurely.
    expect(gate.begin("B", "A")).toBe(false);
  });

  test("rejects a concurrent double finish of the same patient (double-shift bug)", () => {
    const gate = createFinishGate();
    expect(gate.begin("A", "A")).toBe(true); // 20s safety timer enters
    expect(gate.begin("A", "A")).toBe(false); // normal flow arrives while in flight
  });

  test("allows finishing the next patient after the gate is released", () => {
    const gate = createFinishGate();
    expect(gate.begin("A", "A")).toBe(true);
    gate.end();
    expect(gate.begin("B", "B")).toBe(true);
  });

  test("legacy callers without expectedId still pass the in-flight guard", () => {
    const gate = createFinishGate();
    expect(gate.begin("A", undefined)).toBe(true);
    expect(gate.begin("A", undefined)).toBe(false); // second concurrent call blocked
  });

  test("shouldPromote only when the finished patient is still current", () => {
    const gate = createFinishGate();
    // Normal case: nothing changed during the updateCall await.
    expect(gate.shouldPromote("A", "A")).toBe(true);
    // The 30s watchdog force-cleared the call during the await.
    expect(gate.shouldPromote(null, "A")).toBe(false);
    // Some other path already promoted to B.
    expect(gate.shouldPromote("B", "A")).toBe(false);
  });

  test("full race replay: E1 finishes A, late cycle call cannot double-shift", () => {
    const gate = createFinishGate();
    const queue = ["B", "C"];
    let current = "A";

    const finish = (expectedId) => {
      if (!gate.begin(current, expectedId)) return "blocked";
      const finished = current;
      // (updateCall await happens here in the real hook)
      if (gate.shouldPromote(current, finished)) {
        current = queue.shift() ?? null; // promoteNext
      }
      gate.end();
      return "finished";
    };

    expect(finish("A")).toBe("finished"); // E1 safety dismiss wins
    expect(current).toBe("B");
    expect(finish("A")).toBe("blocked"); // late announcement-cycle call for A
    expect(current).toBe("B"); // B was NOT skipped
    expect(queue).toEqual(["C"]);
  });
});
