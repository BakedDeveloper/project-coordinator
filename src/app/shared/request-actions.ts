import { Component, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import {
  LucideArrowRight,
  LucideEllipsisVertical,
  LucideExternalLink,
  LucideListFilter,
} from '@lucide/angular';

import { RequestDetailNav } from '../request-detail/request-detail-nav';
import { TranslatePipe, TranslatePluralPipe } from '../i18n/i18n';

/** A column the tasks of the request can move to (issue #136). */
export interface MoveTarget {
  key: string;
  label: string;
}

let nextId = 0;

/**
 * What a request heading offers (issue #134, canvas board «Lavoro»): open the request in its
 * popup, or show only its tasks in Lavoro (the request filter). A small button with a list of
 * the two, drawn over the page so nothing moves; Esc or a click elsewhere closes it.
 *
 * On the board it also moves the request's tasks of that column to another one (issue #136):
 * «Sposta i 4 task qui in:» and a button per column, for the keyboard and the phone.
 */
@Component({
  selector: 'app-request-actions',
  imports: [
    TranslatePipe,
    TranslatePluralPipe,
    LucideArrowRight,
    LucideEllipsisVertical,
    LucideExternalLink,
    LucideListFilter,
  ],
  host: {
    '(document:keydown.escape)': 'close(true)',
    '(focusout)': 'focusOut($event)',
  },
  template: `
    <button
      #button
      type="button"
      class="actions"
      [attr.aria-expanded]="open()"
      [attr.aria-controls]="menuId"
      (click)="open.set(!open())"
    >
      <svg lucideEllipsisVertical class="icon" aria-hidden="true"></svg>
      <span class="visually-hidden">{{
        (number() !== null ? 'Richiesta {n}: {title}' : 'Richiesta: {title}')
          | t: { n: number() ?? '', title: title() }
      }}</span>
    </button>
    @if (open()) {
      <ul class="menu" [id]="menuId">
        <li>
          <button type="button" class="menu__item" (click)="openRequest()">
            <svg lucideExternalLink class="icon" aria-hidden="true"></svg>
            {{ 'Apri la richiesta' | t }}
          </button>
        </li>
        <li>
          <button type="button" class="menu__item" (click)="showInWork()">
            <svg lucideListFilter class="icon" aria-hidden="true"></svg>
            {{ 'Mostra i suoi task nel Lavoro' | t }}
          </button>
        </li>
        @if (moveTargets().length > 0) {
          <li class="menu__label" [id]="menuId + '-move'">
            {{ moveCount() | tp: 'Sposta il task qui in:' : 'Sposta i {n} task qui in:' }}
          </li>
          @for (target of moveTargets(); track target.key) {
            <li>
              <button
                type="button"
                class="menu__item"
                [attr.aria-describedby]="menuId + '-move'"
                (click)="move(target.key)"
              >
                <svg lucideArrowRight class="icon" aria-hidden="true"></svg>
                {{ target.label }}
              </button>
            </li>
          }
        }
      </ul>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: inline-block;
    }
    .actions {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 2.25rem;
      height: 2.25rem;
      padding: 0;
      border: 0;
      border-radius: 0.375rem;
      background: transparent;
      color: var(--color-text-secondary);
      cursor: pointer;
    }
    .actions:hover,
    .actions:focus-visible,
    .actions[aria-expanded='true'] {
      background: var(--color-surface);
      color: var(--color-text);
    }
    .icon {
      flex: none;
      width: 1rem;
      height: 1rem;
    }
    .menu {
      position: absolute;
      z-index: 20;
      top: calc(100% + 0.25rem);
      right: 0;
      width: max-content;
      max-width: min(18rem, calc(100vw - 2rem));
      margin: 0;
      padding: 0.25rem 0;
      border: 1px solid var(--color-border);
      border-radius: 0.625rem;
      background: var(--color-surface);
      box-shadow: 0 0.375rem 1.125rem var(--color-shadow);
      list-style: none;
    }
    .menu__item {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      width: 100%;
      min-height: 2.5rem;
      padding: 0.25rem 0.875rem;
      border: 0;
      background: transparent;
      color: var(--color-text);
      font: inherit;
      font-size: 0.875rem;
      font-weight: 400;
      text-align: left;
      cursor: pointer;
    }
    .menu__label {
      margin-top: 0.25rem;
      padding: 0.5rem 0.875rem 0.25rem;
      border-top: 1px solid var(--color-divider);
      color: var(--color-text-secondary);
      font-size: 0.8125rem;
    }
    .menu__item:hover,
    .menu__item:focus-visible {
      background: var(--color-surface-muted);
    }
    .visually-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
})
export class RequestActions {
  private readonly nav = inject(RequestDetailNav);

  readonly requestId = input.required<string>();
  readonly number = input<number | null>(null);
  readonly title = input('');
  /** The columns the tasks can move to; empty: no move here. */
  readonly moveTargets = input<readonly MoveTarget[]>([]);
  /** How many tasks would move: the 4 of «Sposta i 4 task qui in:». */
  readonly moveCount = input(0);
  readonly moveTo = output<string>();

  protected readonly open = signal(false);
  protected readonly menuId = `request-actions-${nextId++}`;
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>('button');

  protected openRequest(): void {
    this.open.set(false);
    this.nav.open(this.requestId(), this.button().nativeElement);
  }

  protected showInWork(): void {
    this.open.set(false);
    this.nav.showInWork(this.requestId());
  }

  protected move(key: string): void {
    this.open.set(false);
    this.button().nativeElement.focus();
    this.moveTo.emit(key);
  }

  protected close(focusButton = false): void {
    if (!this.open()) {
      return;
    }
    this.open.set(false);
    if (focusButton) {
      this.button().nativeElement.focus();
    }
  }

  /** The focus left the button and its list: the list closes. */
  protected focusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (next === null || !(event.currentTarget as HTMLElement).contains(next)) {
      this.open.set(false);
    }
  }
}
