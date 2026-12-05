#!/usr/bin/env python3
"""언어팩 번역 생성기 — 영어 원본(i18n/en/*.json)을 각 언어로 옮긴다.

  python3 tools/i18n-translate.py ja            # 한 언어 전부(ui·rooms·questions)
  python3 tools/i18n-translate.py ja --what ui  # 일부만
  python3 tools/i18n-translate.py all           # 10개 언어 전부

- 번역 결과는 work/i18n-cache/<lang>.json 에 문장 단위로 쌓인다(재실행 시 이어서).
- 한 요청에 여러 문장을 담아 보내고(URL 길이 한도), 응답 개수가 어긋나면 반으로 쪼개 다시 보낸다.
- 숫자·기호만 있는 문자열, 이미 목표 언어로 보이는 문자열은 건너뛴다.
- 출력: i18n/<lang>/ui.json · rooms.json · questions.json
"""
import concurrent.futures
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from importlib import import_module  # noqa: E402
_UNITS = import_module('i18n-units')
_UNITS2 = import_module('i18n-units2')
_OVR = import_module('i18n-overrides')

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXTRA = json.load(open(os.path.join(ROOT, 'i18n/_extra.json'), encoding='utf-8'))
CACHE_DIR = os.path.join(ROOT, 'work/i18n-cache')
HOSTS = ['https://clients5.google.com/translate_a/t', 'https://translate.googleapis.com/translate_a/t']
MAX_URL = 6800
LANGS = {
    'ja': 'ja', 'zh': 'zh-CN', 'es': 'es', 'de': 'de', 'fr': 'fr',
    'pt': 'pt-BR', 'vi': 'vi', 'id': 'id', 'hi': 'hi', 'ar': 'ar'
}
HAS_WORD = re.compile(r'[A-Za-z가-힣]')


def protect(text):
    """$1 같은 자리표시자를 번역기가 건드리지 못하게 감싼다."""
    return re.sub(r'\$(\d)', lambda m: '\u27ea%s\u27eb' % m.group(1), text)


def unprotect(text):
    return re.sub(r'\u27ea(\d)\u27eb', r'$\1', text)
LATIN_RUN = re.compile(r'[A-Za-z]{4,}')
SCRIPTS = {'ja': r'[ぁ-んァ-ン一-龯]', 'zh': r'[\u4e00-\u9fff]', 'hi': r'[\u0900-\u097F]', 'ar': r'[\u0600-\u06FF]'}
YEARS = {'ja': '年', 'zh': '年', 'es': 'años', 'de': 'Jahre', 'fr': 'ans', 'pt': 'anos',
         'vi': 'năm', 'id': 'tahun', 'hi': 'वर्ष', 'ar': 'سنوات'}
DEEP = {'ja': '深掘り', 'zh': '深入', 'es': 'A fondo', 'de': 'Deep Dive', 'fr': 'Approfondir',
        'pt': 'Aprofundar', 'vi': 'Chuyên sâu', 'id': 'Mendalam', 'hi': 'गहराई', 'ar': 'تعمّق'}


def load_cache(lang):
    p = os.path.join(CACHE_DIR, lang + '.json')
    if os.path.exists(p):
        return json.load(open(p, encoding='utf-8'))
    return {}


def save_cache(lang, cache):
    os.makedirs(CACHE_DIR, exist_ok=True)
    tmp = os.path.join(CACHE_DIR, lang + '.json.tmp')
    json.dump(cache, open(tmp, 'w', encoding='utf-8'), ensure_ascii=False)
    os.replace(tmp, os.path.join(CACHE_DIR, lang + '.json'))


