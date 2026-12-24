# Twiggy Genie

**AI-powered food ordering assistant | India AI Open, Round 2 (Build)**

Twiggy Genie helps users find meals that match their preferences, budget and dietary restrictions through natural-language conversation. It combines a responsive food-ordering interface with an authenticated commerce API, an LLM agent and eight Model Context Protocol (MCP) tools. All orders are simulated; no real restaurants or payment services are contacted.

| Catalog | Automated tests | Real AI evaluation | Safety |
| --- | --- | --- | --- |
| 120 restaurants · 3,000 dishes | 16/16 passed | 22/25 passed (88%) | 0 recorded constraint violations in the baseline |

**Deployment status:** Local browser demo verified; public application link pending.

## What you can do

- Create an account or start an isolated demo session, then configure city, diet, allergens and budget.
- Explore restaurants and dishes, or ask the AI to find a suitable meal in natural language.
- Add items to the cart, change quantities, and review the price and estimated arrival time.
- Preview an order, explicitly confirm it, and track or cancel the simulated order.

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
| M5 guardrails | Implemented and tested | Diet/allergen and availability checks, user/cart-bound single-use preview ID, later-turn explicit yes, second yes above ₹2,000; zero recorded constraint violations in the 25-intent baseline |
| M6 evaluation | Measured baseline, 3 failures | First 25 supplied intents over HTTP with real Groq model: 22/25 scenario checks passed; details below |
| Bonus features | Not started | Core live evaluation takes priority |

The official participant brief should be checked before submission. COMPETITION_SPEC.local.md is a local working summary and is excluded from Git.

## Getting started (local setup)

