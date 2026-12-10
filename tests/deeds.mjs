// 善功頁：祈禱、讀經、九日敬禮放在一起（花束、月曆的小圓點、選的那一天、和上個月比的數字）
import { BASE, launch } from './helpers.mjs';
let failures = 0;
const ok = (l, p) => { console.log(`${p ? 'PASS' : 'FAIL ***'}  ${l}`); if (!p) failures++; };
const { browser, page, errors } = await launch();

// 只數花束本身的花，不數輕觸後浮上來的那幾朵複本
const FLOWERS = '#rose .bouquet > g:not(.bq-lifted) .flower';

// ── 日期：全部在 Node 裡算（本地時間，與瀏覽器同一時區），不寫死 ──
const pad = (n) => String(n).padStart(2, '0');
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const now = new Date();
const TODAY = key(now);
const pm = new Date(now.getFullYear(), now.getMonth() - 1, 1);   // 上個月
const qm = new Date(now.getFullYear(), now.getMonth() - 2, 1);   // 上上個月
const PM = pm.getMonth() + 1;   // 介面上顯示的月份數字
const QM = qm.getMonth() + 1;
const P = (d) => key(new Date(pm.getFullYear(), pm.getMonth(), d));
const Q = (d) => key(new Date(qm.getFullYear(), qm.getMonth(), d));
const atP = (d, h, mi) => new Date(pm.getFullYear(), pm.getMonth(), d, h, mi).toISOString();
const atNow = () => new Date().toISOString();

// 文字比對：忽略所有空白
const norm = (s) => (s || '').replace(/\s+/g, '');
const has = (s, needle) => norm(s).includes(norm(needle));

// ── 種資料：清空儲存，寫入指定的三個鍵，再重新載入 ──
async function seedOn(pg, state) {
  await pg.goto(BASE);
  const clean = Object.fromEntries(Object.entries(state).filter(([, v]) => v !== undefined));
  await pg.evaluate(() => localStorage.clear());
  await pg.evaluate((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)); }, clean);
  await pg.goto(BASE, { waitUntil: 'networkidle' });
  await pg.waitForSelector('#view-home.active');
}
const seed = (state) => seedOn(page, state);

// 首頁 → 善功頁、善功頁 → 首頁、切換月份
const openDeeds = async (pg = page) => {
  await pg.click('.home-deeds');
  await pg.waitForSelector('#view-history.active');
  await pg.waitForTimeout(400);
};
const goHome = async () => {
  await page.click('#view-history [data-go="home"]');
  await page.waitForSelector('#view-home.active');
  await page.waitForTimeout(200);
};
const monthLabel = async () => norm(await page.textContent('#cal-label'));
const goToMonth = async (y, m) => {
  const want = `${y}年${m}月`;
  for (let i = 0; i < 24 && (await monthLabel()) !== want; i++) {
    const [cy, cm] = (await monthLabel()).match(/(\d+)年(\d+)月/).slice(1).map(Number);
    await page.click(cy * 12 + cm > y * 12 + m ? '#cal-prev' : '#cal-next');
    await page.waitForTimeout(400);
  }
};

// 月曆格子的狀態：小圓點種類、有無紀錄、是否選取、是否停用
const info = (k) => page.evaluate((k) => {
  const el = document.querySelector(`.cal-day[data-key="${k}"]`);
  if (!el) return null;
  return {
    dots: [...el.querySelectorAll('.cal-dot')]
      .flatMap((d) => [...d.classList].filter((c) => c.startsWith('is-')).map((c) => c.slice(3))).sort(),
    has: el.classList.contains('has'),
    sel: el.classList.contains('sel'),
    disabled: el.disabled,
  };
}, k);
const dots = async (k) => (await info(k)).dots;
const cell = (k) => page.locator(`.cal-day[data-key="${k}"]`);
const clickDay = async (k) => { await cell(k).click(); await page.waitForTimeout(300); };
const selKey = () => page.getAttribute('.cal-day.sel', 'data-key');

// 選的那一天的紀錄列
const deedRows = () => page.$$eval('#deed-day .deed', (els) => els.map((e) => ({
  kind: e.dataset.kind,
  time: (e.querySelector('.deed-time') || {}).textContent || '',
  text: e.textContent,
  tag: (e.querySelector('.deed-tag') || {}).textContent || '',
})));
const deedHead = async () => norm(await page.textContent('#deed-day .deed-day-h'));
const deedText = async () => page.textContent('#deed-day');

// 花束上的一朵花：先捲到看得見，再點中心
const count = (sel) => page.locator(sel).count();
const tap = async (sel) => {
  const loc = page.locator(sel).first();
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForTimeout(250);
};

