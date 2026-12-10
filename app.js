/* 每日靈修 — 離線的祈禱（救主慈悲串經、玫瑰經）與紀錄，也是整個 app 的骨架：首頁、設定、聖像、備份。
   讀經、修和聖事、九日敬禮各在自己的檔案裡。資料只存在本機，不會上傳。經文內容見 data/prayers.json。 */
'use strict';

const APP_NAME = '每日靈修';     // 桌面圖示下面、標題列、備份檔的名字（manifest.webmanifest 與 index.html 裡也要一樣）
const K_RECORDS = 'mercy.records.v1';
const K_SETTINGS = 'mercy.settings.v1';
const CN_NUM = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

const $ = (sel) => document.querySelector(sel);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/* ── 儲存 ─────────────────────────────────────────── */
const store = {
  read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
  },
  write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      toast('無法儲存，手機儲存空間可能已滿');
      return false;
    }
  },
};

const DEFAULTS = { mode: 'guided', font: 100, theme: 'auto', wake: true, fullscreen: true, haptic: true,
                   hapticStrength: 'strong', set: 'chaplet', mystery: null, mysteryDay: null, pictures: {} };

// 聖像可以指定的位置，依經文分組產生。
// 共用的 home/done 用原本的名稱；各經文的位置前面加上經文代號，
// 這樣玫瑰經的天主經可以另配一張，沒另配時自動沿用共用的那張。
function imageSlots() {
  const groups = [];
  for (const set of SETS) {
    const seen = new Set();
    // 每套經文自己的封面與誦畢畫面，兩者各有各的圖
    const slots = [[`${set.id}:home`, '封面（首頁）']];
    const push = (items) => {
      for (const item of items || []) {
        const prayer = set.prayers[item.prayer];
        if (!prayer || seen.has(item.prayer)) continue;
        seen.add(item.prayer);
        slots.push([`${set.id}:${item.prayer}`, prayer.name]);
      }
    };
    push(set.opening);
    push(set.decades && set.decades.sequence);
    push(set.closing);
    slots.push([`${set.id}:done`, '誦畢']);
    groups.push({ title: set.short || set.title, slots });

    // 四組奧蹟共二十端，每一端都可以配自己的聖像
    for (const mset of set.mysterySets || []) {
      groups.push({
        title: `${set.short || set.title} · ${mset.name}`,
        slots: mset.mysteries.map((m, i) => [`${set.id}:${mset.id}-${i + 1}`, `${CN_NUM[i + 1]}　${m.name}`]),
      });
    }
  }

  // 其他部分（九日敬禮）載入資料後登記進來的位置
  for (const [title, g] of EXTRA_PICTURES) groups.push({ title, slots: g.slots });

  // 舊版把封面存成共用的，若還留著就讓它看得見也還原得掉
  const legacy = [['home', '封面（兩種經文共用）'], ['done', '誦畢（共用）']]
    .filter(([key]) => customsFor(key).length);
  if (legacy.length) groups.push({ title: '共用（舊設定）', slots: legacy });

  return groups;
}

const allSlotKeys = () => imageSlots().flatMap((g) => g.slots.map(([key]) => key));
let settings = { ...DEFAULTS, ...store.read(K_SETTINGS, {}) };
let records = store.read(K_RECORDS, []);

const saveSettings = () => store.write(K_SETTINGS, settings);
const saveRecords = () => store.write(K_RECORDS, records);
const newId = () =>
  (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/* ── 日期 ─────────────────────────────────────────── */
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtFullDate = (d) =>
  d.toLocaleDateString('zh-Hant', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
const fmtTime = (d) => d.toLocaleTimeString('zh-Hant', { hour: 'numeric', minute: '2-digit' });
const fmtDuration = (s) => (s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分${s % 60 ? ` ${s % 60} 秒` : ''}`);

function dayCounts(setId) {
  const m = new Map();
  for (const r of records) {
    if (setId && (r.set || 'chaplet') !== setId) continue;
    const k = dayKey(new Date(r.ts));
    m.set(k, (m.get(k) || 0) + 1);
  }
  return m;
}

function streak() {
  const days = dayCounts();
  if (!days.size) return 0;
  const cursor = new Date();
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let n = 0;
  while (days.has(dayKey(cursor))) {
    n++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return n;
}

/* ── 內容 ─────────────────────────────────────────── */
let SETS = [];            // 所有經文
let SET = null;           // 目前選用的經文
let MYSTERY = null;       // 玫瑰經的奧蹟（串經為 null）
let IMAGES = [];           // 內建聖像：data/images.json 的，加上其他部分登記的
let BASE_IMAGES = [];      // 只有 data/images.json 的
let STEPS = [];

/* 其他部分（九日敬禮）的圖也用同一套聖像設定：加圖、不用、還原、換圖、圖組、備份都一樣。
   那些部分自己載入資料後，呼叫 registerPictureSlots 登記位置和內建的圖。
   這些內建圖只屬於自己的位置，不會被拿去別處遞補（aside）。 */
const EXTRA_PICTURES = new Map();   // 分組標題 → { slots: [[位置, 名稱]], images: [...] }
function composeImages() {
  IMAGES = [...BASE_IMAGES, ...[...EXTRA_PICTURES.values()].flatMap((g) => g.images)];
  buildImageRoles();
}
function registerPictureSlots(title, slots, images) {
  EXTRA_PICTURES.set(title, {
    slots: slots.map(([key, label]) => [key, label]),
    images: images.map((im) => ({ ...im, key: BUILTIN + im.id, for: [...(im.for || [])], aside: true })),
  });
  composeImages();
  if (current === 'settings') renderSlots();
}
// 首頁上讀經、九日敬禮、修和聖事三張卡片的圖：各一個位置，內建的圖在 data/images.json（aside，不拿去別處遞補）。
// 修和聖事那一頁最上面也用同一張。
const SECTION_SLOTS = [['section:bible', '讀經'], ['section:novena', '九日敬禮'], ['section:confession', '修和聖事']];
EXTRA_PICTURES.set('首頁的卡片', { slots: SECTION_SLOTS, images: [] });   // 一載入就登記，設定裡總是排在九日敬禮前面
function renderSectionPictures() {
  for (const [key] of SECTION_SLOTS) {
    const img = document.getElementById(`${key.split(':')[1]}-home-image`);
    if (img) showPictures(img, null, slotPick(key));
  }
}
const isExtraSlot = (key) => [...EXTRA_PICTURES.values()].some((g) => g.slots.some(([k]) => k === key));

const setById = (id) => SETS.find((x) => x.id === id) || SETS[0];

// prayers 內的 {"from":"其他經文"} 表示共用同一篇文字。
// 在載入時就接上，其餘程式碼便不必知道有這回事。
function resolveShared(sets) {
  for (const set of sets) {
    for (const [id, prayer] of Object.entries(set.prayers)) {
      if (!prayer || !prayer.from) continue;
      const source = sets.find((x) => x.id === prayer.from);
      const shared = source && source.prayers[id];
      if (shared && !shared.from) set.prayers[id] = shared;
      else delete set.prayers[id];   // 來源不存在就當作沒有這一篇，不要顯示空白
    }
  }
  return sets;
}
const mysteryById = (set, id) =>
  (set.mysterySets || []).find((m) => m.id === id) || (set.mysterySets || [])[0] || null;

// 依星期選奧蹟：一、六歡喜；二、五痛苦；三、日榮福；四光明。
function mysteryForToday(set) {
  const today = new Date().getDay();
  return (set.mysterySets || []).find((m) => (m.days || []).includes(today))
      || (set.mysterySets || [])[0] || null;
}

// 把 opening / decades.sequence / closing 展開成一步一步。
// repeat 幾遍就是幾步；bead 的那一項會畫出珠子。
function expand(items, set, ctx, steps) {
  for (const item of items) {
    const prayer = set.prayers[item.prayer];
    if (!prayer) continue;
    const total = item.repeat || 1;
    for (let i = 1; i <= total; i++) {
      steps.push({
        kind: ctx.kind,
        id: item.prayer,
        name: prayer.name,
        text: prayer.text,
        stage: ctx.stage,
        decade: ctx.decade || null,
        bead: item.bead ? { i, total } : null,
        rep: total > 1 && !item.bead ? { i, total } : null,
      });
    }
  }
}

function buildSteps(set, mystery) {
  const steps = [];
  expand(set.opening || [], set, { kind: 'opening', stage: '開始' }, steps);

  const dec = set.decades;
  for (let d = 1; d <= dec.count; d++) {
    const stage = `第${CN_NUM[d]}端`;
    const from = steps.length;

    // 玫瑰經每端先報奧蹟，並默想該端
    if (dec.mystery && mystery) {
      const m = mystery.mysteries[d - 1];
      if (m) steps.push({ kind: 'mystery', id: 'mystery', name: m.name, text: m.text,
                          ref: m.ref, stage, decade: d, bead: null, rep: null });
    }
    expand(dec.sequence, set, { kind: 'decade', stage, decade: d }, steps);
    if (dec.mystery && mystery) {
      for (let i = from; i < steps.length; i++) steps[i].mysterySet = mystery.id;
    }

    // 珠子列要知道這一端的珠數，以及目前在珠串的前面還是後面
    const beadStep = steps.slice(from).find((x) => x.bead);
    const beadTotal = beadStep ? beadStep.bead.total : 0;
    let passed = false;
    for (let i = from; i < steps.length; i++) {
      if (steps[i].bead) { passed = true; continue; }
      steps[i].decadeBeads = beadTotal;
      steps[i].afterBeads = passed;
    }
    if (steps[from]) steps[from].decadeStart = true;
  }

  expand(set.closing || [], set, { kind: 'closing', stage: '結束' }, steps);
  return steps;
}

const rebuildSteps = () => { STEPS = buildSteps(SET, MYSTERY); };

/* ── 聖像 ─────────────────────────────────────────── */
const imageAt = (i) => {
  const list = IMAGES.filter((im) => !im.aside);
  return list.length ? list[((i % list.length) + list.length) % list.length] : null;
};

// data/images.json 的 for 欄位把聖像指給某段經文。
// 名稱可寫成 "hail-mary"（兩套經文通用）或 "rosary:hail-mary"（只用於玫瑰經）。
let imageRoles = new Map();
function buildImageRoles() {
  imageRoles = new Map();
  for (const image of IMAGES) {
    for (const role of image.for || []) {
      if (!imageRoles.has(role)) imageRoles.set(role, []);
      imageRoles.get(role).push(image);
    }
  }
}

// 一個位置可以有零張、一張或好幾張聖像。自訂的有就只用自訂的；沒有才用
// data/images.json 列出的。該經文專屬的清單蓋過共用的。
const rolesFor = (role) => {
  if (isNoPicture(role)) return [];
  const custom = customsFor(settingFor(role));
  if (custom.length) return custom;
  const scoped = imageRoles.get(SET ? `${SET.id}:${role}` : role) || [];
  return scoped.length ? scoped : imageRoles.get(role) || [];
};

// 設定頁的縮圖：自訂 → 該經文指定 → 共用指定 → 首頁那張
function slotCandidates(key) {
  const custom = customsFor(key);
  if (custom.length) return custom;
  const listed = ownBuiltins(key);
  if (listed.length) return listed;
  if (key === 'home' || isExtraSlot(key)) return [];
  const home = customsFor('home');
  return home.length ? home : imageRoles.get('home') || [];
}

// 取不到的檔案記下來，同一次使用中不再重試。
const failedImages = new Set();

function setImage(imgNode, capNode, candidates) {
  const list = [].concat(candidates || []).filter(Boolean);
  const plate = imgNode.closest('.plate');
  const show = (i) => {
    while (i < list.length && failedImages.has(list[i].file)) i++;
    if (i >= list.length) { if (plate) plate.hidden = true; return; }
    if (plate) plate.hidden = false;
    imgNode.onerror = () => { failedImages.add(list[i].file); show(i + 1); };
    imgNode.onload = scrollCue;   // 圖片載進來高度才定下來
    imgNode.src = list[i].file;
    imgNode.alt = list[i].caption || '';
    if (capNode) capNode.textContent = list[i].caption || '';
  };
  show(0);
}

// 聖像的大畫面（首頁、祈禱、誦畢）。沒有圖就把整塊收起來；一張就是一張；
// 好幾張就做成輪播——可以左右滑，也會每隔幾秒自己換下一張。
// 第一張沿用原本的 <img>，其餘的接在後面。圖的下面有一個「換圖」，
// 點了可以只看其中一張、回到輪流顯示，或從相簿再加幾張。
// 同一組圖記得輪到第幾張：下一段經文從下一張接著輪，不是每段都從第一張重來，
// 否則一遍聖母經只來得及看前兩三張，後面的永遠輪不到。
const plateRender = new WeakMap();   // 每塊圖目前的那一輪；圖片的錯誤回報可能晚到，要認得出是哪一輪的
const plateTimer = new WeakMap();
const platePick = new WeakMap();     // 每塊圖目前顯示的是哪個位置的哪幾張，「換圖」面板要用
const plateSized = new WeakMap();    // 還沒排版的圖，等它有了寬度再翻到該翻的那張
const carouselAt = new Map();        // 這組圖 → 上次停在第幾張
const SLIDE_EVERY = 6000;

// next：換了一段新的經文，從上次停的下一張開始；否則（重畫同一個畫面）停在原處。
function showPictures(imgNode, capNode, candidates, next = false) {
  const track = imgNode.closest('.car');
  const plate = imgNode.closest('.plate');
  const pick = Array.isArray(candidates) || !candidates ? { list: [].concat(candidates || []) } : candidates;
  const list = pick.list.filter((p) => p && p.file && !failedImages.has(p.file));
  const token = {};
  plateRender.set(plate, token);
  platePick.set(plate, pick);
  clearInterval(plateTimer.get(plate));
  if (plateSized.get(plate)) plateSized.get(plate).disconnect();
  for (const n of track.querySelectorAll('.car-extra')) n.remove();
  const oldRow = plate.querySelector('.pic-row');
  if (oldRow) oldRow.remove();
  track.onscroll = null;

  if (!list.length) {
    plate.hidden = true;
    imgNode.removeAttribute('src');
    if (capNode) capNode.textContent = '';
    return;
  }
  plate.hidden = false;

  list.forEach((p, i) => {
    let node = imgNode;
    if (i) {                                    // 第二張起，每張各包一格
      const slide = track.appendChild(el('div', 'slide car-extra'));
      node = slide.appendChild(document.createElement('img'));
    }
    // 載不到的那張拿掉重排；但若這塊圖已經換成別的內容，就別管了
    node.onerror = () => {
      if (plateRender.get(plate) !== token) return;
      failedImages.add(p.file);
      showPictures(imgNode, capNode, candidates);
    };
    node.onload = scrollCue;
    node.alt = p.caption || '';
    node.src = p.file;
  });
  track.scrollLeft = 0;
  if (capNode) capNode.textContent = list[0].caption || '';

  // 圖的正下方一列：中間是輪播的點點，右邊是「換圖」。說明文字在這一列下面。
  const row = el('div', 'pic-row');
  track.after(row);
  if (pick.own) {
    const b = el('button', 'pic-pick', '換圖');
    b.type = 'button';
    b.setAttribute('aria-label', '換圖或加圖');
    b.setAttribute('aria-haspopup', 'dialog');
    b.addEventListener('click', (e) => { e.stopPropagation(); openSheet(plate, b); });
    row.appendChild(b);
  }
  if (list.length < 2) return;

  const set = list.map((p) => p.key || p.file).join('\n');
  const seen = carouselAt.get(set);
  const start = seen == null ? 0 : (seen + (next ? 1 : 0)) % list.length;
  const dots = el('div', 'car-dots');
  const at = () => Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
  const slideTo = (i) => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    track.scrollTo({ left: i * track.clientWidth, behavior: calm ? 'auto' : 'smooth' });
  };
  list.forEach((_, i) => {
    const b = el('button');
    b.type = 'button';
    b.setAttribute('aria-label', `第 ${i + 1} 張，共 ${list.length} 張`);
    b.addEventListener('click', (e) => { e.stopPropagation(); slideTo(i); });
    dots.appendChild(b);
  });
  row.prepend(dots);

  const mark = () => {
    if (!track.clientWidth) return;            // 畫面收著的時候量不到，別記成第一張
    const i = at();
    carouselAt.set(set, i);
    [...dots.children].forEach((d, j) => d.setAttribute('aria-current', String(j === i)));
    if (capNode && list[i]) capNode.textContent = list[i].caption || '';
  };
  // 看不見的時候不換（在別的畫面、或螢幕關著），免得白白耗電
  const tick = () => {
    if (plateRender.get(plate) !== token) return;
    if (!plate.isConnected) { clearInterval(plateTimer.get(plate)); return; }   // 整塊圖已從畫面拿掉（九日敬禮換頁）
    if (document.hidden || !plate.offsetParent || sheetOpen) return;
    slideTo((at() + 1) % list.length);
  };
  const restart = () => { clearInterval(plateTimer.get(plate)); plateTimer.set(plate, setInterval(tick, SLIDE_EVERY)); };
  track.onscroll = () => { mark(); restart(); };   // 自己滑過之後，從那張重新計時
  // 翻到起始那張。祈禱一開始時畫面還沒切過來、量不到寬度，就等它排好版再翻。
  const place = () => { track.scrollLeft = start * track.clientWidth; mark(); };
  [...dots.children].forEach((d, j) => d.setAttribute('aria-current', String(j === start)));
  if (capNode) capNode.textContent = list[start].caption || '';
  if (track.clientWidth) place();
  else if (start && window.ResizeObserver) {
    const ro = new ResizeObserver(() => {
      if (!track.clientWidth) return;
      ro.disconnect();
      if (plateRender.get(plate) === token) place();
    });
    plateSized.set(plate, ro);
    ro.observe(track);
  }
  restart();
}

// 先找指定給這段經文的聖像；沒有就退回首頁那張，畫面才不會忽有忽無。
// 依序找：這段經文 → 該端奧蹟 → 封面。任何一層寫了「不用圖片」就到此為止，
// 不再往下遞補，否則使用者關掉的圖會從別處冒出來。
// 回傳的不只是圖：own 是這段經文自己的位置（在這裡加圖就加到它），
// from 是圖實際從哪一層來的；祈禱中點選過某一張，就只顯示那一張。
function pickFrom(roles, fallbackIndex) {
  const own = SET ? `${SET.id}:${roles[0]}` : roles[0];
  const result = (all, from) => {
    const pin = pinFor(own);
    const pinned = pin ? all.find((p) => p.key === pin) : null;
    return { list: pinned ? [pinned] : all, all, own, from, pinned: pinned ? pin : null };
  };
  for (const role of roles) {
    if (isNoPicture(role)) return result([], role);
    const found = rolesFor(role);
    if (found.length) return result(found, role);
  }
  const fallback = imageAt(fallbackIndex || 0);
  return result(fallback ? [fallback] : [], null);
}

function imageForStep(step) {
  const roles = [];
  // 奧蹟的聖像只用在報奧蹟那一步。之後唸天主經就顯示天主經的聖像、
  // 唸聖母經就顯示聖母經的，各歸各位。
  if (step.kind === 'mystery') {
    if (step.mysterySet) roles.push(`${step.mysterySet}-${step.decade}`);
    roles.push(`decade-${step.decade}`);
  }
  roles.push(step.id, 'home');
  return pickFrom(roles);
}

const imageForRole = (role, fallbackIndex) =>
  pickFrom(role === 'home' ? ['home'] : [role, 'home'], fallbackIndex);

// 其他部分（九日敬禮）的位置現在要顯示的圖，形狀和 pickFrom 的一樣，「換圖」面板也認得。
// 只看這個位置自己的：自訂的、沒有就內建的；不向封面或別處借圖。
function slotPick(key) {
  const custom = customsFor(key);
  const all = pictureSetting(key) === NO_PICTURE ? [] : custom.length ? custom : ownBuiltins(key);
  const pin = pinFor(key);
  const pinned = pin ? all.find((p) => p.key === pin) : null;
  return { list: pinned ? [pinned] : all, all, own: key, from: key.split(':').slice(1).join(':'),
           pinned: pinned ? pin : null };
}

// 圖片或圖組一換，眼前這個畫面的聖像跟著重畫（其他畫面切過去時自然會重畫）
function refreshPictures() {
  if (current === 'home') renderHome();
  else if (current === 'prayer' && session) {
    if (session.mode === 'guided') showPictures($('#guided-image'), null, imageForStep(STEPS[session.index]));
    else showPictures($('#full-image'), null, imageForRole('home', 0));
  } else if (current === 'done') {
    showPictures($('#done-image'), $('#done-caption'), imageForRole('done', records.length));
  } else if (current === 'novena' && typeof novenaPictures === 'function') {
    novenaPictures();
  } else if (current === 'confession' && typeof confessionPictures === 'function') {
    confessionPictures();
  }
}

/* ── 換圖面板 ──────────────────────────────────────── */
// 從畫面底部升起：這一段的每一張聖像、全部輪流、從相簿加圖，有好幾組時還能換組。
// 開著的時候佔一格返回紀錄，手機的返回鍵先關掉它，不會直接離開祈禱。
let sheetOpen = false;
let sheetPlate = null;
let sheetOpener = null;

function openSheet(plate, opener) {
  sheetPlate = plate;
  sheetOpener = opener || null;
  sheetOpen = true;
  renderSheet();
  $('#pic-sheet').hidden = false;
  history.pushState({ sheet: true }, '');
  $('#sheet-close').focus();
}
// 關閉一律走返回紀錄，popstate 再真的收起來；這樣返回鍵和 ✕ 是同一條路
const closeSheet = () => { if (sheetOpen) history.back(); };
function hideSheet() {
  sheetOpen = false;
  sheetPlate = null;
  $('#pic-sheet').hidden = true;
  if (sheetOpener && sheetOpener.isConnected) sheetOpener.focus();
  sheetOpener = null;
}

const tileThumb = (p) => {
  const img = document.createElement('img');
  img.alt = p.caption || '';
  img.loading = 'lazy';
  img.src = p.file;
  return img;
};

function renderSheet() {
  const pick = sheetPlate && platePick.get(sheetPlate);
  if (!pick || !pick.own) return;
  const own = pick.own;
  const role = own.includes(':') ? own.split(':').slice(1).join(':') : own;
  $('#sheet-title').textContent = slotLabel(own);

  // 圖組
  const groups = groupList();
  const chips = $('#sheet-groups');
  chips.textContent = '';
  chips.hidden = groups.length < 2;
  for (const g of groups) {
    const b = el('button', 'chip', g.name);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(g.id === activeGroup()));
    b.addEventListener('click', () => {
      if (g.id === activeGroup()) return;
      settings.group = g.id;
      saveSettings();
      refreshPictures();
      renderSheet();
      toast(`改用「${g.name}」這一組`);
    });
    chips.appendChild(b);
  }

  // 圖從哪裡來，說清楚，免得在這裡加圖卻以為會改到別處
  const gid = activeGroup();
  const notes = [];
  if (pick.from !== role) {
    const fromKey = pick.from && SET ? `${SET.id}:${pick.from}` : pick.from;
    const fromName = fromKey ? slotLabel(fromKey) : fromKey;
    const where = fromName && fromName !== fromKey ? `「${fromName}」的` : '別處的';
    notes.push(`這一段還沒有自己的圖，現在借用${where}。在這裡加圖，就成了這一段專用的。`);
  } else if (gid !== DEFAULT_GROUP && ownSetting(own, gid) === undefined && pick.all.length) {
    notes.push(`「${groupName(gid)}」還沒有為這一段選圖，現在沿用預設組的。在這裡加圖，就只加進這一組。`);
  }
  $('#sheet-note').textContent = notes.join('');
  $('#sheet-note').hidden = !notes.length;

  const grid = $('#sheet-grid');
  grid.textContent = '';
  const tile = (cls, label, onClick, pressed) => {
    const b = el('button', `tile ${cls}`);
    b.type = 'button';
    if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
    b.setAttribute('aria-label', label);
    b.addEventListener('click', onClick);
    grid.appendChild(b);
    return b;
  };

  if (pick.all.length > 1) {
    const all = tile('tile-all', '全部輪流顯示', () => {
      setPin(own, null);
      refreshPictures();
      closeSheet();
    }, !pick.pinned);
    all.appendChild(el('span', 'tile-mark', '⟳'));
    all.appendChild(el('span', 'tile-text', `全部輪流 · ${pick.all.length} 張`));
  }
  pick.all.forEach((p, i) => {
    const chosen = pick.all.length > 1 && pick.pinned === p.key;
    const t = tile('tile-pic', `只顯示第 ${i + 1} 張${p.caption ? `：${p.caption}` : ''}`, () => {
      if (pick.all.length > 1) {
        setPin(own, p.key);
        refreshPictures();
        toast('已固定顯示這一張，下次也一樣');
      }
      closeSheet();
    }, chosen);
    t.appendChild(tileThumb(p));
    if (chosen) t.appendChild(el('span', 'tile-check', '✓'));
  });
  const add = tile('tile-add', '從相簿加圖', () => {
    slotTarget = own;
    $('#pic-file').click();
  });
  add.appendChild(el('span', 'tile-mark', '＋'));
  add.appendChild(el('span', 'tile-text', '加圖'));

  $('#sheet-foot').textContent = pick.all.length > 1
    ? '點一張就固定顯示它，下次也一樣。要拿掉圖片，請到 設定 → 聖像。'
    : '要拿掉圖片，請到 設定 → 聖像。';
}

/* ── 畫面切換 ──────────────────────────────────────── */
const VIEWS = ['home', 'prayer', 'done', 'manual', 'history', 'settings', 'bible', 'confession', 'novena'];
let current = 'home';

function go(name) {
  if (sheetOpen) hideSheet();
  current = name;
  for (const v of VIEWS) $(`#view-${v}`).classList.toggle('active', v === name);
  if (name !== 'prayer') { releaseWake(); exitFullscreen(); }
  window.scrollTo(0, 0);
  const scroll = $('#prayer-scroll');
  if (name === 'prayer' && scroll) scroll.scrollTop = 0;
}

// 一端唸畢時在畫面中央短暫顯示，與底部的一般提示區隔開來。
let flashTimer;
function flash(text) {
  const node = $('#flash');
  node.textContent = text;
  node.hidden = false;
  node.classList.remove('show');
  void node.offsetWidth;          // 重新觸發動畫
  node.classList.add('show');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { node.hidden = true; node.classList.remove('show'); }, 1600);
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

/* ── 全螢幕 ────────────────────────────────────────── */
// 祈禱時把網址列與狀態列都收起來，聖像與經文多出一截空間。
// 只能在觸碰當下要求，所以在按下「開始」的那一刻呼叫。
function enterFullscreen() {
  const root = document.documentElement;
  if (!settings.fullscreen || document.fullscreenElement || !root.requestFullscreen) return;
  root.requestFullscreen({ navigationUI: 'hide' }).catch(() => { /* 系統不讓就照常顯示 */ });
}
function exitFullscreen() {
  if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
}

/* ── 螢幕保持 ──────────────────────────────────────── */
// 祈禱時，以及念九日敬禮的某一天時（novena.js 也會呼叫這兩個）
let wakeSentinel = null;
let wakeWanted = false;
async function requestWake() {
  if (!settings.wake || !('wakeLock' in navigator)) return;
  wakeWanted = true;
  if (wakeSentinel && !wakeSentinel.released) return;      // 已經亮著，不重複要
  try {
    const s = await navigator.wakeLock.request('screen');
    // 等待系統回覆的期間已經離開了，或另一次要求先拿到了：這一個馬上放掉
    if (!wakeWanted || (wakeSentinel && !wakeSentinel.released)) { s.release().catch(() => {}); return; }
    wakeSentinel = s;
  } catch { /* 系統拒絕時忽略 */ }
}
function releaseWake() {
  wakeWanted = false;
  if (wakeSentinel) { wakeSentinel.release().catch(() => {}); wakeSentinel = null; }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && current === 'prayer') requestWake();
});

