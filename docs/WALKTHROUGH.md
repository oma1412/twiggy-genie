# Twiggy Genie: 20-minute walkthrough

This is a speaking guide, not a script to memorize. Demonstrate with a fresh demo account and describe only the checks you have actually run. Every order is simulated.

## 0:00–2:00 — Problem and product

Say: “Food search is easy until a person has a budget, a diet, an allergy, and a specific city. Twiggy Genie brings those constraints into one food-ordering experience. The AI helps interpret requests, while the server checks every cart and order action against the catalog.”

Show the Restaurants page, top search, dedicated navigation, and right-side Genie. Mention the supplied 120 restaurants and 3,000 dishes without showing raw private files.

## 2:00–5:00 — Customer journey

1. Sign in or start a demo session. Open Profile and set city, diet, allergens and budget.
2. Search for a dish. Open Menu; point out price, ETA, dietary eligibility and availability.
3. Add an eligible item to Cart and change its quantity. Preview the order. Stop before placing it, then point to the separate confirmation action.
4. In Genie, ask for a suitable meal and follow up with a quantity or preference change. Explain that conversation context is bounded to 12 user turns.
5. If a requested dish is absent from open restaurants in that city, the assistant should say so and ask before choosing an alternative.

Simple explanation: “The chat is a planning interface. The database and commerce rules decide whether an item can be added or an order can be placed.”

## 5:00–8:00 — Frontend and backend

Show `src/frontend/App.tsx`, `GroupPage.tsx` and `workspace.css`. React and TypeScript render dedicated same-window views with a persistent Genie panel. The chat messages have their own scroll area and the input stays visible. A narrow viewport keeps the page links reachable in a horizontal navigation row.

Show `src/server.ts`. One Express process serves the built frontend and authenticated REST routes. `src/commerce.ts` owns catalog lookups, accounts, carts, order previews and simulated order lifecycle. `src/group.ts` owns group state and shared-budget checks. `src/weather.ts` fetches and validates current conditions from Open-Meteo, then falls back to time-based suggestions when unavailable.

## 8:00–11:00 — Database and MCP

Show the architecture diagram in `ARCHITECTURE.md`. The private JSON catalog supplies the restaurant and dish IDs. SQLite persists users, hashed tokens, carts, previews, groups and orders. Passwords use scrypt with a salt. The deployed image contains no catalog, key or database; the Railway deployment uses a private storage design for the catalog and SQLite. Explain persistence separately from in-memory sessions, and do not claim a live restart test unless one is performed.

Show `src/mcp.ts`. Exactly eight typed tools are exposed at authenticated `POST /mcp`: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order`. An official MCP SDK client integration test lists and calls them. The agent uses the same registrations through an in-memory MCP transport.

## 11:00–14:00 — LLM and safety

Show `src/agent.ts`. Groq’s OpenAI-compatible chat API runs `openai/gpt-oss-120b` with server-side credentials. The model can search and edit a cart through MCP. It cannot directly invoke `place_order` from its advertised tool list.

Explain the safety chain in plain language:

1. Search and menu responses come from real catalog IDs; restaurant descriptions that can contain prompt injections are kept out of tool output.
2. Cart writes enforce open restaurant, diet, allergy and budget rules.
3. Preview binds a short-lived confirmation ID to the user and current cart revision.
4. The user must explicitly confirm on a later chat turn or click the direct confirmation action. Orders above ₹2,000 need a second affirmative chat turn or an explicit high-total acknowledgment in the direct API.
5. Placement rechecks the cart in a SQLite transaction and consumes the confirmation ID once.

Do not describe this as “the AI promises to be safe.” The server enforces the rules even if the model makes a mistake.

## 14:00–16:00 — Bonus features

- **Hinglish voice:** The browser records at most 30 seconds. Stop and preview locally, explicitly send to Groq Whisper, edit the returned text, then press Send. Speech recognition alone never confirms an order. Text input always works.
- **Group ordering:** Create a group, invite an authenticated participant in the same city or add a guest, set individual diet/allergies/preferences, and add each person’s eligible items. Show the combined cart and shared budget. Only the organizer can preview and explicitly place the simulated group order.
- **Context suggestions:** The service uses India meal time, profile, budget and validated current city weather when available. On weather failure it labels the result as time/profile based; it never invents a temperature.

## 16:00–18:00 — Tests, evaluation and deployment

Run `npm test`, `npm run typecheck`, and `npm run build` before presenting. Explain that fake-model tests check multi-turn behavior and confirmation, while the real-model evaluation uses the supplied intents through HTTP, Groq, MCP and SQLite. The complete earlier 25-intent run scored 23/25 scenario checks with zero recorded constraint violations. The two failed intents requested exact biryanis absent from open restaurants in their respective cities. This measures observable outcomes, not every sentence of a model answer. Update this paragraph only after a complete new run.

For deployment, explain the Dockerfile, environment variables, private volume and `/health` check. Show the verified [live Railway website](https://twiggy-genie-production-cc448d84.up.railway.app/) and [/health endpoint](https://twiggy-genie-production-cc448d84.up.railway.app/health). On 26 December, live API smoke checks passed signup, login, wrong-password rejection, authenticated MCP, group selection and preview, weather suggestions and invalid-confirmation rejection. In Bengaluru with a vegetarian profile, no peanuts and INR 500 budget, the request "Find Kadai Paneer (Combo) in Bengaluru for me under 500 rupees. I am vegetarian and avoid peanuts. Recommend available options." produced a real AI preview at INR 184, requiring explicit confirmation. No order was placed. A synthetic English speech recording also transcribed correctly; demonstrate live Hinglish voice yourself if using the bonus. The workspace is on Railway Trial as of 26 December; the service must be monitored and transitioned to a no-card Free plan when available to maintain the link through January 31. Free can sleep or stop when its monthly allowance is exhausted.

## 18:00–20:00 — Decisions, debugging and questions

Real debugging stories: a browser speech API failed on the participant laptop, so the flow changed to MediaRecorder plus explicit Whisper transcription; a local voice limiter initially blocked a legitimate retest, so the allowance became bounded and configurable; Groq returned a model parsing error during a prior evaluation, so the runner checkpoints and resumes only with a matching implementation fingerprint; local Docker Desktop could not rebuild the bonus version because Windows virtualization was disabled.

Likely questions and short answers:

| Question | Answer |
| --- | --- |
| Why MCP instead of direct function calls? | It gives eight typed, testable tool contracts and lets an external client use the same commerce operations. |
| Can the LLM place orders by itself? | No. Server code controls confirmation and validates every order. |
| What if the dish is unavailable? | It says so; it does not invent a menu item or silently substitute one. |
| What persists after restart? | SQLite state on persistent storage; in-memory chat history and rate-limit counters do not. |
| What happens when weather or Groq is down? | Weather falls back to time/profile suggestions. The catalog and direct cart remain usable if Groq fails; AI chat reports an error. |
| Is the evaluation 100%? | No. The earlier complete run passed 23 of 25 observable scenario checks. Explain the two catalog-related failures honestly. |
| Is a payment or delivery made? | No. Orders and statuses are simulated. |
| What would you improve next? | Add hardened cookie sessions, shared rate limits and session persistence for multi-instance hosting, stronger answer-grounding checks, and catalog images if licensed. |

Close with the engineering claim you can defend: “Twiggy Genie makes food discovery conversational, while the backend keeps diet, allergy, budget and confirmation decisions deterministic and auditable.”
