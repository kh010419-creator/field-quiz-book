#!/usr/bin/env python3
"""12개 언어 화면 검증 — 로컬 저장소를 띄우고 언어별 홈·분야·퀴즈·시트를 돌며
  ① 남은 한국어 ② 콘솔 오류 ③ 스크린샷 을 모은다.

  python3 tools/test-i18n.py             # 12개 언어 전부
  python3 tools/test-i18n.py ja es       # 일부만
"""
import http.server
import json
import os
import re
import socketserver
import sys
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get('FQB_PORT', '8741'))
HANGUL = re.compile(r'[가-힣]')
LANGS = ['ko', 'en', 'ja', 'zh', 'es', 'de', 'fr', 'pt', 'vi', 'id', 'hi', 'ar']
OUT = os.path.join(ROOT, 'work/i18n-screens')


def serve():
    os.chdir(ROOT)

    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(('127.0.0.1', PORT), H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def visible_texts(page):
    return page.evaluate("""() => {
      const out = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
      let n;
      while ((n = walker.nextNode())) {
        const el = n.parentElement;
        if (!el) continue;
        if (el.closest('noscript,script,style,.lang-row')) continue;
        const t = (n.nodeValue || '').trim();
        if (!t) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        out.push(t);
      }
      for (const el of document.querySelectorAll('[aria-label],[placeholder],[title],[alt]')) {
        if (el.closest('.lang-row')) continue;
        for (const a of ['aria-label', 'placeholder', 'title', 'alt']) {
          const v = el.getAttribute(a);
          if (v) out.push(v.trim());
        }
      }
      return out;
    }""")


def main():
    from playwright.sync_api import sync_playwright
    langs = sys.argv[1:] or LANGS
    os.makedirs(OUT, exist_ok=True)
    httpd = serve()
    report = {}
    with sync_playwright() as p:
        b = p.chromium.launch()
        for lang in langs:
            errs, hangul = [], {}
            page = b.new_page(viewport={'width': 390, 'height': 844})
            page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
            page.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
            steps = [('home', None), ('room', '[data-act="open-room"][data-room="robot"]'),
                     ('workshop', '[data-act="open-workshop"]'), ('help', '[data-act="tut-open"]')]
            for name, sel in steps:
                if name == 'home':
                    page.goto('http://127.0.0.1:%d/?lang=%s&demo=1' % (PORT, lang), wait_until='load')
                    page.wait_for_timeout(900)
                else:
                    try:
                        el = page.query_selector(sel)
                        if not el:
                            continue
                        el.scroll_into_view_if_needed()
                        el.click()
                        page.wait_for_timeout(500)
                    except Exception as e:
                        errs.append('ACT %s: %s' % (name, e))
                        continue
                texts = visible_texts(page)
                if lang != 'ko':
                    for t in texts:
                        if HANGUL.search(t) and not t.startswith('관리자 열기'):
                            hangul.setdefault(t, name)
                page.screenshot(path=os.path.join(OUT, '%s-%s.png' % (lang, name)), full_page=False)
            page.close()
            report[lang] = {'errors': errs[:20], 'hangul': dict(list(hangul.items())[:20]), 'hangul_n': len(hangul)}
            print('%-3s 오류 %d · 한국어 잔존 %d' % (lang, len(errs), len(hangul)))
            for t, where in list(hangul.items())[:6]:
                print('     [%s] %s' % (where, t))
            for e in errs[:4]:
                print('     !', e[:160])
        b.close()
    httpd.shutdown()
    json.dump(report, open(os.path.join(OUT, 'report.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    bad = [l for l, r in report.items() if r['errors'] or (r['hangul_n'] and l != 'ko')]
    print('\n결과:', '전부 통과' if not bad else ('문제 %s' % ', '.join(bad)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