/* ── 祈禱流程 ──────────────────────────────────────── */
let session = null; // { startedAt, index, mode }

function startPrayer() {
  history.pushState({ view: 'prayer' }, '');
  rebuildSteps();
  session = { startedAt: Date.now(), index: 0, mode: settings.mode,
              set: SET.id, mystery: MYSTERY ? MYSTERY.id : null };
  buildFullText();
  applyMode();
  go('prayer');
  enterFullscreen();
  requestWake();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}

function applyMode() {
  const guided = session.mode === 'guided';
  $('#prayer-title').textContent = SET.title;
  $('#guided').hidden = !guided;
  $('#full').hidden = guided;
  $('#mode-toggle').textContent = guided ? '全文' : '引導';
  $('#step-prev').hidden = !guided;
  $('#step-next').textContent = guided ? '下一步' : '我已誦畢';
  if (guided) renderStep();
  else {
    $('#prayer-stage').textContent = MYSTERY ? MYSTERY.name : SET.title;
    $('#progress-fill').style.width = '100%';
    showPictures($('#full-image'), null, imageForRole('home', 0));
  }
}

function renderStep() {
  const step = STEPS[session.index];
  const last = session.index === STEPS.length - 1;

  $('#prayer-stage').textContent = step.stage;
  $('#step-name').textContent = step.name;
  $('#step-text').textContent = step.text;

  // 標題列已顯示第幾端，這裡只補上該端之內的位置。
  let count = '';
  if (step.bead) count = `第 ${step.bead.i} 珠，共 ${step.bead.total} 珠`;
  else if (step.rep) count = `第 ${step.rep.i} 遍，共 ${step.rep.total} 遍`;
  else if (step.kind === 'mystery') count = step.ref || '';
  else if (step.kind === 'decade') count = `第 ${step.decade} 端，共 ${SET.decades.count} 端`;
  $('#step-count').textContent = count;
  $('#step-name').classList.toggle('mystery', step.kind === 'mystery');

  renderBeads(step);
  showPictures($('#guided-image'), null, imageForStep(step), true);

  const pct = (session.index / (STEPS.length - 1)) * 100;
  $('#progress-fill').style.width = `${pct}%`;
  $('.progress').setAttribute('aria-valuenow', Math.round(pct));

  $('#step-prev').disabled = session.index === 0;
  $('#step-next').textContent = last ? '我已誦畢' : '下一步';
  $('#tap-hint').textContent = last ? '輕觸畫面任一處完成' : '輕觸畫面任一處繼續';
  $('#prayer-scroll').scrollTop = 0;
  scrollCue();
}

// 奧蹟的經文比一句禱詞長得多，聖像又佔了位置，畫面底下常常還有沒讀到的字。
// 有下文時在底部透出一道漸層，才不會以為讀完了就輕觸過去。
function scrollCue() {
  const el = $('#prayer-scroll');
  if (!el) return;
  const more = el.scrollHeight - el.clientHeight - el.scrollTop > 8;
  $('#view-prayer').classList.toggle('more', more);
}

// 珠子的位置圖。珠串不一定在每端之中，長度也不一定是十：
// 玫瑰經開始時先唸三遍聖母經，每端則是十遍。
function renderBeads(step) {
  const wrap = $('#beads');
  wrap.textContent = '';
  const dots = (total, current, withLarge) => {
    if (withLarge) wrap.appendChild(makeBead('bead lg' + (current === 0 ? ' now' : ' on')));
    for (let i = 1; i <= total; i++) {
      wrap.appendChild(makeBead('bead' + (i < current ? ' on' : i === current ? ' now' : '')));
    }
  };
  if (step.bead) dots(step.bead.total, step.bead.i, step.kind === 'decade');
  else if (step.rep) dots(step.rep.total, step.rep.i, false);
  else if (step.decadeBeads) dots(step.decadeBeads, step.afterBeads ? step.decadeBeads + 1 : 0, true);
}

const makeBead = (cls) => el('span', cls);

// 震動語彙：閉著眼睛唸經時，這是唯一能知道「數到哪裡」的訊號，
// 所以每一種節奏都要能分辨。太短的震動手機不會真的震，故最短 25 毫秒。
// 手機無法調整震動「強度」，只能給長度與節奏，所以：
// 想更明顯就拉長，想更好分辨就改變下數——人分辨「幾下」遠比分辨「多長」容易。
const BUZZ = {
  opening:    [35],                              // 開始的經文：一下輕
  bead:       [55],                              // 一顆小珠：一下
  lastBead:   [45, 70, 45],                      // 兩下 → 下一顆就是第十珠
  decade:     [70],                              // 新的一端開始：一下長
  decadeDone: [80, 90, 80, 90, 80],              // 三下 → 一端圓滿
  closing:    [55],                              // 結束禱詞的每一遍
  back:       [20],                              // 退回一步
  finish:     [100, 110, 100, 110, 100, 110, 240], // 四下 → 全部誦畢
};

// 各廠牌馬達差異很大，讓使用者自己調整倍率；只放大震動段，停頓維持原樣才不會走味。
const STRENGTH = { soft: 0.6, normal: 1, strong: 1.7 };

function buzz(pattern) {
  if (!settings.haptic || !navigator.vibrate) return;
  const k = STRENGTH[settings.hapticStrength] || 1;
  try { navigator.vibrate(pattern.map((ms, i) => (i % 2 === 0 ? Math.round(ms * k) : ms))); }
  catch { /* 系統不允許時忽略 */ }
}

