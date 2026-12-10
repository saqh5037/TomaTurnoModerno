/**
 * seed-tts.js — Pre-warm TTS cache with fixed phrases + cubicle numbers.
 *
 * Run manually AFTER the dev server is up and ELEVENLABS_API_KEY is configured:
 *   node scripts/seed-tts.js
 *
 * Cost note: ElevenLabs eleven_multilingual_v2 costs ~$0.30 / 1000 chars.
 * This script generates ~30 phrases × ~80 chars avg = ~2400 chars ≈ $0.0007 total.
 *
 * The script skips gracefully when the API responds 503 (no key or service down).
 */

const BASE_URL = "http://127.0.0.1:3005/api/tts/announce";

/** Fixed phrase fragments used in every announcement. */
const FIXED_PHRASES = [
  "Atención, paciente",
  "favor de dirigirse al cubículo número",
  "Repito",
];

/** Cubicle names spoken in announcements (1-10). */
const CUBICLE_NAMES = ["uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"];

/**
 * Build all announcement texts for a given patient name and cubicle name.
 * Matches the template in useCallAnnouncer.js exactly.
 */
function buildAnnouncementText(patientName, cubicleName) {
  return `Atención, paciente ${patientName}, favor de dirigirse al cubículo número ${cubicleName}... Repito... paciente ${patientName}, cubículo número ${cubicleName}.`;
}

/** Example patient names to pre-seed with their cubicle combos. */
const EXAMPLE_NAMES = ["García López", "Martínez Hernández", "Rodríguez Pérez"];

async function seedPhrase(text) {
  try {
    const res = await fetch(BASE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });

    if (res.status === 503) {
      console.warn(`  [SKIP] 503 — TTS service unavailable (no API key?): "${text.slice(0, 60)}..."`);
      return "skip";
    }

    if (!res.ok) {
      console.error(`  [ERROR] HTTP ${res.status} for: "${text.slice(0, 60)}..."`);
      return "error";
    }

    const json = await res.json();
    const cacheStatus = json.data?.cache ?? "?";
    console.log(`  [OK] cache=${cacheStatus}: "${text.slice(0, 70)}..."`);
    return "ok";
  } catch (err) {
    console.error(`  [ERROR] Network error: ${err.message}`);
    return "error";
  }
}

async function main() {
  console.log("TTS Cache Seeder");
  console.log("================");
  console.log(`Target: ${BASE_URL}`);
  console.log("");
  console.log("COST NOTE: eleven_multilingual_v2 ≈ $0.30/1000 chars. This script generates ~2400 chars ≈ $0.0007 total.\n");

  const phrases = [];

  // Fixed fragments
  for (const phrase of FIXED_PHRASES) {
    phrases.push(phrase);
  }

  // Cubicle number words on their own
  for (const name of CUBICLE_NAMES) {
    phrases.push(name);
  }

  // Full announcement combos: example names × cubicles 1-10
  for (const patient of EXAMPLE_NAMES) {
    for (const cubicle of CUBICLE_NAMES) {
      phrases.push(buildAnnouncementText(patient, cubicle));
    }
  }

  console.log(`Total phrases to seed: ${phrases.length}\n`);

  const results = { ok: 0, skip: 0, error: 0 };
  let firstSkip = false;

  for (const phrase of phrases) {
    const outcome = await seedPhrase(phrase);
    results[outcome]++;

    if (outcome === "skip" && !firstSkip) {
      firstSkip = true;
      console.warn("\n[ABORTED] Server returned 503 — no API key configured or service is down.");
      console.warn("Set ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID in .env.local and restart the server.\n");
      break;
    }

    // Brief pause to avoid hammering the server
    await new Promise((r) => setTimeout(r, 200));
  }

  console.log("\nResults:");
  console.log(`  OK:    ${results.ok}`);
  console.log(`  Skips: ${results.skip}`);
  console.log(`  Errors: ${results.error}`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
