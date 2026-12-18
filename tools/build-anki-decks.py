#!/usr/bin/env python3
"""AnkiWeb 공유 덱(.apkg) 2종 빌드 — 2026-12-18 요청 작업.

심화(유료) 문항 중 대표 두 분야를 10문항씩 카드로 만든다.
  - 로봇·PLC 현장 10초 퀴즈   (자동화로봇·PLC 심화 10문항)
  - 전기·설비 10초 퀴즈      (전기·설비 심화 10문항)
카드 앞면 = 문제 + 4지선다, 뒷면 = 정답 + 해설 (+ 도해가 있는 문항은 그림).
덱 설명란에 앱 링크(`https://kh010419-creator.github.io/field-quiz-book/?src=ankiweb`)를 넣는다.
실명·회사명·차종명은 넣지 않는다.

출력: /workspace/downloads/로봇PLC-현장-10초-퀴즈.apkg
      /workspace/downloads/전기설비-현장-10초-퀴즈.apkg
사용: python3 tools/build-anki-decks.py
"""
import hashlib
import html
import importlib.util
import json
import os
import secrets
import sqlite3
import sys
import tempfile
import time
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT_DIR = '/workspace/downloads'
SITE = 'https://kh010419-creator.github.io/field-quiz-book/'
APP_LINK = SITE + '?src=ankiweb'
BANNED = ('이강호', '아성', 'NQ6', '크롱', '크로옹', 'kroong')

DECKS = [
    {
        'room': 'robot',
        'name': '로봇·PLC 현장 10초 퀴즈',
        'file': '로봇PLC-현장-10초-퀴즈.apkg',
        'desc': ('현장 엔지니어들이 직접 낸 자동화로봇·PLC 심화 10문항. '
                 '10초 안에 답을 고르고 해설로 확인하세요. '
                 '무료 10초 퀴즈 앱: <a href="%s">%s</a>' % (APP_LINK, APP_LINK)),
    },
    {
        'room': 'electric',
        'name': '전기·설비 10초 퀴즈',
        'file': '전기설비-현장-10초-퀴즈.apkg',
        'desc': ('현장 엔지니어들이 직접 낸 전기·설비 심화 10문항. '
                 '10초 안에 답을 고르고 해설로 확인하세요. '
                 '무료 10초 퀴즈 앱: <a href="%s">%s</a>' % (APP_LINK, APP_LINK)),
    },
]

CIRCLED = ['①', '②', '③', '④']

MODEL_CSS = """
.card {
  font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR",
               "Malgun Gothic", system-ui, sans-serif;
  font-size: 18px;
  line-height: 1.55;
  text-align: left;
  color: #15181d;
  background: #f2f4f7;
  padding: 16px;
}
.qmeta { font-size: 12px; font-weight: 700; color: #2b59ff; margin-bottom: 6px; }
.qtext { font-size: 20px; font-weight: 800; line-height: 1.45; letter-spacing: -.02em; }
.opts { margin-top: 14px; }
.opt { padding: 8px 12px; margin-bottom: 6px; border: 1px solid #d6dbe6;
       border-radius: 10px; background: #fff; }
.opt .num { font-weight: 800; color: #2b59ff; margin-right: 6px; }
hr#answer { border: 0; border-top: 1px solid #d6dbe6; margin: 16px 0; }
.ansline { font-size: 19px; font-weight: 800; color: #0b7a56; }
.ansline .num { margin-right: 6px; }
.ex { margin-top: 10px; background: #fff; border: 1px solid #e7e9ee;
      border-radius: 12px; padding: 12px 14px; font-size: 15px; font-weight: 400;
      color: #3d434d; line-height: 1.65; }
.ex b { color: #2b59ff; font-weight: 800; }
.imgbox { margin-top: 12px; }
.imgbox img { max-width: 100%; border-radius: 10px; border: 1px solid #e7e9ee;
              background: #fff; }
.src { margin-top: 12px; font-size: 11px; color: #737a86; }
.nightMode, .night_mode { background: #1b1f27; color: #e7e9ee; }
.nightMode .opt, .nightMode .ex { background: #252b36; border-color: #3a4354; }
.nightMode .qtext, .nightMode .ansline { color: #f2f4f7; }
.nightMode .ansline { color: #4fd1a1; }
.nightMode .src { color: #9aa3b2; }
""".strip()

