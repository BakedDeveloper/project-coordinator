import { computed, inject, type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

/**
 * The request filter of Lavoro (issue #134): only the tasks of one request. It lives in the
 * address, not in the saved filters, so a link shows the same tasks and the stored
 * `task_filters` (checked by the database) stay as they are.
 */
export const REQUEST_FILTER_PARAM = 'filtro-richiesta';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The request chosen in the address, or null. Call it in an injection context. */
export function injectRequestFilter(): Signal<string | null> {
  const params = toSignal(inject(ActivatedRoute).queryParamMap, { requireSync: true });
  return computed(() => {
    const value = params().get(REQUEST_FILTER_PARAM);
    return value !== null && UUID.test(value) ? value : null;
  });
}

/** Whether a task passes the request filter: every task when none is chosen. */
export function matchesRequest(task: { requestId: string | null }, requestId: string | null) {
  return requestId === null || task.requestId === requestId;
}

/** Sets or clears the request filter on the page in view, keeping the rest of the address. */
export function setRequestFilter(router: Router, requestId: string | null): Promise<boolean> {
  return router.navigate([], {
    queryParams: { [REQUEST_FILTER_PARAM]: requestId },
    queryParamsHandling: 'merge',
  });
}
