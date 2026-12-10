/**
 * Regression tests for the spoken announcement text.
 *
 * R2-default-cubicle-uno: with no cubicle name the voice said "cubículo uno"
 * while the screen showed "-", sending the patient to the wrong cubicle.
 * R3-tts-length-backoff: a long patient name pushed the text over the 300
 * characters accepted by /api/tts/announce.
 */
import {
  buildAnnouncementText,
  MAX_TTS_TEXT_LENGTH,
} from "../components/queue-v2/hooks/announcementText";

describe("buildAnnouncementText", () => {
  test("keeps the current wording when the cubicle is known", () => {
    expect(buildAnnouncementText({ patientName: "Ana Pérez", cubicleName: "3" })).toBe(
      "Atención, paciente Ana Pérez, favor de dirigirse al cubículo número 3... Repito... paciente Ana Pérez, cubículo número 3."
    );
  });

  test.each([undefined, null, "", "   "])(
    "never names a cubicle that is missing (%p)",
    (cubicleName) => {
      const text = buildAnnouncementText({ patientName: "Ana Pérez", cubicleName });
      expect(text).not.toMatch(/uno/);
      expect(text).not.toMatch(/cubículo/);
      expect(text).toBe("Atención, paciente Ana Pérez... Repito... paciente Ana Pérez.");
    }
  );

  test("fits the TTS route limit with a very long patient name", () => {
    const longName = "María Guadalupe ".repeat(20).trim();
    const text = buildAnnouncementText({ patientName: longName, cubicleName: "12" });

    expect(MAX_TTS_TEXT_LENGTH).toBe(300);
    expect(text.length).toBeLessThanOrEqual(MAX_TTS_TEXT_LENGTH);
    expect(text).toMatch(/^Atención, paciente María Guadalupe/);
    expect(text).toMatch(/cubículo número 12\.$/);
  });

  test("collapses whitespace in the patient name", () => {
    expect(buildAnnouncementText({ patientName: "  Ana   Pérez ", cubicleName: "3" })).toMatch(
      /^Atención, paciente Ana Pérez, favor/
    );
  });
});