// 依「剛離開哪一步」與「即將到哪一步」挑選節奏。
// 一端唸畢的訊號優先於其他，因為那是最需要察覺的轉折。
function buzzFor(prev, next) {
  if (!next) return BUZZ.finish;
  // 唸完一串十顆最需要察覺，優先於其他訊號
  if (prev && prev.bead && prev.bead.total >= 10 && prev.bead.i === prev.bead.total) return BUZZ.decadeDone;
  if (next.kind === 'mystery' || next.decadeStart) return BUZZ.decade;
  if (next.bead) return next.bead.i === next.bead.total ? BUZZ.lastBead : BUZZ.bead;
  if (next.kind === 'closing') return BUZZ.closing;
  if (next.kind === 'decade') return BUZZ.bead;
  return BUZZ.opening;
}

function advance() {
  const last = session.index >= STEPS.length - 1;
  const prev = STEPS[session.index];
  // 頁面看不見時系統本來就不震，呼叫它只是徒然
  if (!document.hidden) buzz(buzzFor(prev, last ? null : STEPS[session.index + 1]));
  if (last) { finishPrayer(); return; }
  session.index++;
  renderStep();
  // 一端唸畢時明白顯示一下，睜眼時也看得出剛才過了一端
  if (prev.bead && prev.bead.total >= 10 && prev.bead.i === prev.bead.total) {
    flash(`${prev.stage} 圓滿`);
  }
}
function back() {
  if (!document.hidden) buzz(BUZZ.back);
  if (session.index > 0) { session.index--; renderStep(); }
}

/* ── 全文模式 ──────────────────────────────────────── */
let fullBuiltFor = null;
function buildFullText() {
  const key = `${SET.id}:${MYSTERY ? MYSTERY.id : ''}`;
  if (fullBuiltFor === key) return;
  const body = $('#full-body');
  body.textContent = '';

  const section = (name, text, badge, ref) => {
    const sec = el('div', 'full-sec');
    const h = el('h3');
    h.appendChild(document.createTextNode(name));
    if (badge) h.appendChild(el('span', 'rep', badge));
    sec.appendChild(h);
    sec.appendChild(el('p', 'prayer-text', text));
    if (ref) sec.appendChild(el('p', 'full-ref', ref));
    return sec;
  };
  const times = (n) => (n > 1 ? `${CN_NUM[n] || n}遍` : '一遍');

  const run = (items) => {
    for (const item of items) {
      const prayer = SET.prayers[item.prayer];
      if (prayer) body.appendChild(section(prayer.name, prayer.text, times(item.repeat || 1)));
    }
  };

  run(SET.opening || []);
  for (let d = 1; d <= SET.decades.count; d++) {
    body.appendChild(el('div', 'full-divider', `✣ 第${CN_NUM[d]}端 ✣`));
    if (SET.decades.mystery && MYSTERY) {
      const m = MYSTERY.mysteries[d - 1];
      if (m) body.appendChild(section(m.name, m.text, '默想', m.ref));
    }
    run(SET.decades.sequence);
  }
  body.appendChild(el('div', 'full-divider', '✣ 結束 ✣'));
  run(SET.closing || []);

  fullBuiltFor = key;
}

/* ── 完成 ─────────────────────────────────────────── */
let lastRecordId = null;

function finishPrayer() {
  const now = new Date();
  const secs = Math.max(1, Math.round((Date.now() - session.startedAt) / 1000));
  const record = { id: newId(), ts: now.toISOString(),
                   mode: session.mode, secs, note: '',
                   set: session.set, mystery: session.mystery };
  records.push(record);
  saveRecords();
  lastRecordId = record.id;

  showPictures($('#done-image'), $('#done-caption'), imageForRole('done', records.length));
  $('#done-meta').textContent = `${fmtFullDate(now)}　${fmtTime(now)}　歷時 ${fmtDuration(secs)}`;
  $('#done-note').value = '';
  session = null;
  releaseWake();
  history.replaceState({ view: 'done' }, '');
  go('done');
}

// 中途離開要先確認，避免誤觸而失去進度。
function mayLeavePrayer() {
  return !(session && session.index > 0) || confirm('尚未誦畢，確定要離開嗎？此次不會留下紀錄。');
}
function leavePrayer() {
  session = null;
  releaseWake();
  renderHome();
  go('home');
}

/* ── 首頁 ─────────────────────────────────────────── */
// 手動挑的奧蹟只算今天；隔天回到依星期輪替。
function activeMystery(set) {
  if (!set.mysterySets) return null;
  if (settings.mystery && settings.mysteryDay === dayKey(new Date())) {
    return mysteryById(set, settings.mystery);
  }
  return mysteryForToday(set);
}

function renderPicker() {
  const picker = $('#set-picker');
  picker.textContent = '';
  picker.hidden = SETS.length < 2;
  for (const set of SETS) {
    const b = el('button', null, set.short || set.title);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(set.id === SET.id));
    b.addEventListener('click', () => {
      SET = set;
      MYSTERY = activeMystery(SET);
      settings.set = set.id;
      saveSettings();
      fullBuiltFor = null;
      renderHome();
    });
    picker.appendChild(b);
  }

  const pick = $('#mystery-pick');
  const sets = SET.mysterySets || [];
  pick.hidden = sets.length === 0;
  if (!sets.length) return;
  const sel = $('#mystery-select');
  sel.textContent = '';
  for (const m of sets) {
    const o = document.createElement('option');
    o.value = m.id;
    o.textContent = m.name;
    sel.appendChild(o);
  }
  sel.value = MYSTERY ? MYSTERY.id : sets[0].id;
}

// 有兩組以上的聖像時，開始前可以先選這次用哪一組
function renderGroupPick() {
  const groups = groupList();
  $('#group-pick').hidden = groups.length < 2;
  if (groups.length < 2) return;
  const sel = $('#group-select');
  sel.textContent = '';
  for (const g of groups) {
    const o = document.createElement('option');
    o.value = g.id;
    o.textContent = g.name;
    sel.appendChild(o);
  }
  sel.value = activeGroup();
}

function renderHome() {
  const today = new Date();
  $('#home-date').textContent = `${today.getMonth() + 1}月${today.getDate()}日 星期${'日一二三四五六'[today.getDay()]}`;
  $('.home-title').textContent = SET.title;
  renderPicker();
  renderGroupPick();
  showPictures($('#home-image'), $('#home-caption'), imageForRole('home', records.length));
  renderSectionPictures();

  const todayCount = dayCounts().get(dayKey(today)) || 0;
  const state = $('#today-state');
  state.textContent = todayCount ? `今日已誦念 ${todayCount} 次` : '今日尚未誦念';
  state.classList.toggle('done', todayCount > 0);

  const month = records.filter((r) => {
    const d = new Date(r.ts);
    return d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth();
  }).length;

  renderStats($('#home-stats'), [
    [streak(), '連續天數'],
    [month, '本月次數'],
    [records.length, '累計次數'],
  ]);
  // 讀經的卡片在 bible.js；它可能比首頁晚載入，所以先確認有這個函式
  if (typeof renderBibleHome === 'function') renderBibleHome();
  // 修和聖事的卡片在 confession.js，同上
  if (typeof renderConfessionHome === 'function') renderConfessionHome();
  // 九日敬禮的卡片在 novena.js，同上
  if (typeof renderNovenaHome === 'function') renderNovenaHome();
  renderTodayStrip();
  // 備份提醒在最下面
  renderBackupState();
}

/* 首頁最上面「今天」一列：每一部分今天該做的，做了沒有。祈禱一定在；今日福音、進行中的九日敬禮
   由 bible.js、novena.js 回報（沒有就不列）。點一個就打開那一部分。 */
function renderTodayStrip() {
  const host = document.getElementById('home-today');
  if (!host) return;
  const items = [{
    key: 'prayer', label: '祈禱', done: (dayCounts().get(dayKey(new Date())) || 0) > 0, say: ['已念', '還沒念'],
    open: () => $('[data-go="history"]').click(),
  }];
  for (const f of [window.bibleToday, window.novenaToday]) {
    const it = typeof f === 'function' ? f() : null;
    if (it) items.push(it);
  }
  host.textContent = '';
  host.append(el('span', 'home-today-k', '今天'));
  for (const it of items) {
    const b = el('button', it.done ? 'today-chip is-done' : 'today-chip');
    b.type = 'button';
    b.dataset.key = it.key;
    b.append(el('span', 'today-chip-mark', it.done ? '✓' : ''), el('span', 'today-chip-label', it.label));
    b.setAttribute('aria-label', `${it.label}：今天${it.done ? it.say[0] : it.say[1]}`);
    b.addEventListener('click', it.open);
    host.append(b);
  }
  host.hidden = false;
}

function renderStats(node, pairs) {
  node.textContent = '';
  for (const [value, label] of pairs) {
    const s = el('div', 'stat');
    s.appendChild(el('b', null, String(value)));
    s.appendChild(el('span', null, label));
    node.appendChild(s);
  }
}

/* ── 補記 ─────────────────────────────────────────── */
// 用念珠或經本唸的沒有經過程式，補記讓紀錄保持完整。
const localTime = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function renderManual() {
  const now = new Date();
  const sel = $('#manual-set');
  sel.textContent = '';
  for (const set of SETS) {
    for (const m of set.mysterySets || [{ id: null, name: null }]) {
      const o = document.createElement('option');
      o.value = m.id ? `${set.id}:${m.id}` : set.id;
      o.textContent = m.name ? `${set.short || set.title} · ${m.name}` : (set.short || set.title);
      sel.appendChild(o);
    }
  }
  sel.value = SET.mysterySets && MYSTERY ? `${SET.id}:${MYSTERY.id}` : SET.id;
  $('#manual-date').value = dayKey(now);
  $('#manual-date').max = dayKey(now);   // 還沒發生的祈禱記不了
  $('#manual-time').value = localTime(now);
  $('#manual-note').value = '';
  $('#manual-error').hidden = true;
  renderManualLog();
}

function renderManualLog() {
  const list = $('#manual-log');
  list.textContent = '';
  const logged = records.filter((r) => r.mode === 'offline')
    .sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 10);
  $('#manual-empty').hidden = logged.length > 0;
  for (const r of logged) list.appendChild(logRow(r, () => { renderManual(); renderHome(); }));
}

function saveManual() {
  const date = $('#manual-date').value;
  const time = $('#manual-time').value;
  const error = $('#manual-error');
  const fail = (msg) => { error.textContent = msg; error.hidden = false; };

  if (!date || !time) return fail('請填上日期與時間。');
  const when = new Date(`${date}T${time}`);
  if (Number.isNaN(when.getTime())) return fail('日期或時間不正確。');
  if (when.getTime() > Date.now() + 60000) return fail('不能補記還沒到的時間。');

  const [setId, mysteryId] = $('#manual-set').value.split(':');
  records.push({
    id: newId(),
    ts: when.toISOString(),
    mode: 'offline',
    secs: 0,
    note: $('#manual-note').value.trim(),
    set: setId,
    mystery: mysteryId || null,
  });
  saveRecords();
  buzz(BUZZ.bead);
  toast(`已補記 ${when.getMonth() + 1}/${when.getDate()} 的祈禱`);
  renderManual();
  renderHome();
}

/* ── 善功：祈禱、讀經、九日敬禮放在一起 ─────────────── */
// 全都是從各部分自己的紀錄整理出來的，這一頁不另外存任何東西：
//   祈禱     每唸一次一朵（串經是白花，玫瑰經是紅玫瑰）
//   讀經     有讀經的每一天一朵金色百合，那天讀的每一段都在裡面
//   九日敬禮 念過的每一天一朵九瓣紫花（同一天補念了兩天就是兩朵）
let calMonth = new Date();
let deedSel = null;           // 月曆上選的那一天（YYYY-MM-DD）

const DEED_KINDS = ['prayer', 'bible', 'novena'];
const DEED_NAME = { prayer: '祈禱', bible: '讀經', novena: '九日敬禮' };
const CN_N = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const WEEKDAY = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const keyToDate = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };

// 所有的善功，依時間先後。每一筆 { kind, flower, at, key, … }：flower 決定畫哪一種花
function allDeeds() {
  const out = [];
  for (const rec of records) {
    const at = new Date(rec.ts);
    if (Number.isNaN(at.getTime())) continue;
    const id = rec.set || 'chaplet';
    out.push({ kind: 'prayer', flower: id, at, key: dayKey(at), rec, set: SETS.find((s) => s.id === id) || null });
  }
  const byDay = new Map();
  for (const r of typeof bibleDeeds === 'function' ? bibleDeeds() : []) {
    if (Number.isNaN(r.at.getTime())) continue;
    const key = dayKey(r.at);
    if (!byDay.has(key)) byDay.set(key, { kind: 'bible', flower: 'bible', at: r.at, key, reads: [] });
    byDay.get(key).reads.push(r);
  }
  out.push(...byDay.values());
  // 九日敬禮只記了哪一天，沒有時刻：排在那天的中午
  for (const n of typeof novenaDeeds === 'function' ? novenaDeeds() : []) {
    out.push({ kind: 'novena', flower: 'novena', at: new Date(`${n.date}T12:00`), key: n.date, nov: n });
  }
  return out.sort((a, b) => a.at - b.at);
}
const deedsIn = (all, y, m) => all.filter((x) => x.at.getFullYear() === y && x.at.getMonth() === m);
const monthOf = (d) => d.getFullYear() * 12 + d.getMonth();

// 連續天數：今天還沒做也不中斷，從昨天往回數
function deedStreak(keys) {
  const cursor = new Date();
  if (!keys.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let n = 0;
  while (keys.has(dayKey(cursor))) { n++; cursor.setDate(cursor.getDate() - 1); }
  return n;
}

// 一段經文怎麼稱呼：每日福音的勾記下的是「今日福音」；勾的是別天的，寫出是哪一天的
function readLabel(r) {
  if (!r.daily) return r.ref;
  if (r.daily === dayKey(r.at)) return `今日福音 ${r.ref}`;
  const d = keyToDate(r.daily);
  return `${d.getMonth() + 1}月${d.getDate()}日的福音 ${r.ref}`;
}

/* ── 善功花束 ─────────────────────────────────────── */
// 一個月一束花：每做一件善功開一朵。慈悲串經是白花，玫瑰經是紅玫瑰——
// 「玫瑰經」本來就是玫瑰花冠；白色取自慈悲耶穌像裡淡色的那道光。
// 讀經是金色的百合，九日敬禮是九瓣的紫花。
// 這個月的第一件放在正中，之後順著黃金角一圈圈往外，花束是從中間長出來的。
const SVG_NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};
// 每朵花拿一點固定的偏移，角度、大小都不一樣，整束才不像用尺量出來的
const wobble = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

// 花瓣的漸層畫在每一片花瓣自己的座標裡（objectBoundingBox）：根部在下、尖端在上，
// 所以不管怎麼旋轉縮放，都是根部深、邊緣亮。用 userSpaceOnUse 的話，漸層會在
// 花瓣自己的變形之後才解算，明暗就落在亂七八糟的地方。
// id 是整份文件共用的，所以每張圖各給一個前綴，免得互相搶。
function flowerDefs(svg, pre) {
  const d = svgEl('defs');
  const lin = (id, stops, dir = ['0.5', '1', '0.5', '0']) => {
    const g = svgEl('linearGradient', { id: `${pre}-${id}`, x1: dir[0], y1: dir[1], x2: dir[2], y2: dir[3] });
    for (const [o, c] of stops) g.appendChild(svgEl('stop', { offset: o, 'stop-color': c }));
    d.appendChild(g);
  };
  lin('r1', [['0%', '#8E2A24'], ['55%', '#C4573F'], ['100%', '#CF6848']]);   // 玫瑰外輪最亮
  lin('r2', [['0%', '#7A211C'], ['60%', '#AE3B2C'], ['100%', '#B8452F']]);
  lin('r3', [['0%', '#651814'], ['65%', '#962D24'], ['100%', '#A13326']]);   // 越往花心越深
  lin('w', [['0%', '#D9CFC0'], ['50%', '#F2ECE2'], ['100%', '#FFFFFF']]);
  lin('l1', [['0%', '#C27F17'], ['50%', '#E4AE3C'], ['100%', '#F7DA85']]);   // 百合外輪
  lin('l2', [['0%', '#B87413'], ['55%', '#DDA233'], ['100%', '#F2CB62']]);   // 百合內輪
  lin('v', [['0%', '#47205F'], ['50%', '#7A4CA8'], ['100%', '#AE8BD9']]);     // 九瓣紫花
  lin('leaf', [['0%', '#4A6B3A'], ['100%', '#76944F']], ['0', '0', '1', '1']);
  svg.appendChild(d);
}

