import type { BoardTask } from '../app/data/board.service';
import { NO_CLOSE_NOTES } from '../app/data/close-notes';
import { NO_SOURCE } from '../app/data/request-source';

/** A board task for tests: an open task with neutral values, override what the test is about. */
export function boardTask(overrides: Partial<BoardTask> = {}): BoardTask {
  return {
    id: 't',
    title: 'Task',
    nextAction: null,
    status: 'todo',
    projectId: 'p1',
    projectName: 'Progetto 1',
    projectScope: 'work',
    projectColor: '#2f5f93',
    priorityRank: 1,
    effectiveDueDate: null,
    checkpointName: null,
    blocksOthers: false,
    isBlocked: false,
    isWaiting: false,
    hasQuestionToAsk: false,
    waitingOn: null,
    fromGithub: false,
    manualRank: null,
    source: NO_SOURCE,
    closeNotes: NO_CLOSE_NOTES,
    hasOpenQuestions: false,
    changedByProjectAt: null,
    requestId: null,
    requestPosition: null,
    projectFocus: false,
    requested: false,
    kind: null,
    completedAt: null,
    ...overrides,
  };
}