QFMT = '<div class="qmeta">{{Meta}}</div>\n{{Front}}'
AFMT = ('{{FrontSide}}\n<hr id="answer">\n<div class="ansline">{{Back}}</div>')

NOTE_TYPE_NAME = '현장 10초 퀴즈'


def load_seeds():
    spec = importlib.util.spec_from_file_location('bseo', os.path.join(HERE, 'build-seo.py'))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m.load_data()


def checksum(text):
    return int(hashlib.sha1(text.encode('utf-8')).hexdigest()[:8], 16)


def rnd_guid():
    alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
    return ''.join(secrets.choice(alphabet) for _ in range(10))


def build_apkg(deck_cfg, seeds, rooms):
    room = [r for r in rooms if r['id'] == deck_cfg['room']][0]
    items = [s for s in seeds if s.get('room') == deck_cfg['room'] and s.get('deep')]
    items.sort(key=lambda s: (-(s.get('useful') or 0), seeds.index(s)))
    if len(items) != 10:
        sys.exit('%s 심화 문항이 10개가 아닙니다: %d' % (deck_cfg['room'], len(items)))

    now_ms = int(time.time() * 1000)
    now_s = int(time.time())
    deck_id = now_ms + 1
    model_id = now_ms + 2

    tmpdir = tempfile.mkdtemp(prefix='fqb-anki-')
    db_path = os.path.join(tmpdir, 'collection.anki2')
    con = sqlite3.connect(db_path)
    cur = con.cursor()
    cur.executescript('''
CREATE TABLE col (id integer primary key, crt integer not null, mod integer not null,
  scm integer not null, ver integer not null, dty integer not null, usn integer not null,
  ls integer not null, conf text not null, models text not null, decks text not null,
  dconf text not null, tags text not null);
CREATE TABLE notes (id integer primary key, guid text not null, mid integer not null,
  mod integer not null, usn integer not null, tags text not null, flds text not null,
  sfld integer not null, csum integer not null, flags integer not null, data text not null);
CREATE TABLE cards (id integer primary key, nid integer not null, did integer not null,
  ord integer not null, mod integer not null, usn integer not null, type integer not null,
  queue integer not null, due integer not null, ivl integer not null, factor integer not null,
  reps integer not null, lapses integer not null, left integer not null, odue integer not null,
  odid integer not null, flags integer not null, data text not null);
CREATE TABLE revlog (id integer primary key, cid integer not null, usn integer not null,
  ease integer not null, ivl integer not null, lastIvl integer not null, factor integer not null,
  time integer not null, type integer not null);
CREATE TABLE graves (usn integer not null, oid integer not null, type integer not null);
CREATE INDEX ix_notes_usn ON notes (usn);
CREATE INDEX ix_cards_usn ON cards (usn);
CREATE INDEX ix_revlog_usn ON revlog (usn);
CREATE INDEX ix_cards_nid ON cards (nid);
CREATE INDEX ix_cards_sched ON cards (did, queue, due);
CREATE INDEX ix_revlog_cid ON revlog (cid);
CREATE INDEX ix_notes_csum ON notes (csum);
''')

    model = {
        'id': model_id,
        'name': NOTE_TYPE_NAME,
        'type': 0,
        'mod': now_s,
        'usn': -1,
        'sortf': 0,
        'did': deck_id,
        'tmpls': [{
            'name': '카드 1',
            'ord': 0,
            'qfmt': QFMT,
            'afmt': AFMT,
            'bqfmt': '',
            'bafmt': '',
            'did': None,
            'bfont': '',
            'bsize': 0,
        }],
        'flds': [
            {'name': 'Front', 'ord': 0, 'sticky': False, 'rtl': False, 'font': 'Arial',
             'size': 20, 'media': []},
            {'name': 'Back', 'ord': 1, 'sticky': False, 'rtl': False, 'font': 'Arial',
             'size': 20, 'media': []},
            {'name': 'Meta', 'ord': 2, 'sticky': False, 'rtl': False, 'font': 'Arial',
             'size': 20, 'media': []},
        ],
        'css': MODEL_CSS,
        'latexPre': '\\documentclass[12pt]{article}\n\\special{preamble}{\\usepackage{amssymb,amsmath,latexsym,amsfonts}}',
        'latexPost': '\\end{document}',
        'latexsvg': False,
        'req': [[0, 'any', [0]]],
        'tags': [],
        'vers': [],
    }

    def deck_obj(did, name, desc):
        return {
            'id': did, 'name': name, 'mod': now_s, 'usn': -1,
            'lrnToday': [0, 0], 'revToday': [0, 0], 'newToday': [0, 0], 'timeToday': [0, 0],
            'collapsed': False, 'browserCollapsed': False, 'desc': desc, 'dyn': 0,
            'conf': 1, 'extendNew': 0, 'extendRev': 0,
        }

    decks = {
        '1': deck_obj(1, 'Default', ''),
        str(deck_id): deck_obj(deck_id, deck_cfg['name'], deck_cfg['desc']),
    }
    dconf = {
        '1': {
            'id': 1, 'name': 'Default', 'mod': 0, 'usn': 0, 'maxTaken': 60,
            'autoplay': True, 'timer': 0, 'replayq': True, 'bg': '', 'imgsize': 0,
            'new': {'bury': True, 'delays': [1.0, 10.0], 'initialFactor': 2500,
                    'ints': [1, 4, 7], 'order': 1, 'perDay': 20},
            'rev': {'bury': True, 'ease4': 1.3, 'fuzz': 0.05, 'ivlFct': 1.0,
                    'maxIvl': 36500, 'perDay': 100, 'hardFactor': 1.2},
            'lapse': {'delays': [10.0], 'leechAction': 0, 'leechFails': 8,
                      'minInt': 1, 'mult': 0.0},
            'dyn': False,
        }
    }
    conf = {
        'activeDecks': [deck_id], 'curDeck': deck_id, 'newSpread': 0,
        'collapseTime': 1200, 'estTimes': True, 'dueCounts': True,
        'curModel': model_id, 'nextPos': len(items) + 1, 'sortType': 'noteFld',
        'sortBackwards': False, 'addToCur': True,
    }
    cur.execute(
        'INSERT INTO col (id, crt, mod, scm, ver, dty, usn, ls, conf, models, decks, dconf, tags) '
        'VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
        (1, now_s, now_ms, now_ms, 11, 0, 0, 0,
         json.dumps(conf, ensure_ascii=False),
         json.dumps({str(model_id): model}, ensure_ascii=False),
         json.dumps(decks, ensure_ascii=False),
         json.dumps(dconf, ensure_ascii=False), '{}'))

    media = {}
    media_files = []
    for i, s in enumerate(items):
        q = html.escape(s['q'], quote=True)
        opts = ''.join('<div class="opt"><span class="num">%s</span>%s</div>'
                       % (CIRCLED[k], html.escape(o, quote=True))
                       for k, o in enumerate(s['opts']))
        front = '<div class="qtext">' + q + '</div><div class="opts">' + opts + '</div>'
        ans = s['ans']
        back = '<span class="num">%s</span>%s' % (
            CIRCLED[ans], html.escape(s['opts'][ans], quote=True))
        ex = html.escape(s.get('ex', ''), quote=True)
        if ex:
            back += '<div class="ex"><b>해설</b> ' + ex + '</div>'
        img = str(s.get('img') or '')
        if img:
            img_path = os.path.join(ROOT, img)
            if not os.path.isfile(img_path):
                sys.exit('도해 파일이 없습니다: %s' % img)
            fname = os.path.basename(img)
            if fname not in media.values():
                mkey = str(len(media))
                media[mkey] = fname
                media_files.append((mkey, img_path))
            back += '<div class="imgbox"><img src="%s" alt="해설 도해"></div>' % html.escape(fname)
        author = html.escape(s.get('author', '현장 실무자'), quote=True)
        useful = int(s.get('useful') or 0)
        back += '<div class="src">출제: %s · 유익함 %d · 현장지식 퀴즈북</div>' % (author, useful)
        meta = '%s · 심화' % html.escape(room.get('name', room['id']), quote=True)

        nid = now_ms + 100 + i
        cid = now_ms + 200 + i
        flds = '\x1f'.join([front, back, meta])
        sfld = q
        csum = checksum(q)
        cur.execute(
            'INSERT INTO notes (id, guid, mid, mod, usn, tags, flds, sfld, csum, flags, data) '
            'VALUES (?,?,?,?,?,?,?,?,?,?,?)',
            (nid, rnd_guid(), model_id, now_s, -1, '', flds, sfld, csum, 0, ''))
        cur.execute(
            'INSERT INTO cards (id, nid, did, ord, mod, usn, type, queue, due, ivl, factor, '
            'reps, lapses, left, odue, odid, flags, data) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
            (cid, nid, deck_id, 0, now_s, -1, 0, 0, i + 1, 0, 0, 0, 0, 0, 0, 0, 0, ''))
    con.commit()
    con.close()

    out_path = os.path.join(OUT_DIR, deck_cfg['file'])
    with zipfile.ZipFile(out_path, 'w', zipfile.ZIP_DEFLATED) as z:
        z.write(db_path, 'collection.anki2')
        z.writestr('media', json.dumps(media, ensure_ascii=False))
        for mkey, src in media_files:
            z.write(src, mkey)
    return out_path, len(items), len(media_files)


