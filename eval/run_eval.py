"""RepoGuide eval: time-to-build-wiki per repo, then answer accuracy on questions.jsonl.

Usage (API running on :8103, GOOGLE_API_KEY in env or .env for the judge):
    python eval/run_eval.py [--api http://localhost:8103]

Writes eval/results.json and prints a Markdown table. Method: see eval/README.md.
"""

import argparse
import json
import os
import time
from pathlib import Path

import requests
from dotenv import load_dotenv

HERE = Path(__file__).parent
JUDGE_MODEL = "gemini-2.5-flash"
JUDGE_PROMPT = """You grade answers about a codebase. Compare the ANSWER to the REFERENCE.
"correct": states the reference's key facts (wording may differ) with no wrong claim about them.
"partial": gets some key facts right but misses or garbles at least one.
"wrong": misses the main point, contradicts the reference, or refuses.
Key facts that should appear: {must}

QUESTION: {q}
REFERENCE: {ref}
ANSWER: {ans}

Reply with JSON only: {{"verdict": "correct|partial|wrong", "why": "<one sentence>"}}"""
SCORE = {"correct": 1.0, "partial": 0.5, "wrong": 0.0}


def build_wiki(api: str, repo_url: str) -> dict:
    owner, repo = repo_url.rstrip("/").split("/")[-2:]
    body = {"repo_url": repo_url, "type": "github", "owner": owner, "repo": repo}
    t0 = time.time()
    sub = requests.post(f"{api}/wiki/tasks", json=body, timeout=60).json()
    if sub.get("from_cache"):
        return {"seconds": None, "status": "cached (delete the wiki cache to time it)"}
    while True:
        time.sleep(5)
        st = requests.get(f"{api}/wiki/tasks/{sub['task_id']}", timeout=30).json()
        if st["status"] in ("completed", "failed"):
            return {"seconds": round(time.time() - t0, 1), "status": st["status"],
                    "pages": st.get("pages_total"), "error": st.get("error")}


def ask(api: str, repo_url: str, question: str) -> tuple[str, float]:
    body = {"repo_url": repo_url, "type": "github", "messages": [{"role": "user", "content": question}]}
    t0 = time.time()
    r = requests.post(f"{api}/chat/completions/stream", json=body, timeout=600, stream=True)
    r.raise_for_status()
    text = "".join(chunk.decode("utf-8", "replace") for chunk in r.iter_content(chunk_size=None))
    return text, round(time.time() - t0, 1)


def judge(model, q: dict, answer: str) -> dict:
    prompt = JUDGE_PROMPT.format(must=", ".join(q["must_mention"]), q=q["question"], ref=q["reference"], ans=answer[:12000])
    for attempt in range(5):
        try:
            text = model.generate_content(prompt, generation_config={"temperature": 0}).text
            return json.loads(text[text.find("{"): text.rfind("}") + 1])
        except Exception as e:  # 429s on the free tier: wait and retry
            time.sleep(15 * (attempt + 1))
            last = e
    return {"verdict": "wrong", "why": f"judge failed: {last}"}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--api", default="http://localhost:8103")
    ap.add_argument("--repos", nargs="*", help="only (re)run these repo URLs; keep the rest of results.json")
    args = ap.parse_args()
    load_dotenv(HERE.parent / ".env")
    import google.generativeai as genai

    genai.configure(api_key=os.environ.get("GOOGLE_API_KEY") or os.environ["GEMINI_API_KEY"])
    model = genai.GenerativeModel(JUDGE_MODEL)

    questions = [json.loads(line) for line in (HERE / "questions.jsonl").read_text(encoding="utf-8").splitlines() if line.strip()]
    repos = list(dict.fromkeys(q["repo"] for q in questions))
    path = HERE / "results.json"
    out = json.loads(path.read_text(encoding="utf-8")) if path.exists() and args.repos else {"builds": {}, "answers": []}
    run = args.repos or repos
    rerun_ids = {q["id"] for q in questions if q["repo"] in run}
    out["answers"] = [a for a in out["answers"] if a["id"] not in rerun_ids]
    for repo in run:
        out["builds"][repo] = build_wiki(args.api, repo)
        print(repo, out["builds"][repo], flush=True)
    for q in [q for q in questions if q["id"] in rerun_ids]:
        answer, secs = ask(args.api, q["repo"], q["question"])
        verdict = judge(model, q, answer)
        out["answers"].append({"id": q["id"], "seconds": secs, **verdict, "answer": answer})
        print(q["id"], verdict.get("verdict"), secs, flush=True)
        (HERE / "results.json").write_text(json.dumps(out, indent=2), encoding="utf-8")

    print("\n| Repo | Questions | Correct | Partial | Wrong | Accuracy | Wiki build (s) | Pages |")
    print("|---|---|---|---|---|---|---|---|")
    total = []
    for repo in repos:
        ids = {q["id"] for q in questions if q["repo"] == repo}
        rows = [a for a in out["answers"] if a["id"] in ids]
        if not rows:
            continue
        v = [a.get("verdict") for a in rows]
        acc = sum(SCORE.get(x, 0) for x in v) / len(rows)
        total += v
        b = out["builds"].get(repo, {})
        print(f"| {repo.split('github.com/')[1]} | {len(rows)} | {v.count('correct')} | {v.count('partial')} | {v.count('wrong')} | {acc:.0%} | {b.get('seconds')} | {b.get('pages')} |")
    acc = sum(SCORE.get(x, 0) for x in total) / len(total)
    print(f"| **All** | {len(total)} | {total.count('correct')} | {total.count('partial')} | {total.count('wrong')} | **{acc:.0%}** | | |")


if __name__ == "__main__":
    main()
