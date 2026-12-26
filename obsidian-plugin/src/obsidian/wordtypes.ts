// The tab of a Word file, and which files are one (obsidian/wordtab.ts).

export const WORD_VIEW = 'forma-word-view';
export const isWord = (path: string): boolean => /\.docx$/i.test(path);
