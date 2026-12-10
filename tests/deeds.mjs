// 善功頁：祈禱、讀經、九日敬禮放在一起（花束、月曆的格子、選的那一天、月份卡片與合計）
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
const sorted = (a) => JSON.stringify([...a].sort());
const mentionsMonth = (s, m) => new RegExp(`(?<!\\d)${m}月`).test(norm(s));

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

// 月曆格子的狀態：data-kinds（依 祈禱 讀經 九日敬禮 的順序）、data-count、+N、小圓盆裡的花、是否選取、是否停用
const info = (k) => page.evaluate((k) => {
  const el = document.querySelector(`.cal-day[data-key="${k}"]`);
  if (!el) return null;
  const plus = el.querySelector('.cal-plus');
  const pot = el.querySelector('svg.cal-pot');
  return {
    raw: el.getAttribute('data-kinds'),
    kinds: (el.getAttribute('data-kinds') || '').split(' ').filter(Boolean),
    count: el.getAttribute('data-count'),
    plus: plus ? plus.textContent.trim() : null,
    wide: plus ? plus.classList.contains('is-wide') : false,
    pot: pot ? [...pot.querySelectorAll('image[data-kind]')].map((i) => i.getAttribute('data-kind')) : null,
    novena: el.classList.contains('is-novena-day'),
    has: el.classList.contains('has'),
    sel: el.classList.contains('sel'),
    disabled: el.disabled,
  };
}, k);
const kindsOf = async (k) => ((await info(k)) || { kinds: [] }).kinds;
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

// 選的那一天的花盆：每朵花的種類與它 g 的 transform
const deedPot = () => page.$$eval('#deed-day svg.deed-pot image[data-kind]', (els) => els.map((e) => ({
  kind: e.getAttribute('data-kind'),
  t: e.parentElement.getAttribute('transform') || '',
})));
// 選的那一天的checklist
const tallyKinds = () => page.$$eval('#deed-day .deed-tally li', (els) => els.map((e) => e.dataset.kind));
const tallyNames = () => page.$$eval('#deed-day .deed-tally li .deed-tally-name', (els) => els.map((e) => e.textContent.trim()));

// 花束上的一朵花：先捲到看得見，再點中心
const count = (sel) => page.locator(sel).count();
const tap = async (sel) => {
  const loc = page.locator(sel).first();
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForTimeout(250);
};

// 月份卡片（祈禱、讀經、九日敬禮）
const cardKinds = () => page.$$eval('#deed-cards .deed-card', (els) => els.map((e) => e.dataset.kind));
const cardInfo = (kind) => page.evaluate((kind) => {
  const el = document.querySelector(`#deed-cards .deed-card[data-kind="${kind}"]`);
  if (!el) return null;
  const img = el.querySelector('img.deed-card-img');
  return {
    n: (el.querySelector('.deed-card-n') || {}).textContent || '',
    sub: [...el.querySelectorAll('.deed-card-sub span')].map((s) => s.textContent),
    src: img ? img.getAttribute('src') || '' : '',
    loaded: !!img && img.complete && img.naturalWidth > 0,
  };
}, kind);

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
ok('stats are streak 1, 22 days, 27 total', JSON.stringify(await stats()) === JSON.stringify(['1', '22', '27']));
ok('the selected day is today', await selKey() === TODAY);
const todayRows = await deedRows();
ok('today has two rows: prayer first, novena last',
   todayRows.length === 2 && todayRows[0].kind === 'prayer' && has(todayRows[0].text, '救主慈悲串經')
   && todayRows[1].kind === 'novena' && has(todayRows[1].text, '聖母無玷始胎九日敬禮 第一天') && todayRows[1].time === '');
const todayCell = await info(TODAY);
ok("today's cell: data-kinds 'prayer novena', data-count 2, +2",
   todayCell.raw === 'prayer novena' && todayCell.count === '2' && todayCell.plus === '+2');
ok("today's small pot has a chaplet and a novena flower",
   sorted(todayCell.pot || []) === sorted(['chaplet', 'novena']));
