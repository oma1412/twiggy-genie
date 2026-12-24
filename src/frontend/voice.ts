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
