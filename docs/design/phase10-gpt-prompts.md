# 정원섬 이미지 생성 프롬프트 (ChatGPT용)

섬 1(봄 한옥섬, 도트)부터 만든다. 나머지 섬은 맨 아래 "다른 섬 바꾸는 법"만 갈아 끼운다.
시안: `phase10-islands-sketches.html`. 이 문서는 앱 코드에 쓰이지 않는다.

## 진행 순서 (한 대화창에서 이어서 한다)

1. **스타일 고정 메시지**를 먼저 보낸다 (아래 0번).
2. **빈 섬(1번)** 을 만든다. 마음에 드는 결과가 나올 때까지 다시 뽑는다.
3. 마음에 든 빈 섬 이미지를 **첨부한 채로** 2~8번을 하나씩 요청한다. 같은 대화창에서 하면 그림체가 맞는다.
4. 파일은 아래 이름으로 저장해서 `C:\dev\korvoca-mvp\assets-incoming\island1\` 에 넣어 주면 된다. 앱에 넣고 크기·위치는 내가 맞춘다.

배경이 투명하게 안 나오면 "단색 연두색(#00FF00) 배경"으로 다시 요청한다. 연두색은 내가 지운다.

## 0. 스타일 고정 메시지 (맨 처음에 한 번)

```
I am making game art for a Korean vocabulary learning app. All images share one style:
- chunky pixel art, limited warm palette, soft outlines, cozy and cute, like a 16-bit game
- a Korean hanok garden theme (spring)
- every image is a single object, centered, nothing cropped, with a fully transparent background (PNG)
- no text, no watermark, no frame, no shadow on the background
- light comes from the top left
I will ask for the pieces one by one. Keep the same style, same palette and the same pixel size for every piece. Reply "ok" and wait.
```

## 1. 빈 섬 `island1_base.png` (1024×1024)

```
Make the base island: a small floating round garden island seen from a slight top-down angle,
grass on top, brown soil cliff on the side, a stone path in front, empty and ready for plants.
Nothing is planted yet, no building, no pond, no trees. Transparent background.
The island fills about 85% of the canvas width.
```

## 2~8. 식물과 건물 (빈 섬 이미지를 첨부하고 요청)

공통 앞머리: `Using the attached island as the style reference, make one separate piece. Same pixel size and palette. Transparent background, nothing cropped, the piece fills about 70% of the canvas.`

| 순서 | 파일 | 요청 문장 |
|---|---|---|
| 2 | `island1_pine.png` | A Korean pine tree (소나무) with layered flat green crowns and a curved brown trunk. |
| 3 | `island1_plum.png` | A Korean plum blossom tree (매화) in full bloom, pink flowers, dark crooked trunk. |
| 4 | `island1_bamboo.png` | A small bamboo grove (대나무), four to five stalks of different heights, green leaves. |
| 5 | `island1_lantern.png` | A Korean stone lantern (석등), grey stone, a small warm glowing window. |
| 6 | `island1_pond.png` | A small oval pond seen from above at the same angle as the island, blue water, two lotus pads and one pink lotus flower. |
| 7 | `island1_koi.png` | Two orange koi fish swimming, seen from above, a tiny piece meant to sit on top of the pond. |
| 8 | `island1_hanok.png` | A small traditional Korean hanok house with a curved dark tile roof, cream walls and wooden lattice doors, front view. |

## 9. 마스코트 (자기 그림체로 이미 있으면 건너뛴다)

현재 앱 마스코트는 노란 우비에 초록 모자를 쓴 작은 여행자다. 같은 캐릭터로 요청한다.

```
A tiny original traveler character: yellow raincoat, dark green round hat, peach face with two dot eyes,
navy boots. Same pixel style as the island pieces.
Make two separate images on transparent backgrounds:
1) island1_mascot_water.png: holding a small watering can, tilting it to water a plant, facing right.
2) island1_mascot_happy.png: both arms raised, smiling.
```

## 확인할 것
- 약관: 만든 이미지의 상업적 이용 조건은 이용약관을 확인한다. 어떤 프롬프트로 만들었는지 이 파일과 원본을 보관한다.
- 도트 느낌이 흐리면 내가 작은 해상도로 줄였다가 확대(nearest)해서 칸이 보이는 도트로 만든다.
- 각 조각 크기는 같지 않아도 된다. 크기와 위치는 앱에서 맞춘다.

## 다른 섬 바꾸는 법 (섬 2~5)

0번의 스타일 줄만 바꾸고 나머지 요청은 같다. 파일 이름은 `island2_...` 식으로 번호만 바꾼다.

| 섬 | 스타일 줄 (0번에서 교체) | 바뀌는 조각 |
|---|---|---|
| 2 여름 연못 | `bold Korean folk-painting (minhwa) style, thick dark outlines, flat saturated colors, summer` | 연꽃 크게, 연못 중심 |
| 3 가을 산사 | `Korean ink-wash painting style with soft grey tones and only orange-red maple accents, autumn` | 매화 대신 단풍나무 |
| 4 겨울 설경 | `soft pastel winter style, snow covering everything, gentle blue-white palette` | 모든 조각에 눈 덮임 |
| 5 달밤 후원 | `night scene, deep blue and teal palette, warm lantern glow, moonlit palace garden` | 석등 불빛 강조 |
