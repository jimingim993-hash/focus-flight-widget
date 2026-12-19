/* Electron 없이 electron/main.js 의 화면 자동 갱신 · F5/Ctrl+R · 접기/펼치기 · 창 좌표 복구 · 데이터 저장을 검증한다.
   A) 기본: 웹 확인 전에 내장 app/ 화면을 먼저 띄운다
   B) 웹에 더 새 버전이 있으면 웹 화면으로 전환
   C) 웹이 낡은 버전이면 내장 화면 유지
   D) 오프라인이면 내장 화면 그대로
   E) 웹 화면에 preload 브리지·화면 요소가 없으면 내장으로 폴백
   F) F5(강제 새로고침) → 캐시를 비우고 새 버전 화면으로
   G) Ctrl+R → F5 와 같게 강제 새로고침
   H) 5분 주기 확인 → 새 버전이 생기면 자동 전환
   I) 트레이 메뉴 — 꺼내기 · 접기 · 항상 위 · 화면 새로고침 · 완전히 끄기
   J) 펼친 창 420×720 (작업영역 1040)
   K) 작은 화면(작업영역 700) → 높이 660 으로 작업표시줄 침범 없음
   L) 접기(280×76 · 항상 위) → 펼치기 왕복해도 높이 유지
   M) 화면 밖 좌표로 저장된 창 → 작업영역 안으로 복구
   N) 데이터 저장(data:save) → ff.* 만 앱 데이터 폴더 JSON 에 보관 · data:loadSync 로 반환
   O) 컴퓨터 켜면 자동 실행 → 로그인 항목 등록
   P) 창 끌기 → 커서를 따라 이동, 놓으면 화면 안으로 맞춤
   실행: node tools/test-main-update.mjs
*/
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import Module from 'node:module';
import os from 'node:os';
import path from 'node:path';

const MAIN = path.resolve(import.meta.dirname, '..', 'electron', 'main.js');
const REMOTE = 'https://jimingim993-hash.github.io/focus-flight-widget/';
const APP_VERSION = JSON.parse(readFileSync(path.resolve(import.meta.dirname, '..', 'package.json'), 'utf8')).version;
const NEXT_VERSION = (() => { const p = APP_VERSION.split('.').map(Number); p[2] += 1; return p.join('.'); })();
const PREV_VERSION = (() => { const p = APP_VERSION.split('.').map(Number); p[2] -= 1; return p.join('.'); })();

const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));

