import {
  changedMessage,
  describeStep,
  isTyping,
  redoneMessage,
  shortcut,
  undoneMessage,
  withItems,
  type Step,
} from './history.model';

const MOVE: Step = {
  kind: 'status',
  items: [
    { id: 'a', title: 'Export', before: 'todo', after: 'in_progress' },
    { id: 'b', title: 'Demo', before: 'todo', after: 'in_progress' },
  ],
};

function key(init: KeyboardEventInit): KeyboardEvent {
  return new KeyboardEvent('keydown', init);
}

describe('history model (issue #85)', () => {
  it('says what a step did', () => {
    expect(describeStep(MOVE)).toBe('sposta 2 task in In corso');
    expect(describeStep(withItems(MOVE, new Set(['a'])))).toBe('sposta «Export» in In corso');
    expect(describeStep({ kind: 'order', column: 'Da fare', items: MOVE.items.map(rank) })).toBe(
      'riordina Da fare',
    );
    expect(describeStep({ kind: 'trash', items: [trashed('Export')] })).toBe(
      'metti «Export» nel cestino',
    );
  });

  it('says what an undo and a redo did', () => {
    expect(undoneMessage(MOVE)).toBe('Annullato. 2 task tornati in Da fare.');
    expect(
      undoneMessage({
        kind: 'status',
        items: [MOVE.items[0], { ...MOVE.items[1], before: 'on_hold' }],
      } as Step),
    ).toBe("Annullato. 2 task tornati dov'erano.");
    expect(undoneMessage({ kind: 'trash', items: [trashed('Export')] })).toBe(
      'Annullato. «Export» è tornato dal cestino.',
    );
    expect(undoneMessage({ kind: 'order', column: 'In corso', items: [] })).toBe(
      "Annullato. Torna l'ordine di prima in In corso.",
    );
    expect(redoneMessage(MOVE)).toBe('Ripetuto: sposta 2 task in In corso.');
  });

  it('names the tasks left alone', () => {
    expect(changedMessage([])).toBeNull();
    expect(changedMessage(['Export'])).toBe("«Export» è cambiato nel frattempo: resta com'è.");
    expect(changedMessage(['a', 'b'])).toBe(
      '2 task sono cambiati nel frattempo: restano come sono.',
    );
  });

  it('reads Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y and Cmd on a Mac', () => {
    expect(shortcut(key({ key: 'z', ctrlKey: true }))).toBe('undo');
    expect(shortcut(key({ key: 'z', metaKey: true }))).toBe('undo');
    expect(shortcut(key({ key: 'Z', ctrlKey: true, shiftKey: true }))).toBe('redo');
    expect(shortcut(key({ key: 'y', ctrlKey: true }))).toBe('redo');
    expect(shortcut(key({ key: 'z' }))).toBeNull();
    expect(shortcut(key({ key: 'z', ctrlKey: true, altKey: true }))).toBeNull();
    expect(shortcut(key({ key: 'x', ctrlKey: true }))).toBeNull();
  });

  it('knows when Simone is typing in a field', () => {
    const div = document.createElement('div');
    div.innerHTML = '<input><textarea></textarea><div contenteditable="true"><b></b></div><button>';
    const [input, textarea, editable] = [...div.children];
    expect(isTyping(input)).toBe(true);
    expect(isTyping(textarea)).toBe(true);
    expect(isTyping(editable.firstElementChild)).toBe(true);
    expect(isTyping(div.querySelector('button'))).toBe(false);
    expect(isTyping(null)).toBe(false);
  });
});

function rank(item: { id: string; title: string }) {
  return { id: item.id, title: item.title, before: null, after: 1 };
}

function trashed(title: string) {
  return { id: title, title, before: null, after: null };
}
