import questions from '../../content/sample/questions.json';
import vocabulary from '../../content/sample/vocabulary.json';
import { questionSchema, vocabularySchema } from './content-schema';

// Development build only: this is the unreviewed sample, and the UI says so.
export const content = {
  isSample: true,
  vocabulary: vocabulary.map((v) => vocabularySchema.parse(v)),
  questions: questions.map((q) => questionSchema.parse(q)),
};
export type Content = typeof content;
