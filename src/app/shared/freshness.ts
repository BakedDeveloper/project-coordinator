/**
 * How old a piece of information is (issue #140, canvas «Da quando», variant A).
 *
 * A part is «da ricontrollare» when it is older than the last change an account made to the
 * tasks it belongs to: the account worked on the tasks after the last look at it, so an answer
 * may not be recorded yet. The comparison is by calendar day, never by a fixed number of days:
 * a project nobody touches does not fill up with warnings, and the parts an account updates in
 * the same session are never behind each other.
 */

/** The sources an account writes with (`last_changed_by`, `activity_log.source`). */
const ACCOUNT_SOURCES: readonly string[] = ['work', 'personal'];

export function isAccount(source: string | null | undefined): boolean {
  return ACCOUNT_SOURCES.includes(source ?? '');
}

/** The local calendar day of a timestamp or a `YYYY-MM-DD` date, comparable as a number. */
function day(iso: string): number {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  }
  const at = new Date(iso);
  return Date.UTC(at.getFullYear(), at.getMonth(), at.getDate());
}

/** True when `part` is from a day before `reference`; false when either is unknown. */
export function isBehind(
  part: string | null | undefined,
  reference: string | null | undefined,
): boolean {
  return !!part && !!reference && day(part) < day(reference);
}

/** The most recent of these moments; null when none is known. */
export function latest(...moments: readonly (string | null | undefined)[]): string | null {
  let best: string | null = null;
  let bestTime = -Infinity;
  for (const m of moments) {
    if (!m) {
      continue;
    }
    const time = /^\d{4}-\d{2}-\d{2}$/.test(m) ? day(m) : new Date(m).getTime();
    if (time > bestTime) {
      best = m;
      bestTime = time;
    }
  }
  return best;
}

/** One change, as the history of a task lists it (newest first). */
interface Change {
  at: string;
  source: string;
  operation: string;
  changes: readonly { column: string }[];
}

/** The newest change an account made; null when the history has none. */
export function lastAccountChange(history: readonly Change[]): Change | null {
  return history.find((c) => isAccount(c.source)) ?? null;
}

/**
 * The newest change that wrote this column, or the creation of the task when the history goes
 * back to it without one; null when the history is too short to say.
 */
export function lastColumnChange(history: readonly Change[], column: string): Change | null {
  return (
    history.find(
      (c) => c.operation === 'INSERT' || c.changes.some((change) => change.column === column),
    ) ?? null
  );
}
