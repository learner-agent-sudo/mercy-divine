// 參考資料：讀經的「資源」分頁、章末與今日福音的參考連結、自己加的連結（新增、驗證、刪除、備份）。
// 不點任何會開外部網站的連結，只讀它的 href；所有對外的請求都記下來，最後要是零。
import { BASE, launch } from './helpers.mjs';

let failures = 0;
let checks = 0;
const ok = (l, p) => { checks++; console.log(`${p ? 'PASS' : 'FAIL ***'}  ${l}`); if (!p) failures++; };

const { browser, page, errors } = await launch();

// 所有對外的請求（不是這個網站來源的）都記下來
const origin = new URL(BASE).origin;
const outbound = [];
page.on('request', (r) => {
  let o;
  try { o = new URL(r.url()).origin; } catch { o = 'invalid'; }
  if (o !== origin) outbound.push(r.url());
});

const MARK_URL = 'https://www.example.org/mark-notes';
const MARK_TITLE = '馬爾谷 測試筆記';
const SITE_URL = 'https://example.net/x';

const res = await (await fetch(BASE + 'data/resources.json')).json();
const titlesOf = (g) => res.links.filter((l) => l.group === g).map((l) => l.title);
const claretMatUrl = res.links.find((l) => l.id === 'claret-mat').url;
const claretUrlOf = (b) => res.links.find((l) => l.id === `claret-${b}`).url;
// 五卷各有自己的評論頁
const bookUrl = (b) => res.links.filter((l) => (l.books || []).includes(b)).map((l) => l.url);

const store = () => page.evaluate(() => JSON.parse(localStorage.getItem('mercy.resources.v1') || 'null'));
const mineLinks = async () => (await store())?.links ?? [];
const shownTitles = (g) => page.$$eval(`.res-group[data-group="${g}"] .res-title`, (els) => els.map((e) => e.textContent));
const ctxLinks = () => page.$$eval('section.res-ctx a.res-link', (els) =>
  els.map((a) => ({ href: a.getAttribute('href'), site: a.querySelector('.res-site')?.textContent || '' })));

// 回到乾淨的首頁（先清掉歷史紀錄裡留著的畫面，不然會還原到上次的那一頁）
async function freshHome() {
  await page.evaluate(() => history.replaceState(null, ''));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#view-home.active');
}
// 從頭開啟首頁，進到讀經的指定分頁（書卷、資源）
async function goHub(tab) {
  await freshHome();
  await page.click('#bible-open');
  await page.waitForSelector('.bible-tab');
  if (tab) {
    await page.click(`.bible-tab[data-tab="${tab}"]`);
    await page.waitForSelector(`.bible-tab[data-tab="${tab}"][aria-selected="true"]`);
  }
}
// 「加入一個連結」的表單：沒開就點開
async function openAdd() {
  const open = await page.$eval('.res-add', (d) => d.open);
  if (!open) await page.click('.res-add > summary');
  await page.waitForFunction(() => document.querySelector('.res-add')?.open);
}

/* ───────────── 0. 全新：沒有自己加的連結，匯出是 null ───────────── */

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('#view-home.active');
ok('6 沒有自己加的連結：resourcesExport() 是 null', (await page.evaluate(() => window.resourcesExport())) === null);

/* ───────────── 1. 資源分頁：內建的清單 ───────────── */

await goHub('res');
await page.waitForSelector('.res-group[data-group="commentary"]');
await page.waitForSelector('.res-group[data-group="daily"]');
ok('1 分組 commentary 存在', (await page.locator('.res-group[data-group="commentary"]').count()) === 1);
ok('1 分組 daily 存在', (await page.locator('.res-group[data-group="daily"]').count()) === 1);
ok('1 commentary 的標題與 data/resources.json 相同',
  JSON.stringify(await shownTitles('commentary')) === JSON.stringify(titlesOf('commentary')));
