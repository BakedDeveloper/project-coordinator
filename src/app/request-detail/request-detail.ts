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
import { LucideDiamond, LucideX } from '@lucide/angular';

import { formatShortDate, projectColor } from '../all-projects/all-projects.model';
import {
  ConversationService,
  QuestionsNotLinkedError,
  type Conversation,
} from '../data/conversation.service';
import { ProjectService, type ProjectLink } from '../data/project.service';
import {
  RequestsService,
  type RequestDetail,
  type RequestSummary,
  type RequestTask,
} from '../data/requests.service';
import { doneLabel, GROUP_LABELS } from '../project/requests.model';
import { GroupIcon } from '../shared/group-icon';
import { StatusCounters } from '../shared/status-counters';
import { ProjectBadge } from '../shared/project-badge';
import { CHANNEL_LABELS } from '../shared/source-labels';
import { SourceRef } from '../shared/source-ref';
import { OriginMark, kindLabel } from '../shared/origin-mark';
import { TaskDetailNav } from '../task-detail/task-detail-nav';
import { RequestDetailNav } from './request-detail-nav';
import { TranslatePipe, locale, t } from '../i18n/i18n';
import { byWhom, whenText } from '../task-detail/task-detail.model';
import { conversation, openByPerson, openCount, requestFreshness } from './conversation.model';
import { RequestConversation, type DraftMessage } from './request-conversation';
import { RequestOpen, type AskedEvent } from './request-open';

type LoadState = 'loading' | 'ready' | 'error';

/** The tabs of the request (issue #124, canvas «Conversazione della richiesta», C). */
export type RequestTab = 'open' | 'conversation' | 'tasks';

interface Loaded {
  summary: RequestSummary;
  detail: RequestDetail;
  project: ProjectLink | null;
}

