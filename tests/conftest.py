import os

# Upstream tests use local paths; RepoGuide blocks them in production.
os.environ.setdefault("REPOGUIDE_ALLOW_LOCAL", "1")
os.environ.setdefault("REPOGUIDE_PROVIDERS", "*")

import pytest

@pytest.fixture
def exclude_test_config(monkeypatch):
    from api.config import configs

    original_excluded_dirs: list[str] = configs["file_filters"]["excluded_dirs"].copy()
    original_excluded_dirs.remove("./temp/")
    original_excluded_dirs.remove("./tmp/")
    original_excluded_files = configs["file_filters"]["excluded_files"]

    monkeypatch.setitem(
        configs,
        name="file_filters",
        value={
            "excluded_dirs": original_excluded_dirs,
            "excluded_files": original_excluded_files,
        },
    )
    yield configs


@pytest.fixture(autouse=True)
def _fresh_daily_quotas(monkeypatch):
    """Each test starts with empty RepoGuide quota counters (they are process-global)."""
    from api import limits

    monkeypatch.setattr(limits, "_counts", limits.Counter())
