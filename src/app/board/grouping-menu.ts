import { Component, ElementRef, computed, input, output, signal, viewChild } from '@angular/core';
import { LucideArrowDown, LucideArrowUp, LucideListTree } from '@lucide/angular';

import type { GroupLevel } from '../data/preferences.service';
import { GROUP_LEVEL_LABELS } from './board.model';
import { TranslatePipe, t } from '../i18n/i18n';

/**
 * The grouping of one column (issue #67): a button naming the levels in use ("Progetto ›
 * Canale"), and a panel to tick the levels and put them in order with up and down. The board
 * keeps and saves the choice.
 */
@Component({
  selector: 'app-grouping-menu',
  imports: [TranslatePipe, LucideArrowDown, LucideArrowUp, LucideListTree],
  templateUrl: './grouping-menu.html',
  styleUrl: './grouping-menu.css',
  // Escape anywhere in the menu closes it and goes back to its button.
  host: { '(keydown.escape)': 'close()' },
})
export class GroupingMenu {
  /** Used for the ids: one menu per column. */
  readonly columnKey = input.required<string>();
  readonly columnLabel = input.required<string>();
  /** The levels in use, in order. */
  readonly levels = input.required<readonly GroupLevel[]>();
  /** The levels this board offers. */
  readonly available = input.required<readonly GroupLevel[]>();
  readonly changed = output<GroupLevel[]>();
  /** "Usa per tutte le colonne" is on (issue #103). */
  readonly sameForAll = input(false);
  readonly sameForAllChanged = output<boolean>();

  protected readonly open = signal(false);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  protected readonly labels = GROUP_LEVEL_LABELS;

  protected readonly summary = computed(() => {
    const levels = this.levels();
    return levels.length === 0 ? t('Raggruppa') : levels.map((l) => this.labels[l]).join(' › ');
  });

  /** The ticked levels first, in their order, then the others. */
  protected readonly rows = computed(() => {
    const levels = this.levels().filter((l) => this.available().includes(l));
    const rest = this.available().filter((l) => !levels.includes(l));
    return [
      ...levels.map((level, index) => ({
        level,
        on: true,
        position: index + 1,
        first: index === 0,
        last: index === levels.length - 1,
      })),
      ...rest.map((level) => ({ level, on: false, position: 0, first: true, last: true })),
    ];
  });

  protected toggle(level: GroupLevel, on: boolean): void {
    const levels = this.levels().filter((l) => l !== level);
    this.changed.emit(on ? [...levels, level] : levels);
  }

  protected move(level: GroupLevel, step: -1 | 1): void {
    const levels = [...this.levels()];
    const from = levels.indexOf(level);
    const to = from + step;
    if (from < 0 || to < 0 || to >= levels.length) {
      return;
    }
    [levels[from], levels[to]] = [levels[to], levels[from]];
    this.changed.emit(levels);
  }

  protected close(): void {
    if (!this.open()) {
      return;
    }
    this.open.set(false);
    this.trigger().nativeElement.focus();
  }
}