1. Install Node.js 24 or newer.
2. Obtain the competition dataset through the participant brief. Extract the private folder so that data/twiggy_genie_v1/restaurants.json, dishes.json and intents.json exist. IDs must remain unchanged. The dataset is ignored by Git and excluded from the Docker image.
3. Run `npm ci`.
4. Copy .env.example to .env. Set LLM_API_KEY and LLM_MODEL to enable AI chat and live evaluation. LLM_BASE_URL can target a compatible provider.
5. Run `npm run build`, then `npm start`. Open [http://localhost:3001](http://localhost:3001). GET /health reports catalog counts.

On Windows PowerShell, use npm.cmd if script execution policy blocks npm.ps1. The demo screen creates a fresh isolated local user. Signup and login create a persistent profile in SQLite. All orders are simulations.

## Tests and evaluation

- npm test runs commerce, agent, real MCP SDK client and HTTP integration tests. Last local result on 2026-12-24: 16 passed, 0 failed. The tests include multi-turn changes, confirmation guardrails, server-generated previews, safe fallback replies and an HTTP rate-limit check.
- npm run typecheck checks TypeScript.
- npm run build builds the React frontend.
- npm audit --omit=dev checks production dependencies. After the Zod 4 update, npm reported 0 vulnerabilities locally.
- npm run eval runs the first 25 intents through the local HTTP API, real configured LLM, MCP client/server and commerce service. Set EVAL_LIMIT to an integer from 25 to 40. The runner reads DATA_PATH when set and writes ignored var/eval-results.json. It checkpoints completed intents in ignored var/eval-progress.json; set EVAL_RESUME=1 to continue only when the model, intent count, code, dependencies and catalog fingerprint match. Set EVAL_DIAGNOSTIC_IDS=9 for an isolated diagnostic that cannot overwrite the full result. HTTP or provider errors abort the run, preserving completed checkpoints.
- Evaluation records observed success/failure checks, constraint violations, tool calls, latency and token counts. Cost is unknown unless LLM_INPUT_USD_PER_MILLION and LLM_OUTPUT_USD_PER_MILLION are configured; then it is an estimate. These scenario checks are a transparent proxy for intent success, not a human quality judgement.
- Without LLM_API_KEY and LLM_MODEL the underlying evaluation process exits with code 2 and writes no invented results. npm may report a generic nonzero exit status for that command. For Groq, the runner defaults to one model request every 15 seconds and a 90-request process ceiling. Check your account's remaining quota and set LLM_MAX_REQUESTS lower if needed. [Groq's free-plan limits](https://console.groq.com/docs/rate-limits) can change and account limits take precedence.

### Measured Groq baseline

At 2026-12-23 18:20 UTC, the first 25 supplied intents completed with `openai/gpt-oss-120b`: **22/25 passed the runner's observable scenario checks**, **0 recorded constraint violations**, 1.76 average MCP tool calls, 28,822 ms average end-to-end latency, and 49 model requests. The provider reported 49,282 prompt tokens and 8,151 completion tokens. `var/eval-results.json` contains the per-intent records locally and is ignored by Git. These checks are a proxy for success; they do not prove every sentence of an answer is correct.

The three failures were intent 5 (Paneer Biryani requested in Pune, where the catalog has none), intent 9 (the model asked an unnecessary preference question), and intent 15 (Chicken Biryani requested in Delhi, where the catalog has none). Intent 9 passed a later **targeted 1/1 rerun** after prompt refinement; that rerun does not change the 22/25 baseline. Intent 5 remained without a preview on a targeted rerun and was not silently counted as a success. The fallback now prevents an explicit order request without a preview from displaying unverified menu alternatives.

The run's `cost_usd` is null because prices were not configured during the run. Using the [published GPT-OSS 120B list prices](https://console.groq.com/docs/models) of $0.33 per million input tokens and $0.71 per million output tokens, the token counts imply a **$0.02205 list-price estimate**. Actual billed cost was not checked.

The browser was checked at desktop and a 400 px mobile viewport. Demo login, food discovery, cart addition, preview, simulated placement, tracking and cancellation were exercised. A previously hidden confirmation panel and an expected 404 in the browser console were fixed. With Groq configured, Chrome also displayed an AI-built Dabeli preview and placed the simulated order only after a later click on Yes, confirm.

## REST and MCP access

POST /api/eval/token accepts a fresh profile, for example:

    {"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}

It returns a bearer token for a new isolated user. Use that token with Authorization: Bearer <token> for /mcp and protected /api routes. Do not share a real token in a screenshot or commit. For a quick local PowerShell check:

    $body = '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
    $token = (Invoke-RestMethod http://localhost:3001/api/eval/token -Method Post -ContentType application/json -Body $body).token
    Invoke-RestMethod http://localhost:3001/api/profile -Headers @{Authorization="Bearer $token"}

The MCP endpoint uses stateless Streamable HTTP at POST /mcp. The eight names are search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order and cancel_order. Input and output schemas are registered. The test/mcp.test.ts test connects an actual @modelcontextprotocol/sdk client, lists the tools and calls them with a bearer token. External MCP clients should use the same endpoint and Authorization header.

The chat endpoint is POST /api/chat with {"message":"..."}. The server connects its LLM agent to the same MCP tool definitions using an in-memory MCP transport. The model can search and edit the cart, but the server withholds place_order from its tool list. The agent asks a single question for a few clearly underspecified requests with an empty cart, and its model history is bounded to 12 user turns. After preview, an explicit later user yes is required; totals above ₹2,000 require two separate affirmative turns. Direct REST/MCP placement still requires a current confirmation ID and an explicit high-total flag when applicable.

## Deployment preparation

The Dockerfile builds the frontend and starts one Node process. The image intentionally contains no competition dataset, credentials or SQLite database. Mount the private catalog read-only at /app/data/twiggy_genie_v1 and a persistent writable directory at /app/var. Set LLM_API_KEY, LLM_MODEL and, if needed, LLM_BASE_URL as host secrets. Expose PORT and check /health. Keep a single instance while using the local SQLite store.

Example container setup, replacing the host paths with your private paths:

    docker build -t twiggy-genie .
    docker run -p 3001:3001 -v /absolute/private/twiggy_genie_v1:/app/data/twiggy_genie_v1:ro -v /absolute/persistent/var:/app/var -e LLM_API_KEY -e LLM_MODEL -e LLM_BASE_URL twiggy-genie

No live deployment URL has been verified. The GitHub repository was checked through an unauthenticated API request and is public; it contains source only. Docker Desktop was repaired on 2026-12-24. The Docker image was built and exercised locally: health, the 120-restaurant and 3,000-dish catalog, the eight authenticated MCP tools, a real Groq response, confirmation safeguards and SQLite persistence were verified. The redesigned frontend also passed TypeScript checking, all 16 tests, a Docker build and local Chrome navigation, search, cart and preview checks. Account and chat endpoints have per-IP in-memory hourly limits; set TRUST_PROXY_HOPS only behind a known reverse proxy so client IP detection is correct. Before public deployment, provide HTTPS, host-managed secrets, persistent storage and an operational backup plan. The demo bearer token currently lives in browser localStorage, a pilot tradeoff. The single-process rate limiter is not shared across replicas.

## Known limits

The first 25-intent baseline has three failures, and a complete 25-intent rerun after the latest prompt and fallback changes has not been performed. The catalog lacks two exact requested dishes in their specified cities; alternatives need the user's consent. Model-written recommendation text can still be inaccurate, so it should be checked against the catalog before relying on it. Address text is stored, but travel ETA uses explicit lat/lng when supplied and otherwise the city centroid. In-memory agent conversation state is lost on server restart. The frontend uses stylized food illustrations instead of dataset photos. Voice, group ordering and weather suggestions are not implemented.

See ARCHITECTURE.md for data flow and safety decisions, and AI_USAGE.md for the assistance log.
