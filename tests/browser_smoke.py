"""Local Chromium smoke test with clearly synthetic provider fixtures; start a local HTTP server first."""
import datetime, json, os
from playwright.sync_api import sync_playwright
url=os.getenv("SPORTSCHAT_URL","http://127.0.0.1:8765")
timestamp=datetime.datetime.now(datetime.timezone.utc).isoformat()
event={'id':'123','date':timestamp,'status':{'type':{'state':'in','shortDetail':'Q2'}},'competitions':[{'competitors':[{'team':{'id':'a','displayName':'Fixture Away'},'homeAway':'away','score':'0'},{'team':{'id':'b','displayName':'Fixture Home'},'homeAway':'home','score':'21'}]}]}
summary={'boxscore':{'teams':[{'team':{'id':'2','displayName':'Fixture Home'},'statistics':[{'label':'Shots','displayValue':'10'}]}],'players':[{'team':{'id':'2','displayName':'Fixture Home'},'statistics':[{'labels':['PTS'],'athletes':[{'athlete':{'id':'1','displayName':'Fixture Player'},'stats':['21']}]}]}]}}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv("CHROMIUM"),args=['--no-sandbox'])
    for width in [320,390,1280]:
        page=b.new_page(viewport={'width':width,'height':850})
        errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
        provider={'fail':False,'calls':0}
        held=[]
        def route(r):
            if '/schedule?' in r.request.url: return r.fulfill(json={'team':{'id':'2'},'events':[{'id':'88','seasonType':{'type':2},'date':timestamp,'competitions':[{'competitors':[{'team':{'id':'2'}}],'status':{'type':{'state':'post','completed':True}}}]}]})
            if 'summary?' in r.request.url:
                provider['details']=provider.get('details',0)+1
                origin=provider["browser_time"]-datetime.timedelta(minutes=provider.get('age',0))
                header={'id':provider.get('summary_id',r.request.url.split('event=')[-1]),
                        'competitions':[{'status':{'type':provider.get('status',{})}}]}
                return r.fulfill(json={**summary,'header':header},headers={'Date':origin.strftime('%a, %d %b %Y %H:%M:%S GMT'),
                    'Access-Control-Expose-Headers':'Date','Access-Control-Allow-Origin':'*'})
            if provider.get('hold') and '/nba/' in r.request.url:
                held.append(r)
                return
            provider['calls']+=1
            if provider.get('cached') and '/nba/' in r.request.url:
                return r.fulfill(json={'events':[event]},headers={'Date':provider['cached'],
                    'Access-Control-Expose-Headers':'Date','Access-Control-Allow-Origin':'*'})
            if provider['fail']: return r.fulfill(status=503,body='offline')
            return r.fulfill(json={'events':[event] if '/nba/' in r.request.url else []})
        page.route('https://site.api.espn.com/**',route)
        page.route('https://raw.githubusercontent.com/**',lambda r:r.fulfill(status=503,body='offline'))
        page.clock.install()
        provider['cached']=page.evaluate('new Date(Date.now()-105000).toUTCString()')
        page.goto(url)
        page.get_by_text('Fixture Away',exact=False).first.wait_for()
        assert page.locator('body').evaluate('(e)=>e.scrollWidth<=window.innerWidth')
        page.locator('[data-game="NBA:123"]').focus()
        before=provider['calls']
        event['competitions'][0]['competitors'][1]['score']='24'
        assert page.locator(".live").count()>0
        page.clock.fast_forward(20000)
        assert provider["calls"]==before
        assert page.locator(".live").count()==0 and "STALE" in page.locator(".card").inner_text()
        del provider["cached"]
        page.clock.fast_forward(26000)
        page.wait_for_function("document.querySelector('#refresh') && !document.querySelector('#refresh').disabled")
        assert provider['calls']>before
        assert page.locator('[data-game="NBA:123"]:focus').count()==1, 'refresh lost game focus'
        assert page.locator('.score b').all_text_contents()==['0','24']
        # A malformed score cannot silently replace 24 with 100.
        event['competitions'][0]['competitors'][1]['score']='1e2'
        page.click('#refresh')
        page.locator('#refresh:enabled').wait_for()
        assert page.locator('.score b').all_text_contents()==['0','24']
        assert page.locator('.live').count()==0
        event['competitions'][0]['competitors'][1]['score']='24'
        # A wrong-day response must not clear the selected slate or count as live.
        event['date']=(datetime.datetime.fromisoformat(timestamp)+datetime.timedelta(days=2)).isoformat()
        page.click('#refresh')
        page.locator('#notice:has-text("delayed/fallback")').wait_for()
        assert page.locator('.score b').all_text_contents()==['0','24']
        assert page.locator('.live').count()==0
        event['date']=timestamp
        page.click('#refresh')
        page.locator('.live').wait_for()
        # Switching leagues during an outage must not discard same-day scores.
        saved_day=page.locator('#day').input_value()
        provider['fail']=True
        for league in ('NHL','NBA','All'):
            page.select_option('#league',league)
            page.locator('#refresh:enabled').wait_for()
            if league=='NHL':
                assert page.locator('.card').count()==0
            else:
                assert page.locator('.score b').all_text_contents()==['0','24'], league
                assert page.locator('.live').count()==0
                assert 'delayed' in page.locator('.card').inner_text()
        page.fill('#day','2020-01-01')
        page.locator('#refresh:enabled').wait_for()
        assert page.locator('.card').count()==0
        provider['fail']=False
        page.fill('#day',saved_day)
        page.locator('.live').wait_for()
        # Pin the fixture date, then simulate tab sleep with a pending NBA request.
        page.locator('#day').dispatch_event('change')
        page.wait_for_function("!document.querySelector('#refresh').disabled")
        provider['hold']=True
        page.clock.fast_forward(125000)
        page.locator('#notice:has-text("STALE")').wait_for()
        assert page.locator('.live').count()==0
        assert 'STALE' in page.locator('.card').inner_text()
        page.wait_for_function("document.querySelector('#refresh').disabled")
        for attempt in range(50):
            if held: break
            page.wait_for_timeout(20)
        assert len(held)==1
        provider['hold']=False
        page.locator('#league').focus()
        held.pop().fulfill(json={'events':[event]})
        page.locator('.live').wait_for()
        assert page.locator('#league:focus').count()==1
        assert 'STALE' not in page.locator('#notice').inner_text()
        event['competitions'][0]['competitors'][1]['score']='21'
        page.get_by_role('button',name='Live',exact=True).click()
        page.get_by_role('button',name='Toggle watchlist for Fixture Away versus Fixture Home').click()
        page.get_by_role('button',name='Watchlist',exact=True).click()
        assert page.get_by_text('Fixture Home',exact=False).count()>0
        page.locator('[data-watch="NBA:123"]').press('Enter')
        assert page.locator('[data-filter=watch]:focus').count()==1
        page.click('[data-filter=all]')
        page.locator('[data-watch="NBA:123"]').press('Enter')
        assert page.locator('[data-watch="NBA:123"]:focus').count()==1
        page.click('[data-filter=watch]')
        provider["browser_time"]=datetime.datetime.fromtimestamp(page.evaluate("Date.now()")/1000,datetime.timezone.utc)
        provider['age']=4
        page.get_by_role('button',name='Game details ›').click()
        page.get_by_text('Fixture Player',exact=True).wait_for()
        stamp=page.locator('#boxStamp')
        assert 'HTTP Date' in stamp.inner_text() and 'Previous statistics, 4 min old' in stamp.inner_text()
        provider['age']=8
        page.click('#detailRefresh')
        page.get_by_text('Refresh failed. Showing the previous box score.').wait_for()
        assert '4 min old' in stamp.inner_text()
        provider['age']=0
        initial=provider['details']
        page.click('#detailRefresh')
        page.locator('#detailRefresh:enabled').wait_for()
        page.wait_for_function("!document.querySelector('#notice').innerText.includes('Refreshing')")
        assert provider['details']==initial+1
        assert 'Previous statistics' not in stamp.inner_text()
        page.get_by_role('button',name='Players',exact=True).click()
        page.click('[data-page=streaks]')
        provider['summary_id']='999'
        page.click('#history form button')
        page.get_by_text('1 failed request',exact=False).wait_for()
        assert 'No eligible games' in page.locator('#history').inner_text()
        del provider['summary_id']
        # A completed schedule entry cannot confirm a statusless summary.
        page.click("#history form button")
        page.get_by_text("1 unknown · 0 failed requests",exact=False).wait_for()
        assert "No eligible games" in page.locator("#history").inner_text()
        provider['status']={'state':'in','completed':False}
        page.click('#history form button')
        page.get_by_text('1 unknown · 0 failed requests',exact=False).wait_for()
        assert 'No eligible games' in page.locator('#history').inner_text()
        assert 'Not final' in page.locator('#history').inner_text()
        provider['status']={'state':'post','completed':True}
        provider['summary_id']=None
        page.click('#history form button')
        page.get_by_text('1 failed request',exact=False).wait_for()
        assert 'No eligible games' in page.locator('#history').inner_text()
        del provider['summary_id']
        athlete=summary['boxscore']['players'][0]['statistics'][0]['athletes'][0]
        athlete['didNotPlay']=True
        page.click('#history form button')
        page.get_by_text('1 DNP · 0 unknown',exact=False).wait_for()
        assert 'No eligible games' in page.locator('#history').inner_text()
        athlete['didNotPlay']='false'
        page.click('#history form button')
        page.get_by_text('0 DNP · 1 unknown',exact=False).wait_for()
        assert 'No eligible games' in page.locator('#history').inner_text()
        del athlete['didNotPlay']
        page.click('#history form button')
        page.get_by_text('1 hit in 1 eligible game',exact=False).wait_for()
        assert page.evaluate('document.body.scrollWidth<=innerWidth')
        page.click('[data-page=players]')
        page.get_by_text('Fixture Player',exact=True).wait_for()
        page.get_by_role('button',name='Games',exact=True).click()
        provider['fail']=True
        page.get_by_role('button',name='Refresh',exact=True).click()
        page.get_by_text('delayed/fallback',exact=False).wait_for()
        assert page.get_by_text('Fixture Home',exact=False).count()>0
        provider['fail']=False
        event['status']['type']={'name':'STATUS_POSTPONED','state':'post','shortDetail':'PPD'}
        page.click('#refresh')
        page.click('[data-filter=interrupted]')
        page.locator('.card:has-text("Postponed")').wait_for()
        page.click('[data-filter=post]')
        assert page.locator('.card').count()==0
        event['status']['type']={'state':'in','shortDetail':'Q2'}
        page.click('[data-filter=all]')
        page.get_by_role('button',name='Refresh',exact=True).click()
        page.get_by_role('button',name='Refresh',exact=True).wait_for()
        page.get_by_role('button',name='Toggle theme').click()
        assert page.locator('body').evaluate('(e)=>e.scrollWidth<=window.innerWidth')
        page.get_by_role('button',name='Model Lab',exact=True).click()
        page.locator('#elo').click()
        assert '57.1%' in page.locator('#eloout').inner_text()
        page.locator('#poisson').click();assert 'draw:' in page.locator('#pout').inner_text()
        page.locator('#grade').click();assert 'Brier' in page.locator('#gradeout').inner_text()
        page.get_by_role('button',name='Games',exact=True).click()
        page.get_by_role('button',name='Demo mode').click()
        page.get_by_text('DEMO MODE',exact=False).wait_for()
        page.get_by_role('button',name='All games').click()
        assert page.get_by_text('Los Angeles',exact=False).count()>0
        assert not errors,errors
        print(f'{width}px: navigation, filters, watchlist, details, player box score, refresh failure retention, theme, models, demo passed')
        # A stale 200 response must not hide a more recent complete snapshot.
        now=datetime.datetime.now(datetime.timezone.utc)
        provider['cached']=(now-datetime.timedelta(minutes=5)).strftime('%a, %d %b %Y %H:%M:%S GMT')
        seen=(now-datetime.timedelta(seconds=30)).isoformat()
        recent={'schemaVersion':1,'feeds':[{'league':'NBA','ok':True,'observedAt':seen,
            'responseAt':seen,'events':[{'id':'123','league':'NBA','start':timestamp,'status':'in',
              'teams':[{'id':'a','name':'Away','score':3,'home':False},
                       {'id':'b','name':'Home','score':28,'home':True}]}]}]}
        page.route('https://raw.githubusercontent.com/**',lambda r:r.fulfill(json=recent))
        page.reload()
        page.locator('.card:has-text("ESPN snapshot")').wait_for(timeout=5000)
        assert page.locator('.score b').all_text_contents()==['3','28']
        assert page.locator('.live').count()==0
        del provider['cached']
        # A newly assembled snapshot must not disguise old source observations.
        provider['fail']=True
        original=(datetime.datetime.now(datetime.timezone.utc)-datetime.timedelta(hours=7)).isoformat()
        snapshot={'schemaVersion':1,'generatedAt':timestamp,'feeds':[{'league':'NBA','ok':True,'observedAt':original,'responseAt':original,'events':[{
            'id':'123','league':'NBA','start':timestamp,'status':'in','teams':[
              {'id':'1','name':'Away','score':1,'home':False},{'id':'2','name':'Home','score':0,'home':True}]}]}]}
        delayed=snapshot['feeds'][0]['events'][0]
        snapshot['feeds'][0]['events'].append({**delayed,'id':'124','status':'pre'})
        page.route('https://raw.githubusercontent.com/**',lambda r:r.fulfill(json=snapshot))
        page.reload()
        page.locator('#notice:has-text("STALE")').wait_for()
        assert page.locator('.live').count()==0
        assert 'HTTP Date' in page.locator('.card').first.inner_text()
        page.click('[data-filter=in]')
        assert page.locator('.card').count()==0
        page.click('[data-filter=pre]')
        assert page.locator('.card').count()==0
        assert page.locator('#metrics .metric').filter(has_text='Upcoming').locator('b').inner_text()=='0'
        page.click('[data-filter=unconfirmed]')
        assert page.locator('.card').count()==2
        assert 'START UNCONFIRMED' in page.locator('#board').inner_text().upper()
        assert page.evaluate('document.body.scrollWidth<=innerWidth')
        page.click('[data-filter=all]')
        # Conflicting league reports cannot overwrite the last accepted score.
        snapshot['feeds'].insert(0,{**snapshot['feeds'][0],'events':[{**delayed,'id':'999'}]})
        page.click('#refresh')
        page.locator('#refresh:enabled').wait_for()
        assert page.locator('[data-game="NBA:123"]').count()==1
        assert page.locator('[data-game="NBA:999"]').count()==0
        page.reload()
        page.locator('#notice:has-text("0/8 feeds available")').wait_for()
        assert page.locator('[data-game]').count()==0
        snapshot['feeds'].pop(0)
        # Same numeric suffix as the watched ESPN game must not alias it.
        alt={**delayed,'source':'BALLDONTLIE','id':'bdl:123',
             'teams':[{**t,'id':'bdl:'+t['id']} for t in delayed['teams']]}
        snapshot['feeds'][0].update(source='BALLDONTLIE',day=page.locator('#day').input_value(),events=[alt])
        page.reload()
        page.locator('#notice:has-text("BALLDONTLIE")').wait_for()
        assert 'BALLDONTLIE snapshot' in page.locator('.card').inner_text()
        assert page.locator('[data-watch="NBA:bdl:123"]').get_attribute('aria-pressed')=='false'
        initial=provider['details']
        page.click('[data-game="NBA:bdl:123"]')
        page.get_by_text('Score only.',exact=False).wait_for()
        page.click('#detailRefresh')
        page.wait_for_function("!document.querySelector('#notice').innerText.includes('Refreshing')")
        assert provider['details']==initial
        assert page.evaluate('document.body.scrollWidth<=innerWidth')
        page.click('[data-page=games]')
        # EPL uses roster statistics. A listed substitute is not necessarily a participant.
        roster=[{'athlete':{'id':str(i),'displayName':name},'stats':[
            {'name':'appearances','value':played},{'name':'totalGoals','value':0},
            {'name':'saves','value':3}]} for i,(name,played) in enumerate([('Fixture Keeper',1),('Unused Reserve',0)])]
        def soccer_route(r):
            if 'summary?' in r.request.url:
                return r.fulfill(json={'boxscore':{},'rosters':[{'team':{'id':'2','displayName':'Fixture FC'},'roster':roster}]})
            return r.fulfill(json={'events':[event]})
        page.route('https://site.api.espn.com/**/soccer/eng.1/**',soccer_route)
        page.select_option('#league','EPL')
        page.click('[data-game="EPL:123"]')
        page.get_by_text('Fixture Keeper',exact=True).wait_for()
        assert page.get_by_text('Unused Reserve').count()==0
        assert page.locator('tbody tr').first.locator('td').all_text_contents()==['Fixture Keeper','0','—','—','—','3','—','—','—']
        assert page.evaluate('document.body.scrollWidth<=innerWidth')
        assert not errors,errors
        page.close()
    b.close()
