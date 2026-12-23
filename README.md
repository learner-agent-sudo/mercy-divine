# 每日靈修 — a daily devotional app

An offline Catholic devotional app in Traditional Chinese. It began as the Chaplet of
Divine Mercy and now holds several parts, each on its own card on the home screen:

- **祈禱** — the Chaplet of Divine Mercy (救主慈悲串經) and the Rosary (玫瑰經), counted bead by
  bead, with a record of every time you finish;
- **讀經** — the four Gospels and Acts (思高譯本), with your progress, 今日福音 from the Roman
  lectionary, the same event in the other Gospels, and who said what;
- **九日敬禮** — four novenas, nine days each, with today's day ticked;
- **修和聖事** — getting ready for confession, an examination of conscience, and the words
  said in the confessional.

Once installed on your phone it works **entirely offline** — no signal, no wifi, no
account. Everything you record is stored on the phone only and is never uploaded
anywhere. The name, 每日靈修, is set in three places that must agree: `APP_NAME` in
[`app.js`](app.js) (the tab title and the backup file names), `<title>` and
`apple-mobile-web-app-title` in [`index.html`](index.html), and `name` / `short_name` in
[`manifest.webmanifest`](manifest.webmanifest). The icon (a gold cross with rays of light,
not tied to any one prayer) is drawn by `node scripts/make-icons.mjs`.

## Installing on your phone

1. Turn on GitHub Pages for this repository: **Settings → Pages → Source: Deploy from a
   branch**, pick this branch and the `/ (root)` folder. GitHub gives you a URL like
   `https://learner-agent-sudo.github.io/mercy-divine/`.
2. Open that URL **in Chrome** on the phone, once, with internet.
   (Use Chrome rather than Mi Browser — Chrome installs it as a real app; Mi Browser
   only makes a bookmark.)
3. Chrome menu **⋮ → Add to Home screen → Install**.
4. Done. From now on you can open it from the home screen icon with no internet at all.

### Two things worth knowing on HyperOS

- **Don't let a cleaner wipe it.** Chrome's *Clear browsing data*, and HyperOS's deep
  clean, can erase the prayer records along with site data. Back up now and then
  (設定 → 備份到雲端或傳給自己); the home screen reminds you when it has been a while.
- The app asks Android for persistent storage on first use, which helps but is not a
  guarantee. The export file is the real safety net.

## Using it

The home screen starts with the app's name, the date and, under it, the day in the liturgical
year with a dot in the colour of the vestments. Under that, **今天** is one row of what each part
asks of today, ticked in gold once done and a red ring until then: 祈禱 (at least once today),
今日福音 (its 讀完了), and 九日敬禮 while one is under way (every one under way read today).
Tapping one opens that part — 善功, today's Gospel, or the novena. Then a card for each part: **祈禱** (the chaplet and the Rosary,
with a small picture, today's state and the totals), **讀經**, **九日敬禮** and **修和聖事**.
The prayer card's numbers (今日已誦念, 連續天數, 本月次數, 累計次數) count only the prayer whose name
is on the card: on 玫瑰經 a chaplet said today does not count, and switching to 慈悲串經 shows the
chaplet's own. Old records from before the Rosary was added count as the chaplet. Both prayers
together, with Bible reading and novena days, are on 善功.
Every card has a picture on the left with **換圖** under it, so each part can show a photo of
your own; tapping the picture or the title opens that part, and the small gold button under the
status line does the usual next step (繼續讀, 念第 N 天, 告明時). At the top right are **善功**
(three small flowers; see below) and the gear for 設定; 補記 and 善功紀錄 are at the foot of the
prayer card. Each prayer shows its own picture:
the chaplet's is 耶穌，我信賴祢, the Rosary's is 永援聖母 (`rosary:home` in `data/images.json`).
The other three cards start with original drawings — an open Bible under the ☧, a church's
votive rack with nine lit candles, and the crossed keys under the dove (`images/section-*.svg`,
drawn by `scripts/novena-art.py`); 設定 → 聖像 → 首頁的卡片 has their slots. The 修和聖事
picture also sits at the top of that part's 步驟 tab.

- **開始祈禱** starts a session. Two modes, switchable at any time with the button in
  the top-right corner:
  - **引導模式** — one prayer at a time, tap anywhere to advance. It counts the beads
    and decades for you, so you don't need a physical chaplet.
  - **全文模式** — the whole chaplet on one scrolling page, as in a prayer book.
- **我已誦畢** at the end records the session — date, time, how long it took, and an
  optional intention.
- **善功** shows prayer, Bible reading and novena days together — the month's bouquet, a
  calendar, the streak, and every session.
- The screen stays awake while praying, and on each day of a 九日敬禮 (設定 → 祈禱時保持螢幕不熄
  turns both off); the text size is adjustable in 設定.

## The two prayers

