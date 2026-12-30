#!/usr/bin/env python3
"""Rebuild results.json from KOP, checked against Sport5 and football.co.il.
Usage: update.py results.json   Exit 0 = saved or unchanged, 2 = mismatch (nothing saved)."""
import collections, datetime, html, json, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
OUT = sys.argv[1]
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130 Safari/537.36'
def get(u): return subprocess.run(['curl','-sSfL','-m','60','--retry','2','-A',UA,u],check=True,capture_output=True).stdout.decode()
def text(s): return ' '.join(html.unescape(re.sub(r'<[^>]+>',' ',s)).split())
# club: (Sport5 name, football.co.il id)
CLUBS = {'מכבי תל אביב':('מכבי תל אביב',4536),'הפועל תל אביב':('הפועל תל אביב',4530),'הפועל באר שבע':('הפועל באר שבע',4554),
 'מכבי נתניה':('מכבי נתניה',4545),'מכבי חיפה':('מכבי חיפה',4539),'בית״ר ירושלים':("בית''ר ירושלים",4524),'בני סכנין':('בני סכנין',15960),
 'הפועל חיפה':('הפועל חיפה',14316),'מכבי פתח תקווה':('מכבי פתח תקוה',15006),'הפועל רמת גן':('הפועל רמת גן',4551),
 'עירוני קריית שמונה':('הפועל קרית שמונה',4563),'הפועל פתח תקווה':('הפועל פתח תקווה',4542),'הפועל ירושלים':('הפועל ירושלים',7020),'עירוני טבריה':('עירוני טבריה',12039)}
S5 = {v[0]:k for k,v in CLUBS.items()}; LG = {v[1]:k for k,v in CLUBS.items()}
def stop(msg): print('MISMATCH, nothing saved:', *msg, sep='\n  '); sys.exit(2)
# --- KOP: fixtures and results
s = get('https://kop.co.il/ligat-haal-2026-27-fixtures/'); games = []
for part in re.split(r'<h3 id="round-', s)[1:]:
    rnd = int(re.match(r'\d+', part)[0])
    for d, h, mid, a in re.findall(r'margin-bottom:5px">(.*?)</div>.*?font-weight:600">(.*?)</div>\s*<div[^>]*>(.*?)</div>\s*<div style="flex:1;text-align:left">(.*?)</div>', part, re.S):
        d, h, a, mid = text(d), text(h), text(a), text(mid)
        dm = re.search(r'(\d+)\.(\d+)', d); tm = re.search(r'\d\d:\d\d', d); sc = re.fullmatch(r'(\d+)–(\d+)', mid)
        g = {'round':rnd,'date':None,'time':tm[0] if tm else None,'home':h,'away':a,'hs':None,'as':None}
        if dm: g['date'] = '%d-%02d-%02d' % (2026 if int(dm[2])>=7 else 2027, int(dm[2]), int(dm[1]))
        if g['time'] and '00:00' <= g['time'] < '09:00': g['time'] = None  # KOP placeholder: hour not set
        if sc: g['hs'], g['as'] = int(sc[1]), int(sc[2])
        games.append(g)
err = [f'unknown club {c}' for g in games for c in (g['home'],g['away']) if c not in CLUBS]
if err or len(games) < 182 or len({(g['home'],g['away'],g['round']) for g in games}) != len(games): stop(err+[f'KOP games parsed: {len(games)}'])
# --- football.co.il: official scores
s = get('https://www.football.co.il/en/scores/?season=26/27'); raw,_ = json.JSONDecoder().raw_decode(s[s.find('gamesByDate = ')+14:])
off = {}
for v in (raw.values() if isinstance(raw,dict) else raw):
    for m in (v.values() if isinstance(v,dict) else v):
        if m['league']==902 and m['season']=='26/27':
            hs, as_ = m['homeScore'], m['awayScore']; done = m['status']==3 and hs not in (None,'')
            stage = {'RelegationRound':'bottom','ChampionshipRound':'top'}.get(m['stage'])
            off[(LG.get(m['homeTeamId']['id']),LG.get(m['awayTeamId']['id']),stage)] = (int(hs),int(as_)) if done else None
