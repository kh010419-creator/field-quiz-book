#!/usr/bin/env python3
"""구글·네이버 검색 유입용 '공개 Q&A 아카이브' 정적 페이지 생성기.

seeds/*.js(문항 원본)에서 **이미 누군가 정답을 맞힌 공개 문제(solves > 0)** 만 골라
21개 분야별 정적 HTML(guide/{room}.html)과 guide/index.html, sitemap.xml 을 만든다.

원칙
  - 아무도 못 푼 문제(solves 0)는 절대 넣지 않는다. (앱과 같은 가림 규칙)
  - 유료 심화 문항(deep: true)은 분야당 맛보기 1문항만 공개하고 나머지는 넣지 않는다.
    (2026-12-18 — 유료 심화 정답·해설이 구글에 전부 노출되던 것을 막는다)
  - 실명·내부 정산 문구는 넣지 않는다. 출제자는 앱에 보이는 닉네임만.
  - 각 페이지 상단·하단에 앱 바로가기(../?src=seo)를 둔다.
  - 외부 스크립트·폰트 없이 인라인 CSS만 쓴다(정적 페이지, CSP 영향 없음).

사용: python3 tools/build-seo.py
      (레포 루트에서 실행. Windows/Linux 모두 node 없이 동작하도록 파서를 내장)
"""
import datetime
import html
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://kh010419-creator.github.io/field-quiz-book/'
OUT = os.path.join(ROOT, 'guide')
BAD_WORDS = ('이강호', '수익 구조', '마진', '지분', 'PG 수수료', '정산 풀')


# ---------------------------------------------------------------- JS 파서
class Tok:
    __slots__ = ('kind', 'val')

    def __init__(self, kind, val):
        self.kind = kind
        self.val = val

    def __repr__(self):
        return 'Tok(%s,%r)' % (self.kind, self.val)


def tokenize(src):
    """주석·문자열을 구분해 JS 리터럴 토큰으로 자른다(값 파싱에 필요한 만큼만)."""
    out = []
    i, n = 0, len(src)
    while i < n:
        c = src[i]
        if c in ' \t\r\n':
            i += 1
            continue
        if src.startswith('//', i):
            j = src.find('\n', i)
            i = n if j < 0 else j + 1
            continue
        if src.startswith('/*', i):
            j = src.find('*/', i + 2)
            i = n if j < 0 else j + 2
            continue
        if c in '\'"':
            q = c
            i += 1
            buf = []
            while i < n:
                ch = src[i]
                if ch == '\\':
                    if i + 1 >= n:
                        raise ValueError('문자열 이스케이프가 잘렸습니다')
                    e = src[i + 1]
                    if e == 'n':
                        buf.append('\n')
                    elif e == 't':
                        buf.append('\t')
                    elif e == 'r':
                        buf.append('\r')
                    elif e == 'b':
                        buf.append('\b')
                    elif e == 'f':
                        buf.append('\f')
                    elif e == 'u':
                        buf.append(chr(int(src[i + 2:i + 6], 16)))
                        i += 4
                    elif e == 'x':
                        buf.append(chr(int(src[i + 2:i + 4], 16)))
                        i += 2
                    elif e == '0':
                        buf.append('\0')
                    else:
                        buf.append(e)
                    i += 2
                    continue
                if ch == q:
                    i += 1
                    break
                if ch == '\n':
                    raise ValueError('문자열 안에 줄바꿈이 있습니다')
                buf.append(ch)
                i += 1
            out.append(Tok('str', ''.join(buf)))
            continue
        if c in '{}[],:':
            out.append(Tok(c, c))
            i += 1
            continue
        m = re.match(r'-?\d+(?:\.\d+)?', src[i:])
        if m:
            out.append(Tok('num', m.group(0)))
            i += len(m.group(0))
            continue
        m = re.match(r'[A-Za-z_$][\w$]*', src[i:])
        if m:
            out.append(Tok('ident', m.group(0)))
            i += len(m.group(0))
            continue
        # 그 밖의 기호(= ( ) ; . 등)는 값 파싱에 필요 없다
        i += 1
    return out