The home screen picks between 救主慈悲串經 and 玫瑰經. The chaplet is 64 steps; a rosary
is 78 — sign of the cross, creed, Our Father, three Hail Marys and a Glory Be, then five
decades each opening with its mystery and scripture, followed by Our Father, ten Hail
Marys, the Glory Be and the Fátima prayer, closing with the Salve Regina.

The mysteries follow the week without being asked: 歡喜 on Monday and Saturday, 痛苦 on
Tuesday and Friday, 榮福 on Wednesday and Sunday, 光明 on Thursday. Choosing a different
set on the home screen applies to that day only — the next day returns to the cycle, so a
one-off choice for a feast never quietly becomes permanent.

天主經, 聖母經 and 信經 are the same prayer in both, so the rosary points at the chaplet's
copy rather than repeating it — `{"from": "chaplet"}` in place of the text. Edit the
wording once and both follow. A prayer only one of them uses keeps its own text.

## Bible reading (讀經)

A third thing on the home screen, separate from the two prayers: the four Gospels and the
Acts of the Apostles in the 思高 translation, with a record of what you have read so you
do not re-read it. **打開讀經** opens it; **繼續讀** goes straight to the next section you
have not finished.

- **書卷** — the five books with progress, a chapter grid per book, and a search box (verse
  text and 思高 section headings, at least two characters).
- **事件** — the life of Jesus as one timeline in harmony order, grouped by phase. Each event
  shows which Gospels tell it (瑪 谷 路 若) or 獨有 if only one does.
- **主題** — miracles (healing, exorcism, nature, raising the dead), parables and
  discourses, each with its key verse.
- **人物** — who said what. People are listed by group (the Twelve, the early Church, …); a
  person's screen is his own words in order of his life, folded into stages like the event
  timeline (only the stage with the first thing you have not read starts open; 全部展開 opens
  them all, and the open stages are remembered until you close the app). Each saying shows the
  verses, with the key verse set apart; if the Gospels tell it differently there is a small tab
  per book, and a reply (say, 耶穌回答) is shown under it. A long passage (more than five verses)
  shows just the key verse until you tap 展開全段. 對照 chips jump to a related saying, and
  **看上下文** opens the event it belongs to (or, for Acts, the chapter at that verse). A ✓
  means every verse of the saying is read — it follows your existing reading record, there is
  nothing to mark here. The event screen and the chapter view of Acts point back with a row
  **這裡說話的人：**.
- **紀錄** — what you read and when, by day.

In a chapter, each 思高 section ends with a **讀完了** button (tap again to undo) and, where
the other Gospels tell the same story, chips that open that event. Each Gospel's account of
an event is counted separately, but if you already read it in another Gospel the page says
so. The same verses show as read everywhere they appear.

There are four other ways to mark what you read:

- **Pick the verses.** Tap the first verse you read, then the last: the passage is
  highlighted and a bar at the bottom offers **標為已讀** (or **取消已讀** if it is all read
  already). Tap the same verse again to let go. Read verses have their verse number on a
  small gold badge, so a half-read section shows how far you got.
- **The whole chapter.** The end of every chapter has **第N章整章讀完了**.
- **A section that runs on into the next chapter** has a **這一章的部分讀完了** button where
  the chapter ends, as well as the usual one at its real end.
- **Read somewhere else** (at Mass, in a printed Bible): 紀錄 → **記下在別處讀的經文** —
  choose the book, chapter and verses.

### 今日福音 (the Gospel of the day)

The home card has a **今日福音** row with today's reference, and the top of 讀經 has a card
with the day's name in the liturgical year (常年期第三十四週星期四, 救主慈悲主日, 聖安德肋宗徒…)
and the colour of the vestments. It opens the passage itself, with the 思高 headings, a
**讀完了** button, and what goes with it: the same event in the other Gospels (each a chip
that opens that account, ✓ when read), the people who speak in it, and a link to read it in
its chapter. A strip across the top shows the week (日 to 六) with a gold ✓ on the days whose
Gospel you have read; tap a day to go to it, or ‹ › for the week before or after.
‹ 前一天 / 後一天 › at the foot step one day at a time.

**讀完了 here is a tick for that day, not for the verses.** Every day starts unticked, even
when its passage is one you have already read in order (the last week of the year is all
路 21, for instance). Ticking it also counts the verses in your progress and the log;
untick it and only the verses that tick added are taken off again — anything you had read
before stays read. The ticks are in the backup.

The day is worked out on the phone by [`lectionary.js`](lectionary.js), with no network: the
Roman calendar (Easter, the seasons, the Sunday cycle A/B/C and the weekday year I/II, the
solemnities and feasts of the General Calendar and when they move), and the Gospel reading
for every Sunday, weekday and feast. It follows Hong Kong in keeping Epiphany and the
Ascension on Sundays. Only the Gospel is shown, since the app's text is the four Gospels and
Acts; where a reading has a long and a short form the long one is used, and Christmas uses
the Mass during the Day. Local days such as 農曆新年 and optional memorials are not included —
on those the weekday Gospel is shown. `node tests/daily-gospel.mjs` checks every citation
against the text and a list of known dates.