function makeFake({ appData, remoteVersion = null, loadURLRejects = false, page = null, screenHeight = 1040 }) {
  let currentRemote = remoteVersion;
  let cursor = { x: 0, y: 0 };
  const calls = {
    loadURL: [], loadFile: [], cleared: [], setPath: [], quit: 0, created: null,
    handles: {}, events: {}, trayTemplates: [], loginSet: [], loginOpen: false,
    alwaysOnTop: []
  };
  const wcHandlers = {};
  const winHandlers = {};

  class WC {
    constructor() {
      this.currentURL = '';
      this.page = page;
      this.session = {
        clearCache: () => { calls.cleared.push('cache'); return Promise.resolve(true); },
        clearStorageData: (o) => { calls.cleared.push('storage:' + (o && o.storages ? o.storages.join(',') : '')); return Promise.resolve(true); },
        clearHostResolverCache: () => { calls.cleared.push('dns'); return Promise.resolve(true); }
      };
      this.sent = [];
    }
    on(ev, cb) { wcHandlers[ev] = cb; }
    once(ev, cb) { wcHandlers['once:' + ev] = cb; }
    send(ch, ...a) { this.sent.push([ch, ...a]); }
    setWindowOpenHandler() {}
    focus() {}
    getURL() { return this.currentURL; }
    executeJavaScript() {
      if (this.page) return Promise.resolve(this.page);
      return Promise.resolve({ bridge: true, version: APP_VERSION, ui: true });
    }
  }

  class BW {
    constructor(opts) {
      this.opts = opts;
      this.bounds = { x: opts.x, y: opts.y, width: opts.width, height: opts.height };
      this.visible = true;
      calls.created = { ...this.bounds };
      calls.bw = this;
      this.webContents = new WC();
    }
    setAlwaysOnTop(v) { calls.alwaysOnTop.push(!!v); }
    loadURL(url) {
      calls.loadURL.push([url]);
      this.webContents.currentURL = url;
      return loadURLRejects ? Promise.reject(new Error('net::ERR_INTERNET_DISCONNECTED')) : Promise.resolve();
    }
    loadFile(file) {
      calls.loadFile.push(file);
      this.webContents.currentURL = 'file://' + file;
      return Promise.resolve();
    }
    on(ev, cb) { winHandlers[ev] = cb; }
    once(ev, cb) { winHandlers['once:' + ev] = cb; }
    show() { this.visible = true; }
    hide() { this.visible = false; }
    focus() {}
    isVisible() { return this.visible; }
    isMinimized() { return false; }
    restore() {}
    getBounds() { return { ...this.bounds }; }
    setBounds(b) { this.bounds = { ...this.bounds, ...b }; }
    isDestroyed() { return false; }
  }

  const appHandlers = {};
  const displays = [{ workArea: { x: 0, y: 0, width: 1920, height: screenHeight } }];

  const electron = {
    app: {
      getPath: (name) => (name === 'appData' ? appData : path.join(appData, 'userdata')),
      setPath: (name, p) => { calls.setPath.push([name, p]); },
      requestSingleInstanceLock: () => true,
      whenReady: () => Promise.resolve(),
      on(ev, cb) { appHandlers[ev] = cb; },
      quit() { calls.quit++; },
      isPackaged: true,
      getLoginItemSettings: () => ({ openAtLogin: calls.loginOpen }),
      setLoginItemSettings: (o) => { calls.loginSet.push({ ...o }); calls.loginOpen = !!o.openAtLogin; }
    },
    BrowserWindow: BW,
    ipcMain: {
      handle(ch, fn) { calls.handles[ch] = fn; },
      on(ch, fn) { calls.events[ch] = fn; }
    },
    Tray: class {
      setToolTip() {}
      setContextMenu(menu) { calls.trayTemplates.push(menu && menu.template ? menu.template : []); }
      on() {}
    },
    Menu: { buildFromTemplate: (tpl) => ({ template: tpl }) },
    screen: {
      getPrimaryDisplay: () => displays[0],
      getAllDisplays: () => displays,
      getDisplayMatching: () => displays[0],
      getCursorScreenPoint: () => ({ ...cursor })
    },
    nativeImage: { createFromPath: () => ({ isEmpty: () => true, resize: () => ({}) }), createEmpty: () => ({}) },
    shell: { openExternal() {} },
    dialog: { showMessageBox: async () => ({ response: 1 }) },
    net: {
      fetch: async (url) => {
        if (String(url).startsWith('https://api.github.com/')) {
          return { ok: true, json: async () => ({ tag_name: `v${APP_VERSION}`, assets: [] }) };
        }
        if (!currentRemote) throw new Error('offline');
        return { ok: true, text: async () => `<html data-app-version="${currentRemote}">` };
      }
    }
  };

  return {
    electron, calls, wcHandlers, winHandlers, appHandlers,
    get window() { return calls.bw || null; },
    setRemote: (v) => { currentRemote = v; },
    setCursor: (x, y) => { cursor = { x, y }; }
  };
}

async function run(name, opts, check) {
  const appData = mkdtempSync(path.join(os.tmpdir(), 'focusflight-test-'));
  const dataDir = path.join(appData, 'FocusFlight-Widget');
  mkdirSync(dataDir, { recursive: true });
  if (opts.state) writeFileSync(path.join(dataDir, 'window-state.json'), JSON.stringify(opts.state), 'utf8');
  if (opts.data) writeFileSync(path.join(dataDir, 'focusflight-data.json'), JSON.stringify(opts.data), 'utf8');

  const fake = makeFake({ ...opts, appData });
  const intervals = [];
  const origSetInterval = globalThis.setInterval;
  globalThis.setInterval = (fn, ms, ...a) => {
    intervals.push({ fn, ms });
    return { unref() {}, ref() {} };
  };
  fake.intervals = intervals;
  fake.tickInterval = async (ms) => {
    const it = intervals.find((x) => x.ms === ms);
    if (!it) return false;
    it.fn();
    await wait(160);
    return true;
  };
  fake.tickAuto = () => fake.tickInterval(5 * 60 * 1000);
  const origLoad = Module._load;
  Module._load = function (req, parent, isMain) {
    if (req === 'electron') return fake.electron;
    return origLoad.call(this, req, parent, isMain);
  };
  const src = readFileSync(MAIN, 'utf8');
  const mod = new Module(MAIN, null);
  mod.filename = MAIN;
  mod.paths = Module._nodeModulePaths(path.dirname(MAIN));
  try { mod._compile(src, MAIN); } catch (e) { throw e; }

  await wait(80);                    // loadLatest(): 캐시 정리 → 내장 로드 → 웹 버전 확인
  fake.wcHandlers['did-finish-load']?.();
  await wait(40);
  if (opts.after) await opts.after(fake);

  globalThis.setInterval = origSetInterval;
  Module._load = origLoad;

  let result;
  try { result = check(fake.calls, { appData, dataDir, fake }); }
  catch (err) { console.error(err); result = false; }
  console.log(`${result ? 'PASS' : 'FAIL'} — ${name}:`, JSON.stringify({
    loadURL: fake.calls.loadURL.map((x) => x[0]),
    loadFile: fake.calls.loadFile.map((x) => path.basename(x)),
    cleared: fake.calls.cleared.length
  }));
  return result;
}

