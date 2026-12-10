/**
 * Regression tests for R3-tts-length-backoff: a 4xx caused by one request's
 * input (e.g. a text over the length limit) set the shared 60 s ElevenLabs
 * backoff, so every following patient fell back to the browser voice.
 * Outages (5xx, 429, network errors) must still back off.
 */
const response = (status) => () =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve({ success: false }),
  });

// The backoff timestamp is module state: load a fresh module per test.
function loadEngine() {
  let engine;
  jest.isolateModules(() => {
    engine = require("../components/queue-v2/hooks/useTtsEngine");
  });
  return engine;
}

describe("ElevenLabs backoff", () => {
  afterEach(() => {
    delete global.fetch;
  });

  test("a 400 for one text does not block the next announcement", async () => {
    const { speakAndWait } = loadEngine();
    global.fetch = jest.fn(response(400));

    await speakAndWait("Texto demasiado largo");
    await speakAndWait("Paciente siguiente");

    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  test.each([503, 500, 429])("a %i still backs off", async (status) => {
    const { speakAndWait } = loadEngine();
    global.fetch = jest.fn(response(status));

    await speakAndWait("Paciente uno");
    await speakAndWait("Paciente dos");

    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  test("a network error still backs off", async () => {
    const { speakAndWait } = loadEngine();
    global.fetch = jest.fn(() => Promise.reject(new Error("offline")));

    await speakAndWait("Paciente uno");
    await speakAndWait("Paciente dos");

    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});
