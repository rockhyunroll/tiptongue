# 09 Phase 0 설계 검토

작성일: 2026-12-03 / 상태: **수용** (2026-12-03). 8장 Q1~Q7의 확정 내용은 08의 D-002이며 아래 권장안보다 우선한다.
7장 등급 매핑 등 기술 제안은 해당 Phase에서 검증하기 전까지 제안이다.

검토 대상: README, CLAUDE.md, AGENTS.md, docs/01~08. 기획 원본 구글 시트는 열람하지 않음.

## 1. 요구사항 범위

### 실제 구현

| 영역 | 내용 |
|---|---|
| 온보딩 | 소개, 수준 직접 선택, 약 15문항 적응형 진단, 입력 체험, 일일 목표 |
| 학습 | 오늘의 학습, 문장/대화형 단일 빈칸, 풀이 후 신규 소개, 입력 4종(직접 입력은 기기 IME와 자체 키보드), 문제 중 전환, 힌트 6종, 채점, 복수 답안, 오류 피드백, 수정 2회, 재출제, 중단/재개 |
| 음성 | 단어/예문 재생, 자동 재생, 속도 |
| 단어장 | 상세(뜻·품사·예문·활용·유의/반의·뉘앙스·로마자), 수준별 목록, 검색, 유료 즐겨찾기와 저장 단어 학습 |
| 복습 | FSRS 90%, 이력, 다음 복습 표시, 신규/복습 배분, 일일 목표, 추가 학습 |
| 게임화 | 진행률, streak, 배지, 계단 성장, 주간 리그의 본인 점수 |
| 설정/검증 | 목표·수준·입력·강조·음절 수·힌트 표시, 초기화, 로컬 무료/유료 전환, 동의 기반 CSV/JSON 내보내기 |

### 화면 전용 / 시뮬레이션 (가상 데이터 표시 필수)

가입·로그인·소셜 로그인, 프로필, 음성 입력 버튼, 한자어·어원, 주제별 단어장, 오답노트, 출석 달력, 누적 단어·시간·정답률 통계와 그래프, XP·포인트, 꾸미기, 친구, 백분위, 상품 안내, 구독·결제·완료 시뮬레이션, 기타 음성 설정, 안내 언어 변경, 동기화, 알림, 오류 신고.

리그의 가상 상대 9명은 "가상"으로 표시한다.

### 제외

실제 인증·결제·음성 인식·서버 동기화·알림·신고 전송·원격 로그, 복수 빈칸, 실시간 AI, 어휘력 추정, 실제 순위·친구, 상점·전투, 고정 30일 복습, 단어 영구 제외.

## 2. 누락, 충돌, 미결

### 2.1 명세에서 새로 발견한 문제

| # | 내용 | 처리 | 필요 시점 |
|---|---|---|---|
| G1 | 음성은 힌트인데 "자동 재생"도 있음. 풀이 전에 정답 단어/문장이 재생되면 힌트 없이 정답이 노출됨 | 질문 Q4 | Phase 3 |
| G2 | 카드 자동 채점은 "입력 개수 = 정답 길이"가 필요. 음절 수 표시를 꺼도 자동 채점 순간 길이가 드러나고, 길이가 다른 허용 답안과 충돌 | 제안: 대표 정답 길이에서 자동 채점, 길이 노출은 허용 단서로 간주. 더 짧은 허용 답안은 완전 일치 시 즉시 채점 | Phase 3 |
| G3 | 단어 카드에는 "단순 오타"가 없음. 카드 방식의 수정 2회 적용 범위 불명 | 질문 Q5 | Phase 2 |
| G4 | 리그에는 당일 중복 방지가 있으나 계단 보상에는 없음. 같은 단어 반복으로 계단 적립 가능 | 질문 Q3 | Phase 6 (저장 구조는 Phase 3) |
| G5 | "일일 목표 완료"가 세션 하나의 완료인지 당일 누적인지 불명. 출제 가능 단어가 목표보다 적을 때 streak 처리도 없음 | 질문 Q2 | Phase 3 |
| G6 | 음성, 추가 학습 UI, 로그 내보내기, 초기화, 학습 설정의 구현 Phase가 06에 불명확 | 6장에서 배정 제안 | 승인 시 |
| G7 | 의미 힌트: 영어 번역과 목표어 강조가 이미 기본 표시라 추가로 줄 정보가 정의되지 않음 | 제안: 문항별 hintData에 영어 뜻풀이(품사 포함) | Phase 2 |
| G8 | 진단의 "문장 빈칸과 단어 선택형"은 문제 유형과 입력 방식이 섞인 표현 | 제안: 문장 빈칸 문제를 단어 카드로 응답 | Phase 5 |
| G9 | 세션에 단어가 하나 남으면 정답을 본 직후 같은 문제가 재출제됨 | 명세 그대로 따름(허용) | - |
| G10 | 유료→무료 전환 시 기존 즐겨찾기 처리 없음 | 제안: 보존하고 잠금 | Phase 5 |
| G11 | 06은 Phase 3에서 반복 검증, FSRS는 Phase 4. 도래 복습 선정은 Phase 3에 없음 | 제안: Phase 3은 선정기 인터페이스+신규 선정, Phase 4에서 FSRS 연결 | - |
| G12 | iOS Safari 등은 설치하지 않은 사이트의 저장 데이터를 장기 미방문 시 삭제할 수 있음. 며칠 복습 검증에 위험 | persist() 요청, 설치 안내, 내보내기. 실기기 확인 | Phase 1/9 |