// 玫瑰：三輪花瓣加一個捲起來的花心。全開時半徑約 112。
const ROSE_PETAL = 'M0 0 C-34 -4 -60 -26 -58 -56 C-56 -82 -32 -98 -11 -90 C-5 -88 5 -88 11 -90 '
                 + 'C32 -98 56 -82 58 -56 C60 -26 34 -4 0 0 Z';
const ROSE_WHORLS = [
  { n: 5, turn: 0,  grad: 'r1', dist: 16, s: 1.00 },
  { n: 5, turn: 36, grad: 'r2', dist: 10, s: 0.74 },
  { n: 5, turn: 18, grad: 'r3', dist: 5,  s: 0.50 },
  { n: 3, turn: 50, grad: 'r3', dist: 2,  s: 0.30 },
];
function drawRose(g, pre, r, seed) {
  const k = r / 112;
  const line = Math.max(0.55, Math.min(1.6, r * 0.036));   // 描邊跟著花的大小，小花才不會糊成一團
  for (const w of ROSE_WHORLS) {
    for (let i = 0; i < w.n; i++) {
      const j = wobble(seed * 7 + i, w.s) - 0.5;
      const s = w.s * (1 + j * 0.12);
      g.appendChild(svgEl('path', {
        d: ROSE_PETAL, fill: `url(#${pre}-${w.grad})`, stroke: '#5A1512',
        'stroke-width': line / k / s, 'stroke-linejoin': 'round',
        transform: `rotate(${w.turn + (360 / w.n) * i + j * 10}) translate(0 ${-w.dist}) scale(${s})`,
      }));
    }
  }
  g.appendChild(svgEl('circle', { r: 9, fill: '#651814' }));   // 捲芯中間別透出底色
  g.appendChild(svgEl('path', {
    d: 'M-2 2 C4 -6 14 -3 13 5 C12 13 1 15 -6 10 C-14 3 -10 -9 1 -12',
    fill: 'none', stroke: '#5A1512', 'stroke-width': line / k * 1.1, 'stroke-linecap': 'round',
  }));
  return k;
}

// 白花：五片圓瓣、淡黃的環、金黃的眼。輪廓和玫瑰完全不同，縮到很小也分得出來。
// 全開時半徑約 62。
const WHITE_PETAL = 'M0 -5 C-21 -9 -32 -30 -25 -46 C-18 -63 18 -63 25 -46 C32 -30 21 -9 0 -5 Z';
function drawWhite(g, pre, r, seed) {
  const k = (r / 62) * 0.92;
  const line = Math.max(0.55, Math.min(1.5, r * 0.034));
  for (let i = 0; i < 5; i++) {
    const j = wobble(seed * 5 + i, 3.3) - 0.5;
    const t = `rotate(${i * 72 + j * 8}) scale(${1 + j * 0.1})`;
    g.appendChild(svgEl('path', {
      d: WHITE_PETAL, fill: `url(#${pre}-w)`, stroke: '#8C7A66',
      'stroke-width': line / k, 'stroke-linejoin': 'round', transform: t,
    }));
    g.appendChild(svgEl('path', {
      d: 'M0 -14 C-1 -26 0 -36 0 -44', fill: 'none', stroke: '#B8A993', opacity: 0.6,
      'stroke-width': line / k * 0.7, 'stroke-linecap': 'round', transform: t,
    }));
  }
  g.appendChild(svgEl('circle', { r: 14, fill: '#FFF8E6', stroke: '#8C7A66', 'stroke-width': line / k * 0.8 }));
  for (let i = 0; i < 5; i++) {
    const a = ((i * 72 + 36) * Math.PI) / 180;
    g.appendChild(svgEl('circle', { cx: Math.sin(a) * 9.5, cy: -Math.cos(a) * 9.5, r: 2.2, fill: '#E9C45A' }));
  }
  g.appendChild(svgEl('circle', { r: 6.5, fill: '#E0A92E', stroke: '#9A6F1A', 'stroke-width': line / k * 0.6 }));
  return k;
}

// 讀經是金色的百合：「你們觀察一下田間的百合花怎樣生長」（瑪 6:28）。
// 外三片寬、內三片窄的尖瓣，淡綠的花心，六根花絲帶著褐色的花藥；六個尖角和兩種圓花都不像。
// 全開時半徑約 66。
const LILY_OUT = 'M0 -3 C-14 -11 -21 -28 -18 -43 C-15 -55 -6 -61 0 -67 C6 -61 15 -55 18 -43 C21 -28 14 -11 0 -3 Z';
const LILY_IN  = 'M0 -3 C-10 -12 -15 -28 -13 -42 C-11 -53 -4 -59 0 -64 C4 -59 11 -53 13 -42 C15 -28 10 -12 0 -3 Z';
function drawLily(g, pre, r, seed) {
  const k = (r / 66) * 0.96;
  const line = Math.max(0.55, Math.min(1.5, r * 0.034));
  for (const [turn, d, grad] of [[0, LILY_OUT, 'l1'], [60, LILY_IN, 'l2']]) {
    for (let i = 0; i < 3; i++) {
      const j = wobble(seed * 3 + i + turn, 4.1) - 0.5;
      const t = `rotate(${turn + i * 120 + j * 9}) scale(${1 + j * 0.08})`;
      g.appendChild(svgEl('path', {
        d, fill: `url(#${pre}-${grad})`, stroke: '#8A5A12',
        'stroke-width': line / k, 'stroke-linejoin': 'round', transform: t,
      }));
      g.appendChild(svgEl('path', {
        d: 'M0 -9 C-1 -24 0 -42 0 -56', fill: 'none', stroke: '#A86C14', opacity: 0.55,
        'stroke-width': line / k * 0.8, 'stroke-linecap': 'round', transform: t,
      }));
    }
  }
  g.appendChild(svgEl('circle', { r: 11, fill: '#D9CF7E', opacity: 0.9 }));
  for (let i = 0; i < 6; i++) {
    const deg = i * 60 + 30 + (wobble(seed + i, 6.6) - 0.5) * 14;
    const a = (deg * Math.PI) / 180;
    const x = (Math.sin(a) * 27).toFixed(1);
    const y = (-Math.cos(a) * 27).toFixed(1);
    g.appendChild(svgEl('line', {
      x1: 0, y1: 0, x2: x, y2: y, stroke: '#B9AE58', 'stroke-width': line / k * 0.9, 'stroke-linecap': 'round',
    }));
    g.appendChild(svgEl('ellipse', {
      cx: x, cy: y, rx: 2.6, ry: 5.2, fill: '#8C451A', transform: `rotate(${(deg + 90).toFixed(1)} ${x} ${y})`,
    }));
  }
  g.appendChild(svgEl('circle', { r: 4, fill: '#8F9C3C', stroke: '#66712A', 'stroke-width': line / k * 0.6 }));
  return k;
}

// 九日敬禮是九瓣的紫花：九天，一天一片花瓣。金黃的花盤上一圈圈小點。全開時半徑約 52。
const NINE_PETAL = 'M0 -6 C-8 -12 -11.5 -28 -10 -41 C-9 -51 9 -51 10 -41 C11.5 -28 8 -12 0 -6 Z';
function drawNine(g, pre, r, seed) {
  const k = (r / 52) * 0.96;
  const line = Math.max(0.55, Math.min(1.5, r * 0.034));
  for (let i = 0; i < 9; i++) {
    const j = wobble(seed * 9 + i, 5.7) - 0.5;
    const t = `rotate(${i * 40 + j * 7}) scale(${1 + j * 0.1})`;
    g.appendChild(svgEl('path', {
      d: NINE_PETAL, fill: `url(#${pre}-v)`, stroke: '#3F1D56',
      'stroke-width': line / k, 'stroke-linejoin': 'round', transform: t,
    }));
    g.appendChild(svgEl('path', {
      d: 'M0 -14 C0 -24 0 -32 0 -42', fill: 'none', stroke: '#E9DDF5', opacity: 0.35,
      'stroke-width': line / k * 0.8, 'stroke-linecap': 'round', transform: t,
    }));
  }
  g.appendChild(svgEl('circle', { r: 13, fill: '#E7B53A', stroke: '#8C6216', 'stroke-width': line / k * 0.8 }));
  for (let i = 0; i < 22; i++) {
    const rho = 2.2 * Math.sqrt(i + 0.6);
    const th = i * 2.39996;
    g.appendChild(svgEl('circle', {
      cx: (rho * Math.cos(th)).toFixed(2), cy: (rho * Math.sin(th)).toFixed(2),
      r: (0.8 + rho * 0.07).toFixed(2), fill: '#A9701A', opacity: 0.85,
    }));
  }
  return k;
}

// 花的種類：祈禱用經文的 id（玫瑰經、串經），讀經與九日敬禮各一種
const FLOWER = { rosary: drawRose, chaplet: drawWhite, bible: drawLily, novena: drawNine };
const drawFlower = (kind) => FLOWER[kind] || drawWhite;

function drawLeaf(g, pre, x, y, rot, s) {
  const t = `translate(${x} ${y}) rotate(${rot}) scale(${s})`;
  g.appendChild(svgEl('path', {
    d: 'M0 0 C18 -12 46 -12 62 2 C46 18 18 16 0 0 Z', fill: `url(#${pre}-leaf)`, stroke: '#35502C',
    'stroke-width': 1.4 / s, 'stroke-linejoin': 'round', transform: t,
  }));
  g.appendChild(svgEl('path', {
    d: 'M3 1 C20 0 40 2 58 2', fill: 'none', stroke: '#35502C', 'stroke-width': 1 / s, opacity: 0.5, transform: t,
  }));
}

// 圖例用的小花
function flowerIcon(kind) {
  const svg = svgEl('svg', { viewBox: '0 0 40 40', class: 'bq-icon', 'aria-hidden': 'true' });
  const pre = `ic-${kind}`;
  flowerDefs(svg, pre);
  const g = svgEl('g');
  const k = drawFlower(kind)(g, pre, 18, 2);
  g.setAttribute('transform', `translate(20 20) scale(${k.toFixed(4)})`);
  svg.appendChild(g);
  return svg;
}

// 花束裡的每一種花：兩套經文、讀經、九日敬禮
const flowerKinds = () => [...SETS.map((s) => [s.id, s.short || s.title]), ['bible', '讀經'], ['novena', '九日敬禮']];
// 尖瓣的百合看起來比圓的花小一點，畫大一些；串經的白花稍小
const FLOWER_SIZE = { chaplet: 0.95, bible: 1.06 };

// 花束的版面。花越多，花束張得越開、每朵越小，但整束都留在畫面裡。
const TIE = { x: 200, y: 372 };
function bouquetLayout(n) {
  const rx = n ? Math.min(150, 36 + 22 * Math.sqrt(n)) : 70;
  const ry = rx * 0.8;
  const cy = TIE.y - ry - 70;
  const fr = n ? Math.min(46, Math.max(9, Math.sqrt((rx * ry) / n) * 1.2)) : 0;
  return { cx: 200, cy, rx, ry, fr };
}

let bouquetFlowers = [];     // 目前畫出來的每一朵：位置與對應的那一次祈禱
let bouquetPastCount = 0;    // 這個月的花束後面襯著幾束之前的花束

const PAST_MAX = 2;          // 最多襯幾束之前的花束：左後、右後各一束（第三束會被擋住，標籤也容易看錯）
const PAST_LOOK = 12;        // 往前最多看幾個月
const PAST_FLOWERS = 60;     // 之前的花束每束最多畫幾朵，免得 SVG 太重
// 之前的花束擺的位置（綁帶點）與大小：最近的在左後方、次近的在右後方
const PAST_SLOTS = [
  { tx: TIE.x - 105, ty: TIE.y - 40, s: 0.6 },
  { tx: TIE.x + 105, ty: TIE.y - 40, s: 0.56 },
];

// 往前找最近、有善功的幾個月（最多看 12 個月）
function pastMonthsBefore(all, y, m) {
  const have = new Set(all.map((x) => monthOf(x.at)));
  const out = [];
  for (let k = 1; k <= PAST_LOOK && out.length < PAST_MAX; k++) {
    const d = new Date(y, m - k, 1);
    if (have.has(monthOf(d))) out.push(d);
  }
  return out;
}

const monthName = (d, y) => (d.getFullYear() === y ? `${d.getMonth() + 1}月` : `${d.getFullYear()}年${d.getMonth() + 1}月`);

// 一個月的整束花（包裝紙、莖、葉、綁帶、花）。month 是這個月的善功，依時間先後。
// past 為 true 是襯在後面的之前幾個月：花不開、不能點，只畫前 PAST_FLOWERS 朵。
function bouquetGroup(y, m, month, pre, { past = false } = {}) {
  const count = {};             // 每一種花各幾朵；nth 是這一朵是這個月的第幾朵
  const all = month.map((x) => ({ ...x, nth: (count[x.flower] = (count[x.flower] || 0) + 1) }));
  const days = new Set(all.map((x) => x.key));
  const shown = past ? all.slice(0, PAST_FLOWERS) : all;
  const N = shown.length;
  const L = bouquetLayout(N);
  const reach = N ? 1 : 0.6;

  const g = svgEl('g', past ? { class: 'bq-past', 'data-y': y, 'data-m': m + 1 } : {});

  // 襯在後面的包裝紙，像扇子一樣張開
  const top = L.cy - L.ry - (N ? L.fr * 0.6 : 20);
  g.appendChild(svgEl('path', {
    class: 'bq-back',
    d: `M${TIE.x - 18} ${TIE.y + 8} L${L.cx - L.rx - 26} ${L.cy - L.ry * 0.15}`
     + ` Q${L.cx} ${top - 40} ${L.cx + L.rx + 26} ${L.cy - L.ry * 0.15} L${TIE.x + 18} ${TIE.y + 8} Z`,
  }));

  const list = shown.map((x, i) => {
    const rho = Math.sqrt((i + (N === 1 ? 0 : 0.5)) / N);
    const th = i * 2.39996;                              // 黃金角
    const j = wobble(i, 9.1) - 0.5;
    return {
      ...x, i,
      x: L.cx + (L.rx - L.fr * 0.55) * rho * Math.cos(th),
      y: L.cy + (L.ry - L.fr * 0.55) * rho * Math.sin(th),
      r: L.fr * (1 + j * 0.16) * (FLOWER_SIZE[x.flower] || 1),
      rot: j * 40,
    };
  });

  // 莖：每一朵都收到綁帶那一點
  const stems = svgEl('g', { class: 'bq-stems' });
  for (const f of list) {
    const mx = f.x * 0.35 + TIE.x * 0.65;
    stems.appendChild(svgEl('path', {
      d: `M${f.x.toFixed(1)} ${f.y.toFixed(1)} Q${mx.toFixed(1)} ${(f.y + (TIE.y - f.y) * 0.55).toFixed(1)}`
       + ` ${(TIE.x + (f.x - TIE.x) * 0.08).toFixed(1)} ${TIE.y}`,
      'stroke-width': Math.max(1.2, L.fr * 0.07),
    }));
  }
  g.appendChild(stems);

  // 葉子從花束邊緣探出來
  const leaves = svgEl('g');
  const nLeaves = N ? Math.min(8, 3 + Math.round(N / 6)) : 4;
  for (let i = 0; i < nLeaves; i++) {
    const a = ((150 + (i / Math.max(1, nLeaves - 1)) * 240) * Math.PI) / 180;
    const lx = L.cx + (L.rx + L.fr * 0.1) * reach * Math.cos(a);
    const ly = L.cy + (L.ry + L.fr * 0.1) * reach * Math.sin(a);
    const deg = (Math.atan2(ly - L.cy, lx - L.cx) * 180) / Math.PI;
    drawLeaf(leaves, pre, lx, ly, deg - 10 + (wobble(i, 2.2) - 0.5) * 30,
             N ? Math.max(0.42, Math.min(0.85, L.fr / 44)) : 0.7);
  }
  g.appendChild(leaves);

  // 前面的包裝紙與綁帶
  const fw = 76;
  g.appendChild(svgEl('path', {
    class: 'bq-front',
    d: `M${TIE.x - fw} ${TIE.y - 30} L${TIE.x + fw} ${TIE.y - 30} L${TIE.x + 24} 436 L${TIE.x - 24} 436 Z`,
  }));
  g.appendChild(svgEl('path', { class: 'bq-fold', d: `M${TIE.x - fw + 8} ${TIE.y - 26} L${TIE.x - 4} 436` }));
  const bow = svgEl('g', { class: 'bq-bow', transform: `translate(${TIE.x} ${TIE.y + 6})` });
  for (const d of [
    'M0 0 C-10 14 -16 30 -22 44 L-12 40 L-8 50 C-4 34 -2 16 0 0 Z',
    'M0 0 C8 16 12 30 20 42 L10 40 L7 50 C4 32 2 16 0 0 Z',
  ]) bow.appendChild(svgEl('path', { d, class: 'tail' }));
  for (const d of [
    'M0 0 C-14 -16 -40 -16 -38 -2 C-36 10 -14 8 0 0 Z',
    'M0 0 C14 -16 40 -16 38 -2 C36 10 14 8 0 0 Z',
  ]) bow.appendChild(svgEl('path', { d, class: 'loop' }));
  bow.appendChild(svgEl('ellipse', { rx: 7, ry: 6, class: 'knot' }));
  g.appendChild(bow);

  // 花：上面的在後、下面的在前，才疊得像一束
  const flowers = svgEl('g');
  for (const f of [...list].sort((a, b) => a.y - b.y)) {
    const outer = past
      ? svgEl('g', { class: `bq-past-flower ${f.flower}`, transform: `translate(${f.x.toFixed(1)} ${f.y.toFixed(1)})` })
      : svgEl('g', {
        class: `flower ${f.flower}`, transform: `translate(${f.x.toFixed(1)} ${f.y.toFixed(1)})`,
        'data-set': f.flower, 'data-kind': f.kind, 'data-nth': f.nth, 'data-day': f.at.getDate(), 'data-key': f.key,
        style: `--i:${f.i}`,
      });
    const shape = svgEl('g');
    // 花是照原始大小畫的，畫完才知道要縮多少，再把整朵縮到定位
    const k = drawFlower(f.flower)(shape, pre, f.r, f.i + 1);
    shape.setAttribute('transform', `rotate(${f.rot.toFixed(1)}) scale(${k.toFixed(4)})`);
    if (past) {
      outer.appendChild(shape);                          // 之前的花不開花、沒有光圈，也不接受輕觸
    } else {
      const grow = svgEl('g', { class: 'grow' });        // 開花的動畫只動這一層
      grow.appendChild(shape);
      outer.appendChild(grow);
      outer.appendChild(svgEl('circle', { class: 'halo', r: (f.r * 1.1).toFixed(1) }));
    }
    flowers.appendChild(outer);
  }
  g.appendChild(flowers);

  // 畫布是照一整束滿月的花留的位置。花還少的時候，上面會空出一大片——
  // 把畫布裁到實際有東西的地方，花束才不會孤零零地縮在卡片底部。
  const paperTop = 0.5 * (L.cy - L.ry * 0.15) + 0.5 * (top - 40);
  const flowerTop = Math.min(Infinity, ...list.map((f) => f.y - f.r * 1.15));
  const leafTop = L.cy - (L.ry + L.fr * 0.1) * reach - 56;
  return {
    g, flowers: list, top: Math.min(paperTop, flowerTop, leafTop),
    total: all.length, count, days,
  };
}

