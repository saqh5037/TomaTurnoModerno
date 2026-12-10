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

  test("idle with a queued patient promotes the queue and enqueues only new turns", () => {
    // Previously this started turn 1 ahead of the already-queued turn 2 (FIFO
    // break); with the queued id repeated it started a duplicate (R3).
    const turns = [patient(1), patient(2), patient(3)];
    const state = { currentCallId: null, isCalling: false, queueIds: [2] };

    expect(planIngest(state, turns, false)).toEqual({
      action: "promote",
      enqueue: [turns[0], turns[2]],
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

  describe("R3-falsy-id-zero: an id of 0 is a real id", () => {
    test("does not re-enqueue the active patient whose id is 0", () => {
      const state = { currentCallId: 0, isCalling: true, queueIds: [] };
      expect(planIngest(state, [patient(0)], false)).toEqual({ action: "none" });
    });

    test("does not treat a current call with id 0 as idle", () => {
      const state = { currentCallId: 0, isCalling: false, queueIds: [] };
      expect(planIngest(state, [patient(0), patient(1)], false)).toEqual({
        action: "enqueue",
        enqueue: [patient(1)],
      });
    });

    test("does not enqueue a queued patient whose id is 0", () => {
      const state = { currentCallId: 1, isCalling: true, queueIds: [0] };
      expect(planIngest(state, [patient(0)], false)).toEqual({ action: "none" });
    });
  });

  describe("R3-start-not-deduped: the started call is never a queued patient", () => {
    test("idle with a waiting queue promotes the queue head instead of starting a duplicate", () => {
      const state = { currentCallId: null, isCalling: false, queueIds: [1] };
      expect(planIngest(state, [patient(1), patient(2)], false)).toEqual({
        action: "promote",
        enqueue: [patient(2)],
      });
    });

    test("idle with a waiting queue and nothing new still promotes (queue never stalls)", () => {
      const state = { currentCallId: null, isCalling: false, queueIds: [1] };
      expect(planIngest(state, [patient(1)], false)).toEqual({ action: "promote", enqueue: [] });
    });
  });

  describe("R3-intra-batch-dupes: one poll batch with the same patient twice", () => {
    test("starts once and enqueues each other patient once", () => {
      const turns = [patient(1), patient(1), patient(2), patient(2)];
      expect(planIngest(idle, turns, false)).toEqual({
        action: "start",
        start: turns[0],
        enqueue: [turns[2]],
      });
    });

    test("enqueues a duplicated addition once while a call is active", () => {
      const state = { currentCallId: 5, isCalling: true, queueIds: [] };
      expect(planIngest(state, [patient(2), patient(2)], false)).toEqual({
        action: "enqueue",
        enqueue: [patient(2)],
      });
    });
  });

  describe("R3-stale-poll-reannounce: a stale poll lists a patient just finished", () => {
    const finished = { id: 1, callCount: 0, patientName: "Patient 1" };

    test("does not start the finished call again from a stale or out-of-order poll", () => {
      const state = { ...idle, finishedKeys: ["1:0"] };
      expect(planIngest(state, [finished], false)).toEqual({ action: "none" });
    });

    test("does not enqueue the finished call behind the next one", () => {
      const state = { currentCallId: 2, isCalling: true, queueIds: [], finishedKeys: ["1:0"] };
      expect(planIngest(state, [finished, patient(3)], false)).toEqual({
        action: "enqueue",
        enqueue: [patient(3)],
      });
    });

    test("announces a real repeat call (the server call count moved on)", () => {
      const repeat = { ...finished, callCount: 1 };
      const state = { ...idle, finishedKeys: ["1:0"] };
      expect(planIngest(state, [repeat], false)).toEqual({
        action: "start",
        start: repeat,
        enqueue: [],
      });
    });
  });

  test("ignores turns without an id", () => {
    expect(planIngest(idle, [{ patientName: "No id" }, null], false)).toEqual({ action: "none" });
  });
});
