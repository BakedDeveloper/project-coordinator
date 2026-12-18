import { Injectable, inject, signal } from '@angular/core';

import { PreferencesService } from '../data/preferences.service';
import { NO_FILTERS, type OriginFilter, type TaskFilters } from '../data/task-filters';
import { t } from '../i18n/i18n';

/**
 * The task filters chosen by Simone (issue #69), one set for Board, Tasks and Calendar.
 * The «Chiesti / Nostri» choice (issue #142) stays on this device.
 * Read once from the preferences; every change is saved. Saves run one after the other and
 * each writes the filters of that moment, so the last choice is the one that stays.
 */
const ORIGIN_KEY = 'coordinator.originFilter';

/** The «Chiesti / Nostri» filter of this device (issue #142); none when storage is blocked. */
function readOrigin(): OriginFilter | undefined {
  try {
    const value = localStorage.getItem(ORIGIN_KEY);
    return value === 'requested' || value === 'ours' ? value : undefined;
  } catch {
    return undefined;
  }
}

function writeOrigin(origin: OriginFilter | undefined): void {
  try {
    if (origin) {
      localStorage.setItem(ORIGIN_KEY, origin);
    } else {
      localStorage.removeItem(ORIGIN_KEY);
    }
  } catch {
    // Without storage the choice lasts until the page is reloaded.
  }
}

function withOrigin(filters: TaskFilters, origin: OriginFilter | undefined): TaskFilters {
  const rest = { ...filters };
  delete rest.origin;
  return origin ? { ...rest, origin } : rest;
}

@Injectable({ providedIn: 'root' })
export class FiltersStore {
  private readonly preferences = inject(PreferencesService);

  private readonly current = signal<TaskFilters>(withOrigin(NO_FILTERS, readOrigin()));
  readonly filters = this.current.asReadonly();
  /** A message when the last change could not be saved. */
  readonly error = signal<string | null>(null);

  private loading: Promise<void> | null = null;
  private saving: Promise<void> = Promise.resolve();
  /** Changed before the saved filters arrived: those are dropped. */
  private touched = false;

  /** Reads the saved filters, the first time only. Without them the board shows everything. */
  load(): Promise<void> {
    this.loading ??= this.preferences.loadTaskFilters().then(
      (saved) => {
        if (!this.touched) {
          this.current.set(withOrigin(saved, this.current().origin));
        }
      },
      () => undefined,
    );
    return this.loading;
  }

  set(filters: TaskFilters): void {
    this.touched = true;
    writeOrigin(filters.origin);
    this.current.set(filters);
    this.error.set(null);
    this.saving = this.saving.then(() =>
      this.preferences.saveTaskFilters(this.current()).then(
        () => undefined,
        () =>
          this.error.set(
            t('Non sono riuscito a salvare i filtri. Restano attivi fino alla prossima apertura.'),
          ),
      ),
    );
  }

  /** Waits for the saves started so far (tests). */
  settled(): Promise<void> {
    return this.saving;
  }
}
