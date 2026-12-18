import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { LucideArrowRight, LucideDiamond, LucideMessageCircle } from '@lucide/angular';

import { formatShortDate } from '../all-projects/all-projects.model';
import {
  OverviewService,
  type DoneGroup,
  type LevelTexts,
  type Overview,
} from '../data/overview.service';
import {
  OVERVIEW_LEVELS,
  PreferencesService,
  type OverviewLevel,
} from '../data/preferences.service';
import type { Checkpoint } from '../data/project.service';
import { RequestsService, type RequestSummary } from '../data/requests.service';
import { SectionsService } from '../data/sections.service';
import { RequestDetailNav } from '../request-detail/request-detail-nav';
import { OriginMark, kindLabel } from '../shared/origin-mark';
import { SourceRef } from '../shared/source-ref';
import { StatusCounters } from '../shared/status-counters';
import { afterDetailChanges } from '../task-detail/task-detail-nav';
import { TranslatePipe, TranslatePluralPipe, labels, t } from '../i18n/i18n';

type LoadState = 'loading' | 'ready' | 'error';

export const LEVEL_LABELS: Readonly<Record<OverviewLevel, string>> = labels({
  call: 'Per la call',
  simple: 'Semplice',
  tech: 'Tecnico',
});

/** The heading of «what the project is about», by level. */
const ABOUT_LABELS: Readonly<Record<OverviewLevel, string>> = labels({
  call: 'In una frase',
  simple: 'Di cosa parla',
  tech: 'Contesto tecnico',
});

/** A text in the chosen level, or why it is missing and where else it is written. */
export interface LevelText {
  text: string | null;
  /** Another level with a text, when the chosen one has none. */
  elsewhere: OverviewLevel | null;
}

export function inLevel(texts: LevelTexts, level: OverviewLevel): LevelText {
  const text = texts[level]?.trim() || null;
  if (text !== null) {
    return { text, elsewhere: null };
  }
  const order: OverviewLevel[] = ['simple', 'tech', 'call'];
  return { text: null, elsewhere: order.find((l) => !!texts[l]?.trim()) ?? null };
}

/**
 * The Panoramica of a project (issue #142, canvas boards A2 and A3, variant A): on the left
 * what to read (what it is about, what was done, the open requests, our own work); on the
 * right what to look at (where we are, what we are waiting for, the sentence for the call).
 * Requested and ours are kept apart everywhere. The texts are the accounts'; the reading level
 * is remembered in the preferences.
 */
@Component({
  selector: 'app-project-overview',
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    TranslatePluralPipe,
    OriginMark,
    SourceRef,
    StatusCounters,
    LucideArrowRight,
    LucideDiamond,
    LucideMessageCircle,
  ],
  templateUrl: './project-overview.html',
  styleUrl: './project-overview.css',
})
export class ProjectOverview {
  private readonly service = inject(OverviewService);
  private readonly preferences = inject(PreferencesService);
  private readonly requestsService = inject(RequestsService);
  private readonly sections = inject(SectionsService);
  protected readonly nav = inject(RequestDetailNav);

  readonly projectId = input.required<string>();
  /** The open checkpoints of the project, for «Prossimo checkpoint». */
  readonly checkpoints = input<readonly Checkpoint[]>([]);
  /** Today, `YYYY-MM-DD`. */
  readonly today = input.required<string>();

  protected readonly levels = OVERVIEW_LEVELS;
  protected readonly levelLabels = LEVEL_LABELS;
  protected readonly level = signal<OverviewLevel>('simple');

  protected readonly state = signal<LoadState>('loading');
  protected readonly overview = signal<Overview | null>(null);
  private readonly requestList = signal<RequestSummary[]>([]);
  /** How many of our tasks each request has: «+1 nostro». */
  private readonly oursByRequest = signal<ReadonlyMap<string, number>>(new Map());
  protected readonly copied = signal(false);

  protected readonly aboutLabel = computed(() => ABOUT_LABELS[this.level()]);
  protected readonly about = computed(() => {
    const o = this.overview();
    return o ? inLevel(o.texts.about, this.level()) : null;
  });
  protected readonly done = computed(() =>
    (this.overview()?.done ?? []).map((d) => ({ ...d, shown: inLevel(d.texts, this.level()) })),
  );
  protected readonly openRequests = computed(() =>
    this.requestList()
      .filter((r) => r.counts.total > r.counts.done)
      .map((r) => ({ ...r, ours: this.oursByRequest().get(r.id) ?? 0 })),
  );
  protected readonly split = computed(() => this.overview()?.split ?? null);
  protected readonly total = computed(() => {
    const s = this.split();
    return s ? s.requested.total + s.ours.total : 0;
  });
  protected readonly nextCheckpoint = computed(() => {
    const list = [...this.checkpoints()].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    return list.find((c) => c.dueDate >= this.today()) ?? list[0] ?? null;
  });

  constructor() {
    void this.preferences.loadOverviewLevel().then(
      (level) => {
        if (level) {
          this.level.set(level);
        }
      },
      // Without preferences the texts show in «Semplice».
      () => undefined,
    );
    effect(() => {
      void this.load(this.projectId());
    });
    afterDetailChanges(() => void this.load(this.projectId(), false));
  }

  protected choose(level: OverviewLevel): void {
    this.level.set(level);
    // The choice stays for this visit even when it cannot be saved.
    this.preferences.saveOverviewLevel(level).catch(() => undefined);
  }

  protected async load(projectId = this.projectId(), showLoading = true): Promise<void> {
    if (showLoading) {
      this.state.set('loading');
    }
    try {
      const [overview, requests] = await Promise.all([
        this.service.load(projectId),
        this.requestsService.listForProject(projectId),
      ]);
      if (projectId !== this.projectId()) {
        return;
      }
      this.overview.set(overview);
      this.requestList.set(requests);
      this.state.set('ready');
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      if (projectId === this.projectId() && showLoading) {
        this.state.set('error');
      }
      return;
    }
    try {
      const counts = new Map<string, number>();
      for (const task of await this.sections.tasks(projectId)) {
        if (task.requestId !== null && task.requested === false) {
          counts.set(task.requestId, (counts.get(task.requestId) ?? 0) + 1);
        }
      }
      if (projectId === this.projectId()) {
        this.oursByRequest.set(counts);
      }
    } catch {
      // The rows stay without «+1 nostro».
    }
  }

  protected openRequest(id: string, event: Event): void {
    this.nav.open(id, event.currentTarget as HTMLElement);
  }

  protected doneTitle(d: DoneGroup): string {
    return d.title?.trim() || kindLabel(d.kind);
  }

  protected levelName(level: OverviewLevel): string {
    return LEVEL_LABELS[level];
  }

  protected kindLabel(kind: string): string {
    return kindLabel(kind);
  }

  protected behindText(writtenAt: string | null): string {
    return writtenAt
      ? t('Scritto il {date}: i task sono cambiati dopo', {
          date: formatShortDate(writtenAt.slice(0, 10)),
        })
      : '';
  }

  protected shortDate(iso: string): string {
    return formatShortDate(iso);
  }

  protected async copyCallLine(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      // Without the clipboard the sentence stays on screen to copy by hand.
    }
  }
}
