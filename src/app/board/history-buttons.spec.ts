import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { HistoryButtons } from './history-buttons';
import { HistoryService, type HistoryNotice } from './history.service';

async function setup(labels: { undo?: string | null; redo?: string | null } = {}) {
  const history = {
    undoLabel: signal(labels.undo ?? null),
    redoLabel: signal(labels.redo ?? null),
    busy: signal(false),
    notice: signal<HistoryNotice | null>(null),
    undo: vi.fn(() => Promise.resolve()),
    redo: vi.fn(() => Promise.resolve()),
    dismiss: vi.fn(() => history.notice.set(null)),
  };
  await TestBed.configureTestingModule({
    imports: [HistoryButtons],
    providers: [{ provide: HistoryService, useValue: history }],
  }).compileComponents();
  const fixture = TestBed.createComponent(HistoryButtons);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  document.body.appendChild(element);
  const arrow = (name: string) =>
    [...element.querySelectorAll<HTMLButtonElement>('button.arrow')].find(
      (b) => b.textContent?.trim() === name,
    )!;
  return { fixture, element, history, arrow };
}

function press(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

describe('HistoryButtons (issue #85)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  it('names the step in the tooltip, and is off with nothing to undo or redo', async () => {
    const { element, arrow, history } = await setup({ undo: 'sposta 2 task in In corso' });

    expect(arrow('Annulla').disabled).toBe(false);
    expect(arrow('Ripeti').disabled).toBe(true);
    const tip = element.querySelector('#' + arrow('Annulla').getAttribute('aria-describedby'));
    expect(tip?.textContent).toContain('Annulla: sposta 2 task in In corso');
    expect(tip?.textContent).toMatch(/Ctrl\+Z|⌘Z/);
    expect(element.querySelector('#history-redo-tip')?.textContent).toContain('Niente da ripetere');

    arrow('Annulla').click();
    expect(history.undo).toHaveBeenCalledTimes(1);
  });

  it('undoes with Ctrl+Z and redoes with Ctrl+Shift+Z or Ctrl+Y', async () => {
    const { history } = await setup({ undo: 'x', redo: 'y' });

    const event = press(document.body, { key: 'z', ctrlKey: true });
    press(document.body, { key: 'Z', ctrlKey: true, shiftKey: true });
    press(document.body, { key: 'y', ctrlKey: true });

    expect(event.defaultPrevented).toBe(true);
    expect(history.undo).toHaveBeenCalledTimes(1);
    expect(history.redo).toHaveBeenCalledTimes(2);
  });

  it('leaves Ctrl+Z to a field, and to an open popup', async () => {
    const { history } = await setup({ undo: 'x' });
    const input = document.createElement('input');
    document.body.appendChild(input);

    const event = press(input, { key: 'z', ctrlKey: true });
    expect(event.defaultPrevented).toBe(false);

    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    document.body.appendChild(dialog);
    press(document.body, { key: 'z', ctrlKey: true });

    expect(history.undo).not.toHaveBeenCalled();
  });

  it('shows the notice with "Ripeti", and closes it by itself after a while', async () => {
    const { fixture, element, history } = await setup({ redo: 'y' });
    vi.useFakeTimers();

    history.notice.set({
      text: 'Annullato. 2 task tornati in Da fare.',
      changed: null,
      action: 'redo',
    });
    fixture.detectChanges();
    const region = element.querySelector('[role="status"]')!;
    expect(region.textContent).toContain('Annullato. 2 task tornati in Da fare.');
    const again = [...region.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Ripeti',
    )!;
    again.click();
    expect(history.redo).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(6000);
    expect(history.dismiss).toHaveBeenCalled();
  });

  it('keeps a notice with tasks left alone until it is closed', async () => {
    const { fixture, element, history } = await setup();
    vi.useFakeTimers();

    history.notice.set({
      text: 'Annullato. «Export» è tornato in Da fare.',
      changed: "«Demo» è cambiato nel frattempo: resta com'è.",
      action: null,
    });
    fixture.detectChanges();
    vi.advanceTimersByTime(10000);
    expect(history.dismiss).not.toHaveBeenCalled();
    expect(element.querySelector('.notice__changed')?.textContent).toContain('«Demo»');

    [...element.querySelectorAll<HTMLButtonElement>('.notice button')]
      .find((b) => b.textContent?.trim() === 'Chiudi')!
      .click();
    expect(history.dismiss).toHaveBeenCalled();
  });
});
