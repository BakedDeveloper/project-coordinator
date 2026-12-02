import { Component, computed, inject, input } from '@angular/core';

import { LocalSettings, type StatusStyle } from './local-settings';
import { labels } from '../i18n/i18n';

/** The statuses of a task, and the Bloccato column (a task with an open block). */
export type StatusKey = 'todo' | 'in_progress' | 'blocked' | 'on_hold' | 'done' | 'cancelled';

export const STATUS_NAMES: Readonly<Record<StatusKey, string>> = labels({
  todo: 'Da fare',
  in_progress: 'In corso',
  blocked: 'Bloccato',
  on_hold: 'Sospeso',
  done: 'Fatto',
  cancelled: 'Annullato',
});

/** The mark inside the circle: a lock, a pause, a check, a cross; none for Da fare. */
const MARKS: Record<StatusKey, string> = {
  todo: '',
  in_progress: '',
  blocked: 'M5.7 7.7h4.6v3H5.7Z M6.7 7.7V6.6a1.3 1.3 0 0 1 2.6 0v1.1',
  on_hold: 'M6.6 5.7v4.6 M9.4 5.7v4.6',
  done: 'M5.3 8.2l1.8 1.8 3.6-3.8',
  cancelled: 'M6 6l4 4 M10 6l-4 4',
};

/** How far the work went, for the ring and the steps: 0 to 3. */
const STEP: Record<StatusKey, number> = {
  todo: 1,
  in_progress: 2,
  done: 3,
  blocked: 2,
  on_hold: 1,
  cancelled: 0,
};
/** The states off the main path Da fare → In corso → Fatto. */
const SIDE: readonly StatusKey[] = ['blocked', 'on_hold', 'cancelled'];
const RING = 2 * Math.PI * 6.2;
const ARC: Record<StatusKey, number> = {
  todo: 0.08,
  in_progress: 0.5,
  done: 1,
  blocked: 0.5,
  on_hold: 0.25,
  cancelled: 0,
};

/**
 * The label of a status (issue #116, canvas «Etichette degli stati»), the same in the whole
 * app: an icon with its own shape per status, the status colour and the word, drawn in the
 * style Simone chose in Personalizzazione. Colour is never the only signal.
 */
@Component({
  selector: 'app-status',
  templateUrl: './status-label.html',
  styleUrl: './status-label.css',
  host: { '[class]': 'hostClass()' },
})
export class StatusLabel {
  private readonly settings = inject(LocalSettings);

  readonly status = input.required<StatusKey>();
  /** A style for a preview; otherwise the one chosen in Personalizzazione. */
  readonly look = input<StatusStyle | null>(null);
  /** Column titles and headings: a size larger. */
  readonly large = input(false);
  /** The word shown next to the icon; off on buttons that already say it. */
  readonly showName = input(true);
  /** In the colour of the text around it, for a filled button. */
  readonly plain = input(false);

  protected readonly style = computed(() => this.look() ?? this.settings.statusStyle());
  protected readonly name = computed(() => STATUS_NAMES[this.status()]);
  protected readonly mark = computed(() => MARKS[this.status()]);
  protected readonly half = computed(() => this.status() === 'in_progress');
  protected readonly step = computed(() => STEP[this.status()]);
  protected readonly arc = computed(() => `${(ARC[this.status()] * RING).toFixed(1)} ${RING}`);
  protected readonly hostClass = computed(
    () =>
      `look--${this.style()} s--${this.status()}` +
      (this.large() ? ' is-large' : '') +
      (this.plain() ? ' is-plain' : '') +
      (SIDE.includes(this.status()) ? ' is-side' : ''),
  );
}