### The progress window

Above the percentage, the five books are drawn as a five-light stained-glass window, one pane
per chapter (瑪竇 28, 馬爾谷 16, 路加 24, 若望 21, 宗徒大事錄 28). A pane brightens as you read
its verses and is fully lit when the chapter is done; when a whole book is read, the roundel at
the top of its window lights up. Tap a window to open that book.

Progress is kept on the phone (`mercy.bible.v1`) and is part of the backup file. The text is
in [`bible/`](bible/) (see its README for the source and licence), parsed in the browser by
[`bible-parse.js`](bible-parse.js); the event table is
[`data/gospel-events.json`](data/gospel-events.json) and the people are in
[`data/people.json`](data/people.json) (the shape is checked by `node tests/people.mjs`).
Without the event table the books and progress still work, and without the people file
there is simply no 人物 tab.

### 資源 (reference links)

The last tab of 讀經 is a small library of links to other websites — commentaries, notes, the
daily readings — opened in the browser (they need internet). **Only the link is kept**: the
site's name, its address and a line of our own describing it. Nothing from the sites is copied,
stored, downloaded or shown inside the app, so their copyright stays with them and there is
nothing to license; the app does not even load their icons, so listing the links, opening a
chapter or importing a backup never connects to those sites.

- Built-in links are in [`data/resources.json`](data/resources.json): Bible Claret's commentary
  page for each of the five books (瑪竇福音 聖經評論, 馬爾谷福音 in its 「讓我們加深認識聖經」
  series, 路加福音 and 若望福音 聖經導言及注釋, and 宗徒大事錄 chapter by chapter) and its Chinese
  front page; and the US bishops' daily readings (English), with a link to the same day from the
  今日福音 page — handy for checking the day's Gospel. (A link can instead carry a site-search
  address, `search`, for a book without its own page.)
- **Straight to the passage.** At the end of every chapter, 參考資料 starts with one link per
  思高 section of that chapter (e.g. 5:1-12 真福八端), each opening Bible Claret's page for the
  section's first verse; 今日福音 links the first verse of the day's reading the same way. The
  site runs the chapter and verse together after the book's name, and not the same way for
  every book: Matthew has nothing in between (`/shengjing-zh/瑪竇福音51/`), Luke, John and Acts
  a hyphen (`/shengjing-zh/路加福音-51/`). When two verses run together to the same digits —
  11:1 and 1:11 are both 111 — the later one has `-2` after it (`瑪竇福音111-2`); the app counts
  those clashes from the Bible text itself. Mark has no Chinese verse pages on the site yet, so
  Mark gets no passage links (its commentary link is still there). The address pattern, each
  book's form and the clash suffix are `passage` / `passageBooks` / `passageClash` in
  `data/resources.json`, so another site with verse pages can be added the same way.
- **The commentary at that passage.** Each passage row has two buttons: **經文** opens the verse
  page above, **注釋** opens the book's commentary (Matthew, Luke and John; Luke's commentary
  heads every section with its verses, e.g. 「1:26-38 天使宣告耶穌的誕生」, and Matthew's and
  John's are taken to do the same, which could not be checked from here) scrolled to the section
  that holds the passage's first verse. It does this with the browser's text fragments
  (`#:~:text=`): the commentary's sections are not the 思高 ones (思高's 12:22-31 sits in the
  commentary's 12:13-34), so the link lists candidate headings from that verse backwards and
  Chrome stops at the first it finds on the page, i.e. the nearest heading at or before the verse.
  Chrome only looks at the first 16 `text=` entries (any after that are ignored even when they
  are on the page), so the link holds at most 16 verses, chosen as the likeliest heading starts:
  the verse itself, the 思高 section starts before it in the chapter (and, for the first twelve
  verses of a chapter, in the previous chapter), then the verses just before it — all listed from
  last to first. Each entry is just `12:13`, with no dash: it matches 「12:13-34」 whatever dash
  the page uses, and Chrome's word boundaries keep `12:1` from matching inside 「12:13」. If
  none is found the page simply opens at the top. The heading form is `passageFind` on each
  commentary link. Mark's booklet and the Acts chapter list have no such headings, so they keep
  a plain link.
- A link tied to a book is listed again under **參考資料** at the end of each chapter of that book
  and on its book page, and on 今日福音 when that day's Gospel is from that book.
- **加入一個連結** adds your own: paste the address, optionally a name, the book whose chapters it
  should follow, and a note. Only `http` and `https` addresses are accepted. Your links are kept
  on the phone (`mercy.resources.v1`) and are part of the backup; **刪除** removes one.

## 修和聖事 (confession)

Another card on the home screen, separate from the prayers and the Bible: the sacrament of
confession, for getting ready before going and for the words said inside the confessional.
**準備辦告解** opens the steps; **告明時** opens the rite.

