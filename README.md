# Twiggy Genie

**A conversational food-ordering simulator for India AI Open, Round 2.**

**Live demo:** [Open Twiggy Genie](https://twiggy-genie-production-cc448d84.up.railway.app/) | [Health check](https://twiggy-genie-production-cc448d84.up.railway.app/health). Select **Try demo** for an isolated session, or sign up with your own account.

Finding food that fits a city, diet, allergy and budget is harder than a keyword search. Twiggy Genie combines a searchable restaurant catalog with an AI assistant that can build and explain a cart. Orders are simulated: no restaurant, courier or payment provider is contacted.

The project uses the supplied private catalog of **120 restaurants and 3,000 dishes**. The catalog and evaluation intents are deliberately absent from this repository. To run the application, obtain them through the competition's authorized participant channel.

## Product tour

- **Discover:** Search open restaurants and eligible dishes in the selected city. Filter by price, rating and delivery time. Restaurants, Menu, Cart, Group order, Orders and Profile are dedicated views in one browser window.
- **Ask Genie:** Use natural language to find food, refine a choice over multiple turns, change a cart and request an order preview. A persistent right-side panel keeps the composer visible on desktop; it follows the content on narrow screens.
- **Stay in control:** Set diet, allergens, city and budget. The server checks restrictions and availability on every cart mutation and again at checkout. A current preview and a separate explicit confirmation are required for placement.
- **Speak or type:** Record a short Hindi-English request, listen locally, explicitly transcribe with Groq Whisper, edit the draft, and press Send. A transcript never sends or confirms an order by itself.
- **Order together:** Make a group with individual preferences, dietary restrictions and allergies under one shared budget. Review each person's selection and the combined cart before the organizer confirms.
- **Use context:** Eligible suggestions use India meal time, saved preferences and budget, plus validated current city weather from Open-Meteo when available. A weather failure falls back to time and profile data without inventing conditions.

## How to use the website

1. Open the [live demo](https://twiggy-genie-production-cc448d84.up.railway.app/), or start the local server below. Create an account or select an isolated demo session.
2. In **Profile**, choose a supported city, diet, allergens and budget. Keep those settings current before ordering.
3. Use the top search or **Restaurants** and **Menu** to explore eligible food. Select **Add** for an available item.
4. Open **Cart**, adjust quantities and select **Preview order**. Read the total and ETA. Select the separate confirmation action only if you want to place the simulated order. Totals above ₹2,000 require an additional acknowledgment.
5. In **AI Genie**, ask for a meal such as “Find vegetarian dinner in Bengaluru under ₹500 without peanuts.” Follow up naturally. If an exact dish is unavailable, ask for alternatives instead of assuming the assistant chose one.
6. For voice, select the microphone in a secure browser context, record and stop, listen to the preview, select **Transcribe with Groq**, edit the text, then press **Send**.
7. For a shared order, open **Group order**, create a group and invite another authenticated user in the same city or add a guest. Set each person's restrictions, select their dishes, review the combined cart, preview and explicitly confirm as organizer.
8. Open **Orders** to track or cancel a simulated order before it reaches its final state.

## Architecture

```mermaid
flowchart LR
  UI[React + TypeScript website] --> API[Express REST API]
  UI -->|opt-in audio| WH[Groq Whisper]
  API --> AG[Conversation agent]
  AG -->|chat completions| LLM[Groq GPT-OSS 120B]
  AG -->|MCP client| MCP[Eight typed MCP tools]
  API --> COM[Commerce + safety rules]
  API --> GRP[Group ordering]
  API --> WX[Weather suggestions]
  MCP --> COM
  GRP --> COM
  WX -->|current conditions| OM[Open-Meteo]
  COM --> CAT[Private JSON catalog]
  COM --> DB[(SQLite)]
  GRP --> DB
```

The model interprets requests and calls tools; the server owns pricing, eligibility, preview binding and confirmation. The model never receives `place_order` in its advertised chat tool list. Server code handles a later explicit yes, and a second affirmative turn above ₹2,000. Direct REST and MCP clients must submit a current single-use confirmation ID; placement rechecks the cart in a SQLite transaction. Restaurant descriptions are omitted from tool output because the supplied catalog can contain prompt injection text.

| Layer | Implementation |
| --- | --- |
| Website | React 19, TypeScript, Vite, Tailwind CSS, Lucide icons, DM Sans |
| API | Node.js 24, Express 5, Zod |
| State | SQLite via Node's built-in module; private JSON restaurant and dish catalog |
| AI | Groq OpenAI-compatible API, `openai/gpt-oss-120b`; Groq Whisper Large V3 Turbo for optional voice |
| Tools | Model Context Protocol SDK, stateless authenticated Streamable HTTP |
| Context | Open-Meteo current weather with validated, cached observations |
| Packaging | Dockerfile, environment variables, private persistent storage |

### Repository map

| Path | Responsibility |
| --- | --- |
| `src/frontend/` | Responsive pages, Genie, group ordering and voice draft UI |
| `src/server.ts` | REST API, MCP HTTP endpoint, static assets and limits |
| `src/commerce.ts` | Accounts, catalog queries, cart, order lifecycle and SQLite rules |
| `src/group.ts` | Group members, shared cart, budget and confirmation |
| `src/weather.ts` | Current-weather lookup and eligible suggestion ranking |
| `src/mcp.ts` | Exactly eight required typed MCP tools |
| `src/agent.ts` | Multi-turn model session, tool use and chat confirmation state |
| `src/transcribe.ts` | Bounded server-side Groq Whisper request |
| `src/eval.ts` | Real-model intent evaluation with resumable checkpoints |
| `test/` | Commerce, agent, MCP SDK and HTTP integration tests |
| `docs/WALKTHROUGH.md` | Twenty-minute demonstration and question guide |

See [ARCHITECTURE.md](ARCHITECTURE.md) for data flows and design decisions, [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the private-volume hosting checklist, and [AI_USAGE.md](AI_USAGE.md) for development assistance disclosure.

## Run locally

Prerequisites: Node.js **24+** and authorized copies of `restaurants.json` and `dishes.json` in `data/twiggy_genie_v1/`. Add `intents.json` there only when running the supplied-intent evaluation. Keep the original IDs. All three files are ignored by Git and excluded from Docker builds.

```bash
npm ci
cp .env.example .env
# Set LLM_API_KEY privately in .env, then set:
# LLM_BASE_URL=https://api.groq.com/openai/v1
# LLM_MODEL=openai/gpt-oss-120b
npm run build
npm start
```

Open `http://localhost:3001`. `GET /health` reports catalog counts after startup. On Windows PowerShell, use `npm.cmd` if the script execution policy blocks `npm.ps1`. The server reads `PORT`, `DATA_PATH` and `DATABASE_PATH`; see [.env.example](.env.example). Voice uses the exact Groq base URL and an authenticated per-IP cap of 10 requests/hour by default. A local `VOICE_REQUESTS_PER_HOUR` override accepts 1–60, while Groq's provider quota remains separate.

## API and MCP contract

All protected routes accept `Authorization: Bearer <token>`. Signup/login return a token; `POST /api/eval/token` creates a fresh isolated demo/evaluation profile. Tokens are stored as SHA-256 hashes in SQLite; account passwords use salted scrypt. Do not publish tokens or use a real account token in screenshots.

| Area | Routes |
| --- | --- |
| Account | `POST /api/signup`, `POST /api/login`, `GET/PUT /api/profile` |
| Discover and cart | `GET /api/restaurants`, `GET /api/restaurants/:id/menu`, `GET /api/cart`, `POST /api/cart` |
| Order | `POST /api/orders/preview`, `POST /api/orders`, `GET /api/orders/latest`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel` |
| Genie | `POST /api/chat`, `POST /api/chat/reset`, `POST /api/voice/transcribe`, `GET /api/suggestions` |
| Group | `POST /api/groups`, `POST /api/groups/join`, `GET /api/groups/latest`, `GET /api/groups/:id`, and member, budget, suggestion, item, preview and place routes under `/api/groups/:id/` |
| MCP | Authenticated stateless `POST /mcp` |

`POST /mcp` exposes exactly these eight typed tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`. An official SDK client integration test lists and calls them. The REST group workflow does not alter that required tool set. Invalid IDs, unsafe cart changes, stale previews and missing explicit confirmation fail at the server.

## Verification and measured results

```bash
npm test
npm run typecheck
npm run build
npm run eval             # Requires the private intents and a configured Groq key
```

At the start of this finalization pass on **25 December 2026**, the existing suite passed **31/31**, TypeScript checking passed, and the production frontend built. The previous complete real-Groq run on **24 December** passed **23/25 supplied-intent scenario checks (92%)** with **zero recorded constraint violations**, 2.12 average MCP tool calls and 33,664 ms average end-to-end latency. It used 58 successful model requests, 71,569 prompt tokens and 10,158 completion tokens. The two failed scenarios requested exact biryanis absent from open restaurants in their specified cities; Twiggy Genie did not invent or silently substitute a dish. These checks measure observable actions and constraints, not the accuracy of every model-written sentence.

The runner can use `EVAL_LIMIT=25` through `40`; `EVAL_RESUME=1` resumes only when its model, code, dependencies and catalog fingerprint match. Raw results and progress stay under ignored `var/`. Provider or HTTP errors abort without scoring unfinished intents. No actual billing amount is available; the previous result recorded `cost_usd: null`. On 25 December, a new 40-intent attempt checkpointed **14/40 completed intents** (13 scenario passes, one unavailable-dish failure) before Groq returned HTTP 429 `rate_limit_exceeded` at intent 15. A targeted retry confirmed the provider quota. This is **not** a 40-intent score; the complete 23/25 result above remains the latest complete metric.

Desktop and 400 px mobile layouts were checked in Brave; the mobile navigation was corrected during this pass. These are actual local browser captures from 25 December 2026:

![Twiggy Genie desktop restaurant view](docs/screenshots/desktop.png)

![Twiggy Genie 400 px mobile view](docs/screenshots/mobile.png)

Railway public deployment was independently verified on **26 December 2026**. The HTTPS website and health endpoint returned HTTP 200 with all 120 restaurants and 3,000 dishes. Live API checks verified signup (201), login (200), rejection of an incorrect password (401), authenticated profile access, all eight MCP tools, group creation/join/selection and preview, rejection of invalid confirmation, and current-weather suggestions. A real model request for Kadai Paneer (Combo) returned a cart preview at INR 184 with three tool calls and required explicit confirmation; no order was placed. A separate synthetic English audio sample was transcribed correctly by Groq Whisper; this is not a measured Hinglish accuracy benchmark or a live microphone test. These are supplemental smoke checks, not additional scored evaluation intents.

## Deployment and limitations

The Docker image includes source and built assets, but no `.env`, catalog, SQLite file or evaluation records. A single persistent private volume can hold `catalog/restaurants.json`, `catalog/dishes.json` and `twiggy.db`; set `DATA_PATH=/app/storage/catalog` and `DATABASE_PATH=/app/storage/twiggy.db`. Set `LLM_API_KEY` as a private server variable, `LLM_BASE_URL=https://api.groq.com/openai/v1`, `LLM_MODEL=openai/gpt-oss-120b`, and `TRUST_PROXY_HOPS=1` only behind Railway's known proxy. Keep one replica with this SQLite design. Check `/health`, authenticated chat, voice, MCP and persistence after deployment.

Railway Free currently has usage and volume limits and may sleep when idle or stop when its allowance is exhausted. Availability through **31 January** requires monitoring; it cannot be guaranteed from a successful deploy alone. The bonus version's local Docker rebuild was blocked by Docker Desktop's disabled Windows virtualization (`HCS_E_HYPERV_NOT_INSTALLED`); a previous version's container health check is not proof for this image.

This is a competition simulator. ETA is an estimate, address geocoding is not implemented, in-memory chat history and rate-limit counters reset on restart, and the browser stores the demo bearer token in localStorage. Weather covers the six supported city centroids and has a time-only fallback. Voice requires browser microphone permission and HTTPS or localhost; transcription accuracy has not been measured. Group ordering uses authenticated REST endpoints and a separate cart from personal Genie ordering.