// 數字表
const numRow = (cls) => page.locator(`#deed-nums tbody tr.${cls}`);
const numTds = async (cls) => (await numRow(cls).locator('td').allTextContents()).map((s) => s.trim());
const numSmall = async (cls) => (await numRow(cls).locator('th small').textContent()) || '';

// 狀態快照（直接讀儲存）
const stored = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), k);
const novenaStore = () => stored('mercy.novena.v1');
const bibleStore = () => stored('mercy.bible.v1');
const stats = () => page.$$eval('#history-stats .stat b', (els) => els.map((e) => e.textContent.trim()));

// ── 測試資料 ──
const records = [
  { id: 'a', ts: atP(3, 7, 15), mode: 'guided', secs: 900, note: '', set: 'chaplet', mystery: null },
  { id: 'b', ts: atP(3, 21, 0), mode: 'offline', secs: 0, note: '為病人', set: 'rosary', mystery: 'sorrowful' },
  { id: 'c', ts: atP(4, 7, 20), mode: 'guided', secs: 900, note: '', set: 'chaplet', mystery: null },
  { id: 'd', ts: atP(10, 7, 0), mode: 'guided', secs: 900, note: '', set: 'chaplet', mystery: null },
  { id: 'e', ts: atNow(), mode: 'guided', secs: 900, note: '', set: 'chaplet', mystery: null },
];
const bibleState = {
  read: {}, last: null,
  days: { [P(3)]: [], [P(4)]: [] },
  log: [
    { at: atP(3, 8, 0), book: 'mat', from: '5:1', to: '5:12', title: '真福八端' },
    { at: atP(3, 8, 30), book: 'mat', from: '9:35', to: '10:1', title: '某日', day: P(3) },
    { at: atP(3, 8, 30), book: 'mat', from: '10:6', to: '10:8', title: '某日', day: P(3) },
    { at: atP(5, 9, 0), book: 'luk', from: '1:26', to: '1:38', title: 'X', day: P(4) },
  ],
};
const novenaState = {
  intent: {},
  runs: { immaculate: { start: TODAY, days: { 1: TODAY } } },
  done: [
    { id: 'souls', start: P(10), end: P(18), for: '', days: { 1: P(10), 2: P(11), 3: P(12), 4: P(13), 5: P(14), 6: P(15), 7: P(16), 8: P(17), 9: P(18) } },
    { id: 'spirit', start: Q(5), end: Q(13), for: '' },   // 故意沒有 days：舊紀錄，從起訖推算
  ],
};
const FULL = { 'mercy.records.v1': records, 'mercy.bible.v1': bibleState, 'mercy.novena.v1': novenaState };

// ════════════════════════════════════════════
// A. 首頁入口
// ════════════════════════════════════════════
await seed(FULL);
const pill = page.locator('.home-deeds');
ok('home has the 善功 pill with its icon', await pill.count() === 1
   && await pill.locator('#home-deeds-icon svg').count() === 1 && has(await pill.textContent(), '善功'));
ok('the prayer card has a 善功紀錄 button',
   has(await page.textContent('#prayer-home [data-go="history"]'), '善功紀錄'));
await openDeeds();
ok('the pill opens the 善功 page', await page.locator('#view-history.active').count() === 1
   && has(await page.textContent('#view-history .bar-title'), '善功'));

// ════════════════════════════════════════════
// B. 這個月（剛打開時）
// ════════════════════════════════════════════
ok('stats are streak 1, 22 days, 26 total', JSON.stringify(await stats()) === JSON.stringify(['1', '22', '26']));
ok('the selected day is today', await selKey() === TODAY);
const todayRows = await deedRows();
ok('today has two rows: prayer first, novena last',
   todayRows.length === 2 && todayRows[0].kind === 'prayer' && has(todayRows[0].text, '救主慈悲串經')
   && todayRows[1].kind === 'novena' && has(todayRows[1].text, '聖母無玷始胎九日敬禮 第一天') && todayRows[1].time === '');