The screen has three tabs, in this order:

- **步驟** — the six steps (省察 痛悔 定改 告明 赦罪 補贖), each a card that opens to its points.
  省察 has a **開始省察** button; 告明 links to the rite.
- **省察** — the examination of conscience in three forms (第一式 by the Ten Commandments, the Four
  Precepts of the Church and the Seven Deadly Sins; 第二式 by the Gospel; 第三式 by attitudes to
  faith, others and oneself). The chosen form is remembered. Each part's sections open as cards, and
  each item is ticked as you go; a ticked item can be counted up with − n + (for example, three times
  the same sin). The 天主十誡 card at the top of 第一式 is for reference. Below the list, **其他（自己寫）**
  takes anything not on the list, and **清除勾選** empties the ticks and the note.
- **告明時** — the ten steps of the rite in order, each with who speaks (懺悔者 / 神父 / 一起) and
  the stage direction. The penitent's words have the gold border used for key verses; the priest's
  are plain. Step 3 gives how long since the last confession and, under it, **我的省察**: the ticked
  items with their source (for example 第一式 · 第一誡), the note, and a link back to 省察. Step 5
  shows the 痛悔經; there are six, chosen with the buttons 一 to 六 (the default is 二).
  At the foot, **今天已辦告解** records today's date (on the phone's clock) after a confirm, and
  clears the ticks and the note, since they have been brought to confession. The home card then shows
  **上次告解** and how long ago. A mistaken date is undone with **移除** beside it.

The text is [`data/confession.json`](data/confession.json) — plain wording, edited like the
prayers. The examination items are there too (190 in all), in `exams`; the 天主十誡 in `decalogue`.

The dates are kept on the phone (`mercy.confession.v1`) and are part of the backup file; importing
adds the dates it does not already have, and never one in the future. The ticks and the note are
kept separately (`mercy.examen.v1`) and are **not** in the backup, and an import never writes them:
they are for the examination at hand, and are cleared once the confession is recorded.

## 九日敬禮 (novenas)

Another card on the home screen: novenas, prayed every day for nine days in a row. **打開** lists
them; **念第 N 天** (once one is under way) opens the next day, or, when more than one novena is
under way, **繼續念** opens the list. The card also says whether today's day is done: 今天還沒念
in red, or, once read, a ticked **✓ 今天已念** button (which just opens the novena) with
今天念了第 N 天，明天念第 N+1 天 above it. Each novena has its own picture, on its card, at the
top of its page and beside each day's title. There are four:

- **煉靈九日敬禮** (for the souls in purgatory): each day has a theme, the souls' answer and their
  appeal, then the closing prayers (天主經 and 聖母經 open on the page). Its progress is nine candles, all unlit at first, and each day read lights one
  more.
- **天主聖神九日敬禮**: every day opens with 伏求聖神降臨 and the 向聖母瑪利亞求獲聖神誦
  (啟 / 應, with a 聖母經 after each), then the day's own prayer.
- **聖母無玷始胎九日敬禮** (before 8 December): every day opens with the same prayer, then the
  day's prayer, 聖母經九遍 and 聖三光榮經, and the closing 讚美之聖誦 with 啟 / 應 and 請眾同禱.
- **聖母進教之佑九日敬禮**: the same prayers every day — 天主經, 聖母經, 聖三光榮經 and
  「願吾主至聖之體，常受讚美稱謝」 three times each, 又聖母經 and 「聖母進教之佑，為我等祈」
  three times each, and the prayer 吁！至仁慈的童貞瑪利亞.

How it works:

- The day screen shows everything said that day, in order. Where a novena has a common opening,
  a heading (第 N 天 · theme) marks where the day's own prayer starts. The prayers to be said
  (天主經, 聖母經, 聖三光榮經) open to show their text.
- **Counting.** Wherever a prayer is said a number of times (聖母經九遍, 各三遍, 一遍天主經…),
  each prayer has a counter under the line: a card with its name, `3 / 9` and a row of beads.
  Tap the card once per prayer; the beads fill, it vibrates like the rosary counter (two pulses
  when one is left, three when the count is full) and a full count shows ✓ and stops counting.
  **−** beside it takes one back. Counts are kept for that day only (so leaving the screen or
  reloading keeps them) and start again the next day; they stay on the phone and are not in the
  backup. The prayers and the number of times are the `tally` of each `count` block in
  `data/novenas.json`.
- **Today first.** The top of a novena's page (its cover) says in large type whether today is
  done — a gold ✓ 今天念過了, or a red 今天還沒念 with 今天念第 N 天 under it — above the candles or
  dots. The big **念第 N 天** button is only there while today is still to do; in the list of days
  the one due is marked 今天念, the one read today ✓ 今天, and once today is done the next one is
  marked 明天. The list of novenas says ✓ 今天已念 or 今天還沒念 on each card under way.
