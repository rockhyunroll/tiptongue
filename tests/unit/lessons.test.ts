import { expect, test } from 'vitest';
import { lessonFor, VIDEO_LESSONS } from '../../src/data/videoLessons';
import { youtubeId } from '../../src/domain/clips/clips';

test('the same video in any common link form gives the same id', () => {
  for (const url of [
    'https://www.youtube.com/shorts/mg_qLZcGPFk',
    ' https://youtube.com/shorts/mg_qLZcGPFk?si=abc ',
    'https://m.youtube.com/shorts/mg_qLZcGPFk/',
    'https://www.youtube.com/watch?v=mg_qLZcGPFk',
    'https://www.youtube.com/watch?feature=share&v=mg_qLZcGPFk&t=3',
    'https://youtu.be/mg_qLZcGPFk',
    'https://youtu.be/mg_qLZcGPFk?si=x&t=10',
    'http://www.youtube.com/embed/mg_qLZcGPFk',
    'https://music.youtube.com/watch?v=mg_qLZcGPFk',
  ])
    expect(youtubeId(url), url).toBe('mg_qLZcGPFk');
});

test('links that merely contain an id, or come from other hosts, are refused', () => {
  for (const url of [
    'https://evil.example/youtube.com/shorts/mg_qLZcGPFk',
    'https://youtube.com.evil.example/shorts/mg_qLZcGPFk',
    'https://evil.example/?v=mg_qLZcGPFk',
    'https://notyoutu.be/mg_qLZcGPFk',
    'https://www.youtube.com/shorts/mg_qLZcGPFkX',
    'https://www.youtube.com/shorts/mg_qLZcGP',
    'https://www.youtube.com/shorts/mg_qLZcGPFk/extra',
    'https://www.youtube.com/watchx?v=mg_qLZcGPFk',
    'https://www.youtube.com/channel/mg_qLZcGPFk',
    'https://user@www.youtube.com/shorts/mg_qLZcGPFk',
    'https://www.youtube.com:8080/shorts/mg_qLZcGPFk',
    'javascript:alert(1)//youtu.be/mg_qLZcGPFk',
    'mg_qLZcGPFk',
    '',
  ])
    expect(youtubeId(url), url).toBeNull();
  expect(lessonFor(youtubeId('https://youtu.be/dQw4w9WgXcQ'))).toBeUndefined();
});

test('every prepared question is well formed', () => {
  const ids = new Set<string>();
  for (const l of VIDEO_LESSONS) {
    expect(l.videoId).toMatch(/^[A-Za-z0-9_-]{11}$/);
    expect(l.questions.length).toBeGreaterThan(0);
    l.questions.forEach((q, i) => {
      expect(ids.has(q.id), q.id).toBe(false);
      ids.add(q.id);
      expect(q.sentence.split(q.answer).length - 1, q.id).toBe(1);
      expect(q.choices.length).toBe(4);
      expect(new Set(q.choices).size).toBe(4);
      expect(q.choices.filter((c) => c === q.answer).length).toBe(1);
      expect(q.end).toBeGreaterThan(q.start);
      if (i > 0) expect(q.start, q.id).toBeGreaterThanOrEqual(l.questions[i - 1]!.end); // ranges in order, no overlap
      expect(q.meaningEn && q.explanationEn).toBeTruthy();
      expect(q.meaningEn, q.id).not.toMatch(/[가-힣]/); // the meaning never gives the Korean answer away
      expect(q.meaningEn, q.id).toContain(q.answerEn); // the highlight has to find its words
      if (q.start !== q.source.captions[0] || q.end !== q.source.captions[1]) expect(q.adjusted, q.id).toBeTruthy();
    });
  }
});
