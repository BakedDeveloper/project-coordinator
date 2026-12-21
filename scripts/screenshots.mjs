// `pnpm screenshots` (issue #113): screenshots of the running app with fake data, to look at
// every interface change before it reaches Simone.
//
// - The app must be running: `pnpm start` (http://localhost:4200), or set SCREENSHOT_URL.
// - It drives the Chrome installed on the computer (puppeteer-core downloads no browser);
//   another path with CHROME_PATH.
// - Every call to Supabase is answered here with scripts/screenshots/fake-data.mjs: no account,
//   no real data, nothing leaves for Supabase. The session in the browser is fake too.
// - Shots go to screenshots/<language>/<theme>/<name>.png (ignored by Git). Only some of them:
//   `pnpm screenshots board-wide,detail`. In Italian: SCREENSHOT_LANG=it (English by default).

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

import { id, rows } from './screenshots/fake-data.mjs';

const BASE = process.env.SCREENSHOT_URL || 'http://localhost:4200';
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUT = join(process.cwd(), 'screenshots');
const ONLY = (process.argv[2] || '').split(',').filter(Boolean);
const THEMES = (process.env.THEMES || 'dark,light').split(',');
const LANG = process.env.SCREENSHOT_LANG === 'it' ? 'it' : 'en';
const PROJECT_REF = 'cmyocabucpfzsvqyvspc';

/**
 * name, address, width, height, a button to click, an element to keep the pointer on, and an
 * element to drag (stopped halfway, over the next column); boards open every group first.
 */
const SHOTS = [
  // Suggestions and the plan of the day (issue #31).
  ['today', '/oggi', 1600, 950],
  ['today-laptop', '/oggi', 1280, 800],
  ['today-phone', '/oggi', 390, 844],
  ['today-all', '/oggi', 1600, 950, 'app-today-group .all__toggle'],
  ['today-checkpoints', '/oggi', 1600, 950, '.tools .tool'],
  ['board-wide', '/', 1900, 950],
  ['board-laptop', '/', 1280, 800],
  ['board-phone', '/', 390, 844],
  // The ring of a request under the pointer: its counters in words (issue #130).
  ['board-hover', '/', 1900, 950, null, 'app-request-ring'],
  ['detail', `/?task=${id('a1')}`, 1600, 950],
  ['detail-phone', `/?task=${id('a1')}`, 390, 844],
  ['detail-laptop', `/?task=${id('a1')}`, 1280, 760],
  [
    'detail-open',
    `/?task=${id('a1')}`,
    1600,
    950,
    ['app-description-view .chip--warn', 'app-description-view details:last-of-type summary'],
  ],
  ['request', `/?richiesta=${id('r13')}`, 1600, 950],
  ['request-phone', `/?richiesta=${id('r13')}`, 390, 844],
  ['request-conversation', `/?richiesta=${id('r13')}`, 1600, 950, '#request-tab-conversation'],
  // What Marco asked, and apart what we added (issue #142).
  ['request-tasks', `/?richiesta=${id('r13')}`, 1600, 950, '#request-tab-tasks'],
  ['request-tasks-phone', `/?richiesta=${id('r13')}`, 390, 844, '#request-tab-tasks'],
  ['request-conversation-phone', `/?richiesta=${id('r13')}`, 390, 844, '#request-tab-conversation'],
  ['tasks', `/task?dividi=richieste&ramo=${id('p1')}`, 1600, 950],
  // The Panoramica, first tab of a project (issue #142).
  ['overview', `/progetti/${id('p1')}`, 1600, 950],
  ['overview-laptop', `/progetti/${id('p1')}`, 1280, 800],
  ['overview-phone', `/progetti/${id('p1')}`, 390, 844],
  ['project-requests', `/progetti/${id('p1')}?vista=richieste`, 1600, 950],
  // The counters of a request under the pointer: the row of its tasks (issue #128).
  [
    'project-requests-hover',
    `/progetti/${id('p1')}?vista=richieste`,
    1600,
    950,
    null,
    '.request app-status-counters',
  ],
  ['project-requests-phone', `/progetti/${id('p1')}?vista=richieste`, 390, 844],
  ['project-sections', `/progetti/${id('p1')}?vista=sezioni`, 1600, 950],
  ['updates', `/progetti/${id('p1')}?aggiornamenti=${id('p1')}`, 1600, 950],
  ['updates-phone', `/?aggiornamenti=${id('p1')}`, 390, 844],
  ['calendar', '/calendario', 1600, 950],
  // Lavoro (issue #134): the three modes, with the request filter, and the «+ Richiesta» list.
  ['work-board', `/lavoro?filtro-richiesta=${id('r13')}`, 1600, 950],
  ['work-board-phone', `/lavoro?filtro-richiesta=${id('r13')}`, 390, 844],
  ['work-list', `/lavoro?modo=elenco&ramo=${id('p1')}`, 1600, 950],
  ['work-list-phone', `/lavoro?modo=elenco&ramo=${id('p1')}`, 390, 844],
  ['work-calendar', `/lavoro?modo=calendario&filtro-richiesta=${id('r13')}`, 1600, 950],
  ['work-calendar-phone', `/lavoro?modo=calendario`, 390, 844],
  ['work-picker', '/lavoro', 1600, 950, '.picker__button'],
  ['work-actions', '/lavoro', 1600, 950, 'app-request-actions button.actions'],
  // A request heading on the move, and its tasks moved from the ⋮ menu (issue #136).
  ['work-board-drag', '/lavoro', 1600, 950, null, null, '[data-column="todo"] .group-drag:has(app-request-actions)'],
  [
    'work-board-moved',
    '/lavoro',
    1600,
    950,
    ['app-request-actions button.actions', '.menu__item::-p-text(In corso)'],
  ],
  ['settings', '/personalizzazione', 1280, 900],
  ['settings-phone', '/personalizzazione', 390, 844],
].filter(([name]) => ONLY.length === 0 || ONLY.includes(name));

