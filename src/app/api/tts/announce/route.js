import { createHash } from "crypto";
import { promises as fs } from "fs";
import path from "path";

const CACHE_DIR = path.join(process.cwd(), "tts-cache");
const MAX_TEXT_LENGTH = 300;
const ELEVENLABS_TIMEOUT_MS = 8000;
// Cap the cache so a public route cannot fill the disk (review finding C2).
// Each entry is a .mp3.b64 + .json pair; 600 entries ≈ 150MB worst case.
const MAX_CACHE_ENTRIES = 600;
const EVICT_BATCH = 50;

/** Ensure the cache directory exists (lazy, once per cold start). */
let cacheDirReady = false;
async function ensureCacheDir() {
  if (cacheDirReady) return;
  await fs.mkdir(CACHE_DIR, { recursive: true });
  cacheDirReady = true;
}

/** Normalize text for stable cache keys: trim, collapse whitespace, lowercase. */
function normalizeText(text) {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

function textHash(normalized) {
  return createHash("sha256").update(normalized).digest("hex");
}

/** Read a cached entry. Returns { audio, alignment } or null. */
async function readCache(hash) {
  try {
    const [audioB64, alignmentRaw] = await Promise.all([
      fs.readFile(path.join(CACHE_DIR, `${hash}.mp3.b64`), "utf8"),
      fs.readFile(path.join(CACHE_DIR, `${hash}.json`), "utf8"),
    ]);
    return { audio: audioB64.trim(), alignment: JSON.parse(alignmentRaw) };
  } catch {
    return null;
  }
}

/**
 * Evict the oldest cache entries (by mtime) when the cap is exceeded, so the
 * cache stays bounded even under adversarial traffic on this public route.
 */
async function evictIfNeeded() {
  const files = await fs.readdir(CACHE_DIR);
  const entries = files.filter((f) => f.endsWith(".mp3.b64"));
  if (entries.length < MAX_CACHE_ENTRIES) return;

  const stats = await Promise.all(
    entries.map(async (f) => {
      try {
        const st = await fs.stat(path.join(CACHE_DIR, f));
        return { f, mtime: st.mtimeMs };
      } catch {
        return null;
      }
    })
  );
  const oldest = stats
    .filter(Boolean)
    .sort((a, b) => a.mtime - b.mtime)
    .slice(0, EVICT_BATCH);

  await Promise.all(
    oldest.flatMap(({ f }) => {
      const hash = f.replace(/\.mp3\.b64$/, "");
      return [
        fs.unlink(path.join(CACHE_DIR, f)).catch(() => {}),
        fs.unlink(path.join(CACHE_DIR, `${hash}.json`)).catch(() => {}),
      ];
    })
  );
}

/** Persist audio (base64 string) + alignment JSON to cache. Fire-and-forget safe. */
async function writeCache(hash, audioB64, alignment) {
  try {
    await evictIfNeeded();
    const meta = { ...alignment, cached_at: new Date().toISOString() };
    await Promise.all([
      fs.writeFile(path.join(CACHE_DIR, `${hash}.mp3.b64`), audioB64, "utf8"),
      fs.writeFile(path.join(CACHE_DIR, `${hash}.json`), JSON.stringify(meta), "utf8"),
    ]);
  } catch (err) {
    console.error("[TTS] Cache write error:", err);
  }
}

export async function POST(request) {
  // --- Parse + validate body (always, regardless of config) ---
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ success: false, error: "invalid-json" }, { status: 400 });
  }

  const { text } = body ?? {};

  if (typeof text !== "string" || text.trim().length === 0) {
    return Response.json(
      { success: false, error: "text is required" },
      { status: 400 }
    );
  }

  if (text.length > MAX_TEXT_LENGTH) {
    return Response.json(
      {
        success: false,
        error: `text exceeds max length of ${MAX_TEXT_LENGTH} characters`,
      },
      { status: 400 }
    );
  }

  // --- Validate env vars ---
  const apiKey = process.env.ELEVENLABS_API_KEY;
  const voiceId = process.env.ELEVENLABS_VOICE_ID;

  if (!apiKey || !voiceId) {
    return Response.json(
      { success: false, error: "tts-unavailable" },
      { status: 503 }
    );
  }

  // --- Cache lookup ---
  await ensureCacheDir();
  const normalized = normalizeText(text);
  const hash = textHash(normalized);

  const cached = await readCache(hash);
  if (cached) {
    return Response.json({
      success: true,
      data: { audio: cached.audio, alignment: cached.alignment, cache: "hit" },
    });
  }

  // --- Call ElevenLabs ---
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), ELEVENLABS_TIMEOUT_MS);

  try {
    const elRes = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/with-timestamps`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text,
          model_id: "eleven_multilingual_v2",
          output_format: "mp3_44100_128",
        }),
        signal: controller.signal,
      }
    );

    clearTimeout(timeoutId);

    if (!elRes.ok) {
      console.error("[TTS] ElevenLabs error:", elRes.status, await elRes.text());
      return Response.json(
        { success: false, error: "tts-unavailable" },
        { status: 503 }
      );
    }

    const payload = await elRes.json();

    /**
     * ElevenLabs with-timestamps response shape:
     * {
     *   audio_base64: string,
     *   alignment: {
     *     characters: string[],
     *     character_start_times_seconds: number[],
     *     character_end_times_seconds: number[]
     *   },
     *   normalized_alignment: { ... }   // same shape
     * }
     */
    const audioB64 = payload.audio_base64;
    const alignment = payload.alignment ?? {};

    // A 200 with empty audio (quota exhausted, API change) must not be cached
    // nor reported as success — the client needs the 503 to fall back.
    if (typeof audioB64 !== "string" || audioB64.length === 0) {
      console.error("[TTS] ElevenLabs returned empty audio_base64");
      return Response.json(
        { success: false, error: "tts-unavailable" },
        { status: 503 }
      );
    }

    // Persist to cache (non-blocking path on failure)
    writeCache(hash, audioB64, alignment).catch(() => {});

    return Response.json({
      success: true,
      data: { audio: audioB64, alignment, cache: "miss" },
    });
  } catch (err) {
    clearTimeout(timeoutId);
    const isTimeout = err.name === "AbortError";
    console.error(`[TTS] ElevenLabs ${isTimeout ? "timeout" : "fetch error"}:`, err.message);
    return Response.json(
      { success: false, error: "tts-unavailable" },
      { status: 503 }
    );
  }
}

export async function GET() {
  return Response.json({ success: false, error: "Method Not Allowed" }, { status: 405 });
}