const longDate = () =>
  new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * The request popup (issue #110, canvas board «Popup della richiesta»), over any page when the
 * address has `?richiesta=<id>`. Three tabs (issue #124): «Aperto», what is still to ask or
 * awaited from each person; «Conversazione», the text of the request and every communication
 * after it; «Task», the progress and every task of the request, each opening the task detail.
 * It opens on «Aperto» when something is open, otherwise on «Conversazione».
 */
@Component({
  selector: 'app-request-detail',
  imports: [
    TranslatePipe,
    LucideX,
    LucideDiamond,
    OriginMark,
    GroupIcon,
    StatusCounters,
    ProjectBadge,
    SourceRef,
    RequestOpen,
    RequestConversation,
  ],
  templateUrl: './request-detail.html',
  styleUrl: './request-detail.css',
})
export class RequestDetailPopup {
  private readonly nav = inject(RequestDetailNav);
  private readonly taskNav = inject(TaskDetailNav);
  private readonly requests = inject(RequestsService);
  private readonly conversations = inject(ConversationService);
  private readonly projects = inject(ProjectService);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly thread = viewChild(RequestConversation);

  protected readonly state = signal<LoadState>('loading');
  protected readonly loaded = signal<Loaded | null>(null);
  protected readonly copied = signal(false);

  protected readonly convState = signal<LoadState>('loading');
  protected readonly conv = signal<Conversation | null>(null);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);
  /** The tab chosen by Simone; null until he chooses one. */
  private readonly chosenTab = signal<RequestTab | null>(null);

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
  /** «Richiesta · Alfredo · Teams · 30 novembre 2026»: what is known. */
  protected readonly subtitle = computed(() =>
    [t('Richiesta'), this.loaded()?.summary.person, this.channel(), this.when()]
      .filter(Boolean)
      .join(' · '),
  );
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

  /** What the person asked for, and apart what we added to complete it (issue #142). */
  protected readonly askedTasks = computed(() => this.tasks().filter((t) => t.requested !== false));
  protected readonly ourTasks = computed(() => this.tasks().filter((t) => t.requested === false));
  protected readonly kindLabel = kindLabel;
  /** «30 nov», for «Chiesto da Marco il 30 nov». */
  protected readonly requestDay = computed(() => {
    const date = this.loaded()?.summary.date ?? null;
    return date ? formatShortDate(date) : null;
  });

  protected readonly people = computed(() => {
    const c = this.conv();
    const l = this.loaded();
    return c
      ? openByPerson(c.items, l?.detail.tasks ?? [], new Date(), l?.detail.reviewedAt ?? null)
      : [];
  });
  protected readonly openTotal = computed(() => openCount(this.people()));
  private readonly freshness = computed(() => {
    const l = this.loaded();
    return requestFreshness(
      this.people(),
      l?.detail.tasks ?? [],
      this.conv()?.messages ?? [],
      l?.summary.date ?? null,
    );
  });
  /** «Ultimo cambiamento oggi 10:26: task 13.5 da Claude lavoro» (issue #140). */
  protected readonly lastChange = computed(() => {
    const change = this.freshness().lastChange;
    if (change === null) {
      return null;
    }
    const params = {
      when: whenText(change.at, new Date()),
      who: byWhom(change.source),
      ref: `${this.loaded()?.summary.number ?? ''}.${change.position ?? ''}`,
    };
    return change.position === null || this.loaded()?.summary.number == null
      ? t('Ultimo cambiamento {when} da {who}', params)
      : t('Ultimo cambiamento {when}: task {ref} da {who}', params);
  });
  /** What stayed behind the tasks: the waiting items, the conversation, or both. */
  protected readonly behindNote = computed(() => {
    const f = this.freshness();
    const now = new Date();
    const params = {
      waiting: f.waitingSince ? whenText(f.waitingSince, now) : '',
      conversation: f.conversationSince ? whenText(f.conversationSince, now) : '',
      tasks: f.tasksChanged ? whenText(f.tasksChanged, now) : '',
    };
    if (f.waitingSince && f.conversationSince) {
      return t(
        "Attese guardate l'ultima volta: {waiting}; ultimo messaggio: {conversation}. I task sono cambiati dopo ({tasks}): può esserci una risposta non ancora registrata.",
        params,
      );
    }
    if (f.waitingSince) {
      return t(
        "Attese guardate l'ultima volta: {waiting}. I task sono cambiati dopo ({tasks}): può esserci una risposta non ancora registrata.",
        params,
      );
    }
    if (f.conversationSince) {
      return t(
        'Ultimo messaggio: {conversation}. I task sono cambiati dopo ({tasks}): può esserci una risposta non ancora registrata.',
        params,
      );
    }
    return null;
  });

  protected readonly entries = computed(() => {
    const l = this.loaded();
    const c = this.conv();
    if (!l || !c) {
      return [];
    }
    return conversation(
      {
        text: l.detail.sourceText,
        person: l.summary.person,
        channel: l.summary.channel,
        date: l.summary.date,
      },
      c.messages,
      c.items,
      l.detail.tasks,
    );
  });
  protected readonly tab = computed<RequestTab>(
    () => this.chosenTab() ?? (this.openTotal() > 0 ? 'open' : 'conversation'),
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
    this.chosenTab.set(null);
    this.conv.set(null);
    this.convState.set('loading');
    this.saveError.set(null);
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
      return;
    }
    await this.loadConversation(seq);
  }

  /** The conversation apart: if it fails, the tasks of the request still show. */
  private async loadConversation(seq = this.requestSeq): Promise<void> {
    const l = this.loaded();
    if (!l) {
      return;
    }
    try {
      const c = await this.conversations.load(
        l.summary.id,
        l.detail.tasks.map((task) => task.id),
      );
      if (seq === this.requestSeq) {
        this.conv.set(c);
        this.convState.set('ready');
      }
    } catch {
      if (seq === this.requestSeq) {
        this.convState.set('error');
      }
    }
  }

  protected retry(): void {
    const id = this.nav.requestId();
    if (id !== null) {
      void this.load(id);
    }
  }

  protected retryConversation(): void {
    this.convState.set('loading');
    void this.loadConversation();
  }

  protected choose(tab: RequestTab): void {
    this.chosenTab.set(tab);
  }

  /** ←/→ move between the tabs, as in every tab list. */
  protected tabKey(event: KeyboardEvent): void {
    const order: RequestTab[] = ['open', 'conversation', 'tasks'];
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) {
      return;
    }
    event.preventDefault();
    const next = order[(order.indexOf(this.tab()) + step + order.length) % order.length];
    this.chosenTab.set(next);
    const list = (event.currentTarget as HTMLElement).closest('[role="tablist"]');
    list?.querySelector<HTMLElement>(`#request-tab-${next}`)?.focus();
  }

  /** «Segna come chieste»: the message Simone sent, then the questions linked to it. */
  protected async markAsked(event: AskedEvent): Promise<void> {
    const l = this.loaded();
    if (!l || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.saveError.set(null);
    try {
      await this.conversations.markAsked(
        {
          requestId: l.summary.id,
          kind: 'message',
          fromMe: true,
          author: null,
          recipients: [event.person.personName],
          channel: l.summary.channel,
          subject: null,
          sentAt: new Date().toISOString(),
          body: event.body,
        },
        event.items.map((o) => o.item.id),
      );
    } catch (error) {
      this.saveError.set(
        error instanceof QuestionsNotLinkedError
          ? t(
              'Il messaggio è nella conversazione, ma le domande non risultano chieste: ricarica e riprova solo il collegamento.',
            )
          : t('Non sono riuscito a salvare: riprova.'),
      );
    } finally {
      this.saving.set(false);
    }
    await this.loadConversation();
  }

  /** «Aggiungi comunicazione». */
  protected async add(draft: DraftMessage): Promise<void> {
    const l = this.loaded();
    if (!l || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.saveError.set(null);
    try {
      await this.conversations.addMessage({ ...draft, requestId: l.summary.id });
      this.thread()?.closeForm();
    } catch {
      this.saveError.set(t('Non sono riuscito a salvare: riprova.'));
      this.saving.set(false);
      return;
    }
    this.saving.set(false);
    await this.loadConversation();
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

  /** Only the tasks of this request in Lavoro (issue #134); the popup closes. */
  protected showInWork(): void {
    const id = this.nav.requestId();
    if (id !== null) {
      this.nav.showInWork(id);
    }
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
