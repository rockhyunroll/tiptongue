# Korvoca MVP

기획 기준일: 2026-12-03
작업 경로: C:\dev\korvoca-mvp

한국어를 대략 읽을 수 있는 외국인 학습자를 위한 영어 안내 기반 초저가 어휘 학습 플랫폼이다.
실제 학습과 며칠에 걸친 복습이 가능한 모바일 중심 PWA를 목표로 한다.
종합 언어 강좌는 아니다. 스페인어 안내 및 정식 모바일 앱은 향후 확장 후보이다.

## 현재 상태

- STEP 01~12 기획 인터뷰 완료.
- 기존 C:\dev\korvoca는 사용자 보고에 따라 삭제됨.
- 신규 프로젝트 폴더에서 개발 중.
- Phase 1, 2 검토 완료. Phase 3(학습 화면과 세션)과 3.1 보완 구현, 최종 승인 대기.
- 학습 기능, 콘텐츠, 배포, 사용자 검증은 아직 없음.

## 읽기 순서

1. CLAUDE.md
2. AGENTS.md
3. docs/01_PRODUCT_SPEC.md
4. docs/02_LEARNING_SYSTEM.md
5. docs/03_CONTENT_SPEC.md
6. docs/04_UX_UI_SPEC.md
7. docs/05_ARCHITECTURE.md
8. docs/06_DEVELOPMENT_PLAN.md
9. docs/07_TEST_PLAN.md
10. docs/08_DECISION_LOG.md

## 기획 원본

https://docs.google.com/spreadsheets/d/1OxmzZwW6m9n_xDoXI76rb6xtxmInMEJ4AC8HYmG_3Ok/edit

01_기획명세, 02_회의와미결, 03_근거자료,
04_새채팅인계, 05_변경이력의 최종 합의를 반영한다.

구글 시트는 회의 기록용이다.
실제 개발은 이 저장소의 명세 파일을 기준으로 한다.
이후 명시적인 사용자 결정이 최우선이며 충돌 시 최신 합의를 확인한다.
미결 사항을 확정된 사실로 바꾸지 않는다.

## 실행 순서

명세 검토 → 구현 계획 → 사용자 승인 → 단계별 개발 및 테스트.

현재 앱은 Home, 학습 화면, 학습 설정이 동작한다(미검수 샘플 콘텐츠). FSRS 일정, 계단 세계, 온보딩, 단어장은 아직 없다.

## 실행

Node 24 이상.

    npm install
    npm run dev      # 개발 서버
    npm run build    # 타입 검사 + 빌드
    npm test         # 단위 테스트
    npx playwright install chromium
    npm run e2e      # 빌드 후 브라우저 테스트 (SCREENSHOTS=1 이면 docs/screenshots 갱신)
