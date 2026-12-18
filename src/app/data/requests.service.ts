import { Injectable, inject } from '@angular/core';

import { isSourceChannel, type SourceChannel } from './request-source';
import { SUPABASE } from './supabase.client';

/**
 * The group of a task, computed by the database (`v_task_groups`, issue #87), in this order:
 * done, on_hold, blocked, needs_answer, ready.
 */
export type ProgressGroup = 'done' | 'on_hold' | 'blocked' | 'needs_answer' | 'ready';

const GROUPS: readonly ProgressGroup[] = ['done', 'on_hold', 'blocked', 'needs_answer', 'ready'];

function isGroup(value: unknown): value is ProgressGroup {
  return GROUPS.includes(value as ProgressGroup);
}

/** How many tasks are in each group, and the part done, as the database counts them. */
export interface GroupCounts {
  total: number;
  done: number;
  onHold: number;
  blocked: number;
  needsAnswer: number;
  ready: number;
  /** Done, with open questions in the close notes. */
  doneWithQuestions: number;
  /** 0–100, by tasks; null when there are none. */
  donePercent: number | null;
}

/** One request (an email, a meeting, a call) with its counts, from `v_request_progress`. */
export interface RequestSummary {
  id: string;
  projectId: string;
  title: string;
  channel: SourceChannel | null;
  person: string | null;
  /** ISO date (`YYYY-MM-DD`). */
  date: string | null;
  counts: GroupCounts;
  /** The highest number among its tasks: the 7 of "4/7"; null when none has a number. */
  lastPosition: number | null;
  /** The number of the request in its project (issue #110), the 3 of «fonte 3». */
  number: number | null;
}

/** One task of a request, closed ones too. */
export interface RequestTask {
  id: string;
  /** The number of the task within the request; null when none. */
  position: number | null;
  title: string;
  group: ProgressGroup;
  hasOpenQuestions: boolean;
  sectionName: string | null;
  nextAction: string | null;
  waitingOn: string | null;
  closeSolution: string | null;
  closeOpenQuestions: string | null;
  /** The exact sentence of the source the task comes from. */
  sourceQuote: string | null;
  /** ISO timestamp. */
  completedAt: string | null;
  /** ISO timestamp of its last change and who made it (issue #140); null when unknown. */
  updatedAt?: string | null;
  lastChangedBy?: string | null;
  /** Asked for by someone, or added by us to complete the request (issue #142). */
  requested?: boolean;
  kind?: string | null;
}

/** What a request shows when opened: its source, word for word, and all its tasks. */
export interface RequestDetail {
  id: string;
  note: string | null;
  sourceText: string | null;
  /** When an account last checked the sources of its waiting items (issue #140). */
  reviewedAt?: string | null;
  tasks: RequestTask[];
}

/** Raised when the requests cannot be read. It carries no database data. */
export class RequestsError extends Error {
  constructor() {
    super('Requests read failed');
    this.name = 'RequestsError';
  }
}

const COUNTS =
  'total, done, on_hold, blocked, needs_answer, ready, done_with_questions, done_percent';

/**
 * Reads the requests of a project and their progress (issue #88). Groups, counts and
 * percentages come from the database (CLAUDE.md, rule 5): the app shows them as they are.
 * The source text and quotes are project data: they never go to the console.
 */
@Injectable({ providedIn: 'root' })
export class RequestsService {
  private readonly supabase = inject(SUPABASE);

  /** The requests of a project, newest first. */
  async listForProject(projectId: string): Promise<RequestSummary[]> {
    const result = await this.supabase
      .from('v_request_progress')
      .select(
        `request_id, project_id, number, title, channel, person, request_date, last_position, ${COUNTS}`,
      )
      .eq('project_id', projectId)
      .order('request_date', { ascending: false, nullsFirst: false })
      .order('title')
      .then(
        (r) => r,
        () => null,
      );
    if (result === null || result.error) {
      throw new RequestsError();
    }
    return result.data.flatMap(toSummary);
  }

  /**
   * The requests of these ids with their counts, by id: the board shows them on the cards
   * ("Stessa richiesta · 3/7", issue #88).
   */
  async summaries(ids: readonly string[]): Promise<Map<string, RequestSummary>> {
    if (ids.length === 0) {
      return new Map();
    }
    const result = await this.supabase
      .from('v_request_progress')
      .select(
        `request_id, project_id, number, title, channel, person, request_date, last_position, ${COUNTS}`,
      )
      .in('request_id', [...new Set(ids)])
      .then(
        (r) => r,
        () => null,
      );
    if (result === null || result.error) {
      throw new RequestsError();
    }
    return new Map(result.data.flatMap(toSummary).map((s) => [s.id, s]));
  }

