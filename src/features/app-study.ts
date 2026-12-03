import { content } from '../data/content';
import { createDb } from '../data/db';
import { createGrowth } from '../data/growth';
import { createOnboarding } from '../data/onboarding';
import { createStudy } from '../data/study';

const db = createDb();
export const study = createStudy(db, content);
export const onboarding = createOnboarding(db, content, study);
export const growth = createGrowth(db);
