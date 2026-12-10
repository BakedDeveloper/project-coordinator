import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { RequestDetailNav } from '../request-detail/request-detail-nav';
import { RequestActions } from './request-actions';

async function setup() {
  await TestBed.configureTestingModule({
    imports: [RequestActions],
    providers: [provideRouter([])],
  }).compileComponents();
  const fixture = TestBed.createComponent(RequestActions);
  fixture.componentRef.setInput('requestId', 'r1');
  fixture.componentRef.setInput('number', 13);
  fixture.componentRef.setInput('title', 'Lista di Marco');
  const element = fixture.nativeElement as HTMLElement;
  document.body.appendChild(element);
  await fixture.whenStable();
  const button = element.querySelector<HTMLButtonElement>('button.actions')!;
  const item = (label: string) =>
    [...element.querySelectorAll<HTMLButtonElement>('.menu__item')].find(
      (b) => b.textContent?.trim() === label,
    )!;
  return { fixture, element, button, item };
}

describe('RequestActions (issue #134)', () => {
  afterEach(() => document.body.querySelectorAll('app-request-actions').forEach((e) => e.remove()));

  it('names the request and opens its two actions', async () => {
    const { fixture, element, button, item } = await setup();
    expect(button.textContent?.trim()).toBe('Richiesta 13: Lista di Marco');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(element.querySelector('.menu')).toBeNull();

    button.click();
    await fixture.whenStable();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    const nav = TestBed.inject(RequestDetailNav);
    const open = vi.spyOn(nav, 'open').mockImplementation(() => undefined);
    item('Apri la richiesta').click();
    expect(open).toHaveBeenCalledWith('r1', button);
    await fixture.whenStable();
    expect(element.querySelector('.menu')).toBeNull();

    button.click();
    await fixture.whenStable();
    const show = vi.spyOn(nav, 'showInWork').mockImplementation(() => undefined);
    item('Mostra i suoi task nel Lavoro').click();
    expect(show).toHaveBeenCalledWith('r1');
  });

  it('closes with Esc and gives the focus back to its button', async () => {
    const { fixture, element, button } = await setup();
    button.click();
    await fixture.whenStable();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(element.querySelector('.menu')).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});

describe('RequestDetailNav.showInWork (issue #134)', () => {
  it('opens Lavoro with the request filter from another page, and keeps the mode inside it', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
    const router = TestBed.inject(Router);
    const location = TestBed.inject(Location);
    const nav = TestBed.inject(RequestDetailNav);
    const settle = () => new Promise((resolve) => setTimeout(resolve));

    await router.navigateByUrl('/task?richiesta=r1');
    nav.showInWork('r1');
    await settle();
    expect(location.path()).toBe('/lavoro?filtro-richiesta=r1');

    await router.navigateByUrl('/lavoro?modo=elenco&richiesta=r2');
    nav.showInWork('r2');
    await settle();
    expect(location.path()).toBe('/lavoro?modo=elenco&filtro-richiesta=r2');
  });
});
