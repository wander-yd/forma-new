// What gen-marks.mjs and marks-test.mjs put in a page: the trial EPUB reader and the trial highlights.
import * as R from '../../read-books/source/reader.mjs'; import * as M from './marks.mjs';
Object.assign(globalThis, { R, M });
