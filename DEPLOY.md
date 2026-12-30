# Deploying RepoGuide on free tiers

Two pieces:

| Piece | Where | Plan | Notes |
|---|---|---|---|
| Web app (Next.js, `src/`) | Vercel, project `repoguide-prafulla` | Hobby (free) | Live at https://repoguide-prafulla.vercel.app |
| API (FastAPI, `api/`) | Render web service `repoguide-api` | Free (512 MB, sleeps after 15 idle minutes) | Blueprint in `render.yaml` |

No database. Wikis and indexes live on the API's disk; Render's free disk is wiped on every deploy and restart, so maps are rebuilt on demand.

## 1. API on Render

Needs a Render API key (`RENDER_API_KEY`) and a Gemini key (`GEMINI_API_KEY`, free at https://aistudio.google.com).

Option A, dashboard: New > Blueprint > pick `prafulla2121/repoguide` > set `GOOGLE_API_KEY` when asked.

Option B, REST API (keys come from the environment; nothing is printed):

```bash
source /c/Users/prafullakalu_satvaso/personal/gh/_keys/load.sh
OWNER_ID=$(curl -s -H "Authorization: Bearer $RENDER_API_KEY" https://api.render.com/v1/owners | python -c "import json,sys; print(json.load(sys.stdin)[0]['owner']['id'])")

python - <<'EOF' > /tmp/render-service.json
import json, os
print(json.dumps({
  "type": "web_service", "name": "repoguide-api", "ownerId": os.environ["OWNER_ID"],
  "repo": "https://github.com/prafulla2121/repoguide", "branch": "main", "autoDeploy": "yes",
  "serviceDetails": {
    "runtime": "python", "plan": "free", "region": "singapore", "healthCheckPath": "/health",
    "envSpecificDetails": {
      "buildCommand": "pip install -r api/requirements.txt",
      "startCommand": "uvicorn api.main:app --host 0.0.0.0 --port $PORT"}},
  "envVars": [
    {"key": "PYTHON_VERSION", "value": "3.12.8"},
    {"key": "NODE_ENV", "value": "production"},
    {"key": "DEEPWIKI_EMBEDDER_TYPE", "value": "google"},
    {"key": "DEEPWIKI_MAX_CONCURRENT_WIKI_TASKS", "value": "1"},
    {"key": "GOOGLE_API_KEY", "value": os.environ["GEMINI_API_KEY"]}]}))
EOF
OWNER_ID=$OWNER_ID curl -s -X POST https://api.render.com/v1/services \
  -H "Authorization: Bearer $RENDER_API_KEY" -H "Content-Type: application/json" \
  --data @/tmp/render-service.json | python -c "import json,sys; s=json.load(sys.stdin)['service']; print(s['id'], s['serviceDetails']['url'])"
rm /tmp/render-service.json
```

The last line prints the service id and its URL, for example `https://repoguide-api.onrender.com`. The first build takes about 5 minutes (the AdalFlow pin builds from GitHub, see below). Check it:

```bash
curl https://repoguide-api.onrender.com/health   # {"status":"healthy",...}
```

## 2. Point the web app at the API

Three variables on Vercel, then a redeploy (the `NEXT_PUBLIC_*` ones are baked in at build time):

```bash
cd /c/Users/prafullakalu_satvaso/personal/gh/repoguide
API=https://repoguide-api.onrender.com   # the URL Render printed
printf "$API" | vercel env add SERVER_BASE_URL production
printf "$API" | vercel env add NEXT_PUBLIC_API_URL production
printf "${API/https/wss}" | vercel env add NEXT_PUBLIC_WS_BASE_URL production
vercel deploy --prod --yes
curl -s https://repoguide-prafulla.vercel.app/api/health   # {"state":"ok"} once the API is awake
```

Until this is done the site works but shows "not connected to the RepoGuide API yet".

## Free-tier limits and how the app handles them

| Limit | Value seen while building this | What RepoGuide does |
|---|---|---|
| Render free RAM | 512 MB | One worker, 256-dimension embeddings, 2,000-file / 30 MB cap. Peak memory measured locally is in the README. |
| Render sleep | after 15 idle minutes, ~1 min to wake | The web app polls `/api/health` and shows a "waking up" banner; the language list no longer waits on the API. |
| Gemini embeddings | 30,000 tokens per minute, 1,000 requests per day | Calls are paced under the per-minute limit; 800-word chunks keep a repo to a few hundred requests; a repo over 350k tokens is refused with a clear message. |
| Gemini generation | low requests per minute, occasional 503 | 429 and 503 are retried with backoff (8, 16, 32, 64 s). |
| GitHub API (PR explainer, size pre-check) | 60 requests/hour per IP without a token | Optional `GITHUB_TOKEN` env var raises it to 5,000. |
| Abuse | anyone can call a public API | Per-IP and global daily caps (3 / 10 new maps, 30 / 300 chats). Counters are in memory and reset when Render restarts. |

All limits are env vars (`REPOGUIDE_MAX_REPO_MB`, `REPOGUIDE_MAX_REPO_FILES`, `REPOGUIDE_MAX_EMBED_TOKENS`, `REPOGUIDE_DAILY_BUILDS_PER_IP`, `REPOGUIDE_DAILY_BUILDS`, `REPOGUIDE_DAILY_CHATS_PER_IP`, `REPOGUIDE_DAILY_CHATS`, `REPOGUIDE_EMBED_TPM`).

## AdalFlow supply-chain note

`adalflow` is quarantined on PyPI after malicious releases 1.1.5 to 1.1.13 (December 2026). `api/requirements.txt` installs the clean 1.1.4 code from a pinned GitHub commit (`12f3fa6`). Do not replace it with a PyPI version until the quarantine is lifted and the release is verified.
