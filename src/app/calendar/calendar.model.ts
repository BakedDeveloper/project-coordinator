import type { CalendarItem, CalendarKind } from '../data/calendar.service';
import type { TaskFilters } from '../data/task-filters';
import { matchesFilters, withoutProjectFilters } from '../filters/filter.model';
import { matchesRequest } from '../filters/request-filter';
import { lang } from '../i18n/i18n';

export type CalendarView = 'mese' | 'settimana';

const NAMES = {
  it: {
    months: [
      'Gennaio',
      'Febbraio',
      'Marzo',
      'Aprile',
      'Maggio',
      'Giugno',
      'Luglio',
      'Agosto',
      'Settembre',
      'Ottobre',
      'Novembre',
      'Dicembre',
    ],
    short: ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'],
    days: ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'],
    weekdays: ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'],
  },
  en: {
    months: [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ],
    short: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  },
} as const;

/** The names of months and days in the language on screen (issue #73). */
const names = () => NAMES[lang()];

/** The heads of the month table, Monday first. */
export function weekdayNames(): readonly string[] {
  return names().weekdays;
}

/** `YYYY-MM-DD` of a local date. */
export function iso(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

/** The local date of `YYYY-MM-DD`, at noon (away from daylight-saving edges). */
export function parse(value: string): Date {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export function addDays(value: string, days: number): string {
  const date = parse(value);
  date.setDate(date.getDate() + days);
  return iso(date);
}

/** The same day of another month, or its last day when shorter. */
export function addMonths(value: string, months: number): string {
  const date = parse(value);
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(day, last));
  return iso(date);
}

/** The Monday of the week of `value`. */
export function monday(value: string): string {
  const date = parse(value);
  return addDays(value, -((date.getDay() + 6) % 7));
}

/** The weeks of the month of `value`, Monday to Sunday, days of the next and previous months included. */
export function monthWeeks(value: string): string[][] {
  const date = parse(value);
  const first = iso(new Date(date.getFullYear(), date.getMonth(), 1, 12));
  const last = iso(new Date(date.getFullYear(), date.getMonth() + 1, 0, 12));
  const weeks: string[][] = [];
  for (let start = monday(first); start <= last; start = addDays(start, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(start, i)));
  }
  return weeks;
}

/** The seven days of the week of `value`, from Monday. */
export function weekDays(value: string): string[] {
  const start = monday(value);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** The days the view shows, first and last. */
export function viewRange(view: CalendarView, value: string): { from: string; to: string } {
  const days = view === 'mese' ? monthWeeks(value).flat() : weekDays(value);
  return { from: days[0], to: days[days.length - 1] };
}

/** "Dicembre 2026", or "30 nov – 6 dic 2026". */
export function viewTitle(view: CalendarView, value: string): string {
  if (view === 'mese') {
    const date = parse(value);
    return `${names().months[date.getMonth()]} ${date.getFullYear()}`;
  }
  const days = weekDays(value);
  const a = parse(days[0]);
  const b = parse(days[6]);
  const short = names().short;
  return `${a.getDate()} ${short[a.getMonth()]} – ${b.getDate()} ${short[b.getMonth()]} ${b.getFullYear()}`;
}

/** "lun 30", for the week columns. */
export function dayShort(value: string): string {
  const date = parse(value);
  return `${names().weekdays[(date.getDay() + 6) % 7]} ${date.getDate()}`;
}

/** "Mercoledì 2 dicembre", for the list on a phone. */
export function dayLong(value: string): string {
  const date = parse(value);
  const day = names().days[date.getDay()];
  const month = names().months[date.getMonth()];
  return `${day[0].toUpperCase()}${day.slice(1)} ${date.getDate()} ${lang() === 'it' ? month.toLowerCase() : month}`;
}

export function isSameMonth(a: string, b: string): boolean {
  return a.slice(0, 7) === b.slice(0, 7);
}

const KIND_ORDER: Record<CalendarKind, number> = { checkpoint: 0, task: 1, waiting: 2 };

/** The items of each day: checkpoints first, then tasks, then questions to ask. */
export function byDay(items: readonly CalendarItem[]): Map<string, CalendarItem[]> {
  const days = new Map<string, CalendarItem[]>();
  for (const item of items) {
    const list = days.get(item.date) ?? [];
    list.push(item);
    days.set(item.date, list);
  }
  for (const list of days.values()) {
    list.sort(
      (a, b) =>
        KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
        a.projectShort.localeCompare(b.projectShort, 'it') ||
        a.title.localeCompare(b.title, 'it'),
    );
  }
  return days;
}

/** The projects with items in view, by name, with how many: the "Progetti (N)" list. */
export function projectsInView(
  items: readonly CalendarItem[],
): { id: string; short: string; color: string | null; count: number }[] {
  const projects = new Map<
    string,
    { id: string; short: string; color: string | null; count: number }
  >();
  for (const item of items) {
    const p = projects.get(item.projectId) ?? {
      id: item.projectId,
      short: item.projectShort,
      color: item.color,
      count: 0,
    };
    p.count++;
    projects.set(item.projectId, p);
  }
  return [...projects.values()].sort((a, b) => a.short.localeCompare(b.short, 'it'));
}

/**
 * Whether an item passes the shared filters and the request filter of Lavoro (issue #134). A
 * task or a question to ask is judged by its task, as on the board. A checkpoint has no source,
 * signals or request: it passes the project and scope filters, and shows only when no other
 * filter is on.
 */
export function calendarMatches(
  item: CalendarItem,
  filters: TaskFilters,
  requestId: string | null,
  now: Date,
): boolean {
  if (filters.projects && !filters.projects.includes(item.projectId)) {
    return false;
  }
  if (filters.scope && item.projectScope !== filters.scope) {
    return false;
  }
  if (item.task === null) {
    return requestId === null && Object.keys(withoutProjectFilters(filters)).length === 0;
  }
  return (
    matchesRequest(item.task, requestId) &&
    matchesFilters(
      {
        ...item.task,
        projectId: item.projectId,
        // The scope filter was checked above.
        projectScope: item.projectScope ?? 'work',
      },
      withoutProjectFilters(filters),
      now,
    )
  );
}
