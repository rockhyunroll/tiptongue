import questions from '../../content/sample/questions.json';
import trial from '../../content/sample/trial.json';
import vocabulary from '../../content/sample/vocabulary.json';
import { questionSchema, vocabularySchema } from './content-schema';

// Development build only: this is the unreviewed sample, and the UI says so.
export const content = {
  isSample: true,
  vocabulary: vocabulary.map((v) => vocabularySchema.parse(v)),
  questions: questions.map((q) => questionSchema.parse(q)),
  // Input-method practice only: a word outside the study list, so trying the methods exposes no study answer.
  trial: questionSchema.parse(trial),
};
export type Content = typeof content;