// all 是全部的善功，month 是正在看的這個月的
function renderBouquet(all, month) {
  const y = calMonth.getFullYear();
  const m = calMonth.getMonth();
  const pre = 'bq';

  const svg = svgEl('svg', { viewBox: '0 0 400 440', class: 'bouquet', role: 'img' });
  flowerDefs(svg, pre);

  // 這個月的花束：花、圖例與標題都用它
  const cur = bouquetGroup(y, m, month, pre);
  bouquetFlowers = cur.flowers;
  const N = bouquetFlowers.length;

  // 之前幾個月的花束襯在後面：最遠的先畫，近的疊在前面
  const pasts = pastMonthsBefore(all, y, m).map((d, i) => ({ d, slot: PAST_SLOTS[i] }));
  bouquetPastCount = pasts.length;

  svg.appendChild(svgEl('title')).textContent = `${y} 年 ${m + 1} 月的善功花束，共 ${N} 朵`
    + (pasts.length ? `；後面是 ${pasts.map((p) => monthName(p.d, y)).join('、')}的花束` : '');

  const pastTops = [];
  for (const p of [...pasts].reverse()) {
    const pg = bouquetGroup(p.d.getFullYear(), p.d.getMonth(), deedsIn(all, p.d.getFullYear(), p.d.getMonth()), pre, { past: true });
    const { tx, ty, s } = p.slot;
    pg.g.setAttribute('transform', `translate(${tx} ${ty}) scale(${s}) translate(${-TIE.x} ${-TIE.y})`);
    svg.appendChild(pg.g);
    pastTops.push(ty + s * (pg.top - TIE.y));
  }
  // 薄霧罩在之前的花束上，讓它們看起來比較遠；這個月的花束畫在霧的上面
  if (pasts.length) svg.appendChild(svgEl('rect', { class: 'bq-mist', x: 0, y: 0, width: 400, height: 440 }));
  svg.appendChild(cur.g);

  // 之前幾個月的月份標籤：寫在綁帶下面，蓋在這個月的紙上也看得清楚
  if (pasts.length) {
    const tags = svgEl('g', { class: 'bq-past-tags' });
    for (const p of pasts) {
      const text = monthName(p.d, y);
      const w = [...text].reduce((a, c) => a + (/[一-鿿]/.test(c) ? 16 : 9), 0) + 14;
      const cy = p.slot.ty + 50;
      tags.appendChild(svgEl('rect', {
        class: 'bq-past-tag', x: p.slot.tx - w / 2, y: cy - 11, width: w, height: 22, rx: 11,
      }));
      const label = svgEl('text', {
        class: 'bq-past-label', x: p.slot.tx, y: cy, 'text-anchor': 'middle', 'dominant-baseline': 'central',
      });
      label.textContent = text;
      tags.appendChild(label);
    }
    svg.appendChild(tags);
  }

  // 畫布是照一整束滿月的花留的位置，裁到實際有東西的地方（之前的花束也算進去）
  const vbTop = Math.max(0, Math.floor(Math.min(cur.top, ...pastTops) - 12));
  svg.setAttribute('viewBox', `0 ${vbTop} 400 ${440 - vbTop}`);

  // 花很小，點不準是常態。輕觸時找離手指最近的那一朵，而不是非得點在花瓣上。
  // 這個月沒有花在手指附近時，若點到後面的某一束，就換成那個月。
  svg.addEventListener('click', (e) => {
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    let best = null;
    let bestD = Infinity;
    for (const f of bouquetFlowers) {
      const d = Math.hypot(f.x - pt.x, f.y - pt.y);
      if (d < bestD) { bestD = d; best = f; }
    }
    if (best && bestD <= Math.max(best.r * 1.35, 26)) { readFlower(best, m); return; }

    // 前面這個月的紙包著的地方不算後面的花束
    const onPaper = pt.y >= TIE.y - 30 && Math.abs(pt.x - TIE.x) <= 76;
    const back = onPaper ? null : [...svg.querySelectorAll('.bq-past')].reverse().find((g) => {
      const b = g.getBoundingClientRect();
      return e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom;
    });
    if (back) {
      calMonth = new Date(Number(back.dataset.y), Number(back.dataset.m) - 1, 1);
      renderMonth();
      return;
    }
    clearFlower();
  });

  const rose = $('#rose');
  rose.textContent = '';
  rose.appendChild(svg);

  // 花束下面的一行：每一種花各幾朵、共幾天（只算這個月）
  const legend = $('#bq-legend');
  legend.textContent = '';
  for (const [kind, name] of flowerKinds()) {
    const key = el('span', 'bq-key');
    key.dataset.set = kind;
    key.appendChild(flowerIcon(kind));
    key.appendChild(document.createTextNode(`${name} `));
    key.appendChild(el('b', null, String(cur.count[kind] || 0)));
    legend.appendChild(key);
  }
  legend.appendChild(el('span', 'bq-days', `${cur.days.size} 天`));

  $('#rose-read').textContent = bouquetHint();
}

// 輕觸的提示；這個月沒有紀錄時，若後面有之前的花束，順便說一聲
function bouquetHint() {
  if (bouquetFlowers.length) return '輕觸一朵花，看是哪一天、做了什麼。';
  return '這個月還沒有紀錄。' + (bouquetPastCount ? '後面是之前幾個月的花束。' : '');
}

function clearFlower() {
  const svg = $('#rose .bouquet');
  if (!svg) return;
  for (const n of svg.querySelectorAll('.bq-veil, .bq-lifted')) n.remove();
  $('#rose-read').textContent = bouquetHint();
}

// 一朵花說的話：哪一天、幾點、是什麼
function flowerText(f, m) {
  const date = `${m + 1} 月 ${f.at.getDate()} 日`;
  let parts;
  let detail = '';
  if (f.kind === 'bible') {
    parts = [date, `讀經第 ${f.nth} 天`];
    const shown = f.reads.slice(0, 3).map(readLabel);
    detail = shown.join('、') + (f.reads.length > 3 ? ` 等 ${f.reads.length} 段` : '');
  } else if (f.kind === 'novena') {
    parts = [date, `${f.nov.name}第${CN_N[f.nov.n - 1]}天`];
  } else {
    const set = f.set;
    const mystery = set && f.rec.mystery && set.mysterySets
      ? (set.mysterySets.find((x) => x.id === f.rec.mystery) || {}).name : '';
    parts = [`${date} ${fmtTime(f.at)}`, `${set ? set.short || set.title : '祈禱'}第 ${f.nth} 次`];
    detail = [mystery, f.rec.note].filter(Boolean).join('、');
  }
  const sameDay = bouquetFlowers.filter((x) => x.key === f.key).length;
  if (sameDay > 1) parts.push(`當天共 ${sameDay} 朵`);
  return parts.join(' · ') + (detail ? ` — ${detail}` : '');
}

// 點到一朵：說出是哪一天、做了什麼，把同一天的花都標出來，月曆也換到那一天。
// 其餘的不是調透明——那樣後面的莖會穿過花瓣露出來——而是在整束上面蓋一層
// 薄紗，再把那天的幾朵複製一份放到紗的上面。
function readFlower(f, m) {
  const svg = $('#rose .bouquet');
  clearFlower();
  svg.appendChild(svgEl('rect', { class: 'bq-veil', x: 0, y: 0, width: 400, height: 440 }));   // 蓋過整張畫布，裁過也一樣
  const lifted = svgEl('g', { class: 'bq-lifted' });
  for (const node of svg.querySelectorAll('.flower')) {
    if (node.dataset.key !== f.key) continue;
    const copy = node.cloneNode(true);
    copy.classList.add('picked');
    copy.style.setProperty('--i', 0);                // 立刻開出來，不必排隊
    lifted.appendChild(copy);
  }
  svg.appendChild(lifted);
  $('#rose-read').textContent = flowerText(f, m);
  pickDay(f.key, false);
}

function renderHistory() {
  const all = allDeeds();
  const keys = new Set(all.map((x) => x.key));
  renderStats($('#history-stats'), [
    [deedStreak(keys), '連續天數'],
    [keys.size, '善功天數'],
    [all.length, '累計善功'],
  ]);
  renderMonth(all);
  renderLog();
}

// 正在看的這個月：花束、月曆、選的那一天、和上個月比的數字
let monthDeeds = [];
function renderMonth(all = allDeeds()) {
  const y = calMonth.getFullYear();
  const m = calMonth.getMonth();
  monthDeeds = deedsIn(all, y, m);
  // 選的那一天要在這個月裡：看本月就選今天，看別的月就選那個月最後一天有紀錄的
  if (!deedSel || keyToDate(deedSel).getFullYear() !== y || keyToDate(deedSel).getMonth() !== m) {
    const now = new Date();
    deedSel = now.getFullYear() === y && now.getMonth() === m ? dayKey(now)
      : monthDeeds.length ? monthDeeds[monthDeeds.length - 1].key : null;
  }
  $('#cal-label').textContent = `${y} 年 ${m + 1} 月`;
  renderBouquet(all, monthDeeds);
  renderDeedCalendar();
  renderDeedDay();
  renderDeedNums(all);
}

// 換到某一天：月曆標出來，下面列出那天的善功。fromCal 是點月曆來的：花束回到原樣
function pickDay(key, fromCal) {
  deedSel = key;
  if (fromCal) clearFlower();
  renderDeedCalendar();
  renderDeedDay();
}

// 月曆：每一天下面幾個小圓點，祈禱紅、讀經金、九日敬禮紫
function renderDeedCalendar() {
  const y = calMonth.getFullYear();
  const m = calMonth.getMonth();
  const kinds = new Map();
  for (const x of monthDeeds) {
    if (!kinds.has(x.key)) kinds.set(x.key, new Set());
    kinds.get(x.key).add(x.kind);
  }
  const grid = $('#cal-grid');
  grid.textContent = '';
  const todayKey = dayKey(new Date());
  for (let i = 0; i < new Date(y, m, 1).getDay(); i++) grid.appendChild(el('span', 'cal-pad'));
  for (let d = 1, n = new Date(y, m + 1, 0).getDate(); d <= n; d++) {
    const key = dayKey(new Date(y, m, d));
    const has = DEED_KINDS.filter((k) => kinds.has(key) && kinds.get(key).has(k));
    const b = el('button', 'cal-day in');
    b.type = 'button';
    b.dataset.key = key;
    b.append(el('span', 'cal-n', String(d)));
    const dots = el('span', 'cal-dots');
    for (const k of has) dots.append(el('i', `cal-dot is-${k}`));
    b.append(dots);
    if (has.length) b.classList.add('has');
    if (key === todayKey) b.classList.add('today');
    if (key > todayKey) { b.classList.add('future'); b.disabled = true; }
    b.classList.toggle('sel', key === deedSel);
    b.setAttribute('aria-pressed', String(key === deedSel));
    b.setAttribute('aria-label', `${m + 1}月${d}日${has.length ? `：${has.map((k) => DEED_NAME[k]).join('、')}` : ''}`);
    b.addEventListener('click', () => pickDay(key, true));
    grid.appendChild(b);
  }
}

// 選的那一天做了什麼：有時刻的依先後，九日敬禮（只記了哪一天）放在最後
function renderDeedDay() {
  const box = $('#deed-day');
  box.textContent = '';
  if (!deedSel) {
    box.append(el('p', 'deed-none', '這個月還沒有紀錄。'));
    return;
  }
  const d = keyToDate(deedSel);
  const head = el('h3', 'deed-day-h', `${d.getMonth() + 1}月${d.getDate()}日 ${WEEKDAY[d.getDay()]}`);
  let lit = null;
  try { lit = typeof lectionaryDay === 'function' ? lectionaryDay(deedSel) : null; } catch { lit = null; }
  if (lit && lit.name) head.append(el('small', null, lit.name));
  box.append(head);

  const rows = [];
  for (const x of monthDeeds) {
    if (x.key !== deedSel) continue;
    if (x.kind === 'prayer') {
      const set = x.set;
      const mystery = set && x.rec.mystery && set.mysterySets
        ? (set.mysterySets.find((s) => s.id === x.rec.mystery) || {}).name : '';
      rows.push({ kind: 'prayer', at: x.at, what: set ? set.title : '祈禱', sub: [mystery, x.rec.note].filter(Boolean).join(' · '),
                  tag: x.rec.mode === 'offline' ? '補記' : '' });
    } else if (x.kind === 'bible') {
      for (const r of x.reads) rows.push({ kind: 'bible', at: r.at, what: readLabel(r), sub: r.title });
    } else {
      rows.push({ kind: 'novena', at: null, what: `${x.nov.name} 第${CN_N[x.nov.n - 1]}天`, sub: '' });
    }
  }
  if (!rows.length) {
    box.append(el('p', 'deed-none', deedSel === dayKey(new Date()) ? '今天還沒有紀錄。' : '這一天沒有紀錄。'));
    return;
  }
  rows.sort((a, b) => (a.at && b.at ? a.at - b.at : a.at ? -1 : b.at ? 1 : 0));
  const ul = el('ul', 'deed-list');
  for (const r of rows) {
    const li = el('li', `deed is-${r.kind}`);
    li.dataset.kind = r.kind;
    li.append(el('span', 'deed-dot'), el('span', 'deed-time', r.at ? fmtTime(r.at) : ''));
    const what = el('span', 'deed-what', r.what);
    if (r.sub) what.append(el('small', null, r.sub));
    li.append(what);
    if (r.tag) li.append(el('span', 'deed-tag', r.tag));
    ul.append(li);
  }
  box.append(ul);
}

