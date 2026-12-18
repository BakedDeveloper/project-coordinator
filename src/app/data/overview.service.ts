import { Injectable, inject } from '@angular/core';

import type { OverviewLevel } from './preferences.service';
import { readCounts, type GroupCounts } from './requests.service';
import { SUPABASE } from './supabase.client';

/** A text of the Panoramica in its three levels; a level the account has not written is null. */
export type LevelTexts = Readonly<Record<OverviewLevel, string | null>>;

/** What the project is about, and the sentence for the call, with when they were written. */
export interface ProjectTexts {
  about: LevelTexts;
  callLine: string | null;
  /** ISO timestamp set by the database; null when nothing is written yet. */
  writtenAt: string | null;
}

/**
 * One line of «Fatto negli ultimi 14 giorni» (`v_overview_done`): a request, from the tasks
 * someone asked for, or a nature of our own work.
 */
export interface DoneGroup {
  /** Null for our own work. */
  requestId: string | null;
  requestNumber: number | null;
  /** The nature of our tasks (`security`…); null for a request. */
  kind: string | null;
  /** The request's title, or the title the account gave the group; null when none yet. */
  title: string | null;
  texts: LevelTexts;
  writtenAt: string | null;
  /** The text is older than the last change of its tasks. */
  behind: boolean;
  doneRecently: number;
}

/** The tasks of the project split in requested and ours (`v_work_split`). */
export interface WorkSplit {
  requested: GroupCounts;
  ours: GroupCounts;
  /** Ours by nature, the biggest first. */
  oursByKind: readonly { kind: string; counts: GroupCounts }[];
}

/** One open waiting item of the project: who, and the single text the account writes. */
export interface OverviewWaiting {
  id: string;
  person: string;
  what: string;
}

export interface Overview {
  texts: ProjectTexts;
  done: DoneGroup[];
  split: WorkSplit;
  waiting: OverviewWaiting[];
}

/** Raised when the Panoramica cannot be read. It carries no database data. */
export class OverviewError extends Error {
  constructor() {
    super('Overview read failed');
    this.name = 'OverviewError';
  }
}

const EMPTY: GroupCounts = readCounts({
  total: 0,
  done: 0,
  on_hold: 0,
  blocked: 0,
  needs_answer: 0,
  ready: 0,
  done_with_questions: 0,
  done_percent: null,
});

interface SplitRow {
  requested: boolean | null;
  kind: string | null;
  total: number | null;
  done: number | null;
  on_hold: number | null;
  blocked: number | null;
  needs_answer: number | null;
  ready: number | null;
}

/**
 * Reads the Panoramica of a project (issue #142, canvas boards A2 and A3): the texts the
 * accounts write in three levels, what was done in the last 14 days, the tasks requested and
 * ours, the open waiting items. Groups, counts and «text older than its tasks» come from the
 * database (CLAUDE.md, rule 5).
 */
@Injectable({ providedIn: 'root' })
export class OverviewService {
  private readonly supabase = inject(SUPABASE);

  async load(projectId: string): Promise<Overview> {
    const [project, done, split, open] = await Promise.all([
      this.supabase
        .from('projects')
        .select('about_call, about_simple, about_tech, call_line, about_written_at')
        .eq('id', projectId)
        .maybeSingle()
        .then(
          (r) => r,
          () => null,
        ),
      this.supabase
        .from('v_overview_done')
        .select(
          'request_id, request_number, kind, title, done_call, done_simple, done_tech, written_at, text_behind, done_recently, last_done_at',
        )
        .eq('project_id', projectId)
        .order('last_done_at', { ascending: false })
        .then(
          (r) => r,
          () => null,
        ),
      this.supabase
        .from('v_work_split')
        .select('requested, kind, total, done, on_hold, blocked, needs_answer, ready')
        .eq('project_id', projectId)
        .then(
          (r) => r,
          () => null,
        ),
      this.supabase
        .from('v_tasks')
        .select('id')
        .eq('project_id', projectId)
        .not('status', 'in', '(done,cancelled)')
        .then(
          (r) => r,
          () => null,
        ),
    ]);
    if (
      project === null ||
      project.error ||
      done === null ||
      done.error ||
      split === null ||
      split.error ||
      open === null ||
      open.error
    ) {
      throw new OverviewError();
    }
    const p = project.data;
    return {
      texts: {
        about: {
          call: p?.about_call ?? null,
          simple: p?.about_simple ?? null,
          tech: p?.about_tech ?? null,
        },
        callLine: p?.call_line ?? null,
        writtenAt: p?.about_written_at ?? null,
      },
      done: done.data.map((d) => ({
        requestId: d.request_id,
        requestNumber: d.request_number,
        kind: d.kind,
        title: d.title,
        texts: { call: d.done_call, simple: d.done_simple, tech: d.done_tech },
        writtenAt: d.written_at,
        behind: d.text_behind === true,
        doneRecently: d.done_recently ?? 0,
      })),
      split: readSplit(split.data),
      waiting: await this.waiting(open.data.flatMap((t) => (t.id ? [t.id] : []))),
    };
  }

  /** The open waiting items of the open tasks, oldest first. */
  private async waiting(taskIds: string[]): Promise<OverviewWaiting[]> {
    if (taskIds.length === 0) {
      return [];
    }
    const items = await this.supabase
      .from('waiting_items')
      .select('id, description, person_id, created_at')
      .in('task_id', taskIds)
      .is('received_at', null)
      .order('created_at')
      .then(
        (r) => r,
        () => null,
      );
    if (items === null || items.error) {
      throw new OverviewError();
    }
    const personIds = [...new Set(items.data.map((w) => w.person_id))];
    const people =
      personIds.length === 0
        ? { data: [], error: null }
        : await this.supabase
            .from('people')
            .select('id, name')
            .in('id', personIds)
            .then(
              (r) => r,
              () => null,
            );
    if (people === null || people.error) {
      throw new OverviewError();
    }
    const names = new Map(people.data.map((p) => [p.id, p.name]));
    return items.data.map((w) => ({
      id: w.id,
      person: names.get(w.person_id) ?? '',
      what: w.description,
    }));
  }
}

export function readSplit(rows: readonly SplitRow[]): WorkSplit {
  const counts = (r: SplitRow) => readCounts({ ...r, done_with_questions: 0, done_percent: null });
  const requested = rows.find((r) => r.requested === true);
  const ours = rows
    .filter((r) => r.requested !== true)
    .map((r) => ({ kind: r.kind ?? 'other', counts: counts(r) }))
    .sort((a, b) => b.counts.total - a.counts.total || a.kind.localeCompare(b.kind));
  const sum = ours.reduce<GroupCounts>(
    (acc, o) => ({
      total: acc.total + o.counts.total,
      done: acc.done + o.counts.done,
      onHold: acc.onHold + o.counts.onHold,
      blocked: acc.blocked + o.counts.blocked,
      needsAnswer: acc.needsAnswer + o.counts.needsAnswer,
      ready: acc.ready + o.counts.ready,
      doneWithQuestions: 0,
      donePercent: null,
    }),
    EMPTY,
  );
  return { requested: requested ? counts(requested) : EMPTY, ours: sum, oursByKind: ours };
}