class Parser:
    def __init__(self, toks):
        self.t = toks
        self.i = 0

    def peek(self):
        return self.t[self.i] if self.i < len(self.t) else Tok('eof', '')

    def take(self):
        tok = self.peek()
        self.i += 1
        return tok

    def value(self):
        tok = self.peek()
        if tok.kind == '{':
            return self.obj()
        if tok.kind == '[':
            return self.arr()
        if tok.kind == 'str':
            self.take()
            return tok.val
        if tok.kind == 'num':
            self.take()
            return float(tok.val) if '.' in tok.val else int(tok.val)
        if tok.kind == 'ident':
            self.take()
            if tok.val == 'true':
                return True
            if tok.val == 'false':
                return False
            if tok.val in ('null', 'undefined'):
                return None
            return tok.val  # 알 수 없는 식별자는 문자열처럼 둔다
        raise ValueError('값을 읽을 수 없습니다: %r' % (tok,))

    def obj(self):
        self.take()  # {
        out = {}
        while True:
            tok = self.peek()
            if tok.kind == '}':
                self.take()
                return out
            if tok.kind == ',':
                self.take()
                continue
            if tok.kind in ('str', 'ident', 'num'):
                key = str(self.take().val)
            else:
                raise ValueError('객체 키를 읽을 수 없습니다: %r' % (tok,))
            if self.peek().kind != ':':
                raise ValueError('객체 키 뒤에 : 가 없습니다: %r' % (key,))
            self.take()
            out[key] = self.value()

    def arr(self):
        self.take()  # [
        out = []
        while True:
            tok = self.peek()
            if tok.kind == ']':
                self.take()
                return out
            if tok.kind == ',':
                self.take()
                continue
            out.append(self.value())


def parse_concat_array(path):
    """`...concat([ ... ])` 배열을 파싱한다. 파일에 없으면 []."""
    with open(path, encoding='utf-8') as f:
        src = f.read()
    toks = tokenize(src)
    p = Parser(toks)
    while p.i < len(p.t):
        tok = p.take()
        if tok.kind == 'ident' and tok.val == 'concat':
            # 토크나이저가 괄호를 버리므로 concat 다음 토큰이 곷바로 배열이다
            if p.peek().kind == '[':
                return p.arr()
    return []


def parse_room_array(path):
    with open(path, encoding='utf-8') as f:
        src = f.read()
    toks = tokenize(src)
    p = Parser(toks)
    while p.i < len(p.t):
        tok = p.take()
        if tok.kind == 'ident' and tok.val == 'FQB_ROOMS':
            while p.i < len(p.t) and p.peek().kind != '[':
                p.take()
            return p.arr()
    return []


def load_data():
    """index.html의 스크립트 순서대로 시드를 이어 붙인다(app.js와 같은 순서)."""
    with open(os.path.join(ROOT, 'index.html'), encoding='utf-8') as f:
        idx = f.read()
    files = re.findall(r'<script src="(seeds/[^"]+\.js)"></script>', idx)
    core, extra = [], []
    for rel in files:
        arr = parse_concat_array(os.path.join(ROOT, rel))
        if rel.endswith('seeds/base.js'):
            core.extend(arr)
        else:
            extra.extend(arr)
    rooms = parse_room_array(os.path.join(ROOT, 'seeds/rooms.js'))
    return rooms, core + extra


# ---------------------------------------------------------------- HTML
def esc(s):
    return html.escape('' if s is None else str(s), quote=True)


