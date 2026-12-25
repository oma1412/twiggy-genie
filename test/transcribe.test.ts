
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { Commerce } from "../src/commerce.js";
import { createApp, voiceHourlyLimit } from "../src/server.js";
import { transcribeAudio, MAX_AUDIO_BYTES } from "../src/transcribe.js";
import { transcribeRecording, inputHasSignal, makeRecording } from "../src/frontend/voice.js";

test("voice hourly limit accepts a bounded override and rejects invalid configuration", () => {
  assert.equal(voiceHourlyLimit("30"), 30);
  assert.equal(voiceHourlyLimit("60"), 60);
  for (const invalid of ["0", "-1", "61", "abc", "", "2.5"]) {
    assert.equal(voiceHourlyLimit(invalid), 10);
  }
});

test("Groq transcription uses only the configured provider and returns editable text", async () => {
  const originalKey = process.env.LLM_API_KEY;
  const originalBase = process.env.LLM_BASE_URL;
  try {
    process.env.LLM_API_KEY = "fake-test-key";
    process.env.LLM_BASE_URL = "https://api.groq.com/openai/v1";
    let requests = 0;
    const provider: typeof fetch = async (input, init) => {
      requests++;
      assert.equal(input, "https://api.groq.com/openai/v1/audio/transcriptions");
      assert.equal((init?.headers as Record<string,string>).Authorization, "Bearer fake-test-key");
      assert.equal((init?.body as FormData).get("model"), "whisper-large-v3-turbo");
      assert.ok((init?.body as FormData).get("file") instanceof Blob);
      return Response.json({ text: "mujhe vegetarian food chahiye" });
    };
    assert.equal(await transcribeAudio(Buffer.from([1,2,3]), "audio/webm", provider), "mujhe vegetarian food chahiye");
    await assert.rejects(transcribeAudio(Buffer.from([1]), "text/plain", provider), /Unsupported/);
    await assert.rejects(transcribeAudio(Buffer.alloc(MAX_AUDIO_BYTES + 1), "audio/webm", provider), /short message/);
    process.env.LLM_BASE_URL = "https://example.invalid/v1";
    await assert.rejects(transcribeAudio(Buffer.from([1]), "audio/webm", provider), /not configured/);
    assert.equal(requests, 1);
  } finally {
    if (originalKey === undefined) delete process.env.LLM_API_KEY; else process.env.LLM_API_KEY = originalKey;
    if (originalBase === undefined) delete process.env.LLM_BASE_URL; else process.env.LLM_BASE_URL = originalBase;
  }
});

test("voice HTTP endpoint authenticates and cannot mutate cart or place orders", async () => {
  const commerce = new Commerce(":memory:");
  const { token, user } = commerce.create({ diet: "veg", city: "Bengaluru", allergens: [], budget: 300 });
  let calls = 0;
  const server = createApp(commerce, undefined, async (audio, mime) => {
    calls++;
    assert.equal(mime, "audio/webm");
    assert.deepEqual(audio, Buffer.from([1,2,3]));
    return "yes order confirm";
  }).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const url = "http://127.0.0.1:" + (server.address() as {port:number}).port + "/api/voice/transcribe";
    const send = (auth?: string) => fetch(url, { method: "POST", headers: { "Content-Type": "audio/webm", ...(auth ? { Authorization: "Bearer " + auth } : {}) }, body: new Uint8Array([1,2,3]) });
    assert.equal((await send()).status, 401);
    assert.equal(calls, 0);
    const response = await send(token);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { text: "yes order confirm" });
    assert.equal(calls, 1);
    assert.equal(commerce.cart(user).items.length, 0);
    assert.throws(() => commerce.track(user), /order/i);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test("voice client posts a recording only to transcription endpoint and returns draft", async () => {
  const request: typeof fetch = async (input, init) => {
    assert.equal(input, "/api/voice/transcribe");
    assert.equal(init?.method, "POST");
    assert.equal((init?.headers as Record<string,string>)["Content-Type"], "audio/webm");
    return Response.json({ text: "yes confirm" });
  };
  const draft = await transcribeRecording(new Blob([new Uint8Array([1,2,3])], { type: "audio/webm" }), "fake-token", new AbortController().signal, request);
  assert.equal(draft, "yes confirm");
});

test("voice signal check distinguishes quiet input from a nonzero signal", () => {
  assert.equal(inputHasSignal(new Float32Array(2048)), false);
  assert.equal(inputHasSignal(new Float32Array([0.001, -0.001])), false);
  assert.equal(inputHasSignal(new Float32Array([0.01, -0.01])), true);
});

test("recording stop produces only a local preview, while cancel discards it", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "MediaRecorder");
  let stops = 0;
  class FakeRecorder {
    static isTypeSupported = () => true;
    mimeType = "audio/webm";
    state = "inactive";
    ondataavailable?: (event: { data: Blob }) => void;
    onstop?: () => void;
    start() { this.state = "recording"; }
    stop() {
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob([new Uint8Array([1, 2, 3])], { type: this.mimeType }) });
      this.onstop?.();
    }
  }
  Object.defineProperty(globalThis, "MediaRecorder", { configurable: true, value: FakeRecorder });
  try {
    const stream = { getTracks: () => [{ stop: () => { stops++; } }] } as unknown as MediaStream;
    const previews: Blob[] = [];
    const recording = makeRecording(stream, blob => previews.push(blob), message => assert.fail(message));
    assert.equal(previews.length, 0);
    recording.stop();
    assert.equal(previews.length, 1);
    assert.equal(previews[0].size, 3);
    assert.equal(stops, 1);
    makeRecording(stream, blob => previews.push(blob), message => assert.fail(message)).cancel();
    assert.equal(previews.length, 1);
  } finally {
    if (original) Object.defineProperty(globalThis, "MediaRecorder", original);
    else Reflect.deleteProperty(globalThis, "MediaRecorder");
  }
});

test("voice rate limit rejects excess authenticated uploads and does not charge unauthorized requests", async () => {
  const commerce = new Commerce(":memory:");
  const { token } = commerce.create({ diet: "veg", city: "Bengaluru", allergens: [], budget: 300 });
  let calls = 0;
  const previousLimit = process.env.VOICE_REQUESTS_PER_HOUR;
  process.env.VOICE_REQUESTS_PER_HOUR = "10";
  const app = createApp(commerce, undefined, async () => { calls++; return "vegetarian food"; });
  if (previousLimit === undefined) delete process.env.VOICE_REQUESTS_PER_HOUR;
  else process.env.VOICE_REQUESTS_PER_HOUR = previousLimit;
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const url = "http://127.0.0.1:" + (server.address() as {port:number}).port + "/api/voice/transcribe";
    const send = (auth?: string) => fetch(url, { method: "POST", headers: { "Content-Type": "audio/webm", ...(auth ? { Authorization: "Bearer " + auth } : {}) }, body: new Uint8Array([1,2,3]) });
    assert.equal((await send()).status, 401);
    for (let i = 0; i < 10; i++) assert.equal((await send(token)).status, 200);
    const limited = await send(token);
    assert.equal(limited.status, 429);
    assert.match((await limited.json()).error, /Twiggy voice limit reached/);
    assert.ok(limited.headers.get("retry-after"));
    assert.equal(calls, 10);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