### 2.2 기존 미결(O01~O10)의 해결 시점

| 항목 | 시점 | 방식 |
|---|---|---|
| O01 학습량·날짜 | Phase 3 전 | 사용자 확인 (Q1, Q2) |
| O02 입력·힌트 | Phase 3 전 | 7장 제안 |
| O03 채점 | Phase 2 | 7장 제안 + 사용자 샘플 검수 |
| O04 FSRS | Phase 4 전 | 7장 제안 + Q5, Q7 |
| O05 콘텐츠·권리 | Phase 2 시작, Phase 8 전 완료 | 공식 원문 확인, 사용자 검수 |
| O06 진단 | Phase 5 전 | Q6 + 설계안 |
| O07 기술 | Phase 1, 3, 9 | 3장. 배포 제공자는 Phase 9에 별도 승인 |
| O08 게임화 | Phase 6 전 | 수치 제안 후 승인 |
| O09 사업·검증 | Phase 10 전 | 사용자 결정 |
| O10 디자인 | Phase 6 전 (학습 화면은 Phase 3) | 시안 검토 |

## 3. 기술 스택 및 버전 검증

확인한 환경: Node 26.13.0, npm 11.20.0, Git 2.56.0, pnpm 없음 → npm 사용.

npm 레지스트리 조회값(2026-12-03, 설치·호환성 검증은 안 함):

| 패키지 | latest | 비고 |
|---|---|---|
| react | 19.3.1 | |
| vite | 8.4.1 | Node ^20.19 또는 >=22.12 |
| typescript | 7.0.2 | 새 메이저. 주변 도구 호환 확인, 문제 시 이전 메이저 |
| tailwindcss | 4.3.5 | |
| ts-fsrs | 6.0.1 (MIT) | Node >=24, 의존성 srs-kit 1.0.1. 최근 메이저라 API 확인 필수 |
| dexie | 4.4.7 (Apache-2.0) | 트랜잭션·마이그레이션용 |
| vite-plugin-pwa | 2.0.0 | Vite 8 peer 지원 |
| vitest / @playwright/test | 5.1.2 / 1.65.2 | |
| zod | 4.6.7 | 콘텐츠·내보내기 검증 |
| react-router | 8.5.3 | 5탭과 학습 화면 |

Phase 1 검증 절차:
1. 각 패키지의 공식 문서, 라이선스, peer 의존성 확인.
2. 설치 후 lock 파일 고정, build / typecheck / test / Playwright 스모크.
3. ts-fsrs: 기본 파라미터, request_retention 0.9, 단기 스케줄 비활성 옵션 존재와 결과를 테스트로 확인.
4. 한글 조합: es-hangul 후보. 겹받침·복합 모음 왕복 테스트를 통과하지 못하면 직접 구현.
5. Web Speech: 실기기별 ko-KR 음성 유무. 일부 음성은 네트워크로 텍스트를 전송할 수 있어 안내 필요.
6. 의존성 라이선스를 docs에 기록. 픽셀 폰트·이미지는 Phase 6에서 권리 확인.

## 4. 데이터 모델과 상태

공통 콘텐츠는 `content/*.json`(읽기 전용, contentVersion), 개인 데이터는 IndexedDB.

