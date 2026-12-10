// 匯入的備份檔可能來自他處，不應因此對外連線或寫入異常資料。
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BASE, launch } from './helpers.mjs';
const ok = (l, p) => { console.log(`${p ? 'PASS' : 'FAIL ***'}  ${l}`); if (!p) failures++; };
let failures = 0;

const dir = mkdtempSync(join(tmpdir(), 'mercy-import-'));
const write = (name, obj) => { const p = join(dir, name); writeFileSync(p, JSON.stringify(obj)); return p; };

const { browser, page, errors } = await launch();
const outbound = [];
page.on('request', (r) => { if (new URL(r.url()).hostname !== 'localhost') outbound.push(r.url()); });

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.click('[data-go="settings"]');

// 圖片欄位放的是遠端網址，不是內嵌圖片
const hostile = write('hostile.json', {
  app: 'mercy-divine', version: 2,
  records: [{ id: 'a', ts: new Date().toISOString(), mode: 'guided', secs: 60, note: 'ok' }],
  pictures: { evil: 'http://198.51.100.7/pixel.png' },
  pictureRoles: { home: 'evil' },
});
await page.setInputFiles('#import-file', hostile);
await page.waitForTimeout(1000);
ok('no request made to the remote host', outbound.length === 0);
ok('the bogus picture is not adopted', await page.evaluate(
  () => !JSON.parse(localStorage.getItem('mercy.settings.v1')).pictures.home));
ok('the valid record still imports', await page.evaluate(
  () => JSON.parse(localStorage.getItem('mercy.records.v1')).length === 1));

// 型別與長度異常
const messy = write('messy.json', {
  app: 'mercy-divine', version: 2,
  records: [
    { id: 'b', ts: 'not-a-date', mode: 'guided', secs: 1, note: 'bad date' },
    { id: 'c', ts: new Date().toISOString(), mode: '<script>', secs: -99999, note: 'x'.repeat(5000) },
  ],
  pictures: {}, pictureRoles: { 'made-up-slot': 'zzz' },
});
await page.setInputFiles('#import-file', messy);
await page.waitForTimeout(900);
const state = await page.evaluate(() => ({
  records: JSON.parse(localStorage.getItem('mercy.records.v1')),
  pictures: JSON.parse(localStorage.getItem('mercy.settings.v1')).pictures,
}));
ok('a record with an unparseable date is skipped', !state.records.some((r) => r.id === 'b'));
const c = state.records.find((r) => r.id === 'c');
ok('an unknown mode falls back to guided', c && c.mode === 'guided');
ok('a negative duration is clamped', c && c.secs >= 0);
ok('an overlong note is truncated', c && c.note.length === 80);
ok('an unknown picture slot is dropped', !('made-up-slot' in state.pictures));

// 完全不是備份檔
await page.setInputFiles('#import-file', write('junk.json', { hello: 'world' }));
await page.waitForTimeout(700);
ok('a file that is not a backup is refused', await page.evaluate(
  () => JSON.parse(localStorage.getItem('mercy.records.v1')).length === 2));

// 行事曆與紀錄仍可正常繪製
await page.click('#view-settings [data-go="home"]');
await page.click('[data-go="history"]');
ok('history still renders', await page.locator('#log li').count() >= 1);
ok('no Invalid Date leaks into the log', !(await page.textContent('#log')).includes('NaN'));

// 參考連結：備份裡的網址只存起來，匯入與顯示都不連上那些網站；不是 http(s) 的一律不收
await page.goBack();
await page.waitForSelector('#view-home.active');
await page.click('[data-go="settings"]');
const links = write('links.json', {
  app: 'mercy-divine', version: 7, records: [],
  resources: { links: [
    { title: '好的連結', url: 'https://198.51.100.9/commentary', book: 'mat' },
    { title: 'js', url: 'javascript:alert(1)' },
    { title: 'data', url: 'data:text/html,<script>alert(1)</script>' },
    { title: 'x'.repeat(500), url: 'http://198.51.100.10/long', book: '../../etc' },
    'junk', null,
  ] },
});
await page.setInputFiles('#import-file', links);
await page.waitForTimeout(900);
const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('mercy.resources.v1') || '{"links":[]}').links);
ok('only the two http(s) links are kept', kept.length === 2 && kept.every((l) => /^https?:\/\//.test(l.url)));
ok('an overlong title is cut and an unknown book is dropped', kept[1] && kept[1].title.length === 80 && kept[1].book === '');
// 打開資源分頁與瑪竇福音的一章：連結畫出來了，但沒有任何對外的連線
await page.click('#view-settings [data-go="home"]');
await page.click('#bible-open');
await page.waitForSelector('.bible-tab');
await page.click('.bible-tab[data-tab="res"]');
await page.waitForSelector('.res-mine-group .res-link');
ok('the imported links are listed', (await page.locator('.res-mine-group .res-link').count()) === 2);
await page.click('.bible-tab[data-tab="books"]');
await page.click('.bible-book[data-book="mat"]');
await page.click('.ch-btn[data-c="1"]');
await page.waitForSelector('.res-ctx');
ok('and the Matthew one shows at the end of a chapter', (await page.locator('.res-ctx a[href="https://198.51.100.9/commentary"]').count()) === 1);
ok('still no request made to any remote host', outbound.length === 0);

console.log(errors.length ? 'ERRORS: ' + errors.join('; ') : 'no console errors');
await browser.close();
process.exit(failures || errors.length ? 1 : 0);