- **念完第 N 天** marks the day with today's date and takes you straight back to the cover,
  where that day's candle lights (or its dot fills). After the ninth, the cover reads 九天都念完了
  with all nine lit, and every day reads 九天都念完了 until tomorrow. **取消這天的紀錄** undoes a
  day after a confirm. ‹ and › move between days; opening a day that is not today's when today is
  already done says so (今天已念第 N 天，這一天是明天的).
- **Getting back.** A day always sits on top of its novena's cover: the ‹ at the top, the
  novena's name above the day's title, **‹ 回到…** at the foot of the day, and the phone's back
  button all go to the cover. Opening a day from the home card puts the cover underneath it too,
  so back goes day → cover → home. The bar at the top shows the novena's name.
- Each novena keeps one run at a time. The screen shows how many days are done and when it began.
  If a day was missed, it says how many days have passed and that you can carry on or start again;
  **重新開始** clears the run.
- **為誰祈禱（可留空）** is kept with the novena across runs, and is copied into the record when
  the ninth day is marked. Finished novenas are listed under the novena with their dates.

The text is [`data/novenas.json`](data/novenas.json), written in the same way as the prayers. Nothing in
the code names a particular novena: a new one is another entry in `novenas`.

The four pictures (`images/novena-*.svg`) are original vector drawings — a candle under the cross
with the flames of purgatory, the descending dove with seven tongues of fire, the lily with the
moon and twelve stars, and the crowned Marian monogram in a laurel wreath. They are drawn by
`scripts/novena-art.py`; to use a painting instead, put the file in `images/` and point the
novena's `picture.file` at it (and list it in `sw.js` so it works offline).

On the phone, each novena's picture works like the prayer pictures: **設定 → 聖像 → 九日敬禮**
has one slot per novena with 加圖, 不用 and 還原, and the picture at the top of a novena's page
has a 換圖 button that opens the same panel as during prayer — show every picture in turn, keep
one, or add more from the gallery. Added pictures join the drawing rather than replace it (tap
× in 設定 to take the drawing away). With several pictures the page shows them as a carousel,
the list card shows the first (or the one kept), and the days take turns: day 1 the first,
day 2 the second, and so on. Picture groups (圖組) apply here too, and the pictures, choices and
kept picture are in the backup file. The slots are named `novena:<id>`; the built-in drawing
is `builtin:novena:<id>`.

The progress, the finished runs and the intentions are kept on the phone (`mercy.novena.v1`) and are
part of the backup file; importing adds what is not already there, and never replaces what is on the
phone.

## Changing the content

**The prayers** live in [`data/prayers.json`](data/prayers.json) (the chaplet) and
[`data/rosary.json`](data/rosary.json) — plain text, no code. Both use the same shape:
`prayers` holds each text once, and `opening`, `decades.sequence` and `closing` point at
them by name, with `repeat` for how many times and `bead` for the runs that get a bead
row. Edit the wording, change the number of decades, or add a whole third prayer by
writing another file and listing it in [`data/sets.json`](data/sets.json).

**The pictures** go in [`images/`](images/), listed in
[`data/images.json`](data/images.json):

```json
{ "file": "images/jesus-1.jpg", "caption": "耶穌，我信賴祢", "for": ["hail-mary"] }
```

`for` matches a picture to the prayer being said, so the image changes as you move
through the prayer. One picture can cover several prayers. Prefix a name with a prayer's
id — `rosary:hail-mary` — to use it in that prayer only; an unprefixed name serves both.
Each of the twenty mysteries has its own name — `joyful-1` … `glorious-5` — so the same
decade number carries a different picture in each set. It appears on the screen that
announces the mystery and there only: the Our Father that follows shows the Our Father's
picture, the ten Hail Marys show the Hail Mary's. `decade-1` … `decade-5` work the same
way for that decade number across all four sets. Anything with no match falls back
to the `home` picture, so no screen is ever left blank.

設定 → 聖像 lists every place an image can go, in collapsible groups — one per prayer and
one per set of mysteries, plus one for each 九日敬禮, each named — and picks one from the phone for any of them. There
are nearly forty places in all, so the groups start closed with a count beside each. Each slot has three states: **預設** falls back through the chain
below, **自訂圖片** is one you chose, and **不用** leaves that screen with no picture at
all — the frame closes and the words get the room. 不用 is a real choice, not an absence:
nothing is borrowed from elsewhere to fill the gap, and 還原 returns the slot to 預設. Each prayer has its **own cover** (封面, the home screen) and its
own closing picture (誦畢), so the Rosary and the chaplet can carry different covers, plus
a slot for every prayer within it and one for each of the Rosary's five mysteries. Where
a slot has nothing of its own it shows the matching picture from the other prayer, then
the `home` picture, so the shared prayers look alike until you decide otherwise and no
screen is left blank.