| 저장소 | 키 | 주요 필드 / 인덱스 |
|---|---|---|
| settings | 'me' | 03·05의 UserSettings |
| wordStates | wordId (=표제어+의미) | fsrsCard, due, firstLearnedAt, lastRating, lastQuestionId / due |
| reviewLogs | eventId | sessionId, wordId, questionId, at, localDate, attemptNo, answer, verdict, hints[], inputModes[], rating?, appliedToFsrs / [wordId+at], sessionId |
| sessions | sessionId | learningDate, type, target, wordIds, queue, current, completed, status, revision / status |
| dailyUsage | localDate | countedWordIds(무료 한도), goalSnapshot, goalMetAt |
| favorites | wordId | savedAt |
| rewards | rewardId=sessionId | steps, grantedAt, shownAt |
| achievements | badgeId | earnedAt |
| leagueWeeks | weekKey | tier, scoredKeys(date:wordId), rivals, finalized |

누적 계단·지역·streak는 rewards와 dailyUsage에서 계산한다(별도 저장해 어긋나지 않게).

콘텐츠 필수값 제안: Vocabulary는 wordId, lemma, senseId, level, pos, meaningsEn, sourceRefs, license, reviewStatus, contentVersion. Question은 questionId, wordId, type, 빈칸 템플릿(`{{blank}}` 하나), englishText, expectedAnswer, acceptedAnswers, distractors. 나머지는 선택값. syllableData·jamoData는 저장하지 않고 정답에서 계산한다.

### 상태 전이

```
session:  active -> completed (완료 후 불변)  /  active -> abandoned (정책 Q1)
item:     answering -> grading -> correcting(남은 횟수 2,1) -> feedback -> (Continue) -> 다음
          feedback 결과: done | requeue
```

원자성:
- 채점 확정 1건 = reviewLog + wordState + session(큐·완료) 를 하나의 트랜잭션.
- 세션 완료 = session + reward + dailyUsage + league + achievements 를 하나의 트랜잭션. rewardId=sessionId라 재실행해도 1회.
- 여러 탭: 트랜잭션 안에서 session.revision 비교, 불일치면 거부하고 새로고침 안내.
- 저장 실패: 화면을 진행시키지 않고 재시도 안내.
- 입력 중 상태는 변경 시마다 session.current에 저장.

## 5. 엔진 구조

```
src/domain/    순수 함수. React·IndexedDB·현재시각 직접 참조 금지(now 주입)
  input/       한글 분해·조합, 카드 생성, 자체 키보드 오토마타
  grading/     정규화(NFC·공백) -> 허용답 -> 유의어 -> 자모 거리 -> 분류
  learning/    선정(select), 세션 reducer, 재출제 큐, 무료 한도
  scheduling/  ts-fsrs 어댑터, 평가 등급 규칙
  growth/      계단, streak, 배지
  league/      점수, 주간 확정, 가상 상대(시드 고정)
src/data/      저장소 인터페이스 + Dexie 구현, 콘텐츠 로더, 내보내기
src/features/  onboarding, home, study, words, league, report, profile
src/components/
content/  public/  tests/
```

세부 설계:
- 세션은 `(state, event) -> state` reducer 하나. UI는 이벤트만 보냄.
- IME: compositionstart/end와 isComposing 확인 후에만 Enter 제출. 자체 키보드 사용 시 inputmode="none".
- 분류 순서: 정답 -> 허용 -> 검수된 시제/활용 변형 목록 -> 유의어 목록 -> 받침만 다름 -> 단순 오타 -> 분류 불확실 / 어휘 선택. 근거가 없으면 "분류 불확실".
- 선정: 도래 복습을 회상 확률 오름차순 -> 남은 자리를 신규(선택 수준 우선, 낮은 수준은 낮은 비율) -> 섞기.
- 예문: 날이 바뀌면 직전 questionId를 제외하고 순환.
- 애니메이션은 rewards.shownAt이 없는 항목을 홈에서만 재생하고 표시 후 기록.

## 6. 단계별 개발·테스트

06의 Phase 순서를 유지한다. 각 단계는 계획 -> 구현 -> 테스트 -> 보고 -> 승인.