ok('1 daily 的標題與 data/resources.json 相同',
  JSON.stringify(await shownTitles('daily')) === JSON.stringify(titlesOf('daily')));

const anchors = await page.$$eval('a.res-link', (els) =>
  els.map((a) => ({ target: a.target, rel: a.rel, href: a.getAttribute('href') })));
ok('1 每個 a.res-link 的 target 是 _blank', anchors.length > 0 && anchors.every((a) => a.target === '_blank'));
ok('1 每個 a.res-link 的 rel 同時有 noopener 與 noreferrer',
  anchors.every((a) => /noopener/.test(a.rel) && /noreferrer/.test(a.rel)));
ok('1 每個 a.res-link 的網址是 https:', anchors.every((a) => /^https:/.test(a.href || '')));

ok('1 「我加的」分組存在', (await page.locator('.res-group[data-group="mine"]').count()) === 1);
ok('1 「我加的」空的時候有提示', /還沒有/.test(await page.textContent('.res-group[data-group="mine"] .hint')));

/* ───────────── 2. 加入、驗證 ───────────── */

await openAdd();
await page.fill('.res-url', 'www.example.org/mark-notes');
await page.fill('.res-name', MARK_TITLE);
await page.selectOption('.res-book', 'mrk');
await page.click('.res-save');
await page.waitForSelector('.res-group[data-group="mine"] .res-mine-row');
ok('2 加入後「我加的」列出那個名稱', (await shownTitles('mine')).includes(MARK_TITLE));
let mine = await mineLinks();
ok('2 儲存的連結只有一筆，網址補上 https://', mine.length === 1 && mine[0].url === MARK_URL);
ok('2 儲存的連結卷是 mrk', mine.length === 1 && mine[0].book === 'mrk');

// 同一個網址再加一次：顯示錯誤，不新增
await openAdd();
await page.fill('.res-url', MARK_URL);
await page.fill('.res-name', '再加一次');
await page.click('.res-save');
await page.waitForFunction(() => !document.querySelector('.res-err')?.hidden);
ok('2 重複的網址：.res-err 看得見', await page.isVisible('.res-err'));
ok('2 重複的網址：沒有新增第二筆', (await mineLinks()).length === 1);

// javascript: 網址：顯示錯誤，不存
await page.fill('.res-url', 'javascript:alert(1)');
await page.fill('.res-name', '壞的');
await page.click('.res-save');
await page.waitForFunction(() => !document.querySelector('.res-err')?.hidden
  && /開頭的網頁/.test(document.querySelector('.res-err').textContent));
ok('2 javascript: 網址：.res-err 看得見', await page.isVisible('.res-err'));
mine = await mineLinks();
ok('2 javascript: 網址：什麼都沒存', mine.length === 1 && !mine.some((m) => /^javascript:/i.test(m.url)));

// 名稱留空：用網站名稱
await page.fill('.res-url', SITE_URL);
await page.fill('.res-name', '');
await page.click('.res-save');
await page.waitForFunction(() => document.querySelectorAll('.res-group[data-group="mine"] .res-mine-row').length === 2);
mine = await mineLinks();
ok('2 名稱留空：標題是網站名稱 example.net',
  mine.some((m) => m.url === SITE_URL && m.title === 'example.net'));

/* ───────────── 3. 章末與今日福音的參考資料 ───────────── */

// 馬爾谷第一章：站內搜尋的連結，加上自己加的那一筆
await goHub('books');
await page.click('.bible-book[data-book="mrk"]');
await page.waitForSelector('.ch-btn[data-c="1"]');
await page.click('.ch-btn[data-c="1"]');
await page.waitForSelector('.v[data-key]');
await page.waitForSelector('section.res-ctx');
let cl = await ctxLinks();
ok('3 馬爾谷第一章：有馬爾谷福音自己的評論頁（data/resources.json 裡的網址）',
  bookUrl('mrk').length === 1 && cl.some((l) => l.href === bookUrl('mrk')[0]));
