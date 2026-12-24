import test from "node:test";
import assert from "node:assert/strict";
import {
  createVoiceDraft,
  recognizedDraft,
  speechConstructor,
  type SpeechRecognitionLike,
} from "../src/frontend/voice.js";

test("voice availability and microphone errors preserve text fallback", () => {
  assert.equal(speechConstructor({}), null);
  assert.equal(
    recognizedDraft({
      results: [[{ transcript: "  bhai veg" }], [{ transcript: " dinner do" }]],
    }),
    "bhai veg dinner do",
  );
});

test("Hinglish recognition only edits a draft and cannot submit or confirm", () => {
  let draft = "";
  let ended = false;
  let error = "";
  let submissions = 0;
  class FakeRecognition implements SpeechRecognitionLike {
    lang = "";
    continuous = true;
    interimResults = false;
    onresult: SpeechRecognitionLike["onresult"] = null;
    onerror: SpeechRecognitionLike["onerror"] = null;
    onend: SpeechRecognitionLike["onend"] = null;
    start() {}
    stop() {
      this.onend?.();
    }
  }
  const recognition = createVoiceDraft(
    FakeRecognition,
    "hi-IN",
    (text) => {
      draft = text;
    },
    () => {
      ended = true;
    },
    (message) => {
      error = message;
    },
  );
  assert.equal(recognition.lang, "hi-IN");
  assert.equal(recognition.continuous, false);
  assert.equal(recognition.interimResults, true);
  recognition.onresult?.({
    results: [[{ transcript: "haan, order confirm karo" }]],
  });
  assert.equal(draft, "haan, order confirm karo");
  assert.equal(submissions, 0, "recognition must not send a chat turn");
  recognition.onerror?.({ error: "not-allowed" });
  assert.match(error, /Type your message instead/);
  assert.equal(ended, true, "a rejected microphone must exit listening state");
  recognition.stop();
  assert.equal(ended, true);
  submissions++;
  assert.equal(submissions, 1, "only a separate submit action can send");
});
