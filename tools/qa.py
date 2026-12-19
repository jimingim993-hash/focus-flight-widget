#!/usr/bin/env python3
"""포커스 플라이트 위젯 화면 검수 — Playwright(headless)로 420×720 펼침 · 280×76 접힘 미니 바 · 웹 화면을 찍고 확인한다.
실행: python3 tools/qa.py <출력폴더>
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / ".qa"
OUT.mkdir(parents=True, exist_ok=True)
URL = (ROOT / "app" / "index.html").as_uri()

DESKTOP_STUB = r"""
(() => {
  const store = { collapsed: localStorage.getItem('qa.collapsed') === '1', pinned: false, auto: false, data: null };
  try { store.data = localStorage.getItem('qa.data') || null; } catch (e) {}
  const cbs = { collapsed: [], pin: [], auto: [] };
  window.__qa = { setCollapsed(v){ store.collapsed = !!v; cbs.collapsed.forEach(f => f(!!v)); },
                  setPinned(v){ store.pinned = !!v; cbs.pin.forEach(f => f(!!v)); }, drag: {start: 0, end: 0} };
  window.focusflight = {
    isDesktop: true, platform: 'win32', version: '1.0.0',
    loadData: () => store.data,
    saveData: (json) => { store.data = json; window.__qa.lastSaved = json; },
    load: () => Promise.resolve({}),
    setCollapsed: (v) => window.__qa.setCollapsed(v),
    isCollapsed: () => Promise.resolve(store.collapsed),
    isCollapsedSync: () => store.collapsed,
    onCollapsed: (cb) => cbs.collapsed.push(cb),
    dragStart: () => { window.__qa.drag.start++; }, dragEnd: () => { window.__qa.drag.end++; },
    togglePin: () => { store.pinned = !store.pinned; cbs.pin.forEach(f => f(store.pinned)); return Promise.resolve(store.pinned); },
    isPinned: () => Promise.resolve(store.pinned),
    onPinChanged: (cb) => cbs.pin.push(cb),
    getAutoStart: () => Promise.resolve(store.auto),
    setAutoStart: (v) => { store.auto = !!v; return Promise.resolve(store.auto); },
    onAutoStartChanged: (cb) => cbs.auto.push(cb),
    hideToTray: () => { window.__qa.hidden = true; },
    quit: () => {}
  };
})();
"""

results = []


def check(name, cond, detail=""):
    results.append((name, bool(cond), detail))
    print(("PASS " if cond else "FAIL ") + name + ((" — " + detail) if detail else ""))


def new_page(browser, w, h, desktop=True, collapsed=False, init_script=None):
    ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    if desktop:
        page.add_init_script(
            "try{ if(%s) localStorage.setItem('qa.collapsed','1'); else localStorage.removeItem('qa.collapsed'); }catch(e){}" % ("true" if collapsed else "false")
        )
        page.add_init_script(DESKTOP_STUB)
    if init_script:
        page.add_init_script(init_script)
    return ctx, page, errors


with sync_playwright() as p:
    browser = p.chromium.launch()

    # 1) 데스크톱 펼침 — 탑승 화면
    ctx, page, errors = new_page(browser, 420, 720, desktop=True)
    page.goto(URL)
    page.wait_for_timeout(500)
    is_desktop = page.evaluate("document.body.classList.contains('is-desktop')")
    is_web = page.evaluate("document.body.classList.contains('is-web')")
    check("desktop: body.is-desktop", is_desktop and not is_web)
    check("desktop: window buttons visible", page.locator("#btnPin").is_visible() and page.locator("#btnCollapse").is_visible() and page.locator("#btnHide").is_visible())
    check("desktop: mini bar hidden while expanded", not page.locator("#miniBar").is_visible())
    box = page.evaluate("(() => { const t = document.querySelector('.topbar'); const b = document.querySelector('.brand'); const w = document.querySelector('.win-actions'); const th = document.querySelector('.theme-switch'); return { topW: t.scrollWidth, topClient: t.clientWidth, brandR: b.getBoundingClientRect().right, winL: w.getBoundingClientRect().left, winR: w.getBoundingClientRect().right, thR: th.getBoundingClientRect().right }; })()")
    check("desktop: topbar fits 420px (no overlap / no overflow)", box["topW"] <= box["topClient"] + 1 and box["winR"] <= 420 and box["brandR"] < box["winL"], json.dumps(box))
    page.screenshot(path=str(OUT / "desktop_boarding_day.png"))

    # 테마 전환 + 핀 토글
    page.click('[data-theme-btn="night"]')
    page.wait_for_timeout(200)
    theme = page.evaluate("document.documentElement.dataset.theme")
    check("theme switch to night", theme == "night")
    page.click("#btnPin")
    page.wait_for_timeout(120)
    check("pin button toggles is-on", page.evaluate("document.getElementById('btnPin').classList.contains('is-on')"))
    page.screenshot(path=str(OUT / "desktop_boarding_night.png"))

    # 2) 이륙 → 비행 화면 (40분 프리셋)
    page.click('[data-dur="40"]')
    page.click("#btnTakeoff")
    page.wait_for_timeout(900)
    timer = page.locator("#flightTimer").inner_text()
    check("takeoff: flight timer running", timer in ("40:00", "39:59", "39:58"), timer)
    check("takeoff: flight screen visible", page.locator("#screen-flight").is_visible())
    check("flight: collapse button visible", page.locator("#btnCollapseFlight").is_visible())
    check("flight: data saved via bridge", page.evaluate("!!(window.__qa.lastSaved && JSON.parse(window.__qa.lastSaved)['ff.active'])"))
    page.screenshot(path=str(OUT / "desktop_flight_window.png"))

    # 3) 접힘 미니 바 (280×76) — 비행 중
    page.set_viewport_size({"width": 280, "height": 76})
    page.evaluate("window.__qa.setCollapsed(true)")
    page.wait_for_timeout(350)
    mini_visible = page.locator("#miniBar").is_visible()
    check("collapsed: mini bar visible", mini_visible)
    check("collapsed: app hidden", not page.locator(".app").is_visible())
    mb_route = page.locator("#mbRoute").inner_text()
    mb_time = page.locator("#mbTime").inner_text()
    check("collapsed: route shown", "→" in mb_route, mb_route)
    check("collapsed: remaining time shown", len(mb_time) == 5 and mb_time[2] == ":", mb_time)
    check("collapsed: pause + expand buttons visible", page.locator("#mbPause").is_visible() and page.locator("#mbExpand").is_visible())
    # 미니 바 손잡이를 끌면 dragStart/dragEnd 호출 (합성 포인터 이벤트)
    page.evaluate("""() => {
      const g = document.querySelector('#miniBar .mb-grip');
      g.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, button:0, pointerId:7, screenX:20, screenY:30, clientX:20, clientY:30}));
      document.dispatchEvent(new PointerEvent('pointermove', {bubbles:true, pointerId:7, screenX:60, screenY:50, clientX:60, clientY:50}));
      document.dispatchEvent(new PointerEvent('pointerup', {bubbles:true, pointerId:7, screenX:60, screenY:50, clientX:60, clientY:50}));
    }""")
    page.wait_for_timeout(80)
    drag0 = page.evaluate("window.__qa.drag")
    check("mini bar grip drag → bridge dragStart/dragEnd", drag0["start"] == 1 and drag0["end"] == 1, json.dumps(drag0))
    dims = page.evaluate("(() => { const r = document.getElementById('miniBar').getBoundingClientRect(); return {w: r.width, h: r.height, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight}; })()")
    check("collapsed: mini bar fills 280×76 (268×64 bar)", 260 <= dims["w"] <= 268 and 60 <= dims["h"] <= 76 and dims["sw"] <= 280 and dims["sh"] <= 76, json.dumps(dims))
    page.screenshot(path=str(OUT / "desktop_mini_flight.png"))

    # 미니 바 일시정지 → 재생
    t_before = page.locator("#mbTime").inner_text()
    page.click("#mbPause")
    page.wait_for_timeout(400)
    paused_cls = page.evaluate("document.getElementById('miniBar').classList.contains('is-paused')")
    paused_timer = page.locator("#mbTime").inner_text()
    check("mini bar pause works", paused_cls and paused_timer == t_before, t_before + " → " + paused_timer)
    page.screenshot(path=str(OUT / "desktop_mini_paused.png"))
    page.click("#mbPause")
    page.wait_for_timeout(300)
    check("mini bar resume works", not page.evaluate("document.getElementById('miniBar').classList.contains('is-paused')"))

    # 미니 바에서 펼치기 버튼·누르기·드래그
    page.set_viewport_size({"width": 420, "height": 720})
    page.evaluate("window.__qa.setCollapsed(false)")
    page.wait_for_timeout(200)
    check("expand: mini bar hidden again", not page.locator("#miniBar").is_visible() and page.locator(".app").is_visible())
    page.click("#btnCollapseFlight")
    page.wait_for_timeout(250)
    check("flight collapse button → mini bar", page.locator("#miniBar").is_visible())
    page.click("#mbExpand")
    page.wait_for_timeout(250)
    check("mini bar expand button → expanded", page.locator(".app").is_visible() and not page.locator("#miniBar").is_visible())
    page.click("#btnCollapseFlight")
    page.wait_for_timeout(250)
    page.click("#mbInfo")
    page.wait_for_timeout(250)
    check("mini bar info click → expanded", page.locator(".app").is_visible())

    # 페이지 드래그 바인딩 — 상단 브랜드 빈 곳을 끌면 dragStart/dragEnd 호출
    page.evaluate("""() => {
      const t = document.querySelector('.brand-text h1');
      t.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, button:0, pointerId:8, screenX:70, screenY:30, clientX:70, clientY:30}));
      document.dispatchEvent(new PointerEvent('pointermove', {bubbles:true, pointerId:8, screenX:112, screenY:62, clientX:112, clientY:62}));
      document.dispatchEvent(new PointerEvent('pointerup', {bubbles:true, pointerId:8, screenX:112, screenY:62, clientX:112, clientY:62}));
    }""")
    page.wait_for_timeout(80)
    drag1 = page.evaluate("window.__qa.drag")
    check("expanded drag anywhere → bridge dragStart/dragEnd", drag1["start"] == 2 and drag1["end"] == 2, json.dumps(drag1))

    # 야간 테마 미니 바
    page.set_viewport_size({"width": 280, "height": 76})
    page.evaluate("window.__qa.setCollapsed(true)")
    page.wait_for_timeout(350)
    page.screenshot(path=str(OUT / "desktop_mini_flight_night.png"))
    check("desktop page had no console errors", len(errors) == 0, "; ".join(errors[:3]))
    ctx.close()

    # 4) 접힘 상태로 앱 시작 (비행 없음) — 280×76
    ctx, page, errors = new_page(browser, 280, 76, desktop=True, collapsed=True)
    page.goto(URL)
    page.wait_for_timeout(400)
    check("start collapsed: mini bar visible", page.locator("#miniBar").is_visible())
    check("start collapsed: no-flight state", page.locator("#mbTime").inner_text() == "--:--" and not page.locator("#mbPause").is_visible(), page.locator("#mbRoute").inner_text())
    page.screenshot(path=str(OUT / "desktop_mini_idle.png"))
    check("start collapsed: no console errors", len(errors) == 0, "; ".join(errors[:3]))
    ctx.close()

    # 5) 웹(모바일) — 데스크톱 전용 요소 숨김
    ctx, page, errors = new_page(browser, 390, 844, desktop=False)
    page.goto(URL)
    page.wait_for_timeout(400)
    check("web: body.is-web", page.evaluate("document.body.classList.contains('is-web')"))
    check("web: desktop-only hidden (pin/collapse/mini bar)", not page.locator("#btnPin").is_visible() and not page.locator("#miniBar").is_visible() and not page.locator("#btnCollapseFlight").is_visible())
    page.screenshot(path=str(OUT / "web_mobile_boarding.png"))
    page.click('[data-dur="25"]')
    page.click("#btnTakeoff")
    page.wait_for_timeout(900)
    check("web: takeoff works", page.locator("#flightTimer").inner_text() in ("25:00", "24:59", "24:58"))
    page.screenshot(path=str(OUT / "web_mobile_flight.png"))
    check("web page had no console errors", len(errors) == 0, "; ".join(errors[:3]))
    ctx.close()

    browser.close()

failed = [r for r in results if not r[1]]
print("\n%d checks, %d failed" % (len(results), len(failed)))
sys.exit(1 if failed else 0)
