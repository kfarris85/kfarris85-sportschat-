"""Synthetic Eastern midnight rollover and offline replay."""
import datetime
import os
from playwright.sync_api import expect, sync_playwright

url = os.getenv('SPORTSCHAT_URL', 'http://127.0.0.1:8765')
game = dict(id='801', date='2026-12-31T03:00Z',
            status={'type': {'state': 'in', 'shortDetail': 'OT'}},
            competitions=[{'competitors': [
                dict(team=dict(id='1', displayName='Away'), homeAway='away', score='97'),
                dict(team=dict(id='2', displayName='Home'), homeAway='home', score='97')]}])

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    for width in (320, 390, 1280):
        page = browser.new_page(viewport={'width': width, 'height': 800}, timezone_id='Asia/Tokyo')
        offline = False
        fallback = None

        def intercept(route):
            target = route.request.url
            if target.startswith(url):
                return route.continue_()
            if fallback and target.startswith('https://raw.githubusercontent.com/'):
                return route.fulfill(json=fallback)
            if offline or 'scoreboard?' not in target:
                return route.abort()
            return route.fulfill(json={'events': [game] if '/nba/' in target else []})

        page.route('**/*', intercept)
        page.clock.install(time=datetime.datetime(2026, 12, 31, 4, 59, 40, tzinfo=datetime.timezone.utc))
        page.goto(url)
        scores = page.locator('.score b')
        expect(scores).to_have_text(['97', '97'])
        offline = True
        page.clock.fast_forward(46000)
        expect(page.locator('#day')).to_have_value('2026-12-31')
        expect(scores).to_have_count(0)
        page.locator('#overnight').click(timeout=3000)
        expect(page.locator('#day')).to_have_value('2026-12-30')
        expect(scores).to_have_text(['97', '97'])
        expect(page.locator('.live')).to_have_count(0)
        page.clock.fast_forward(135000)
        expect(page.locator('#board')).to_contain_text('STALE')
        assert page.evaluate('document.body.scrollWidth<=innerWidth')
        page.click('#today')
        expect(page.locator('#day')).to_have_value('2026-12-31')
        expect(scores).to_have_count(0)
        # A new tab has no lastReports. Only the prior Eastern slate is available.
        fallback = dict(schemaVersion=1, feeds=[dict(
            league='NBA', day='2026-12-30', ok=True, observedAt='2026-12-31T04:50:00Z',
            events=[dict(id='801', league='NBA', start=game['date'], status='in', teams=[
                dict(id='1', name='Away', home=False, score=95),
                dict(id='2', name='Home', home=True, score=96)])])])
        page.reload()
        expect(page.locator('#overnight')).to_be_visible(timeout=3000)
        expect(scores).to_have_count(0)
        fallback = None
        page.click('#overnight')
        expect(scores).to_have_text(['95', '96'])
        expect(page.locator('#board')).to_contain_text('STALE')
        expect(page.locator('.live')).to_have_count(0)
        page.close()
        print(width, 'Eastern midnight and offline recovery passed')
    browser.close()
