"""Tests for RepoGuide's additions: guards, quotas, new-joiner path, PR explainer."""

import asyncio
import json

import pytest
from fastapi import HTTPException
from starlette.requests import Request

from api import limits
from api.services import guide


def _req(ip: str) -> Request:
    return Request({"type": "http", "headers": [(b"x-forwarded-for", f"{ip}, 10.0.0.1".encode())], "client": ("10.0.0.1", 1)})


def test_check_repo_url_blocks_local_and_unknown_hosts(monkeypatch):
    monkeypatch.setattr(limits, "ALLOW_LOCAL", False)
    limits.check_repo_url("https://github.com/pallets/itsdangerous", "github")
    for url, kind in [("/etc", "local"), ("C:/Windows", "github"), ("http://github.com/a/b", "github"), ("https://evil.example/a/b", "github")]:
        with pytest.raises(ValueError):
            limits.check_repo_url(url, kind)


def test_tree_cap_deletes_oversized_clone(tmp_path, monkeypatch):
    monkeypatch.setattr(limits, "MAX_REPO_FILES", 3)
    for i in range(5):
        (tmp_path / f"f{i}.py").write_text("x")
    with pytest.raises(limits.RepoTooLargeError, match="5 files"):
        limits.enforce_tree_cap(str(tmp_path))
    assert not tmp_path.exists()


def test_tree_cap_ignores_git_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(limits, "MAX_REPO_FILES", 1)
    (tmp_path / ".git").mkdir()
    (tmp_path / ".git" / "objects").write_text("x" * 100)
    (tmp_path / "main.py").write_text("x")
    limits.enforce_tree_cap(str(tmp_path))
    assert limits.tree_stats(str(tmp_path)) == (1, 1)


def test_daily_quota_per_ip_refund_and_global(monkeypatch):
    monkeypatch.setattr(limits, "_counts", limits.Counter())
    monkeypatch.setitem(limits.QUOTAS, "build", (2, 3))
    a, b = _req("1.1.1.1"), _req("2.2.2.2")
    limits.hit("build", a)
    limits.hit("build", a)
    with pytest.raises(HTTPException) as e:
        limits.hit("build", a)
    assert e.value.status_code == 429 and "you" in e.value.detail
    limits.refund("build", a)
    limits.hit("build", a)  # refunded slot is usable again
    limits.hit("build", b)  # third overall
    with pytest.raises(HTTPException) as e:
        limits.hit("build", b)
    assert "everyone" in e.value.detail


def test_parse_pr_url():
    assert guide.parse_pr_url("https://github.com/pallets/itsdangerous/pull/372") == ("pallets", "itsdangerous", 372)
    assert guide.parse_pr_url("https://github.com/a/b/pull/9/files") == ("a", "b", 9)
    for bad in ["https://github.com/a/b/issues/1", "https://gitlab.com/a/b/pull/1", "http://github.com/a/b/pull/1"]:
        with pytest.raises(ValueError):
            guide.parse_pr_url(bad)


def test_parse_json_tolerates_fences_and_prose():
    assert guide.parse_json('Sure!\n```json\n{"a": [1, {"b": 2}]}\n```') == {"a": [1, {"b": 2}]}
    with pytest.raises(ValueError):
        guide.parse_json("no json here")


def test_new_joiner_path_drops_invented_files(tmp_path, monkeypatch):
    (tmp_path / "src").mkdir()
    (tmp_path / "src" / "app.py").write_text("def main():\n    return 1\n")
    (tmp_path / "src" / "util.py").write_text("X = 1\n")
    replies = iter([
        json.dumps({"files": ["./src/app.py", "src/ghost.py", "src/util.py", "src/app.py"]}),
        json.dumps({
            "files": [{"path": "src/app.py", "reason": "Entry point."}, {"path": "src/util.py", "reason": "Shared constant."}],
            "quiz": [{"question": "What does main return?", "answer": "1", "file": "src/app.py"},
                     {"question": "Q2", "answer": "A2", "file": "nope.py"}],
        }),
    ])

    async def fake_llm(prompt, provider="google", model=None):
        return next(replies)

    monkeypatch.setattr(guide, "ask_llm", fake_llm)
    monkeypatch.setattr(guide, "_cache", {})
    out = asyncio.run(guide.new_joiner_path(str(tmp_path), "local", None, "google", None))
    assert [f["path"] for f in out["files"]] == ["src/app.py", "src/util.py"]
    assert out["files"][0]["reason"] == "Entry point."
    assert out["quiz"][0]["file"] == "src/app.py" and out["quiz"][1]["file"] is None
    assert asyncio.run(guide.new_joiner_path(str(tmp_path), "local", None, "google", None))["cached"] is True


def test_embed_budget(monkeypatch):
    from types import SimpleNamespace

    monkeypatch.setattr(limits, "MAX_EMBED_TOKENS", 100)
    doc = lambda n: SimpleNamespace(meta_data={"token_count": n})  # noqa: E731
    limits.enforce_embed_budget([doc(60), doc(40)])
    with pytest.raises(limits.RepoTooLargeError, match="tokens"):
        limits.enforce_embed_budget([doc(60), doc(41)])
