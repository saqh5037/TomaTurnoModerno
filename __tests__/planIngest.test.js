import { planIngest } from "../components/queue-v2/hooks/planIngest";

const patient = (id) => ({ id, patientName: `Patient ${id}` });
const idle = { currentCallId: null, isCalling: false, queueIds: [] };

describe("planIngest", () => {
  test("resets while paused, even with pending turns", () => {
    expect(planIngest(idle, [patient(1)], true)).toEqual({ action: "reset" });
  });

  test("does nothing without turns", () => {
    expect(planIngest(idle, [], false)).toEqual({ action: "none" });
    expect(planIngest(idle, null, false)).toEqual({ action: "none" });
  });

  test("starts the first call when idle", () => {
    const first = patient(1);
    expect(planIngest(idle, [first], false)).toEqual({
      action: "start",
      start: first,
      enqueue: [],
    });
  });

  test("starts the first of several turns and enqueues the rest", () => {
    const turns = [patient(1), patient(2), patient(3)];
    expect(planIngest(idle, turns, false)).toEqual({
      action: "start",
      start: turns[0],
      enqueue: [turns[1], turns[2]],
    });
  });

  test("deduplicates additions against the current call and queue", () => {
    const turns = [patient(1), patient(2), patient(3), patient(4)];
    const state = { currentCallId: 1, isCalling: true, queueIds: [2] };

    expect(planIngest(state, turns, false)).toEqual({
      action: "enqueue",
      enqueue: [turns[2], turns[3]],
    });
  });

  test("filters queued turns from the rest when starting", () => {
    const turns = [patient(1), patient(2), patient(3)];
    const state = { currentCallId: null, isCalling: false, queueIds: [2] };

    expect(planIngest(state, turns, false)).toEqual({
      action: "start",
      start: turns[0],
      enqueue: [turns[2]],
    });
  });

  test("ignores a repeated call for the active patient", () => {
    const state = { currentCallId: 1, isCalling: true, queueIds: [] };
    expect(planIngest(state, [patient(1)], false)).toEqual({ action: "none" });
  });

  test("does not enqueue patients already waiting in the queue", () => {
    const state = { currentCallId: 1, isCalling: true, queueIds: [2, 3] };
    expect(planIngest(state, [patient(2), patient(3)], false)).toEqual({ action: "none" });
  });
});