const loadedLocalLast = (c) => c.loadFile.length > 0 && c.loadFile[c.loadFile.length - 1].endsWith(path.join('app', 'index.html'));

let ok = true;

ok = await run('A) 기본 → 내장 먼저 · 웹 버전 같으면 내장 유지', { remoteVersion: APP_VERSION }, (c) => {
  return c.loadFile.length === 1 && loadedLocalLast(c) && c.loadURL.length === 0
    && c.cleared.some((x) => x.includes('serviceworkers'));
}) && ok;

ok = await run('B) 웹에 더 새 버전 → 웹 화면으로 전환', { remoteVersion: NEXT_VERSION }, (c) => {
  return c.loadFile.length === 1 && c.loadURL.length === 1 && c.loadURL[0][0] === REMOTE;
}) && ok;

ok = await run(`C) 웹이 낡은 버전(${PREV_VERSION}) → 내장 유지`, { remoteVersion: PREV_VERSION }, (c) => {
  return c.loadFile.length === 1 && c.loadURL.length === 0;
}) && ok;

ok = await run('D) 오프라인 → 내장 화면 그대로', { remoteVersion: null }, (c) => {
  return c.loadFile.length === 1 && c.loadURL.length === 0;
}) && ok;

ok = await run('E) 웹 화면에 브리지·화면 요소 없음 → 내장으로 폴백', {
  remoteVersion: NEXT_VERSION,
  page: { bridge: false, version: NEXT_VERSION, ui: true }
}, (c) => {
  return c.loadURL.length === 1 && c.loadFile.length === 2 && loadedLocalLast(c);
}) && ok;

ok = await run('F) F5 → 캐시 비우고 새 버전 화면으로', {
  remoteVersion: APP_VERSION,
  after: async (fake) => {
    fake.setRemote(NEXT_VERSION);
    const ev = { prevented: 0, preventDefault() { this.prevented++; } };
    fake.wcHandlers['before-input-event'](ev, { type: 'keyDown', key: 'F5' });
    await wait(240);
    fake.calls.f5Prevented = ev.prevented;
  }
}, (c) => c.loadURL.length === 1 && c.loadURL[0][0] === REMOTE
   && c.cleared.filter((x) => x.includes('serviceworkers')).length >= 2 && c.f5Prevented === 1) && ok;

ok = await run('G) Ctrl+R → 강제 새로고침', {
  remoteVersion: APP_VERSION,
  after: async (fake) => {
    fake.setRemote(NEXT_VERSION);
    const ev = { prevented: 0, preventDefault() { this.prevented++; } };
    fake.wcHandlers['before-input-event'](ev, { type: 'keyDown', key: 'r', control: true });
    await wait(240);
    fake.calls.ctrlPrevented = ev.prevented;
  }
}, (c) => c.loadURL.length === 1 && c.ctrlPrevented === 1) && ok;

ok = await run('H) 5분 주기 확인 → 새 버전이 생기면 자동 전환', {
  remoteVersion: APP_VERSION,
  after: async (fake) => { fake.setRemote(NEXT_VERSION); await fake.tickAuto(); }
}, (c) => c.loadURL.length === 1 && c.loadURL[0][0] === REMOTE) && ok;

ok = await run('I) 트레이 메뉴 — 꺼내기 · 접기 · 항상 위 · 새로고침 · 완전히 끄기', { remoteVersion: APP_VERSION }, (c) => {
  const tpl = c.trayTemplates[c.trayTemplates.length - 1] || [];
  const labels = tpl.filter((x) => x.label).map((x) => x.label);
  return labels.includes('꺼내기') && labels.includes('작게 접기') && labels.includes('완전히 끄기')
    && labels.includes('항상 위에 고정') && labels.includes('화면 새로고침 (F5)')
    && labels.includes('컴퓨터 켜면 자동 실행')
    && tpl.find((x) => x.label === '항상 위에 고정').type === 'checkbox';
}) && ok;