ok('3 data：瑪竇、馬爾谷、路加、若望、宗徒大事錄各有一個評論頁，網址都不同',
  ['mat', 'mrk', 'luk', 'jhn', 'act'].every((b) => bookUrl(b).length === 1)
  && new Set(['mat', 'mrk', 'luk', 'jhn', 'act'].map((b) => bookUrl(b)[0])).size === 5);
ok('3 馬爾谷第一章：有自己加的連結', cl.some((l) => l.href === MARK_URL));
ok('3 馬爾谷第一章：自己加的連結的網站旁寫著「我加的」',
  cl.some((l) => l.href === MARK_URL && l.site.includes('我加的')));

// 瑪竇第一章：只有瑪竇的評論，沒有馬爾谷的自己加的連結
await goHub('books');
await page.click('.bible-book[data-book="mat"]');
await page.waitForSelector('.ch-btn[data-c="1"]');
await page.click('.ch-btn[data-c="1"]');
await page.waitForSelector('.v[data-key]');
await page.waitForSelector('section.res-ctx');
cl = await ctxLinks();
ok('3 瑪竇第一章：有 claret-mat 的網址（與 data/resources.json 完全相同）',
  cl.some((l) => l.href === claretMatUrl));
ok('3 瑪竇第一章：沒有馬爾谷的自己加的連結', !cl.some((l) => l.href === MARK_URL));

// 瑪竇第五章：每一段直接連到網站上那一段的第一節（/shengjing-zh/瑪竇福音51/ 之類），一段一列
await goHub('books');
await page.click('.bible-book[data-book="mat"]');
await page.waitForSelector('.ch-btn[data-c="5"]');
await page.click('.ch-btn[data-c="5"]');
await page.waitForSelector('.res-passages');
const claret = res.links.find((l) => l.passage);
// clash：章節數字接在一起撞號的次數（見 data/resources.json 的 passageClash）
const verseUrl = (b, c, v, clash = 0) => claret.passage.replace('{book}', encodeURIComponent(claret.passageBooks[b]))
  .replace('{c}{v}', `${c}${v}${clash > 0 ? claret.passageClash.replace('{n}', clash + 1) : ''}`);
// 撞號的次數用讀經的經文檔算：同一支解析程式（頁面上的 parseBook）切章節，再數比這一節章數小、數字接起來一樣的節
const BOOK_FILES = { mat: 'matthew', mrk: 'mark', luk: 'luke', jhn: 'john', act: 'acts' };
const bookCache = {};
async function chaptersOf(b) {
  if (!bookCache[b]) {
    bookCache[b] = await page.evaluate(async (f) => parseBook(await (await fetch(f)).text()).chapters, `bible/${BOOK_FILES[b]}.md`);
  }
  return bookCache[b];
}
function clashIn(chapters, c, v) {
  const s = `${c}${v}`;
  let n = 0;
  for (let i = 1; i < s.length; i++) {
    const c2 = Number(s.slice(0, i));
    const v2s = s.slice(i);
    if (v2s.startsWith('0') || c2 >= c) continue;
    const list = chapters[c2];
    if (list && list.length && Number(v2s) <= (list[list.length - 1].to || list[list.length - 1].v)) n++;
  }
  return n;
}
const clashOf = async (b, c, v) => clashIn(await chaptersOf(b), c, v);
// 進到某一卷某一章，等指定的元素出來（預設是逐段的列）
async function openChapter(book, c, wait = '.res-passages') {
  await goHub('books');
  await page.click(`.bible-book[data-book="${book}"]`);
  await page.waitForSelector(`.ch-btn[data-c="${c}"]`);
  await page.click(`.ch-btn[data-c="${c}"]`);
  await page.waitForSelector(wait);
}
// 逐段的列：每一列的章與節、標題、經文連結（沒有就 null）、注釋連結（沒有就 null）
const passageRows = () => page.$$eval('.res-prow', (rows) => rows.map((r) => ({
  c: Number(r.dataset.c), v: Number(r.dataset.v),
  title: r.querySelector('.res-ptitle')?.textContent ?? '',
  href: r.querySelector('.res-passage')?.getAttribute('href') ?? null,
  note: r.querySelector('.res-note-jump')?.getAttribute('href') ?? null,
})));
// 注釋的網址：#:~:text=… 後面的文字片段，解開成一段一段的文字
const noteTexts = (href) => (href.split('#:~:')[1] || '').split('&').filter(Boolean)
  .map((s) => decodeURIComponent(s.replace(/^text=/, '')));
