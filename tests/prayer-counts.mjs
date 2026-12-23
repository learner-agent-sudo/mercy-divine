// 首頁祈禱卡片：選哪一套經文，「今日」「連續天數」「本月次數」「累計次數」就只算那一套；善功頁兩套都加在一起。
import { BASE, launch } from './helpers.mjs';
const ok = (l, p) => { checks++; console.log(`${p ? 'PASS' : 'FAIL ***'}  ${l}`); if (!p) failures++; };
let failures = 0;
let checks = 0;

const { browser, page, errors } = await launch();
await page.goto(BASE, { waitUntil: 'networkidle' });

// 用本地的日期做時間，測試不依賴現在幾點：今天 00:01 起，昨天與三天前都是中午
const today = (min = 0) => { const d = new Date(); d.setHours(0, 1 + min, 0, 0); return d.toISOString(); };
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(12, 0, 0, 0); return d.toISOString(); };
const sameMonthAsToday = (iso) => {
  const d = new Date(iso), t = new Date();
  return d.getFullYear() === t.getFullYear() && d.getMonth() === t.getMonth();
};
const seed = (recs) => page.evaluate((r) => localStorage.setItem('mercy.records.v1', JSON.stringify(r)), recs);

// 首頁卡片現在的樣子
const card = () => page.evaluate(() => {
  const st = document.querySelector('#today-state');
  const stats = {};
  for (const s of document.querySelectorAll('#home-stats .stat')) {
    stats[s.querySelector('span').textContent.trim()] = Number(s.querySelector('b').textContent.trim());
  }
  return {
    title: document.querySelector('.home-title').textContent.trim(),
    today: st.textContent.trim(),
    done: st.classList.contains('done'),
    streak: stats['連續天數'], month: stats['本月次數'], total: stats['累計次數'],
    chipDone: (document.querySelector('#home-today .today-chip[data-key="prayer"]')?.getAttribute('class') || '').split(/\s+/).includes('is-done'),
  };
});
const pick = (name) => page.locator('#set-picker button', { hasText: new RegExp(`^${name}$`) }).click();

/* ───────────── 情境 1：兩套經文都有紀錄，來回切換 ───────────── */

await seed([
  { id: 'c1', ts: today(0), mode: 'guided', secs: 600, note: '', set: 'chaplet', mystery: null },
  { id: 'c2', ts: daysAgo(1), mode: 'guided', secs: 600, note: '', mystery: null },            // 舊紀錄：沒有 set，算慈悲串經
  { id: 'r1', ts: today(1), mode: 'guided', secs: 900, note: '', set: 'rosary', mystery: 'joyful' },
  { id: 'r2', ts: today(2), mode: 'guided', secs: 900, note: '', set: 'rosary', mystery: 'joyful' },
  { id: 'r3', ts: daysAgo(3), mode: 'guided', secs: 900, note: '', set: 'rosary', mystery: 'joyful' },
]);
await page.reload({ waitUntil: 'networkidle' });

await pick('慈悲串經');
let c = await card();
ok('情境1 選慈悲串經：卡片標題是「救主慈悲串經」', c.title === '救主慈悲串經');
ok('情境1 慈悲串經：今日已誦念 1 次（玫瑰經不算）', c.today === '今日已誦念 1 次' && c.done);
ok('情境1 慈悲串經：連續天數 2（舊紀錄算慈悲串經）', c.streak === 2);
const chapletMonth = 1 + (sameMonthAsToday(daysAgo(1)) ? 1 : 0);
ok(`情境1 慈悲串經：本月次數 ${chapletMonth}`, c.month === chapletMonth);
ok('情境1 慈悲串經：累計次數 2', c.total === 2);

await pick('玫瑰經');
let r = await card();
ok('情境1 選玫瑰經：卡片標題是「玫瑰經」', r.title === '玫瑰經');
ok('情境1 玫瑰經：今日已誦念 2 次（慈悲串經不算）', r.today === '今日已誦念 2 次' && r.done);
ok('情境1 玫瑰經：連續天數 1（昨天沒有念玫瑰經）', r.streak === 1);
const rosaryMonth = 2 + (sameMonthAsToday(daysAgo(3)) ? 1 : 0);
ok(`情境1 玫瑰經：本月次數 ${rosaryMonth}`, r.month === rosaryMonth);
ok('情境1 玫瑰經：累計次數 3', r.total === 3);

await pick('慈悲串經');
c = await card();
ok('情境1 再選慈悲串經：數字回到慈悲串經的', c.title === '救主慈悲串經' && c.today === '今日已誦念 1 次' && c.streak === 2 && c.month === chapletMonth && c.total === 2);

await pick('玫瑰經');
await page.reload({ waitUntil: 'networkidle' });
r = await card();
ok('情境1 重新整理後：還是玫瑰經，數字也是玫瑰經的',
  r.title === '玫瑰經' && r.today === '今日已誦念 2 次' && r.streak === 1 && r.month === rosaryMonth && r.total === 3);
ok('情境1 玫瑰經：今天的一格（祈禱）已打勾', r.chipDone);
await pick('慈悲串經');
c = await card();
ok('情境1 慈悲串經：今天的一格（祈禱）也已打勾', c.chipDone);

// 善功頁：兩套經文的次數加在一起
await page.click('.home-deeds');
await page.waitForSelector('#view-history.active');
const hist = ((await page.textContent('#history-stats')) || '').replace(/\s+/g, '');
// 連續天數 2（今天、昨天）、善功天數 3（加上三天前）、累計善功 5（兩套經文的五次都算）
ok(`情境1 善功頁：兩套加起來，連續 2 天、3 個善功天、5 次累計善功（實際 ${hist}）`, hist === '2連續天數3善功天數5累計善功');

/* ───────────── 情境 2：只有一次慈悲串經，玫瑰經那一頁不能跟著打勾 ───────────── */

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await seed([{ id: 'c1', ts: today(0), mode: 'guided', secs: 600, note: '', set: 'chaplet', mystery: null }]);
await page.reload({ waitUntil: 'networkidle' });

await pick('玫瑰經');
r = await card();
ok('情境2 玫瑰經：今日尚未誦念（沒有 done）', r.today === '今日尚未誦念' && !r.done);
ok('情境2 玫瑰經：累計次數 0', r.total === 0);

await pick('慈悲串經');
c = await card();
ok('情境2 慈悲串經：今日已誦念 1 次（有 done）', c.today === '今日已誦念 1 次' && c.done);

console.log(errors.length ? 'ERRORS: ' + errors.join('; ') : 'no console errors');
ok('沒有 console 錯誤或頁面錯誤', errors.length === 0);
await browser.close();
console.log(`\n${checks} checks, ${failures} failed`);
process.exit(failures ? 1 : 0);