In `data/images.json` a plain name serves both prayers and a prefixed one serves just
that prayer, so `"for": ["rosary:home"]` is the Rosary's cover while `"for": ["home"]`
is the fallback for both. The names are:

| name             | shown during                        |
|------------------|-------------------------------------|
| `home`           | the home screen                     |
| `our-father`     | 天主經                               |
| `hail-mary`      | 聖母經                               |
| `creed`          | 信經                                 |
| `eternal-father` | 大珠 — 永生之父⋯                      |
| `passion`        | 小珠 — 因祂的至悲慘苦難⋯                |
| `holy-god`       | 結束祈禱 — 至聖天主⋯                   |
| `jesus-king`     | 信賴禱詞 — 主耶穌，慈悲的君王⋯          |
| `done`           | the completion screen               |

Leave `for` out entirely and the pictures simply cycle by decade instead — the first
picture for the first decade, and so on.

Pictures are shown whole, never cropped, so portrait icons and wide paintings both work.
A file listed here but missing from disk hides its frame rather than showing a broken
image. The three `placeholder-*.svg` files are stand-ins — replace them with your own and
delete them. Keep each under about 300 KB so the app stays quick to install.

Pictures listed here are part of the site: every device that opens it sees them, and
they are cached for offline use. The nine currently in `images/` come to about 2.5 MB
in total, downloaded once when the app installs. They are also what the service worker downloads on
install, so keep the set to a few MB in total or the first install gets slow.

### Or just pick them on the phone

You don't have to touch the repository at all. **設定 → 聖像** lists the nine places a
picture appears and lets you choose one from the phone's gallery for each. Chosen
pictures are stored on the device, override anything in `data/images.json`, and are
included in the backup file, so they survive a new phone. 還原 puts the built-in one back.

Pictures picked this way are scaled down to 1600px on the long edge and re-encoded, so a
4000px phone photo becomes a few tens of KB. The same picture assigned to several places
is stored once, not once per place.

**They stay on that one device.** Browser storage is per-device and per-browser, so a
picture chosen on a laptop does not appear on a phone. To carry them across, export a
backup on the first device and import it on the second. To have every device show the
same pictures without any of that, put the files in `images/` as above — that is the
copy that belongs to the site itself.

**After changing anything, bump `VERSION` in [`sw.js`](sw.js)** (`v1` → `v2`). That is
what tells already-installed phones to fetch the new version — without it they keep
serving the old cached copy. The app shows a 已有新版本 banner when an update is ready.

## Backups

A backup holds every record, your custom pictures, your Bible reading progress, your confession
dates, your novena progress and the reference links you added. 設定 → 備份:

- **備份到雲端或傳給自己** opens the phone's share sheet, so the file can go straight to Google
  Drive, or to yourself by email or WhatsApp. Chrome on Android will not share `.json` files, so
  this copy is a `.txt` file with the same contents. (The button only appears where sharing files
  works.)
- **存到下載資料夾** writes the same backup as a `.json` file to Downloads. Both are named
  `每日靈修備份-YYYY-MM-DD`; older backups (`mercy-backup-…`, `mercy-chaplet-records-…`) import the same way.
- **從備份檔還原** reads either kind back, skipping anything already present — so it is safe to
  import the same file twice, and it works for moving to a new phone.

The card shows when the last backup was made. If there is something to back up and the last
backup is 14 days old (or there has never been one, 7 days after first use), a small reminder
appears at the foot of the home screen with **立即備份** and **稍後** (which waits another 7 days).
The date of the last backup stays on the phone (`mercy.backup.v1`) and is not part of the backup.

## Running it locally

The app loads its content with `fetch`, so it needs to be served over HTTP rather than
opened as a file:

```sh
python3 -m http.server 8765     # then open http://localhost:8765/
```

## Previewing without installing

`node scripts/build-preview.mjs preview.html` bundles the whole app — text, images,
styles and code — into one self-contained HTML file that runs from anywhere, including
straight off disk. Useful for a quick look on a desktop or for sharing a link. It is a
preview only: backup export/import and offline install need the real deployment above.

## Praying with your eyes closed

The count is carried by vibration, so it can be followed without looking. Five signals,
each distinguishable from the others by length and rhythm:

| when you tap | you feel | meaning |
|---|---|---|
| an opening prayer | one short pulse | still in 天主經 / 聖母經 / 信經 |
| beads 1–8 | one pulse | another bead counted |
| bead 9 | two pulses | the next one is the tenth |
| bead 10 | three pulses | that decade is complete |
| the last repetition | four pulses | the whole chaplet is finished |

A phone cannot vary how *hard* it vibrates — only how long and in what rhythm. So the
signals are told apart by pulse count, which people read far more reliably than
duration, and 設定 → 震動強度 scales the length (輕 / 中 / 強, default 強). Only the
buzzes are scaled, never the gaps, so the rhythm stays recognisable at any setting.

