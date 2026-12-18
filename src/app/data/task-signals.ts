import { openQuestionLines } from './close-notes';

/**
 * The columns behind the filter signals that the board does not show otherwise (issue #69),
 * and the request of the task (issue #88).
 */
export interface SignalRow {
  close_open_questions: string | null;
  last_changed_by: string | null;
  updated_at: string | null;
  request_id: string | null;
  request_position: number | null;
  project_focus_today: boolean | null;
  requested?: boolean | null;
  kind?: string | null;
}

export interface TaskSignals {
  /** The close notes list at least one open question. */
  hasOpenQuestions: boolean;
  /**
   * ISO timestamp of the last change when the Claude accounts (work or personal) made it;
   * null when Simone, GitHub or nobody changed it last.
   */
  changedByProjectAt: string | null;
  /** The request the task comes from (issue #87); null when none. */
  requestId: string | null;
  /** The number of the task within its request: the 4 of "4/7"; null when none. */
  requestPosition: number | null;
  /** The project of the task is in focus today (issue #70). */
  projectFocus: boolean;
  /**
   * Someone explicitly asked for it (issue #142); false when we added it ourselves, of any
   * nature, even inside a request.
   */
  requested: boolean;
  /** The nature of the task (feature, security, release, infra, fix…); null when none. */
  kind: string | null;
}

export function readSignals(row: SignalRow): TaskSignals {
  const byProject = row.last_changed_by === 'work' || row.last_changed_by === 'personal';
  return {
    hasOpenQuestions: openQuestionLines(row.close_open_questions ?? null).length > 0,
    changedByProjectAt: byProject ? (row.updated_at ?? null) : null,
    requestId: row.request_id ?? null,
    requestPosition: row.request_position ?? null,
    projectFocus: row.project_focus_today === true,
    requested: row.requested === true,
    kind: row.kind ?? null,
  };
}
