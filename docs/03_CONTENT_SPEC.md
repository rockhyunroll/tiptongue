# 03 콘텐츠 명세 및 검수

## 목표 콘텐츠

| 수준 | 단어 수 | 예문 수 |
|---|---:|---:|
| 초급 | 100 | 300 |
| 중급 | 100 | 300 |
| 고급 | 100 | 300 |
| 합계 | 300 | 900 |

단어당 예문 3개이다.
실제 단어와 예문은 아직 제작 및 검수되지 않았다.
한국어 전체 능력을 대표하는 표본이나 공식 TOPIK 범위로 주장하지 않는다.

## 출처

**2026-12-03 갱신 (D-025):** 주 출처는 국립국어원 「2017년 국제 통용 한국어 표준 교육과정 적용 연구(4단계)」의
어휘·문법 등급 목록(xlsx, 1~6급, 공공누리 제1유형 표시 확인)이다. 아래 2003 목록은 교차 확인용이다.
https://www.korean.go.kr/front/reportData/reportDataView.do?mn_id=45&report_seq=932
2011 표준모형 2단계 어휘부록은 제4유형이라 쓰지 않는다. 아래는 기존 기록이다.

국립국어원 2003 한국어 학습용 어휘 목록:
https://www.korean.go.kr/front/etcData/etcDataView.do?etc_seq=70

기획 기록상 1단계 982개, 전체 5965개.
해당 페이지 공공누리 1유형 기록.
현행성, 실제 파일 및 사용 조건을 재확인한다.

한국어기초사전:
https://krdict.korean.go.kr/kor/openApi/openApiRegister
https://krdict.korean.go.kr/kor/openApi/openApiInfo

뜻, 품사, 수준 등의 교차 확인에 사용한다.
기획 기록상 별도 표시 없는 자료는 CC BY-SA 2.0 KR.
출처 표시와 변경 저작물의 동일조건을 확인한다.
음원 등 멀티미디어 권리는 개별 확인한다.

2012 초급 어휘 부록:
https://www.korean.go.kr/front/bookData/bookDataView.do?book_seq=267

기획 기록상 공공누리 4유형.
권리 조건 확인 전 상업적 재사용을 보류한다.

위 정보는 기존 기획 기록이며 최신 권리를 다시 검증한 것은 아니다.
원문 자료 및 실제 이용 조건을 확인한 후 사용한다.
경쟁 서비스 문항, 이미지, 음원을 직접 복제하지 않는다.

## 콘텐츠 데이터 모델 초안

### Vocabulary

- wordId
- lemma
- senseId
- level
- pos
- meaningsEn
- otherMeanings
- inflections
- synonyms
- antonyms
- nuance
- romanization
- audioRef
- sourceRefs
- license
- reviewStatus
- contentVersion

동형이의어는 senseId로 식별한다.
단어 수 집계 단위는 별도 결정한다.

### Questions

- questionId
- wordId
- senseId
- type: sentence / dialogue
- koreanText
- englishText
- targetHighlight
- blankStart / blankEnd 또는 안전한 템플릿
- expectedAnswer
- acceptedAnswers
- distractors
- syllableData
- jamoData
- hintData
- feedbackByError
- tenseErrors / inflectionErrors / synonymAnswers
- spacingSensitive (뜻이 달라지는 띄어쓰기, 선택)
- audioRef
- sourceRefs
- reviewStatus
- contentVersion

구체 자료형과 필수값은 개발 설계에서 확정한다.

## 어휘 상세

기본형, 뜻, 품사, 발음, 로마자, 다른 의미,
유의어 및 반의어, 활용, 뉘앙스, 예문 3개와 번역을 제공한다.

없는 반의어, 뉘앙스, 어원을 억지로 생성하지 않는다.
한자어 및 어원 설명은 MVP에서 화면만 구현한다.

## 제작 절차

1. 공식 자료 확보 및 권리 확인.
2. 표제어와 의미 선정.
3. 소량 샘플 콘텐츠 제작.
4. GPT 및 Claude를 활용한 초안 생성.
5. 자동 검증.
6. 사용자 한국어 및 영어 직접 검수.
7. 검수 완료 콘텐츠만 실제 배포.
8. 소량 샘플의 스키마와 학습 흐름 안정화 후 300개로 확장.

학습 도중에는 실시간 AI 호출을 사용하지 않는다.

## 자동 검증

- ID 중복
- 필수값 누락
- 참조 무결성
- 수준 배분
- 정답과 빈칸 일치
- 허용 답안과 오답 후보 충돌
- 음절 및 자모 분해/조합 왕복
- 예문 개수
- 출처 및 검수 상태
- 콘텐츠 버전

## 직접 검수

- 한국어 문법과 자연스러움
- 영어 번역의 정확성
- 문맥상 허용 답안
- 적절한 오답 후보
- 수준 및 힌트 적합성
- 음성 재생 및 권리

초기 샘플 콘텐츠(content/sample/)와 검수 완료 콘텐츠(content/reviewed/)는
폴더와 reviewStatus로 분리한다.

불확실한 문항은 보류한다.
개발용 미검수 샘플은 별도로 표시하고 실제 콘텐츠와 구분한다.

## 미결

실제 어휘 목록, 수준별 선정 순서, 동형이의어 집계,
주제, 상세 스키마, 음원 방식, 권리 확인 및 실제 검수.