const todayDots = await dots(TODAY);
ok("today's cell has prayer and novena dots", JSON.stringify(todayDots) === JSON.stringify(['novena', 'prayer']));
const tomorrow = key(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
if (new Date(tomorrow).getMonth() === now.getMonth() && tomorrow.slice(0, 7) === TODAY.slice(0, 7)) {
  ok('a later day this month is disabled', (await info(tomorrow)).disabled === true);
} else {
  ok('a later day this month is disabled (no later day this month, skipped)', true);
}

// ════════════════════════════════════════════
// C. 上個月（P）：花束的數字、圖例、選的那天
// ════════════════════════════════════════════
await page.click('#cal-prev');
await page.waitForTimeout(400);
ok(`label shows the previous month (${PM} 月)`, new RegExp(`年${PM}月$`).test(await monthLabel()));
ok('P flowers: 3 chaplet, 1 rosary, 2 bible, 9 novena',
   await count(`${FLOWERS}.chaplet`) === 3 && await count(`${FLOWERS}.rosary`) === 1
   && await count(`${FLOWERS}.bible`) === 2 && await count(`${FLOWERS}.novena`) === 9);
const legend = await page.textContent('#bq-legend');
ok('legend lists 慈悲串經 3, 玫瑰經 1, 讀經 2, 九日敬禮 9, and 12 天',
   ['慈悲串經 3', '玫瑰經 1', '讀經 2', '九日敬禮 9', '12 天'].every((s) => has(legend, s)));
ok('P selects its last novena day (P18)', await selKey() === P(18));
ok('and that day reads 煉靈九日敬禮 第九天', has(await deedText(), '煉靈九日敬禮 第九天'));

// ════════════════════════════════════════════
// D. 月曆的小圓點（P）
// ════════════════════════════════════════════
const sorted = (a) => JSON.stringify([...a].sort());
ok('P3 has prayer and bible dots, no novena', sorted(await dots(P(3))) === sorted(['prayer', 'bible']));
ok('P4 has a prayer dot only', sorted(await dots(P(4))) === sorted(['prayer']));
ok('P5 has a bible dot only', sorted(await dots(P(5))) === sorted(['bible']));
ok('P10 has prayer and novena dots', sorted(await dots(P(10))) === sorted(['prayer', 'novena']));
ok('P11 has a novena dot only', sorted(await dots(P(11))) === sorted(['novena']));
const p19 = await info(P(19));
ok('P19 has no dots and no has class', p19.dots.length === 0 && !p19.has);

// ════════════════════════════════════════════
// E. 點 P3：四列、時間順序、補記
// ════════════════════════════════════════════
await clickDay(P(3));
ok(`P3 heading starts with ${PM}月3日`, (await deedHead()).startsWith(norm(`${PM}月3日`)));
const r3 = await deedRows();
ok('P3 has 4 rows: prayer, bible, bible, prayer',
   JSON.stringify(r3.map((r) => r.kind)) === JSON.stringify(['prayer', 'bible', 'bible', 'prayer']));
ok('row 0 is 7:15 the chaplet', r3[0] && r3[0].time.includes('7:15') && has(r3[0].text, '救主慈悲串經'));
ok('row 1 is 8:00 Mt 5:1-12 真福八端', r3[1] && r3[1].time.includes('8:00') && has(r3[1].text, '瑪 5:1-12') && has(r3[1].text, '真福八端'));
ok('row 2 is 8:30 with the two Mt passages', r3[2] && r3[2].time.includes('8:30')
   && has(r3[2].text, '今日福音 瑪 9:35-10:1、10:6-8'));
ok('row 3 is 9:00 rosary, sorrowful mysteries, note, marked 補記',
   r3[3] && r3[3].time.includes('9:00') && has(r3[3].text, '玫瑰經') && has(r3[3].text, '痛苦五端')
   && has(r3[3].text, '為病人') && r3[3].tag === '補記');

// ════════════════════════════════════════════
// F. 點 P5、P11、P19
// ════════════════════════════════════════════
await clickDay(P(5));
const r5 = await deedRows();
ok('P5 has one bible row for the previous day gospel',
   r5.length === 1 && r5[0].kind === 'bible' && has(r5[0].text, `${PM}月4日的福音 路 1:26-38`));
await clickDay(P(11));
const r11 = await deedRows();
ok('P11 has one novena row 煉靈九日敬禮 第二天 with no time',
   r11.length === 1 && r11[0].kind === 'novena' && has(r11[0].text, '煉靈九日敬禮 第二天') && r11[0].time === '');
await clickDay(P(19));
ok('P19 says the day is empty', has(await deedText(), '這一天沒有紀錄。'));

// ════════════════════════════════════════════
// G. 數字表：這個月 vs 上個月
// ════════════════════════════════════════════
const thead = (await page.$$eval('#deed-nums thead th', (ths) => ths.map((t) => t.textContent.trim())));
ok('table header is ["", this month, previous month]', JSON.stringify(thead) === JSON.stringify(['', `${PM}月`, `${QM}月`]));
ok('prayer row: 4 次 vs 0 次', JSON.stringify(await numTds('is-prayer')) === JSON.stringify(['4 次', '0 次']));
ok('prayer row breaks down by set', has(await numSmall('is-prayer'), '慈悲串經 3 · 玫瑰經 1'));
ok('bible row: 2 天 vs 0 天', JSON.stringify(await numTds('is-bible')) === JSON.stringify(['2 天', '0 天']));
ok('bible row: 3 段 and 2 gospel days', has(await numSmall('is-bible'), '共 3 段') && has(await numSmall('is-bible'), '今日福音 2 天'));
ok('novena row: 9 天 vs 9 天, named', JSON.stringify(await numTds('is-novena')) === JSON.stringify(['9 天', '9 天'])
   && has(await numSmall('is-novena'), '煉靈九日敬禮'));
ok('total row: 12 天 vs 9 天', JSON.stringify(await numTds('deed-total')) === JSON.stringify(['12 天', '9 天']));

// ════════════════════════════════════════════
// H. 點花：讀經、九日敬禮
// ════════════════════════════════════════════
await tap(`${FLOWERS}.bible[data-nth="1"]`);
const readBible = await page.textContent('#rose-read');
ok('tapping the first bible flower reads 讀經第 1 天 with 瑪 5:1-12 and 今日福音',
   has(readBible, '讀經第 1 天') && has(readBible, '瑪 5:1-12') && has(readBible, '今日福音'));
ok('and selects P3', await selKey() === P(3));
await tap(`${FLOWERS}.novena[data-nth="2"]`);
ok('tapping the second novena flower reads 煉靈九日敬禮第二天', has(await page.textContent('#rose-read'), '煉靈九日敬禮第二天'));
ok('and selects P11', await selKey() === P(11));

// ════════════════════════════════════════════
// I. 上上個月（Q）：舊的九日敬禮，沒有 days 也照起訖算
// ════════════════════════════════════════════
await goToMonth(qm.getFullYear(), QM);
ok('Q has 9 novena flowers', await count(`${FLOWERS}.novena`) === 9);
let qDotsOk = true;
for (let d = 5; d <= 13; d++) if (!(await dots(Q(d))).includes('novena')) qDotsOk = false;
ok('Q5 through Q13 each have a novena dot', qDotsOk);
ok('Q14 has no novena dot', !(await dots(Q(14))).includes('novena'));
await clickDay(Q(13));
ok('Q13 reads 天主聖神九日敬禮 第九天', has(await deedText(), '天主聖神九日敬禮 第九天'));

// ════════════════════════════════════════════
// J. 匯入：補上逐日的日期；日期不合法就不收
// ════════════════════════════════════════════
const spiritFull = { id: 'spirit', start: Q(5), end: Q(13), for: '',
  days: { 1: Q(5), 2: Q(7), 3: Q(8), 4: Q(9), 5: Q(10), 6: Q(11), 7: Q(12), 8: Q(13), 9: Q(13) } };
const r1 = await page.evaluate((e) => novenaImport({ done: [e] }), spiritFull);
ok('importing the same novena adds no new entry', r1.done === 0);
const sp = (await novenaStore()).done.find((e) => e.id === 'spirit');
ok('the stored spirit entry now has exactly the imported days',
   sp && JSON.stringify(sp.days) === JSON.stringify(spiritFull.days));

await goHome();
await openDeeds();
await goToMonth(qm.getFullYear(), QM);
ok('after import, Q6 has no novena dot', !(await dots(Q(6))).includes('novena'));
await clickDay(Q(13));
const rq13 = await deedRows();
ok('after import, Q13 shows two novena rows: 第八天 and 第九天',
   rq13.filter((r) => r.kind === 'novena').length === 2
   && has(rq13.map((r) => r.text).join(' '), '第八天') && has(rq13.map((r) => r.text).join(' '), '第九天'));

const auxilium = { id: 'auxilium', start: Q(20), end: Q(28), for: '',
  days: { 1: Q(19), 2: Q(21), 3: Q(22), 4: Q(23), 5: Q(24), 6: Q(25), 7: Q(26), 8: Q(27), 9: Q(28) } };
const r2 = await page.evaluate((e) => novenaImport({ done: [e] }), auxilium);
ok('an entry whose day 1 is before its start is added without days', r2.done === 1);
const au = (await novenaStore()).done.find((e) => e.id === 'auxilium');
ok('the stored auxilium entry has no days property', au && au.days === undefined);

await goHome();
await openDeeds();
await goToMonth(qm.getFullYear(), QM);
ok('Q20 and Q21 have novena dots for auxilium', (await dots(Q(20))).includes('novena') && (await dots(Q(21))).includes('novena'));

// ════════════════════════════════════════════
// K. 備份：匯出的內容
// ════════════════════════════════════════════
const exp = await page.evaluate(() => ({ nov: novenaExport(), bib: bibleExport() }));
const soulsOut = (exp.nov?.done || []).find((e) => e.id === 'souls');
ok('export: the souls novena keeps its 9 days', !!soulsOut && Object.keys(soulsOut.days || {}).length === 9);
const logOut = exp.bib?.log || [];
ok('export: the gospel log has 2 entries on P3 and 1 on P4',
   logOut.filter((x) => x.day === P(3)).length === 2 && logOut.filter((x) => x.day === P(4)).length === 1);

// ════════════════════════════════════════════
// L. 今日福音的「讀完了」可以取消，紀錄也跟著消失
// ════════════════════════════════════════════
await goHome();
const startLen = ((await bibleStore())?.log || []).length;
await page.waitForSelector('#bible-today:not([hidden])');
await page.click('#bible-today');
await page.waitForSelector('.bible-day-ref');
await page.click('.bible-day-done');
await page.waitForTimeout(300);
ok("ticking today's gospel logs an entry dated today",
   ((await bibleStore())?.log || []).some((x) => x.day === TODAY));
await page.click('#bible-back');
await page.waitForSelector('#view-home.active');
await openDeeds();
await clickDay(TODAY);
ok("today's cell has a bible dot", (await dots(TODAY)).includes('bible'));
ok("today's reading shows 今日福音", has(await deedText(), '今日福音'));

await goHome();
await page.waitForSelector('#bible-today:not([hidden])');
await page.click('#bible-today');
await page.waitForSelector('.bible-day-ref');
await page.click('.bible-day-done');
await page.waitForTimeout(300);
const logAfter = (await bibleStore())?.log || [];
ok('unticking removes today\'s log entry and restores the count',
   !logAfter.some((x) => x.day === TODAY) && logAfter.length === startLen);
await page.click('#bible-back');
await page.waitForSelector('#view-home.active');
await openDeeds();
await clickDay(TODAY);
ok("after unticking, today's cell has no bible dot", !(await dots(TODAY)).includes('bible'));

// ════════════════════════════════════════════
// M. 祈禱紀錄：一次 20 筆，按「顯示更早的」再加
// ════════════════════════════════════════════
const many = Array.from({ length: 25 }, (_, i) => ({
  id: `m${i + 1}`, ts: atP(i + 1, 7, 0), mode: 'guided', secs: 600, note: '', set: 'chaplet', mystery: null,
}));
await seed({ 'mercy.records.v1': many });
await openDeeds();
ok('the prayer log shows 20 at first, with a more button',
   await count('#log li') === 20 && await page.locator('#log-more').isVisible());
await page.click('#log-more');
await page.waitForTimeout(300);
ok('after more, all 25 show and the button is gone',
   await count('#log li') === 25 && !(await page.locator('#log-more').isVisible()));

// ════════════════════════════════════════════
// N. 什麼都沒有
// ════════════════════════════════════════════
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('#view-home.active');
await openDeeds();
ok('empty: stats are 0, 0, 0', JSON.stringify(await stats()) === JSON.stringify(['0', '0', '0']));
ok('empty: today says 今天還沒有紀錄。', has(await deedText(), '今天還沒有紀錄。'));
ok('empty: the reading card says 還沒有紀錄', has(await page.textContent('#rose-read'), '還沒有紀錄'));

// ════════════════════════════════════════════
// O. 窄螢幕、深色模式：不能橫向捲動
// ════════════════════════════════════════════
const narrow = await browser.newContext({ viewport: { width: 340, height: 800 }, colorScheme: 'dark', locale: 'zh-TW' });
const np = await narrow.newPage();
np.on('pageerror', (e) => errors.push('PAGEERROR (narrow): ' + e.message));
np.on('console', (m) => {
  if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('CONSOLE (narrow): ' + m.text());
});
const sw = () => np.evaluate(() => document.documentElement.scrollWidth);
await seedOn(np, FULL);
ok('narrow dark: home does not scroll sideways', await sw() <= 340);
await openDeeds(np);
ok('narrow dark: 善功 page does not scroll sideways', await sw() <= 340);
await np.click('#cal-prev');
await np.waitForTimeout(400);
ok('narrow dark: previous month does not scroll sideways', await sw() <= 340);
await narrow.close();

console.log(errors.length ? 'ERRORS: ' + errors.join('; ') : 'no console errors');
await browser.close();
console.log(`\n${failures} failing check(s)`);
process.exit(failures || errors.length ? 1 : 0);
