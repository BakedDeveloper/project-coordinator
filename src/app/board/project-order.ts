import { CdkDrag, CdkDragHandle, CdkDropList, type CdkDragDrop } from '@angular/cdk/drag-drop';
import { Component, ElementRef, computed, inject, output, signal, viewChild } from '@angular/core';
import {
  LucideChevronDown,
  LucideChevronUp,
  LucideGripVertical,
  LucideListOrdered,
  LucideSun,
} from '@lucide/angular';

import { projectColor } from '../all-projects/all-projects.model';
import { ProjectPriorityService, type PriorityProject } from '../data/project-priority.service';
import { moveInColumn } from './board.model';
import { TranslatePipe, t } from '../i18n/i18n';

/**
 * "Ordine progetti" on the shared board (issue #70, sketch B): a button that opens a panel with
 * the active projects. They are ordered by dragging or with Su and Giù, and the sun puts one in
 * focus for today: its tasks go first until midnight, Italian time. Every change is saved at
 * once and the board loads again. Next to the button, "Focus di oggi" names the projects in
 * focus.
 */
@Component({
  selector: 'app-project-order',
  imports: [
    TranslatePipe,
    CdkDropList,
    CdkDrag,
    CdkDragHandle,
    LucideGripVertical,
    LucideChevronUp,
    LucideChevronDown,
    LucideSun,
    LucideListOrdered,
  ],
  templateUrl: './project-order.html',
  styleUrl: './project-order.css',
})
export class ProjectOrder {
  private readonly priority = inject(ProjectPriorityService);

  /** The order or a focus changed: the board loads again. */
  readonly changed = output<void>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private returnFocus: HTMLElement | null = null;

  protected readonly projects = signal<PriorityProject[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly focused = computed(() =>
    this.projects()
      .filter((p) => p.focusToday)
      .map((p) => p.name)
      .join(', '),
  );

  protected readonly projectColor = projectColor;

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.projects.set(await this.priority.list());
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      this.error.set(t('Non riesco a leggere i progetti. Riprova.'));
    }
  }

  protected open(trigger: HTMLElement): void {
    this.returnFocus = trigger;
    this.error.set(null);
    void this.load();
    const dialog = this.dialog().nativeElement;
    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  protected close(): void {
    const dialog = this.dialog().nativeElement;
    if (typeof dialog.close === 'function') {
      dialog.close();
    } else {
      dialog.removeAttribute('open');
      this.closed();
    }
  }

  protected closed(): void {
    this.returnFocus?.focus();
    this.returnFocus = null;
  }

  protected dropped(event: CdkDragDrop<PriorityProject[]>): void {
    void this.reorder(event.previousIndex, event.currentIndex);
  }

  protected move(index: number, by: -1 | 1): void {
    void this.reorder(index, index + by);
  }

  /** Moves a project and saves the whole order: every project shown gets its number. */
  private async reorder(from: number, to: number): Promise<void> {
    const list = this.projects();
    if (to < 0 || to >= list.length || from === to || this.busy()) {
      return;
    }
    const ids = moveInColumn(
      list.map((p) => p.id),
      from,
      to,
    );
    const byId = new Map(list.map((p) => [p.id, p]));
    const previous = list;
    this.projects.set(ids.map((id, index) => ({ ...byId.get(id)!, position: index + 1 })));
    await this.save(
      () => this.priority.setOrder(ids),
      previous,
      t('Non sono riuscito a salvare il nuovo ordine. Riprova.'),
    );
  }

  protected toggleFocus(project: PriorityProject): void {
    const previous = this.projects();
    this.projects.set(
      previous.map((p) => (p.id === project.id ? { ...p, focusToday: !p.focusToday } : p)),
    );
    void this.save(
      () => this.priority.setFocus(project.id, !project.focusToday),
      previous,
      t('Non sono riuscito a cambiare il focus di «{name}». Riprova.', { name: project.name }),
    );
  }

  private async save(write: () => Promise<void>, previous: PriorityProject[], message: string) {
    this.busy.set(true);
    this.error.set(null);
    try {
      await write();
      this.changed.emit();
    } catch {
      this.projects.set(previous);
      this.error.set(message);
    } finally {
      this.busy.set(false);
    }
  }
}
