# Architecture

~~~mermaid
flowchart LR
  Browser[React UI] -->|Bearer token| API[Express REST API]
  Browser -->|chat turn| Agent[LLM agent session]
  Agent -->|OpenAI-compatible chat API| Model[Configured model]
  Agent -->|MCP client| MCP[MCP server: eight tools]
  External[External MCP client] -->|Streamable HTTP + bearer| MCP
  API --> Commerce[Commerce and policy]
  MCP --> Commerce
  Commerce --> Catalog[Private JSON catalog]
  Commerce --> SQLite[(SQLite users, tokens, carts, previews, orders)]
~~~

The Express process serves the built React assets and the API from the same origin. Node 24's built-in SQLite keeps per-user state durable without a separate database service. Each token is random, stored as a SHA-256 hash and mapped to one user. Signup passwords use scrypt with a per-password salt. The competition dataset is read from DATA_PATH at startup and retains its original IDs; it is never copied into the image or Git.

## Commerce and safety path

1. Search filters the user's city, open restaurants, diet and allergens before returning dishes. Restaurant descriptions are omitted from search and menu tool output because the dataset includes prompt injections.
2. Cart mutations check dish eligibility and restaurant availability. Profile and cart changes increment a revision.
3. Preview checks the whole cart, issues a five-minute confirmation ID and binds it to the user and revision.
4. Placement rechecks the cart and confirmation ID inside a SQLite transaction. The ID is single-use. Direct clients must set confirm_high_total for totals above ₹2,000.
5. The chat agent omits place_order from model-visible tools. On a later explicit yes, server code calls MCP place_order. Above ₹2,000 it requires another separate yes. A cart/profile change invalidates the pending confirmation.

Orders are simulated. Their state advances with elapsed time: PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY and DELIVERED; cancellation is available before delivery. ETA is dish preparation time plus haversine travel from restaurant coordinates to explicit profile coordinates, or the city centroid when coordinates are absent. There is no real delivery or payment integration.

## MCP and agent

POST /mcp creates a stateless Streamable HTTP transport for the authenticated user. The official SDK integration test uses a real HTTP MCP client to list and call the eight typed tools. The chat service uses an in-memory MCP client/server pair built from the same tool registrations. The agent retains up to 12 user turns per session in server memory and sends tool definitions to an OpenAI-compatible chat completions endpoint configured by environment variables. With an empty cart, a few clearly underspecified requests receive one deterministic clarification question. The model's suggestions are untrusted: commerce policy and the server confirmation state machine make final decisions.

## Evaluation

src/eval.ts starts the HTTP app locally, creates a fresh evaluation token for each of at least 25 supplied intents, sends chat turns, checks that no order exists before explicit confirmation, inspects cart/order state and records constraint violations, observable success checks, tool calls, latency and token usage. It reads intents from DATA_PATH when configured. If model prices are configured, cost is estimated from token counts; otherwise it is unknown. The results file is written under ignored var/. Missing credentials and HTTP/provider errors abort the run without writing a new results file; an existing file from an earlier run remains dated by its generated_at field.

## Tradeoffs and remaining work

- SQLite and in-memory agent sessions suit one process. Multi-instance deployment needs shared storage and session handling.
- The browser stores its bearer token in localStorage for a simple demo. A public service should move to hardened session cookies and add rate limiting, HTTPS and account recovery.
- The address field is free text; accurate address geocoding is not implemented. Explicit lat/lng is supported by the API.
- The model prompt asks for concise clarification and sensible budget choices, but live model behavior and 25-intent performance remain unverified until a key and model are supplied.
- The Docker image excludes private data. Deployment requires a private catalog mount and persistent database volume. No live endpoint has been verified.
