// Prepared video lessons (D-056): a few chosen YouTube videos, each with sentences and questions written in
// advance and shipped with the app, so they open on any device without the transcript server or any AI.
// Nothing here is analysed live. To add a video, add one entry in the same shape (tests check every entry).

export interface LessonQuestion {
  id: string;
  /** The sentence as written down from the video. */
  sentence: string;
  /** The blanked part; appears exactly once in `sentence`. */
  answer: string;
  /** Four options, the answer among them. */
  choices: readonly string[];
  meaningEn: string;
  /** The words in `meaningEn` that translate the blank; highlighted like the study screen. */
  answerEn: string;
  explanationEn: string;
  /** Which written sources agree on the sentence; none of it was checked by ear. */
  textCheck: string;
  /** The range Listen plays, in seconds. */
  start: number;
  end: number;
  /** Times the transcripts gave, kept apart from the range above. */
  source: { captions: [number, number]; whisper: [number, number] };
  /** Why the played range differs from the transcript times, if it does. */
  adjusted?: string;
}

export interface VideoLesson {
  videoId: string;
  title: string;
  channel: string;
  preparedOn: string;
  /** What was checked, in plain words. Kept as a record; not shown on screen (removed at the user's request). */
  reviewNote: string;
  /** Whether the video owner allowed this use. */
  rights: 'not confirmed';
  questions: readonly LessonQuestion[];
}

export const VIDEO_LESSONS: readonly VideoLesson[] = [
  {
    videoId: 'mg_qLZcGPFk',
    title: '이의 있음!',
    channel: '침착맨',
    preparedOn: '2026-12-14',
    reviewNote:
      "Needs review: each sentence was compared with YouTube's captions, Whisper and the creator's on-screen subtitles, but not checked by ear. Choices, translations and explanations are drafts no one has reviewed yet.",
    rights: 'not confirmed',
    questions: [
      {
        id: 'mg-1',
        sentence: '법정도 판사님 눈치를 잘 봐야 돼요.',
        answer: '눈치를',
        choices: ['기분을', '눈치를', '말씀을', '표정을'],
        meaningEn: "In court, too, you have to read the judge's mood carefully.",
        answerEn: 'mood',
        explanationEn:
          '눈치를 보다 means watching how someone feels and acting carefully around them; 눈치 is that sense of the mood. -아/어야 되다 means "have to".',
        textCheck: "Same in YouTube's captions and the creator's on-screen subtitles. Whisper heard 판사님이 눈치 잘 (no 를).",
        start: 0,
        end: 1.66,
        source: { captions: [0.1, 1.66], whisper: [0, 1.7] },
        adjusted: 'Starts at 0 s so the first word is not clipped (sound begins at about 0.1 s).',
      },
      {
        id: 'mg-2',
        sentence: '실례가 안 된다면 좀 승소율에 대해서 좀 여쭤봐도 될까요?',
        answer: '여쭤봐도',
        choices: ['물어봐도', '말씀드려도', '여쭤봐도', '들어봐도'],
        meaningEn: 'If it is not rude, may I ask you a little about your win rate?',
        answerEn: 'ask',
        explanationEn:
          '여쭤보다 is the humble form of 물어보다 (to ask), used when asking someone you respect. -아/어도 될까요? means "May I …?"',
        textCheck: "Same in YouTube's captions, Whisper and the creator's on-screen subtitles.",
        start: 20.05,
        end: 22.95,
        source: { captions: [20.1, 22.98], whisper: [20.22, 22.98] },
        adjusted: 'Start 0.05 s earlier (silence before it); end 0.03 s earlier: the answer starts at about 23.0 s (loudness).',
      },
      {
        id: 'mg-3',
        sentence: '저는 승소율이 매우 높죠.',
        answer: '높죠',
        choices: ['높아요', '낮죠', '좋죠', '높죠'],
        meaningEn: 'My win rate is very high.',
        answerEn: 'high',
        explanationEn:
          '-죠 (short for -지요) says something as if the listener should agree or already knows it, so it sounds confident here. 높다 means "to be high".',
        textCheck: "Same in YouTube's captions, Whisper and the creator's on-screen subtitles (which end in !).",
        start: 23.0,
        end: 24.45,
        source: { captions: [22.98, 24.46], whisper: [23.12, 24.54] },
        adjusted: 'Start 0.02 s later, after the question ends; end before the laughter at about 24.55 s (loudness).',
      },
    ],
  },
];

export const lessonFor = (videoId: string | null) => VIDEO_LESSONS.find((l) => l.videoId === videoId);

export const lessonUrl = (videoId: string) => `https://www.youtube.com/shorts/${videoId}`;
