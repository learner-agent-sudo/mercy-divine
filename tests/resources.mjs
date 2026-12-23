// 參考資料：讀經的「資源」分頁、章末與今日福音的參考連結、自己加的連結（新增、驗證、刪除、備份）。
// 不點任何會開外部網站的連結，只讀它的 href；所有對外的請求都記下來，最後要是零。
import { chromium } from 'playwright';
import { BASE, CHROME, launch } from './helpers.mjs';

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
// 每一列的注釋（性質檢查）：網址是評論頁加上 #:~:；文字片段 1 到 16 個，每個都是 c:v（沒有減號）；
// 第一個是這一節本身；由大到小；每一個都是「同一章、節不大於這一節」，或（只在 v<=12 且 c>1）「前一章、節不大於前一章的最後一節」
async function checkNotes(tag, book, rows) {
  const ch = await chaptersOf(book);
  for (const p of rows) {
    const label = `${tag}：${p.title.split(' ')[0]} 的注釋（網址正確、1–16 段、c:v 格式、第一段是本節、由大到小、範圍正確）`;
    if (!p.note) { ok(label, false); continue; }
    const texts = noteTexts(p.note);
    const prev = ch[p.c - 1];
    const lastPrev = prev && prev.length ? (prev[prev.length - 1].to || prev[prev.length - 1].v) : 0;
    const parsed = texts.map((t) => { const m = t.match(/^(\d+):(\d+)$/); return m ? { c: Number(m[1]), v: Number(m[2]) } : null; });
    const allowed = (x) => x && ((x.c === p.c && x.v <= p.v)
      || (p.v <= 12 && p.c > 1 && x.c === p.c - 1 && x.v <= lastPrev));
    const descending = parsed.every((x, i) => i === 0 || (x && parsed[i - 1]
      && x.c * 1000 + x.v < parsed[i - 1].c * 1000 + parsed[i - 1].v));
    ok(label, p.note.startsWith(claretUrlOf(book) + '#:~:')
      && texts.length >= 1 && texts.length <= 16
      && texts.every((t) => /^\d+:\d+$/.test(t))
      && texts[0] === `${p.c}:${p.v}`
      && descending
      && parsed.every(allowed));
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
ok('3 瑪竇第五章：第一段的注釋第一段是 5:1，網址裡沒有減號（%2D、%E2%80%93）',
  !!rows5[0]?.note && noteTexts(rows5[0].note)[0] === '5:1' && !/%2D|%E2%80%93/i.test(rows5[0].note));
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

// 瑪竇第十一章的注釋：11:16 只到 11:1（不跨到第十章）；11:7 要接上第十章的最後一節
const r1116 = m11.find((p) => p.title.startsWith('11:16-24'));
const exp1116 = Array.from({ length: 16 }, (_, i) => `11:${16 - i}`);
ok('3 瑪竇第十一章：11:16-24 的注釋正好是 11:16 到 11:1 共 16 段（不含第十章）',
  JSON.stringify(r1116?.note ? noteTexts(r1116.note) : []) === JSON.stringify(exp1116));
const r117 = m11.find((p) => p.title.startsWith('11:7-15'));
const got117 = r117?.note ? noteTexts(r117.note) : [];
const ch10 = (await chaptersOf('mat'))[10];
const last10 = ch10 && ch10.length ? (ch10[ch10.length - 1].to || ch10[ch10.length - 1].v) : 0;
ok('3 瑪竇第十一章：11:7-15 的注釋第一段是 11:7，後面接上第十章的段落',
  got117[0] === '11:7' && got117.some((t) => t.startsWith('10:')));
ok(`3 瑪竇第十一章：11:7-15 的注釋含第十章的最後一節 10:${last10}`,
  got117.includes(`10:${last10}`));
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

// 路加第十二章的注釋（固定的結果，照 Chrome 只看前 16 個文字片段的規則算出來）
const noteOf = (prefix) => { const p = l12.find((x) => x.title.startsWith(prefix)); return p?.note ? noteTexts(p.note) : []; };
const exp1222 = ['12:22', '12:21', '12:20', '12:19', '12:18', '12:17', '12:16', '12:15', '12:14', '12:13', '12:12', '12:11', '12:10', '12:9', '12:8', '12:1'];
ok('3 路加第十二章：12:22-31 的注釋正好是 12:22 … 12:8 加上 12:1（16 段）',
  JSON.stringify(noteOf('12:22-31')) === JSON.stringify(exp1222));
const g1232 = noteOf('12:32-34');
ok('3 路加第十二章：12:32-34 的注釋 16 段，第一段 12:32，含 12:22、12:13、12:1',
  g1232.length === 16 && g1232[0] === '12:32' && ['12:22', '12:13', '12:1'].every((t) => g1232.includes(t)));
const g121 = noteOf('12:1-12');
ok('3 路加第十二章：12:1-12 的注釋 16 段，第一段 12:1，其餘都是第十一章，含 11:54',
  g121.length === 16 && g121[0] === '12:1' && g121.slice(1).every((t) => t.startsWith('11:')) && g121.includes('11:54'));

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

/* ───────────── 3c. 按「注釋」：跳到注釋裡包含那一節的那一段（假的注釋頁，不連網） ───────────── */

{
  // 假的注釋頁：每一段是一個小標題（例如「11:1-13」）加上一大段說明文字；Chrome 應該停在包含那一節的那一段
  const PAGES = {
    '路加福音-聖經評論': ['11:1-13', '11:14-36', '11:37-54', '12:4-12', '12:13-34', '12:35-48', '12:49-59', '13:1-9', '13:10-21'],
    '瑪竇福音-聖經評論': ['10:1-15', '10:16-33', '10:34-11:1', '11:2-19', '11:20-24', '11:25-30', '12:1-14'],
    '若望福音-聖經評論': ['20:19-31', '21:1-14', '21:15-19', '21:20-25'],
  };
  const commentaryPage = (heads) => '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
    + '<style>::target-text{background-color:rgb(255,0,255);color:#000}</style>'
    + '<body style="font:16px sans-serif"><h1>導言</h1>' + '<p>' + '注釋的說明文字。'.repeat(300) + '</p>'
    + heads.map((h) => `<h3>${h} 標題</h3><p>${'注釋的說明文字。'.repeat(120)}</p>`).join('')
    + '</body>';
  // 一節應該落在哪一段：開頭（- 之前）不大於這一節的最後一個小標題
  const startOf = (h) => { const [c, v] = h.split('-')[0].split(':').map(Number); return c * 1000 + v; };
  const expectedHeading = (heads, c, v) => {
    let best = null;
    for (const h of heads) if (startOf(h) <= c * 1000 + v) best = h;
    return best ?? '(top of page)';
  };

  const cb = await chromium.launch({
    executablePath: CHROME,
    env: { ...process.env, LANG: process.env.LANG || 'C.UTF-8' },
    // 所有沒有被攔下來的連線都死在本機的假代理：不會碰到真的網站（Chrome 點連結時會先預先連線）
    proxy: { server: 'http://127.0.0.1:9', bypass: 'localhost,127.0.0.1' },
  });
  const cctx = await cb.newContext({ viewport: { width: 393, height: 852 }, locale: 'zh-TW' });
  const routed = [];
  let taps = 0;     // 按了幾次「注釋」：每按一次，應該剛好送出一頁假的注釋頁
  let serve = null; // 只給下一次點擊用：{ key, heads }，用完就清掉
  let strayAll = 0; // 所有分頁裡，螢光標記落在小標題以外的列數（應該是零）
  await cctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) => {
    const u = new URL(route.request().url());
    const path = decodeURIComponent(u.pathname);
    const key = Object.keys(PAGES).find((k) => path.includes(k));
    if (u.hostname === 'www.bibleclaret.com' && key) {
      routed.push({ host: u.hostname, tiny: false });
      const heads = serve && serve.key === key ? serve.heads : PAGES[key];
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: commentaryPage(heads) });
    }
    routed.push({ host: u.hostname, tiny: true });
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><meta charset="utf-8"><p>其他頁面</p>' });
  });

  const app3c = await cctx.newPage();
  // 只用來把截圖解碼成像素（不載入任何網站）
  const px = await cctx.newPage();
  // 截圖裡洋紅色（螢光標記）的每一列：[y, 最左 x, 最右 x]
  const magentaRows = (b64) => px.evaluate(async (b) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const rows = [];
    for (let y = 0; y < c.height; y++) {
      let lo = -1, hi = -1;
      for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4; if (d[i] > 230 && d[i + 1] < 40 && d[i + 2] > 230) { if (lo < 0) lo = x; hi = x; } }
      if (lo >= 0) rows.push([y, lo, hi]);
    }
    return rows;
  }, b64);
  const appOutbound = [];
  const appOrigin = new URL(BASE).origin;
  app3c.on('request', (r) => {
    let o;
    try { o = new URL(r.url()).origin; } catch { o = 'invalid'; }
    if (o !== appOrigin) appOutbound.push(r.url());
  });

  // 進到某一卷某一章（同 openChapter，但用這個瀏覽器的頁面）
  async function openChapter3c(book, c) {
    // 先清掉歷史紀錄裡留著的畫面，不然會還原到上次的那一頁（同 freshHome）
    await app3c.goto(BASE, { waitUntil: 'networkidle' });
    await app3c.evaluate(() => history.replaceState(null, ''));
    await app3c.goto(BASE, { waitUntil: 'networkidle' });
    await app3c.waitForSelector('#view-home.active');
    await app3c.click('#bible-open');
    await app3c.waitForSelector('.bible-tab');
    await app3c.click('.bible-tab[data-tab="books"]');
    await app3c.click(`.bible-book[data-book="${book}"]`);
    await app3c.waitForSelector(`.ch-btn[data-c="${c}"]`);
    await app3c.click(`.ch-btn[data-c="${c}"]`);
    await app3c.waitForSelector('.res-prow .res-note-jump');
  }
  // 點第 i 列的「注釋」：等新分頁載入、等捲動，回傳新分頁捲了多少、畫面中間最近的小標題
  async function tapNote(i) {
    const link = app3c.locator('.res-prow').nth(i).locator('.res-note-jump');
    await link.scrollIntoViewIfNeeded();
    taps++;
    const [tab] = await Promise.all([cctx.waitForEvent('page'), link.click()]);
    await tab.waitForLoadState('load');
    await tab.waitForFunction(() => scrollY > 0, null, { timeout: 3000 }).catch(() => {});
    await tab.waitForTimeout(300);
    const res3c = await tab.evaluate(() => {
      const mid = innerHeight / 2;
      let best = null;
      let d = Infinity;
      for (const h of document.querySelectorAll('h3')) {
        const b = h.getBoundingClientRect();
        if (b.bottom <= 0 || b.top >= innerHeight) continue; // 只看畫面裡的
        const dd = Math.abs((b.top + b.bottom) / 2 - mid);
        if (dd < d) { d = dd; best = h; }
      }
      return { y: scrollY, h: best ? best.textContent.replace(/ 標題$/, '') : null };
    });
    // 使用者真正看到的：文字片段的螢光標記（洋紅色）落在哪一個小標題的經節號上
    const rows = await magentaRows((await tab.screenshot()).toString('base64'));
    const heads = await tab.evaluate(() => [...document.querySelectorAll('h3')].map((h) => {
      const txt = h.textContent;
      const sp = txt.indexOf(' ');
      const w = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
      const t = w.nextNode();
      const rr = document.createRange(); rr.setStart(t, 0); rr.setEnd(t, sp);
      const hb = h.getBoundingClientRect(), rb = rr.getBoundingClientRect();
      return { ref: txt.slice(0, sp), top: hb.top, bottom: hb.bottom, rl: rb.left, rr: rb.right };
    }));
    const litSet = new Set();
    let offRef = 0, stray = 0;
    for (const [y, lo, hi] of rows) {
      const hd = heads.find((x) => y >= x.top && y < x.bottom);
      if (!hd) { stray++; continue; }
      litSet.add(hd.ref);
      if (lo < hd.rl - 2 || hi > hd.rr + 2) offRef++; // 標記跑到標題文字上，不只是經節號
    }
    strayAll += stray;
    await tab.close();
    return { ...res3c, lit: [...litSet], offRef, stray, magenta: rows.length };
  }
  const rowsOf = () => app3c.$$eval('.res-prow', (rs) => rs.map((r) => ({
    c: Number(r.dataset.c), v: Number(r.dataset.v),
    title: r.querySelector('.res-ptitle')?.textContent ?? '',
    note: !!r.querySelector('.res-note-jump'),
  })));

  for (const [book, c, key] of [['luk', 12, '路加福音-聖經評論'], ['mat', 11, '瑪竇福音-聖經評論'], ['jhn', 21, '若望福音-聖經評論']]) {
    await openChapter3c(book, c);
    const rows = await rowsOf();
    for (let i = 0; i < rows.length; i++) {
      const p = rows[i];
      if (!p.note) continue;
      const want = expectedHeading(PAGES[key], p.c, p.v);
      const r3 = await tapNote(i);
      const got = r3.y < 5 ? '(top of page)' : (r3.h ?? '(none)');
      ok(`3c ${p.title.split(' ')[0]} 按「注釋」：跳到 ${want}（實際 ${got}）`, got === want);
      ok(`3c ${p.title.split(' ')[0]} 按「注釋」：螢光標記在 ${want} 的經節上（實際 ${r3.lit.join('+') || '沒有'}）`,
        want === '(top of page)' ? r3.lit.length === 0 : (r3.lit.length === 1 && r3.lit[0] === want && r3.offRef === 0));
    }
  }

  // 反例：注釋頁沒有包含這一節的小標題，分頁應該停在最上面
  await openChapter3c('luk', 12);
  serve = { key: '路加福音-聖經評論', heads: ['99:1-5'] };
  const neg = await tapNote(0);
  serve = null;
  ok(`3c 反例：注釋頁沒有對應的小標題時，分頁停在最上面（scrollY ${Math.round(neg.y)}）`, neg.y === 0);
  ok(`3c 反例：注釋頁沒有對應的小標題時，沒有任何螢光標記（洋紅 ${neg.magenta} 列）`, neg.magenta === 0);
  ok(`3c 所有注釋的螢光標記都落在經節號上，沒有落在別處（落在外面 ${strayAll} 列）`, strayAll === 0);

  const served = routed.filter((r) => !r.tiny).length;
  ok(`3c 每按一次「注釋」，剛好送出一頁假的注釋頁（按了 ${taps} 次，送出 ${served} 頁）`,
    taps > 0 && served === taps);
  ok('3c 這個瀏覽器的應用程式頁面沒有對外（非 localhost）的請求', appOutbound.length === 0);
  if (appOutbound.length) console.log(`       ${appOutbound.join('\n       ')}`);

  await cb.close();
}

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