def page_shell(title, desc, canonical, body, extra_head=''):
    return f'''<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
<meta name="robots" content="index, follow">
<link rel="canonical" href="{esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="현장지식 퀴즈북">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:url" content="{esc(canonical)}">
<meta name="theme-color" content="#2b59ff">
<style>
:root{{--ink:#15181d;--ink2:#3d434d;--muted:#737a86;--line:#e7e9ee;--brand:#2b59ff;--brand-ink:#1c3ec8;--tint:#eef2ff;--ok:#0b7a56}}
*{{box-sizing:border-box}}
body{{margin:0;background:#f2f4f7;color:var(--ink);font:15px/1.6 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Pretendard","Noto Sans KR","Malgun Gothic",system-ui,sans-serif;letter-spacing:-.01em;word-break:keep-all;overflow-wrap:anywhere}}
a{{color:var(--brand-ink)}}
.wrap{{max-width:760px;margin:0 auto;padding:0 16px 64px}}
header.top{{background:#fff;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:5}}
.top-in{{max-width:760px;margin:0 auto;padding:11px 16px;display:flex;align-items:center;gap:10px}}
.brand{{font-weight:800;letter-spacing:-.03em;text-decoration:none;color:var(--ink);font-size:15px}}
.brand small{{display:block;font-size:10.5px;font-weight:600;color:var(--muted);letter-spacing:0}}
.top .cta{{margin-left:auto}}
.btn{{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:10px 14px;border-radius:12px;background:var(--brand);color:#fff;font-weight:800;font-size:12.5px;text-decoration:none;border:0}}
.btn.ghost{{background:#fff;color:var(--brand-ink);border:1px solid #cfd9f7}}
.btn.block{{display:flex;width:100%}}
.hero{{margin:16px 0 10px;padding:18px 16px;border-radius:18px;background:linear-gradient(150deg,#eef3ff,#e3ebff);border:1px solid #d6e0fb}}
.hero .k{{font-size:11px;font-weight:800;color:var(--brand-ink);letter-spacing:.03em}}
.hero h1{{margin:6px 0 6px;font-size:22px;line-height:1.35;letter-spacing:-.035em}}
.hero p{{margin:0;font-size:12.5px;color:#3f4b63}}
.hero .btn{{margin-top:12px}}
nav.crumbs{{font-size:11.5px;color:var(--muted);margin:14px 0 0}}
nav.crumbs a{{color:var(--muted);text-decoration:none}}
.list{{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}}
@media (max-width:560px){{.list{{grid-template-columns:1fr}}}}
.room{{display:flex;align-items:center;gap:10px;padding:12px 13px;border-radius:14px;background:#fff;border:1px solid var(--line);text-decoration:none;color:var(--ink)}}
.room .em{{font-size:20px}}
.room b{{display:block;font-size:13px;letter-spacing:-.02em}}
.room span{{font-size:11px;color:var(--muted)}}
.room .ct{{margin-left:auto;font-size:11px;font-weight:800;color:var(--brand-ink);white-space:nowrap}}
section.sec{{margin-top:22px}}
section.sec > h2{{font-size:15px;margin:0 0 10px;letter-spacing:-.02em}}
.qa{{padding:15px 16px;border-radius:16px;background:#fff;border:1px solid var(--line);margin-bottom:10px}}
.qa h3{{margin:0 0 8px;font-size:14.5px;line-height:1.55;letter-spacing:-.02em}}
.qa .a{{display:inline-block;padding:4px 10px;border-radius:99px;background:#e8f7f1;color:#0b7a56;font-weight:800;font-size:12px}}
.qa .ex{{margin:9px 0 0;font-size:12.5px;line-height:1.7;color:var(--ink2)}}
.qa figure{{margin:10px 0 0}}
.qa img{{display:block;width:100%;max-width:520px;height:auto;border-radius:12px;border:1px solid var(--line);background:#fff}}
.qa figcaption{{margin-top:5px;font-size:11px;color:var(--muted)}}
.qa .by{{margin-top:9px;font-size:11px;color:var(--muted)}}
.qa .by b{{color:var(--ink2);font-weight:700}}
.qa .bdg{{display:inline-block;margin-right:6px;padding:2px 8px;border-radius:99px;background:#eef2ff;color:var(--brand-ink);font-size:10.5px;font-weight:800;vertical-align:2px}}
.cta-box{{margin-top:18px;padding:16px;border-radius:16px;background:#fff;border:1px solid #d6e0fb;text-align:center}}
.cta-box b{{display:block;font-size:14px;letter-spacing:-.02em}}
.cta-box p{{margin:4px 0 12px;font-size:11.5px;color:var(--muted)}}
.others{{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}}
.others a{{padding:5px 9px;border-radius:99px;background:#fff;border:1px solid var(--line);font-size:11px;text-decoration:none;color:var(--ink2)}}
footer.foot{{margin-top:30px;padding-top:14px;border-top:1px solid var(--line);font-size:11px;line-height:1.7;color:var(--muted)}}
footer.foot a{{color:var(--muted)}}
</style>
{extra_head}
</head>
<body>
<header class="top"><div class="top-in">
<a class="brand" href="../">현장지식 퀴즈북<small>현장 실무 Q&amp;A 아카이브</small></a>
<a class="btn cta" href="../?src=seo">10초 퀴즈로 실력 테스트하기 →</a>
</div></header>
<div class="wrap">
{body}
<footer class="foot">
<p>이 페이지는 현장 실무자들이 직접 낸 문제 중 <b>이미 정답이 검증된 공개 문항</b>만 모아 자동 생성됩니다. 아직 아무도 못 푼 문제는 앱에서 도전하기 전까지 공개되지 않습니다. 심화 챕터는 분야당 맛보기 1문항만 공개하며, 나머지 심화 문항은 앱에서 열람합니다.</p>
<p><a href="../">앱 열기</a> · <a href="./">분야 전체 목록</a> · 문항·해설은 실제 현장 경험을 바탕으로 하지만 장비·브랜드마다 기준이 다를 수 있습니다.</p>
</footer>
</div>
</body>
</html>
'''