// 一段（從 c:v 開始）應該跳到注釋裡的哪些文字片段：從這一節往前一節一節找（每節先 - 後 –）；
// 章的前 12 節以內，再接上一章的最後一節往前找
async function expectedNoteTexts(book, c, v) {
  const out = [];
  const add = (cc, vv) => out.push(`${cc}:${vv}-`, `${cc}:${vv}–`);
  for (let w = v; w >= 1; w--) add(c, w);
  if (v <= 12 && c > 1) {
    const prev = (await chaptersOf(book))[c - 1];
    const last = prev && prev.length ? (prev[prev.length - 1].to || prev[prev.length - 1].v) : 0;
    for (let w = last; w >= 1; w--) add(c - 1, w);
  }
  return out;
}
// 每一列的注釋：網址是評論頁加上 #:~:，文字片段等於算出來的那一串
async function checkNotes(tag, book, rows) {
  for (const p of rows) {
    const label = `${tag}：${p.title.split(' ')[0]} 的注釋跳到注釋裡的那一段（文字片段正確）`;
    if (!p.note) { ok(label, false); continue; }
    const exp = await expectedNoteTexts(book, p.c, p.v);
    ok(label, p.note.startsWith(claretUrlOf(book) + '#:~:')
      && JSON.stringify(noteTexts(p.note)) === JSON.stringify(exp));
  }
}
// 頁面上每一個「注釋」按鈕：新分頁、rel、aria-label
async function checkNoteJumps(tag) {
  const all = await page.$$eval('.res-note-jump', (as) => as.map((a) => ({
    target: a.target, rel: a.rel, label: a.getAttribute('aria-label') || '',
  })));
  ok(`${tag}：每一個「注釋」按鈕（共 ${all.length} 個）是 _blank、rel 有 noopener noreferrer、aria-label 有「注釋」`,
    all.every((a) => a.target === '_blank' && /noopener/.test(a.rel) && /noreferrer/.test(a.rel) && a.label.includes('注釋')));
}
// 每一段的網址都要等於「章與節 + 撞號次數」算出來的網址
async function checkClash(tag, list, book) {
  for (const p of list) {
    const m = p.title.match(/^(\d+):(\d+)/);
    const label = `${tag}：${p.title.split(' ')[0]} 的網址與讀經文算出的撞號一致`;
    if (!m) { ok(label, false); continue; }
    const c = Number(m[1]);
    const v = Number(m[2]);
    ok(label, p.href === verseUrl(book, c, v, await clashOf(book, c, v)));
  }
}
const rows5 = await passageRows();
const pas = rows5.map((r) => ({ href: r.href, text: r.title }));
ok('3 瑪竇第五章：逐段的連結，第一段是 5:1-12 真福八端，連到 瑪竇福音51',
  pas.length >= 3 && pas[0].text === '5:1-12 真福八端' && pas[0].href === verseUrl('mat', 5, 1));
ok('3 瑪竇第五章：每一段的連結都不同，都在 /shengjing-zh/ 下', new Set(pas.map((x) => x.href)).size === pas.length
  && pas.every((x) => x.href.startsWith('https://www.bibleclaret.com/shengjing-zh/')));
