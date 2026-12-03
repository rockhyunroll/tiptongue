import { content } from '../data/content';
import { createDb } from '../data/db';
import { createStudy } from '../data/study';

export const study = createStudy(createDb(), content);