/** The PostgREST filters the app uses: eq, in, is, gte, lte. */
function filter(list, params) {
  let out = list;
  for (const [key, value] of params) {
    if (['select', 'order', 'limit', 'offset', 'or'].includes(key)) continue;
    const dot = value.indexOf('.');
    const op = value.slice(0, dot);
    const arg = value.slice(dot + 1);
    if (op === 'eq') out = out.filter((r) => String(r[key]) === arg);
    else if (op === 'in') {
      const set = arg
        .replace(/^\(|\)$/g, '')
        .split(',')
        .map((s) => s.replace(/"/g, ''));
      out = out.filter((r) => set.includes(String(r[key])));
    } else if (op === 'is' && arg === 'null') out = out.filter((r) => r[key] == null);
    else if (op === 'gte') out = out.filter((r) => r[key] != null && String(r[key]) >= arg);
    else if (op === 'lte') out = out.filter((r) => r[key] != null && String(r[key]) <= arg);
  }
  return out;
}

async function shoot(browser, theme, [name, address, width, height, click, hover, drag]) {
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  await page.setRequestInterception(true);
  let answered = 0;
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!url.hostname.endsWith('.supabase.co')) {
      void request.continue();
      return;
    }
    answered += 1;
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': '*',
      'content-type': 'application/json',
    };
    const table = url.pathname.match(/^\/rest\/v1\/([\w]+)$/)?.[1];
    if (request.method() !== 'GET' || !table) {
      // A change of one row (a card moved) answers with that row, as if it were saved.
      const id = url.searchParams.get('id')?.match(/^eq\.(.+)$/)?.[1];
      void request.respond({
        status: request.method() === 'OPTIONS' ? 204 : 200,
        headers,
        body: request.method() === 'PATCH' && id ? JSON.stringify([{ id }]) : '[]',
      });
      return;
    }
    const found = filter(rows(table, theme, LANG), url.searchParams);
    const single = (request.headers()['accept'] || '').includes('vnd.pgrst.object');
    void request.respond({
      status: 200,
      headers,
      body: JSON.stringify(single ? (found[0] ?? null) : found),
    });
  });
  page.on('pageerror', (error) => console.log(`  [${name}] page error: ${error.message}`));
  await page.evaluateOnNewDocument(
    (ref, theme, lang) => {
      const expires = Math.floor(Date.now() / 1000) + 3600;
      localStorage.setItem(
        `sb-${ref}-auth-token`,
        JSON.stringify({
          access_token: 'fake',
          refresh_token: 'fake',
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: expires,
          user: {
            id: '00000000-0000-0000-0000-000000000000',
            aud: 'authenticated',
            role: 'authenticated',
            app_metadata: {},
            user_metadata: {},
            created_at: new Date().toISOString(),
          },
        }),
      );
      localStorage.setItem('coordinator.theme', theme);
      localStorage.setItem('coordinator.language', lang);
    },
    PROJECT_REF,
    theme,
    LANG,
  );
  await page.goto(BASE + address, { waitUntil: 'networkidle0', timeout: 60_000 });
  await new Promise((resolve) => setTimeout(resolve, 800));
  if (name.startsWith('board') || name.startsWith('work-board') || name === 'work-actions') {
    // Open every group, level after level, to see the cards.
    for (let i = 0; i < 4; i++) {
      await page.$$eval('app-group-header button.group[aria-expanded="false"]', (buttons) =>
        buttons.forEach((b) => b.click()),
      );
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
  // One selector, or several clicked in turn (a menu, then one of its items).
  for (const selector of click ? [click].flat() : []) {
    await page.click(selector);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  if (hover) {
    // Twice: the first hover may ask for the tasks, the second shows them once they arrive.
    await page.hover(hover);
    await new Promise((resolve) => setTimeout(resolve, 600));
    await page.mouse.move(0, 0);
    await page.hover(hover);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  if (drag) {
    const box = await (await page.$(drag)).boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + 20;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) {
      await page.mouse.move(x + 28 * i, y + 8 * i);
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  const dir = join(OUT, LANG, theme);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${name}.png`);
  await page.screenshot({ path: file });
  console.log(`  ${LANG}/${theme}/${name}.png (${answered} Supabase calls answered here)`);
  await page.close();
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-first-run', '--no-default-browser-check'],
});
try {
  console.log(`Screenshots of ${BASE} in ${OUT}`);
  for (const theme of THEMES) {
    for (const shot of SHOTS) {
      await shoot(browser, theme, shot);
    }
  }
} finally {
  await browser.close();
}