// 這個月與上個月：祈禱幾次、讀經幾天、九日敬禮幾天、有善功的日子
function deedNumbers(month, y, m) {
  const of = (k) => month.filter((x) => x.kind === k);
  const prayers = of('prayer');
  const bible = of('bible');
  const novena = of('novena');
  const ym = `${y}-${pad(m + 1)}-`;
  return {
    prayers: prayers.length,
    bySet: SETS.map((s) => [s.short || s.title, prayers.filter((x) => x.flower === s.id).length]),
    bibleDays: bible.length,
    reads: bible.reduce((a, x) => a + x.reads.length, 0),
    gospel: (typeof bibleGospelDays === 'function' ? bibleGospelDays() : []).filter((k) => k.startsWith(ym)).length,
    novena: novena.length,
    names: [...new Set(novena.map((x) => x.nov.name))],
    days: new Set(month.map((x) => x.key)).size,
  };
}
function renderDeedNums(all) {
  const y = calMonth.getFullYear();
  const m = calMonth.getMonth();
  const prev = new Date(y, m - 1, 1);
  const a = deedNumbers(monthDeeds, y, m);
  const b = deedNumbers(deedsIn(all, prev.getFullYear(), prev.getMonth()), prev.getFullYear(), prev.getMonth());
  const table = $('#deed-nums');
  table.textContent = '';
  const head = el('tr');
  head.append(el('th', null, ''), el('th', null, `${m + 1}月`), el('th', null, `${prev.getMonth() + 1}月`));
  const thead = el('thead');
  thead.append(head);
  table.append(thead);
  const body = el('tbody');
  // sub 是說明的幾小段，每一段不在中間斷行
  const row = (kind, label, sub, mine, theirs) => {
    const tr = el('tr', kind ? `is-${kind}` : 'deed-total');
    const th = el('th');
    if (kind) th.append(el('span', 'deed-dot'));
    th.append(document.createTextNode(label));
    if (sub.length) {
      const small = el('small');
      sub.forEach((t, i) => { if (i) small.append(' · '); small.append(el('span', null, t)); });
      th.append(small);
    }
    tr.append(th, el('td', null, mine), el('td', null, theirs));
    body.append(tr);
  };
  row('prayer', '祈禱', a.bySet.filter(([, n]) => n).map(([s, n]) => `${s} ${n}`), `${a.prayers} 次`, `${b.prayers} 次`);
  row('bible', '讀經', a.bibleDays ? [`共 ${a.reads} 段`, ...(a.gospel ? [`今日福音 ${a.gospel} 天`] : [])] : [], `${a.bibleDays} 天`, `${b.bibleDays} 天`);
  row('novena', '九日敬禮', a.names, `${a.novena} 天`, `${b.novena} 天`);
  row(null, '有善功的日子', [], `${a.days} 天`, `${b.days} 天`);
  table.append(body);
}

// 一列紀錄。補記的沒有實際用時，改標示來源。
function logRow(r, afterDelete) {
  const d = new Date(r.ts);
  const li = document.createElement('li');

  const time = document.createElement('time');
  time.dateTime = r.ts;
  time.textContent = `${d.getMonth() + 1}/${d.getDate()} ${fmtTime(d)}`;
  li.appendChild(time);

  const set = SETS.find((x) => x.id === (r.set || 'chaplet'));
  const which = set ? (set.short || set.title) : '';
  const mystery = r.mystery && set
    ? ((set.mysterySets || []).find((m) => m.id === r.mystery) || {}).name
    : '';
  li.appendChild(el('span', 'note', [mystery || which, r.note].filter(Boolean).join(' · ')));
  // 'pocket' 是已移除的口袋模式留下的舊紀錄，仍標示出來
  const tag = r.mode === 'offline' ? '補記' : r.mode === 'pocket' ? '口袋' : '';
  li.appendChild(el('span', 'meta' + (tag ? ' tag' : ''), tag || fmtDuration(r.secs)));

  const del = el('button', null, '×');
  del.type = 'button';
  del.setAttribute('aria-label', '刪除這筆紀錄');
  del.addEventListener('click', () => {
    if (!confirm('刪除這筆紀錄？')) return;
    records = records.filter((x) => x.id !== r.id);
    saveRecords();
    afterDelete();
  });
  li.appendChild(del);
  return li;
}

// 祈禱紀錄（可以刪除）：先列最近的 20 筆，其餘按「顯示更早的」再列
const LOG_FIRST = 20;
let logShown = LOG_FIRST;
function renderLog() {
  const list = $('#log');
  list.textContent = '';
  const sorted = [...records].sort((a, b) => b.ts.localeCompare(a.ts));
  const recent = sorted.slice(0, logShown);
  $('#log-empty').hidden = recent.length > 0;
  for (const r of recent) list.appendChild(logRow(r, renderHistory));
  $('#log-more').hidden = sorted.length <= logShown;
}

/* ── 設定 ─────────────────────────────────────────── */
function applySettings() {
  document.documentElement.style.setProperty('--fs', settings.font / 100);
  if (settings.theme === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', settings.theme);
}

function renderSettings() {
  renderSlots();
  renderBackupState();
  $('#set-mode').value = settings.mode;
  $('#set-font').value = settings.font;
  $('#set-font-out').textContent = `${settings.font}%`;
  $('#set-theme').value = settings.theme;
  $('#set-full').checked = settings.fullscreen;
  $('#set-full').disabled = !document.documentElement.requestFullscreen;
  $('#set-wake').checked = settings.wake;
  $('#set-wake').disabled = !('wakeLock' in navigator);
  $('#set-haptic').checked = settings.haptic;
  $('#set-haptic').disabled = !navigator.vibrate;
  $('#set-haptic-strength').value = settings.hapticStrength;

  $('#about-text').textContent =
    SETS.map((set) => {
      const m = (set.mysterySets || [])[0] || null;
      return `${set.short || set.title} ${buildSteps(set, m).length} 步`;
    }).join('、') + `；另有讀經與今日福音、九日敬禮、修和聖事，善功把祈禱、讀經、九日敬禮的紀錄放在一起；聖像 ${IMAGES.length} 張。所有紀錄只存在此裝置，不會上傳。`;

  if (navigator.storage && navigator.storage.persisted) {
    navigator.storage.persisted().then((ok) => {
      $('#storage-state').textContent = ok
        ? '此裝置已將紀錄設為常駐，系統不會自動清除。'
        : '尚未取得常駐儲存權限，請定期備份。';
    }).catch(() => {});
  }
}

/* ── 自訂聖像 ──────────────────────────────────────── */
// 使用者從相簿選的圖存在 IndexedDB；settings.pictures 記錄哪個位置用哪張。
// 以內容雜湊當作鍵值，同一張圖指定給多個位置時只會存一份。
const DB_NAME = 'mercy-pictures';
const DB_STORE = 'blobs';

const openDB = () => new Promise((resolve, reject) => {
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => req.result.createObjectStore(DB_STORE);
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

async function dbOp(mode, run) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, mode);
    const req = run(tx.objectStore(DB_STORE));
    tx.oncomplete = () => { db.close(); resolve(req ? req.result : undefined); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}
const putBlob = (id, blob) => dbOp('readwrite', (s) => s.put(blob, id));
const getBlob = (id) => dbOp('readonly', (s) => s.get(id));
const dropBlob = (id) => dbOp('readwrite', (s) => s.delete(id));
const allBlobIds = () => dbOp('readonly', (s) => s.getAllKeys());

// 相機照片動輒數 MB，縮到長邊 1600 像素即足夠，也讓備份檔不致過大。
async function shrink(file, max = 1600, quality = 0.82) {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    if (bitmap.close) bitmap.close();
    return await new Promise((r) => canvas.toBlob((b) => r(b || file), 'image/jpeg', quality));
  } catch {
    return file; // 無法解碼時原樣存入，總比失敗好
  }
}

async function blobId(blob) {
  if (crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    return [...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${blob.size}-${blob.type}-${Date.now()}`;
}

const pictureUrls = new Map(); // id → object URL

async function loadPictures() {
  if (!('indexedDB' in window)) return;
  try {
    const wanted = new Set(allBlobIdsInUse());   // 每一組的都算，切到別組時圖才還在
    for (const id of wanted) {
      if (pictureUrls.has(id)) continue;
      const blob = await getBlob(id);
      if (blob) pictureUrls.set(id, URL.createObjectURL(blob));
    }
    // 清掉已無位置引用的圖檔，避免佔空間
    for (const id of (await allBlobIds()) || []) if (!wanted.has(id)) await dropBlob(id);
  } catch { /* 無法使用 IndexedDB 時就只用內建聖像 */ }
}

// 每個位置有三種狀態：沒設定（用內建的）、自訂的一張或幾張、明確不用圖片。
// 存的是：'none'，或一串圖片代號（照加入的先後）。代號是相簿圖檔的雜湊，
// 或 'builtin:檔名'——指向 images 資料夾裡的內建聖像，加圖時原本那張才留得住。
const NO_PICTURE = 'none';
const BUILTIN = 'builtin:';

/* 圖組：可以準備好幾組聖像，開始前或祈禱中切換。預設組的設定沿用原本的
   settings.pictures（舊資料與舊備份都不必轉換）；其他組放在 settings.groups。
   某一組沒設定的位置，沿用預設組。 */
const DEFAULT_GROUP = 'default';
const groupList = () => [{ id: DEFAULT_GROUP, name: '預設' },
  ...(settings.groups || []).map((g) => ({ id: g.id, name: g.name }))];
const activeGroup = () =>
  ((settings.groups || []).some((g) => g.id === settings.group) ? settings.group : DEFAULT_GROUP);
const groupName = (gid) => (groupList().find((g) => g.id === gid) || { name: '預設' }).name;

function groupMap(gid) {
  if (gid === DEFAULT_GROUP) return settings.pictures || {};
  const g = (settings.groups || []).find((x) => x.id === gid);
  return (g && g.pictures) || {};
}
function writeGroupMap(gid, map) {
  if (gid === DEFAULT_GROUP) settings.pictures = map;
  else settings.groups = (settings.groups || []).map((g) => (g.id === gid ? { ...g, pictures: map } : g));
}
// 這一組自己對這個位置的設定（沒設就是 undefined）
const ownSetting = (key, gid = activeGroup()) => groupMap(gid)[key];
// 實際生效的：這一組沒設，就看預設組
const pictureSetting = (key, gid = activeGroup()) => {
  const own = ownSetting(key, gid);
  return own !== undefined || gid === DEFAULT_GROUP ? own : ownSetting(key, DEFAULT_GROUP);
};

// 舊版每個位置只存一個代號字串；讀進來時一律整理成陣列，
// 其他地方就只需要處理一種形狀。
function tidyPictures(raw) {
  const out = {};
  for (const [key, v] of Object.entries(raw || {})) {
    if (v === NO_PICTURE) out[key] = NO_PICTURE;
    else if (typeof v === 'string' && v) out[key] = [v];
    else if (Array.isArray(v)) {
      const ids = [...new Set(v.filter((x) => typeof x === 'string' && x && x !== NO_PICTURE))];
      if (ids.length) out[key] = ids;
    }
  }
  return out;
}

const customIds = (key, gid = activeGroup()) => {
  const v = pictureSetting(key, gid);
  if (!v || v === NO_PICTURE) return [];
  return Array.isArray(v) ? v : [v];
};
const isBlobId = (entry) => !entry.startsWith(BUILTIN);
const allBlobIdsInUse = () => [DEFAULT_GROUP, ...(settings.groups || []).map((g) => g.id)]
  .flatMap((gid) => Object.values(groupMap(gid)))
  .flatMap((v) => (Array.isArray(v) ? v : []))
  .filter(isBlobId);

// 一個代號換成可以顯示的圖。內建的直接用 images 資料夾裡那張；相簿的用存好的檔案。
function entryPicture(entry, caption) {
  if (!isBlobId(entry)) return IMAGES.find((im) => im.key === entry) || null;
  const url = pictureUrls.get(entry);
  return url ? { file: url, caption, key: entry } : null;
}

function customsFor(key, gid = activeGroup()) {
  const listed = imageRoles.get(key) || [];
  const caption = listed.length ? listed[0].caption : '';
  return customIds(key, gid).map((e) => entryPicture(e, caption)).filter(Boolean);
}

// 較明確的設定蓋過較籠統的：玫瑰經自己設了就照它的，沒設才看共用的。
function settingFor(role, gid = activeGroup()) {
  const scoped = SET ? `${SET.id}:${role}` : role;
  return pictureSetting(scoped, gid) !== undefined ? scoped : role;
}
const isNoPicture = (role) => pictureSetting(settingFor(role)) === NO_PICTURE;

// 這個位置自己在 images.json 裡登記的內建聖像（不含借用別處的）
function ownBuiltins(key) {
  const listed = imageRoles.get(key) || [];
  if (listed.length) return listed;
  const plain = key.includes(':') ? key.split(':').slice(1).join(':') : key;
  return plain !== key ? imageRoles.get(plain) || [] : [];
}

const slotLabel = (key) => {
  const slot = imageSlots().flatMap((g) => g.slots).find((sl) => sl[0] === key);
  return slot ? slot[1] : key;
};

// 這個位置現在顯示的那幾張（加圖時接在它們後面）。預設組沒設定時是內建聖像，
// 或舊版存在共用位置的自訂圖；其他組沒設定時是空的——新的一組從自己的圖開始。
function shownEntries(key, gid = activeGroup()) {
  const own = ownSetting(key, gid);
  if (Array.isArray(own)) return own;
  if (own !== undefined || gid !== DEFAULT_GROUP) return [];
  const plain = key.includes(':') ? key.split(':').slice(1).join(':') : key;
  const legacy = plain !== key ? ownSetting(plain, DEFAULT_GROUP) : undefined;
  if (Array.isArray(legacy)) return legacy;
  return ownBuiltins(key).map((im) => im.key);
}
const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// 加圖：接在這個位置原有的圖後面，原本那張不會不見。
// 預設組裡原本顯示的是內建聖像的話，先把它記成第一張，再接上新的。
// 其他組第一次加圖，就是這一組自己的圖，不帶入預設組的。
async function addPictures(key, files, gid = activeGroup()) {
  const list = [...(files || [])].filter((f) => f && (!f.type || f.type.startsWith('image/')));
  if (!list.length) return;
  try {
    const ids = [...shownEntries(key, gid)];
    for (const file of list) {
      const blob = await shrink(file);
      const id = await blobId(blob);
      await putBlob(id, blob);
      if (!pictureUrls.has(id)) pictureUrls.set(id, URL.createObjectURL(blob));
      if (!ids.includes(id)) ids.push(id);
    }
    writeGroupMap(gid, { ...groupMap(gid), [key]: ids });
    setPin(key, null, gid);   // 剛加的圖要看得到：原本固定只看一張的，改回輪流
    await afterPictureChange();
    const name = slotLabel(key) + (gid === DEFAULT_GROUP ? '' : `（${groupName(gid)}）`);
    toast(ids.length > 1 ? `「${name}」現在有 ${ids.length} 張，會輪流顯示` : `已設定「${name}」的聖像`);
  } catch {
    toast('無法儲存圖片，可能是空間不足');
  }
}

// 拿掉其中一張。拿光了就回到預設（其他組則回到沿用預設組），而不是變成「不用圖片」。
async function removePicture(key, entry, gid = activeGroup()) {
  const own = ownSetting(key, gid);
  const ids = (Array.isArray(own) ? own : []).filter((x) => x !== entry);
  const map = { ...groupMap(gid) };
  // 剩下的剛好就是內建的那幾張，等於回到預設，就不必再記
  const backToDefault = gid === DEFAULT_GROUP && sameList(ids, ownBuiltins(key).map((im) => im.key));
  if (ids.length && !backToDefault) map[key] = ids;
  else delete map[key];
  writeGroupMap(gid, map);
  saveSettings();
  await afterPictureChange();
}

async function setNoPicture(key, gid = activeGroup()) {
  writeGroupMap(gid, { ...groupMap(gid), [key]: NO_PICTURE });
  saveSettings();
  await afterPictureChange();
}

async function clearPicture(key, gid = activeGroup()) {
  const map = { ...groupMap(gid) };
  delete map[key];
  writeGroupMap(gid, map);
  saveSettings();
  await afterPictureChange();
}

/* 祈禱中點選過的那一張：同一組、同一個位置，下次唸到這裡也固定顯示它。 */
const pinFor = (slot, gid = activeGroup()) => ((settings.pins || {})[gid] || {})[slot] || null;
function setPin(slot, key, gid = activeGroup()) {
  const pins = { ...(settings.pins || {}) };
  const mine = { ...(pins[gid] || {}) };
  if (key) mine[slot] = key;
  else delete mine[slot];
  pins[gid] = mine;
  settings.pins = pins;
  saveSettings();
}

// 圖片或圖組一有變動，看得見的畫面都要跟著換
async function afterPictureChange() {
  await loadPictures();
  if (current === 'settings') renderSlots();
  refreshPictures();
  if (sheetOpen) renderSheet();
}

let slotTarget = null;

// 設定頁上方的圖組列：選哪一組，下面的位置就是在設定那一組，祈禱時也用那一組。
function renderGroupBar() {
  const groups = groupList();
  const gid = activeGroup();
  const sel = $('#group-edit');
  sel.textContent = '';
  for (const g of groups) {
    const o = document.createElement('option');
    o.value = g.id;
    o.textContent = g.name;
    sel.appendChild(o);
  }
  sel.value = gid;
  $('#group-rename').disabled = gid === DEFAULT_GROUP;
  $('#group-del').disabled = gid === DEFAULT_GROUP;
  $('#group-new').disabled = groups.length > MAX_GROUPS;
  $('#group-hint').textContent = gid === DEFAULT_GROUP
    ? (groups.length > 1
      ? '現在設定的是預設組。其他組沒選圖的位置，都會沿用這裡的。'
      : '可以多準備幾組聖像，例如節期用的、家人的照片。開始祈禱前在首頁換組，祈禱中點聖像下面的「換圖」也能換。')
    : `現在設定的是「${groupName(gid)}」，祈禱時也用這一組。這一組沒選圖的位置，沿用預設組的。`;
}

const MAX_GROUPS = 20;
const groupDefaultName = (n) => (n <= 10 ? `第${CN_NUM[n]}組` : `第 ${n} 組`);
const cleanGroupName = (raw, fallback) => (String(raw || '').trim().slice(0, 20) || fallback);

function newGroup() {
  const fallback = groupDefaultName(groupList().length + 1);
  const name = prompt('新圖組的名稱', fallback);
  if (name === null) return;
  const id = `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  settings.groups = [...(settings.groups || []), { id, name: cleanGroupName(name, fallback), pictures: {} }];
  settings.group = id;
  saveSettings();
  afterPictureChange();
  toast(`已新增「${groupName(id)}」，從加圖開始`);
}

function renameGroup() {
  const gid = activeGroup();
  if (gid === DEFAULT_GROUP) return;
  const name = prompt('圖組的新名稱', groupName(gid));
  if (name === null) return;
  settings.groups = settings.groups.map((g) => (g.id === gid ? { ...g, name: cleanGroupName(name, g.name) } : g));
  saveSettings();
  renderSlots();
}

function deleteGroup() {
  const gid = activeGroup();
  if (gid === DEFAULT_GROUP) return;
  if (!confirm(`刪除「${groupName(gid)}」這一組？這一組自己選的圖會一起拿掉，其他組不受影響。`)) return;
  settings.groups = settings.groups.filter((g) => g.id !== gid);
  const pins = { ...(settings.pins || {}) };
  delete pins[gid];
  settings.pins = pins;
  settings.group = DEFAULT_GROUP;
  saveSettings();
  afterPictureChange();   // 只有那一組用到的圖檔，順便從手機裡清掉
  toast('已刪除那一組，回到預設組');
}

function renderSlots() {
  renderGroupBar();
  const gid = activeGroup();
  const wrap = $('#slots');
  const wasOpen = new Set(
    [...wrap.querySelectorAll('details')].filter((d) => d.open).map((d) => d.dataset.group)
  );
  wrap.textContent = '';

  for (const group of imageSlots()) {
    // 位置很多（光是奧蹟就有二十端），預設收起來，要用時再展開。
    const box = el('details', 'slot-group-box');
    box.dataset.group = group.title;
    box.open = wasOpen.has(group.title);

    const set = group.slots.filter(([key]) => ownSetting(key) !== undefined).length;
    const summary = el('summary', 'slot-group');
    summary.appendChild(el('span', 'slot-group-name', group.title));
    summary.appendChild(el('span', 'slot-group-count',
      set ? `${group.slots.length} 個位置 · ${set} 已設定` : `${group.slots.length} 個位置`));
    box.appendChild(summary);

    const list = el('ul', 'slot-list');
    for (const [key, label] of group.slots) {
      const own = ownSetting(key);
      const none = pictureSetting(key) === NO_PICTURE;
      const inherited = gid !== DEFAULT_GROUP && own === undefined && pictureSetting(key) !== undefined;
      // 這一組自己的每一張（內建的也算——加圖之後原本那張還留著）
      const mine = (Array.isArray(own) ? own : [])
        .map((entry) => ({ entry, pic: entryPicture(entry, '') }))
        .filter((x) => x.pic);
      const li = el('li', 'slot');
      li.dataset.slot = key;

      if (none) {
        li.appendChild(el('span', 'slot-thumb slot-thumb-none', '—'));
      } else {
        const thumb = document.createElement('img');
        thumb.className = 'slot-thumb';
        setImage(thumb, null, slotCandidates(key));
        li.appendChild(thumb);
      }

      const text = el('div', 'slot-text');
      text.appendChild(el('span', 'slot-name', label));
      const n = mine.length;
      const shared = inherited ? customsFor(key).length : 0;
      const builtIn = n || none || inherited ? 0 : slotCandidates(key).length;
      text.appendChild(el('span', 'slot-state',
        none ? (inherited ? '不用圖片（沿用預設組）' : '不用圖片')
          : inherited ? (shared > 1 ? `沿用預設組 · ${shared} 張` : '沿用預設組')
            : n > 1 ? `自訂 ${n} 張 · 輪流顯示`
              : n ? '自訂圖片'
                : builtIn > 1 ? `預設 ${builtIn} 張 · 輪流顯示` : '預設'));
      li.appendChild(text);

      const actions = el('div', 'slot-actions');
      const button = (cls, text2, onClick) => {
        const b = el('button', `btn btn-tiny ${cls}`, text2);
        b.type = 'button';
        b.addEventListener('click', onClick);
        actions.appendChild(b);
      };
      // 「加圖」接在原有的後面；一次可以選好幾張，就成了輪播
      button('', '加圖', () => { slotTarget = key; $('#pic-file').click(); });
      if (!none) button('btn-quiet', '不用', () => setNoPicture(key));
      if (own !== undefined) button('btn-quiet', '還原', () => clearPicture(key));
      li.appendChild(actions);

      // 這一組自己的每一張都列出來，可以單獨拿掉
      if (n) {
        const strip = el('div', 'slot-pics');
        mine.forEach(({ entry, pic }, i) => {
          const cell = el('span', 'slot-pic');
          const img = document.createElement('img');
          img.src = pic.file;
          img.alt = `${label} 第 ${i + 1} 張`;
          cell.appendChild(img);
          const x = el('button', 'slot-pic-x', '×');
          x.type = 'button';
          x.setAttribute('aria-label', `拿掉第 ${i + 1} 張`);
          x.addEventListener('click', () => removePicture(key, entry));
          cell.appendChild(x);
          strip.appendChild(cell);
        });
        li.appendChild(strip);
      }

      list.appendChild(li);
    }
    box.appendChild(list);
    wrap.appendChild(box);
  }
}

/* ── 匯出與匯入 ────────────────────────────────────── */
const blobToDataUrl = (blob) => new Promise((resolve) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => resolve(null);
  reader.readAsDataURL(blob);
});

// 組出備份內容：回傳 { json, detail }，沒有東西可備份就是 null。
// detail 是「N 筆紀錄 與 …」，給「已匯出」或「已備份」後面接。
async function buildBackup() {
  const hasPictures = Object.keys(settings.pictures || {}).length || (settings.groups || []).length;
  const bible = typeof bibleExport === 'function' ? bibleExport() : null;   // 讀經進度，沒有就是 null
  const confession = typeof confessionExport === 'function' ? confessionExport() : null;   // 告解日期，沒有就是 null
  const novena = typeof novenaExport === 'function' ? novenaExport() : null;   // 九日敬禮，沒有就是 null
  const resources = typeof resourcesExport === 'function' ? resourcesExport() : null;   // 自己加的參考連結，沒有就是 null
  if (!records.length && !hasPictures && !bible && !confession && !novena && !resources) return null;
  const payload = { app: 'mercy-divine', version: 7, exportedAt: new Date().toISOString(), records };
  if (bible) payload.bible = bible;
  if (confession) payload.confession = confession;
  if (novena) payload.novena = novena;
  if (resources) payload.resources = resources;

  // 自訂聖像一併帶走（每一組的都帶），換手機或清除資料後可完整還原
  const pictures = {};
  for (const id of new Set(allBlobIdsInUse())) {
    const blob = await getBlob(id).catch(() => null);
    if (blob) {
      const url = await blobToDataUrl(blob);
      if (url) pictures[id] = url;
    }
  }
  if (Object.keys(pictures).length) payload.pictures = pictures;
  if (hasPictures) {
    payload.pictureRoles = settings.pictures || {};
    if ((settings.groups || []).length) payload.pictureGroups = settings.groups;
  }
  if (Object.keys(settings.pins || {}).length) payload.picturePins = settings.pins;

  const shots = Object.keys(payload.pictures || {}).length;
  const detail = `${records.length} 筆紀錄${shots ? ` 與 ${shots} 張聖像` : ''}${bible ? '、讀經進度' : ''}${confession ? '、告解日期' : ''}${novena ? '、九日敬禮' : ''}${resources ? '、參考連結' : ''}`;
  return { json: JSON.stringify(payload, null, 2), detail };
}

// 存到下載資料夾（電腦版，或手機不能分享檔案時）
async function exportRecords() {
  const b = await buildBackup();
  if (!b) { toast('尚無紀錄可匯出'); return; }
  const blob = new Blob([b.json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${APP_NAME}備份-${dayKey(new Date())}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`已匯出 ${b.detail}`);
  markBackedUp();
}

/* ── 備份：分享與提醒 ─────────────────────────────── */
// Chrome 的 Android 不肯分享 .json，所以分享出去的是 .txt；匯入兩種都收。
const fileShareOK = (f) => {
  try { return !!navigator.canShare && !!navigator.canShare({ files: [f] }); } catch { return false; }
};
const canShareFiles = () => fileShareOK(new File(['{}'], 'x.txt', { type: 'text/plain' }));

// 打開手機的分享選單（雲端硬碟、電郵、WhatsApp 等），取消時什麼都不做
async function shareBackup() {
  const b = await buildBackup();
  if (!b) { toast('尚無紀錄可匯出'); return; }
  const file = new File([b.json], `${APP_NAME}備份-${dayKey(new Date())}.txt`, { type: 'text/plain' });
  if (!fileShareOK(file)) { exportRecords(); return; }
  try {
    await navigator.share({ files: [file], title: `${APP_NAME}備份` });
    markBackedUp();
    toast(`已備份 ${b.detail}`);
  } catch (e) {
    if (e && e.name === 'AbortError') return;   // 使用者自己取消
    toast('無法分享，改為存到下載資料夾');
    exportRecords();
  }
}

// 上次備份的日子等小事存在本機，不進備份檔。欄位都是 YYYY-MM-DD。
const K_BACKUP = 'mercy.backup.v1';
const validDay = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d)) === s && s <= dayKey(new Date());   // 不收未來的日子
};
const readBackupState = () => {
  const raw = store.read(K_BACKUP, {});
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const f of ['last', 'seen', 'snooze']) if (validDay(src[f])) out[f] = src[f];
  return out;
};
// 以本地日期算相差幾天
const daysSince = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  const now = new Date();
  return Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(y, m - 1, d)) / 86400000);
};