def request_batch(texts, target, sl='en', host_i=0, tries=0):
    params = [('client', 'dict-chrome-ex'), ('sl', sl), ('tl', target)]
    params += [('q', t) for t in texts]
    url = HOSTS[host_i % len(HOSTS)] + '?' + urllib.parse.urlencode(params)
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        raw = urllib.request.urlopen(req, timeout=45).read().decode('utf-8')
        data = json.loads(raw)
        if isinstance(data, list) and len(data) == len(texts):
            out = []
            for x in data:
                if isinstance(x, list):
                    x = x[0] if x and isinstance(x[0], str) else ''
                out.append(x if isinstance(x, str) else '')
            return out
        # 개수가 어긋나면 쪼갠다
        if len(texts) == 1:
            return [texts[0]]
        mid = len(texts) // 2
        return request_batch(texts[:mid], target, sl, host_i, tries) + request_batch(texts[mid:], target, sl, host_i, tries)
    except Exception:
        if tries < 5:
            time.sleep(0.8 * (tries + 1))
            return request_batch(texts, target, sl, host_i + 1, tries + 1)
        return list(texts)


def is_suspect(src, dst, lang):
    """번역이 비었거나, 일부가 영어로 남았거나, 목표 언어 글자가 없는 항목을 걸러 낸다."""
    if not isinstance(dst, str) or not dst.strip():
        return True
    if dst.strip() == src.strip() and len(HAS_WORD.findall(src)) > 3:
        return True
    rule = SCRIPTS.get(lang)
    if rule and len(HAS_WORD.findall(src)) > 3 and not re.search(rule, dst):
        return True
    if not rule:
        # 라틴 문자권: 한국어·일본어·중국어가 섞여 있으면 실패, 영어 기능어가 남으면 의심
        if re.search(r'[가-힣ぁ-んァ-ン]', dst):
            return True
        if re.search(r'\b(the|and|with|from|that|this|what|when|which)\b', dst, re.I):
            return True
        return False
    # 원문에 있던 영어 단어가 번역문에 그대로 남은 경우(부분 번역·문장 섞임)
    low = src.lower()
    for w in LATIN_RUN.findall(dst):
        if w.islower() and w.lower() in low and w.lower() not in ('http', 'https'):
            return True
    return False


def chunks(texts, target):
    """URL 길이 한도에 맞춰 묶는다(순서 유지)."""
    out, cur, size = [], [], 0
    for t in texts:
        cost = len(urllib.parse.quote(t)) + 8
        if cur and (size + cost > MAX_URL or len(cur) >= 24):
            out.append(cur)
            cur, size = [], 0
        cur.append(t)
        size += cost
    if cur:
        out.append(cur)
    return out


def translate_all(strings, lang, sl='en', workers=4):
    target = LANGS[lang]
    cache = load_cache(lang)
    todo = []
    for s in strings:
        s = s if isinstance(s, str) else ''
        if not s.strip() or not HAS_WORD.search(s):
            cache.setdefault(s, s)
            continue
        if s not in cache:
            todo.append(s)
    todo = list(dict.fromkeys(todo))
    print('  %s: 번역할 문장 %d (캐시 %d)' % (lang, len(todo), len(cache)))
    batches = chunks(todo, target)
    done = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
        futs = {ex.submit(request_batch, b, target, sl): b for b in batches}
        for fut in concurrent.futures.as_completed(futs):
            b = futs[fut]
            res = fut.result()
            for src, dst in zip(b, res):
                cache[src] = dst
            done += len(b)
            if done % 500 < len(b):
                save_cache(lang, cache)
                print('    %d / %d' % (done, len(todo)))
    save_cache(lang, cache)
    repair(cache, lang)
    save_cache(lang, cache)
    return cache


def repair(cache, lang):
    """의심 항목만 작은 묶음·단문으로 다시 번역한다(최대 3회)."""
    for rnd, size in enumerate((10, 4, 1)):
        todo = [s for s, d in cache.items() if s.strip() and is_suspect(s, d, lang)]
        todo = list(dict.fromkeys(todo))
        if not todo:
            break
        print('  %s: 의심 %d건 재번역(묶음 %d)' % (lang, len(todo), size))
        batches = [todo[i:i + size] for i in range(0, len(todo), size)]
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
            futs = {ex.submit(request_batch, b, LANGS[lang], 'ko' if (b and b[0] and re.search(r'[가-힣]', b[0])) else 'en'): b for b in batches}
            for fut in concurrent.futures.as_completed(futs):
                b = futs[fut]
                for src, dst in zip(b, fut.result()):
                    if dst.strip() and (not is_suspect(src, dst, lang) or not cache.get(src, '').strip()):
                        cache[src] = dst
        save_cache(lang, cache)


