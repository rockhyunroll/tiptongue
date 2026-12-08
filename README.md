# Korvoca

영어 안내로 한국어 단어를 문장 속에서 익히는 모바일 중심 웹앱(PWA). 시연용 MVP.

## 현재 상태 (2026-12-08)

- 동작: 학습(단어 카드 / 조합 카드 / 타이핑), 채점, 힌트, 기기 음성, 복습 일정(FSRS), 계단 세계, 연속 기록, 배지, 단어장, 리포트, 데이터 내보내기·초기화
- 시뮬레이션: 로그인(Apple·Google), 결제, 리그 상대, 친구
- 콘텐츠: 초급·중급·고급 초안 300단어. **검수 전**이다 (원어민 검수 없음)
- 없음: 배포, 서버, 실제 계정, 사용자 검증

## 실행

Node 24 이상.

    npm install
    npm run dev       # 개발 서버
    npm run build     # 타입 검사 + 빌드
    npm run preview   # 빌드 결과 보기 (시연용)
    npm test          # 단위 테스트 (샘플 단어)
    npx playwright install chromium
    npm run e2e       # 브라우저 테스트 (샘플 단어)

## 문서

CLAUDE.md, AGENTS.md, docs/01~07 명세, docs/08 결정 기록, docs/09~15 단계별 계획.
