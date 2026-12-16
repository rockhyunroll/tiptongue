import advancedQ from '../../content/draft/advanced/questions.json';
import advancedV from '../../content/draft/advanced/vocabulary.json';
import beginnerQ from '../../content/draft/beginner/questions.json';
import beginnerV from '../../content/draft/beginner/vocabulary.json';
import intermediateQ from '../../content/draft/intermediate/questions.json';
import intermediateV from '../../content/draft/intermediate/vocabulary.json';
import fanQ from '../../content/draft/kpop-fan/questions.json';
import fanV from '../../content/draft/kpop-fan/vocabulary.json';
import mzQ from '../../content/draft/mz/questions.json';
import mzV from '../../content/draft/mz/vocabulary.json';
import vdriveQ from '../../content/draft/v-drive/questions.json';
import vdriveV from '../../content/draft/v-drive/vocabulary.json';
import sampleQ from '../../content/sample/questions.json';
import trial from '../../content/sample/trial.json';
import sampleV from '../../content/sample/vocabulary.json';
import { questionSchema, vocabularySchema } from './content-schema';

// Unreviewed drafts (D-029; the on-screen notice was removed in D-037). Tests set VITE_SAMPLE=1 for the small fixed sample.
const useSample = import.meta.env.VITE_SAMPLE === '1';
// The lesson courses (D-059, D-065): K-pop fan and MZ expressions and the V Drive Vlog video lesson, each with its
// own IDs, loaded in every build so tests use the real content. The video lesson is in the submission build since
// D-065; its public-use permission is still unconfirmed, so it is not deployed publicly.
const vocabulary = [...(useSample ? sampleV : [...beginnerV, ...intermediateV, ...advancedV]), ...fanV, ...mzV, ...vdriveV];
const questions = [...(useSample ? sampleQ : [...beginnerQ, ...intermediateQ, ...advancedQ]), ...fanQ, ...mzQ, ...vdriveQ];

export const content = {
  vocabulary: vocabulary.map((v) => vocabularySchema.parse(v)),
  questions: questions.map((q) => questionSchema.parse(q)),
  // Input-method practice only: a word outside the study list, so trying the methods exposes no study answer.
  trial: questionSchema.parse(trial),
};
export type Content = typeof content;
