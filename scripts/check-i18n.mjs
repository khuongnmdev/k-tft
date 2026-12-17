// Checks the vi/en translation tables: same keys in both languages, same {placeholders} per
// key, no empty strings, and every key the UI uses (t('key'), data-i18n="key") exists.
// Usage: node scripts/check-i18n.mjs   (exit code 1 on any problem)
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC_DIR = join(ROOT, process.env.I18N_SRC_DIR || 'public');
const I18N_FILE = join(SRC_DIR, 'i18n.js');

const placeholders = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

// i18n.js reads the saved language at import time; give older Node versions what it touches.
globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.navigator ??= { language: 'vi' };
globalThis.document ??= { documentElement: {} };

const { TRANSLATIONS } = await import(pathToFileURL(I18N_FILE).href);
const langs = Object.keys(TRANSLATIONS);
const [base, ...others] = langs;
const problems = [];

for (const lang of others) {
  for (const key of Object.keys(TRANSLATIONS[base])) {
    if (!(key in TRANSLATIONS[lang])) problems.push(`${lang}: missing key ${key}`);
  }
  for (const key of Object.keys(TRANSLATIONS[lang])) {
    if (!(key in TRANSLATIONS[base])) problems.push(`${base}: missing key ${key}`);
    else if (placeholders(TRANSLATIONS[base][key]) !== placeholders(TRANSLATIONS[lang][key])) {
      problems.push(`${key}: placeholders differ (${base} {${placeholders(TRANSLATIONS[base][key])}} vs ${lang} {${placeholders(TRANSLATIONS[lang][key])}})`);
    }
  }
}
for (const lang of langs) {
  for (const [key, value] of Object.entries(TRANSLATIONS[lang])) {
    if (typeof value === 'string' && !value.trim()) problems.push(`${lang}: empty string for ${key}`);
  }
}

const used = new Set();
for (const file of readdirSync(SRC_DIR).filter((f) => /\.(js|html)$/.test(f) && f !== 'i18n.js')) {
  const text = readFileSync(join(SRC_DIR, file), 'utf8');
  for (const m of text.matchAll(/\bt\(\s*['"]([A-Za-z0-9_]+)['"]/g)) used.add(`${m[1]}\u0000${file}`);
  for (const m of text.matchAll(/data-i18n(?:-[a-z]+)?="([A-Za-z0-9_]+)"/g)) used.add(`${m[1]}\u0000${file}`);
}
for (const entry of used) {
  const [key, file] = entry.split('\u0000');
  if (!(key in TRANSLATIONS[base])) problems.push(`${file}: uses unknown key ${key}`);
}

if (problems.length) {
  console.error(`i18n check failed (${problems.length}):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`i18n OK: ${langs.join('/')} ${Object.keys(TRANSLATIONS[base]).length} keys each, ${new Set([...used].map((e) => e.split('\u0000')[0])).size} keys used in UI`);
