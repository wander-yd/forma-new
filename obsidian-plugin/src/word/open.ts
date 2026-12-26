// A Word file (.docx) as docx-preview reads it: the files inside, unpacked one at a time and never past a limit (books/zip.ts,
// docs/design/read-books.md §6). A file that cannot be shown says why. Only reads: the file is never changed.

import { decodeText } from '../books/markup';
import { BookError, Zip } from '../books/zip';

export type WordTrouble = 'damaged' | 'locked' | 'old' | 'toobig';

const WORDS: Record<WordTrouble, string> = {
  damaged: 'This Word file is damaged.',
  locked: 'This Word file is locked with a password.',
  old: 'This is an old Word file (.doc), which is not shown here.',
  toobig: 'This Word file is too big to show here.',
};

export class WordError extends Error {
  constructor(readonly why: WordTrouble) { super(WORDS[why]); }
}

const MB = 1024 * 1024;
export const wordTooBig = (bytes: number, phone: boolean): boolean => bytes > (phone ? 20 : 50) * MB;

/** The files of a Word file, as docx-preview asks for them (the part of JSZip it uses). */
export interface WordFiles { files: Record<string, { async(type: string): Promise<unknown> }> }

/** An old Word file, or one locked with a password: both are not a zip but this other kind of file (OLE). */
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
/** The name the locked words have in it, in UTF-16. */
const LOCKED = [...'EncryptedPackage'].flatMap((c) => [c.charCodeAt(0), 0]);

function has(bytes: Uint8Array, what: number[]): boolean {
  for (let i = bytes.indexOf(what[0]); i >= 0; i = bytes.indexOf(what[0], i + 1)) if (what.every((b, j) => bytes[i + j] === b)) return true;
  return false;
}

/** The files in [bytes]. [rewrite]: what a file of text is read as (missing.ts). Throws WordError. */
export function openWord(bytes: Uint8Array, phone: boolean, rewrite: (name: string, text: string) => string = (_, text) => text): WordFiles {
  if (wordTooBig(bytes.length, phone)) throw new WordError('toobig');
  if (OLE.every((b, i) => bytes[i] === b)) throw new WordError(has(bytes, LOCKED) ? 'locked' : 'old');
  let zip: Zip;
  try { zip = new Zip(bytes, phone); } catch (e) { throw wordError(e); }
  const files = Object.create(null) as WordFiles['files'];
  for (const name of zip.names()) {
    // (A picture used a thousand times is unpacked once.)
    let blob: Blob | null = null;
    files[name] = {
      async: async (type) => {
        if (type === 'blob' && blob) return blob;
        let data: Uint8Array;
        try { data = zip.read(name)!; } catch (e) { throw wordError(e); }
        if (type === 'blob') return (blob = new Blob([data as BlobPart]));
        if (type !== 'string') return data;
        const text = decodeText(data);
        // (No Word file defines entities of its own: that is how a few lines become gigabytes.)
        if (text.includes('<!DOCTYPE')) throw new WordError('damaged');
        return rewrite(name, text);
      },
    };
  }
  if (Object.keys(files).length === 0) throw new WordError('damaged');
  return { files };
}

/** [e], from the unzipping, as words about a Word file. */
export const wordError = (e: unknown): WordError => (e instanceof WordError ? e : new WordError(e instanceof BookError ? e.why : 'damaged'));
