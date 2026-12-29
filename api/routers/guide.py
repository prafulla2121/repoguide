from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from api import limits
from api.logger import get_logger
from api.schemas.base import RepoRequestBase
from api.services.guide import explain_pr, new_joiner_path

logger = get_logger(__name__)
router = APIRouter(prefix="/guide", tags=["guide"])


class PrRequest(BaseModel):
    pr_url: str
    provider: str = "google"
    model: str | None = None


async def _run(bucket: str, http: Request, coro):
    limits.hit(bucket, http)
    try:
        result = await coro
    except ValueError as e:  # user-fixable: bad link, too big, model returned junk
        limits.refund(bucket, http)
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        limits.refund(bucket, http)
        logger.exception("guide request failed")
        raise HTTPException(status_code=502, detail=f"The model call failed: {e}")
    if result.get("cached"):
        limits.refund(bucket, http)
    return result


@router.post("/path")
async def joiner_path(request: RepoRequestBase, http: Request):
    """The 10 files a new joiner should read first, plus a 5-question quiz."""
    return await _run(
        "build",
        http,
        new_joiner_path(request.repo_url, request.type, request.token, request.provider, request.model),
    )


@router.post("/pr")
async def pr_explainer(request: PrRequest, http: Request):
    """Plain-English summary, files touched and risk notes for a public GitHub PR."""
    if not limits.provider_allowed(request.provider):
        raise HTTPException(status_code=400, detail="RepoGuide runs on free Gemini only.")
    return await _run("build", http, explain_pr(request.pr_url, request.provider, request.model))