The two closing prayers said three times each are counted the same way, with their own
three beads on screen and 第 N 遍，共 3 遍 in words. Finishing a decade also flashes
第一端 圓滿 on screen for anyone who opens their eyes.

Turn it off in 設定, where **試一下震動** plays the sequence so you can confirm the phone
is actually vibrating.

**Do Not Disturb** does not usually stop this. DND suppresses notifications and
ringtones, and a vibration asked for by a page you are looking at is neither. What does
stop it is the phone's own haptics being off — system haptic feedback disabled, some
OEMs' silent mode, or a battery saver — and no web page can detect or override any of
those. The behaviour varies enough between manufacturers that the test button, pressed
while DND is on, is the only reliable answer for a given phone.

## 善功

**善功** — the pill at the top right of the home screen, 善功紀錄 on the prayer card, or the
祈禱 chip in 今天 — puts the three daily practices together. Nothing is entered here; it is
gathered from what each part already records:

- **祈禱** — every chaplet and Rosary, prayed in the app or logged with 補記;
- **讀經** — every 讀完了 in 讀經, 今日福音 included (one press is one reading, even when the
  Gospel of the day has several ranges), each its own flower;
- **九日敬禮** — every day of a novena prayed, under way or finished.

**The flowers** are the user's own paintings, one for each kind of good work: a pink rose hung
with a rosary for each Rosary, the flower of the two rays (red and pale, as in the Divine Mercy
image) for each chaplet, a sunflower beside an open Bible for each reading, and a purple flower
of nine petals for each novena day. They were cut out of the picture they came in by
`scripts/cut-flowers.py` and live in `images/flowers/` as small WebP files with transparent
backgrounds, a head (for the bouquet and the pots) and the whole flower (for the month's cards).
Every recorded good work is one flower.

The page shows one month at a time — this month when it opens, others with the arrows at the
top — and only that month: nothing on it compares with or reaches into another.

**The month's bouquet** comes first: all the month's flowers together, the first at the centre
and the rest spiralling outward; with more flowers each is drawn smaller and the whole stays in
the frame. Touching a flower reads out its day and what it was — the time and mysteries of a
prayer, the passage read, which day of which novena — lifts that day's flowers above a veil and
moves the calendar to that day.

Under it, a card for each flower shows the whole flower and this month's count (the reading card
adds the days read and the days 今日福音 was ticked; the novena card, which novenas), and a line
totals the month's flowers and the days with any. Then come the streak (days in a row with any
of them; today does not break it until it is over), the days with any and the total since the
beginning.

**The month, as a garden.** Below that, each day of the month is a flower pot holding that day's
flowers (up to five, every kind present shown at least once) with **+N** in the corner for how
many; the days of a novena are tinted purple, so its nine days read as a band. Tap a day and it
opens underneath as a bigger pot, arranged in rows of one kind each — the novena at the top, the
chaplets on the flanks, the readings in the middle, the roses at the rim — beside a ticked list
(玫瑰經 × 3, 慈悲串經 × 2, 讀經 × 3, 九日敬禮 × 1 and which day), then every item with its time
in order, 補記 marked, a novena day last since only its date is kept. It opens on today, or for
another month on its last day with anything.

祈禱紀錄 at the foot lists the prayers newest first, 20 at a time, with × to delete one.

Finished novenas used to keep only their first and last dates; for those the nine days are
taken as consecutive from the first, the ninth on the day it was finished. From now on each
day's date is kept, in the backup too, and importing a backup that has them fills them in.
Unticking 今日福音 also takes that reading out of 善功 and the 讀經 紀錄.



## Recording a prayer said away from the phone

**補記一次祈禱** on the home screen logs a chaplet prayed on beads, from a book, or in
church. Pick the date and time it actually happened, add an intention if you want, and it
joins the same record — counting towards the streak, the calendar and the totals.

Logged prayers are marked 補記 in 善功 and carry no duration, since none was
measured; the distinction survives export and import. Times in the future are refused.



## Tests

```sh
npm install        # once — pulls in Playwright
npm test           # runs every suite against a local server
npm test offline   # or just one
```

Five suites cover the things that would hurt most if they broke:

