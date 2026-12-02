import { Component, DestroyRef, computed, effect, inject, input } from '@angular/core';
import { LucideRedo2, LucideUndo2 } from '@lucide/angular';

import { isTyping, shortcut } from './history.model';
import { HistoryService } from './history.service';
import { TranslatePipe, t } from '../i18n/i18n';

/** How long a notice with nothing left alone stays. */
const NOTICE_MS = 6000;

const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent);

/**
 * "Annulla" and "Ripeti" of a board (issue #85, sketch A): two arrows, a tooltip that names
 * the step and the shortcut, and a notice after an undo or a redo. Ctrl+Z undoes, Ctrl+Shift+Z
 * or Ctrl+Y redoes (Cmd on a Mac), but not while typing in a field or with a popup open.
 */
@Component({
  selector: 'app-history-buttons',
  imports: [TranslatePipe, LucideUndo2, LucideRedo2],
  templateUrl: './history-buttons.html',
  styleUrl: './history-buttons.css',
  host: { '(document:keydown)': 'keydown($event)' },
})
export class HistoryButtons {
  protected readonly history = inject(HistoryService);

  /** The selection bar is at the bottom: the notice goes above it. */
  readonly raised = input(false);

  protected readonly keys = MAC
    ? { undo: '⌘Z', redo: '⇧⌘Z' }
    : { undo: 'Ctrl+Z', redo: 'Ctrl+Shift+Z' };

  protected readonly undoTip = computed(() => {
    const step = this.history.undoLabel();
    return step ? t('Annulla: {step}', { step }) : t('Niente da annullare');
  });

  protected readonly redoTip = computed(() => {
    const step = this.history.redoLabel();
    return step ? t('Ripeti: {step}', { step }) : t('Niente da ripetere');
  });

  constructor() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
    // A notice that only says what happened goes by itself; one with tasks left alone stays.
    effect(() => {
      const notice = this.history.notice();
      clearTimeout(timer);
      if (notice !== null && notice.changed === null) {
        timer = setTimeout(() => {
          if (this.history.notice() === notice) {
            this.history.dismiss();
          }
        }, NOTICE_MS);
      }
    });
  }

  protected keydown(event: KeyboardEvent): void {
    const action = shortcut(event);
    if (
      action === null ||
      event.defaultPrevented ||
      isTyping(event.target) ||
      document.querySelector('dialog[open]') !== null
    ) {
      return;
    }
    event.preventDefault();
    void (action === 'undo' ? this.history.undo() : this.history.redo());
  }

  protected act(action: 'undo' | 'redo'): void {
    void (action === 'undo' ? this.history.undo() : this.history.redo());
  }
}