function markBackedUp() {
  const bs = readBackupState();
  bs.last = dayKey(new Date());
  delete bs.snooze;
  store.write(K_BACKUP, bs);
  renderBackupState();
}

function hasBackupData() {
  if (records.length || Object.keys(settings.pictures || {}).length || (settings.groups || []).length) return true;
  return !!((typeof bibleExport === 'function' && bibleExport())
    || (typeof confessionExport === 'function' && confessionExport())
    || (typeof novenaExport === 'function' && novenaExport())
    || (typeof resourcesExport === 'function' && resourcesExport()));
}

// 設定頁的「上次備份」與分享鈕，首頁的提醒，都在這裡更新
function renderBackupState() {
  if (INLINE) { $('#backup-nudge').hidden = true; return; }
  const has = hasBackupData();
  const bs = readBackupState();
  if (has && !bs.seen) { bs.seen = dayKey(new Date()); store.write(K_BACKUP, bs); }

  if (bs.last) {
    const [, m, d] = bs.last.split('-').map(Number);
    const n = daysSince(bs.last);
    $('#backup-last').textContent = `上次備份：${m}月${d}日（${n === 0 ? '今天' : n === 1 ? '昨天' : `${n} 天前`}）`;
  } else {
    $('#backup-last').textContent = '還沒有備份過';
  }
  $('#share-btn').hidden = !canShareFiles();

  // 很久沒備份才提醒：稍後會隔 7 天再說
  let show = has && !(bs.snooze && daysSince(bs.snooze) < 7);
  if (show) show = bs.last ? daysSince(bs.last) >= 14 : !!bs.seen && daysSince(bs.seen) >= 7;
  $('#backup-nudge').hidden = !show;
  $('#backup-nudge-text').textContent = bs.last
    ? `上次備份是 ${daysSince(bs.last)} 天前。紀錄只存在這部手機，記得備份。`
    : '還沒有備份過。紀錄只存在這部手機，記得備份。';
}

// 只接受內嵌的 data: 圖片。備份檔可能來自他處，若其中放的是 http 網址，
// fetch 會向外連線；本程式不應在任何情況下對外送出請求。
const IMAGE_DATA_URL = /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/;
const dataUrlToBlob = (url) => {
  if (typeof url !== 'string' || !IMAGE_DATA_URL.test(url)) throw new Error('不是內嵌圖片');
  return fetch(url).then((r) => r.blob());
};

// 備份裡的聖像設定一律逐項檢查：位置要是這個程式有的、圖要是檔案裡確實
// 存進來的（或內建聖像清單裡真的有的那一張）、組的代號與名稱要像樣。
// 不認得的就丟掉，不會照單全收。
const GROUP_ID = /^[\w-]{1,40}$/;
async function importPictures(parsed) {
  // 九日敬禮的位置要等它的資料載入、登記好，才認得
  if (typeof novenaReady === 'function') await novenaReady();
  let shots = 0;
  const stored = new Set();
  const incoming = parsed.pictures && typeof parsed.pictures === 'object' ? parsed.pictures : {};
  for (const [id, url] of Object.entries(incoming)) {
    if (!id || id.length > 100 || !isBlobId(id)) continue;
    try { await putBlob(id, await dataUrlToBlob(url)); stored.add(id); shots++; } catch { /* 略過壞掉的圖 */ }
  }
  const builtins = new Set(IMAGES.map((im) => im.key));
  const validEntry = (e) => typeof e === 'string' && (isBlobId(e) ? stored.has(e) : builtins.has(e));
  const known = new Set(allSlotKeys());
  const cleanMap = (raw) => {
    const out = {};
    for (const [key, v] of Object.entries(tidyPictures(raw && typeof raw === 'object' ? raw : {}))) {
      if (!known.has(key)) continue;
      if (v === NO_PICTURE) { out[key] = v; continue; }
      const ids = v.filter(validEntry);
      if (ids.length) out[key] = ids;
    }
    return out;
  };

  settings.pictures = { ...(settings.pictures || {}), ...cleanMap(parsed.pictureRoles) };

  // 同一個代號的組合併（後來的蓋過），新的組接在後面，總數有上限
  const groups = [...(settings.groups || [])];
  for (const g of Array.isArray(parsed.pictureGroups) ? parsed.pictureGroups : []) {
    if (!g || typeof g.id !== 'string' || !GROUP_ID.test(g.id) || g.id === DEFAULT_GROUP) continue;
    const pictures = cleanMap(g.pictures);
    const at = groups.findIndex((x) => x.id === g.id);
    if (at >= 0) {
      groups[at] = { ...groups[at], name: cleanGroupName(g.name, groups[at].name),
                     pictures: { ...(groups[at].pictures || {}), ...pictures } };
    } else if (groups.length < MAX_GROUPS) {
      groups.push({ id: g.id, name: cleanGroupName(g.name, groupDefaultName(groups.length + 2)), pictures });
    }
  }
  settings.groups = groups;

  const pinsIn = parsed.picturePins && typeof parsed.picturePins === 'object' ? parsed.picturePins : {};
  const pins = { ...(settings.pins || {}) };
  for (const gid of [DEFAULT_GROUP, ...groups.map((g) => g.id)]) {
    const mine = pinsIn[gid];
    if (!mine || typeof mine !== 'object') continue;
    for (const [slot, entry] of Object.entries(mine)) {
      if (known.has(slot) && validEntry(entry)) pins[gid] = { ...(pins[gid] || {}), [slot]: entry };
    }
  }
  settings.pins = pins;
  return shots;
}

