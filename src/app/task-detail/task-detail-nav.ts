import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';

/**
 * What a board offers the detail of one of its cards (issue #106): Su, Giù and "Torna
 * automatico" of the order by hand. Other pages offer nothing: the popup leaves those out.
 */
export interface BoardDetailContext {
  /** The order controls for this task, or null when it is not in a column with a priority. */
  place(taskId: string): { canUp: boolean; canDown: boolean; manual: boolean } | null;
  reorder(taskId: string, direction: 'up' | 'down'): void;
  resetRank(taskId: string): void;
}

/**
 * The address of the task detail (issue #106): `?task=<id>` on the current page opens the popup
 * over it, from anywhere in the app. Opening adds the parameter; closing removes it (going back
 * when the app added it, so Back and "Chiudi" do the same). After a change made in the popup,
 * `revision` goes up: the page underneath loads again.
 */
@Injectable({ providedIn: 'root' })
export class TaskDetailNav {
  private readonly router = inject(Router);
  private readonly location = inject(Location);

  /** The task in the address, or null. */
  readonly taskId = toSignal(
    inject(ActivatedRoute).queryParamMap.pipe(map((params) => params.get('task'))),
    { initialValue: null },
  );

  /** Goes up after each change made from the popup: the pages load again. */
  readonly revision = signal(0);

  /** The board on screen, if any: Su and Giù come from it. */
  readonly board = signal<BoardDetailContext | null>(null);

  /** The element that opened the popup: the focus goes back to it on closing. */
  private trigger: HTMLElement | null = null;
  /** The app added `?task=` itself: closing goes back instead of adding a step. */
  private pushed = false;

  open(taskId: string, trigger?: HTMLElement | null): void {
    if (trigger !== undefined) {
      this.trigger = trigger;
    }
    // From one task to another (Stessa richiesta) the address is replaced: Back closes.
    const replace = this.taskId() !== null;
    this.pushed = this.pushed || !replace;
    void this.router.navigate([], {
      queryParams: { task: taskId },
      queryParamsHandling: 'merge',
      replaceUrl: replace,
    });
  }

  close(): void {
    if (this.taskId() === null) {
      // Back already took `?task=` away: nothing left to go back from.
      this.pushed = false;
      return;
    }
    if (this.pushed) {
      this.pushed = false;
      this.location.back();
    } else {
      void this.router.navigate([], {
        queryParams: { task: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }

  /** The popup closed: the focus goes back where Simone was. */
  restoreFocus(): void {
    if (this.trigger?.isConnected) {
      this.trigger.focus();
    }
    this.trigger = null;
  }

  /** A change was made from the popup. */
  changed(): void {
    this.revision.update((r) => r + 1);
  }
}

/**
 * Calls `reload` after each change made from the detail popup (issue #106), so the page
 * underneath shows it. To call in a constructor.
 */
export function afterDetailChanges(reload: () => void): void {
  const nav = inject(TaskDetailNav);
  let seen = untracked(() => nav.revision());
  effect(() => {
    const revision = nav.revision();
    if (revision !== seen) {
      seen = revision;
      untracked(reload);
    }
  });
}
