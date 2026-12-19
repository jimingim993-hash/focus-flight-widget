# ✈️ 포커스 플라이트 (FocusFlight) — Windows 집중 비행 위젯

탑승권을 찢고 이륙하는 집중 비행 타이머를 **노트북(Windows) 바탕화면 위젯**으로 띄워 쓰는 앱입니다.
웹(PWA)에서도 그대로 동작합니다.

- **웹**: https://jimingim993-hash.github.io/focus-flight-widget/
- **Windows 다운로드**: [Releases](../../releases/latest)
  - `FocusFlight-Setup-1.0.0.exe` — 설치형 (자동 업데이트 지원)
  - `FocusFlight-Widget-1.0.0-portable.exe` — 무설치 포터블

## 무엇을 할 수 있나요

- **탑승 준비**: 출발 공항(대구 `TAE`·부산 `PUS`·인천 `ICN`·김포 `GMP`·제주 `CJU`) → 도착 공항(국내외 27개 도시 + 🎲 랜덤 노선), 집중 시간(`25 / 40(⭐ 3단계 루틴) / 50 / 90분` + 직접 입력 `5~180분`), 좌석·집중 목적(한국사·자격증·전공·작업·글쓰기·독서 + 직접 추가)
- **이륙**: 탑승권을 찢으면 바로 타이머가 시작되고, 벽시계 기준으로 남은 시간이 줄어듭니다 (창을 껐다 켜도 이어짐)
- **비행 화면**: 🪟 창문 뷰(낮·노을·밤 하늘) / 🧭 항로 지도(대권 항로·남은 거리) / 퓨어 모드(남은 시간만 크게) / 기내 사운드(엔진음·빗소리·바람 — 직접 합성, 오프라인 재생)
- **착륙**: 시간이 다 되면 착륙 스탬프와 함께 비행 기록·마일리지가 쌓이고, 좌석별 등급(SILVER → GOLD → PLATINUM → CAPTAIN)이 올라갑니다
- **비행 기록**: 총 마일리지·완료한 비행·총 집중 시간·총 비행 거리와 편별 기록

## PC 위젯 기능 (v1.0.0)

- **접힘 / 펼침**: 펼침 `420×720` ↔ 접힘 미니 바 `280×76`
  - 미니 바에는 **남은 시간 · 노선(TAE → PUS) · 진행률 · 일시정지/계속 · 펼치기**만 딱 보입니다
  - 미니 바를 클릭하거나 오른쪽 `⤢` 버튼, 트레이 메뉴로 언제든 펼칩니다
- **아무 데나 잡고 끌어서 이동**: 버튼·입력칸만 빼고 창 어디를 잡아도 옮겨지고, 놓으면 화면 안으로 맞춰집니다. **화면 밖 좌표로 저장돼도 실행 시 작업영역 안으로 복구**합니다
- **항상 위 고정(📌)**: 상단 버튼 또는 트레이 메뉴에서 켜고 끕니다 (접힌 미니 바는 항상 위)
- **시스템 트레이**: 아이콘 클릭 = 펼쳐서 꺼내기 / 우클릭 = `꺼내기 · 작게 접기(크게 펼치기) · 컴퓨터 켜면 자동 실행 · 항상 위에 고정 · 화면 새로고침 (F5) · 완전히 끄기`
- **`F5` / `Ctrl+R`**: 캐시·서비스워커를 비우고 새로고침 (웹에 더 새 화면이 있으면 그 화면으로)
- **자동 업데이트**
  - 화면(`app/`)은 GitHub Pages 에 새 버전을 올리면 앱을 다시 받지 않아도 5분 안에 저절로 바뀝니다
  - `.exe` 자체는 GitHub 최신 릴리즈를 확인해 새 버전이 있으면 설치형은 조용히 덮어 설치 후 다시 켜고, 포터블은 다운로드 페이지를 엽니다
- **기록 보관**: `%APPDATA%\FocusFlight-Widget\focusflight-data.json` 한 곳에 모아 두어 내장 화면(`file://`)과 웹 화면(`https://…github.io`) 어느 쪽으로 열려도 같은 비행 기록·설정이 이어집니다

## 개발

```bash
npm install
npm start        # Electron 으로 실행
npm run verify   # 기본 검수 + 메인 프로세스 테스트 (21개 시나리오)
npm run dist     # Windows portable + setup exe 빌드
```

- `tools/qa.py` — Playwright 화면 검수 (420×720 펼침 · 280×76 접힘 미니 바 · 웹 화면)
- `tools/make-icons.py` — 아이콘(`build/icon.ico`, `icon.png`, `tray.png`, `app/icons/*`) 생성
- `v*` 태그를 푸시하면 GitHub Actions `build-windows` 가 `.exe` 를 빌드해 Release 에 붙입니다 (`main` 푸시는 `deploy-pages` 로 `app/` 배포)

## 구조

```
app/            웹·PWA·내장 화면 (index.html · sw.js · manifest · icons)
electron/       main.js (창·트레이·자동 업데이트·데이터 보관) · preload.js (window.focusflight 브리지)
build/          Electron 아이콘 (icon.ico · icon.png · tray.png)
tools/          verify.cjs · test-main-update.mjs · qa.py · make-icons.py
.github/        deploy-pages.yml · build-windows.yml
```

## 라이선스

MIT
