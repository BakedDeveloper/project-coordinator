import { Component, ElementRef, computed, inject, input, signal, viewChild } from '@angular/core';
import { LucideListFilter, LucideX } from '@lucide/angular';

import { projectColor } from '../all-projects/all-projects.model';
import type { ProjectScope } from '../data/priorities.service';
import { SOURCE_CHANNELS, type SourceChannel } from '../data/request-source';
import {
  DUE_FILTERS,
  NO_FILTERS,
  TASK_SIGNALS,
  type DueFilter,
  type TaskFilters,
  type TaskSignal,
} from '../data/task-filters';
import { CHANNEL_LABELS } from '../shared/source-labels';
import {
  DUE_LABELS,
  SCOPE_LABELS,
  SIGNAL_LABELS,
  filterChips,
  samePerson,
  toggled,
  withField,
  withoutChip,
  withoutProjectFilters,
  type ChipKey,
} from './filter.model';
import { FiltersStore } from './filters.store';
import { TranslatePipe, TranslatePluralPipe } from '../i18n/i18n';

/** A project the panel offers. */
export interface FilterProject {
  id: string;
  name: string;
  color: string | null;
  scope: ProjectScope;
}

type SectionKey = 'projects' | 'scope' | 'due' | 'source' | 'signals';

/**
 * The "Filtri" button, the active filters as removable chips, and the panel (sketch A of
 * issue #69). The filters live in FiltersStore, shared by every view, and are saved there.
 * On a project board the project and scope filters are hidden and do not apply.
 */
@Component({
  selector: 'app-task-filters',
  imports: [TranslatePluralPipe, TranslatePipe, LucideListFilter, LucideX],
  templateUrl: './task-filters.html',
  styleUrl: './task-filters.css',
})
export class TaskFiltersBar {
  protected readonly store = inject(FiltersStore);

  /** The projects to choose from, by name. */
  readonly projects = input<FilterProject[]>([]);
  /** The people written on the tasks' sources. */
  readonly people = input<string[]>([]);
  /** Off on a project board: the project is already chosen. */
  readonly showProjects = input(true);
  /** How many tasks the filters leave, for "Mostra N task". */
  readonly matchCount = input(0);

  protected readonly scopes: readonly ProjectScope[] = ['work', 'personal'];
  protected readonly scopeLabels = SCOPE_LABELS;
  protected readonly dues = DUE_FILTERS;
  protected readonly dueLabels = DUE_LABELS;
  protected readonly channels = SOURCE_CHANNELS;
  protected readonly channelLabels = CHANNEL_LABELS;
  protected readonly signals = TASK_SIGNALS;
  protected readonly signalLabels = SIGNAL_LABELS;

  /** The filters that apply here. */
  protected readonly filters = computed(() => {
    const filters = this.store.filters();
    return this.showProjects() ? filters : withoutProjectFilters(filters);
  });

  private readonly projectNames = computed(
    () => new Map(this.projects().map((p) => [p.id, p.name])),
  );
  protected readonly chips = computed(() =>
    filterChips(this.filters(), this.projectNames(), this.showProjects()),
  );

  protected readonly open = signal(false);
  /** The sections open when the panel opens: all of them, only the first on a phone. */
  protected readonly openSections = signal<ReadonlySet<SectionKey>>(new Set());

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');

  protected openPanel(): void {
    const all: SectionKey[] = this.showProjects()
      ? ['projects', 'scope', 'due', 'source', 'signals']
      : ['due', 'source', 'signals'];
    this.openSections.set(new Set(isPhone() ? all.slice(0, 1) : all));
    this.open.set(true);
    const dialog = this.dialog().nativeElement;
    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else {
      // jsdom in tests has no showModal.
      dialog.setAttribute('open', '');
    }
  }

  protected closePanel(): void {
    const dialog = this.dialog().nativeElement;
    if (typeof dialog.close === 'function') {
      dialog.close(); // fires close, which calls closed()
    } else {
      dialog.removeAttribute('open');
      this.closed();
    }
  }

  protected closed(): void {
    this.open.set(false);
    this.trigger().nativeElement.focus();
  }

  protected isProjectChosen(id: string): boolean {
    return this.filters().projects?.includes(id) ?? false;
  }

  protected tileColor(project: FilterProject): string {
    return projectColor(project.id, project.color);
  }

  protected toggleProject(id: string): void {
    this.update('projects', toggled(this.filters().projects, id));
  }

  protected chooseScope(scope: ProjectScope | undefined): void {
    this.update('scope', scope);
  }

  /** The chosen due filter again turns it off. */
  protected chooseDue(due: DueFilter): void {
    this.update('due', this.filters().due === due ? undefined : due);
  }

  protected isPersonChosen(person: string): boolean {
    return this.filters().people?.some((p) => samePerson(p) === samePerson(person)) ?? false;
  }

  /** People and channels exclude "Senza fonte", and the other way round. */
  protected togglePerson(person: string): void {
    const current = this.filters().people ?? [];
    const chosen = current.find((p) => samePerson(p) === samePerson(person));
    const people = chosen ? current.filter((p) => p !== chosen) : [...current, person];
    this.store.set(
      withField(
        withField(this.store.filters(), 'noSource', undefined),
        'people',
        people.length > 0 ? people : undefined,
      ),
    );
  }

  protected isChannelChosen(channel: SourceChannel): boolean {
    return this.filters().channels?.includes(channel) ?? false;
  }

  protected toggleChannel(channel: SourceChannel): void {
    this.store.set(
      withField(
        withField(this.store.filters(), 'noSource', undefined),
        'channels',
        toggled(this.filters().channels, channel),
      ),
    );
  }

  protected toggleNoSource(): void {
    if (this.filters().noSource) {
      this.update('noSource', undefined);
      return;
    }
    const rest = withField(
      withField(this.store.filters(), 'people', undefined),
      'channels',
      undefined,
    );
    this.store.set({ ...rest, noSource: true });
  }

  protected isSignalChosen(signal: TaskSignal): boolean {
    return this.filters().signals?.includes(signal) ?? false;
  }

  protected toggleSignal(signal: TaskSignal): void {
    this.update('signals', toggled(this.filters().signals, signal));
  }

  protected remove(key: ChipKey): void {
    this.store.set(withoutChip(this.store.filters(), key));
  }

  /** Clears the filters that apply here; on a project board the project ones stay. */
  protected clear(): void {
    const { projects, scope } = this.store.filters();
    this.store.set(
      this.showProjects()
        ? NO_FILTERS
        : withField(withField(NO_FILTERS, 'projects', projects), 'scope', scope),
    );
  }

  private update<K extends keyof TaskFilters>(key: K, value: TaskFilters[K] | undefined): void {
    this.store.set(withField(this.store.filters(), key, value));
  }
}

function isPhone(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(max-width: 39.99rem)').matches;
}
