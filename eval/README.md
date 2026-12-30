# How RepoGuide is evaluated

The question: after RepoGuide maps a repo, does its chat give a new engineer correct answers about that code, and how long does the map take to build on the free tier?

## Repos

Three small public repos in three languages (see `REPOS.md` for the exact commits, file counts and sizes):

| Repo | Language | Why |
|---|---|---|
| pallets/itsdangerous | Python | Small library with real design decisions (key derivation, key rotation, timed tokens). |
| go-chi/chi | Go | HTTP router: request flow through middleware and a routing tree. |
| sindresorhus/ky | TypeScript | HTTP client with retry, timeout and hook logic spread over several files. |

## Questions (`questions.jsonl`)

25 questions: 9 on itsdangerous, 8 on chi, 8 on ky. They are the questions a new engineer asks in week one: where is X, what does Y do by default, what error do I get when Z, which file do I change. By our count about 21 of the 25 need the source code, not just the README.

Each line holds the question, a short reference answer, `must_mention` (the key facts a correct answer has to contain) and `evidence`, the `path:line-line` ranges that prove the reference at the pinned commit.

How the references were checked:

1. Each reference was written while reading the cited lines in a shallow clone at the commit in `REPOS.md`.
2. A script then re-opened every cited range and checked that each `must_mention` fact appears in it. Twelve facts did not match word for word (for example a file name, or a message built from two string parts). Each of those was opened and confirmed by hand.

## Running it

```bash
# API running on :8103 with a Gemini key in .env
python eval/run_eval.py --api http://localhost:8103
```

For each repo the script:

1. **Time to build the wiki**: submits `POST /wiki/tasks` and polls until the task is `completed`. The clock covers cloning, indexing every file with Gemini embeddings, planning the wiki and writing every page. It does not include cases where the wiki is already cached.
2. **Accuracy**: sends each question to `POST /chat/completions/stream` as a fresh one-turn chat (no history) and records the full answer.

## Grading

Each answer is graded by `gemini-2.5-flash` at temperature 0 against the reference and the `must_mention` facts:

- **correct** (1 point): states the reference's key facts, no wrong claim about them
- **partial** (0.5): some key facts right, at least one missing or garbled
- **wrong** (0): misses the point, contradicts the reference, or refuses

Accuracy = points / questions. Every verdict and full answer is saved in `results.json`, so any grade can be checked by hand. The partial and wrong verdicts were read by hand (see the README results section for what was found).

## Limits of this eval

- 25 questions on 3 small repos is a smoke test, not a benchmark. One question moves a repo's score by 11 to 13 points.
- An LLM judge can be lenient or strict; read `results.json` before trusting a single number.
- Build times depend on the free-tier embedding quota (30k tokens a minute). Bigger repos take longer mostly because of that pacing, not compute.
- Memory was measured on Windows (peak working set). Linux RSS on Render should be close but is not the same number.
