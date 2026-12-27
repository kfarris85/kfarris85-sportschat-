"""Opt-in release gate. Run during active games, outside fixture CI."""
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

version = json.loads((Path(__file__).parents[1] / "package.json").read_text())["version"]
url = os.getenv("SPORTSCHAT_URL", "http://127.0.0.1:8765")
league = os.getenv("LIVE_LEAGUE", "NHL").upper()


paths = {
    "EPL": "eng.1", "MLS": "usa.1", "NCAAF": "college-football",
    "NCAAB": "mens-college-basketball",
}


def scoreboard(response):
    code = paths.get(league, league.lower())
    return urlsplit(response.url).path.endswith(f"/{code}/scoreboard")


def verify(page, response):
    assert response.ok, response.status
    events = response.json()["events"]
    page.wait_for_function("document.querySelector('#refresh')?.disabled === false")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    observed = {}
    for event in events:
        status = event["status"]["type"]
        if status["state"] != "in":
            continue
        key = f'{league}:{event["id"]}'
        card = page.locator(f'.card:has([data-game="{key}"])')
        teams = sorted(event["competitions"][0]["competitors"], key=lambda t: t["homeAway"])
        scores = [str(t["score"]) for t in teams]
        detail = status["shortDetail"]
        assert card.locator(".live").text_content() == f"{league} · {detail}", (key, detail, card.inner_text())
        assert card.locator(".score b").all_inner_texts() == scores, key
        assert "ESPN direct · retrieved" in card.inner_text(), key
        observed[key] = (detail, scores)
    assert observed, f"No active {league} game to verify"
    print(page.viewport_size["width"], response.headers.get("date"), observed, flush=True)
    return observed


with sync_playwright() as playwright:
    proxy = os.getenv("HTTPS_PROXY")
    browser = playwright.chromium.launch(
        executable_path=os.getenv("CHROMIUM"),
        proxy={"server": proxy, "bypass": "localhost,127.0.0.1"} if proxy else None,
    )
    for width in (390, 1280):
        page = browser.new_page(viewport={"width": width, "height": 850},
                                timezone_id="Asia/Tokyo")
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url)
        assert version in page.locator("footer").inner_text()
        page.wait_for_function("document.querySelector('#refresh')?.disabled === false")
        with page.expect_response(scoreboard) as first:
            page.select_option("#league", league)
        before = verify(page, first.value)
        # Soccer clocks may advance only once per minute. Check every sample.
        for _ in range(3):
            with page.expect_response(scoreboard, timeout=60000) as following:
                pass
            after = verify(page, following.value)
            if any(before[k] != after[k] for k in before.keys() & after.keys()):
                break
        else:
            raise AssertionError("No game advanced across three refreshes")
        assert not errors, errors
        page.close()
    browser.close()
