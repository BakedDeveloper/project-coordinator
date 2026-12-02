import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';

/**
 * The address of the request popup (issue #110): `?richiesta=<id>` on the current page opens
 * it over the page, from anywhere in the app, like `?task=` for a task (#106). A task opened
 * from the popup adds `?task=` on top: closing the task comes back to the request.
 */
@Injectable({ providedIn: 'root' })
export class RequestDetailNav {
  private readonly router = inject(Router);
  private readonly location = inject(Location);

  /** The request in the address, or null. */
  readonly requestId = toSignal(
    inject(ActivatedRoute).queryParamMap.pipe(map((params) => params.get('richiesta'))),
    { initialValue: null },
  );

  /** The element that opened the popup: the focus goes back to it on closing. */
  private trigger: HTMLElement | null = null;
  /** The app added `?richiesta=` itself: closing goes back instead of adding a step. */
  private pushed = false;

  open(requestId: string, trigger?: HTMLElement | null): void {
    if (trigger !== undefined) {
      this.trigger = trigger;
    }
    const replace = this.requestId() !== null;
    this.pushed = this.pushed || !replace;
    void this.router.navigate([], {
      queryParams: { richiesta: requestId, task: null },
      queryParamsHandling: 'merge',
      replaceUrl: replace,
    });
  }

  close(): void {
    if (this.requestId() === null) {
      this.pushed = false;
      return;
    }
    if (this.pushed) {
      this.pushed = false;
      this.location.back();
    } else {
      void this.router.navigate([], {
        queryParams: { richiesta: null },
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
