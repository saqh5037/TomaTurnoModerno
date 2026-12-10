/**
 * Regression tests for announcement cancellation (review finding R3-cleanup-el-audio).
 *
 * Bug scenario: when a call ended early (calls paused, safety dismiss, watchdog
 * or unmount) the ElevenLabs audio element kept playing the patient's name over
 * whatever came next, and a cancelled announcement could still start playback
 * once its fetch resolved.
 */
import { speakAndWait } from "../components/queue-v2/hooks/useTtsEngine";

class FakeAudio {
  constructor(src) {
    this.src = src;
    this.playCalls = 0;
    this.paused = true;
    FakeAudio.instances.push(this);
  }

  play() {
    this.playCalls += 1;
    this.paused = false;
    return Promise.resolve();
  }

  pause() {
    this.paused = true;
    if (typeof this.onpause === "function") this.onpause();
  }
}
FakeAudio.instances = [];

const okResponse = () =>
  Promise.resolve({
    ok: true,
    json: () => Promise.resolve({ success: true, data: { audio: "AAAA", alignment: null } }),
  });

describe("speakAndWait cancellation", () => {
  beforeEach(() => {
    FakeAudio.instances = [];
    global.Audio = FakeAudio;
    global.fetch = jest.fn(okResponse);
  });

  afterEach(() => {
    delete global.Audio;
    delete global.fetch;
  });

  test("does not start playback when cancelled while the audio was being fetched", async () => {
    const onStart = jest.fn();

    const result = await speakAndWait("Paciente demo", { onStart, isCancelled: () => true });

    expect(result.cancelled).toBe(true);
    expect(onStart).not.toHaveBeenCalled();
    expect(FakeAudio.instances).toHaveLength(1);
    expect(FakeAudio.instances[0].playCalls).toBe(0);
  });

  test("pausing the announcement audio resolves the wait immediately", async () => {
    let started = null;
    const pending = speakAndWait("Paciente demo", {
      onStart: (source) => {
        started = source;
      },
      isCancelled: () => false,
    });

    // Let the fetch resolve and playback begin.
    await new Promise((resolve) => setImmediate(resolve));
    expect(started.audio.playCalls).toBe(1);

    // Cleanup path: the announcer pauses the element it received in onStart.
    started.audio.pause();

    const result = await pending;
    expect(result.engine).toBe("elevenlabs");
    expect(started.audio.paused).toBe(true);
  });
});
