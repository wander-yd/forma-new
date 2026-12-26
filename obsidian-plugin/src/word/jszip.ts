// What docx-preview asks of its unzip library (`import JSZip from 'jszip'`, put here by esbuild.config.mjs): nothing. It is
// given the files of a Word file already, made by open.ts with Forma's own limits, so that library is not in the plugin.

export default { loadAsync: async <T>(files: T): Promise<T> => files };
