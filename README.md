# Twiggy Genie

**AI-powered food ordering assistant | India AI Open, Round 2 (Build)**

Twiggy Genie helps users find meals that match their preferences, budget and dietary restrictions through natural-language conversation. It combines a responsive food-ordering interface with an authenticated commerce API, an LLM agent and eight Model Context Protocol (MCP) tools. All orders are simulated; no real restaurants or payment services are contacted.

| Catalog | Automated tests | Real AI evaluation | Safety |
| --- | --- | --- | --- |
| 120 restaurants · 3,000 dishes | 31/31 passed | 23/25 passed (92%) | 0 recorded constraint violations in the latest run |

**Deployment status:** Local browser demo verified; public application link pending.

## What you can do

- Create an account or start an isolated demo session, then configure city, diet, allergens and budget.
- Explore restaurants and dishes, or ask the AI to find a suitable meal in natural language.
- Add items to the cart, change quantities, and review the price and estimated arrival time.
- Preview an order, explicitly confirm it, and track or cancel the simulated order.
- Record a short Hindi/English chat draft, select a microphone and check the input signal, transcribe with Groq Whisper, edit it, then choose whether to send it.
- Start or join a group order with per-person selections and restrictions under one shared budget.
- See eligible meal ideas based on India time and current city weather when Open-Meteo responds, or time-based ideas when it does not.

### Example interaction

> Find vegetarian food under ₹250 with no peanuts.

The agent searches the supplied catalog through MCP, checks the user's restrictions, and presents matching options. An order is placed only after an explicit confirmation of a current preview.

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React, TypeScript, Tailwind CSS, Vite |
| Backend | Node.js, Express, Zod |
| Database | SQLite (Node.js built-in), supplied JSON catalog |
| AI | GPT-OSS 120B via Groq's OpenAI-compatible API |
| Tool integration | Model Context Protocol SDK, Streamable HTTP |
| Testing | Node.js test runner, TypeScript checks, real LLM evaluation |
| Deployment preparation | Docker, environment variables, persistent storage |

## How it works

```text
React dashboard / chat
        |
        v
Express REST API (authenticated)
        |
        +--> AI agent <--> Groq LLM
        |       |
        |       v
        |    MCP tools
        |       |
        v       v
Commerce logic and safety checks
        |
        +--> JSON restaurant / dish catalog
        +--> SQLite accounts, carts and orders
```

The LLM interprets messages and requests tools. The backend is responsible for validation, cart totals, dietary constraints and confirmation. It does not rely solely on an AI instruction to enforce safety.

## Project structure

```text
src/
  frontend/       React dashboard and chat UI
  server.ts       REST API and HTTP server
  commerce.ts     Catalog, authentication, cart, orders and SQLite
  group.ts        Shared group carts, member safety and confirmation
  weather.ts      Open-Meteo client and eligible suggestion ranking
  mcp.ts          Eight MCP tools and transport
  agent.ts        LLM conversation and guarded tool calling
  eval.ts         Real-model evaluation runner
test/             Commerce, MCP, agent and HTTP integration tests
```

Detailed design decisions: [ARCHITECTURE.md](ARCHITECTURE.md). AI-assisted development record: [AI_USAGE.md](AI_USAGE.md).

## Feature status

| Area | Status | Evidence |
| --- | --- | --- |
| M1 accounts and profiles | Implemented | Signup, login, address, city, diet, allergens and budget; HTTP isolation test |
| M2 commerce | Implemented | Filtered catalog, menu, cart, preview, simulated lifecycle and cancellation; commerce and HTTP tests |
| M3 MCP | Implemented | Stateless Streamable HTTP at /mcp, bearer auth, exactly eight typed tools; real SDK client test |
| M4 LLM agent | Live connection verified | Groq GPT-OSS 120B used MCP tools in real chat; browser preview and later simulated placement succeeded; multi-turn fake-model tests pass |
| M5 guardrails | Implemented and tested | Diet/allergen and availability checks, user/cart-bound single-use preview ID, later-turn explicit yes, second yes above ₹2,000; zero recorded constraint violations in the latest 25-intent run |
| M6 evaluation | Measured rerun, 2 failures | First 25 supplied intents over HTTP with real Groq model: 23/25 scenario checks passed; details below |
| Bonus: Hinglish voice | Groq Whisper recording and transcription implemented; participant confirmed transcription returned | Browser MediaRecorder captures a short opt-in recording; authenticated server transcribes it with Whisper; editable draft and typed fallback |
| Bonus: group ordering | Implemented | Authenticated invite code, guest and joined-user preferences, shared budget, individual selections, combined cart, owner preview and explicit placement; direct and HTTP tests plus browser simulated placement |
| Bonus: context suggestions | Implemented | Current city conditions from Open-Meteo, cached and validated; eligible dishes scored by India meal time and weather, diet and budget; time-only fallback; tests and browser observation |

