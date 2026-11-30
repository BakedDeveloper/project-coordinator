/** Where a request came from, as `tasks.source_channel` stores it (issue #67). */
export type SourceChannel = 'email' | 'teams' | 'call' | 'meeting' | 'in_person' | 'other';

/** The channels in the order the app offers them. */
export const SOURCE_CHANNELS: readonly SourceChannel[] = [
  'email',
  'teams',
  'call',
  'meeting',
  'in_person',
  'other',
];

export function isSourceChannel(value: unknown): value is SourceChannel {
  return SOURCE_CHANNELS.includes(value as SourceChannel);
}

/** The source of a task's request. Every field is optional. */
export interface RequestSource {
  channel: SourceChannel | null;
  /** Who asked, free text ("Alfredo", "Cliente Reply"). */
  person: string | null;
  /** ISO date (`YYYY-MM-DD`). */
  date: string | null;
  note: string | null;
}

export const NO_SOURCE: RequestSource = { channel: null, person: null, date: null, note: null };

/** The source columns of a `tasks` / `v_tasks` row. */
export interface SourceRow {
  source_channel: string | null;
  source_person: string | null;
  source_date: string | null;
  source_note: string | null;
}

/** The source of a row; an unknown channel counts as none. */
export function readSource(row: SourceRow): RequestSource {
  return {
    channel: isSourceChannel(row.source_channel) ? row.source_channel : null,
    person: row.source_person ?? null,
    date: row.source_date ?? null,
    note: row.source_note ?? null,
  };
}

/** The columns to write for a source: blanks become null. */
export function sourceColumns(source: RequestSource): SourceRow {
  return {
    source_channel: source.channel,
    source_person: blankToNull(source.person),
    source_date: source.date === '' ? null : source.date,
    source_note: blankToNull(source.note),
  };
}

export function hasSource(source: RequestSource): boolean {
  return (
    source.channel !== null || !!source.person?.trim() || !!source.date || !!source.note?.trim()
  );
}

function blankToNull(value: string | null): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}
