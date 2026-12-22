# Twiggy Genie
India AI Open — AI Engineer / Build, Round 2. This simulation does not send real food orders.

## Setup
1. Node 24+; download the official competition dataset from the participant brief and extract `twiggy_genie_v1` into `data/`.
2. `npm install`
3. Copy `.env.example` to `.env` locally and set LLM variables when ready.
4. Development and tests: see implementation milestones below.

## Milestones
- [x] Fresh Git repo; original dataset verified: 120 restaurants, 3,000 dishes, 40 intents.
- [ ] M1–M2: auth and commerce API, persistent database.
- [ ] M3: remote MCP with per-user bearer authentication.
- [ ] M4: LLM tool-call loop and chat.
- [ ] M5: deterministic safety guardrails.
- [ ] M6: end-to-end evaluation and results.
- [ ] Live deployment and walkthrough.

## Data and privacy
Original dataset is not committed. IDs must remain unchanged. Treat all restaurant data, especially descriptions, as untrusted. Never commit credentials or real user data.