function importRecords(file) {
  const reader = new FileReader();
  reader.onload = async () => {
    let incoming;
    try {
      const parsed = JSON.parse(reader.result);
      incoming = Array.isArray(parsed) ? parsed : parsed.records;
    } catch { incoming = null; }
    if (!Array.isArray(incoming)) { toast('檔案格式不正確'); return; }

    const seen = new Set(records.map((r) => r.id));
    let added = 0;
    for (const r of incoming) {
      if (!r || !r.ts || Number.isNaN(Date.parse(r.ts)) || (r.id && seen.has(r.id))) continue;
      records.push({
        id: String(r.id || newId()).slice(0, 64),
        ts: r.ts,
        // 'pocket' 是舊版口袋模式的紀錄，匯入時照樣保留
        mode: ['guided', 'full', 'offline', 'pocket'].includes(r.mode) ? r.mode : 'guided',
        secs: Number.isFinite(r.secs) ? Math.max(0, Math.min(r.secs, 86400)) : 0,
        note: typeof r.note === 'string' ? r.note.slice(0, 80) : '',
        set: typeof r.set === 'string' ? r.set.slice(0, 40) : 'chaplet',
        mystery: typeof r.mystery === 'string' ? r.mystery.slice(0, 40) : null,
      });
      if (r.id) seen.add(r.id);
      added++;
    }
    saveRecords();

    let shots = 0;
    const parsed = JSON.parse(reader.result);
    if (parsed && (parsed.pictureRoles || parsed.pictureGroups)) {
      shots = await importPictures(parsed);
      saveSettings();
      await loadPictures();
      renderSlots();
    }

    // 讀經進度：已讀的節取聯集，紀錄去重（檢查都在 bible.js 裡）
    let read = { verses: 0, logs: 0, days: 0 };
    if (parsed && parsed.bible && typeof bibleImport === 'function') read = bibleImport(parsed.bible);

    // 修和聖事的告解日期（第 5 版的備份沒有這一項，自然略過；逐筆檢查在 confession.js 裡）
    let conf = { dates: 0 };
    if (parsed && parsed.confession && typeof confessionImport === 'function') conf = confessionImport(parsed.confession);

    // 九日敬禮的進度與完成紀錄（逐筆檢查在 novena.js 裡）
    let nov = { done: 0, runs: 0 };
    if (parsed && parsed.novena && typeof novenaImport === 'function') nov = novenaImport(parsed.novena);

    // 自己加的參考連結（只存網址，逐筆檢查在 resources.js 裡；匯入時不會連上那些網站）
    let res = { links: 0 };
    if (parsed && parsed.resources && typeof resourcesImport === 'function') res = resourcesImport(parsed.resources);

    renderHome();
    renderHistory();
    renderBackupState();
    const parts = [added ? `${added} 筆紀錄` : '', shots ? `${shots} 張聖像` : '',
                   read.verses ? `讀經 ${read.verses} 節` : read.logs ? '讀經紀錄' : read.days ? '每日福音' : '',
                   conf.dates ? `告解 ${conf.dates} 筆` : '',
                   nov.done + nov.runs ? `九日敬禮 ${nov.done + nov.runs} 筆` : '',
                   res.links ? `參考連結 ${res.links} 個` : ''].filter(Boolean);
    toast(parts.length ? `已匯入 ${parts.join('、')}` : '沒有新的內容可匯入');
  };
  reader.onerror = () => toast('無法讀取檔案');
  reader.readAsText(file);
}

/* ── 事件綁定 ──────────────────────────────────────── */
function bind() {
  $('#start-btn').addEventListener('click', startPrayer);
  // 首頁卡片左邊的圖：點圖和點標題一樣，打開那一部分（圖下面的「換圖」另有作用）
  for (const fig of document.querySelectorAll('.plate-sec[data-open]')) {
    fig.querySelector('.car').addEventListener('click', () => document.getElementById(fig.dataset.open).click());
  }
  $('#prayer-exit').addEventListener('click', () => history.back());
  $('#step-next').addEventListener('click', () => (session.mode === 'guided' ? advance() : finishPrayer()));
  $('#step-prev').addEventListener('click', back);

  $('#mode-toggle').addEventListener('click', () => {
    session.mode = session.mode === 'guided' ? 'full' : 'guided';
    applyMode();
    $('#prayer-scroll').scrollTop = 0;
  });

  // 輕觸整個經文區域前進。判斷只看手指有沒有移動，不看按了多久——
  // 唸經時手指常會停在畫面上，用時間判斷會讓慢的觸碰算不到。
  const scroll = $('#prayer-scroll');
  let down = null;
  let lastStep = 0;
  scroll.addEventListener('pointerdown', (e) => {
    if (!session || session.mode !== 'guided' || e.target.closest('button, a, input, select')) { down = null; return; }
    down = { x: e.clientX, y: e.clientY, top: scroll.scrollTop };
  });
  scroll.addEventListener('pointerup', (e) => {
    if (!down) return;
    const start = down;
    down = null;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 14) return; // 拖曳
    if (Math.abs(scroll.scrollTop - start.top) > 4) return;                // 捲動
    if (Date.now() - lastStep < 200) return;   // 同一次觸碰的重複事件，避免一觸算兩珠
    lastStep = Date.now();
    advance();
  });
  scroll.addEventListener('pointercancel', () => { down = null; });
  scroll.addEventListener('scroll', scrollCue, { passive: true });
  addEventListener('resize', scrollCue);
  // 長按圖片會跳出「儲存圖片」，會打斷祈禱
  scroll.addEventListener('contextmenu', (e) => {
    if (session && session.mode === 'guided') e.preventDefault();
  });

  // 首頁上「善功」的小花：玫瑰、百合、九瓣紫花，三樣善功各一朵
  const deedsIcon = $('#home-deeds-icon');
  if (deedsIcon) {
    const svg = svgEl('svg', { viewBox: '0 0 52 40' });
    flowerDefs(svg, 'hd');
    for (const [kind, x, y] of [['bible', 15, 23], ['novena', 37, 23], ['rosary', 26, 15]]) {
      const g = svgEl('g');
      const k = drawFlower(kind)(g, 'hd', 12.5, 2);
      g.setAttribute('transform', `translate(${x} ${y}) scale(${k.toFixed(4)})`);
      svg.appendChild(g);
    }
    deedsIcon.appendChild(svg);
  }

  for (const btn of document.querySelectorAll('[data-go]')) {
    btn.addEventListener('click', () => {
      const target = btn.dataset.go;
      if (target === 'home') { history.back(); return; }
      if (target === 'history') {
        calMonth = new Date();
        deedSel = null;
        logShown = LOG_FIRST;
        renderHistory();
        // 九日敬禮的名稱在它的資料裡；還沒載入時先寫「九日敬禮」，載入後再畫一次
        if (typeof novenaReady === 'function' && monthDeeds.some((x) => x.kind === 'novena' && !x.nov.named)) {
          novenaReady().then(() => { if (current === 'history') renderMonth(); });
        }
      }
      if (target === 'settings') renderSettings();
      history.pushState({ view: target }, '');
      go(target);
    });
  }

  $('#mystery-select').addEventListener('change', (e) => {
    MYSTERY = mysteryById(SET, e.target.value);
    settings.mystery = MYSTERY.id;
    settings.mysteryDay = dayKey(new Date());
    saveSettings();
    fullBuiltFor = null;
  });

  $('#manual-btn').addEventListener('click', () => {
    renderManual();
    history.pushState({ view: 'manual' }, '');
    go('manual');
  });
  $('#manual-save').addEventListener('click', saveManual);

  $('#done-home').addEventListener('click', () => history.back());
  $('#done-note').addEventListener('input', (e) => {
    const rec = records.find((r) => r.id === lastRecordId);
    if (rec) { rec.note = e.target.value.trim(); saveRecords(); }
  });
  $('#done-undo').addEventListener('click', () => {
    if (!confirm('刪除剛才這筆紀錄？')) return;
    records = records.filter((r) => r.id !== lastRecordId);
    saveRecords();
    history.back();
    toast('已刪除');
  });

  // 換月時固定用每月 1 號：31 號按「上個月」時，setMonth 會落在不存在的日子而跳回同一個月
  const shiftMonth = (n) => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + n, 1); renderMonth(); };
  $('#log-more').addEventListener('click', () => { logShown += 40; renderLog(); });
  $('#cal-prev').addEventListener('click', () => shiftMonth(-1));
  $('#cal-next').addEventListener('click', () => shiftMonth(1));

  $('#set-mode').addEventListener('change', (e) => { settings.mode = e.target.value; saveSettings(); });
  $('#set-theme').addEventListener('change', (e) => { settings.theme = e.target.value; saveSettings(); applySettings(); });
  $('#set-full').addEventListener('change', (e) => { settings.fullscreen = e.target.checked; saveSettings(); });
  $('#set-wake').addEventListener('change', (e) => {
    settings.wake = e.target.checked;
    saveSettings();
    if (!settings.wake) releaseWake();
  });
  $('#set-haptic').addEventListener('change', (e) => {
    settings.haptic = e.target.checked;
    saveSettings();
    if (settings.haptic) buzz(BUZZ.bead);
  });
  $('#set-haptic-strength').addEventListener('change', (e) => {
    settings.hapticStrength = e.target.value;
    saveSettings();
    buzz(BUZZ.bead);
  });
  // 手機可能整機關閉震動，讓使用者當場確認得到
  $('#test-haptic').addEventListener('click', () => {
    if (!navigator.vibrate) { toast('這個瀏覽器不支援震動'); return; }
    const demo = [...BUZZ.bead, 350, ...BUZZ.bead, 350, ...BUZZ.lastBead, 350, ...BUZZ.decadeDone];
    buzz(demo);
    toast('一珠 · 一珠 · 下一顆是第十 · 一端圓滿');
  });
  $('#set-font').addEventListener('input', (e) => {
    settings.font = Number(e.target.value);
    $('#set-font-out').textContent = `${settings.font}%`;
    applySettings();
  });
  $('#set-font').addEventListener('change', saveSettings);

  // 一次可以選好幾張
  $('#pic-file').addEventListener('change', (e) => {
    const files = [...e.target.files];
    if (files.length && slotTarget) addPictures(slotTarget, files);
    slotTarget = null;
    e.target.value = '';
  });

  $('#share-btn').addEventListener('click', shareBackup);
  $('#export-btn').addEventListener('click', exportRecords);
  $('#import-btn').addEventListener('click', () => $('#import-file').click());
  $('#import-file').addEventListener('change', (e) => {
    if (e.target.files[0]) importRecords(e.target.files[0]);
    e.target.value = '';
  });

  // 首頁的備份提醒：立即備份、稍後（隔 7 天再提醒）
  $('#nudge-now').addEventListener('click', () => (canShareFiles() ? shareBackup() : exportRecords()));
  $('#nudge-later').addEventListener('click', () => {
    const bs = readBackupState();
    bs.snooze = dayKey(new Date());
    store.write(K_BACKUP, bs);
    renderBackupState();
  });

  // 圖組：首頁選、設定頁也選，是同一件事
  const useGroup = (gid) => {
    settings.group = gid;
    saveSettings();
    afterPictureChange();
  };
  $('#group-select').addEventListener('change', (e) => useGroup(e.target.value));
  $('#group-edit').addEventListener('change', (e) => useGroup(e.target.value));
  $('#group-new').addEventListener('click', newGroup);
  $('#group-rename').addEventListener('click', renameGroup);
  $('#group-del').addEventListener('click', deleteGroup);

  // 換圖面板：✕、點面板外面、Esc 都是關
  $('#sheet-close').addEventListener('click', closeSheet);
  $('#pic-sheet').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeSheet(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheetOpen) closeSheet(); });

  // 手機返回鍵：先關掉換圖面板，再退回首頁，在首頁時才真正離開程式。
  window.addEventListener('popstate', () => {
    // 換圖面板開著：返回只是關掉它，底下的畫面（祈禱、九日敬禮）原樣留著
    if (sheetOpen) { hideSheet(); return; }
    // 讀經裡一層一層的畫面各有自己的歷史紀錄，退回到哪一層就畫哪一層
    if (history.state && history.state.bible && typeof bibleShow === 'function') { bibleShow(history.state.bible); return; }
    if (history.state && history.state.confession && typeof confessionShow === 'function') { confessionShow(history.state.confession); return; }
    if (history.state && history.state.novena && typeof novenaShow === 'function') { novenaShow(history.state.novena); return; }
    if (current === 'prayer') {
      if (!mayLeavePrayer()) { history.pushState({ view: 'prayer' }, ''); return; }
      leavePrayer();
    } else if (current !== 'home') {
      renderHome();
      go('home');
    }
  });
}

/* ── Service worker ───────────────────────────────── */
// 單檔預覽版無法下載檔案，也沒有 service worker，相關功能改為說明文字。
function applyPreviewLimits() {
  $('#export-btn').hidden = true;
  $('#import-btn').hidden = true;
  $('#import-file').hidden = true;
  $('#share-btn').hidden = true;
  $('#backup-last').hidden = true;
  $('#backup-nudge').hidden = true;
  $('#backup-card').querySelector('.hint').textContent =
    '這是線上預覽版，匯出與匯入備份僅在安裝到手機後可用。此處的紀錄只存在這個瀏覽器分頁所屬的網站資料中。';
}

function initServiceWorker() {
  if (INLINE || !('serviceWorker' in navigator)) {
    $('#check-update').hidden = true;
    $('#update-state').textContent = INLINE ? '此為單檔預覽版，更新請見正式安裝版。' : '';
    return;
  }
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const watch = (worker) => {
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) $('#update-bar').hidden = false;
      });
    };
    if (reg.waiting && navigator.serviceWorker.controller) $('#update-bar').hidden = false;
    reg.addEventListener('updatefound', () => watch(reg.installing));

    $('#update-apply').addEventListener('click', () => {
      const worker = reg.waiting || reg.installing;
      if (worker) worker.postMessage('skip-waiting');
      setTimeout(() => location.reload(), 300);
    });
    $('#check-update').addEventListener('click', () => {
      $('#update-state').textContent = '檢查中⋯';
      reg.update()
        .then(() => { $('#update-state').textContent = reg.waiting ? '已有新版本，請點下方橫幅重新載入。' : '目前已是最新版本。'; })
        .catch(() => { $('#update-state').textContent = '無法檢查（可能目前離線）。'; });
    });
  }).catch(() => {});

  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  });
}

/* ── 啟動 ─────────────────────────────────────────── */
// 單檔預覽版會把經文與圖片直接嵌在頁面裡，此時不必也無法用 fetch 取得。
let INLINE = false;
const inlineJSON = (id) => {
  const node = document.getElementById(id);
  return node ? JSON.parse(node.textContent) : null;
};

async function init() {
  applySettings();
  // 口袋模式已移除，順手清掉它留下的進度
  try { localStorage.removeItem('mercy.pocket.v1'); } catch { /* 無妨 */ }
  try {
    const embedded = inlineJSON('data-sets');
    INLINE = embedded !== null;
    let images;
    if (INLINE) {
      SETS = resolveShared(embedded);
      images = inlineJSON('data-images') || { images: [] };
    } else {
      const index = await fetch('data/sets.json').then((r) => r.json());
      SETS = resolveShared(await Promise.all(index.sets.map((s) => fetch(s.file).then((r) => r.json()))));
      images = await fetch('data/images.json').then((r) => r.json()).catch(() => ({ images: [] }));
    }
    SET = setById(settings.set);
    MYSTERY = activeMystery(SET);
    // 每張內建聖像一個固定代號，自訂清單與「固定顯示這張」靠它指認
    BASE_IMAGES = (images.images || []).map((im) => ({ ...im, key: BUILTIN + (im.id || im.file) }));
    composeImages();
    rebuildSteps();
  } catch {
    $('.boot-msg').textContent = '無法載入經文檔案，請確認 data/ 內的檔案齊全。';
    return;
  }

  document.title = APP_NAME;
  bind();
  if (INLINE) applyPreviewLimits();
  // 舊版每個位置只存一張；整理成新的形狀後存回去
  const tidy = tidyPictures(settings.pictures);
  if (JSON.stringify(tidy) !== JSON.stringify(settings.pictures || {})) { settings.pictures = tidy; saveSettings(); }
  if (settings.groups && !Array.isArray(settings.groups)) { settings.groups = []; saveSettings(); }
  await loadPictures();
  renderHome();
  go('home');
  // 重新載入時，歷史紀錄裡還留著讀經的某一層：就回到那一層，返回鍵才接得起來
  if (history.state && history.state.bible && typeof bibleShow === 'function') bibleShow(history.state.bible);
  if (history.state && history.state.confession && typeof confessionShow === 'function') confessionShow(history.state.confession);
  if (history.state && history.state.novena && typeof novenaShow === 'function') novenaShow(history.state.novena);
  $('#boot').hidden = true;
  $('#app').hidden = false;
  initServiceWorker();
}

init();
