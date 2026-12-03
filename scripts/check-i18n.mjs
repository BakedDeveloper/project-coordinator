// Checks that every text of the interface has its English translation (issue #73).
//
// The keys are the Italian texts. They are collected from the code: `t('…')`, `plural(n, '…',
// '…')`, `labels({ … })`, `keys('…')`, the `label`, `hint` and `title` of option lists and
// routes, and in the templates `'…' | t` and `| tp: '…' : '…'`. Each must be in
// src/app/i18n/en.ts, or the check fails and lists the missing ones.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = 'src/app';

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const QUOTED = String.raw`(['"])((?:\\.|(?!\1)[^\\])*)\1`;
/** The same, as the second quoted text of a pattern: its groups are 3 and 4. */
const QUOTED2 = QUOTED.replaceAll(String.raw`\1`, String.raw`\3`);
/** The key as `t()` looks it up: escapes resolved, spaces and line breaks as one space. */
const unescape = (text) => text.replace(/\\(.)/g, '$1').replace(/\s+/g, ' ');

/** The keys a source file uses. */
export function keysOf(source, isTemplate) {
  const found = new Set();
  const add = (text) => {
    const key = unescape(text);
    if (/\p{L}/u.test(key)) {
      found.add(key);
    }
  };
  const each = (pattern, ...groups) => {
    for (const m of source.matchAll(pattern)) {
      for (const g of groups) {
        add(m[g]);
      }
    }
  };
  // Templates: '…' | t (not tp), and | tp: '…' : '…'.
  each(new RegExp(QUOTED + String.raw`\s*\|\s*t\b(?!p)`, 'g'), 2);
  each(new RegExp(String.raw`\|\s*tp\s*:\s*` + QUOTED + String.raw`\s*:\s*` + QUOTED2, 'g'), 2, 4);
  // (a ? '…' : '…') | t: every text of the expression in brackets.
  // One level of inner brackets is allowed: (busy() ? '…' : '…') | t.
  for (const m of source.matchAll(/\(((?:[^()]|\([^()]*\))*)\)\s*\|\s*t\b(?!p)/g)) {
    // Not the values compared with === or !==: they are codes, not texts.
    for (const q of m[1].matchAll(new RegExp(QUOTED, 'g'))) {
      if (!/(?:===|!==)\s*$/.test(m[1].slice(0, q.index))) {
        add(q[2]);
      }
    }
  }
  if (isTemplate) {
    return found;
  }
  each(new RegExp(String.raw`\b(?:t|tr)\(\s*` + QUOTED, 'g'), 2);
  each(
    // The count may hold brackets of its own: plural(this.group().tasks.length, '…', '…').
    new RegExp(String.raw`\bplural\([^,]+?,\s*` + QUOTED + String.raw`\s*,\s*` + QUOTED2, 'g'),
    2,
    4,
  );
  each(new RegExp(String.raw`\b(?:label|hint|title)\s*:\s*` + QUOTED, 'g'), 2);
  // labels({ key: 'text' }), also labels<Type>({ … }): the values only; keys('a', 'b'): every
  // argument.
  for (const block of source.matchAll(/\blabels(?:<[^>]*>)?\(\{([\s\S]*?)\}\)/g)) {
    for (const m of block[1].matchAll(new RegExp(String.raw`:\s*` + QUOTED, 'g'))) {
      add(m[2]);
    }
  }
  for (const block of source.matchAll(/\bkeys\(([^)]*)\)/g)) {
    for (const m of block[1].matchAll(new RegExp(QUOTED, 'g'))) {
      add(m[2]);
    }
  }
  return found;
}

function collect() {
  const used = new Map();
  for (const path of files(ROOT)) {
    if (path.endsWith('.spec.ts') || path.includes(join('i18n', 'en.ts'))) {
      continue;
    }
    if (!path.endsWith('.ts') && !path.endsWith('.html')) {
      continue;
    }
    const source = readFileSync(path, 'utf8');
    for (const key of keysOf(source, path.endsWith('.html'))) {
      if (!used.has(key)) {
        used.set(key, path);
      }
    }
  }
  return used;
}

function english() {
  const source = readFileSync(join(ROOT, 'i18n', 'en.ts'), 'utf8');
  const keys = new Set();
  // One entry per line: 'key': … , "key": … , or key: … when the key is a plain word.
  const entry = new RegExp(
    String.raw`^\s*(?:` + QUOTED + String.raw`|([\p{L}_$][\p{L}\d_$]*))\s*:`,
    'gmu',
  );
  for (const m of source.matchAll(entry)) {
    keys.add(unescape(m[2] ?? m[3]));
  }
  return keys;
}

const used = collect();
const en = english();
const missing = [...used].filter(([key]) => !en.has(key));
const unused = [...en].filter((key) => !used.has(key));

if (process.argv.includes('--list')) {
  for (const [key] of missing) {
    console.log(JSON.stringify(key));
  }
  process.exit(0);
}
if (unused.length > 0) {
  console.log(
    `Unused English texts (${unused.length}): ${unused
      .slice(0, 10)
      .map((k) => JSON.stringify(k))
      .join(', ')}`,
  );
}
if (missing.length > 0) {
  console.error(`Translation check failed: ${missing.length} texts without English.`);
  for (const [key, path] of missing.slice(0, 40)) {
    console.error(`  - ${path}: ${JSON.stringify(key)}`);
  }
  process.exit(1);
}
console.log(`Translation check passed (${used.size} texts).`);
