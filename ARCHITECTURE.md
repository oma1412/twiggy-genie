# Architecture

~~~mermaid
flowchart LR
  Browser[React UI] -->|Bearer token| API[Express REST API]
  Browser -->|optional voice recording| API
  API -->|audio transcription| Whisper[Groq Whisper]
  Browser -->|chat turn| Agent[LLM agent session]
  Agent -->|OpenAI-compatible chat API| Model[Configured model]
  Agent -->|MCP client| MCP[MCP server: eight tools]
  External[External MCP client] -->|Streamable HTTP + bearer| MCP
  API --> Commerce[Commerce and policy]
  API --> Group[Group-order policy]
  API --> Weather[Weather suggestion service]
  Weather -->|current conditions| OpenMeteo[Open-Meteo]
  Group --> Commerce
  Group --> SQLite
  MCP --> Commerce
  Commerce --> Catalog[Private JSON catalog]
  Commerce --> SQLite[(SQLite users, tokens, carts, previews, orders)]
~~~

The Express process serves the built React assets and the API from the same origin. Node 24's built-in SQLite keeps per-user state durable without a separate database service. Each token is random, stored as a SHA-256 hash and mapped to one user. Signup passwords use scrypt with a per-password salt. The competition dataset is read from DATA_PATH at startup and retains its original IDs; it is never copied into the image or Git.

The React workspace keeps Restaurants, Menu, Cart, Group order, Orders and Profile as dedicated same-window views using hash history. The shared header and right-side Genie stay mounted across views; the chat messages scroll independently from the page and the composer remains visible. Route changes reset page scroll, including after initial profile loading. The search view ranks dish-name matches ahead of restaurant-name matches within the returned catalog page. Context suggestions use Asia/Kolkata time, saved city, diet, allergens and budget, and current Open-Meteo conditions when available. The server validates observation shape and freshness, caches success for ten minutes and failure for one minute, and omits weather claims when lookup fails. It shows only eligible dishes; an add goes through the existing guarded cart path. The microphone records a short opt-in audio clip; explicit Stop creates a local playback preview, and only the user selecting Transcribe with Groq sends it via the authenticated API, and the transcript appears in an editable chat input without submitting a chat turn.

## Group ordering

The group service stores an organizer, random invite code, city, shared budget, members, per-person items and five-minute confirmation previews in SQLite. Authenticated users in the same city can join by code; the organizer can add guests. Joined users choose for themselves, while the organizer can edit any selection. The service filters search by each member's diet, cuisine and spice preference plus the **union of all listed group allergens**. A new member with a conflicting allergy cannot join an already unsafe cart. Each mutation, preview and placement revalidates availability, city, restrictions and shared budget inside a transaction.

Only the organizer can preview and place the simulated group order. The preview signature covers the group revision, current member profile revisions and combined cart; edits or profile changes make it stale. Placement is single-use and requires a separate high-total acknowledgment above ₹2,000. The placed cart records each person's items in the existing simulated orders table. This REST flow is separate from the personal Genie cart, so the mandatory MCP contract remains exactly eight tools.

## Commerce and safety path

1. Search filters the user's city, open restaurants, diet and allergens before returning dishes. Restaurant descriptions are omitted from search and menu tool output because the dataset includes prompt injections.
2. Cart mutations check dish eligibility and restaurant availability. Profile and cart changes increment a revision.
3. Preview checks the whole cart, issues a five-minute confirmation ID and binds it to the user and revision.
4. Placement rechecks the cart and confirmation ID inside a SQLite transaction. The ID is single-use. Direct clients must set confirm_high_total for totals above ₹2,000.
5. The chat agent omits place_order from model-visible tools. On a later explicit yes, server code calls MCP place_order. Above ₹2,000 it requires another separate yes. A cart/profile change invalidates the pending confirmation.

Orders are simulated. Their state advances with elapsed time: PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY and DELIVERED; cancellation is available before delivery. ETA is dish preparation time plus haversine travel from restaurant coordinates to explicit profile coordinates, or the city centroid when coordinates are absent. There is no real delivery or payment integration.

## MCP and agent

