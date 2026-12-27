import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { parseAllDocuments } from 'yaml';

/**
 * Words the database itself vouches for: the names of entries, and of the
 * people and companies behind them. Read when the check runs, so a new entry
 * needs no visit to the word lists in .cSpell/.
 */
function databaseWords() {
  const root = new URL('./database/', import.meta.url);
  const words = new Set();
  const add = (value) => {
    if (Array.isArray(value)) value.forEach(add);
    else if (value && typeof value === 'object') add(value.name);
    else for (const [word] of String(value ?? '').matchAll(/\p{L}{3,}/gu)) words.add(word);
  };
  for (const file of readdirSync(root, { recursive: true, encoding: 'utf-8' })) {
    if (!file.endsWith('.yaml') || file.startsWith('_')) continue;
    const path = fileURLToPath(new URL(file.replaceAll('\\', '/'), root));
    const entry = parseAllDocuments(readFileSync(path, 'utf-8'))[0]?.toJS();
    add(file.split(/[\\/]/).pop().replace('.yaml', '').split('-'));
    for (const key of ['name', 'aliases', 'creator', 'manufacturers', 'vendors']) add(entry?.[key]);
  }
  return [...words];
}

export default {
  version: '0.2',
  language: 'en',
  ignorePaths: [
    '**/*.svg',
    '.vscode/extensions.json',
    '.git',
    '**/node_modules/**',
    '.react-router/**',
    'build/**',
    'test-results/**',
    'playwright-report/**',
    'bun.lock',
    '**/LICENSE',
    '.github/cla-signatures.json',
    // Working notes that quote sources, sheets, and shops, typos and all
    'plans/**',
    'ISSUES.md',
    'scripts/sheet-parity/**',
    // Finished one-off scripts, full of the old values they replaced
    'scripts/migrations/**',
  ],
  dictionaries: ['en_US', 'filetypes', 'dependencies', 'export', 'names', 'words'],
  dictionaryDefinitions: ['dependencies', 'names', 'words'].map((name) => ({
    name,
    path: `.cSpell/${name}.txt`,
  })),
  words: databaseWords(),
  // The site writes American English
  // cspell:disable-next-line
  flagWords: ['licence', 'licences', 'aluminium', 'behaviour', 'metre', 'metres', 'neighbour'],
  // Signal names, part suffixes, and units: OUTR, VCCIO, SJTW
  ignoreRegExpList: ["/\\b[A-Z][A-Z0-9]+(?:'?s)?\\b/g"],
  overrides: [
    {
      // An entry's own words are its top-level notes. Below them, sources and
      // datasheets quote others, whose spelling is not ours to correct.
      filename: 'database/**/*.yaml',
      includeRegExpList: [
        '/^(?:notes|technical_notes|protocol_notes|features):.*(?:\\r?\\n(?:[ \\t]+.*)?)*/gm',
      ],
    },
  ],
};
