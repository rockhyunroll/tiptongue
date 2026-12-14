import { createClips } from '../data/clips';
import { content } from '../data/content';
import { createDb } from '../data/db';
import { createGrowth } from '../data/growth';
import { createOnboarding } from '../data/onboarding';
import { createRecords } from '../data/records';
import { createStudy } from '../data/study';

const db = createDb();
export const study = createStudy(db, content);
export const onboarding = createOnboarding(db, study);
export const growth = createGrowth(db, content);
export const records = createRecords(db, content, study);
// Pure: if no screen uses it (videos off, D-058), the build leaves the Shorts client out.
export const clips = /* @__PURE__ */ createClips(db);
