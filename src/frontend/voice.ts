export type SpeechResultEvent = {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
};
export type SpeechErrorEvent = { error?: string };
export type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};
export type SpeechConstructor = new () => SpeechRecognitionLike;

export function speechConstructor(scope: {
  SpeechRecognition?: SpeechConstructor;
  webkitSpeechRecognition?: SpeechConstructor;
}): SpeechConstructor | null {
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export function recognizedDraft(event: SpeechResultEvent): string {
  return Array.from(event.results)
    .map((result) => result[0]?.transcript ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 4000);
}

export function voiceErrorMessage(error?: string): string {
  if (error === "not-allowed" || error === "service-not-allowed")
    return "Microphone access was not allowed. Type your message instead.";
  if (error === "no-speech")
    return "No speech was heard. Try again or type your message.";
  return "Speech recognition is unavailable. Type your message instead.";
}

export function createVoiceDraft(
  Constructor: SpeechConstructor,
  language: "hi-IN" | "en-IN",
  onDraft: (text: string) => void,
  onEnd: () => void,
  onError: (message: string) => void,
): SpeechRecognitionLike {
  const recognition = new Constructor();
  recognition.lang = language;
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.onresult = (event) => onDraft(recognizedDraft(event));
  recognition.onerror = (event) => {
    onError(voiceErrorMessage(event.error));
    onEnd();
  };
  recognition.onend = onEnd;
  return recognition;
}

export type VoiceRecording = { stop: () => void; cancel: () => void };
export type VoiceSignal = "waiting" | "quiet" | "heard" | "unavailable";

// Inspect input locally while the user is recording; never connect to speakers
// or keep any audio samples after the signal check.
export function inputHasSignal(samples: Float32Array): boolean {
  if (!samples.length) return false;
  let total = 0;
  for (const sample of samples) total += sample * sample;
  return Math.sqrt(total / samples.length) >= 0.005;
}

function monitorInput(stream: MediaStream, onSignal: (signal: VoiceSignal) => void) {
  let context: AudioContext | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let measured = 0, audible = 0, previous: VoiceSignal = "waiting";
  const report = (value: VoiceSignal) => {
    if (value !== previous) { previous = value; onSignal(value); }
  };
  const close = () => {
    if (timer) clearInterval(timer);
    if (context && context.state !== "closed") void context.close().catch(() => {});
  };
  try {
    context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    void context.resume().catch(() => report("unavailable"));
    timer = setInterval(() => {
      if (context?.state !== "running") return;
      analyser.getFloatTimeDomainData(samples);
      measured++;
      if (inputHasSignal(samples)) audible++;
      report(audible >= 2 ? "heard" : "quiet");
    }, 100);
  } catch {
    close();
    report("unavailable");
  }
  return { close, silent: () => measured >= 5 && audible < 2 };
}

export function makeRecording(
  stream: MediaStream,
  onRecorded: (blob: Blob) => void,
  onFailure: (message: string) => void,
  onSignal: (signal: VoiceSignal) => void = () => {},
): VoiceRecording {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
  const mimeType = candidates.find((type) => MediaRecorder.isTypeSupported(type));
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  const chunks: Blob[] = [];
  let canceled = false;
  let timer: ReturnType<typeof setTimeout>;
  const monitor = monitorInput(stream, onSignal);
  const release = () => { clearTimeout(timer); monitor.close(); stream.getTracks().forEach((track) => track.stop()); };
  const cancel = () => {
    canceled = true;
    if (recorder.state !== "inactive") recorder.stop();
    release();
  };
  recorder.ondataavailable = (event) => { if (!canceled && event.data.size) chunks.push(event.data); };
  recorder.onerror = () => { cancel(); onFailure("Microphone recording failed. Try again or type."); };
  recorder.onstop = () => {
    release();
    if (!canceled) {
      const audio = new Blob(chunks, { type: recorder.mimeType.split(";")[0] || "audio/webm" });
      if (!audio.size) onFailure("No audio recorded. Try again or type.");
      else if (monitor.silent()) onFailure("No microphone signal detected. Select the built-in microphone or check Windows Sound input.");
      else onRecorded(audio);
    }
    chunks.length = 0;
  };
  try { recorder.start(); }
  catch (err) { release(); throw err; }
  timer = setTimeout(() => { cancel(); onFailure("Recording limit is 15 seconds. Please try a shorter request."); }, 15000);
  return { stop: () => { if (recorder.state !== "inactive") recorder.stop(); }, cancel };
}

export async function transcribeRecording(
  audio: Blob,
  token: string,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<string> {
  if (!audio.size || audio.size > 2 * 1024 * 1024)
    throw new Error("Record a short message and try again.");
  const response = await request("/api/voice/transcribe", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": audio.type || "audio/webm" },
    body: audio,
    signal,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || typeof result?.text !== "string" || !result.text.trim())
    throw new Error(typeof result?.error === "string" ? result.error : "Transcription unavailable. Try again or type.");
  return result.text.trim().slice(0, 4000);
}
