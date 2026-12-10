/**
 * Regression tests for R3-stale-poll-reannounce / R4-out-of-order-poll-reannounce:
 * a poll that left before updateCall was committed (or that resolved after a
 * newer one) still lists the patient just finished, and the idle announcer
 * started that patient again.
 */
import {
  announcementKey,
  createRecentFinishes,
} from "../components/queue-v2/hooks/recentFinishes";

describe("announcementKey", () => {
  test("combines the id and the server call count", () => {
    expect(announcementKey({ id: 4, callCount: 2 })).toBe("4:2");
    expect(announcementKey({ id: 0, callCount: 0 })).toBe("0:0");
    expect(announcementKey({ id: 4 })).toBe("4:");
  });

  test("has no key without an id", () => {
    expect(announcementKey(null)).toBeNull();
    expect(announcementKey({ patientName: "x" })).toBeNull();
  });
});

describe("createRecentFinishes", () => {
  test("remembers a finished call until the TTL elapses", () => {
    const recent = createRecentFinishes({ ttlMs: 1000 });
    recent.mark({ id: 4, callCount: 2 }, 0);

    expect(recent.keys(999)).toEqual(["4:2"]);
    expect(recent.keys(1000)).toEqual([]);
  });

  test("marking again extends the window", () => {
    const recent = createRecentFinishes({ ttlMs: 1000 });
    recent.mark({ id: 4, callCount: 2 }, 0);
    recent.mark({ id: 4, callCount: 2 }, 800);

    expect(recent.keys(1500)).toEqual(["4:2"]);
  });

  test("ignores calls without an id", () => {
    const recent = createRecentFinishes({ ttlMs: 1000 });
    recent.mark(null, 0);
    expect(recent.keys(0)).toEqual([]);
  });
});
