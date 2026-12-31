"""Album plays from Spotify's recently played list (#419)."""

from datetime import datetime, timedelta, timezone

from album_listens import album_plays_from_recent

T0 = datetime(2026, 12, 27, 12, 0, tzinfo=timezone.utc)
MIN = 60_000


def item(n, end_min, album="a1", duration_min=4, disc=1, total=10, context=True):
    """A recently played entry; played_at is when the track stopped playing."""
    return {
        "played_at": (T0 + timedelta(minutes=end_min))
        .isoformat()
        .replace("+00:00", "Z"),
        "context": {"uri": f"spotify:album:{album}", "type": "album"}
        if context
        else None,
        "track": {
            "duration_ms": duration_min * MIN,
            "track_number": n,
            "disc_number": disc,
            "album": {"id": album, "total_tracks": total},
        },
    }


def recent(*items):
    """Spotify lists newest first."""
    return list(reversed(items))


def test_three_tracks_in_a_row_played_through_count_once():
    plays = album_plays_from_recent(
        recent(item(1, 4), item(2, 8), item(3, 12), item(4, 16))
    )
    assert len(plays) == 1
    play = plays[0]
    assert play["album_id"] == "a1"
    # Counted when the third complete track ended. The first track has no
    # earlier entry to show it played through, so the run starts at track 2.
    assert play["counted_at"] == T0 + timedelta(minutes=16)
    assert play["start"] == T0 + timedelta(minutes=4)
    assert play["end"] == T0 + timedelta(minutes=16)


def test_two_tracks_do_not_count():
    assert album_plays_from_recent(recent(item(1, 4), item(2, 8), item(3, 12))) == []


def test_a_track_cut_short_breaks_the_run():
    # Track 3 stopped after 1 minute (skipped), the rest played through.
    plays = album_plays_from_recent(
        recent(item(1, 4), item(2, 8), item(3, 9), item(4, 13), item(5, 17))
    )
    assert plays == []


def test_pauses_are_fine():
    # A 30-minute pause during track 3.
    plays = album_plays_from_recent(
        recent(item(1, 4), item(2, 8), item(3, 42), item(4, 46))
    )
    assert len(plays) == 1


def test_a_missing_track_breaks_the_run():
    # Track 3 was skipped before Spotify listed it.
    plays = album_plays_from_recent(
        recent(item(1, 4), item(2, 8), item(4, 12), item(5, 16))
    )
    assert plays == []


def test_something_else_in_between_breaks_the_run():
    plays = album_plays_from_recent(
        recent(
            item(1, 4), item(2, 8), item(1, 12, album="b2"), item(3, 16), item(4, 20)
        )
    )
    assert plays == []


def test_tracks_not_played_from_the_album_do_not_count():
    plays = album_plays_from_recent(
        recent(*(item(n, 4 * n, context=False) for n in range(1, 6)))
    )
    assert plays == []


def test_a_new_disc_carries_on_the_run():
    plays = album_plays_from_recent(
        recent(item(9, 4), item(10, 8), item(1, 12, disc=2), item(2, 16, disc=2))
    )
    assert len(plays) == 1


def test_one_long_listen_is_one_play():
    plays = album_plays_from_recent(recent(*(item(n, 4 * n) for n in range(1, 11))))
    assert len(plays) == 1


def test_playing_the_album_again_is_another_play():
    first = [item(n, 4 * n) for n in range(1, 11)]
    second = [item(n, 40 + 4 * n) for n in range(1, 11)]
    assert len(album_plays_from_recent(recent(*first, *second))) == 2


def test_albums_with_fewer_than_three_tracks_need_every_track():
    two = dict(total=2)
    lead_in = item(7, 4, album="b2")
    assert (
        len(
            album_plays_from_recent(
                recent(lead_in, item(1, 8, **two), item(2, 12, **two))
            )
        )
        == 1
    )
    assert album_plays_from_recent(recent(lead_in, item(2, 12, **two))) == []
    one = dict(total=1)
    assert len(album_plays_from_recent(recent(lead_in, item(1, 8, **one)))) == 1


def test_bad_entries_are_skipped():
    broken = {"played_at": None, "track": None}
    plays = album_plays_from_recent(
        recent(item(1, 4), item(2, 8), broken, item(3, 12), item(4, 16))
    )
    assert plays == []
