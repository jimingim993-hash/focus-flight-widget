'use strict';

/* 포커스 플라이트 위젯 기본 검수 — 빌드 전에 돌린다 (npm run verify)
   · 메인·preload·화면 스크립트 문법
   · 버전 일치 (package.json · main.js · preload.js · index.html · sw.js)
   · PC 위젯 필수 기능 표시(접힘 미니 바 · F5/Ctrl+R · 항상 위 · 트레이 · 자동 업데이트)
   · 워크플로·아이콘·매니페스트 파일 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;

function ok(cond, label) {
  if (cond) console.log('[OK] ' + label);
  else { failures++; console.error('[FAIL] ' + label); }
}
function checkSyntax(rel, code) {
  try {
    new vm.Script(code, { filename: rel });
    console.log('[OK] syntax: ' + rel);
    return true;
  } catch (err) {
    failures++;
    console.error('[FAIL] syntax: ' + rel + ' — ' + err.message);
    return false;
  }
}

const pkg = JSON.parse(read('package.json'));
const main = read('electron/main.js');
const preload = read('electron/preload.js');
const html = read('app/index.html');
const sw = read('app/sw.js');
const manifest = JSON.parse(read('app/manifest.webmanifest'));

checkSyntax('electron/main.js', main);
checkSyntax('electron/preload.js', preload);

/* 화면 안의 <script> 블록 문법 검사 */
const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
ok(scripts.length >= 2, 'app/index.html script blocks: ' + scripts.length);
scripts.forEach((src, i) => checkSyntax('app/index.html#script' + i, src));

/* ── 버전 일치 ── */
const version = pkg.version;
ok(/^\d+\.\d+\.\d+$/.test(version), 'package.json version: ' + version);
ok(main.includes(`const APP_VERSION = '${version}';`), 'main.js APP_VERSION matches package.json');
ok(preload.includes(`version: '${version}'`), 'preload.js version matches package.json');
ok(html.includes(`data-app-version="${version}"`), 'index.html data-app-version matches package.json');
const cacheName = 'focusflight-v' + version.replace(/\./g, '');
ok(sw.includes(`const CACHE = '${cacheName}';`), `sw.js CACHE matches (${cacheName})`);
ok(manifest.start_url === './index.html' && manifest.display === 'standalone', 'manifest is installable web app');

/* ── PC 위젯 필수 기능 ── */
ok(main.includes('const WIN_W = 420;') && main.includes('const WIN_H = 720;'), 'expanded size 420×720');
ok(main.includes('const MINI_W = 280;') && main.includes('const MINI_H = 76;'), 'collapsed mini bar 280×76');
ok(main.includes("key === 'f5'") && main.includes("input.control && key === 'r'"), 'F5 / Ctrl+R hard reload');
ok(main.includes("win.webContents.on('before-input-event'"), 'before-input-event bound');
ok(main.includes('function clampBounds(') && main.includes('screen.getDisplayMatching'), 'off-screen bounds recovery');
ok(main.includes("win.setAlwaysOnTop(pinned, 'floating')") || main.includes("setAlwaysOnTop(pinned"), 'always-on-top toggle');
ok(main.includes('ipcMain.on(\'win:dragStart\'') && main.includes('ipcMain.on(\'win:dragEnd\''), 'window drag IPC');
ok(main.includes("label: '꺼내기'") && main.includes("'작게 접기'") && main.includes("label: '완전히 끄기'"), 'tray menu: 꺼내기 / 접기 / 완전히 끄기');
ok(main.includes("label: '항상 위에 고정'") && main.includes("label: '화면 새로고침 (F5)'"), 'tray menu: always-on-top + reload');
ok(main.includes("const REMOTE_URL = 'https://jimingim993-hash.github.io/focus-flight-widget/'"), 'remote web URL');
ok(main.includes('const RELEASE_API =') && main.includes('releases/latest'), 'exe auto-update release API');
ok(main.includes('npx electron-builder') || pkg.scripts.dist.includes('electron-builder'), 'electron-builder target');
ok(main.includes('AUTO_UPDATE_MS') && main.includes('EXE_UPDATE_MS'), 'web + exe auto-update timers');

/* 화면 쪽 PC 위젯 요소 */
for (const id of ['miniBar', 'mbTime', 'mbRoute', 'mbStatus', 'mbPause', 'mbExpand', 'mbProgFill', 'btnPin', 'btnCollapse', 'btnCollapseFlight', 'btnHide']) {
  ok(html.includes(`id="${id}"`), `index.html #${id}`);
}
ok(html.includes('window.focusflight'), 'index.html talks to preload bridge window.focusflight');
ok(html.includes('bindDragAnywhere') && html.includes('pointerdown'), 'drag-anywhere binding');
ok(html.includes('function setCollapsedUI(') && html.includes('function updateMiniBar('), 'mini bar / collapse UI functions');
ok(html.includes("navigator.serviceWorker.register('./sw.js')"), 'service worker registration (web)');
ok(html.includes('desktop-only') && html.includes('body.is-desktop.collapsed .mini-bar'), 'desktop-only styling');
ok(html.includes('charset="utf-8"') && html.includes('lang="ko"'), 'html lang/charset');
ok(html.includes('name="color-scheme" content="only light"'), 'forces light color scheme');

/* preload 브리지 */
for (const fn of ['loadData', 'saveData', 'setCollapsed', 'isCollapsed', 'isCollapsedSync', 'onCollapsed', 'dragStart', 'dragEnd', 'togglePin', 'isPinned', 'hideToTray', 'quit']) {
  ok(preload.includes(`${fn}:`), `preload.${fn}`);
}

/* ── 워크플로·아이콘 ── */
ok(fs.existsSync(path.join(root, '.github/workflows/deploy-pages.yml')), 'deploy-pages workflow present');
ok(fs.existsSync(path.join(root, '.github/workflows/build-windows.yml')), 'build-windows workflow present');
const bw = read('.github/workflows/build-windows.yml');
ok(bw.includes('npm run verify') && bw.includes('electron-builder') && bw.includes('softprops/action-gh-release'), 'build-windows runs verify, builds exe, attaches release');
const dp = read('.github/workflows/deploy-pages.yml');
ok(dp.includes('upload-pages-artifact') && dp.includes('path: app'), 'deploy-pages uploads app/');

for (const rel of ['build/icon.ico', 'build/icon.png', 'build/tray.png', 'app/icons/icon-192.png', 'app/icons/icon-512.png', 'app/icons/icon-512-maskable.png']) {
  const full = path.join(root, rel);
  ok(fs.existsSync(full) && fs.statSync(full).size > 300, 'icon exists: ' + rel);
}
for (const ic of manifest.icons) {
  ok(fs.existsSync(path.join(root, 'app', ic.src)), 'manifest icon exists: ' + ic.src);
}

console.log(failures ? `\n${failures} FAILED` : '\nALL OK');
process.exit(failures ? 1 : 0);