warn = []
for g in games:
    if g['round'] > 26:
        g['stage'] = next((k[2] for k in off if k[2] and {k[0],k[1]}=={g['home'],g['away']}), None)
        if not g['stage']: stop([f"playoff stage unknown: {g['home']} - {g['away']}"])
    o = off.get((g['home'],g['away'],g.get('stage')),'missing'); k = (g['hs'],g['as']) if g['hs'] is not None else None
    if o != k: warn.append(f"round {g['round']} {g['home']} - {g['away']}: KOP {k}, league site {o}")
# --- rebuild the table and compare with Sport5
old = json.load(open(OUT))
ded = {}
for d in old['deductions']: ded[d['club']] = ded.get(d['club'],0)+d['points']
t = {c:[0]*6 for c in CLUBS}
for g in games:
    if g['hs'] is None: continue
    for c,x,y in ((g['home'],g['hs'],g['as']),(g['away'],g['as'],g['hs'])):
        r=t[c]; r[0]+=1; r[1 if x>y else 2 if x==y else 3]+=1; r[4]+=x; r[5]+=y
s = get('https://www.sport5.co.il/liga.aspx?FolderID=44'); s5 = {}
for row in re.findall(r'<tr[^>]*>(.*?)</tr>', s, re.S):
    c = [text(x) for x in re.findall(r'<td[^>]*>(.*?)</td>', row, re.S)]
    if len(c)==9 and c[1] in S5 and re.fullmatch(r'\d+-\d+',c[6]):
        ag,f = map(int,c[6].split('-')); s5.setdefault(S5[c[1]], [int(c[2]),int(c[3]),int(c[4]),int(c[5]),f,ag,int(c[8])])
notes = list(dict.fromkeys(text(x) for x in re.findall(r'<tr class="ranking-table-comments[^>]*>(.*?)</tr>', s, re.S)))
print('Sport5 notes:', *notes, sep='\n  ')
bad = [] if len(s5)==14 else [f'Sport5 rows: {len(s5)}']
for c,r in t.items():
    mine = r+[3*r[1]+r[2]-ded.get(c,0)]
    if s5.get(c) != mine: bad.append(f'{c}: rebuilt {mine}, Sport5 {s5.get(c)}  [P W D L GF GA Pts]')
