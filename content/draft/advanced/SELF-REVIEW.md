# 자체 검수: 고급 초안 (Claude, 2026-12-04 밤)

초안을 쓴 Claude가 300문항을 [문항 작성 기준](../../../docs/15_PHASE8_PLAN.md)(D-026, D-027, D-028)에 맞춰 다시 읽은 기록이다. 원어민 검수나 별도 검수가 아니며, 모든 문항은 그대로 `reviewStatus: draft`다. 확인한 기준은 중급 SELF-REVIEW와 같다.

## 자체 검수에서 고친 문항 (3)

| 문항 | 고친 내용 | 이유 |
|---|---|---|
| jumureuda-1 | 카드 두드려 → 털어 | '어깨를 두드려 드렸어요'도 안마의 한 가지라 영어 "massaged"와 맞을 수 있음 (D-027 3항) |
| hapil-2 | 카드 꼭 → 또 | '왜 꼭 오늘'은 "today of all days"와 뜻이 가까움 |
| bulgwahada-2 | 카드 따라요 → 속해요 | '소문에 따라요'는 문법상 어색해 문장만으로 걸러짐 |

## 쓰는 중에 고친 문항 (docs/15 8장 야간 작업 기록에 자세히)

- 조사 불일치(검사기): tongje-1(문장 재작성), taea-1, segyegwan-3, jeogori-3, hyeongbu-1·2, nachimban-1·2, gwangjang-3, hakbeon-3
- 조사 불일치(임시 검사, 으로/로·이에요/예요·이세요·이었/였): suseok-1, todae-2, seuseung-1, sosok-1, pummok-1, kompeullekseu-3, geunwon-1·2, soyuja-3, daeryuk-1, cheongchun-2·3, hakbeon-1, charim-1·3, gwanseup-2, wonjang-1·2
- 대화 속 두 번째 빈칸: hakbeon-2 ('18학번이에요' → '2018년에 입학했어요')
- 다른 품사를 정답으로 쓴 문항: bulgwahada-3(부사 '불과' → '불과한'), yeojeonhada-3(부사 '여전히' → '여전한')
- 문장에 답이 드러남: ieoseo-3('이어 … 이어서')
- 허용 답안 정리: seomgida-1 '모셨어요?'(다른 단어) 삭제, eure-1 '의례'(비표준 표기)를 활용 오류로
- wordId: doedoraboda, soholhi 오타

## 고치지 않고 둔 것

- 동형이의어 '후기'는 '뒤 시기' 뜻으로만 씀(조선 후기 등). '감상 글' 뜻은 쓰지 않음.
- kompeullekseu-2·3 카드 '상처': 영어 "complex"와 뜻이 달라 둠. 마음의 상처와 콤플렉스를 가깝게 볼 수도 있어 사람 검수 때 확인하면 좋음.
- 카드가 번역으로만 구별되는 문항(예: janggun-1 '사장', charim-1 '손수건'): 사용자 결정 A(번역을 단서로 인정, D-027)에 따라 둠.
- 사회적 주제(siwi 시위, jiji 지지, jojik-3 마약 조직)는 특정 단체·인물·입장 없이 중립 문장으로 씀.

## 검증

- `node scripts/build-draft.mjs advanced` → 100 words, 300 questions
- 임시 조사 검사(으로/로 등) 0건
- `npm test` → 254 passed, `npx tsc --noEmit` 통과
- `npm run review-sheet -- draft/advanced` → REVIEW.md 다시 생성
