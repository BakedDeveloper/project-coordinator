import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { LucideX } from '@lucide/angular';

import { projectColor } from '../all-projects/all-projects.model';
import { ProjectService, type ProjectLink } from '../data/project.service';
import {
  RequestsService,
  type RequestDetail,
  type RequestSummary,
  type RequestTask,
} from '../data/requests.service';
import { doneLabel, GROUP_LABELS } from '../project/requests.model';
import { ProgressBar } from '../shared/progress-bar';
import { ProjectBadge } from '../shared/project-badge';
import { CHANNEL_LABELS } from '../shared/source-labels';
import { SourceRef } from '../shared/source-ref';
import { TaskDetailNav } from '../task-detail/task-detail-nav';
import { RequestDetailNav } from './request-detail-nav';
import { TranslatePipe, locale } from '../i18n/i18n';

type LoadState = 'loading' | 'ready' | 'error';

interface Loaded {
  summary: RequestSummary;
  detail: RequestDetail;
  project: ProjectLink | null;
}

const longDate = () =>
  new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * The request popup (issue #110, canvas board «Popup della richiesta»), over any page when the
 * address has `?richiesta=<id>`. On the left the source word for word and every task of the
 * request, numbered, each opening the task detail; on the right the progress, who asked, how,
 * when, the sections touched and the note. Read only: the accounts write the requests.
 */
@Component({
  selector: 'app-request-detail',
  imports: [TranslatePipe, LucideX, ProgressBar, ProjectBadge, SourceRef],
  templateUrl: './request-detail.html',
  styleUrl: './request-detail.css',
})
export class RequestDetailPopup {
  private readonly nav = inject(RequestDetailNav);
  private readonly taskNav = inject(TaskDetailNav);
  private readonly requests = inject(RequestsService);
  private readonly projects = inject(ProjectService);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly state = signal<LoadState>('loading');
  protected readonly loaded = signal<Loaded | null>(null);
  protected readonly copied = signal(false);

  protected readonly groupLabels = GROUP_LABELS;
  protected readonly projectColor = projectColor;

  protected readonly done = computed(() => {
    const l = this.loaded();
    return l ? doneLabel(l.summary.counts) : '';
  });
  protected readonly when = computed(() => {
    const date = this.loaded()?.summary.date;
    if (!date) {
      return null;
    }
    const [y, m, d] = date.split('-').map(Number);
    return longDate().format(new Date(y, m - 1, d));
  });
  protected readonly channel = computed(() => {
    const channel = this.loaded()?.summary.channel;
    return channel ? CHANNEL_LABELS[channel] : null;
  });
  protected readonly sections = computed(() => {
    const names = (this.loaded()?.detail.tasks ?? []).flatMap((t) =>
      t.sectionName ? [t.sectionName] : [],
    );
    return [...new Set(names)].join(', ');
  });
  /** The tasks in the order of their number; those without one last. */
  protected readonly tasks = computed(() =>
    [...(this.loaded()?.detail.tasks ?? [])].sort(
      (a, b) => (a.position ?? Infinity) - (b.position ?? Infinity),
    ),
  );

  private requestSeq = 0;

  constructor() {
    effect(() => {
      const id = this.nav.requestId();
      untracked(() => (id === null ? this.hide() : this.show(id)));
    });
  }

  private show(id: string): void {
    const dialog = this.dialog().nativeElement;
    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', ''); // jsdom in tests
      }
    }
    void this.load(id);
  }

  private hide(): void {
    const dialog = this.dialog().nativeElement;
    if (dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
        this.closed();
      }
    }
  }

  protected async load(id: string): Promise<void> {
    const seq = ++this.requestSeq;
    this.state.set('loading');
    this.copied.set(false);
    try {
      const [summaries, detail, projects] = await Promise.all([
        this.requests.summaries([id]),
        this.requests.detail(id),
        this.projects.list().catch(() => [] as ProjectLink[]),
      ]);
      const summary = summaries.get(id);
      if (seq !== this.requestSeq) {
        return;
      }
      if (!summary) {
        this.state.set('error');
        return;
      }
      this.loaded.set({
        summary,
        detail,
        project: projects.find((p) => p.id === summary.projectId) ?? null,
      });
      this.state.set('ready');
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      if (seq === this.requestSeq) {
        this.state.set('error');
      }
    }
  }

  protected retry(): void {
    const id = this.nav.requestId();
    if (id !== null) {
      void this.load(id);
    }
  }

  /** Esc, Chiudi or the address: the popup is closed. */
  protected closed(): void {
    this.nav.close();
    this.nav.restoreFocus();
  }

  protected close(): void {
    this.hide();
  }

  protected openTask(task: RequestTask, event: Event): void {
    this.taskNav.open(task.id, event.currentTarget as HTMLElement);
  }

  protected async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(window.location.href);
      this.copied.set(true);
    } catch {
      this.copied.set(false);
    }
  }
}