if bad: stop(bad+warn)
print('Table matches Sport5 for all 14 clubs.'); 
if warn: print('Note, league site differs from KOP (KOP + Sport5 agree):', *warn, sep='\n  ')
# --- red cards (players only) from Walla's match reports. "reds" on a game = [side, minute, surname]; [] = checked, none; absent = not checked.
# Kept only when the season totals per player equal Walla's red-card table. A failure here never blocks the scores.
WALLA = {'הפועל פתח תקוה':'הפועל פתח תקווה','מכבי פתח תקוה':'מכבי פתח תקווה','עירוני קרית שמונה':'עירוני קריית שמונה','בית"ר ירושלים':'בית״ר ירושלים'}
def body(u): return re.sub(r'<(script|style)[\s\S]*?</\1>','',get('https://sports.walla.co.il/'+u))
def add_reds():
    table = collections.Counter()
    page = body('stats?leagueId=2913&stat=8'); rows = re.findall(r'<td class="entity"><a [^>]*>(.*?)</a></td><td class="team">(.*?)</td><td class="stat">(\d+)</td>', page)
    for name,club,n in rows:  # "first <!-- --> last", or one name only
        club = text(club); last = text(name.split('<!-- -->')[-1])
        if club and WALLA.get(club,club) in CLUBS and last: table[(WALLA.get(club,club),last)] += int(n)
    if not rows or len(table) != page.count('<td class="stat">'): raise ValueError('red-card table not read in full')
    def one(a):
        g,item = a; out = []
        b = body('item/'+item); i = b.find('מהלך המשחק')
        if i < 0: return None
        for e in re.findall(r'<div class="css-d7ebz2">(.*?)</p>', b[i:], re.S):
            if 'icon-with-bgcolor red' not in e: continue
            t = text(e.split('class="text-content">')[-1]); m = re.search(r'<span>(\d+)</span>', e)
            who = sorted((t.find(n),-len(n),c,n) for c,n in table if c in (g['home'],g['away']) and n in t)
            if not who or not m: return None  # never guess the player
            out.append(['h' if who[0][2]==g['home'] else 'a', int(m[1]), who[0][3]])
        return out
    def check(todo):
        rounds = sorted({g['round'] for g in todo if g['round'] <= 26}); jobs = []
        with ThreadPoolExecutor(5) as ex:
            for r,b in zip(rounds, ex.map(lambda r: body(f'leagueround/{25763+r}'), rounds)):
                for art in re.findall(r'<article.*?</article>', b, re.S):
                    c = [text(x) for x in re.findall(r'<span class="team">(.*?)</span>', art, re.S)]; it = re.search(r'href="/item/(\d+)"', art)
                    c = [WALLA.get(x,x) for x in c]
                    jobs += [(g,it[1]) for g in todo if it and g['round']==r and [g['home'],g['away']]==c]
            return {(g['round'],g['home'],g['away']):v for (g,_),v in zip(jobs, ex.map(one, jobs)) if v is not None}
    done = [g for g in games if g['hs'] is not None]; k3 = lambda g:(g['round'],g['home'],g['away'])
    known = {k3(g):g['reds'] for g in old['games'] if 'reds' in g}
    total = lambda f: collections.Counter((k[1] if x[0]=='h' else k[2], x[2]) for k,v in f.items() for x in v)
    found = {**known, **check([g for g in done if k3(g) not in known])}
    if total(found) != table: found = check(done)  # a card was corrected or missed: read every report again
    ok = total(found) == table
    if not ok: print('Red cards differ from the Walla table, new ones left out:', dict(table-total(found)), dict(total(found)-table)); found = known
    for g in done:
        if k3(g) in found: g['reds'] = found[k3(g)]
    print(f"Red cards: {sum(map(len,found.values()))} in {len(found)} of {len(done)} matches{', matching the Walla table' if ok else ''}.")
try: add_reds()
except Exception as e:
    print('Red cards not updated:', e); known = {(g['round'],g['home'],g['away']):g['reds'] for g in old['games'] if 'reds' in g}
    for g in games:
        if (g['round'],g['home'],g['away']) in known: g['reds'] = known[(g['round'],g['home'],g['away'])]
# --- report and save
key = lambda g:(g['round'],g['home'],g['away']); was = {key(g):g for g in old['games']}; ch=[]
for g in games:
    o = was.get(key(g))
    if not o: ch.append(f"new fixture: round {g['round']} {g['home']} - {g['away']} {g['date']}"); continue
    if (o['hs'],o['as']) != (g['hs'],g['as']): ch.append(f"score: round {g['round']} {g['home']} {g['hs']} - {g['away']} {g['as']} (was {o['hs']}-{o['as']})")
    if (o['date'],o['time']) != (g['date'],g['time']): ch.append(f"moved: round {g['round']} {g['home']} - {g['away']} {o['date']} {o['time']} -> {g['date']} {g['time']}")
gone = [k for k in was if k not in {key(g) for g in games}]
if gone: stop(['fixtures disappeared from KOP: '+str(gone)])
new = {'season':old['season'],'updated':datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=2))).strftime('%Y-%m-%d'),
       'deductions':old['deductions'],'notes':old['notes'],'games':games}
def dump(o): return '{\n'+',\n'.join(json.dumps(k)+': '+('[\n'+',\n'.join(json.dumps(x,ensure_ascii=False) for x in v)+'\n]' if isinstance(v,list) and v else json.dumps(v,ensure_ascii=False)) for k,v in o.items())+'\n}\n'
open(OUT,'w').write(dump(new))
print(f"Saved. {sum(g['hs'] is not None for g in games)} results, {len(ch)} changes:", *ch[:60], sep='\n  ')
