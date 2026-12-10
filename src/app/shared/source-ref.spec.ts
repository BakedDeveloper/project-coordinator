import { TestBed } from '@angular/core/testing';

import { SourceRef } from './source-ref';

async function render(inputs: Record<string, unknown>) {
  await TestBed.configureTestingModule({ imports: [SourceRef] }).compileComponents();
  const fixture = TestBed.createComponent(SourceRef);
  for (const [key, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(key, value);
  }
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('SourceRef (issue #128)', () => {
  it('shows R13.3 for a task and reads it out', async () => {
    const element = await render({ source: 13, position: 3, last: 10 });

    expect(element.querySelector('.ref__r')!.textContent).toBe('R');
    expect(element.querySelector('.ref__number')!.textContent).toBe('13.3');
    expect(element.querySelector('.ref')!.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelector('.visually-hidden')!.textContent).toBe(
      'Richiesta 13, task 3 di 10: ',
    );
  });

  it('shows R13 for the request alone', async () => {
    const element = await render({ source: 13 });

    expect(element.querySelector('.ref__number')!.textContent).toBe('13');
    expect(element.querySelector('.visually-hidden')!.textContent).toBe('Richiesta 13: ');
  });

  it('shows nothing without a request number', async () => {
    const element = await render({ position: 3, last: 10 });

    expect(element.querySelector('.ref')).toBeNull();
  });
});
