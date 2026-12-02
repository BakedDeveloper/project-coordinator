import { TestBed } from '@angular/core/testing';

import { LocalSettings, STATUS_STYLES } from './local-settings';
import { StatusLabel, type StatusKey } from './status-label';

async function render(status: StatusKey, inputs: Record<string, unknown> = {}) {
  await TestBed.configureTestingModule({ imports: [StatusLabel] }).compileComponents();
  const fixture = TestBed.createComponent(StatusLabel);
  fixture.componentRef.setInput('status', status);
  for (const [key, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(key, value);
  }
  await fixture.whenStable();
  return { fixture, element: fixture.nativeElement as HTMLElement };
}

describe('StatusLabel (issue #116)', () => {
  beforeEach(() => localStorage.clear());

  it('says the status in words, with an icon of its own shape', async () => {
    const { element } = await render('blocked');

    expect(element.textContent?.trim()).toBe('Bloccato');
    expect(element.classList).toContain('look--icon');
    expect(element.classList).toContain('s--blocked');
    expect(element.querySelector('svg .mark')).not.toBeNull();
    expect(element.querySelector('.tile')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws every status in every style, always with the word', async () => {
    for (const look of STATUS_STYLES) {
      for (const status of [
        'todo',
        'in_progress',
        'blocked',
        'on_hold',
        'done',
        'cancelled',
      ] as const) {
        TestBed.resetTestingModule();
        const { element } = await render(status, { look });
        expect(element.classList).toContain(`look--${look}`);
        expect(element.querySelector('.name')!.textContent!.length).toBeGreaterThan(0);
      }
    }
  });

  it('follows the style chosen in Personalizzazione', async () => {
    const { fixture, element } = await render('in_progress');
    TestBed.inject(LocalSettings).setStatusStyle('steps');
    await fixture.whenStable();

    expect(element.classList).toContain('look--steps');
    expect(element.querySelectorAll('.steps i.on')).toHaveLength(2);
  });

  it('keeps the word for screen readers when it is hidden on a button', async () => {
    const { element } = await render('done', { showName: false, plain: true });

    expect(element.querySelector('.name')!.classList).toContain('visually-hidden');
    expect(element.classList).toContain('is-plain');
  });
});