def ko_rooms():
    """seeds/rooms.js(한국어 원문)에서 22개 방 이름·설명·소개·심화를 읽는다.
    방 문구는 영어 중간본보다 한국어 원문에서 옮기는 편이 자연스럽다."""
    src = open(os.path.join(ROOT, 'seeds/rooms.js'), encoding='utf-8').read()
    rooms = {}
    for m in re.finditer(r"\{\s*id: '([a-z]+)'.*?\}", src, re.S):
        block = m.group(0)
        rid = m.group(1)
        def f(name):
            mm = re.search(r"%s: '((?:[^'\\]|\\.)*)'" % name, block)
            return mm.group(1).replace("\\'", "'") if mm else ''
        rooms[rid] = {'name': f('name'), 'desc': f('desc'), 'intro': f('intro'), 'deep': f('deep')}
    cats = [{'id': c[0], 'label': c[1]} for c in re.findall(r"\{ id: '([a-z]+)', label: '([^']+)' \}", src)]
    known = json.load(open(os.path.join(ROOT, 'i18n/en/rooms.json'), encoding='utf-8'))['rooms']
    rooms = {k: v for k, v in rooms.items() if k in known}   # 카테고리 항목 제외
    return rooms, cats


def author_bases(ui):
    """'로봇 12년차' 같은 사전 키에서 분야 단어만 모은다(한국어 → 목표어로 따로 번역)."""
    out = []
    for k in ui['dict']:
        m = re.match(r'^(.+?)\s+\d+년차$', k)
        if m:
            out.append(m.group(1))
    return out


def load_sources():
    base = os.path.join(ROOT, 'i18n/en')
    ui = json.load(open(os.path.join(base, 'ui.json'), encoding='utf-8'))
    rooms = json.load(open(os.path.join(base, 'rooms.json'), encoding='utf-8'))
    qs = json.load(open(os.path.join(base, 'questions.json'), encoding='utf-8'))
    return ui, rooms, qs


def collect(ui, rooms, qs, what):
    out = []
    if what in ('ui', 'all'):
        out += list(ui['dict'].values())
        for rx, rep in ui['rules']:
            if HAS_WORD.search(rep):
                out.append(protect(rep))
        for en_val in EXTRA.values():
            if HAS_WORD.search(en_val):
                out.append(protect(en_val))
    if what in ('rooms', 'all'):
        krooms, kcats = ko_rooms()
        for r in krooms.values():
            out += [r['name'], r['desc'], r['intro'], r['deep']]
            m = re.match(r'^심화 · (.+)$', r['deep'])
            if m:
                out.append(m.group(1))   # '심화 · ' 를 뗀 본문도 따로 번역해 둔다
        out += [c['label'] for c in kcats]
    if what in ('questions', 'all'):
        for v in qs.values():
            out.append(v['q'])
            out += v['o']
            out.append(v['e'])
            out.append(v.get('a', ''))
            m = re.match(r'^(.+) · \d+ yrs$', v.get('a', ''))
            if m:
                out.append(m.group(1))
    return out


