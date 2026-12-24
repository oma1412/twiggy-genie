import { Problem } from "./commerce.js";

const TYPES = new Map([
  ["audio/webm", "webm"],
  ["audio/ogg", "ogg"],
  ["audio/mp4", "m4a"],
  ["audio/wav", "wav"],
  ["audio/mpeg", "mp3"],
]);
export const MAX_AUDIO_BYTES = 2 * 1024 * 1024;

export type Transcriber = (audio: Buffer, mime: string) => Promise<string>;

export async function transcribeAudio(
  audio: Buffer,
  mime: string,
  request: typeof fetch = fetch,
): Promise<string> {
  const ext = TYPES.get(mime);
  if (!ext) throw new Problem(415, "Unsupported recording format");
  if (!Buffer.isBuffer(audio) || !audio.length || audio.length > MAX_AUDIO_BYTES)
    throw new Problem(400, "Record a short message, then try again");
  const key = process.env.LLM_API_KEY;
  const base = process.env.LLM_BASE_URL?.replace(/\/$/, "");
  if (!key || base !== "https://api.groq.com/openai/v1")
    throw new Problem(503, "Groq transcription is not configured. You can still type.");
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(audio)], { type: mime }), "voice." + ext);
  form.append("model", "whisper-large-v3-turbo");
  form.append("response_format", "json");
  form.append("temperature", "0");
  let response: Response;
  try {
    response = await request(base + "/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: "Bearer " + key },
      body: form,
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new Problem(503, "Speech service could not be reached. Try again or type.");
  }
  if (response.status === 429)
    throw new Problem(429, "Speech quota reached. Try later or type.");
  if (!response.ok)
    throw new Problem(502, "Speech service could not transcribe this recording.");
  const result = await response.json().catch(() => null);
  const text = typeof result?.text === "string" ? result.text.trim().slice(0, 4000) : "";
  if (!text) throw new Problem(422, "No speech recognized. Try again or type.");
  return text;
}
