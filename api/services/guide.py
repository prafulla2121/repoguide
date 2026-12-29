"""RepoGuide features: the new-joiner path and the PR explainer.

Both ask Gemini for JSON, then check the answer against real data (files that
exist in the clone, files GitHub says the PR touched) so the UI never shows a
made-up path.
"""

import asyncio
import json
import os
import re
import urllib.error
import urllib.request
from urllib.parse import urlparse

from api.chat import ChatStreamer
from api.config import get_model_config
from api.repository import Repo
from api.services.wiki.content import RepoUrlContext, generate_file_url
from api.services.wiki.structure import detect_default_branch, read_repo_file_tree

PATH_FILES = 10
QUIZ_QUESTIONS = 5
FILE_HEAD_LINES = 160
CONTEXT_CHARS = 60_000

# shortcut: in-memory cache, lost on restart; persist next to the wiki cache if restarts get frequent.
_cache: dict[tuple, dict] = {}


async def ask_llm(prompt: str, provider: str = "google", model: str | None = None) -> str:
    cfg = get_model_config(provider, model)["model_kwargs"]
    streamer = ChatStreamer.create(provider=provider, model=model, model_config=cfg)
    return "".join([chunk async for chunk in streamer.respond_stream(prompt)])


def parse_json(text: str) -> dict:
    """Pull the first JSON object out of a model reply (it may add fences or prose)."""
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end <= start:
        raise ValueError("The model did not return JSON. Try again in a minute.")
    return json.loads(text[start : end + 1])


# ---------- new-joiner path ----------


def _pick_prompt(name: str, files: list[str], readme: str) -> str:
    tree = "\n".join(files[:1500])
    return f"""You are onboarding a new engineer to the repository {name}.
Pick the {PATH_FILES} source files they should read first, in reading order:
start with the entry point and core data types, then the main flow, then the important edges.
Prefer real code over docs, lock files, tests and generated files. Use paths exactly as listed.

<file_tree>
{tree}
</file_tree>
<readme>
{readme[:6000]}
</readme>

Reply with JSON only: {{"files": ["path/one", "path/two", ...]}}"""


def _path_prompt(name: str, picked: list[str], contents: str) -> str:
    return f"""You are onboarding a new engineer to the repository {name}.
Below are the first lines of the files they will read, in this order: {", ".join(picked)}.

{contents}

Write JSON only, with this shape:
{{"files": [{{"path": "<one of the paths above>", "reason": "<one plain sentence: what this file is and why read it now>"}}],
 "quiz": [{{"question": "<question>", "answer": "<one or two sentences>", "file": "<path that proves the answer>"}}]}}
Rules: keep the given file order. Exactly {QUIZ_QUESTIONS} quiz questions, each answerable only from the code shown,
about how this codebase works (flow, defaults, error handling, where things live), not trivia. No markdown."""


def _read_heads(root: str, paths: list[str]) -> str:
    parts, used = [], 0
    for p in paths:
        try:
            with open(os.path.join(root, p), encoding="utf-8", errors="replace") as f:
                head = "".join(f.readlines()[:FILE_HEAD_LINES])
        except OSError:
            continue
        block = f"<file path=\"{p}\">\n{head}\n</file>\n"
        if used + len(block) > CONTEXT_CHARS:
            break
        parts.append(block)
        used += len(block)
    return "\n".join(parts)


async def new_joiner_path(repo_url: str, repo_type: str, token: str | None, provider: str, model: str | None) -> dict:
    key = ("path", repo_url, provider, model)
    if key in _cache:
        return {**_cache[key], "cached": True}

    repo = Repo(repo_url, repo_type, access_token=token)
    if not repo.downloaded:
        await asyncio.to_thread(repo.download)
    files, readme = await asyncio.to_thread(read_repo_file_tree, repo.save_path)
    files = [f.replace("\\", "/") for f in files]  # Windows dev boxes
    known = set(files)

    picked_raw = parse_json(await ask_llm(_pick_prompt(repo.name, files, readme), provider, model)).get("files", [])
    picked = [p for p in dict.fromkeys(str(p).strip().removeprefix("./") for p in picked_raw) if p in known][:PATH_FILES]
    if not picked:
        raise ValueError("Could not find readable source files in this repository.")

    answer = parse_json(await ask_llm(_path_prompt(repo.name, picked, _read_heads(repo.save_path, picked)), provider, model))
    ctx = RepoUrlContext(type=repo_type, repo_url=repo_url.rstrip("/").removesuffix(".git"),
                         default_branch=await asyncio.to_thread(detect_default_branch, repo.save_path))
    reasons = {f.get("path"): f.get("reason", "") for f in answer.get("files", []) if isinstance(f, dict)}
    result = {
        "repo": repo.name,
        "files": [{"path": p, "reason": reasons.get(p, ""), "url": generate_file_url(p, ctx)} for p in picked],
        "quiz": [
            {"question": q["question"], "answer": q["answer"], "file": q.get("file") if q.get("file") in known else None}
            for q in answer.get("quiz", [])
            if isinstance(q, dict) and q.get("question") and q.get("answer")
        ][:QUIZ_QUESTIONS],
    }
    _cache[key] = result
    return {**result, "cached": False}