const tomorrow = key(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
if (new Date(tomorrow).getMonth() === now.getMonth() && tomorrow.slice(0, 7) === TODAY.slice(0, 7)) {
  ok('a later day this month is disabled', (await info(tomorrow)).disabled === true);
} else {
  ok('a later day this month is disabled (no later day this month, skipped)', true);
}

// 這個月：沒有襯在後面的舊花束；卡片與合計只說這個月
ok('this month has no earlier bouquet behind it', await count('#rose .bq-past') === 0);
ok(`cards and total do not mention ${PM}月`,
   !mentionsMonth((await page.textContent('#deed-cards')) + (await page.textContent('#deed-total')), PM));
const order = await page.evaluate(() => {
  const seq = ['#rose', '#deed-cards', '#history-stats', '#cal'].map((s) => document.querySelector(`#view-history ${s}`));
  const inOrder = seq.every(Boolean) && seq.slice(1).every((el, i) => !!(seq[i].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING));
  const bloom = document.querySelector('#view-history .bloom');
  return { inOrder, bloomHasRose: !!bloom && bloom.contains(document.querySelector('#view-history #rose')) };
});
ok('order: bouquet, then cards, then stats, then the calendar', order.inOrder);
ok('the first bloom holds the bouquet', order.bloomHasRose);

// ════════════════════════════════════════════
// C. 上個月（P）：花束的數字、圖例、選的那天
// ════════════════════════════════════════════
await page.click('#cal-prev');
await page.waitForTimeout(400);
ok(`label shows the previous month (${PM} 月)`, new RegExp(`年${PM}月$`).test(await monthLabel()));
ok('P flowers: 3 chaplet, 1 rosary, 3 bible, 9 novena',
   await count(`${FLOWERS}.chaplet`) === 3 && await count(`${FLOWERS}.rosary`) === 1
   && await count(`${FLOWERS}.bible`) === 3 && await count(`${FLOWERS}.novena`) === 9);
ok('there is no legend under the bouquet', await count('#bq-legend') === 0);
ok(`calendar title reads ${PM} 月每天的花盆`, norm(await page.textContent('#cal-title')) === norm(`${PM} 月每天的花盆`));
ok('this month total includes 12 天有善功', has(await page.textContent('#deed-total'), '12 天有善功'));
const flowerHrefs = await page.evaluate((sel) => [...document.querySelectorAll(sel)].map((f) =>
  [...f.querySelectorAll('image')].map((i) => i.getAttribute('href') || i.getAttribute('xlink:href') || '')), FLOWERS);
ok('every bouquet flower is a picture from images/flowers/',
   flowerHrefs.length === 16 && flowerHrefs.every((hs) => hs.length > 0 && hs.every((h) => h.startsWith('images/flowers/'))));
ok('P selects its last novena day (P18)', await selKey() === P(18));
ok('and that day reads 煉靈九日敬禮 第九天', has(await deedText(), '煉靈九日敬禮 第九天'));

// ════════════════════════════════════════════
// D. 月曆的格子（P）：data-kinds、data-count、+N、小圓盆
// ════════════════════════════════════════════
const i3 = await info(P(3));
ok("P3: data-kinds 'prayer bible', count 4, no novena day", i3.raw === 'prayer bible' && i3.count === '4' && !i3.novena);
ok('P3 small pot has 4 flowers: chaplet, bible, rosary',
   (i3.pot || []).length === 4 && sorted(new Set(i3.pot)) === sorted(['chaplet', 'bible', 'rosary']));
const i4 = await info(P(4));
ok("P4: data-kinds 'prayer', count 1", i4.raw === 'prayer' && i4.count === '1');
const i5 = await info(P(5));
ok("P5: data-kinds 'bible', count 1", i5.raw === 'bible' && i5.count === '1');
const i10 = await info(P(10));
ok("P10: data-kinds 'prayer novena', count 2, novena day", i10.raw === 'prayer novena' && i10.count === '2' && i10.novena);
const i11 = await info(P(11));
ok("P11: data-kinds 'novena', count 1, novena day", i11.raw === 'novena' && i11.count === '1' && i11.novena);
const p19 = await info(P(19));
ok('P19 has no has class, no data-kinds, no +N, no small pot', !p19.has && !p19.raw && !p19.plus && !p19.pot);

// ════════════════════════════════════════════
// E. 點 P3：四列、時間順序、補記；今天的花與checklist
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
ok('P3 says 4 朵花', norm(await page.textContent('#deed-day .deed-day-n')) === norm('4 朵花'));
ok('P3 checklist is rosary, chaplet, bible in that order',
   JSON.stringify(await tallyKinds()) === JSON.stringify(['rosary', 'chaplet', 'bible']));
ok('P3 checklist names: 玫瑰經 × 1, 慈悲串經 × 1, 讀經 × 2',
   JSON.stringify((await tallyNames()).map(norm)) === JSON.stringify(['玫瑰經×1', '慈悲串經×1', '讀經×2'].map(norm)));
ok('P3 big pot has 4 flowers', (await deedPot()).length === 4);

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
ok('P11 checklist novena line says 煉靈九日敬禮 第二天', await page.evaluate(() => {
  const li = document.querySelector('#deed-day .deed-tally li[data-kind="novena"]');
  return !!li && (li.querySelector('small') || {}).textContent.includes('煉靈九日敬禮 第二天');
}));
await clickDay(P(19));
ok('P19 says the day is empty', has(await deedText(), '這一天沒有紀錄。'));
ok('P19 has no big pot', await page.locator('#deed-day svg.deed-pot').count() === 0);

// ════════════════════════════════════════════
// G. 月份卡片與合計：只看上個月
// ════════════════════════════════════════════
ok('cards are in order chaplet, rosary, bible, novena',
   JSON.stringify(await cardKinds()) === JSON.stringify(['chaplet', 'rosary', 'bible', 'novena']));
await page.waitForFunction(() => [...document.querySelectorAll('#deed-cards .deed-card img')]
  .every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 5000 }).catch(() => {});