| Phase | 구현 | 통과해야 할 검증 |
|---|---|---|
| 1 | git init, 프로젝트 골격, PWA 기반, 스키마·저장소, 테스트 환경 | build, typecheck, 저장소 단위 테스트, Playwright 스모크 |
| 2 | 샘플 약 10단어/30예문(미검수 표시), 콘텐츠 검증, 채점 | T04, 콘텐츠 자동 검사, 사용자 검수 |
| 3 | 입력 4종, 힌트 6종, 음성, 세션, 재출제, 재개, 무료 한도, 학습 설정 | T01(신규), T02, T03, T05, T08, T09, T14, 실기기 IME |
| 4 | FSRS, 등급, 선정, 추가 학습 | T01, T06, T07, 시간 주입 날짜 테스트 |
| 5 | 온보딩, 진단, 단어장, 검색, 즐겨찾기 | T10, T13 |
| 6 | 시안 검토, 계단, streak, 배지, 리그 | T11, T12 |
| 7 | 부가 화면, 설정, 결제 시뮬레이션, 초기화, 로그 내보내기 | T15, T17(CSV 수식 인젝션 포함) |
| 8 | 300단어/900예문 | T16, 사용자 직접 검수, 권리 확인 |
| 9 | 통합, 실기기, 승인 후 배포 | T18, 전체 E2E |
| 10 | 사용자 검증 | 07의 A~G, 한계 기록 |

실기기 음성·IME·PWA 설치는 사용자의 기기 확인이 필요하며 자동 테스트로 대체하지 않는다.
HTTPS 배포 전에는 휴대폰에서의 PWA 설치 검증이 제한된다.

## 7. 기술 제안 (해당 Phase에서 검증)

- FSRS: 단기 학습 스텝 비활성(자체 재출제 큐와 이중 반영 방지), fuzz 비활성(재현성).
- 갱신 시점: 단어의 최초 평가가 확정되는 순간 1회(수정 기회 종료, 또는 힌트 사용 후 첫 제출).
- 등급: 힌트·정답 공개·회상 실패 = Again / 수정 후 정답 = Hard / 첫 시도 정답은 단어 카드 Hard, 음절·자모 Good, 직접 입력 Good, 직접 입력의 복습 단어 무수정은 Easy 후보. 전환 시 가장 쉬운 방식이 상한. Easy 기준은 Phase 4에서 재검토.
- 단순 오타: 직접 입력·자모에서 자모 1개 차이(치환·누락·추가·인접 교환)이고 다른 실제 단어·활용형 목록에 없을 때. 2음절 미만 정답은 오타 인정 제외.
- 힌트 공개량: 초성 = 전체 초성 / 일부 음절 = 첫 음절부터 1개씩(마지막 음절 제외) / 카드 제거 = 단어 카드 2개, 음절·자모는 방해 카드 전부.
- 수정 중에는 정답을 보여주지 않고 오류 유형 안내만.

## 8. 사용자 확인 필요

| # | 질문 | 권장안 |
|---|---|---|
| Q1 | 무료 5단어는 언제 차감하나? 무료 목표는 1~5 선택 가능한가? 날짜를 넘긴 미완료 세션은? | 단어를 처음 화면에 낸 순간 차감, 재출제·재개는 무차감. 목표 1~5(초과값은 유료 잠금). 다음 날 재개 가능, 이미 차감한 단어는 재차감 없음 |
| Q2 | 학습일 경계와 목표 완료 기준은? | 기기 현지 자정, 세션은 시작일에 귀속. 당일 누적 고유 완료 수가 목표 이상이면 달성. 출제 가능 단어가 부족하면 모두 완료 시 달성. 목표 변경은 다음 세션부터 |
| Q3 | 같은 날 같은 단어를 다시 학습해도 계단이 오르나? | 아니오 (리그와 동일하게 당일 1회) |
| Q4 | 풀이 전 음성 자동 재생, 기본 표시(영어 강조·음절 수)의 힌트 취급은? | 자동 재생은 채점 후에만, 풀이 중 듣기는 힌트. 기본 표시는 힌트 아님 |
| Q5 | 수정 2회를 카드 방식에도 주나? 최초 오답 후 수정 성공의 장기 평가는? | 단어 카드는 유의어를 고른 경우만, 음절·자모는 적용. 단순 오타·활용·시제 수정 성공은 Hard, 어휘 자체가 틀리면 Again |
| Q6 | 진단·입력 체험을 FSRS와 무료 5단어에 반영하나? | 둘 다 미반영, 재진단 허용 |
| Q7 | 추가(자유) 학습에서 도래 단어·신규 단어를 만나면? | 정규 복습과 동일하게 장기 일정 반영. 예정일 전 단어만 이력 저장 |

Phase 1은 위 답변 없이 착수 가능하다. 단, 승인에는 패키지 설치와 `git init`이 포함된다.
비용, 권리, 개인정보, 외부 배포는 각각 별도 승인을 받는다.
