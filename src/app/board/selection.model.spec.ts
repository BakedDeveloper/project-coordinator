import { boardTask } from '../../testing/board-task.fixture';
import {
  EMPTY_SELECTION,
  keepOnly,
  moveGroupInColumn,
  moveGroupToEdge,
  planMove,
  selectAll,
  selectRange,
  skippedMessage,
  toggle,
  trashLeftOutMessage,
} from './selection.model';

const ORDER = ['a', 'b', 'c', 'd', 'e'];
const ids = (s: { ids: ReadonlySet<string> }) => [...s.ids].sort();

describe('selection', () => {
  it('selects a task and takes it out again; the last click is the anchor', () => {
    const one = toggle(EMPTY_SELECTION, 'b');
    expect(ids(one)).toEqual(['b']);
    expect(one.anchor).toBe('b');

    const none = toggle(one, 'b');
    expect(ids(none)).toEqual([]);
  });

  it('selects a range from the anchor with Shift, in either direction', () => {
    const fromB = toggle(EMPTY_SELECTION, 'b');
    expect(ids(selectRange(fromB, 'd', ORDER))).toEqual(['b', 'c', 'd']);
    expect(ids(selectRange(toggle(EMPTY_SELECTION, 'e'), 'c', ORDER))).toEqual(['c', 'd', 'e']);
  });

  it('just toggles when the anchor is not in the same column', () => {
    const elsewhere = toggle(EMPTY_SELECTION, 'x');
    expect(ids(selectRange(elsewhere, 'c', ORDER))).toEqual(['c', 'x']);
    expect(ids(selectRange(EMPTY_SELECTION, 'c', ORDER))).toEqual(['c']);
  });

  it('selects a whole column, keeping what was selected', () => {
    expect(ids(selectAll(toggle(EMPTY_SELECTION, 'x'), ['a', 'b']))).toEqual(['a', 'b', 'x']);
  });

  it('clears the tasks no longer on the board', () => {
    const s = selectAll(EMPTY_SELECTION, ['a', 'b']);
    const kept = keepOnly({ ...s, anchor: 'b' }, new Set(['a']));
    expect(ids(kept)).toEqual(['a']);
    expect(kept.anchor).toBeNull();
  });
});

describe('planMove', () => {
  const todo = boardTask({ id: 'todo' });
  const doing = boardTask({ id: 'doing', status: 'in_progress' });
  const github = boardTask({ id: 'gh', fromGithub: true });
  const blocked = boardTask({ id: 'bl', isBlocked: true });

  it('moves what can go there, leaves out what is already there', () => {
    const plan = planMove([todo, doing], 'in_progress');
    expect(plan.move.map((t) => t.id)).toEqual(['todo']);
    expect(plan.github + plan.blocked).toBe(0);
    expect(skippedMessage(plan)).toBeNull();
  });

  it('counts the GitHub and blocked tasks that stay, and says why', () => {
    const plan = planMove([todo, github, blocked], 'in_progress');
    expect(plan.move.map((t) => t.id)).toEqual(['todo']);
    expect(plan).toMatchObject({ github: 1, blocked: 1 });
    expect(skippedMessage(plan)).toBe(
      '1 task di GitHub resta dov’è: il suo stato lo decide GitHub. ' +
        '1 task bloccato resta in Bloccato: da lì va solo in Fatto o Annullato.',
    );
    expect(skippedMessage({ move: [], github: 2, blocked: 0 })).toBe(
      '2 task di GitHub restano dove sono: il loro stato lo decide GitHub.',
    );
  });

  it('lets blocked tasks go to Fatto', () => {
    expect(planMove([blocked], 'done').move.map((t) => t.id)).toEqual(['bl']);
  });
});

describe('moving a group within a column', () => {
  it('puts the selected cards where the dragged one landed, in their order', () => {
    // a and e selected; e dragged between c and d (index 3 in the list without e).
    expect(moveGroupInColumn(ORDER, new Set(['a', 'e']), 4, 3)).toEqual(['b', 'c', 'a', 'e', 'd']);
  });

  it('works dragging the first selected card down', () => {
    expect(moveGroupInColumn(ORDER, new Set(['a', 'c']), 0, 3)).toEqual(['b', 'd', 'a', 'c', 'e']);
  });

  it('is a plain move with only the dragged card selected', () => {
    expect(moveGroupInColumn(ORDER, new Set(['b']), 1, 3)).toEqual(['a', 'c', 'd', 'b', 'e']);
  });

  it('puts the selected cards at the top or the bottom, in their order', () => {
    const selected = new Set(['d', 'b']);
    expect(moveGroupToEdge(ORDER, selected, 'top')).toEqual(['b', 'd', 'a', 'c', 'e']);
    expect(moveGroupToEdge(ORDER, selected, 'bottom')).toEqual(['a', 'c', 'e', 'b', 'd']);
  });
});

describe('trashLeftOutMessage', () => {
  it('says how many stay out of the trash and why', () => {
    expect(trashLeftOutMessage(0, 0)).toBeNull();
    expect(trashLeftOutMessage(1, 2)).toBe(
      '1 task di GitHub resta: il suo stato lo decide GitHub. ' +
        '2 task con ore registrate restano: le ore devono restare.',
    );
  });
});
