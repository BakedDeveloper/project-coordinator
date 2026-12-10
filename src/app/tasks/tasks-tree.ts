import { Component, ElementRef, computed, inject, input, output, signal } from '@angular/core';
import { LucideChevronRight } from '@lucide/angular';

import { projectColor } from '../all-projects/all-projects.model';
import { SourceRef } from '../shared/source-ref';
import { treeKey, visibleRows, type TreeMode, type TreeNode } from './tasks-tree.model';
import { TranslatePluralPipe, labels } from '../i18n/i18n';

const TREE_LABELS: Readonly<Record<TreeMode, string>> = labels({
  sezioni: 'Progetti e sezioni',
  richieste: 'Progetti e richieste',
  persone: 'Progetti e persone',
});

/**
 * The left side of the Tasks section (issue #72, sketch B): the projects and, under each one,
 * its sections or its requests, with how many tasks. A real tree (`role="tree"`): ↑ ↓ move,
 * → opens or goes in, ← closes or goes up, Home and End, Enter or a click chooses the branch.
 */
@Component({
  selector: 'app-tasks-tree',
  imports: [TranslatePluralPipe, LucideChevronRight, SourceRef],
  templateUrl: './tasks-tree.html',
  styleUrl: './tasks-tree.css',
})
export class TasksTree {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly nodes = input.required<TreeNode[]>();
  readonly mode = input.required<TreeMode>();
  protected readonly treeLabel = computed(() => TREE_LABELS[this.mode()]);
  /** The chosen branch: a project id or a group key. */
  readonly selected = input.required<string>();
  readonly choose = output<string>();

  /** Projects closed by Simone; all are open at first. */
  private readonly collapsed = signal<ReadonlySet<string>>(new Set());
  /** The row that takes the Tab key (roving tabindex); the chosen one when not set. */
  private readonly focused = signal<string | null>(null);

  protected readonly expanded = computed(
    () =>
      new Set(
        this.nodes()
          .map((n) => n.project.id)
          .filter((id) => !this.collapsed().has(id)),
      ),
  );
  private readonly rows = computed(() => visibleRows(this.nodes(), this.expanded()));
  /** The row with tabindex 0: the focused one if it still shows, else the chosen one. */
  protected readonly tabStop = computed(() => {
    const keys = this.rows().map((r) => r.key);
    const focused = this.focused();
    if (focused && keys.includes(focused)) {
      return focused;
    }
    return keys.includes(this.selected()) ? this.selected() : (keys[0] ?? null);
  });

  protected readonly projectColor = projectColor;

  protected toggle(projectId: string): void {
    const next = new Set(this.collapsed());
    if (next.has(projectId)) {
      next.delete(projectId);
    } else {
      next.add(projectId);
    }
    this.collapsed.set(next);
  }

  /** A click on a row chooses it; on the arrow of a project, opens or closes it instead. */
  protected pick(key: string, event: Event): void {
    event.stopPropagation();
    this.focused.set(key);
    if ((event.target as Element | null)?.closest('.chevron')) {
      this.toggle(key);
      return;
    }
    this.choose.emit(key);
  }

  protected keydown(event: KeyboardEvent): void {
    const current = this.tabStop();
    if (current === null) {
      return;
    }
    const move = treeKey(event.key, this.rows(), this.expanded(), current);
    if (move === null) {
      return;
    }
    event.preventDefault();
    // Rows are nested: the project row must not handle the key of its group again.
    event.stopPropagation();
    switch (move.kind) {
      case 'focus':
        this.focus(move.key);
        break;
      case 'expand':
      case 'collapse':
        this.toggle(move.key);
        break;
      case 'select':
        this.choose.emit(move.key);
        break;
    }
  }

  private focus(key: string): void {
    this.focused.set(key);
    const row = [
      ...this.host.nativeElement.querySelectorAll<HTMLElement>('[role="treeitem"]'),
    ].find((e) => e.dataset['key'] === key);
    row?.focus();
  }
}
