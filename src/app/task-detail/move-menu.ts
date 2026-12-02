import { Component, input, output, signal } from '@angular/core';

import type { TargetColumn } from '../board/board.model';
import { StatusLabel } from '../shared/status-label';
import { TranslatePipe } from '../i18n/i18n';

/** "Sposta in…" of the task detail (issue #106): a button and the columns the task can go to. */
@Component({
  selector: 'app-move-menu',
  imports: [TranslatePipe, StatusLabel],
  host: { '(keydown.escape)': 'escape($event)' },
  template: `
    <button
      type="button"
      class="button"
      aria-controls="task-detail-move"
      [attr.aria-expanded]="open()"
      [disabled]="disabled()"
      (click)="open.set(!open())"
    >
      {{ 'Sposta in…' | t }}
    </button>
    @if (open()) {
      <ul class="menu" id="task-detail-move">
        @for (t of targets(); track t.key) {
          <li>
            <button type="button" class="item" (click)="pick(t.key)">
              <app-status [status]="t.key" />
            </button>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      position: relative;
    }
    .button,
    .item {
      display: inline-flex;
      align-items: center;
      min-height: 2.5rem;
      padding: 0.25rem 0.875rem;
      border: 1px solid var(--color-border);
      border-radius: 0.5rem;
      background: var(--color-surface);
      color: inherit;
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    .menu {
      position: absolute;
      top: calc(100% + 0.25rem);
      left: 0;
      z-index: 2;
      display: grid;
      min-width: 11rem;
      margin: 0;
      padding: 0.25rem;
      border: 1px solid var(--color-border);
      border-radius: 0.5rem;
      background: var(--color-surface);
      box-shadow: 0 0.5rem 1.5rem var(--color-shadow);
      list-style: none;
    }
    .item {
      width: 100%;
      border-color: transparent;
    }
  `,
})
export class MoveMenu {
  readonly targets = input.required<readonly { key: TargetColumn; label: string }[]>();
  readonly disabled = input(false);
  readonly picked = output<TargetColumn>();

  protected readonly open = signal(false);

  protected pick(key: TargetColumn): void {
    this.open.set(false);
    this.picked.emit(key);
  }

  /** Esc closes the menu first, not the whole popup. */
  protected escape(event: Event): void {
    if (this.open()) {
      event.preventDefault();
      event.stopPropagation();
      this.open.set(false);
    }
  }
}