# ---------- PR explainer ----------

PR_RE = re.compile(r"^/([\w.-]+)/([\w.-]+)/pull/(\d+)/?")
PATCH_CHARS = 3_000


def parse_pr_url(pr_url: str) -> tuple[str, str, int]:
    u = urlparse(pr_url.strip())
    m = PR_RE.match(u.path)
    if u.scheme != "https" or u.hostname != "github.com" or not m:
        raise ValueError("Paste a public GitHub pull request link, like https://github.com/owner/repo/pull/123.")
    return m.group(1), m.group(2), int(m.group(3))


def _github(path: str) -> dict | list:
    req = urllib.request.Request(f"https://api.github.com{path}", headers={"Accept": "application/vnd.github+json"})
    if os.environ.get("GITHUB_TOKEN"):
        req.add_header("Authorization", f"Bearer {os.environ['GITHUB_TOKEN']}")
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        if e.code == 404:
            raise ValueError("That pull request was not found. Is the repository public?") from e
        if e.code == 403:
            raise ValueError("GitHub is rate-limiting RepoGuide right now. Try again in a few minutes.") from e
        raise


def _pr_prompt(pr: dict, files: list[dict]) -> str:
    diffs, used = [], 0
    for f in files:
        patch = (f.get("patch") or "(binary or too large to show)")[:PATCH_CHARS]
        block = f"### {f['filename']} ({f['status']}, +{f['additions']}/-{f['deletions']})\n{patch}\n"
        if used + len(block) > CONTEXT_CHARS:
            diffs.append(f"### {f['filename']} (diff not shown)\n")
            continue
        diffs.append(block)
        used += len(block)
    return f"""Explain this GitHub pull request to an engineer who just joined the team.

Title: {pr.get("title")}
Description:
{(pr.get("body") or "(none)")[:4000]}

Diff:
{"".join(diffs)}

Reply with JSON only:
{{"summary": "<3-5 plain-English sentences: what changes, why, and how>",
 "risks": ["<specific risk a reviewer should check, naming the file>", ...],
 "file_notes": {{"<filename>": "<one short sentence on what changed in it>"}}}}
Give 1-5 risks; say "No notable risks" as the only item if the change is trivial. No markdown."""


async def explain_pr(pr_url: str, provider: str = "google", model: str | None = None) -> dict:
    owner, repo, number = parse_pr_url(pr_url)
    pr = await asyncio.to_thread(_github, f"/repos/{owner}/{repo}/pulls/{number}")
    key = ("pr", owner, repo, number, pr.get("head", {}).get("sha"), provider, model)
    if key in _cache:
        return {**_cache[key], "cached": True}

    # shortcut: first 100 files only; page through /files if huge PRs matter.
    files = await asyncio.to_thread(_github, f"/repos/{owner}/{repo}/pulls/{number}/files?per_page=100")
    answer = parse_json(await ask_llm(_pr_prompt(pr, files), provider, model))
    notes = answer.get("file_notes") or {}
    result = {
        "title": pr.get("title"),
        "url": pr.get("html_url"),
        "author": (pr.get("user") or {}).get("login"),
        "state": "merged" if pr.get("merged_at") else pr.get("state"),
        "additions": pr.get("additions"),
        "deletions": pr.get("deletions"),
        "summary": answer.get("summary", ""),
        "risks": [str(r) for r in answer.get("risks", [])][:5],
        "files": [
            {"path": f["filename"], "status": f["status"], "additions": f["additions"],
             "deletions": f["deletions"], "note": notes.get(f["filename"], "")}
            for f in files
        ],
    }
    _cache[key] = result
    return {**result, "cached": False}
