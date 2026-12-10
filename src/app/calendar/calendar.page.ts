import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { LucideChevronLeft, LucideChevronRight, LucideChevronDown } from '@lucide/angular';

import { projectColor } from '../all-projects/all-projects.model';
import { isTyping } from '../board/history.model';
import { CalendarService, type CalendarItem } from '../data/calendar.service';
import { sourcePeople } from '../filters/filter.model';
import { FiltersStore } from '../filters/filters.store';
import { injectRequestFilter } from '../filters/request-filter';
import { TaskFiltersBar, type FilterProject } from '../filters/task-filters';
import { CLOCK } from '../shared/clock';
import { afterDetailChanges } from '../task-detail/task-detail-nav';
import { CalendarChip } from './calendar-chip';
import {
  weekdayNames,
  addDays,
  addMonths,
  byDay,
  calendarMatches,
  dayLong,
  dayShort,
  iso,
  isSameMonth,
  monthWeeks,
  projectsInView,
  viewRange,
  viewTitle,
  weekDays,
  type CalendarView,
} from './calendar.model';
import { TranslatePipe, TranslatePluralPipe } from '../i18n/i18n';

type LoadState = 'loading' | 'ready' | 'error';

/** More than these in a day of the month: "+N altri" opens the week of that day. */
const SHOWN_PER_DAY = 3;

/**
 * The Calendario page (issue #71, sketches on the canvas page "Calendario"): every due date of
 * the open tasks, the checkpoints and the questions to ask, by month or by week, and as a list
 * by day on a phone. Each item names its project; a click opens the task detail (#106). The
 * view and the day are in the address (`?vista=settimana&giorno=2026-12-02`). ← and → move,
 * T goes back to today.
 *
 * The shared filters and the request filter of Lavoro apply (issue #134), as on the board.
 */
@Component({
  selector: 'app-calendar-page',
  imports: [
    TranslatePluralPipe,
    TranslatePipe,
    CalendarChip,
    LucideChevronLeft,
    LucideChevronRight,
    LucideChevronDown,
    TaskFiltersBar,
  ],
  templateUrl: './calendar.page.html',
  styleUrl: './calendar.page.css',
  host: { '(document:keydown)': 'keydown($event)' },
})
export class CalendarPage {
  private readonly calendar = inject(CalendarService);
  private readonly clock = inject(CLOCK);
  private readonly router = inject(Router);
  private readonly filtersStore = inject(FiltersStore);
  private readonly requestFilter = injectRequestFilter();
  private readonly params = toSignal(inject(ActivatedRoute).queryParamMap, {
    requireSync: true,
  });

  /** Inside Lavoro (issue #134): the page title is Lavoro's. */
  readonly embedded = input(false);

  protected readonly today = signal(iso(this.clock()));
  protected readonly view = computed<CalendarView>(() =>
    this.params().get('vista') === 'settimana' ? 'settimana' : 'mese',
  );
  protected readonly day = computed(() => {
    const value = this.params().get('giorno');
    return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : this.today();
  });

  protected readonly state = signal<LoadState>('loading');
  private readonly allItems = signal<CalendarItem[]>([]);
  private readonly allLate = signal<CalendarItem[]>([]);
  /** The time the filters compare with: the last load. */
  private readonly now = signal(this.clock());
  private readonly items = computed(() => this.allItems().filter((i) => this.passes(i)));
  /** Everything due before today and still open, within the filters: "N in ritardo". */
  protected readonly late = computed(() => this.allLate().filter((i) => this.passes(i)));
  protected readonly projectsOpen = signal(false);

  protected readonly weekdays = weekdayNames;
  protected readonly projectColor = projectColor;
  protected readonly title = computed(() => viewTitle(this.view(), this.day()));
  private readonly days = computed(() => byDay(this.items()));
  protected readonly projects = computed(() => projectsInView(this.items()));