def writer(lang, ui, rooms, qs, cache, what):
    d = os.path.join(ROOT, 'i18n', lang)
    os.makedirs(d, exist_ok=True)
    tr = lambda s: cache.get(s, s) if isinstance(s, str) else s

    def tr_author(a):
        m = re.match(r'^(.+) · (\d+) yrs$', a or '')
        if m and lang in YEARS:
            return '%s · %s %s' % (tr(m.group(1)), m.group(2), YEARS[lang])
        return tr(a)

    def tr_deep(s):
        m = re.match(r'^심화 · (.+)$', s or '')
        if m and lang in DEEP:
            return '%s · %s' % (DEEP[lang], tr(m.group(1)))
        return tr(s)

    def tr_rule(rx, rep):
        fixed = _UNITS.rule_for(lang, rx, None) or _UNITS2.rule2_for(lang, rx, None)
        if fixed is not None:
            return fixed
        if not HAS_WORD.search(rep):
            return rep
        out = unprotect(tr(protect(rep)))
        if '$' in rep and '$' not in out:
            return rep
        return out

    def tr_dict(k, v):
        wf = _OVR.word_fix(lang, k, None)
        if wf is not None:
            return wf
        m = re.match(r'^(.+?)\s+(\d+)년차$', k)
        if m and lang in YEARS:
            return '%s · %s %s' % (tr(m.group(1)), m.group(2), YEARS[lang])
        g = _UNITS.gloss_for(lang, k, None)
        if g is not None:
            return g
        if k in EXTRA:
            return unprotect(tr(protect(EXTRA[k])))
        return tr(v)

    if what in ('ui', 'all'):
        new_ui = {'dict': {k: tr_dict(k, v) for k, v in ui['dict'].items()},
                  'rules': [[rx, tr_rule(rx, rep)] for rx, rep in ui['rules']]}
        for k, en_val in EXTRA.items():
            new_ui['dict'][k] = en_val if lang == 'en' else unprotect(tr(protect(en_val)))
        json.dump(new_ui, open(os.path.join(d, 'ui.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    if what in ('rooms', 'all'):
        krooms, kcats = ko_rooms()
        new_rooms = {'rooms': {rid: {f: (tr_deep(krooms[rid][f]) if f == 'deep'
                                       else _OVR.room_fix(lang, rid, f, tr(krooms[rid][f])))
                                     for f in ('name', 'desc', 'intro', 'deep')} for rid in krooms},
                     'cats': [{'id': c['id'], 'label': tr(c['label'])} for c in kcats]}
        json.dump(new_rooms, open(os.path.join(d, 'rooms.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    if what in ('questions', 'all'):
        new_q = {}
        for k, v in qs.items():
            new_q[k] = {'q': tr(v['q']), 'o': [tr(x) for x in v['o']], 'e': tr(v['e']), 'a': tr_author(v.get('a', ''))}
        json.dump(new_q, open(os.path.join(d, 'questions.json'), 'w', encoding='utf-8'), ensure_ascii=False)


def run(lang, what):
    ui, rooms, qs = load_sources()
    print('== %s (%s)' % (lang, LANGS.get(lang, lang)) if lang != 'all' else '== all')
    if lang == 'all':
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
            list(ex.map(lambda l: (translate_all(collect(ui, rooms, qs, 'ui'), l, 'en'),
                                   translate_all(collect(ui, rooms, qs, 'rooms'), l, 'ko'),
                                   translate_all(collect(ui, rooms, qs, 'questions'), l, 'en'),
                                   writer(l, ui, rooms, qs, load_cache(l), what)), LANGS.keys()))
        return 0
    if what in ('ui', 'all'):
        translate_all(collect(ui, rooms, qs, 'ui'), lang, 'en')
        translate_all(author_bases(ui), lang, 'ko')
    if what in ('rooms', 'all'):
        translate_all(collect(ui, rooms, qs, 'rooms'), lang, 'ko')
    if what in ('questions', 'all'):
        translate_all(collect(ui, rooms, qs, 'questions'), lang, 'en')
    writer(lang, ui, rooms, qs, load_cache(lang), what)
    print('  → i18n/%s/ 기록 완료' % lang)
    return 0


def main():
    lang = sys.argv[1] if len(sys.argv) > 1 else 'ja'
    what = 'all'
    if '--what' in sys.argv:
        what = sys.argv[sys.argv.index('--what') + 1]
    if lang != 'all' and lang not in LANGS:
        print('알 수 없는 언어: %s (%s)' % (lang, ', '.join(LANGS)))
        return 2
    return run(lang, what)


if __name__ == '__main__':
    sys.exit(main())
