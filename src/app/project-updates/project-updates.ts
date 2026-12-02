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
  ProjectUpdatesService,
  type ProjectUpdate,
  type UpdateRefs,
} from '../data/project-updates.service';
import { RequestDetailNav } from '../request-detail/request-detail-nav';
import { ProjectBadge } from '../shared/project-badge';
import { SourceRef } from '../shared/source-ref';
import { StatusLabel } from '../shared/status-label';
import { changedBy } from '../task-detail/task-detail.model';
import { TaskDetailNav } from '../task-detail/task-detail-nav';
import { ProjectUpdatesNav } from './project-updates-nav';
import { summarize, type UpdateSummary } from './project-updates.model';
import { TranslatePipe, locale, plural, t } from '../i18n/i18n';

type LoadState = 'loading' | 'ready' | 'error';

const dayFormat = () => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' });
const timeFormat = () => new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' });

/**
 * The popup «Aggiornamenti del progetto» (issue #115, canvas «Aggiornamenti dei progetti»),
 * over any page when the address has `?aggiornamenti=<project id>`. On the left the last
 * updates of the Claude accounts; on the right what the chosen one did: the new requests, then
 * each task with its reference and what changed, then the rest. Titles open the task detail or
 * the request popup. Read only.
 */
@Component({
  selector: 'app-project-updates',
  imports: [TranslatePipe, LucideX, ProjectBadge, SourceRef, StatusLabel],
  templateUrl: './project-updates.html',
  styleUrl: './project-updates.css',
})
export class ProjectUpdatesPopup {
  private readonly nav = inject(ProjectUpdatesNav);
  private readonly taskNav = inject(TaskDetailNav);
  private readonly requestNav = inject(RequestDetailNav);
  private readonly service = inject(ProjectUpdatesService);
  private readonly projects = inject(ProjectService);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly state = signal<LoadState>('loading');
  protected readonly project = signal<ProjectLink | null>(null);
  protected readonly updates = signal<ProjectUpdate[]>([]);
  protected readonly selected = signal<ProjectUpdate | null>(null);
  protected readonly detailState = signal<LoadState>('loading');
  protected readonly summary = signal<UpdateSummary | null>(null);
  protected readonly refs = signal<UpdateRefs>({ tasks: new Map(), requests: new Map() });
  protected readonly copied = signal(false);

  protected readonly projectColor = projectColor;
  protected readonly changedBy = changedBy;

  /** «Oggi, 16:12–16:36 · Claude lavoro». */
  protected readonly heading = computed(() => {
    const u = this.selected();
    return u ? `${this.when(u)} · ${changedBy(u.source)}` : '';
  });

  private seq = 0;

  constructor() {
    effect(() => {
      const id = this.nav.projectId();
      untracked(() => (id === null ? this.hide() : this.show(id)));
    });
  }

  private show(projectId: string): void {
    const dialog = this.dialog().nativeElement;
    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', ''); // jsdom in tests
      }
    }
    void this.load(projectId);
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

  protected async load(projectId: string): Promise<void> {
    const seq = ++this.seq;
    this.state.set('loading');
    this.copied.set(false);
    try {
      const [updates, projects] = await Promise.all([
        this.service.list(projectId),
        this.projects.list().catch(() => [] as ProjectLink[]),
      ]);
      if (seq !== this.seq) {
        return;
      }
      this.project.set(projects.find((p) => p.id === projectId) ?? null);
      this.updates.set(updates);
      this.state.set('ready');
      if (updates.length > 0) {
        void this.choose(updates[0]);
      } else {
        this.selected.set(null);
        this.summary.set(null);
      }
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      if (seq === this.seq) {
        this.state.set('error');
      }
    }
  }

  protected async choose(update: ProjectUpdate): Promise<void> {
    const seq = this.seq;
    this.selected.set(update);
    this.detailState.set('loading');
    try {
      const { rows, refs } = await this.service.detail(update);
      if (seq !== this.seq || this.selected() !== update) {
        return;
      }
      this.refs.set(refs);
      this.summary.set(summarize(rows));
      this.detailState.set('ready');
    } catch {
      if (this.selected() === update) {
        this.detailState.set('error');
      }
    }
  }

  protected retry(): void {
    const id = this.nav.projectId();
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

  protected openTask(id: string, event: Event): void {
    this.taskNav.open(id, event.currentTarget as HTMLElement);
  }

  protected openRequest(id: string, event: Event): void {
    this.requestNav.open(id, event.currentTarget as HTMLElement);
  }

  protected async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(window.location.href);
      this.copied.set(true);
    } catch {
      this.copied.set(false);
    }
  }

  /** «Oggi, 16:12–16:36», «Ieri, 18:02», «30 nov, 11:15–12:00». */
  protected when(update: ProjectUpdate): string {
    const start = new Date(update.startedAt);
    const end = new Date(update.endedAt);
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
    const day = same(end, today)
      ? t('Oggi')
      : same(end, yesterday)
        ? t('Ieri')
        : dayFormat().format(end);
    const from = timeFormat().format(start);
    const to = timeFormat().format(end);
    return from === to ? `${day}, ${to}` : `${day}, ${from}–${to}`;
  }

  /** «22 modifiche», with what they are when there is something to say. */
  protected counts(update: ProjectUpdate): string {
    const parts = [
      update.requestsCreated > 0
        ? plural(update.requestsCreated, '1 richiesta nuova', '{n} richieste nuove')
        : null,
      update.tasksCreated > 0
        ? plural(update.tasksCreated, '1 task nuovo', '{n} task nuovi')
        : null,
      update.statusChanges > 0
        ? plural(update.statusChanges, '1 cambio di stato', '{n} cambi di stato')
        : null,
      update.waitsAndBlocks > 0
        ? plural(update.waitsAndBlocks, '1 attesa o blocco', '{n} attese o blocchi')
        : null,
    ].filter((p): p is string => p !== null);
    return parts.length > 0
      ? parts.join(' · ')
      : plural(update.changes, '1 modifica', '{n} modifiche');
  }

  protected short(update: ProjectUpdate): string {
    return plural(update.changes, '1 modifica', '{n} modifiche');
  }
}
