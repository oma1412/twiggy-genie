# Railway Free deployment runbook

This runbook describes the intended deployment. Do not describe the service as live until the HTTPS checks below pass. Use Railway **Free** only; do not add payment details, upgrade, or buy a domain. The Free allowance, sleep behavior and volume size may change, so verify them in the account before deployment. The service must remain within its allowance to stay reachable through 31 January.

## Storage and image

The root `Dockerfile` builds the React assets and runs one Express process. `.dockerignore` and `.gitignore` exclude `.env`, `data/`, `var/`, database files, `node_modules/` and `dist/`. The private catalog must never be added to Git or baked into the image.

Use **one** private persistent volume mounted at `/app/storage`, with only these production files:

```text
/app/storage/
  catalog/
    restaurants.json
    dishes.json
  twiggy.db                 # created by the app
```

`intents.json` is evaluation-only and is not needed on the public host. Keep one service replica because SQLite and in-memory conversation state are process-local. The Dockerfile's default data paths are overridden by the service variables below.

## Provisioning checklist

1. Sign in to Railway and verify the selected workspace is on the Free plan with available allowance. Create one project and one service sourced from the reviewed GitHub repository or a `railway up` upload that respects `.gitignore`. Railway detects the root `Dockerfile`.
2. Attach one volume: `railway volume add --mount-path /app/storage`. Upload only the authorized `restaurants.json` and `dishes.json` privately with `railway volume files upload <LOCAL_PATH> <REMOTE_PATH>`. Check `railway volume files list /catalog` for the two names. Never print file contents or upload the private intents.
3. Set `DATA_PATH=/app/storage/catalog`, `DATABASE_PATH=/app/storage/twiggy.db`, `LLM_BASE_URL=https://api.groq.com/openai/v1`, `LLM_MODEL=openai/gpt-oss-120b`, `TRUST_PROXY_HOPS=1`, and a public `VOICE_REQUESTS_PER_HOUR=10`. Keep `LLM_API_KEY` private. For CLI setup, pass its value through `railway variable set LLM_API_KEY --stdin` from a local secret reader; never place it on the command line, in shell history, a screenshot, log or Git. Review staged Railway variable changes before deploying.
4. Configure the HTTP health check path `/health` and target the port from Railway's `PORT` variable. Keep a single replica. Create a free Railway-provided `*.up.railway.app` domain; HTTPS should be automatic. Do not purchase a custom domain.
5. Deploy and verify logs show the app starting with the expected 120 restaurants and 3,000 dishes. A healthy `/health` response proves catalog loading, not Groq connectivity.

## Public acceptance checks

Use a fresh browser session over the generated **HTTPS** URL:

- Create a demo account, log out and log in; verify Profile, Restaurants, Menu, Cart, Group order and Orders work in one window on desktop and a 400 px mobile viewport.
- Search an eligible dish, add to Cart, preview, and confirm a simulated order. Confirm that placement without a preview ID fails, that a stale preview fails after a cart edit, and that a high total needs separate acknowledgment.
- Make a real Groq-backed chat request and a follow-up. Verify the agent uses an actual catalog ID through MCP and does not invent a missing dish. List exactly eight MCP tools with an authenticated client.
- Check a diet and allergy conflict, the group shared-budget and conflicting-allergy checks, explicit group placement, and one city suggestion. If weather is unavailable, confirm the UI says it is using time/profile data.
- If a microphone is available, record briefly, preview locally, transcribe, edit and send. Confirm the transcription alone does not place an order. Type when microphone permission or Groq quota is unavailable.
- Restart the service and confirm the account, cart and simulated order persist in SQLite. Chat memory and per-process rate-limit counters are expected to reset.
- Confirm neither response headers, page source, logs nor the public GitHub repository reveal `LLM_API_KEY`, private catalog files, tokens or raw evaluation records.

Monitor Railway's Free usage and the `/health` endpoint through 31 January. Its monthly allowance can exhaust and its idle service can sleep; a domain alone does not guarantee continuous availability. Back up the private volume through an authorized secure channel before any destructive change.

Official references: [Free plan](https://docs.railway.com/pricing/free-plan), [volumes](https://docs.railway.com/volumes), [volume CLI](https://docs.railway.com/cli/volume), [variables](https://docs.railway.com/cli/variable), [public networking](https://docs.railway.com/networking/public-networking), [health checks](https://docs.railway.com/deployments/healthchecks).
