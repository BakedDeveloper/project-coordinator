/**
 * The description of a task read in parts (issue #138, canvas board T1, variant B). The accounts
 * write it as labelled paragraphs, «COSA: …», «FONTE: …», «DOVE SIAMO: …», «COSA MANCA: …»,
 * «DETTAGLI: …», and add dated lines, «10/12: …» or «10/12 12:12: …». The detail shows Cosa and
 * Dove siamo first and keeps the rest in closed sections. The stored text is never changed.
 */

/** One dated line of the diary: «10/12 12:12: …». */
export interface DiaryEntry {
  /** «10/12» or «10/12 12:12», as written. */
  when: string;
  text: string;
}

/** A labelled paragraph the detail has no place of its own for: «CONTRATTO: …». */
export interface OtherSection {
  /** The label as written, «CONTRATTO». */
  label: string;
  text: string;
}

export interface DescriptionParts {
  /** What comes before the first label. */
  intro: string | null;
  what: string | null;
  where: string | null;
  /** COSA MANCA and DA CHIARIRE, as written. */
  missing: string | null;
  /** The points of `missing`, one per line, «- » or «;». */
  missingItems: string[];
  source: string | null;
  details: string | null;
  others: OtherSection[];
  /** The dated lines, newest first. */
  diary: DiaryEntry[];
}

type Known = 'what' | 'where' | 'missing' | 'source' | 'details';

const KNOWN: Record<string, Known> = {
  COSA: 'what',
  'DOVE SIAMO': 'where',
  'COSA MANCA': 'missing',
  'DA CHIARIRE': 'missing',
  'COSA MANCA / DA CHIARIRE': 'missing',
  'COSA MANCA/DA CHIARIRE': 'missing',
  FONTE: 'source',
  DETTAGLI: 'details',
};

/**
 * A label at the start of a line: capitals, spaces and «/», then «:». The labels the detail does
 * not know need five letters, so that «AD: …» or «RUP: …» stay text.
 */
const LABEL = /^([A-ZÀ-Ý][A-ZÀ-Ý /]*[A-ZÀ-Ý])\s*:\s?(.*)$/;
/** A dated line: «10/12: …», «10/12 12:12: …», «10/12/2026: …». */
const DATED = /^(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?:,? \d{1,2}[:.]\d{2})?)\s*:\s?(.*)$/;

/**
 * Reads the parts of a description. Null when it has fewer than two known labels and no dated
 * line: then it shows as written.
 */
export function readDescription(text: string | null): DescriptionParts | null {
  if (text === null || text.trim() === '') {
    return null;
  }
  const intro: string[] = [];
  const known = new Map<Known, string[]>();
  const others: { label: string; lines: string[] }[] = [];
  const diary: { when: string; lines: string[] }[] = [];
  let current: string[] = intro;
  let labels = 0;

  for (const line of text.split(/\r?\n/)) {
    const dated = DATED.exec(line.trim());
    if (dated) {
      const entry = { when: dated[1], lines: [dated[2]] };
      diary.push(entry);
      current = entry.lines;
      continue;
    }
    const labelled = LABEL.exec(line.trim());
    if (labelled) {
      const label = labelled[1].replace(/\s+/g, ' ');
      const key = KNOWN[label];
      if (key !== undefined) {
        labels++;
        const lines = known.get(key) ?? [];
        if (lines.length > 0) {
          lines.push('');
        }
        lines.push(labelled[2]);
        known.set(key, lines);
        current = lines;
        continue;
      }
      if (label.replace(/[ /]/g, '').length >= 5) {
        const section = { label, lines: [labelled[2]] };
        others.push(section);
        current = section.lines;
        continue;
      }
    }
    current.push(line);
  }

  if (labels < 2 && diary.length === 0) {
    return null;
  }
  const joined = (lines: string[] | undefined): string | null => {
    const value = (lines ?? []).join('\n').trim();
    return value === '' ? null : value;
  };
  const missing = joined(known.get('missing'));
  return {
    intro: joined(intro),
    what: joined(known.get('what')),
    where: joined(known.get('where')),
    missing,
    missingItems: missingItems(missing),
    source: joined(known.get('source')),
    details: joined(known.get('details')),
    others: others.flatMap((o) => {
      const value = joined(o.lines);
      return value === null ? [] : [{ label: o.label, text: value }];
    }),
    diary: newestFirst(
      diary.flatMap((d) => {
        const value = joined(d.lines);
        return value === null ? [] : [{ when: d.when, text: value }];
      }),
    ),
  };
}

/** The points of Cosa manca: one per line, «- », «1. » or «;». */
export function missingItems(text: string | null): string[] {
  if (text === null) {
    return [];
  }
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^(?:[-•*]|\d+[.)])\s+/, ''))
    .flatMap((line) => line.split(';'))
    .map((item) => item.trim())
    .filter((item) => item !== '' && !item.endsWith(':'));
}

/**
 * Newest first, by day, month and time. The dates have no year: when they span more than half
 * a year, the early months are the next year (December, then January). Same date: the one
 * written later first.
 */
function newestFirst(entries: DiaryEntry[]): DiaryEntry[] {
  const keyed = entries.map((entry, index) => {
    const [date, time = '0:00'] = entry.when.replace(',', '').split(' ');
    const [day, month, year] = date.split('/').map(Number);
    const [hour, minute] = time.split(/[:.]/).map(Number);
    return { entry, index, year: year ?? null, month, day, minutes: hour * 60 + minute };
  });
  const months = keyed.map((k) => k.month);
  const wraps = Math.max(...months) - Math.min(...months) > 6;
  const key = (k: (typeof keyed)[number]): number => {
    const year = k.year === null ? (wraps && k.month <= 6 ? 1 : 0) : k.year % 100;
    return ((year * 13 + k.month) * 32 + k.day) * 1440 + k.minutes;
  };
  return keyed
    .sort((a, b) => key(b) - key(a) || b.index - a.index)
    .map((k) => k.entry);
}