| suite | proves |
|---|---|
| `prayer-flow` | both modes, bead counting, the completion button, records, calendar, streak |
| `offline` | installs, then works with the network cut — cold start, praying, recording — and that reconnecting changes nothing |
| `images` | the image follows the prayer, missing files fall back, gallery picks are scaled, de-duplicated and persist |
| `backup-roundtrip` | export, wipe the device, import, and get records *and* pictures back; re-importing does not duplicate |
| `update-flow` | a new version reaches an installed phone, old content serves until accepted, stale caches are cleared |
| `tap` | a slow or slightly wobbly touch counts as one bead; drags, swipes and momentum scrolling do not |
| `haptics` | the five vibration signals stay distinguishable, every pulse is long enough to feel, and the strength setting scales them |
| `manual-log` | a prayer said elsewhere is recorded, dated, counted with the rest, and stays marked through a backup |
| `prayer-counts` | the prayer card counts only the prayer on it — today, the streak, this month and the total for the chaplet and for the Rosary separately, an old record without a prayer name counting as the chaplet, the choice surviving a reload, "not yet today" on the Rosary when only the chaplet was said — while 今天 and 善功 still count both |
| `rose` | one flower per prayer (the rays flower for the chaplet, a rose for the Rosary), the first at the heart, smaller as the month fills, tapping a flower reads its day and lifts that day's flowers, other months only through the arrows (none sits behind), and the calendar shown with it |
| `rosary` | the mysteries and their scripture, the weekday cycle, the 78-step sequence, and the chaplet still intact beside it |
| `import-safety` | a backup file from anywhere cannot make the app reach the network or write malformed data |
| `bible` | books, chapters and sections, marking read (and surviving a reload), parallels and the event pages, timeline, themes, people (their sayings, tabs, context links, speaker chips), log, search, the back button layer by layer, backup import checks, the single-file preview |
| `gospel-events` | every reference in the event table exists, and every verse of the four Gospels belongs to exactly one event |
| `people` | every passage in `data/people.json` exists, each key verse lies inside its passage, and every cross-reference points at a saying that exists |
| `novena` | the home card, the list and the nine days, the texts verbatim, marking and undoing a day, the gap notice, the intention kept and copied into the finished record, restart, the back button layer by layer, bad storage |
| `confession` | the home card and its lines, the six steps in order, the three tabs, the 省察 forms, sections and ticks (with counts, kept through a reload), the rite with its gold-bordered words and 我的省察, the 痛悔經 choice, recording and removing a day, the wording of "how long ago", the back button |
| `daily-tick` | 今日福音's 讀完了 is a tick per day (unticked by default even when the verses were read, undo keeps verses read before), the week strip, the ticks through a reload and a backup, the liturgical day under the date, the pictures on the home cards and the 修和聖事 page |
| `deeds` | 善功: prayer, Bible reading and novena days together — the flowers of each kind (pictures), a pot per calendar day with its count, the day's pot in ordered rows with its ticked list and the items in order, the bouquet first and the month's cards with nothing from another month, old finished novenas without dates, a backup filling those dates in, unticking 今日福音 taking its reading out, paging the prayer log, an empty start, and a narrow dark screen |
| `resources` | the 資源 library (built-in groups, links that open outside the app without a referrer), adding your own (missing https, duplicates and non-web addresses refused, the name falls back to the site), 參考資料 at the end of a chapter and on 今日福音 with that day's readings, each passage's Bible Claret address in that book's own form (with -2 where two verses' digits clash, none for Mark), and its 注釋 button jumping into the Matthew, Luke or John commentary at the section holding that verse (none for Acts or Mark; at most 16 entries, newest first; every 注釋 in Luke 12, Matthew 11 and John 21 tapped against stand-in commentary pages, with all other traffic sent to a dead proxy, lands on the right section, and a screenshot shows Chrome's highlight on that section's verse numbers and nowhere else on screen), deleting, the backup round trip, and that nothing ever connects to those sites |

The suites drive a real browser at phone size and fail on any console error.

## Layout

```
index.html              app shell — every screen
app.js                  logic: prayer flow, records, 善功 (bouquet, calendar, the day), settings
bible.js                Bible reading: books, chapters, events, progress, 今日福音, the window
resources.js            the 資源 library of reference links, and 參考資料 under chapters and 今日福音
lectionary.js           the liturgical calendar and the Gospel of every day
confession.js           修和聖事: the steps, the rite, the date of the last confession
novena.js              九日敬禮: the novenas, day by day, the finished runs
bible-parse.js          splits the Bible text files into chapters, verses and sections
styles.css              theme, light + dark
sw.js                   service worker — the offline cache
manifest.webmanifest    home-screen install metadata
data/prayers.json       the prayer text
data/images.json        the picture list
data/gospel-events.json the Gospel events in order, with where each is told
data/people.json        who said what: people, their stages and sayings, with the passages
data/confession.json    修和聖事: the steps, the rite, the prayers of contrition
data/novenas.json       九日敬禮: the novenas, nine days each, with their opening and closing prayers
data/resources.json     讀經 → 資源: the built-in reference links (addresses only, no content)
bible/                  the Bible text (思高) and its source notice
images/                 the pictures
images/flowers/         the 善功 flowers: a head and the whole flower for each kind (WebP)
icons/                  app icon
scripts/make-icons.mjs  regenerates the icons (node scripts/make-icons.mjs)
scripts/novena-art.py   draws the novena and home-card pictures (python3 scripts/novena-art.py images)
scripts/cut-flowers.py  cuts the 善功 flowers out of the user's painting (python3 scripts/cut-flowers.py <picture> images/flowers)
```

No frameworks and no build step: what is in the repository is exactly what runs.
