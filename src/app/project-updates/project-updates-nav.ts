import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';

/**
 * The address of the popup «Aggiornamenti del progetto» (issue #115): `?aggiornamenti=<project
 * id>` on the current page opens it over the page, like `?task=` for a task (#106). A task or a
 * request opened from the popup goes on top of it: closing that comes back to the updates.
 */
@Injectable({ providedIn: 'root' })
export class ProjectUpdatesNav {
  private readonly router = inject(Router);
  private readonly location = inject(Location);

  /** The project in the address, or null. */
  readonly projectId = toSignal(
    inject(ActivatedRoute).queryParamMap.pipe(map((params) => params.get('aggiornamenti'))),
    { initialValue: null },
  );

  /** The element that opened the popup: the focus goes back to it on closing. */
  private trigger: HTMLElement | null = null;
  /** The app added `?aggiornamenti=` itself: closing goes back instead of adding a step. */
  private pushed = false;

  open(projectId: string, trigger?: HTMLElement | null): void {
    if (trigger !== undefined) {
      this.trigger = trigger;
    }
    const replace = this.projectId() !== null;
    this.pushed = this.pushed || !replace;
    void this.router.navigate([], {
      queryParams: { aggiornamenti: projectId, task: null },
      queryParamsHandling: 'merge',
      replaceUrl: replace,
    });
  }

  close(): void {
    if (this.projectId() === null) {
      this.pushed = false;
      return;
    }
    if (this.pushed) {
      this.pushed = false;
      this.location.back();
    } else {
      void this.router.navigate([], {
        queryParams: { aggiornamenti: null },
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
}