const cc = await cardInfo('chaplet');
ok('chaplet card: 3 次', norm(cc.n) === norm('3 次'));
const cr = await cardInfo('rosary');
ok('rosary card: 1 次', norm(cr.n) === norm('1 次'));
const cb = await cardInfo('bible');
ok('bible card: 3 次, days 2 天 and 今日福音 2 天',
   norm(cb.n) === norm('3 次') && JSON.stringify(cb.sub.map(norm)) === JSON.stringify(['2 天', '今日福音 2 天'].map(norm)));
const cn = await cardInfo('novena');
ok('novena card: 9 天, named 煉靈 (the card title already says 九日敬禮)',
   norm(cn.n) === norm('9 天') && JSON.stringify(cn.sub.map(norm)) === JSON.stringify(['煉靈'].map(norm)));
for (const kind of ['chaplet', 'rosary', 'bible', 'novena']) {
  const c = await cardInfo(kind);
  ok(`${kind} card picture is ${kind}-whole.webp and has loaded`, c.src.endsWith(`${kind}-whole.webp`) && c.loaded);
}
ok('no card shows a last-month comparison', await count('#deed-cards .deed-card-prev') === 0);
ok('total has no last-month comparison', await count('#deed-total small') === 0);
ok(`total does not mention ${QM}月`, !mentionsMonth(await page.textContent('#deed-total'), QM));
ok(`total reads ${PM}月共開了 16 朵花`, norm(await page.textContent('#deed-total b')) === norm(`${PM}月共開了 16 朵花`));
ok('total includes 12 天有善功', has(await page.textContent('#deed-total'), '12 天有善功'));

// ════════════════════════════════════════════
// H. 點花：讀經、九日敬禮
// ════════════════════════════════════════════
await tap(`${FLOWERS}.bible[data-nth="1"]`);
const readBible1 = await page.textContent('#rose-read');
ok('tapping the first bible flower reads 讀經第 1 次 at 8:00 with 瑪 5:1-12 and 真福八端',
   has(readBible1, '讀經第 1 次') && has(readBible1, '8:00') && has(readBible1, '瑪 5:1-12') && has(readBible1, '（真福八端）'));
ok('and selects P3', await selKey() === P(3));
await tap(`${FLOWERS}.bible[data-nth="2"]`);
const readBible2 = await page.textContent('#rose-read');
ok('tapping the second bible flower reads 讀經第 2 次 with the daily gospel passages',
   has(readBible2, '讀經第 2 次') && has(readBible2, '今日福音 瑪 9:35-10:1、10:6-8'));
await tap(`${FLOWERS}.novena[data-nth="2"]`);
ok('tapping the second novena flower reads 煉靈九日敬禮第二天', has(await page.textContent('#rose-read'), '煉靈九日敬禮第二天'));
ok('and selects P11', await selKey() === P(11));