  /** The projects with something in view or late, for the filters. */
  protected readonly filterProjects = computed<FilterProject[]>(() => {
    const byId = new Map<string, FilterProject>();
    for (const i of [...this.allItems(), ...this.allLate()]) {
      byId.set(i.projectId, {
        id: i.projectId,
        name: i.projectName,
        color: i.color,
        scope: i.projectScope ?? 'work',
      });
    }
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'it'));
  });
  private readonly allTasks = computed(() =>
    [...this.allItems(), ...this.allLate()].flatMap((i) => (i.task ? [i.task] : [])),
  );
  protected readonly people = computed(() => sourcePeople(this.allTasks()));
  protected readonly requestIds = computed(() => [
    ...new Set(this.allTasks().flatMap((t) => (t.requestId ? [t.requestId] : []))),
  ]);
  protected readonly matchCount = computed(
    () => this.items().filter((i) => i.task !== null).length,
  );

  protected readonly weeks = computed(() =>
    monthWeeks(this.day()).map((week) => week.map((d) => this.cell(d))),
  );
  protected readonly week = computed(() => weekDays(this.day()).map((d) => this.cell(d)));

  /** The phone list: the days of the view with something, from today on. */
  protected readonly list = computed(() =>
    [...this.days().entries()]
      .filter(([d]) => d >= this.today())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([d, items]) => ({ date: d, label: this.listLabel(d), items })),
  );

  constructor() {
    void this.filtersStore.load();
    effect(() => {
      const range = viewRange(this.view(), this.day());
      untracked(() => void this.load(range.from, range.to));
    });
    afterDetailChanges(() => {
      const range = viewRange(this.view(), this.day());
      void this.load(range.from, range.to, true);
    });
  }

  protected async load(from: string, to: string, quiet = false): Promise<void> {
    if (!quiet) {
      this.state.set('loading');
    }
    this.today.set(iso(this.clock()));
    try {
      const [items, late] = await Promise.all([
        this.calendar.load(from, to),
        this.calendar.load(null, addDays(this.today(), -1)),
      ]);
      this.allItems.set(items);
      this.allLate.set(late);
      this.now.set(this.clock());
      this.state.set('ready');
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      this.state.set('error');
    }
  }

  protected retry(): void {
    const range = viewRange(this.view(), this.day());
    void this.load(range.from, range.to);
  }

  private passes(item: CalendarItem): boolean {
    return calendarMatches(item, this.filtersStore.filters(), this.requestFilter(), this.now());
  }

  private cell(date: string) {
    const items = this.days().get(date) ?? [];
    return {
      date,
      number: Number(date.slice(8)),
      label: dayShort(date),
      long: dayLong(date),
      today: date === this.today(),
      outside: this.view() === 'mese' && !isSameMonth(date, this.day()),
      items,
      shown: items.slice(0, SHOWN_PER_DAY),
      more: Math.max(0, items.length - SHOWN_PER_DAY),
    };
  }

  private listLabel(date: string): string {
    return date === this.today() ? `Oggi · ${dayLong(date)}` : dayLong(date);
  }

  // Moving --------------------------------------------------------------------------

  protected go(params: { vista?: CalendarView; giorno?: string }): void {
    void this.router.navigate([], {
      queryParams: { vista: params.vista ?? this.view(), giorno: params.giorno ?? this.day() },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected step(direction: -1 | 1): void {
    const next =
      this.view() === 'mese'
        ? addMonths(this.day(), direction)
        : addDays(this.day(), 7 * direction);
    this.go({ giorno: next });
  }

  protected toToday(): void {
    this.go({ giorno: this.today() });
  }

  /** "+N altri": the week of that day, with every title. */
  protected openWeek(date: string): void {
    this.go({ vista: 'settimana', giorno: date });
  }

  protected keydown(event: KeyboardEvent): void {
    if (
      event.defaultPrevented ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      isTyping(event.target) ||
      document.querySelector('dialog[open]') !== null
    ) {
      return;
    }
    if (event.key === 'ArrowLeft') {
      this.step(-1);
    } else if (event.key === 'ArrowRight') {
      this.step(1);
    } else if (event.key === 't' || event.key === 'T') {
      this.toToday();
    } else {
      return;
    }
    event.preventDefault();
  }
}
