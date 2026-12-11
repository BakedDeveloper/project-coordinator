import { Component, computed, inject, input } from '@angular/core';

import type { LinkedItem } from '../data/task-detail.service';
import { TranslatePipe, t } from '../i18n/i18n';
import { SourceRef } from '../shared/source-ref';
import { StatusLabel } from '../shared/status-label';
import { TaskDetailNav } from './task-detail-nav';

/**
 * «Collegati» in the task detail (issue #138, canvas board T2, variant A): the open tasks this
 * one waits for and the tasks it blocks, each with its R reference, opening its own detail in
 * place of this one. People blocked by this task are names, not links.
 */
@Component({
  selector: 'app-linked-tasks',
  imports: [TranslatePipe, SourceRef, StatusLabel],
  template: `
    @if (groups().length > 0) {
      <section class="linked" aria-labelledby="linked-title">
        <h3 class="label" id="linked-title">{{ 'Collegati' | t }}</h3>
        @for (g of groups(); track g.label) {
          <h4 class="sub">{{ g.label }}</h4>
          <ul class="list">
            @for (item of g.items; track $index) {
              <li>
                @if (item.id; as id) {
                  <button type="button" class="item" (click)="nav.open(id)">
                    @if (item.status; as status) {
                      <app-status [status]="status" look="icon" [showName]="false" />
                    }
                    <span
                      ><app-source-ref
                        [source]="item.requestNumber"
                        [position]="item.requestPosition"
                      /><span [textContent]="item.title"></span
                    ></span>
                  </button>
                } @else {
                  <span class="item item--person" [textContent]="item.title"></span>
                }
              </li>
            }
          </ul>
        }
      </section>
    }
  `,
  styles: `
    .linked {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }
    .label,
    .sub {
      margin: 0;
      color: var(--color-text-secondary);
      font-size: 0.75rem;
      font-weight: 700;
    }
    .label {
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .sub {
      margin-top: 0.25rem;
    }
    .list {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .item {
      display: flex;
      align-items: baseline;
      gap: 0.375rem;
      width: 100%;
      padding: 0.3125rem 0.375rem;
      border: 1px solid var(--color-border);
      border-radius: 0.375rem;
      margin-top: 0.25rem;
      background: var(--color-surface);
      color: inherit;
      font: inherit;
      font-size: 0.875rem;
      line-height: 1.35;
      text-align: left;
      overflow-wrap: anywhere;
      cursor: pointer;
    }
    button.item:hover {
      border-color: var(--color-accent);
    }
    .item--person {
      border-style: dashed;
      cursor: default;
    }
    app-status {
      flex: none;
      align-self: center;
    }
  `,
})
export class LinkedTasks {
  protected readonly nav = inject(TaskDetailNav);

  readonly blockedBy = input.required<readonly LinkedItem[]>();
  readonly blocks = input.required<readonly LinkedItem[]>();

  protected readonly groups = computed(() =>
    [
      { label: t('Bloccato da'), items: this.blockedBy() },
      { label: t('Blocca'), items: this.blocks() },
    ].filter((g) => g.items.length > 0),
  );
}
