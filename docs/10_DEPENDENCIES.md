# 10 의존성, 호환성 및 권리 (Phase 1, 2026-12-03)

## 직접 의존성

라이선스는 설치된 각 package.json의 표기이다. 간접 의존성의 라이선스는 아직 검토하지 않았다.

| 패키지 | 버전 | 라이선스 | 구분 |
|---|---|---|---|
| dexie | 4.4.7 | Apache-2.0 | 앱 |
| react / react-dom | 19.3.1 | MIT | 앱 |
| react-router | 8.5.3 | MIT | 앱 |
| ts-fsrs | 6.0.1 | MIT | 앱 |
| zod | 4.6.7 | MIT | 앱 |
| typescript | 6.0.3 | Apache-2.0 | 개발 |
| vite | 8.4.1 | MIT | 개발 |
| @vitejs/plugin-react | 6.3.1 | MIT | 개발 |
| vite-plugin-pwa | 2.0.0 | MIT | 개발 |
| tailwindcss / @tailwindcss/vite | 4.3.5 | MIT | 개발 |
| vitest | 5.1.2 | MIT | 개발 |
| @playwright/test | 1.65.2 | Apache-2.0 | 개발 |
| fake-indexeddb | 6.2.8 | Apache-2.0 | 개발 |
| @types/react, @types/react-dom, @types/node | 19.3.3, 19.3.0, 26.6.11 | MIT | 개발 |

아이콘 `public/icon-*.png`은 `scripts/make-icons.mjs`로 직접 그린 임시 이미지이다.

## 호환성 확인

환경: Windows 11, Node 26.13.0, npm 11.20.0. package.json은 Node >=24.
확인: 타입 검사, 빌드, Vitest, Playwright Chromium(데스크톱, Pixel 7 에뮬레이션).
미확인: Node 24, Safari, Firefox, 실제 휴대폰.

- TypeScript: 최신 7.0.2는 새 메이저라 채택하지 않고 6.0.3 사용. 7은 시험하지 않음.
- Vitest: Windows 작업 경로가 소문자 `c:\`이면 테스트 로딩이 실패함. `npm test`(scripts/test.mjs)로 해결. `npx vitest`를 직접 쓰면 재발.

## ts-fsrs 6.0.1

출처: GitHub README, releases, packages/fsrs/README.md, 마이그레이션 가이드(일부만 열람)와 설치본 실행.

- 패키지 버전과 알고리즘 버전은 별개. FSRS-3~7 지원, `DefaultScheduler()` 기본은 **FSRS-7**. `version: 'FSRS-6'` 선택 가능.
- v5 대비: `request_retention`→`desiredRetention`, `enable_fuzz`→`enableFuzz`, `enable_short_term`→`enableShortTerm`, `due`→`dueAt`, `last_review`→`lastReviewAt`, `createEmptyCard`→`scheduler.newCard`, `next`→`scheduler.review`(`{ card, revlog }`), `DefaultScheduler()`는 Promise.
- FSRS-7 카드는 `stabilityFast`가 추가로 필요.
- Node >=24 요구. 브라우저 번들에 대한 요구는 문서에 없음. Chromium에서 IIFE 번들로 1회 실행 성공.
- 새 카드 첫 평가 간격(일, 목표 0.9, 단기 옵션 끔, fuzz 끔, 설치본 실행값):

| 모델 | Again | Hard | Good | Easy |
|---|---|---|---|---|
| FSRS-6 | 1 | 2 | 3 | 8 |
| FSRS-7 | 약 3초 | 약 0.6 | 약 4.8 | 약 54 |

- Phase 4 설계 검토(2026-12-03) 추가 확인: FSRS-6 기본 가중치 21개(`FSRS6_DEFAULT_WEIGHTS`, w20 감쇠 0.1542), 단기 단계 기본 켬(`['1m','10m']`, 재학습 `['10m']`), Fuzz 기본 끔·재현 가능, 같은 날·예정일 전 평가가 일정을 바꿈, JSON 저장 시 Date 복원 필요. 상세는 docs/11_FSRS_DESIGN.md 1장.

## 보안 점검

`npm audit`: moderate 4건. vite-plugin-pwa → workbox-build → glob → minimatch (빌드 도구).
`npm audit --omit=dev`: 0건. 강제 수정은 vite-plugin-pwa를 1.1.0으로 내리므로 적용하지 않음.

### 취약점 상세 (2026-12-03, `npm audit`)

| 패키지 (설치) | 취약 범위 | 내용 | 경로 | 권고 |
|---|---|---|---|---|
| glob 11.1.0 | 9.0.0 ~ <13.0.7 | AbortSignal 취소 우회로 시간 초과 후 파일 탐색 | workbox-build → glob | GHSA-3g3m-2fjr-6pw4 |
| minimatch 10.2.6 | 7.0.0 ~ <11.0.1 | globparts 증폭 서비스 거부 | glob → minimatch | GHSA-g3hv-75wg-m249 |
| minimatch 10.2.6 | 7.4.0 ~ 11.0.7 | `minimatch.escape()` 결과가 입력과 다르게 매칭 | 같음 | GHSA-c859-jr93-m5j4 |
| workbox-build 7.4.1 | >=7.4.0 | 위 glob에 의존 | vite-plugin-pwa → workbox-build | - |
| vite-plugin-pwa 2.0.0 | >=1.2.0 | 위 workbox-build에 의존 | 직접 개발 의존성 | - |

audit의 4건은 glob, minimatch, workbox-build, vite-plugin-pwa 패키지 단위 집계이다.

- 영향: 빌드 시 서비스 워커를 만드는 도구에서만 사용. 입력은 우리 저장소의 파일 패턴이다.
- 배포 노출: 정적 산출물만 배포한다. `dist/`에서 "minimatch" 문자열 검색 결과 없음, `npm audit --omit=dev` 0건.
- 수정 방안: ① workbox-build 갱신 대기(7.4.1이 최신이며 glob ^11 요구) ② package.json `overrides`로 glob ^13.0.7 지정(미시험, 호환성 위험) ③ audit 제안인 vite-plugin-pwa 1.1.0 하향(메이저 하향).
- 현재 결정: 강제 수정하지 않음. Phase 9 배포 전에 재점검.