ok('3 瑪竇第五章：小標題寫著網站名稱', (await page.textContent('.res-passages-h')) === claret.passageTitle);
// 每一段都有「經文」與「注釋」兩個按鈕；注釋跳到注釋裡的那一段
ok('3 瑪竇第五章：每一段都有「經文」與「注釋」兩個按鈕', rows5.length >= 3 && rows5.every((r) => r.href && r.note));
await checkNotes('3 瑪竇第五章', 'mat', rows5);
ok('3 瑪竇第五章：第一段的注釋網址裡有 5:1- 與 5:1–（text=5%3A1%2D&text=5%3A1%E2%80%93）',
  !!rows5[0]?.note && rows5[0].note.includes('text=5%3A1%2D&text=5%3A1%E2%80%93'));
await checkNoteJumps('3 瑪竇第五章');

// 今日福音：按日期的每日讀經連結（月日年各兩位）
const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const mmddyy = `${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getFullYear() % 100)}`;
await freshHome();
await page.waitForSelector('#bible-today:not([hidden])');
await page.click('#bible-today');
await page.waitForSelector('.bible-day-head');
await page.waitForSelector('section.res-ctx');
cl = await ctxLinks();
const daily = cl.map((l) => l.href).find((h) => /^https:\/\/bible\.usccb\.org\/bible\/readings\/\d{6}\.cfm$/.test(h || ''));
ok('3 今日福音：有 usccb 每日讀經的連結（六位數字）', !!daily);
ok(`3 今日福音：六位數字是今天的 MMDDYY（${mmddyy}）`,
  !!daily && daily.match(/readings\/(\d{6})\.cfm$/)?.[1] === mmddyy);
const todayRows = await passageRows();
const todayPas = todayRows.map((r) => r.href);
const firstVerse = await page.$eval('.bible-day-text .v[data-key]', (e) => e.dataset.key);
const todayBook = await page.evaluate(() => lectionaryDay(new Date()).gospel.book);
const [todayC, todayV] = firstVerse.split(':').map(Number);
if (todayBook === 'mrk') {
  // 馬爾谷沒有逐段的列，今日福音下面也就沒有
  ok(`3 今日福音是馬爾谷（${firstVerse}）：沒有逐段的列`, todayRows.length === 0 && (await page.locator('.res-prow').count()) === 0);
} else {
  const todayClash = await clashOf(todayBook, todayC, todayV);
  ok(`3 今日福音：一個連結直接到今天經文的第一節（${firstVerse}）`, todayPas.length === 1
    && todayPas[0] === verseUrl(todayBook, todayC, todayV, todayClash));
  if (todayBook === 'act') {
    ok(`3 今日福音是宗徒大事錄（${firstVerse}）：沒有「注釋」連結`, todayRows.length === 1 && !todayRows[0].note);
  } else {
    ok(`3 今日福音是 ${todayBook}（${firstVerse}）：一列，注釋連結（.res-note-jump）存在`, todayRows.length === 1 && !!todayRows[0].note);
    await checkNotes(`3 今日福音（${todayBook}）`, todayBook, todayRows);
    await checkNoteJumps(`3 今日福音（${todayBook}）`);
  }
}

/* ───────────── 3b. 章末逐段連結的撞號（瑪竇十一、路加十二、若望二十一、馬爾谷一） ───────────── */

// 瑪竇第十一章：11:1 接成 111，和 1:11 一樣，所以是 111-2；11:16 接成 1116，1:116 不存在，沒有撞號
await openChapter('mat', 11);
const m11 = await passageRows();
const p111 = m11.find((p) => p.title.startsWith('11:1-6'));
ok('3 瑪竇第十一章：11:1-6 的網址是 瑪竇福音111-2',
  !!p111 && p111.href === verseUrl('mat', 11, 1, 1) && decodeURIComponent(p111.href).endsWith('/shengjing-zh/瑪竇福音111-2/'));
