import { Component, computed, input } from '@angular/core';
import { LucideDiamond, LucideMessageCircle } from '@lucide/angular';

import { labels, t } from '../i18n/i18n';

/** The nature of the tasks we add ourselves (`tasks.kind`), as the Panoramica groups them. */
export const KIND_LABELS: Readonly<Record<string, string>> = labels({
  feature: 'Funzionalità',
  security: 'Sicurezza',
  release: 'Rilascio',
  infra: 'Infrastruttura',
  fix: 'Correzione',
  idea: 'Idea',
  other: 'Altro',
});

/** «Sicurezza» for `security`; an unknown nature as written, none as «Altro». */
export function kindLabel(kind: string | null): string {
  if (kind === null || kind.trim() === '') {
    return KIND_LABELS['other'];
  }
  return KIND_LABELS[kind] ?? kind;
}

/**
 * Whether someone explicitly asked for a task or we added it ourselves (issue #142, canvas
 * board A3). Never by colour alone: a speech bubble and the person, solid, in the request
 * blue; a diamond and the nature, dashed, in purple. Screen readers hear «Chiesto da Marco»
 * or «Nostro, Sicurezza».
 *
 * Short on cards and rows; `long` in the task detail («Chiesto da Marco il 30/11»); `chip`
 * draws the border.
 */
@Component({
  selector: 'app-origin-mark',
  imports: [LucideMessageCircle, LucideDiamond],
  host: {
    class: 'origin',
    '[class.origin--ours]': '!requested()',
    '[class.origin--chip]': 'chip()',
  },
  template: `
    @if (requested()) {
      <svg lucideMessageCircle class="origin__icon" aria-hidden="true"></svg>
    } @else {
      <svg lucideDiamond class="origin__icon" aria-hidden="true"></svg>
    }
    @if (long()) {
      <span class="origin__text">{{ text() }}</span>
    } @else {
      <span class="visually-hidden">{{ spoken() }}</span>
      @if (!bare()) {
        <span class="origin__text" aria-hidden="true">{{ text() }}</span>
      }
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      min-width: 0;
      color: var(--color-ref-text);
      font-size: 0.75rem;
      font-weight: 700;
      line-height: 1.2;
    }
    :host(.origin--ours) {
      color: var(--color-ours-text);
    }
    :host(.origin--chip) {
      padding: 0.15rem 0.55rem;
      border: 1.5px solid var(--color-ref-line);
      border-radius: 999px;
      background: var(--color-ref-surface);
    }
    :host(.origin--chip.origin--ours) {
      border: 1.5px dashed var(--color-ours-line);
      background: transparent;
    }
    .origin__icon {
      flex: none;
      width: 0.85rem;
      height: 0.85rem;
    }
    .visually-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .origin__text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
})
export class OriginMark {
  readonly requested = input.required<boolean>();
  /** Who asked for it (`source_person`). */
  readonly person = input<string | null>(null);
  readonly kind = input<string | null>(null);
  /** «30 nov», when the request was made; only in the long form. */
  readonly date = input<string | null>(null);
  readonly long = input(false);
  readonly chip = input(false);
  /** The icon alone, for the small calendar chips; screen readers still hear who asked. */
  readonly bare = input(false);

  protected readonly text = computed(() => {
    const person = this.person()?.trim() || null;
    if (this.requested()) {
      if (!this.long()) {
        return person ?? t('Chiesto');
      }
      const who = person ? t('Chiesto da {who}', { who: person }) : t('Chiesto da qualcuno');
      const date = this.date();
      return date ? `${who} ${t('il {date}', { date })}` : who;
    }
    const kind = kindLabel(this.kind());
    return this.long() ? `${t('Nostro')} · ${kind} · ${t("nessuno l'ha chiesto")}` : kind;
  });

  protected readonly spoken = computed(() => {
    const person = this.person()?.trim() || null;
    if (this.requested()) {
      return person ? t('Chiesto da {who}', { who: person }) : t('Chiesto da qualcuno');
    }
    return `${t('Nostro')}, ${kindLabel(this.kind())}`;
  });
}
