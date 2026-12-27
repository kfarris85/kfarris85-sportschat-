"""Opt-in browser check against the actual Orlando ESPN regular-season logs."""
import os
from playwright.sync_api import sync_playwright

URL = os.getenv("SPORTSCHAT_URL", "http://127.0.0.1:8765")
# Through ORL game 401811032, newest first, Eastern calendar dates.
DATES = "04-10 04-08 04-06 04-05 04-03 04-01 03-31 03-29 03-26 03-24".split()
SAMPLES = [
    ("Noah Penda", [0, 0, 0, "DNP", 0, 0, "DNP", 3, "DNP", 0],
     "1 hit in 7 eligible games · Streak 0 · 10 team games · 3 DNP · 0 unknown"),
    ("Colin Castleton", [3, 0, 0] + ["Missing"] * 6 + ["DNP"],
     "1 hit in 3 eligible games · Streak unavailable (missing results) · "
     "10 team games · 1 DNP · 6 unknown"),
]


def verify(page, player, points, summary):
    panel = page.locator("#history")
    option = panel.locator("option").filter(has_text=player)
    panel.locator("select").first.select_option(value=option.get_attribute("value"))
    panel.locator("input").fill("1")
    panel.locator("form button").click()
    panel.locator("h2").wait_for(timeout=120000)
    assert player in panel.locator("h2").inner_text()
    assert summary + " · 0 failed requests" in panel.inner_text(), panel.inner_text()
    rows = panel.locator("tbody tr").all()
    assert len(rows) == len(DATES)
    for row, date, value in zip(rows, DATES, points, strict=True):
        cells = row.locator("td").all_inner_texts()
        result = value if isinstance(value, str) else "Hit" if value >= 1 else "Miss"
        score = "—" if isinstance(value, str) else str(value)
        assert cells[0] == "2026-" + date and cells[2:] == [score, result], cells
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print(page.viewport_size["width"], player, summary, flush=True)


with sync_playwright() as playwright:
    proxy = os.getenv("HTTPS_PROXY")
    browser = playwright.chromium.launch(
        executable_path=os.getenv("CHROMIUM"),
        proxy={"server": proxy, "bypass": "localhost,127.0.0.1"} if proxy else None,
    )
    for width in (390, 1280):
        page = browser.new_page(viewport={"width": width, "height": 850},
                                timezone_id="Asia/Tokyo")
        page.goto(URL)
        page.select_option("#league", "NBA")
        page.fill("#day", "2026-04-10")
        page.click('[data-game="NBA:401811032"]')
        page.locator("table").first.wait_for()
        page.click('[data-page="streaks"]')
        for sample in SAMPLES:
            verify(page, *sample)
        page.close()
    browser.close()