// ════════════════════════════════════════════
// I. 上上個月（Q）：舊的九日敬禮，沒有 days 也照起訖算
// ════════════════════════════════════════════
await goToMonth(qm.getFullYear(), QM);
ok('Q has 9 novena flowers', await count(`${FLOWERS}.novena`) === 9);
let qNovenaOk = true;
for (let d = 5; d <= 13; d++) if (!(await kindsOf(Q(d))).includes('novena')) qNovenaOk = false;
ok('Q5 through Q13 each have novena in data-kinds', qNovenaOk);
ok('Q14 has no novena in data-kinds', !(await kindsOf(Q(14))).includes('novena'));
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
ok('after import, Q6 has no novena in data-kinds', !(await kindsOf(Q(6))).includes('novena'));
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
ok('Q20 and Q21 have novena in data-kinds for auxilium',
   (await kindsOf(Q(20))).includes('novena') && (await kindsOf(Q(21))).includes('novena'));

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
ok("today's cell has bible in data-kinds", (await kindsOf(TODAY)).includes('bible'));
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
ok("after unticking, today's cell has no bible in data-kinds", !(await kindsOf(TODAY)).includes('bible'));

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
// P. 花很多的一天：月曆的小圓盆只放五朵；選了那天，大圓盆放十六朵，其餘用文字說明
// ════════════════════════════════════════════
await seed({ 'mercy.records.v1': Array.from({ length: 18 }, (_, i) => ({
  id: `p2-${i}`, ts: atP(2, 7, i), mode: 'guided', secs: 600, note: '', set: 'chaplet', mystery: null,
})) });
await openDeeds();
await goToMonth(pm.getFullYear(), PM);
const i2 = await info(P(2));
ok('P2 .cal-plus reads +18 and is wide', i2.plus === '+18' && i2.wide);
ok('P2 small pot has exactly 5 flowers', (i2.pot || []).length === 5);
await clickDay(P(2));
ok('P2 big pot has 16 flowers', (await deedPot()).length === 16);
ok('and says 花盆裡放了 16 朵，這一天共 18 朵。',
   norm(await page.textContent('#deed-day .deed-more')) === norm('花盆裡放了 16 朵，這一天共 18 朵。'));
ok('the checklist is one line: 慈悲串經 × 18',
   JSON.stringify(await tallyKinds()) === JSON.stringify(['chaplet'])
   && JSON.stringify((await tallyNames()).map(norm)) === JSON.stringify([norm('慈悲串經 × 18')]));

// ════════════════════════════════════════════
// Q. 整齊的花盆：同一天的花依種類排好，九日敬禮在正中
// ════════════════════════════════════════════
await seed({
  'mercy.records.v1': [
    { id: 'q20-c1', ts: atP(20, 7, 0), mode: 'guided', secs: 600, note: '', set: 'chaplet', mystery: null },
    { id: 'q20-c2', ts: atP(20, 7, 30), mode: 'guided', secs: 600, note: '', set: 'chaplet', mystery: null },
    { id: 'q20-r1', ts: atP(20, 20, 0), mode: 'guided', secs: 600, note: '', set: 'rosary', mystery: 'joyful' },
    { id: 'q20-r2', ts: atP(20, 20, 30), mode: 'guided', secs: 600, note: '', set: 'rosary', mystery: 'joyful' },
    { id: 'q20-r3', ts: atP(20, 21, 0), mode: 'guided', secs: 600, note: '', set: 'rosary', mystery: 'joyful' },
  ],
  'mercy.bible.v1': {
    read: {}, last: null, days: {},
    log: [
      { at: atP(20, 8, 0), book: 'mat', from: '1:1', to: '1:5', title: '' },
      { at: atP(20, 9, 0), book: 'mat', from: '1:6', to: '1:10', title: '' },
      { at: atP(20, 10, 0), book: 'mat', from: '1:11', to: '1:15', title: '' },
    ],
  },
  'mercy.novena.v1': { intent: {}, runs: { auxilium: { start: P(20), days: { 1: P(20) } } }, done: [] },
});
await openDeeds();
await goToMonth(pm.getFullYear(), PM);
await clickDay(P(20));
ok('P20 says 9 朵花', norm(await page.textContent('#deed-day .deed-day-n')) === norm('9 朵花'));
const pot20 = await deedPot();
ok('the pot kinds in order: novena, chaplet ×2, bible ×3, rosary ×3',
   JSON.stringify(pot20.map((p) => p.kind)) === JSON.stringify(
     ['novena', 'chaplet', 'chaplet', 'bible', 'bible', 'bible', 'rosary', 'rosary', 'rosary']));
const xOf = (t) => Number((t.match(/translate\(\s*([-\d.]+)/) || [])[1]);
const novenaFlower = pot20.find((p) => p.kind === 'novena');
ok('the novena sits in the centre (translate x 60)', !!novenaFlower && novenaFlower.t.startsWith('translate(60'));
const chaplets = pot20.filter((p) => p.kind === 'chaplet');
ok('the first chaplet is left of centre, the second right',
   chaplets.length === 2 && xOf(chaplets[0].t) < 60 && xOf(chaplets[1].t) > 60);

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