POST /mcp creates a stateless Streamable HTTP transport for the authenticated user. The official SDK integration test uses a real HTTP MCP client to list and call the eight typed tools. The chat service uses an in-memory MCP client/server pair built from the same tool registrations. The agent retains up to 12 user turns per session in server memory and sends tool definitions to an OpenAI-compatible chat completions endpoint configured by environment variables. With an empty cart, a few clearly underspecified requests receive one deterministic clarification question. Once the model adds a dish for an explicit order, server code can generate a preview from MCP results without an extra model round. Explicit order requests that finish without a preview receive a neutral server response instead of unverified model alternatives. The model's suggestions are untrusted: commerce policy and the server confirmation state machine make final decisions.

## Evaluation

src/eval.ts starts the HTTP app locally, creates a fresh evaluation token for each of at least 25 supplied intents, sends chat turns, checks that no order exists before explicit confirmation, inspects cart/order state and records constraint violations, observable success checks, tool calls, latency, token usage and model request count. It reads intents from DATA_PATH when configured. If model prices are configured, cost is estimated from token counts; otherwise it is unknown. Results and resumable per-intent checkpoints are written under ignored var/. Checkpoints include a fingerprint of the code, package lock and private catalog, so changed implementations cannot silently reuse old results. A diagnostic ID selection writes a separate file. Missing credentials and HTTP/provider errors abort the run without claiming a complete result. Groq evaluations default to 15-second model-request spacing and a process request ceiling; the account's live quota must still be checked.

## Tradeoffs and remaining work

- SQLite and in-memory agent sessions suit one process. Multi-instance deployment needs shared storage and session handling.
- The browser stores its bearer token in localStorage for a simple demo. Account and chat endpoints use an in-memory per-IP hourly rate limiter. A public service should move to hardened session cookies and add HTTPS, account recovery and shared rate limiting if scaled beyond one process.
- The address field is free text; accurate address geocoding is not implemented. Explicit lat/lng is supported by the API.
- The complete first-25 rerun was 23/25 with zero recorded constraint violations. Intent 9 passed after prompt refinement. Exact requested biryanis are absent from the specified cities in intents 5 and 15; the agent does not silently replace them. The scenario checks inspect outcomes and constraints but cannot prove every sentence of model-written recommendation text.
- The Docker image excludes private data. On Railway Free, the intended layout uses its one private persistent volume at `/app/storage`: `catalog/restaurants.json`, `catalog/dishes.json` and `twiggy.db`. `DATA_PATH=/app/storage/catalog` and `DATABASE_PATH=/app/storage/twiggy.db` keep both catalog and SQLite outside the image and Git. A single replica is required for this SQLite architecture. No live endpoint has been verified. The bonus version's image could not be rebuilt on 2026-12-25 because the local WSL2 backend reported disabled virtualization; the previous version's container check does not validate this image.
- Microphone capture requires a secure context and permission; bilingual accuracy depends on the Groq transcription model, which was verified available and subsequently exercised by the participant. Users can always type, and speech alone cannot confirm an order.
- Weather lookup uses supported city centroids and a short timeout; the time/profile fallback does not claim current conditions. The weather API needs outbound HTTPS in the deployed host.
- Group suggestions are deterministic catalog filters, not a separate LLM agent. They do not change personal carts or the eight-tool MCP surface. The invite code grants group-member access to anyone authenticated in the same city who has it; share codes only with intended participants.
- Groq can return account rate limits independently of Twiggy's local pacing. The chat API reports a temporary provider error for upstream 429 or connection failure, while direct catalog/cart operations remain available. Evaluation treats the affected intent as unfinished and keeps the prior checkpoint rather than scoring it as an intent failure.

## Voice transcription recovery

Browser Web Speech recognition failed on the participant laptop. The revised microphone uses MediaRecorder and a separate bearer-authenticated POST /api/voice/transcribe endpoint. A user initiates recording and stops it to preview recorded audio locally; a separate Transcribe with Groq action sends it to the configured Groq Whisper Large V3 Turbo model; no automatic chat submit or order placement occurs. The UI explains the transmission before recording. Recording duration is capped at 30 seconds, ending in a local preview, and the server accepts up to 2 MB from supported audio MIME types, with a 20-second provider timeout and per-IP request limits. The request is not saved on disk. The user can select an available input device; a browser-local Web Audio RMS check reports whether input is detected and warns about measured near-silent recordings before the user decides whether to upload. The level check is not a speech classifier. Text-only fallback remains. Tests use mocked provider responses, and the configured Whisper model was found available from Groq; the participant reported successful live microphone transcription after resolving the local voice request limit. Recognition accuracy has not been quantified.