  /** One request with its source text and every task, closed ones too. */
  async detail(requestId: string): Promise<RequestDetail> {
    const [request, groups, tasks] = await Promise.all([
      this.supabase
        .from('requests')
        .select('id, note, source_text, reviewed_at')
        .eq('id', requestId)
        .maybeSingle()
        .then(
          (r) => r,
          () => null,
        ),
      this.supabase
        .from('v_task_groups')
        .select('id, progress_group, has_open_questions')
        .eq('request_id', requestId)
        .then(
          (r) => r,
          () => null,
        ),
      this.supabase
        .from('v_tasks')
        .select(
          'id, title, feature_id, next_action, waiting_on, close_solution, close_open_questions, source_quote, completed_at, request_position, updated_at, last_changed_by, requested, kind',
        )
        .eq('request_id', requestId)
        .then(
          (r) => r,
          () => null,
        ),
    ]);
    if (
      request === null ||
      request.error ||
      request.data === null ||
      groups === null ||
      groups.error ||
      tasks === null ||
      tasks.error
    ) {
      throw new RequestsError();
    }
    const sections = await this.sectionNames(
      tasks.data.flatMap((t) => (t.feature_id ? [t.feature_id] : [])),
    );
    const byId = new Map(groups.data.map((g) => [g.id, g]));
    return {
      id: request.data.id,
      note: request.data.note,
      sourceText: request.data.source_text,
      reviewedAt: request.data.reviewed_at ?? null,
      // Cancelled and trashed tasks have no group: they stay out, as in the counts.
      tasks: tasks.data.flatMap((t) => {
        const g = t.id ? byId.get(t.id) : undefined;
        if (!t.id || !g || !isGroup(g.progress_group)) {
          return [];
        }
        return [
          {
            id: t.id,
            position: t.request_position ?? null,
            title: t.title ?? '',
            group: g.progress_group,
            hasOpenQuestions: g.has_open_questions === true,
            sectionName: t.feature_id ? (sections.get(t.feature_id) ?? null) : null,
            nextAction: t.next_action,
            waitingOn: t.waiting_on,
            closeSolution: t.close_solution,
            closeOpenQuestions: t.close_open_questions,
            sourceQuote: t.source_quote,
            completedAt: t.completed_at,
            updatedAt: t.updated_at ?? null,
            lastChangedBy: t.last_changed_by ?? null,
            requested: t.requested ?? true,
            kind: t.kind ?? null,
          },
        ];
      }),
    };
  }

  private async sectionNames(ids: string[]): Promise<Map<string, string>> {
    if (ids.length === 0) {
      return new Map();
    }
    const result = await this.supabase
      .from('features')
      .select('id, name')
      .in('id', [...new Set(ids)])
      .then(
        (r) => r,
        () => null,
      );
    if (result === null || result.error) {
      throw new RequestsError();
    }
    return new Map(result.data.map((f) => [f.id, f.name]));
  }
}

interface SummaryRow extends CountsRow {
  request_id: string | null;
  project_id: string | null;
  title: string | null;
  channel: string | null;
  person: string | null;
  request_date: string | null;
  last_position: number | null;
  number: number | null;
}

function toSummary(row: SummaryRow): RequestSummary[] {
  return row.request_id === null || row.project_id === null
    ? []
    : [
        {
          id: row.request_id,
          projectId: row.project_id,
          title: row.title ?? '',
          channel: isSourceChannel(row.channel) ? row.channel : null,
          person: row.person,
          date: row.request_date,
          counts: readCounts(row),
          lastPosition: row.last_position,
          number: row.number,
        },
      ];
}

interface CountsRow {
  total: number | null;
  done: number | null;
  on_hold: number | null;
  blocked: number | null;
  needs_answer: number | null;
  ready: number | null;
  done_with_questions: number | null;
  done_percent: number | null;
}

/** The counts of a progress view row; a missing number counts as 0. */
export function readCounts(row: CountsRow): GroupCounts {
  return {
    total: row.total ?? 0,
    done: row.done ?? 0,
    onHold: row.on_hold ?? 0,
    blocked: row.blocked ?? 0,
    needsAnswer: row.needs_answer ?? 0,
    ready: row.ready ?? 0,
    doneWithQuestions: row.done_with_questions ?? 0,
    donePercent: row.done_percent,
  };
}
