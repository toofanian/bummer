"""App health stats intake and the owner-only dashboard (#508).

POST /usage takes one batch from the app and always answers 204: stats must
never fail or slow anything the person is doing, so a bad batch, a switched-off
intake or a database error are all dropped quietly (and logged).

GET /admin/health and GET /admin/health/people/{id} answer 404 to everyone but
the owners in OWNER_USER_IDS. The data itself is also locked in the database:
its tables sit in a schema the REST API doesn't expose, and only the service
role may run the functions that read them (supabase/migrations/
20261231090000_create_usage_stats.sql).
"""

import json
import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse
from slowapi import Limiter

import usage
from auth_middleware import get_current_user, rate_limit_key
from db import get_service_db

logger = logging.getLogger(__name__)

limiter = Limiter(key_func=rate_limit_key)
router = APIRouter(tags=["usage"])


@router.post("/usage", status_code=204)
@limiter.limit("30/minute")
async def record_usage(request: Request, user: dict = Depends(get_current_user)):
    if not usage.collecting():
        return Response(status_code=204)
    try:
        body = json.loads(await request.body())
    except ValueError:
        return Response(status_code=204)
    if not isinstance(body, dict):
        return Response(status_code=204)
    events = usage.clean_events(body.get("events"))
    if not events:
        return Response(status_code=204)
    try:
        get_service_db().rpc(
            "record_usage",
            {
                "p_user": user["user_id"],
                "p_device": usage.clean_device(body.get("device")),
                "p_build": usage.clean_build(body.get("build")),
                "p_events": events,
            },
        ).execute()
    except Exception:  # noqa: BLE001 - stats never fail a request
        logger.warning("POST /usage: could not record a batch", exc_info=True)
    return Response(status_code=204)


def _require_owner(user: dict = Depends(get_current_user)) -> dict:
    # 404, not 403: the dashboard doesn't exist for anyone else.
    if not usage.is_owner(user.get("user_id")):
        raise HTTPException(status_code=404, detail="Not Found")
    return user


@router.get("/admin/health")
def health_dashboard(
    days: int = Query(default=7),
    _owner: dict = Depends(_require_owner),
):
    days = min(max(days, 1), 30)
    data = get_service_db().rpc("usage_dashboard", {"p_days": days}).execute().data
    return JSONResponse(data, headers={"Cache-Control": "no-store"})


@router.get("/admin/health/people/{anon_id}")
def health_person(anon_id: str, _owner: dict = Depends(_require_owner)):
    try:
        anon = str(uuid.UUID(anon_id))
    except ValueError:
        raise HTTPException(status_code=404, detail="Not Found") from None
    data = get_service_db().rpc("usage_person", {"p_anon": anon}).execute().data
    return JSONResponse(data, headers={"Cache-Control": "no-store"})
