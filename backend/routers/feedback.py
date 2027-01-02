"""Settings → Send feedback (#512).

Someone who hit a problem can say so without a GitHub account. Rows land in
the feedback table with where they were sent from; the health dashboard reads
them by user_id next to that person's recent errors.
"""

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field, field_validator
from slowapi import Limiter

from auth_middleware import get_current_user, rate_limit_key
from db import get_service_db

limiter = Limiter(key_func=rate_limit_key)

router = APIRouter(tags=["feedback"])


class FeedbackRequest(BaseModel):
    message: str = Field(..., max_length=4000)
    page: str | None = Field(None, max_length=100)
    app_build: str | None = Field(None, max_length=100)
    device: str | None = Field(None, max_length=20)

    @field_validator("message")
    @classmethod
    def not_blank(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("message is empty")
        return v


@router.post("/feedback", status_code=201)
@limiter.limit("10/hour")
def send_feedback(
    request: Request,
    body: FeedbackRequest,
    user: dict = Depends(get_current_user),
):
    get_service_db().table("feedback").insert(
        {
            "user_id": user["user_id"],
            "message": body.message,
            "page": body.page,
            "app_build": body.app_build,
            "device": body.device,
        }
    ).execute()
    return {"status": "ok"}
