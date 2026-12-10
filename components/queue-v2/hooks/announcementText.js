/** Longest text accepted by /api/tts/announce (MAX_TEXT_LENGTH in the route). */
export const MAX_TTS_TEXT_LENGTH = 300;

const clean = (value) =>
  String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");

const compose = (name, cubicle) =>
  cubicle
    ? `Atención, paciente ${name}, favor de dirigirse al cubículo número ${cubicle}... Repito... paciente ${name}, cubículo número ${cubicle}.`
    : `Atención, paciente ${name}... Repito... paciente ${name}.`;

/**
 * Spoken announcement for a call.
 *
 * - A missing cubicle is never spoken as a made-up one ("uno"); the cubicle
 *   clause is left out, matching the "-" shown on screen.
 * - The patient name is shortened so the whole text fits the TTS route limit;
 *   the screen still shows the full name.
 *
 * @param {{patientName?: string, cubicleName?: string|number}} call
 * @returns {string}
 */
export function buildAnnouncementText(call) {
  const cubicle = clean(call?.cubicleName);
  let name = clean(call?.patientName);

  const room = Math.floor((MAX_TTS_TEXT_LENGTH - compose("", cubicle).length) / 2);
  if (name.length > room) name = name.slice(0, Math.max(room, 0)).trimEnd();

  return compose(name, cubicle).slice(0, MAX_TTS_TEXT_LENGTH);
}