const p1116 = m11.find((p) => p.title.startsWith('11:16'));
ok('3 瑪竇第十一章：11:16 的網址是 瑪竇福音1116',
  !!p1116 && p1116.href === verseUrl('mat', 11, 16, 0) && decodeURIComponent(p1116.href).endsWith('/shengjing-zh/瑪竇福音1116/'));
ok('3 瑪竇第十一章：每一段的網址書名後面沒有減號',
  m11.length > 0 && m11.every((p) => /\/shengjing-zh\/瑪竇福音\d+(-\d+)?\/$/.test(decodeURIComponent(p.href ?? ''))));
await checkClash('3 瑪竇第十一章', m11, 'mat');

// 瑪竇第十一章的注釋：11:16 不跨到第十章；11:7 要接上第十章的最後幾節
const r1116 = m11.find((p) => p.title.startsWith('11:16-24'));
const exp1116 = await expectedNoteTexts('mat', 11, 16);
const got1116 = r1116?.note ? noteTexts(r1116.note) : [];
ok('3 瑪竇第十一章：11:16-24 的注釋文字片段等於 11:16 往前（不含第十章）',
  JSON.stringify(got1116) === JSON.stringify(exp1116) && !got1116.some((t) => t.startsWith('10:')));
const r117 = m11.find((p) => p.title.startsWith('11:7-15'));
const exp117 = await expectedNoteTexts('mat', 11, 7);
const got117 = r117?.note ? noteTexts(r117.note) : [];
const ch10 = (await chaptersOf('mat'))[10];
const last10 = ch10 && ch10.length ? (ch10[ch10.length - 1].to || ch10[ch10.length - 1].v) : 0;
ok('3 瑪竇第十一章：11:7-15 的注釋文字片段等於 11:7 往前，最後是 10:1–（接上第十章）',
  JSON.stringify(got117) === JSON.stringify(exp117) && got117.at(-1) === '10:1–');
ok(`3 瑪竇第十一章：11:7-15 的注釋文字片段含第十章的最後一節 10:${last10}-`,
  got117.includes(`10:${last10}-`));
await checkNotes('3 瑪竇第十一章（注釋）', 'mat', m11.filter((p) => p.title.startsWith('11:16-24') || p.title.startsWith('11:7-15')));
await checkNoteJumps('3 瑪竇第十一章');

// 路加第十二章：12:1 接成 121，和 1:21 一樣，所以是 -121-2
await openChapter('luk', 12);
const l12 = await passageRows();
ok('3 路加第十二章：第一段是 12:1-，網址是 路加福音-121-2',
  l12.length > 0 && l12[0].title.startsWith('12:1-') && decodeURIComponent(l12[0].href ?? '').endsWith('/shengjing-zh/路加福音-121-2/'));
ok('3 路加第十二章：每一段的網址書名後面有減號',
  l12.length > 0 && l12.every((p) => /\/shengjing-zh\/路加福音-\d+(-\d+)?\/$/.test(decodeURIComponent(p.href ?? ''))));
await checkClash('3 路加第十二章', l12, 'luk');
await checkNotes('3 路加第十二章', 'luk', l12);
await checkNoteJumps('3 路加第十二章');

// 若望第二十一章：21:1 接成 211，和 2:11 一樣，所以是 -211-2
await openChapter('jhn', 21);
const j21 = await passageRows();
ok('3 若望第二十一章：第一段的網址是 若望福音-211-2',
  j21.length > 0 && decodeURIComponent(j21[0].href ?? '').endsWith('/shengjing-zh/若望福音-211-2/'));
await checkClash('3 若望第二十一章', j21, 'jhn');
await checkNotes('3 若望第二十一章', 'jhn', j21);
await checkNoteJumps('3 若望第二十一章');