def room_has_photo(seed):
    return False


def build():
    rooms, seeds = load_data()
    if not rooms:
        sys.exit('분야 정의를 읽지 못했습니다')
    if not seeds:
        sys.exit('문항을 읽지 못했습니다')

    # --- 검증: 문항 수·정답 인덱스
    bad = [s for s in seeds if not isinstance(s.get('ans'), int) or not (0 <= s['ans'] <= 3)
           or len(s.get('opts') or []) != 4]
    if bad:
        sys.exit('형식이 깨진 문항 %d개: %r' % (len(bad), bad[:2]))
    print('문항 %d개 · 분야 %d개' % (len(seeds), len(rooms)))

    by_room = {}
    for i, s in enumerate(seeds):
        s['_no'] = i
        by_room.setdefault(s.get('room'), []).append(s)

    # 공개 문항: 이미 누군가 정답을 맞힌 문제(solves > 0)만. 미해결(0)은 절대 제외.
    def public(s):
        return isinstance(s.get('solves'), (int, float)) and s['solves'] > 0

    def is_deep(s):
        return bool(s.get('deep'))

    today = datetime.date.today().isoformat()
    os.makedirs(OUT, exist_ok=True)

    # 유료 심화 문항 표시(맛보기로 뽑힌 1문항만 _sample) — 나중에 누출 검사에 쓴다
    for s in seeds:
        s.pop('_sample', None)

    room_htmls = []
    total_pub = 0
    total_deep_excluded = 0
    for r in rooms:
        if r.get('free'):
            continue
        room_seeds = by_room.get(r['id'], [])
        # 무료·일반 공개 문항 — 지금까지처럼 모두 공개
        items = [s for s in room_seeds if public(s) and not is_deep(s)]
        items.sort(key=lambda s: (-(s.get('useful') or 0), s['_no']))
        # 유료 심화 문항 — 분야당 맛보기 1문항만 공개(가장 유익함이 높은 문항)
        deep_pub = [s for s in room_seeds if public(s) and is_deep(s)]
        deep_pub.sort(key=lambda s: (-(s.get('useful') or 0), s['_no']))
        sample = deep_pub[:1]
        for s in sample:
            s['_sample'] = True
        total_deep_excluded += len(deep_pub) - len(sample)
        n_free = len(items)
        items = items + sample
        total_pub += len(items)
        name = r.get('name', r['id'])
        desc = ('%s 현장 Q&A %d문항. %s 분야 실무자들이 직접 낸 문제와 해설을 검색으로 찾아보고, '
                '10초 퀴즈로 내 실력을 확인하세요.') % (name, len(items), name)
        canonical = SITE + 'guide/' + r['id'] + '.html'

        body = ['<nav class="crumbs"><a href="./">분야 전체</a> › %s</nav>' % esc(name)]
        body.append('<div class="hero"><div class="k">%s %s · 공개 Q&amp;A %d문항</div>'
                    '<h1>%s 현장 Q&amp;A</h1><p>%s</p>'
                    '<a class="btn" href="../?src=seo">10초 퀴즈로 실력 테스트하기 →</a></div>'
                    % (esc(r.get('emoji', '')), esc(name), len(items), esc(name), esc(r.get('intro', ''))))
        body.append('<section class="sec"><h2>%s 문항 %d개</h2>' % (esc(name), len(items)))
        if not items:
            body.append('<div class="qa"><p class="ex">이 분야는 아직 공개된 문항이 없습니다. 앱에서 문제를 풀어 첫 공개 문항을 만들어 보세요.</p></div>')
        for s in items:
            q = s.get('q', '')
            ans = (s.get('opts') or [''])[s['ans']]
            ex = s.get('ex', '')
            author = s.get('author', '현장 실무자')
            useful = int(s.get('useful') or 0)
            solves = int(s.get('solves') or 0)
            body.append('<article class="qa" id="q-%d">' % s['_no'])
            body.append('<h3>%sQ. %s</h3>' % (
                '<span class="bdg">심화 맛보기</span> ' if s.get('_sample') else '', esc(q)))
            body.append('<div class="a">정답 · %s</div>' % esc(ans))
            if ex:
                body.append('<p class="ex">%s</p>' % esc(ex))
            img = str(s.get('img') or '')
            if re.match(r'^assets/[a-z0-9-]+\.(png|webp)$', img):
                # 도해 안에 설명이 이미 들어 있어 캡션을 또 쓰지 않는다(alt로 접근성 유지)
                body.append('<figure><img src="../%s" alt="%s" loading="lazy" decoding="async"></figure>'
                            % (esc(img), esc(s.get('imgCaption') or (name + ' 실전 도해'))))
            body.append('<div class="by">출제 <b>%s</b> · 유익함 %d · 정답 %d명</div>' % (esc(author), useful, solves))
            body.append('</article>')
        body.append('</section>')

        body.append('<div class="cta-box"><b>이 문제, 10초 안에 맞힐 수 있나요?</b>'
                    '<p>같은 분야 문제를 앱에서 바로 풀고, 틀리면 해설로 확인하세요.</p>'
                    '<a class="btn block" href="../?src=seo">10초 퀴즈로 실력 테스트하기 →</a></div>')

        others = [x for x in rooms if not x.get('free') and x['id'] != r['id']][:8]
        body.append('<div class="others">' + ''.join(
            '<a href="./%s.html">%s %s</a>' % (esc(x['id']), esc(x.get('emoji', '')), esc(x.get('name', x['id'])))
            for x in others) + '<a href="./">전체 분야</a></div>')

        faq = {
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            'mainEntity': [{
                '@type': 'Question',
                'name': s.get('q', ''),
                'acceptedAnswer': {
                    '@type': 'Answer',
                    'text': ((s.get('opts') or [''])[s['ans']]) + ('\n' + s.get('ex', '') if s.get('ex') else ''),
                },
            } for s in [x for x in items if not x.get('_sample')][:20]],
        }
        extra = '<script type="application/ld+json">%s</script>' % json.dumps(faq, ensure_ascii=False)
        page = page_shell('%s 현장 Q&A %d문항 — 현장지식 퀴즈북' % (name, len(items)), desc, canonical, '\n'.join(body), extra)
        with open(os.path.join(OUT, r['id'] + '.html'), 'w', encoding='utf-8') as f:
            f.write(page)
        room_htmls.append((r, len(items)))

    # --- guide/index.html
    body = ['<div class="hero"><div class="k">공개 Q&amp;A 아카이브 · 분야 %d개 · %d문항</div>'
            '<h1>검색으로 찾는 현장 실무 Q&amp;A</h1>'
            '<p>현장에서 부딪혀 아는 지식만 문제가 됩니다. 이미 정답이 검증된 공개 문항을 분야별로 모았습니다. '
            '찾는 증상이 있으면 아래 분야에서 골라 보세요.</p>'
            '<a class="btn" href="../?src=seo">10초 퀴즈로 실력 테스트하기 →</a></div>'
            % (len(room_htmls), total_pub)]
    body.append('<section class="sec"><h2>분야 %d개</h2><div class="list">' % len(room_htmls))
    for r, n in room_htmls:
        body.append('<a class="room" href="./%s.html"><span class="em">%s</span>'
                    '<span><b>%s</b><span>%s</span></span><span class="ct">%d문항 →</span></a>'
                    % (esc(r['id']), esc(r.get('emoji', '')), esc(r.get('name', r['id'])),
                       esc(r.get('desc', '')), n))
    body.append('</div></section>')
    body.append('<div class="cta-box"><b>내 실력은 어느 정도일까?</b>'
                '<p>5문제 배치고사로 티어를 확인하고, 같은 분야 문제를 10초씩 풀어 보세요.</p>'
                '<a class="btn block" href="../?src=seo">10초 퀴즈로 실력 테스트하기 →</a></div>')
    idx = page_shell('현장 실무 Q&A 아카이브 — 현장지식 퀴즈북',
                     '자동화로봇·PLC, 전기·설비, 제조현장·안전부터 회계·세무까지 %d개 분야 %d문항의 현장 실무 Q&A. '
                     '정답과 해설을 검색으로 찾고 10초 퀴즈로 실력을 확인하세요.' % (len(room_htmls), total_pub),
                     SITE + 'guide/', '\n'.join(body))
    with open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8') as f:
        f.write(idx)

    # --- sitemap.xml (루트 + 아카이브)
    urls = [(SITE, today, '1.0'), (SITE + 'guide/', today, '0.9')]
    urls += [(SITE + 'guide/' + r['id'] + '.html', today, '0.8') for r, _ in room_htmls]
    sm = ['<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for loc, mod, pri in urls:
        sm += ['  <url>', '    <loc>%s</loc>' % loc, '    <lastmod>%s</lastmod>' % mod,
               '    <changefreq>daily</changefreq>', '    <priority>%s</priority>' % pri, '  </url>']
    sm.append('</urlset>')
    with open(os.path.join(ROOT, 'sitemap.xml'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(sm) + '\n')

    # --- robots.txt (사이트맵 연결 유지)
    with open(os.path.join(ROOT, 'robots.txt'), 'w', encoding='utf-8') as f:
        f.write('User-agent: *\nAllow: /\n\nSitemap: %ssitemap.xml\n' % SITE)

    # --- 자체 검증: 미해결 문제·비공개 유료 심화가 한 글자도 새지 않았는지, 금지 문구가 없는지
    all_guide_raw = ''
    for fn in os.listdir(OUT):
        if fn.endswith('.html'):
            with open(os.path.join(OUT, fn), encoding='utf-8') as f:
                all_guide_raw += '\n' + f.read()
    all_guide = html.unescape(all_guide_raw)
    leaked = []
    for s in seeds:
        if public(s) or is_deep(s):
            continue
        q = s.get('q', '')
        if len(q) < 12:
            continue
        if q[:40] in all_guide:
            leaked.append(s['_no'])
    if leaked:
        sys.exit('미해결 문제가 새어 나갔습니다: %r' % leaked[:5])
    deep_leak = []
    for s in seeds:
        if not is_deep(s) or s.get('_sample'):
            continue
        q = s.get('q', '')
        if len(q) < 12:
            continue
        if q[:40] in all_guide:
            deep_leak.append(s['_no'])
    if deep_leak:
        sys.exit('비공개 유료 심화 문항이 새어 나갔습니다: %r' % deep_leak[:5])
    # 분야별 페이지마다 심화 맛보기는 정확히 1문항 이하인지
    for r, _ in room_htmls:
        with open(os.path.join(OUT, r['id'] + '.html'), encoding='utf-8') as f:
            t = f.read()
        if t.count('class="bdg">심화 맛보기') > 1:
            sys.exit('%s 페이지에 심화 맛보기가 2문항 이상 있습니다' % r['id'])
    for fn in os.listdir(OUT):
        if not fn.endswith('.html'):
            continue
        with open(os.path.join(OUT, fn), encoding='utf-8') as f:
            text = f.read()
        for w in BAD_WORDS:
            if w in text:
                sys.exit('%s에 금지 문구(%s)가 있습니다' % (fn, w))

    print('생성 완료: guide/index.html + %d개 분야, 합계 %d문항 (심화 맛보기 %d문항 공개 · 유료 심화 %d문항 제외)'
          % (len(room_htmls), total_pub, len(room_htmls), total_deep_excluded))
    print('sitemap URL %d개' % len(urls))
    print('미해결 문항 노출 0건 · 비공개 심화 노출 0건 · 금지 문구 0건')


if __name__ == '__main__':
    build()
