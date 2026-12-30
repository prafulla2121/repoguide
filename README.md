# RepoGuide

**A transit map of any codebase.** Paste a GitHub link. RepoGuide reads the code and gives you a wiki with architecture diagrams, the ten files to read first (with a short quiz), a plain-English explainer for any pull request, and a chat that answers from the code with file and line.

It is what I would want in week one at a new client: find my way around an unfamiliar repo before the first stand-up, without asking the team twenty questions.

**Live:** https://repoguide-prafulla.vercel.app (web app; see [Status](#status) for the API)

![Landing page in light mode](docs/media/landing-light.png)

| Wiki with transit-style diagrams | New-joiner path and quiz | PR explainer |
|---|---|---|
| ![Wiki page](docs/media/wiki-light.png) | ![Reading path](docs/media/joiner-path.png) | ![PR explainer](docs/media/pr-explainer.png) |

Dark mode and phone width: [landing-dark.png](docs/media/landing-dark.png), [map-phone.png](docs/media/map-phone.png).

## Built on deepwiki-open: what I added

RepoGuide starts from [AsyncFuncAI/deepwiki-open](https://github.com/AsyncFuncAI/deepwiki-open) (MIT), imported unchanged in the first commit (`ae9300c`). deepwiki-open already did the hard core: clone, chunk, embed with AdalFlow + FAISS, plan a wiki, write pages, and RAG chat.

What I added on top:

| Area | Change |
|---|---|
| **New-joiner path** | `POST /guide/path`: Gemini picks the 10 files to read first from the file tree and README, then reads the top of each file and writes a one-line reason per file plus a 5-question quiz. Paths the model invents are dropped; every file links to GitHub. Answers open on click (native `<details>`). |
| **PR explainer** | `POST /guide/pr`: fetches a public PR and its diff from the GitHub API, returns a plain-English summary, risk notes and a per-file note. The file list comes from GitHub, not the model. |
| **Free models only** | Gemini for generation and embeddings (`gemini-embedding-2`, 256 dimensions, so no local embedding model and the API fits 512 MB). Other providers are hidden and rejected unless `REPOGUIDE_PROVIDERS` allows them. |
| **Free-tier survival** | Embedding calls are paced under the 30k tokens/minute limit; 800-word chunks keep a repo to a few hundred requests a day; Gemini 429/503 are retried with backoff; indexes are keyed by embedding model. |
| **Public-demo guards** | Public https repo links only (no server paths), repo cap of 30 MB / 2,000 files / 350k tokens with a clear message, per-IP and global daily caps, anonymous wiki deletion turned off. |
| **New UI** | Transit-map identity: every diagram is drawn as a line map (thick coloured lines, station-style nodes), wiki sections are lines and pages are stations, a hand-drawn hero map of go-chi/chi, real light and dark themes, yellow focus ring, works at 400 px, respects reduced motion. Overpass type, no gradients. |
| **Free hosting** | Vercel (web) + Render free (API) with a "waking up" banner while Render's free instance starts; the site no longer blocks on the API to render. |
| **Supply-chain fix** | `adalflow` was quarantined on PyPI during the build (malicious 1.1.5-1.1.13). The API installs the clean 1.1.4 code from a pinned GitHub commit. |
| **Bug fixes** | Gemini fences diagrams as ```` ```graph ```` instead of ```` ```mermaid ````, so they rendered as code; they now draw. Lint config fixed for ESLint 10. |
| **Eval** | 25 hand-checked questions on 3 repos, with a runner and LLM judge ([eval/](eval/)). |

## Architecture

```mermaid
flowchart LR
  U[Browser] -->|pages| V[Next.js on Vercel]
  U -->|path, PR, chat websocket| R
  V -->|wiki tasks, health, rewrites| R[FastAPI on Render free]
  R -->|shallow clone, size cap| G[(GitHub)]
  R -->|PR + diff| GA[GitHub API]
  R -->|paced embeddings| E[Gemini embedding-2]
  R -->|generation, retry on 429/503| L[Gemini 3.5 Flash-Lite]
  R --- D[(Disk: clones, FAISS index, wiki cache)]
```

A wiki build: clone (depth 1) → check size → read files → split into 800-word chunks → embed (paced) → FAISS index → Gemini plans the wiki structure → one RAG call per page → saved to the wiki cache. Chat, the reading path and the wiki pages all reuse the same index.

## Eval results

Method: [eval/README.md](eval/README.md). Questions with line-level evidence: [eval/questions.jsonl](eval/questions.jsonl). Every answer and grade: [eval/results.json](eval/results.json).

Run on 30 December 2026 against a local API with the default free models (generation `gemini-3.5-flash-lite`, embeddings `gemini-embedding-2`); judged by `gemini-2.5-flash`, then the non-correct and borderline answers were read by hand.

| Repo | Files / size | Questions | Correct (judge) | Accuracy (judge) | Accuracy (after hand review) | Time to build wiki | Wiki pages |
|---|---|---|---|---|---|---|---|
| pallets/itsdangerous | 50 / 0.27 MB | 9 | 9 | 100% | 100% | 150 s | 9 |
| go-chi/chi | 113 / 0.50 MB | 8 | 7 | 88% | 88% | 559 s | 9 |
| sindresorhus/ky | 116 / 1.33 MB | 8 | 8 | 100% | 94% | 1,003 s | 9 |
| **All** | | **25** | **24** | **96%** | **94%** | | |

What the misses were:

- **chi-05** (wrong): asked what happens when you `Mount` twice on one path. The answer said the second route overwrites the first; chi actually panics with "attempting to Mount() a handler on an existing path".
- **ky-08** (judge said correct, I marked partial): the Accept header values were right, but it said they are set by a `getSupportedResponseTypes()` function in `constants.js` that does not exist; they are set in `Ky.create`.

Build time is mostly the free embedding quota (30k tokens a minute): ky has about 300k tokens of text, so indexing alone takes most of its 17 minutes. Peak memory of the API process across the whole run (3 builds and 25 chats) was **247 MB** working set on Windows, measured with [eval/memwatch.py](eval/memwatch.py), under Render's 512 MB.

Honest limits: 25 questions on 3 small repos is a smoke test, not a benchmark, and the clones already existed on disk from earlier runs (cloning these repos takes about a second).

## Run locally

Needs Python 3.12, Node 20+ and a free Gemini key from https://aistudio.google.com.

```bash
git clone https://github.com/prafulla2121/repoguide && cd repoguide

# API on :8103
uv venv --python 3.12 .venv
uv pip install --python .venv -r api/requirements.txt
echo "GOOGLE_API_KEY=your-key" > .env
NODE_ENV=production .venv/bin/python -m uvicorn api.main:app --port 8103   # Windows: .venv\Scripts\python

# Web on :3103 (another terminal)
printf 'SERVER_BASE_URL=http://localhost:8103\nNEXT_PUBLIC_WS_BASE_URL=ws://localhost:8103\n' > .env.local
npm ci --legacy-peer-deps
npm run dev
```

Checks:

```bash
pytest tests -q --ignore=tests/unit/test_all_embedders.py --ignore=tests/unit/test_google_embedder.py --ignore=tests/api --ignore=tests/integration
npx tsc --noEmit && npm run lint && npm test
python eval/run_eval.py --api http://localhost:8103   # uses your Gemini quota
```

Locally on Windows, 3 upstream codemap tests fail because creating symlinks needs admin rights; they pass on Linux (CI runs them).

## Free-tier deploy and limits

Web on Vercel Hobby, API on Render free, no database. Step-by-step commands are in [DEPLOY.md](DEPLOY.md).

| Limit | What you will notice |
|---|---|
| Render free sleeps after 15 idle minutes | First visit shows "The free API server is waking up" for about a minute. |
| Render free disk is wiped on restart | Mapped repos are rebuilt on demand. |
| Gemini embeddings: 30k tokens/minute, about 1,000 requests a day | A small repo maps in 2 to 17 minutes; the whole demo can map only a handful of repos a day. |
| Repo cap | Public repos under 30 MB, 2,000 files and 350k tokens of text. |
| Daily caps | 3 new maps and 30 chat messages per visitor, 10 maps and 300 messages for everyone. Reset at 00:00 UTC. |

## Status

- Web app: deployed at https://repoguide-prafulla.vercel.app.
- API: ready to deploy (`render.yaml`, [DEPLOY.md](DEPLOY.md)); waiting on a Render API key. Until it is connected the live site shows "not connected to the RepoGuide API yet".

## License

MIT, like deepwiki-open. See [LICENSE](LICENSE).