// 宗徒大事錄第二章：有逐段的經文，沒有注釋（它的評論頁沒有逐段的小標題）
await openChapter('act', 2);
const a2 = await passageRows();
ok('3 宗徒大事錄第二章：有逐段的列，每一列都有「經文」連結', a2.length > 0 && a2.every((p) => p.href));
ok('3 宗徒大事錄第二章：沒有「注釋」連結（.res-note-jump 是 0）',
  (await page.locator('.res-note-jump').count()) === 0 && a2.every((p) => !p.note));

// 馬爾谷第一章：馬爾谷沒有逐段的列，章末只剩評論
await openChapter('mrk', 1, 'section.res-ctx');
ok('3 馬爾谷第一章：沒有逐段的列（.res-prow 是 0）', (await page.locator('.res-prow').count()) === 0);
const markCtx = await ctxLinks();
const markComm = res.links.find((l) => l.id === 'claret-mrk').url;
ok('3 馬爾谷第一章：章末仍有馬爾谷的評論連結（claret-mrk）', markCtx.some((l) => l.href === markComm));

/* ───────────── 4. 刪除 ───────────── */

await goHub('res');
await page.waitForSelector('.res-mine-row');
const markRow = page.locator('.res-mine-row', { has: page.locator(`a.res-link[href="${MARK_URL}"]`) });
await markRow.locator('.res-del').click();
await page.waitForFunction((u) => !document.querySelector(`.res-mine-row a.res-link[href="${u}"]`), MARK_URL);
ok('4 刪除後：清單裡沒有馬爾谷的那一筆',
  !(await page.locator(`.res-mine-row a.res-link[href="${MARK_URL}"]`).count()));
ok('4 刪除後：localStorage 沒有那一筆', !(await mineLinks()).some((m) => m.url === MARK_URL));
ok('4 刪除後：還剩 example.net 那一筆', (await mineLinks()).length === 1);

/* ───────────── 5. 備份：匯出、清掉、匯入 ───────────── */

const exported = await page.evaluate(() => window.resourcesExport());
ok('5 resourcesExport() 回傳 links 陣列', !!exported && Array.isArray(exported.links));
const n = exported?.links?.length ?? 0;
ok('5 匯出的連結數是 1', n === 1);

await page.evaluate(() => localStorage.clear());
await freshHome();
const imp1 = await page.evaluate((x) => window.resourcesImport(x), exported);
ok(`5 清掉後第一次匯入：{ links: ${n} }`, imp1 && imp1.links === n);
ok('5 匯入後 localStorage 的筆數與匯出時相同', (await mineLinks()).length === n);
const imp2 = await page.evaluate((x) => window.resourcesImport(x), exported);
ok('5 再匯入同一份：{ links: 0 }（不重複）', imp2 && imp2.links === 0);
ok('5 再匯入後筆數不變', (await mineLinks()).length === n);

const junk = await page.evaluate(() => window.resourcesImport({ links: [
  { url: 'javascript:alert(1)', title: 'x' }, { url: 'data:text/html,hi' }, { url: 'ftp://x.org/a' }, 'junk', null,
] }));
ok('5 匯入不合法的連結：{ links: 0 }', junk && junk.links === 0);
ok('5 匯入不合法的連結後筆數不變', (await mineLinks()).length === n);

/* ───────────── 7. 資源分頁沒有橫向捲動 ───────────── */

await goHub('res');
await page.waitForSelector('.res-group[data-group="mine"]');
const widths = await page.evaluate(() => ({
  sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
}));
ok(`7 資源分頁沒有橫向捲動（scrollWidth ${widths.sw} <= clientWidth ${widths.cw}）`, widths.sw <= widths.cw);

ok('no page errors', errors.length === 0);
if (errors.length) console.log(`       ${errors.join('; ')}`);
ok('nothing left the device', outbound.length === 0);
if (outbound.length) console.log(`       ${outbound.join('\n       ')}`);

console.log(`\n${checks} checks, ${failures} failed`);
await browser.close();
process.exit(failures ? 1 : 0);