def validate(path, deck_cfg):
    """만든 .apkg 자체 점검 — 구조·카드 수·링크·금지어·DB 무결성."""
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        assert 'collection.anki2' in names and 'media' in names, names
        tmpdir = tempfile.mkdtemp(prefix='fqb-anki-chk-')
        z.extract('collection.anki2', tmpdir)
        media = json.loads(z.read('media').decode('utf-8'))
        for k in media:
            assert k in names, 'media file missing: ' + k
        con = sqlite3.connect(os.path.join(tmpdir, 'collection.anki2'))
        cur = con.cursor()
        assert cur.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
        nc = cur.execute('SELECT count(*) FROM notes').fetchone()[0]
        cc = cur.execute('SELECT count(*) FROM cards').fetchone()[0]
        assert nc == 10 and cc == 10, (nc, cc)
        col = cur.execute('SELECT models, decks, conf, dconf FROM col').fetchone()
        models = json.loads(col[0]); decks = json.loads(col[1])
        deck = [d for d in decks.values() if d['name'] == deck_cfg['name']][0]
        assert APP_LINK in deck['desc'], deck['desc'][:80]
        rows = cur.execute('SELECT flds FROM notes ORDER BY id').fetchall()
        all_text = json.dumps(models, ensure_ascii=False) + json.dumps(decks, ensure_ascii=False)
        for (flds,) in rows:
            parts = flds.split('\x1f')
            assert len(parts) == 3 and all(p.strip() for p in parts), len(parts)
            all_text += flds
        for w in BANNED:
            assert w.lower() not in all_text.lower(), '금지어: ' + w
        con.close()
    return nc, cc, len(media), os.path.getsize(path)


def main():
    rooms, seeds = load_seeds()
    os.makedirs(OUT_DIR, exist_ok=True)
    for cfg in DECKS:
        path, n, nm = build_apkg(cfg, seeds, rooms)
        nc, cc, nmedia, size = validate(path, cfg)
        print('%-32s %s · 카드 %d · 미디어 %d · %.1fKB · 링크/금지어/무결성 OK'
              % (cfg['name'], os.path.basename(path), cc, nmedia, size / 1024.0))


if __name__ == '__main__':
    main()
