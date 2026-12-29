"""RepoGuide free-tier guards: public-URL check, repo size cap, daily quotas.

Everything here exists so one free Gemini key and one 512 MB Render box survive
strangers on the internet.
"""

import json
import os
import shutil
import time
import urllib.request
from collections import Counter
from urllib.parse import urlparse

from fastapi import HTTPException
from starlette.requests import HTTPConnection


def _num(name: str, default: float) -> float:
    try:
        return float(os.environ.get(name, default))
    except ValueError:
        return default


MAX_REPO_MB = _num("REPOGUIDE_MAX_REPO_MB", 30)
MAX_REPO_FILES = int(_num("REPOGUIDE_MAX_REPO_FILES", 2000))
# Free Gemini embeddings allow ~30k tokens/minute, so this is roughly "indexes in under 20 minutes".
MAX_EMBED_TOKENS = int(_num("REPOGUIDE_MAX_EMBED_TOKENS", 350_000))
ALLOW_LOCAL = os.environ.get("REPOGUIDE_ALLOW_LOCAL", "").lower() in {"1", "true"}
PUBLIC_HOSTS = {"github.com", "gitlab.com", "bitbucket.org"}
# Free tier only: Gemini. "*" allows every upstream provider (tests, self-hosting).
PROVIDERS = os.environ.get("REPOGUIDE_PROVIDERS", "google").split(",")

# bucket -> (per IP per day, everyone per day)
QUOTAS = {
    # Free Gemini embeddings allow ~1,000 chunks a day for the whole key, which is a handful of repos.
    "build": (int(_num("REPOGUIDE_DAILY_BUILDS_PER_IP", 3)), int(_num("REPOGUIDE_DAILY_BUILDS", 10))),
    "chat": (int(_num("REPOGUIDE_DAILY_CHATS_PER_IP", 30)), int(_num("REPOGUIDE_DAILY_CHATS", 300))),
}


class RepoTooLargeError(ValueError):
    pass


def provider_allowed(provider: str) -> bool:
    return "*" in PROVIDERS or provider in PROVIDERS


def check_repo_url(repo_url: str, repo_type: str) -> None:
    """Reject server-local paths and unknown hosts unless local mode is on."""
    if ALLOW_LOCAL:
        return
    u = urlparse(repo_url.strip())
    if repo_type == "local" or u.scheme != "https" or (u.hostname or "").lower() not in PUBLIC_HOSTS:
        raise ValueError("Paste a public https link from github.com, gitlab.com or bitbucket.org.")


def _too_large(what: str) -> RepoTooLargeError:
    return RepoTooLargeError(
        f"This repository is too big for the free tier ({what}). "
        f"RepoGuide maps repos under {MAX_REPO_MB:g} MB and {MAX_REPO_FILES} files. "
        "Try a smaller repo, or run RepoGuide locally with higher REPOGUIDE_MAX_REPO_* limits."
    )


def precheck_github(repo_url: str, token: str | None = None) -> None:
    """Cheap check before cloning: GitHub's size includes history, so allow 5x slack.

    Fails open on API errors (rate limit, network); the real check runs after clone.
    """
    parts = urlparse(repo_url).path.strip("/").removesuffix(".git").split("/")
    if len(parts) < 2:
        return
    req = urllib.request.Request(f"https://api.github.com/repos/{parts[0]}/{parts[1]}")
    if token or os.environ.get("GITHUB_TOKEN"):
        req.add_header("Authorization", f"Bearer {token or os.environ['GITHUB_TOKEN']}")
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            size_mb = json.load(r).get("size", 0) / 1024
    except Exception:
        return
    if size_mb > MAX_REPO_MB * 5:
        raise _too_large(f"about {size_mb:.0f} MB on GitHub")


def tree_stats(path: str) -> tuple[int, int]:
    """(file count, total bytes) of a checkout, ignoring .git."""
    files = size = 0
    for root, dirs, names in os.walk(path):
        dirs[:] = [d for d in dirs if d != ".git"]
        for n in names:
            p = os.path.join(root, n)
            if not os.path.islink(p):
                files += 1
                size += os.path.getsize(p)
    return files, size


def enforce_embed_budget(documents: list) -> None:
    """Refuse to index more text than the free embedding quota can handle in one sitting."""
    total = sum(d.meta_data.get("token_count", 0) for d in documents)
    if total > MAX_EMBED_TOKENS:
        raise RepoTooLargeError(
            f"This repository has about {total // 1000}k tokens of text to index; the free tier handles "
            f"{MAX_EMBED_TOKENS // 1000}k per repo. Try a smaller repo, or exclude folders (tests, docs, examples) in the settings."
        )


def enforce_tree_cap(path: str) -> None:
    """Delete the clone and raise if it is over the cap."""
    files, size = tree_stats(path)
    mb = size / 1024 / 1024
    if files > MAX_REPO_FILES or mb > MAX_REPO_MB:
        shutil.rmtree(path, ignore_errors=True)
        raise _too_large(f"{files} files, {mb:.1f} MB")


# shortcut: counters live in memory, so a restart (Render sleep) resets them; move to Redis/Neon if abused.
_counts: Counter = Counter()


def client_ip(conn: HTTPConnection) -> str:
    # The web app forwards the viewer's IP in X-Forwarded-For; first entry is the client.
    # shortcut: spoofable by direct callers, which is why the global cap below also exists.
    fwd = conn.headers.get("x-forwarded-for", "").split(",")[0].strip()
    return fwd or (conn.client.host if conn.client else "unknown")


def hit(bucket: str, conn: HTTPConnection) -> None:
    """Count one use, or raise 429 if today's per-IP or global cap is spent."""
    day = time.strftime("%Y-%m-%d", time.gmtime())
    per_ip, total = QUOTAS[bucket]
    ip_key, all_key = (day, bucket, client_ip(conn)), (day, bucket, "*")
    if _counts[ip_key] >= per_ip or _counts[all_key] >= total:
        who = "you" if _counts[ip_key] >= per_ip else "everyone on this free demo"
        raise HTTPException(
            status_code=429,
            detail=f"Daily limit reached for {who} ({bucket}). It resets at 00:00 UTC.",
        )
    _counts[ip_key] += 1
    _counts[all_key] += 1


def refund(bucket: str, conn: HTTPConnection) -> None:
    day = time.strftime("%Y-%m-%d", time.gmtime())
    for key in ((day, bucket, client_ip(conn)), (day, bucket, "*")):
        if _counts[key] > 0:
            _counts[key] -= 1
