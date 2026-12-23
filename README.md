# Twiggy Genie

Twiggy Genie is an India AI Open Round 2 food-ordering simulation. It uses the provided restaurant and dish catalog, an authenticated commerce API, eight MCP tools, and an OpenAI-compatible LLM agent. It never contacts a real restaurant or payment service.

## Feature status

| Area | Status | Evidence |
| --- | --- | --- |
| M1 accounts and profiles | Implemented | Signup, login, address, city, diet, allergens and budget; HTTP isolation test |
| M2 commerce | Implemented | Filtered catalog, menu, cart, preview, simulated lifecycle and cancellation; commerce and HTTP tests |
| M3 MCP | Implemented | Stateless Streamable HTTP at /mcp, bearer auth, exactly eight typed tools; real SDK client test |
| M4 LLM agent | Integrated, live behavior unverified | OpenAI-compatible tool-call loop with multi-turn history; fake-model guardrail tests pass; no key configured |
| M5 guardrails | Implemented in code | Diet/allergen and availability checks, user/cart-bound single-use preview ID, later-turn explicit yes, second yes above ₹2,000; tests |
| M6 evaluation | Runner ready, results pending | HTTP end-to-end runner for 25–40 supplied intents; no LLM key/model, so no live results or cost measurement |
| Bonus features | Not started | Core live evaluation takes priority |

The official participant brief should be checked before submission. COMPETITION_SPEC.local.md is a local working summary and is excluded from Git.

## Local setup

1. Install Node.js 24 or newer.
2. Obtain the competition dataset through the participant brief. Extract the private folder so that data/twiggy_genie_v1/restaurants.json, dishes.json and intents.json exist. IDs must remain unchanged. The dataset is ignored by Git and excluded from the Docker image.
3. Run npm ci.
4. Copy .env.example to .env. Set LLM_API_KEY and LLM_MODEL to enable AI chat and live evaluation. LLM_BASE_URL can target a compatible provider.
5. Run npm run build, then npm start. Open http://localhost:3001. GET /health reports catalog counts.

On Windows PowerShell, use npm.cmd if script execution policy blocks npm.ps1. The demo screen creates a fresh isolated local user. Signup and login create a persistent profile in SQLite. All orders are simulations.

## Tests and evaluation

- npm test runs commerce, agent, real MCP SDK client and HTTP integration tests. Last local result on 2026-12-23: 12 passed, 0 failed. The agent tests include ambiguous requests, a follow-up quantity change with preview invalidation, and rejection of a model-supplied place_order call in the preview turn.
- npm run typecheck checks TypeScript.
- npm run build builds the React frontend.
- npm audit --omit=dev checks production dependencies. After the Zod 4 update, npm reported 0 vulnerabilities locally.
- npm run eval runs the first 25 intents through the local HTTP API, real configured LLM, MCP client/server and commerce service. Set EVAL_LIMIT to an integer from 25 to 40. The runner reads DATA_PATH when set and writes var/eval-results.json, which is ignored by Git. HTTP or provider errors abort the run before a new results file is written.
- Evaluation records observed success/failure checks, constraint violations, tool calls, latency and token counts. Cost is unknown unless LLM_INPUT_USD_PER_MILLION and LLM_OUTPUT_USD_PER_MILLION are configured; then it is an estimate. These scenario checks are a transparent proxy for intent success, not a human quality judgement.
- Without LLM_API_KEY and LLM_MODEL the underlying evaluation process exits with code 2 and writes no invented results. npm may report a generic nonzero exit status for that command. No live 25-intent results are claimed here.

The browser was checked at desktop and a 400 px mobile viewport. Demo login, food discovery, cart addition, preview, simulated placement, tracking and cancellation were exercised. A previously hidden confirmation panel and an expected 404 in the browser console were fixed.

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
    docker run -p 3001:3001 -v /absolute/private/twiggy_genie_v1:/app/data/twiggy_genie_v1:ro -v /absolute/persistent/var:/app/var -e LLM_API_KEY -e LLM_MODEL twiggy-genie

No live deployment URL has been verified. The public GitHub repository contains source only. Before public deployment, add rate limiting, HTTPS, secret management, persistent storage and an operational backup plan. The demo bearer token currently lives in browser localStorage, a pilot tradeoff.

## Known limits

The LLM's actual responses, 25-intent success rate and provider cost cannot be measured without credentials. Address text is stored, but travel ETA uses explicit lat/lng when supplied and otherwise the city centroid. In-memory agent conversation state is lost on server restart. The frontend uses stylized food illustrations instead of dataset photos. Voice, group ordering and weather suggestions are not implemented.

See ARCHITECTURE.md for data flow and safety decisions, and AI_USAGE.md for the assistance log.
