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

// 瑪竇第五章：每一段直接連到網站上那一段的第一節（/shengjing-zh/瑪竇福音-51/ 之類），一段一個
await goHub('books');
await page.click('.bible-book[data-book="mat"]');
await page.waitForSelector('.ch-btn[data-c="5"]');
await page.click('.ch-btn[data-c="5"]');
await page.waitForSelector('.res-passages');
const claret = res.links.find((l) => l.passage);
const verseUrl = (b, c, v) => claret.passage.replace('{book}', encodeURIComponent(claret.passageBooks[b])).replace('{c}{v}', `${c}${v}`);
const pas = await page.$$eval('.res-passage', (as) => as.map((a) => ({ href: a.getAttribute('href'), text: a.querySelector('.res-title').textContent })));
ok('3 瑪竇第五章：逐段的連結，第一段是 5:1-12 真福八端，連到 瑪竇福音-51',
  pas.length >= 3 && pas[0].text === '5:1-12 真福八端' && pas[0].href === verseUrl('mat', 5, 1));
ok('3 瑪竇第五章：每一段的連結都不同，都在 /shengjing-zh/ 下', new Set(pas.map((x) => x.href)).size === pas.length
  && pas.every((x) => x.href.startsWith('https://www.bibleclaret.com/shengjing-zh/')));
ok('3 瑪竇第五章：小標題寫著網站名稱', (await page.textContent('.res-passages-h')) === claret.passageTitle);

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
const todayPas = await page.$$eval('.res-passage', (as) => as.map((a) => a.getAttribute('href')));
const firstVerse = await page.$eval('.bible-day-text .v[data-key]', (e) => e.dataset.key);
const todayBook = await page.evaluate(() => lectionaryDay(new Date()).gospel.book);
ok(`3 今日福音：一個連結直接到今天經文的第一節（${firstVerse}）`, todayPas.length === 1
  && todayPas[0] === verseUrl(todayBook, ...firstVerse.split(':').map(Number)));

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
