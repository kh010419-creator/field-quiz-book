#!/usr/bin/env python3
"""영어 모드(KO/EN) 검증·수집 도구.

  python3 tools/test-en.py sweep   # 영어 모드 화면을 돌며 남은 한국어 문자열을 모아 JSON으로 저장
  python3 tools/test-en.py check   # 한국어가 남아 있으면 실패(exit 1), 콘솔 오류도 검사

로컬 저장소를 내장 http.server 로 띄우고 playwright(chromium)로 390x844 화면을 돈다.
"""
import http.server
import json
import os
import re
import socketserver
import sys
import threading
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8731
HANGUL = re.compile(r"[가-힣]")
JOBS = []          # (label, url_tail, actions)


def serve():
    os.chdir(ROOT)

    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def texts(page):
    return page.evaluate("""() => {
      const out = new Set();
      const walk = (n) => {
        if (n.nodeType === 3) {
          const t = (n.nodeValue || '').trim();
          if (t) out.add(t);
        } else if (n.nodeType === 1) {
          for (const c of n.children) walk(c);
          for (const a of ['aria-label','placeholder','title','alt']) {
            const v = n.getAttribute && n.getAttribute(a);
            if (v) out.add(v.trim());
          }
        }
      };
      walk(document.body);
      return Array.from(out);
    }""")


def visible_texts(page):
    return page.evaluate("""() => {
      const out = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
      let n;
      while ((n = walker.nextNode())) {
        const el = n.parentElement;
        if (!el) continue;
        const t = (n.nodeValue || '').trim();
        if (!t) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        out.push(t);
      }
      for (const el of document.querySelectorAll('[aria-label],[placeholder],[title],[alt]')) {
        for (const a of ['aria-label','placeholder','title','alt']) {
          const v = el.getAttribute(a);
          if (v) out.push(v.trim());
        }
      }
      return out;
    }""")


def run(actions):
    from playwright.sync_api import sync_playwright
    found = {}
    errors = []
    with sync_playwright() as p:
        b = p.chromium.launch()
        page = b.new_page(viewport={"width": 390, "height": 844})
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto("http://127.0.0.1:%d/" % PORT, wait_until="load")
        page.wait_for_timeout(700)
        for label, fn in actions:
            try:
                fn(page)
                page.wait_for_timeout(260)
            except Exception as e:      # 화면이 없어 못 누르는 경우는 건너뛴다
                errors.append("ACT %s: %s" % (label, e))
                continue
            for s in visible_texts(page):
                if HANGUL.search(s):
                    found.setdefault(s, []).append(label)
            try:
                page.keyboard.press("Escape")
            except Exception:
                pass
        b.close()
    return found, errors


def click_act(act):
    def fn(page):
        sel = '[data-act="%s"]' % act
        el = page.query_selector(sel)
        if not el:
            raise RuntimeError("no element")
        el.scroll_into_view_if_needed()
        el.click()
    return fn


def click_sel(sel):
    def fn(page):
        el = page.query_selector(sel)
        if not el:
            raise RuntimeError("no element")
        el.scroll_into_view_if_needed()
        el.click()
    return fn


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "sweep"
    lang = sys.argv[2] if len(sys.argv) > 2 else "en"
    httpd = serve()
    jobs = [("home", lambda page: None)]
    for tab in ["add", "ebook", "points"]:
        jobs.append(("tab:" + tab, click_sel('[data-act="tab"][data-tab="%s"]' % tab)))
    for act in ["tut-open", "open-me", "open-workshop", "rank-open", "notebook-open",
                "tier-open", "sos-open", "daily-start", "random-study", "flash-start",
                "week-open", "duel-open"]:
        jobs.append(("act:" + act, click_act(act)))
    rooms = ["robot", "electric", "factory", "cnc", "pneumatic", "welding", "hvac", "quality",
             "logistics", "maintenance", "cad", "semiconductor", "sensor", "it", "data", "energy",
             "kitchen", "coffee", "auto", "fire", "construction", "fun"]
    for r in rooms:
        jobs.append(("room:" + r, click_sel('[data-act="open-room"][data-room="%s"]' % r)))
        jobs.append(("room-quiz:" + r, lambda page, r=r: (click_sel('[data-act="open-room"][data-room="%s"]' % r)(page),
                                                          page.wait_for_timeout(120),
                                                          click_sel('[data-act="quiz"]')(page))))
    if lang != "en":
        jobs = jobs[:1]
    found, errors = run(jobs)
    out = {"lang": lang, "strings": {k: v[:3] for k, v in found.items()},
           "errors": errors[:60], "count": len(found)}
    path = os.path.join(ROOT, "work", "sweep-%s-%s.json" % (lang, mode))
    json.dump(out, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("남은 한국어 문자열 %d개 · 콘솔 오류 %d건 → %s" % (len(found), len(errors), path))
    for k in list(found)[:40]:
        print("  ", k)
    if errors:
        print("--- errors ---")
        for e in errors[:15]:
            print("  ", e)
    if mode == "check" and found:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