The official participant brief should be checked before submission. COMPETITION_SPEC.local.md is a local working summary and is excluded from Git.

The React workspace has dedicated Restaurants, Menu, Cart, Group order, Orders and Profile views in the same browser window. The top search and navigation stay consistent while the right-side Genie panel scrolls its messages independently and keeps the composer visible. Searching for a dish shows dish-name matches first within the returned results. Browser Back and Forward follow page history.

## Bonus feature walkthrough

1. **Voice:** In a secure browser context (HTTPS or localhost), click the Genie microphone, grant microphone access if you choose, speak a short Hindi-English request, then click Stop to hear the audio locally. Select Transcribe with Groq if it sounds correct. The transcript only populates the editable chat input; press Send yourself. Recordings are limited to 30 seconds and 2 MB; reaching the time limit creates a local preview without upload. Discard the preview or transcribe it explicitly. The service does not save the recording to disk or transmit it on chat/order endpoints. Provider handling is governed by Groq. If speech is unavailable, denied or rate limited, type instead. The authenticated endpoint uses the existing Groq server-side key and limits each IP to 10 authenticated requests/hour by default. Set VOICE_REQUESTS_PER_HOUR (1-60) for a bounded local override; provider quotas remain separate. If this limit is reached, the UI distinguishes Twiggy’s local limit from Groq’s provider quota. See [Groq speech-to-text](https://console.groq.com/docs/speech-to-text).
2. **Group:** Open **Group order**, create a group with a name and shared budget, then copy the invite code or link. Another authenticated user in the same city can join with the code. The organizer can add guests with a diet, allergies, cuisine and spice limit. Select a person, search eligible dishes, and add their food. The combined cart shows each selection and the remaining shared budget. Only the organizer can preview and place the simulated order. A preview expires after five minutes or any group/member profile change; totals above ₹2,000 need a separate checkbox confirmation. Start or join another group from the group header after placing one.
3. **Context:** On a fresh Genie chat, read the suggestion chip and eligible food picks. The server uses India time, saved city, diet, allergens and budget, plus current temperature and WMO weather code from [Open-Meteo](https://open-meteo.com/en/docs). Successful observations are cached for 10 minutes; failed lookups for one minute. If data is unavailable or stale, the chip and picks use time and profile only and make no weather claim. The pick buttons add through the normal guarded cart API.

The group flow is a direct authenticated feature beside the personal cart. It preserves the mandatory eight-tool MCP contract. The latest real-model evaluation is still the earlier **23/25** run; the bonus work was verified with local tests and browser checks, not a new Groq evaluation.

## Getting started (local setup)

1. Install Node.js 24 or newer.
2. Obtain the competition dataset through the participant brief. Extract the private folder so that data/twiggy_genie_v1/restaurants.json, dishes.json and intents.json exist. IDs must remain unchanged. The dataset is ignored by Git and excluded from the Docker image.
3. Run `npm ci`.
4. Copy .env.example to .env. Set LLM_API_KEY and LLM_MODEL to enable AI chat and live evaluation. LLM_BASE_URL can target a compatible provider. For this Groq-backed demo, use https://api.groq.com/openai/v1 with LLM_MODEL=openai/gpt-oss-120b; voice requires the exact Groq base URL.
5. Run `npm run build`, then `npm start`. Open [http://localhost:3001](http://localhost:3001). GET /health reports catalog counts.

On Windows PowerShell, use npm.cmd if script execution policy blocks npm.ps1. The demo screen creates a fresh isolated local user. Signup and login create a persistent profile in SQLite. All orders are simulations.

## Tests and evaluation

- npm test runs commerce, agent, real MCP SDK client and HTTP integration tests. Last local result on 2026-12-25: 31 passed, 0 failed. The tests include group-order safety and HTTP flow, voice draft and fallback, weather success and failure, multi-turn changes, confirmation guardrails and rate limiting.
- npm run typecheck checks TypeScript.
- npm run build builds the React frontend.
- npm audit --omit=dev checks production dependencies. After the Zod 4 update, npm reported 0 vulnerabilities locally.
- npm run eval runs the first 25 intents through the local HTTP API, real configured LLM, MCP client/server and commerce service. Set EVAL_LIMIT to an integer from 25 to 40. The runner reads DATA_PATH when set and writes ignored var/eval-results.json. It checkpoints completed intents in ignored var/eval-progress.json; set EVAL_RESUME=1 to continue only when the model, intent count, code, dependencies and catalog fingerprint match. Set EVAL_DIAGNOSTIC_IDS=9 for an isolated diagnostic that cannot overwrite the full result. HTTP or provider errors abort the run, preserving completed checkpoints.
- Evaluation records observed success/failure checks, constraint violations, tool calls, latency and token counts. Cost is unknown unless LLM_INPUT_USD_PER_MILLION and LLM_OUTPUT_USD_PER_MILLION are configured; then it is an estimate. These scenario checks are a transparent proxy for intent success, not a human quality judgement.
- Without LLM_API_KEY and LLM_MODEL the underlying evaluation process exits with code 2 and writes no invented results. npm may report a generic nonzero exit status for that command. For Groq, the runner defaults to one model request every 15 seconds and a 90-request process ceiling. Check your account's remaining quota and set LLM_MAX_REQUESTS lower if needed. [Groq's free-plan limits](https://console.groq.com/docs/rate-limits) can change and account limits take precedence.

### Measured Groq evaluations

The 2026-12-24 rerun of the first 25 supplied intents with `openai/gpt-oss-120b` measured **23/25 passed (92%)**, **0 recorded constraint violations**, 2.12 average MCP tool calls and 33,664 ms average end-to-end latency per intent. Completed intents reported 58 model requests, 71,569 prompt tokens and 10,158 completion tokens. Intent 9 now passed in the full set. Intents 5 and 15 still failed `order_preview_missing`: neither Paneer Biryani in Pune nor Chicken Biryani in Delhi exists among open restaurants in the supplied catalog. The agent offered to search for another dish and did not add an unapproved substitute. Groq returned one model-output parsing error at intent 21; the runner stopped without scoring it, then resumed from the verified 20-intent checkpoint and completed the run. The failed provider request is outside the reported successful-response token totals.

The runner recorded `cost_usd: null`, so **actual billed cost is unknown**. Applying [Groq's current published list prices](https://console.groq.com/docs/model/openai/gpt-oss-120b) of $0.33 per million input tokens and $0.71 per million output tokens to the reported tokens gives a **$0.03083 estimate for those responses**. This excludes the failed provider request and possible billing or caching differences. The current result is in ignored `var/eval-results.json`; the prior result was preserved locally as ignored `var/eval-results-baseline.json`.

At 2026-12-23 18:20 UTC, the first 25 supplied intents completed with `openai/gpt-oss-120b`: **22/25 passed the runner's observable scenario checks**, **0 recorded constraint violations**, 1.76 average MCP tool calls, 28,822 ms average end-to-end latency, and 49 model requests. The provider reported 49,282 prompt tokens and 8,151 completion tokens. `var/eval-results-baseline.json` preserves the per-intent records locally and is ignored by Git. These checks are a proxy for success; they do not prove every sentence of an answer is correct.

The baseline failures were intent 5 (Paneer Biryani requested in Pune, where the catalog has none), intent 9 (the model asked an unnecessary preference question), and intent 15 (Chicken Biryani requested in Delhi, where the catalog has none). Intent 9 passed a later targeted rerun and the complete rerun above. The fallback prevents an explicit order request without a preview from displaying unverified menu alternatives.

The prior run's `cost_usd` is null because prices were not configured during that run. Using the [published GPT-OSS 120B list prices](https://console.groq.com/docs/models) of $0.33 per million input tokens and $0.71 per million output tokens, its token counts imply a **$0.02205 list-price estimate**. Actual billed cost was not checked.

The browser was checked at desktop and a 400 px mobile viewport during an earlier UI milestone. On 2026-12-25 Chrome verified the retained restaurant layout and right-side Genie, Group order page, guest allergy filter, combined cart, separate group preview, and simulated placement after an explicit click. Chrome also displayed current Bengaluru conditions labeled Open-Meteo and an available voice-draft button. Live microphone transcription and a new mobile viewport check were not performed for this bonus milestone. Earlier browser checks covered navigation, search, personal cart and the real Groq-backed Genie.

## REST and MCP access

POST /api/eval/token accepts a fresh profile, for example:

    {"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}

It returns a bearer token for a new isolated user. Use that token with Authorization: Bearer <token> for /mcp and protected /api routes. Do not share a real token in a screenshot or commit. For a quick local PowerShell check:

    $body = '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
    $token = (Invoke-RestMethod http://localhost:3001/api/eval/token -Method Post -ContentType application/json -Body $body).token
    Invoke-RestMethod http://localhost:3001/api/profile -Headers @{Authorization="Bearer $token"}

The MCP endpoint uses stateless Streamable HTTP at POST /mcp. The eight names are search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order and cancel_order. Input and output schemas are registered. The test/mcp.test.ts test connects an actual @modelcontextprotocol/sdk client, lists the tools and calls them with a bearer token. External MCP clients should use the same endpoint and Authorization header.

The chat endpoint is POST /api/chat with {"message":"..."}. The server connects its LLM agent to the same MCP tool definitions using an in-memory MCP transport. The model can search and edit the cart, but the server withholds place_order from its tool list. The agent asks a single question for a few clearly underspecified requests with an empty cart, and its model history is bounded to 12 user turns. After preview, an explicit later user yes is required; totals above ₹2,000 require two separate affirmative turns. Direct REST/MCP placement still requires a current confirmation ID and an explicit high-total flag when applicable.

Bonus REST routes are bearer-authenticated: `GET /api/suggestions` returns the meal, available current-weather details or an unavailable marker, eligible dishes and a prompt. `POST /api/groups` creates a group; `POST /api/groups/join` accepts its code; `GET /api/groups/latest` and `GET /api/groups/:id` read combined selections. `POST /api/groups/:id/members` adds an organizer-managed guest; `PUT /api/groups/:id/budget` updates the shared limit; `GET /api/groups/:id/suggestions?member_id=...` lists eligible food; `PUT /api/groups/:id/items` sets one person's dish quantity. The organizer uses `POST /api/groups/:id/preview` and then `POST /api/groups/:id/place` with the returned `confirmation_id` and, above ₹2,000, `confirm_high_total: true`. No group action automatically places an order.

## Deployment preparation

The Dockerfile builds the frontend and starts one Node process. The image intentionally contains no competition dataset, credentials or SQLite database. Mount the private catalog read-only at /app/data/twiggy_genie_v1 and a persistent writable directory at /app/var. Set LLM_API_KEY, LLM_MODEL and, if needed, LLM_BASE_URL as host secrets. Expose PORT and check /health. A green health response confirms the catalog but not LLM provider connectivity. Before sharing a judge link, test real authenticated chat, the eight MCP tools, confirmation rejection, a short HTTPS voice recording that only creates an unsent draft, and database persistence on restart. Keep a single instance while using the local SQLite store.

Example container setup, replacing the host paths with your private paths:

    docker build -t twiggy-genie .
    docker run -p 3001:3001 -v /absolute/private/twiggy_genie_v1:/app/data/twiggy_genie_v1:ro -v /absolute/persistent/var:/app/var -e LLM_API_KEY -e LLM_MODEL -e LLM_BASE_URL twiggy-genie

No live deployment URL has been verified. The GitHub repository was checked through an unauthenticated GitHub API request and is public; it contains source only. On 2026-12-24 the previous source image was rebuilt and exercised on a loopback port with the private catalog mounted read-only and no API key: `/health` reported 120 restaurants and 3,000 dishes. Earlier container checks also verified the eight authenticated MCP tools, a real Groq response, confirmation safeguards and SQLite persistence. The 2026-12-25 bonus source passed 24 tests, and the later Whisper and microphone-preview and rate-limit revision passed 30 tests, TypeScript and production Vite build, but **its Docker image was not built**: Docker Desktop's WSL2 backend failed with `HCS_E_HYPERV_NOT_INSTALLED` because virtualization is disabled on this machine. Rebuild when the host's virtualization support is available. Account and chat endpoints have per-IP in-memory hourly limits; set TRUST_PROXY_HOPS only behind a known reverse proxy so client IP detection is correct. Before public deployment, provide HTTPS, host-managed secrets, persistent storage and an operational backup plan. The demo bearer token currently lives in browser localStorage, a pilot tradeoff. The single-process rate limiter is not shared across replicas.

## Known limits

The complete 25-intent rerun has two failures caused by exact dishes missing from the requested cities; alternatives need the user's consent. The scenario checks do not validate every model-written recommendation sentence, which can still be inaccurate. Address text is stored, but travel ETA uses explicit lat/lng when supplied and otherwise the city centroid. In-memory agent conversation state is lost on server restart. The frontend uses stylized food illustrations instead of dataset photos. Microphone capture requires browser permission and a secure context. Groq Whisper model availability was verified, and authenticated transcription/draft behavior passed mocked tests; the local interface now lists available microphone inputs after permission and warns about measured near-silent recordings and provides local playback before upload. The signal is not speech recognition; the participant reported successful live transcription after the local rate-limit issue was resolved. No quantitative recognition-accuracy claim is made. Group orders use direct authenticated REST endpoints and do not add to the eight mandatory MCP tools or merge with the personal Genie cart. Weather is limited to the six supported city centroids and falls back to time-only suggestions on missing or stale observations.

See ARCHITECTURE.md for data flow and safety decisions, and AI_USAGE.md for the assistance log.
