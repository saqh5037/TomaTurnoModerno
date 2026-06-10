/**
 * visemeMap — Spanish grapheme → Oculus viseme mapping.
 *
 * Spanish orthography is nearly phonetic, so a per-character map gets us most
 * of the way to plausible mouth shapes. A few context-sensitive cases need the
 * neighbouring characters (digraphs ch/ll/rr, the soft/hard split of c and g),
 * which is why the public helper takes prev/next chars.
 *
 * Output names match the GLB morph targets (Oculus/RPM viseme set):
 *   viseme_sil, viseme_PP, viseme_FF, viseme_TH, viseme_DD, viseme_kk,
 *   viseme_CH, viseme_SS, viseme_nn, viseme_RR,
 *   viseme_aa, viseme_E, viseme_I, viseme_O, viseme_U
 *
 * The lip-sync driver consumes `graphemeToViseme` per active character.
 */

export const VISEME_NAMES = [
  "viseme_sil",
  "viseme_PP",
  "viseme_FF",
  "viseme_TH",
  "viseme_DD",
  "viseme_kk",
  "viseme_CH",
  "viseme_SS",
  "viseme_nn",
  "viseme_RR",
  "viseme_aa",
  "viseme_E",
  "viseme_I",
  "viseme_O",
  "viseme_U",
];

/** Vowels that open the jaw — the driver adds extra jawOpen for these. */
export const OPEN_VOWELS = new Set(["viseme_aa", "viseme_E", "viseme_O"]);

// Accent / diacritic folding so "á" articulates like "a", "ü" like "u", etc.
const ACCENT_FOLD = {
  á: "a",
  à: "a",
  ä: "a",
  â: "a",
  é: "e",
  è: "e",
  ë: "e",
  ê: "e",
  í: "i",
  ì: "i",
  ï: "i",
  î: "i",
  ó: "o",
  ò: "o",
  ö: "o",
  ô: "o",
  ú: "u",
  ù: "u",
  û: "u",
  ü: "u",
};

const VOWELS = new Set(["a", "e", "i", "o", "u"]);

/** Fold accents and lowercase a single character. Non-letters pass through. */
function normalizeChar(ch) {
  if (!ch) return "";
  const lower = ch.toLowerCase();
  return ACCENT_FOLD[lower] || lower;
}

/**
 * Map a single Spanish grapheme to an Oculus viseme.
 *
 * @param {string} char     The current character.
 * @param {string} [nextChar] The following character (for c+e/i, g+e/i, digraph context).
 * @param {string} [prevChar] The preceding character (to swallow the 2nd half of ch/ll/rr).
 * @returns {string|null}    A viseme name, or `null` for silent characters (h, and the
 *                           second half of a digraph already emitted by its first letter).
 */
export function graphemeToViseme(char, nextChar, prevChar) {
  const c = normalizeChar(char);
  const next = normalizeChar(nextChar);
  const prev = normalizeChar(prevChar);

  // Empty / silence
  if (c === "") return "viseme_sil";

  // ── Digraph tails: the first letter already emitted the digraph viseme,
  //    so the second letter is consumed (returns null = skip). ──────────────
  if (c === "h" && prev === "c") return null; // 'h' of "ch"
  if (c === "l" && prev === "l") return null; // 2nd 'l' of "ll"
  if (c === "r" && prev === "r") return null; // 2nd 'r' of "rr"

  // ── Vowels ────────────────────────────────────────────────────────────────
  if (c === "a") return "viseme_aa";
  if (c === "e") return "viseme_E";
  if (c === "o") return "viseme_O";
  if (c === "u" || c === "w") return "viseme_U"; // w is rare, behaves like /u/
  if (c === "i") return "viseme_I";

  // 'y' is a vowel /i/ at word edges and a glide elsewhere — close enough to /i/.
  if (c === "y") return "viseme_I";

  // ── Consonant digraphs (leading letter emits the digraph viseme) ──────────
  if (c === "c" && next === "h") return "viseme_CH"; // "ch"
  if (c === "l" && next === "l") return "viseme_I"; // "ll" ≈ /ʝ/ → palatal, near /i/
  if (c === "r" && next === "r") return "viseme_RR"; // "rr"

  // ── Bilabials / labiodentals ──────────────────────────────────────────────
  if (c === "p" || c === "b" || c === "m") return "viseme_PP";
  if (c === "f" || c === "v") return "viseme_FF";

  // ── Dentals / alveolars ───────────────────────────────────────────────────
  if (c === "d" || c === "t") return "viseme_DD";
  if (c === "l") return "viseme_DD"; // lateral ≈ dental place

  // ── Soft vs hard c / g (context dependent) ────────────────────────────────
  if (c === "c") {
    // c + e/i → /s/ (seseo), c + a/o/u → /k/
    if (next === "e" || next === "i") return "viseme_SS";
    return "viseme_kk";
  }
  if (c === "g") {
    // g + e/i → velar fricative /x/, g + a/o/u → /g/ (both velar → kk shape)
    return "viseme_kk";
  }
  if (c === "q" || c === "k") return "viseme_kk";
  if (c === "j") return "viseme_kk"; // /x/ velar

  // ── Sibilants ─────────────────────────────────────────────────────────────
  if (c === "s" || c === "z" || c === "x") return "viseme_SS";

  // ── Nasals ────────────────────────────────────────────────────────────────
  if (c === "n" || c === "ñ") return "viseme_nn";

  // ── Rhotics ───────────────────────────────────────────────────────────────
  if (c === "r") return "viseme_RR";

  // ── Glide / silent ────────────────────────────────────────────────────────
  if (c === "h") return null; // silent in Spanish

  // Everything else (spaces, punctuation, digits) → silence
  return "viseme_sil";
}

/**
 * Pre-compute a viseme sequence from a full announcement string.
 * Used by the browser-TTS path (no per-char alignment available).
 * Silent chars (h, digraph tails) are skipped; runs of silence collapse.
 *
 * @param {string} text
 * @returns {string[]} ordered viseme names
 */
export function textToVisemeSequence(text) {
  if (!text) return [];
  const seq = [];
  for (let i = 0; i < text.length; i++) {
    const v = graphemeToViseme(text[i], text[i + 1], text[i - 1]);
    if (v === null) continue; // digraph tail / silent h
    // Collapse consecutive silences so the mouth rests rather than flapping shut.
    if (v === "viseme_sil" && seq[seq.length - 1] === "viseme_sil") continue;
    seq.push(v);
  }
  return seq;
}

export { VOWELS };
