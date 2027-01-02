"""App health stats intake and the public totals (#508).

POST /usage takes one batch from the app and always answers 204: stats must
never fail or slow anything the person is doing, so a bad batch, a switched-off
intake or a database error are all dropped quietly (and logged).

GET /public/health serves the totals shown at thedeathofshuffle.com/health to
anyone, with no sign-in: counts only, small ones hidden (usage.public_totals).
There is no per-person view anywhere. The raw events are locked in the
database: their tables sit in a schema the REST API doesn't expose, and only
the service role may run the functions that read them (supabase/migrations/
20261231090000_create_usage_stats.sql).
"""

import json
import logging
import time

from fastapi import APIRouter, Depends, Query, Request, Response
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


# The public totals are built at most once per period per CACHE_SECONDS per
# function instance, and the CDN keeps them too, so page traffic can't load
# the database.
CACHE_SECONDS = 600
PERIODS = (1, 7, 30)
_cache: dict[int, tuple[float, dict]] = {}


def clear_cache():
    _cache.clear()


def _period(days: int) -> int:
    return next((p for p in PERIODS if days <= p), PERIODS[-1])


@router.get("/public/health")
@limiter.limit("60/minute")
def public_health(request: Request, days: int = Query(default=7)):
    days = _period(days)
    now = time.monotonic()
    hit = _cache.get(days)
    if hit is None or now - hit[0] > CACHE_SECONDS:
        try:
            raw = (
                get_service_db().rpc("usage_dashboard", {"p_days": days}).execute().data
            )
        except Exception:  # noqa: BLE001 - the page says it's unavailable
            logger.warning(
                "GET /public/health: could not read the totals", exc_info=True
            )
            return JSONResponse(
                {"detail": "unavailable"},
                status_code=503,
                headers={"Cache-Control": "public, max-age=60, s-maxage=60"},
            )
        hit = (now, usage.public_totals(raw))
        _cache[days] = hit
    return JSONResponse(
        hit[1],
        headers={
            "Cache-Control": f"public, max-age=300, s-maxage={CACHE_SECONDS}, stale-while-revalidate=3600"
        },
    )
