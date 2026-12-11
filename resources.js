/* 參考資料：讀經用的外部網站連結（聖經評論、每日讀經等）。
   內建的在 data/resources.json；自己加的存在 mercy.resources.v1，放進備份。
   只存名稱、網址和一句說明，不抓、不存網站的內容：內容的版權屬於各網站，按了才用瀏覽器打開。
   畫面上也不載入網站的任何東西（沒有小圖示、沒有預覽），所以顯示清單或匯入備份都不會連上網。
   讀經的「資源」分頁、章末與今日福音的「參考資料」由 bible.js 呼叫這裡畫出。
   整份包在函式裡，只把用得到的幾個名稱放到全域。 */
(() => {
'use strict';

const K_RES = 'mercy.resources.v1';
const BOOKS = [['mat', '瑪竇福音'], ['mrk', '馬爾谷福音'], ['luk', '路加福音'], ['jhn', '若望福音'], ['act', '宗徒大事錄']];
const BOOK_NAME = Object.fromEntries(BOOKS);
const MAX_MINE = 200;          // 自己加的最多幾個
const MAX_URL = 1000;
const ID_RE = /^[\w-]{1,40}$/;

/* ── 小工具 ───────────────────────────────────────── */
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
function btn(text, cls, fn) {
  const b = el('button', cls, text);
  b.type = 'button';
  if (fn) b.addEventListener('click', fn);
  return b;
}
// 只收 http、https 的網址（javascript:、data: 之類一律不要）；沒寫開頭的當作 https://
function cleanUrl(raw) {
  let s = str(raw, MAX_URL);
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (!u.hostname || !u.hostname.includes('.')) return null;
  return u.href.length <= MAX_URL ? u.href : null;
}
const siteOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const mmddyy = (key) => { const [y, m, d] = key.split('-'); return `${m}${d}${y.slice(2)}`; };

/* ── 內建的（data/resources.json）──────────────────── */
let data = null;
let loadPromise = null;
function build(raw) {
  const groups = (Array.isArray(raw && raw.groups) ? raw.groups : [])
    .filter((g) => g && ID_RE.test(g.id) && typeof g.title === 'string').map((g) => ({ id: g.id, title: str(g.title, 40) }));
  const links = (Array.isArray(raw && raw.links) ? raw.links : []).map((l) => {
    if (!l || !ID_RE.test(l.id)) return null;
    const url = cleanUrl(l.url);
    if (!url) return null;
    const tpl = (t, mark) => (typeof t === 'string' && t.includes(mark) && cleanUrl(t.replace(mark, 'x')) ? t : null);
    // passage：某一段經文在網站上的頁面；passageBooks 是各卷在網站上的書名
    const names = {};
    for (const [b, n] of Object.entries(l.passageBooks && typeof l.passageBooks === 'object' ? l.passageBooks : {})) {
      if (BOOK_NAME[b] && typeof n === 'string' && n) names[b] = n.slice(0, 20);
    }
    const passage = typeof l.passage === 'string' && l.passage.includes('{book}') && l.passage.includes('{c}{v}')
      && cleanUrl(l.passage.replace('{book}', 'x').replace('{c}{v}', '1')) ? l.passage : null;
    // passageClash：章節數字接在一起撞號時（11:1 與 1:11 都是 111），後面那一節多加的字，例如 -{n} → 111-2
    const clash = typeof l.passageClash === 'string' && /^[\w-]{0,4}\{n\}[\w-]{0,4}$/.test(l.passageClash) ? l.passageClash : null;
    // passageFind：注釋頁上每一段小標題開頭的寫法，例如 {c}:{v}（「1:26-38 天使宣告耶穌的誕生」）；
    // 不帶減號，- – － 都配得到，1:2 也不會配到 1:26 裡面（Chrome 要求前後是字的邊界）
    const find = (Array.isArray(l.passageFind) ? l.passageFind : [])
      .filter((t) => typeof t === 'string' && t.length <= 16 && t.includes('{c}') && t.includes('{v}') && !/[&#]/.test(t)).slice(0, 3);
    return {
      id: l.id, group: str(l.group, 40), title: str(l.title, 80), url, site: siteOf(url), note: str(l.note, 200),
      books: (Array.isArray(l.books) ? l.books : []).filter((b) => BOOK_NAME[b]),
      search: tpl(l.search, '{q}'), query: str(l.query, 40), daily: tpl(l.daily, '{mmddyy}'),
      passage: passage && Object.keys(names).length ? passage : null, passageBooks: names, passageTitle: str(l.passageTitle, 60),
      passageClash: clash, passageFind: find,
    };
  }).filter(Boolean);
  data = { groups, links };
  return data;
}
async function fetchData() {
  let packed = null;
  try { packed = inlineJSON('data-resources'); } catch { packed = null; }   // 單檔預覽版嵌在頁面裡
  if (packed) return packed;
  const r = await fetch('data/resources.json');
  if (!r.ok) throw new Error('data/resources.json');
  return r.json();
}
function load() {
  if (!loadPromise) loadPromise = fetchData().then(build).catch((e) => { loadPromise = null; throw e; });
  return loadPromise;
}

/* ── 自己加的（mercy.resources.v1）───────────────────── */
function cleanMine(r) {
  if (!r || typeof r !== 'object') return null;
  const url = cleanUrl(r.url);
  if (!url) return null;
  const at = typeof r.at === 'string' && !Number.isNaN(Date.parse(r.at)) ? new Date(Date.parse(r.at)).toISOString() : new Date(0).toISOString();
  return {
    id: typeof r.id === 'string' && ID_RE.test(r.id) ? r.id : `m${Date.parse(at).toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    title: str(r.title, 80) || siteOf(url), url, book: BOOK_NAME[r.book] ? r.book : '', note: str(r.note, 200), at,
  };
}
function readMine() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(K_RES) || 'null'); } catch { raw = null; }
  const list = Array.isArray(raw && raw.links) ? raw.links : [];
  const seen = new Set();
  const out = [];
  for (const r of list.slice(0, MAX_MINE)) {
    const c = cleanMine(r);
    if (!c || seen.has(c.url)) continue;
    seen.add(c.url);
    out.push(c);
  }
  return out;
}
const writeMine = (list) => store.write(K_RES, { links: list });

/* ── 某一卷（某一天）用得到的連結 ───────────────────── */
// 某一段經文在網站上的頁面（那一段的第一節）
const verseUrl = (l, name, p) => l.passage.replace('{book}', encodeURIComponent(name))
  .replace('{c}{v}', `${p.c}${p.v}${l.passageClash && p.clash > 0 ? l.passageClash.replace('{n}', String(p.clash + 1)) : ''}`);

// 注釋裡的那一段：用瀏覽器的「文字片段」（網址後面的 #:~:text=…）跳到那一段的小標題。
// 注釋的分段和思高不一樣（思高的 12:22-31 在注釋是 12:13-34 那一段），所以從這一節往前找：
// 12:22、12:21 … 12:13 …，瀏覽器停在清單裡第一個找得到的，就是包含這一節的那一段。
// 一章開頭的幾節，那一段可能從上一章就開始了，再接著找上一章的。都找不到就照常打開整頁。
const NOTE_BACK = 12;          // 這一節在一章的前幾節時，才往上一章找（跨章的段落很少拉得更長）
const NOTE_MAX = 16;           // Chrome 只看前 16 個 text=：第 17 個以後的，頁面上有也不會跳過去
// 注釋頁上包含 c:v 的那一段，小標題是 c:v 或它前面最近的一節。能放的字串有限，所以挑最可能是小標題的節：
// 這一節本身、這一章在它前面的思高分段開頭（前幾節的話，還有上一章的），再來是緊接在它前面的幾節。
// 挑好之後由後往前排：Chrome 停在第一個找到的，就是離這一節最近的那個小標題。
function noteVerses(p, perVerse) {
  const budget = Math.max(1, Math.floor(NOTE_MAX / Math.max(1, perVerse)));
  const back = p.v <= NOTE_BACK && p.c > 1 && p.prevMax > 0;
  const starts = (list, below) => (Array.isArray(list) ? list : [])
    .filter((v) => Number.isInteger(v) && v >= 1 && v < below).sort((a, b) => b - a);
  const pool = [[p.c, p.v]];
  for (const v of starts(p.starts, p.v)) pool.push([p.c, v]);
  if (back) for (const v of starts(p.prevStarts, p.prevMax + 1)) pool.push([p.c - 1, v]);
  for (let v = p.v - 1; v >= 1; v--) pool.push([p.c, v]);
  if (back) for (let v = p.prevMax; v >= 1; v--) pool.push([p.c - 1, v]);
  const ord = ([c, v]) => c * 1000 + v;
  const picked = new Map();
  for (const cv of pool) {
    if (picked.size === budget) break;
    if (!picked.has(ord(cv))) picked.set(ord(cv), cv);
  }
  return [...picked.values()].sort((a, b) => ord(b) - ord(a));
}
function noteUrl(l, p) {
  const texts = [];
  for (const [c, v] of noteVerses(p, l.passageFind.length)) {
    for (const t of l.passageFind) texts.push(t.replace('{c}', String(c)).replace('{v}', String(v)));
  }
  // 文字片段裡的 - 和 , 是分隔號，要編碼
  const enc = (t) => encodeURIComponent(t).replace(/-/g, '%2D');
  return `${l.url.split('#')[0]}#:~:${texts.map((t) => `text=${enc(t)}`).join('&')}`;
}

// passages：[{ c, v, label, title, clash, prevMax, starts, prevStarts }]，例如 { c: 5, v: 1, label: '5:1-12', title: '真福八端' }；
// clash 是這一卷裡章數比較小、章節數字卻接成一樣的節有幾個（網址要多加 -2 之類），prevMax 是上一章有幾節，
// starts、prevStarts 是這一章、上一章思高每一段開頭的節（給注釋挑小標題用）。
// 同一個網站一組，一段一列：經文（直接到那一節）與注釋（跳到注釋裡的那一段），網站有哪個就給哪個
function passageGroups(book, passages) {
  const ok = (passages || []).filter((p) => Number.isInteger(p.c) && Number.isInteger(p.v) && p.c > 0 && p.v > 0);
  if (!book || !ok.length) return [];
  const bySite = new Map();
  const group = (l) => {
    if (!bySite.has(l.site)) {
      bySite.set(l.site, { title: '', site: l.site, rows: ok.map((p) => ({ c: p.c, v: p.v, title: [p.label, p.title].filter(Boolean).join(' '), verse: null, note: null })) });
    }
    return bySite.get(l.site);
  };
  for (const l of data ? data.links : []) {
    const name = l.passage && l.passageBooks[book];
    if (name) {
      const g = group(l);
      g.title = g.title || l.passageTitle || l.title;
      ok.forEach((p, i) => { g.rows[i].verse = verseUrl(l, name, p); });
    }
    if (l.passageFind.length && l.books.includes(book)) {
      const g = group(l);
      ok.forEach((p, i) => { g.rows[i].note = noteUrl(l, p); });
    }
  }
  return [...bySite.values()].map((g) => ({ ...g, title: g.title || `${g.site}：這一段的注釋` }));
}

// 內建的：這一卷有自己的頁面就連那一頁，沒有就用站內搜尋；有日期就加上按日期的那幾個。再加上自己加給這一卷的
function linksFor(book, day) {
  const out = [];
  for (const l of data ? data.links : []) {
    if (book && l.books.includes(book)) {
      if (l.search) {
        const q = `${BOOK_NAME[book]} ${l.query}`.trim();
        out.push({ title: `在 ${l.site} 搜尋「${q}」`, url: l.search.replace('{q}', encodeURIComponent(q)), site: l.site, note: '' });
      } else {
        out.push({ title: l.title, url: l.url, site: l.site, note: l.note });
      }
    }
    if (day && l.daily) {
      out.push({ title: `${l.title}：${Number(day.slice(5, 7))}月${Number(day.slice(8))}日`, url: l.daily.replace('{mmddyy}', mmddyy(day)), site: l.site, note: '' });
    }
  }
  for (const m of readMine()) if (book && m.book === book) out.push({ title: m.title, url: m.url, site: siteOf(m.url), note: m.note, mine: true });
  return out;
}

// 一個連結：名稱、網站、說明；新分頁打開，不帶來源網址
function linkEl(l) {
  const a = el('a', 'res-link');
  a.href = l.url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.referrerPolicy = 'no-referrer';
  const text = el('span', 'res-text');
  text.append(el('span', 'res-title', l.title));
  const meta = el('span', 'res-site', l.site);
  if (l.mine) meta.append(el('span', 'res-mine', ' · 我加的'));
  text.append(meta);
  if (l.note) text.append(el('span', 'res-note', l.note));
  a.append(text, el('span', 'res-out', '↗'));
  a.setAttribute('aria-label', `${l.title}（${l.site}，在瀏覽器打開）`);
  a.addEventListener('click', () => { if (navigator.onLine === false) toast('要上網才能打開這個連結'); });
  return a;
}

// 一段經文一列：左邊是出處與小標題，右邊是「經文」與「注釋」兩個按鈕（網站有哪個就有哪個）
function outLink(cls, text, url, label) {
  const a = el('a', `res-pbtn ${cls}`);
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.referrerPolicy = 'no-referrer';
  a.append(el('span', null, text), el('span', 'res-out', '↗'));
  a.setAttribute('aria-label', label);
  a.addEventListener('click', () => { if (navigator.onLine === false) toast('要上網才能打開這個連結'); });
  return a;
}
function passageRow(r, site) {
  const row = el('div', 'res-prow');
  row.dataset.c = String(r.c);
  row.dataset.v = String(r.v);
  row.append(el('span', 'res-ptitle', r.title));
  if (r.verse) row.append(outLink('res-passage', '經文', r.verse, `${r.title}：在 ${site} 打開這一段的經文`));
  if (r.note) row.append(outLink('res-note-jump', '注釋', r.note, `${r.title}：在 ${site} 打開注釋裡的這一段`));
  return row;
}

// 章末、今日福音下面的「參考資料」：先是逐段的連結（直接到網站上那一段），再是整卷的與按日期的，
// 最後是自己加的。這一卷沒有任何連結就不畫
function resourceLinksEl(book, day, passages) {
  const list = linksFor(book, day);
  const groups = passageGroups(book, passages);
  if (!list.length && !groups.length) return null;
  const sec = el('section', 'res-ctx');
  sec.append(el('h3', 'res-ctx-h', '參考資料'));
  for (const g of groups) {
    const box = el('div', 'res-passages');
    box.append(el('p', 'res-passages-h', g.title));
    for (const r of g.rows) if (r.verse || r.note) box.append(passageRow(r, g.site));
    sec.append(box);
  }
  for (const l of list) sec.append(linkEl(l));
  sec.append(el('p', 'hint res-ctx-note', '外部網站，要上網；內容屬於各網站。'));
  return sec;
}

/* ── 讀經的「資源」分頁：內建的分組列出，最後是自己加的與加入的表單 ─── */
let formOpen = false;
function paintResources(host) {
  host.textContent = '';
  host.append(el('p', 'hint res-intro', '讀經時可以參考的網站。按一下用瀏覽器打開（要上網）。這裡只存網址，不存網站的內容；連到某一卷的，也會列在那一卷每一章的最後。'));
  if (!data) {
    host.append(el('p', 'empty', '載入中⋯'));
    load().then(() => { if (host.isConnected) paintResources(host); }, () => {
      if (!host.isConnected) return;
      host.textContent = '';
      host.append(el('p', 'empty', '無法載入參考資料的清單。'));
    });
    return;
  }
  for (const g of data.groups) {
    const links = data.links.filter((l) => l.group === g.id);
    if (!links.length) continue;
    const sec = el('section', 'res-group');
    sec.dataset.group = g.id;
    sec.append(el('h3', 'res-group-h', g.title));
    for (const l of links) {
      const row = linkEl({ title: l.title, url: l.url, site: l.site, note: l.note });
      if (l.books.length) row.querySelector('.res-text').append(el('span', 'res-books', l.books.map((b) => BOOK_NAME[b]).join('、')));
      sec.append(row);
    }
    host.append(sec);
  }

  const mine = readMine();
  const sec = el('section', 'res-group res-mine-group');
  sec.dataset.group = 'mine';
  sec.append(el('h3', 'res-group-h', '我加的'));
  if (!mine.length) sec.append(el('p', 'hint', '還沒有。在下面貼上網址就能加入。'));
  for (const m of mine) {
    const row = el('div', 'res-mine-row');
    const a = linkEl({ title: m.title, url: m.url, site: siteOf(m.url), note: m.note });
    if (m.book) a.querySelector('.res-text').append(el('span', 'res-books', BOOK_NAME[m.book]));
    const del = btn('刪除', 'btn btn-quiet res-del', () => {
      if (!confirm(`刪除「${m.title}」？`)) return;
      writeMine(readMine().filter((x) => x.url !== m.url));
      toast('已刪除');
      paintResources(host);
    });
    row.append(a, del);
    sec.append(row);
  }
  sec.append(addForm(host));
  host.append(sec);
}

function addForm(host) {
  const d = document.createElement('details');
  d.className = 'res-add';
  d.open = formOpen;
  d.addEventListener('toggle', () => { formOpen = d.open; });
  const sum = document.createElement('summary');
  sum.textContent = '加入一個連結';
  const form = el('div', 'res-form');
  const field = (label, input) => {
    const f = el('label', 'res-field');
    f.append(el('span', 'res-k', label), input);
    return f;
  };
  const url = document.createElement('input');
  url.type = 'url';
  url.inputMode = 'url';
  url.autocomplete = 'off';
  url.placeholder = 'https://';
  url.className = 'res-url';
  const title = document.createElement('input');
  title.type = 'text';
  title.maxLength = 80;
  title.placeholder = '例如：馬爾谷福音 聖經評論';
  title.className = 'res-name';
  const book = document.createElement('select');
  book.className = 'res-book';
  for (const [v, t] of [['', '不限（只列在這裡）'], ...BOOKS]) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = t;
    book.append(o);
  }
  const note = document.createElement('input');
  note.type = 'text';
  note.maxLength = 200;
  note.className = 'res-note-in';
  const err = el('p', 'res-err');
  err.hidden = true;
  const save = btn('加入', 'btn btn-primary btn-block res-save', () => {
    const u = cleanUrl(url.value);
    if (!u) { err.textContent = '網址要以 http:// 或 https:// 開頭的網頁。'; err.hidden = false; return; }
    const list = readMine();
    if (list.some((m) => m.url === u)) { err.textContent = '這個網址已經在清單裡了。'; err.hidden = false; return; }
    if (list.length >= MAX_MINE) { err.textContent = `最多 ${MAX_MINE} 個連結。`; err.hidden = false; return; }
    const item = cleanMine({ title: title.value, url: u, book: book.value, note: note.value, at: new Date().toISOString() });
    if (!writeMine([...list, item])) return;
    formOpen = false;
    toast(`已加入：${item.title}`);
    paintResources(host);
  });
  form.append(field('網址', url), field('名稱（可留空）', title), field('列在哪一卷的章末', book), field('說明（可留空）', note), err, save);
  d.append(sum, form);
  return d;
}

/* ── 備份 ─────────────────────────────────────────── */
// 自己加的連結；沒有就是 null
function resourcesExport() {
  const mine = readMine();
  return mine.length ? { links: mine } : null;
}
// 備份檔裡的連結：一筆一筆檢查，同一個網址不重複；只是存起來，不會連上那些網站
function resourcesImport(raw) {
  const added = { links: 0 };
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.links)) return added;
  const list = readMine();
  const have = new Set(list.map((m) => m.url));
  for (const r of raw.links.slice(0, MAX_MINE)) {
    if (list.length >= MAX_MINE) break;
    const c = cleanMine(r);
    if (!c || have.has(c.url)) continue;
    have.add(c.url);
    list.push(c);
    added.links++;
  }
  if (added.links) writeMine(list);
  return added;
}

load().catch(() => {});      // 早一點載入，章末的參考資料第一次就畫得出來
Object.assign(window, { resourceLinksEl, paintResources, resourcesExport, resourcesImport, resourcesReady: () => load().then(() => {}, () => {}) });
})();
