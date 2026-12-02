import { formatShortDate } from '../all-projects/all-projects.model';
import type { RequestSource, SourceChannel } from '../data/request-source';
import { labels, t } from '../i18n/i18n';

/** The channels as the interface names them. */
export const CHANNEL_LABELS: Readonly<Record<SourceChannel, string>> = labels({
  email: 'Email',
  teams: 'Teams',
  call: 'Chiamata',
  meeting: 'Riunione',
  in_person: 'Di persona',
  other: 'Altro',
});

/** "dd/mm": the day of a specific source, as in "Email del 11/04". */
function dayMonth(iso: string): string {
  const [, month, day] = iso.split('-');
  return `${day}/${month}`;
}

/**
 * The one-line summary of the popup (sketch B): "Alfredo via Teams · 12 nov". Parts that are
 * missing are left out; null when there is no channel, person or date.
 */
export function sourceSummary(source: RequestSource): string | null {
  const channel = source.channel ? CHANNEL_LABELS[source.channel] : null;
  const person = source.person?.trim() || null;
  let who: string | null;
  if (person && channel) {
    who = t('{person} via {channel}', { person, channel });
  } else {
    who = person ?? channel;
  }
  const date = source.date ? formatShortDate(source.date) : null;
  const parts = [who, date].filter((p): p is string => p !== null);
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** Short form for a card: "Alfredo · Teams". Null when neither is set. */
export function sourceShort(source: RequestSource): string | null {
  const parts = [
    source.person?.trim() || null,
    source.channel ? CHANNEL_LABELS[source.channel] : null,
  ].filter((p): p is string => p !== null);
  return parts.length > 0 ? parts.join(' · ') : null;
}

/**
 * The name of a specific source group: channel, day and person, "Email del 11/04 · Alfredo".
 * Null when the task has none of the three.
 */
export function specificSourceLabel(source: RequestSource): string | null {
  const channel = source.channel ? CHANNEL_LABELS[source.channel] : null;
  const person = source.person?.trim() || null;
  const day = source.date ? dayMonth(source.date) : null;
  let head: string | null;
  if (channel && day) {
    head = t('{channel} del {day}', { channel, day });
  } else if (day) {
    head = t('Del {day}', { day });
  } else {
    head = channel;
  }
  const parts = [head, person].filter((p): p is string => p !== null);
  return parts.length > 0 ? parts.join(' · ') : null;
}