ok = await run('J) 펼친 창 = 420×720 (작업영역 1040)', { remoteVersion: APP_VERSION }, (c) => {
  return c.created.width === 420 && c.created.height === 720;
}) && ok;

ok = await run('K) 작은 화면(작업영역 700) → 펼친 높이 660', {
  remoteVersion: APP_VERSION,
  screenHeight: 700
}, (c) => {
  return c.created.width === 420 && c.created.height === 660 && c.bw.bounds.height === 660;
}) && ok;

ok = await run('L) 접기(280×76 · 항상 위) → 펼치기 왕복해도 높이 660 유지', {
  remoteVersion: APP_VERSION,
  screenHeight: 700,
  after: async (fake) => {
    fake.calls.events['win:collapse'](null, true);
    await wait(20);
    fake.calls.collapsedSize = { ...fake.calls.bw.bounds };
    fake.calls.collapsedSent = fake.calls.bw.webContents.sent.slice();
    fake.calls.topWhileCollapsed = fake.calls.alwaysOnTop[fake.calls.alwaysOnTop.length - 1];
    fake.calls.events['win:collapse'](null, false);
    await wait(20);
  }
}, (c) => {
  const mini = c.collapsedSize || {};
  return mini.width === 280 && mini.height === 76 && c.topWhileCollapsed === true
    && c.collapsedSent.some((x) => x[0] === 'collapsed' && x[1] === true)
    && c.bw.bounds.width === 420 && c.bw.bounds.height === 660;
}) && ok;

ok = await run('M) 화면 밖 좌표(5000, 5000) → 작업영역 안으로 복구', {
  remoteVersion: APP_VERSION,
  state: { pinned: true, collapsed: false, normalBounds: { x: 5000, y: 5000, width: 420, height: 720 } }
}, (c) => {
  const b = c.created;
  return b.x === 1500 && b.y === 320 && b.width === 420 && b.height === 720 && c.bw.opts.alwaysOnTop === true;
}) && ok;

ok = await run('N) 데이터 저장 → ff.* 만 JSON 에 보관 · loadSync 반환', {
  remoteVersion: APP_VERSION,
  data: { 'ff.theme': 'night', 'ff.duration': '40' },
  after: async (fake) => {
    const ev = {};
    fake.calls.events['data:loadSync'](ev);
    fake.calls.loadedRaw = ev.returnValue;
    fake.calls.events['data:save'](null, JSON.stringify({ 'ff.theme': 'sunset', 'ff.active': '{"origin":"TAE"}', hack: 'nope' }));
    await wait(320);
  }
}, (c, { dataDir }) => {
  const saved = JSON.parse(readFileSync(path.join(dataDir, 'focusflight-data.json'), 'utf8'));
  const loaded = JSON.parse(c.loadedRaw || '{}');
  return saved['ff.theme'] === 'sunset' && saved['ff.active'] === '{"origin":"TAE"}'
    && !('hack' in saved) && loaded['ff.theme'] === 'night' && loaded['ff.duration'] === '40';
}) && ok;

ok = await run('O) 컴퓨터 켜면 자동 실행 → 로그인 항목 등록', {
  remoteVersion: APP_VERSION,
  after: async (fake) => {
    await fake.calls.handles['app:setAutoStart'](null, true);
  }
}, (c) => c.loginSet.length === 1 && c.loginSet[0].openAtLogin === true && !!c.loginSet[0].path) && ok;

ok = await run('P) 창 끌기 → 커서를 따라 이동, 놓으면 화면 안으로', {
  remoteVersion: APP_VERSION,
  after: async (fake) => {
    fake.setCursor(1526, 210);       // 창(1476,160) 기준 +50, +50 지점을 잡음
    fake.calls.events['win:dragStart'](null);
    fake.setCursor(700, 500);        // -> (650, 450)
    const dragTimer = fake.intervals.find((x) => x.ms === 16);
    dragTimer.fn();
    fake.calls.midBounds = { ...fake.calls.bw.bounds };
    fake.setCursor(-500, -500);      // 화면 밖으로 크게 이동 -> 놓을 때 복구
    dragTimer.fn();
    fake.calls.events['win:dragEnd'](null);
    fake.calls.endBounds = { ...fake.calls.bw.bounds };
  }
}, (c) => {
  const mid = c.midBounds || {}, end = c.endBounds || {};
  return mid.x === 650 && mid.y === 450 && end.x === 0 && end.y === 0 && end.width === 420 && end.height === 720;
}) && ok;

console.log(ok ? '\nALL PASS' : '\nSOME FAILED');
process.exit(ok ? 0 : 1);
