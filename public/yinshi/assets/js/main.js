// 吟诗 · 主程序（本地全内置版：不发任何外部诗词 API 请求）
import * as store from "./store.js";
import * as poems from "./poems.js";
import { loadFixes, annotate, optionsFor, normalizePinyin, HAN } from "./reading.js";
import { renderPoem, fit } from "./render.js";
import { cardToPNG, download, poemToText, copyText } from "./exporter.js";
import * as fonts from "./fonts.js";
import * as zh from "./zh.js";
import * as themes from "./themes.js";
import * as study from "./study.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const hanOnly = (s) => Array.from(String(s || "")).filter((c) => HAN.test(c)).join("");
/* 诗库口径随课本模式：开 = 统编版课本 107 首，关 = 本地全库 */
const libName = () => (poems.isTbMode() ? "统编版课本" : "本地诗库");
const libSize = () => poems.allPoems().length;   // 与搜索/随机实际用的池一致（去重后口径）
const baseTitle = (t) => String(t || "").replace(/[（(][^）)]*[）)]/g, "").replace(/\s+/g, "");
const isMobile = () => window.matchMedia("(max-width: 760px)").matches;

const MODES = { h: "横排", v: "竖排", g: "田字格" };
// 显示大小：字号乘在自适应字号上；拼音为相对汉字的比例；行距为相对字号的间距
const DISPLAY = {
  size: { s: ["小", .85], m: ["中", 1], l: ["大", 1.25], xl: ["特大", 1.5] },
  py: { s: ["小", .3], m: ["中", .345], l: ["大", .4] },
  lh: { tight: ["紧凑", .08], normal: ["适中", .18], loose: ["宽松", .38] },
};
const DISPLAY_DEFAULT = { size: "m", py: "m", lh: "normal" };
const LANGS = { hans: ["简体", "zh-Hans"], hant: ["繁體", "zh-Hant"] };

/* ---------------- 版本（儿童版/成人版） ---------------- */
/* 儿童版=课本 107 首 + 朗读/背诵/默写；成人版=全库 + 飞花令/收藏等，不显示背诵默写入口。
   URL ?edition= 优先（书签直达，带上即切换并记住），否则读 store；入口显隐走 CSS data-need。 */
function readEdition() {
  let e = null;
  try { e = new URLSearchParams(location.search).get("edition"); } catch { /* 老浏览器无此 API */ }
  if (e === "kids" || e === "adult") { store.set("edition", e); return e; }
  e = store.get("edition", "adult");
  return e === "kids" ? "kids" : "adult";
}
/** 把当前版本落到 DOM 与诗池：儿童版强制课本池（今日/搜索/随机/分类随之全限课本 107 首），
 *  成人版=全库（「课本模式」开关已退役，范围由版本二分表达）；品牌旁徽标即切换入口 */
function applyEditionState() {
  document.documentElement.dataset.edition = state.edition;
  poems.setTbMode(state.edition === "kids");
  const bk = document.querySelector(".brand-edition");
  if (bk) bk.title = state.edition === "kids" ? "点这里切回成人版" : "点这里切到儿童版：课本 107 首，朗读跟读、背诵、默写";
}
function setEdition(v) {
  if ((v !== "kids" && v !== "adult") || v === state.edition) return;
  state.edition = v;
  store.set("edition", v);
  applyEditionState();
  document.querySelectorAll("#pop [data-edition-k]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.editionK === v)));
  toast(v === "kids" ? "已切到儿童版：课本 107 首，朗读跟读、背诵、默写" : "已切到成人版：全库与飞花令、收藏等", 2200);
  if (state.view.today) openToday({ focus: false });   // 今日视图下切换，立即换到新池的今日诗
}

const state = {
  poem: null, alt: null,
  view: { mode: store.get("mode", "h"), vdir: store.get("vdir", "rl") === "lr" ? "lr" : "rl", pinyin: store.get("pinyin", true), veil: false, veiled: new Set(), today: false, tag: "", badge: "", hi: "" },
  settings: Object.assign({ textbook: true, recite: false, pingze: false, tbDaily: false }, store.get("settings", {})),
  edition: readEdition(),   // 儿童版/成人版（readEdition 见下方；入口显隐由 CSS 按 html[data-edition] 接管）
  display: Object.assign({}, DISPLAY_DEFAULT, store.get("display", {})),
  filters: Object.assign({ dynasty: "", types: [], author: "" }, store.get("filters", {})),
  ann: null,
  search: { q: "", local: [], author: null },
  lang: store.get("lang", "hans") === "hant" ? "hant" : "hans",
  dict: null,           // 默写：{ blanks, answers }
  drill: null,          // 背诵练习环：{ blanks, answers, stops, level }（makeRecite 同构；引擎句柄在模块级 drillEngine）
  drillLevel: 1,        // 背诵难度档位（会话内记忆：1 挖1字 / 2 挖2字 / 3 半句 / 4 全遮）
  rate: Math.min(1.5, Math.max(0.5, +store.get("rate", 0.9) || 0.9)),
};
(() => {
  if (!MODES[state.view.mode]) state.view.mode = "h";
  Object.keys(DISPLAY).forEach((k) => { if (!DISPLAY[k][state.display[k]]) state.display[k] = DISPLAY_DEFAULT[k]; });
})();

function applyDisplay() {
  const root = $("poemView"), d = state.display;
  root.dataset.fs = DISPLAY.size[d.size][1];
  root.style.setProperty("--fs", DISPLAY.size[d.size][1]);
  root.style.setProperty("--pyr", DISPLAY.py[d.py][1]);
  root.style.setProperty("--lg", DISPLAY.lh[d.lh][1]);
}

/* ---------------- 提示 ---------------- */
let toastTimer;
function toast(msg, ms = 2400) {
  const t = $("toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), ms);
}

/* ---------------- 今日一诗 ---------------- */
// 从 2026-01-01 起第 N 天显示第 (N mod 池大小) 首；「仅课本诗词」打开时用专区 107 首轮换
function todayIndex() {
  const pool = poems.dailyPool(state.settings.tbDaily);
  const now = new Date();
  const start = new Date(2026, 0, 1);
  const days = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - start) / 864e5);
  return ((days % pool.length) + pool.length) % pool.length;
}

/* ---------------- 作者生平 / 本诗赏析（静态数据，按需载入） ---------------- */
let CATALOG = null;
let NOTES = null, POET_INFO = null, NOTES_BY_FIRST = new Map(), sideLoading = null;
function loadSide() {
  if (!sideLoading) {
    sideLoading = Promise.all([
      fetch("data/poets.json").then((r) => r.json()),
      fetch("data/notes.json").then((r) => r.json()),
      CATALOG ? Promise.resolve(CATALOG) : fetch("data/catalog.json").then((r) => r.json()),
    ]).then(([p, n, c]) => {
      CATALOG = c;
      POET_INFO = p.poets || p; NOTES = n.notes || n;
      // 诗名写法不同（如「鼓吹曲辞 将进酒」「水调歌头·明月几时有」）时按 作者 + 首句前五字 对上
      NOTES_BY_FIRST = new Map(Object.entries(NOTES).filter(([, v]) => v.f).map(([k, v]) => [k.split("|")[1] + "|" + v.f, v]));
    }).catch((e) => { sideLoading = null; throw e; });
  }
  return sideLoading;
}
const noteKey = (t, a) => String(t || "").replace(/\s+/g, "") + "|" + a;
export function noteFor(p) {
  if (!p) return null;
  if (p.source === "textbook" && p.note) return p.note;    // 专区诗自带诗意 / 注释
  if (!NOTES) return null;
  const s = view(p).simp;
  return NOTES[noteKey(s.title, s.author)] || NOTES[noteKey(baseTitle(s.title), s.author)]
    || NOTES_BY_FIRST.get(s.author + "|" + hanOnly(s.lines.join("")).slice(0, 5)) || null;
}
let sideSeq = 0;
async function drawSide() {
  const p = state.poem;
  const au = $("sideAu"), no = $("sideNote");
  if (!p) return;
  const seq = ++sideSeq;
  const first = !NOTES;
  try { await loadSide(); } catch { au.hidden = no.hidden = true; return; }
  if (seq !== sideSeq) return;
  if (first && (noteFor(p) || {}).ci) { draw(false); return; }     // 注释词要在诗笺上画虚线：数据到了重画一次
  const s = view(p).simp;
  const D = (x) => esc(toDisp(x || ""));
  const poet = POET_INFO[s.author];
  let auHTML = "";
  if (poet) {
    const meta = [poet.d, poet.y].filter(Boolean).join(" · ");
    auHTML = `<p class="au-name">${D(s.author)}</p><p class="au-meta">${D(meta)}${poet.zi ? "<br>" + D(poet.zi) : ""}</p><p>${D(poet.bio)}</p>`
      + (poet.works && poet.works.length ? `<h4>代表作</h4><div class="au-works">${poet.works.map((w) => `<button type="button" data-side-search="${esc(w)}">${D(w)}</button>`).join("")}</div>` : "");
  } else if (s.author && !/佚名|无名氏|民歌|乐府/.test(s.author)) {
    auHTML = `<p class="au-name">${D(s.author)}</p><p class="au-meta">${D(s.dynasty)}</p><p class="muted">暂无这位诗人的介绍</p>`;
  } else if (s.author) {
    auHTML = `<p class="au-name">${D(s.author)}</p><p class="au-meta">${D(s.dynasty)}</p>`;
  }
  // 专区诗的署名补充（如《画》教材未署名，传为王维）
  if (p.source === "textbook" && p.poetNote) auHTML += `<p class="muted">${D(p.poetNote)}</p>`;
  $("sideAuBody").innerHTML = auHTML;
  au.hidden = !auHTML;
  const n = noteFor(p);
  const relPool = poems.isTbMode() ? poems.tbAll() : poems.dailyAll();
  const rel = study.related(s, relPool.map((d) => ({ t: d.title || d.t, a: d.author || d.a, lines: d.lines })));
  const relHTML = rel.length ? `<h4>相关的诗</h4><div class="rel">${rel.map((r) => `<button type="button" data-rel="${r.i}"><b>${D(r.d.t)}</b><small>${D(r.d.a)}${r.why ? " · " + D(r.why) : ""}</small></button>`).join("")}</div>` : "";
  if (n) {
    $("sideNoteBody").innerHTML = [n.yi && `<h4>诗意</h4><p>${D(n.yi)}</p>`, n.qing && `<h4>情感</h4><p>${D(n.qing)}</p>`, n.bei && `<h4>创作背景</h4><p>${D(n.bei)}</p>`].filter(Boolean).join("") + relHTML;
    no.hidden = false; no.classList.remove("empty");
  } else {
    $("sideNoteBody").innerHTML = `<p class="muted">暂无赏析</p>` + relHTML;
    no.hidden = false; no.classList.add("empty");
  }
}
function toggleSide(sec) {
  const open = !sec.classList.contains("open");
  sec.classList.toggle("open", open);
  sec.querySelector(".side-toggle").setAttribute("aria-expanded", String(open));
}

/* ---------------- 简 / 繁 ---------------- */
const hant = () => state.lang === "hant" && zh.ready();
// 一首诗的两个版本：disp 是按当前简繁显示的文字，simp 是简体（用来注音、对课本、记自定义读音）
function view(p) {
  if (!p) return { disp: p, simp: p };
  const from = p.lang || "hans";
  const conv = (fn) => ({ ...p, title: fn(p.title), author: fn(p.author), dynasty: fn(p.dynasty), type: fn(p.type), lines: p.lines.map(fn) });
  const simp = from === "hant" && zh.ready() ? conv(zh.t2s) : p;
  const disp = hant() ? (from === "hant" ? p : conv(zh.s2t)) : simp;
  return { disp, simp };
}
const toSimp = (s) => (zh.ready() ? zh.t2s(s) : s);
const toDisp = (s) => (hant() ? zh.s2t(s) : s);          // 界面上显示的诗文
const sameName = (a, b) => toSimp(a) === toSimp(b);

/* ---------------- 诗 → 屏幕 ---------------- */
// 「赋得古原草送别（节选）」→ 主标题 + 小注「节选」
export function splitTitle(t) {
  const m = String(t || "").match(/^(.*?)[（(]([^）)]*)[）)]\s*$/);
  return m && m[1].trim() ? { main: m[1].trim(), sub: m[2].trim() } : { main: String(t || "").trim(), sub: "" };
}
function ovKey(p) { const s = view(p).simp; return "ov:" + store.hash(s.title + "|" + s.author + "|" + s.lines.join("/")); }
function overrides() { return state.poem ? store.get(ovKey(state.poem), {}) : {}; }

function setPoem(p, opts = {}) {
  study.stopSpeak(); setSpeakingUI(false);
  state.dict = null;
  exitRecite(true);
  state.poem = p;
  state.view.hi = opts.hi || "";
  state.view.today = opts.today !== undefined ? !!opts.today : (p.source === "daily" ? p.dailyIndex === todayIndex() : p.source === "textbook" ? p.tbIndex === todayIndex() : false);
  const isTb = p.source === "textbook";
  state.view.badge = isTb ? poems.tbBadge(p) : "";
  state.view.tag = opts.tag || (isTb ? "统编版课本" : "小学必背");
  state.view.veiled = new Set(state.view.veil ? p.lines.map((_, i) => i) : []);
  state.alt = null;
  if (!opts.noHist) histPush(p);
  draw(true);
  if (!opts.keepPanels) { closeSheet(); closeTb(); closeBrowse(); }   // 分类面板内切课本开关时不关面板（keepPanels）
  closePop();
  if (opts.focus !== false && !isMobile()) $("poem").focus({ preventScroll: true });
  if (isMobile()) window.scrollTo({ top: 0, behavior: "smooth" });
}

/* 田字格在窄屏上单格仅 ~39px，点偏了就找不到最近的那格（只在没点中任何字时兜底） */
function nearCell(e) {
  if (state.view.mode !== "g" || state.view.veil || e.clientX === 0 && e.clientY === 0) return null;   // 键盘合成事件没有坐标
  const slack = 10, hit = new DOMPoint(e.clientX, e.clientY);
  let best = null, bd = slack * slack + 1;
  for (const c of $("poemView").querySelectorAll("ruby.c")) {
    const r = c.getBoundingClientRect();
    const dx = Math.max(r.left - hit.x, 0, hit.x - r.right);
    const dy = Math.max(r.top - hit.y, 0, hit.y - r.bottom);
    const d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

function draw(animate = false) {
  const p = state.poem;
  if (!p) return;
  const { disp, simp } = view(p);
  state.disp = disp;
  const o = { textbook: state.settings.textbook, recite: state.settings.recite, overrides: overrides(), hi: toSimp(state.view.hi) };
  // 按简体注音，再换上当前简繁的字形（逐字对齐）
  const pz = state.settings.pingze && study.isJinti(simp.lines);
  state.ann = {
    title: glyphs(annotate([splitTitle(simp.title).main], { ...o, prefix: "t", hi: "" }), [splitTitle(disp.title).main]),
    lines: glyphs(study.decorate(annotate(simp.lines, o), simp.lines, { note: noteFor(p), pingze: pz, dictation: state.dict || state.drill }), disp.lines),
  };
  applyDisplay();
  renderPoem($("poemView"), disp, state.ann, { ...state.view, hi: toDisp(state.view.hi), animate, sub: splitTitle(disp.title).sub, authorKey: simp.author });
  $("poemView").classList.toggle("recite-on", !!state.drill);   // 背诵态：未揭示的挖空字藏拼音（否则拼音泄答案）
  $("cardNote").hidden = true; $("cardNote").innerHTML = "";
  document.title = `${disp.title} · ${disp.author ? disp.author + " · " : ""}吟诗`;
  syncControls();
  drawTip(pz);
  syncStudy();
  drawSide();
  document.dispatchEvent(new CustomEvent("yinshi:drawn"));
}

function glyphs(ann, lines) {
  ann.forEach((cells, i) => {
    const chars = Array.from(lines[i] || "");
    if (chars.length !== cells.length) return;
    cells.forEach((c, j) => { c.ch = chars[j]; });
  });
  return ann;
}

function syncControls() {
  const v = state.view;
  document.querySelectorAll("#modeSeg [data-mode]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.mode === v.mode)));
  $("togPinyin").setAttribute("aria-pressed", String(v.pinyin));
  $("togVeil").setAttribute("aria-pressed", String(v.veil));
  $("dPinyin").setAttribute("aria-pressed", String(v.pinyin));
  $("dVeil").setAttribute("aria-pressed", String(v.veil));
  $("dModeLabel").textContent = MODES[v.mode];
  const f = state.filters;
  document.querySelector("#btnFilter .dot").hidden = !(f.dynasty || f.types.length || f.author);
}

/* ---------------- 阅读方式 ---------------- */
function setMode(m) {
  state.view.mode = m; store.set("mode", m); draw(true);
}
function setPinyin(on) {
  state.view.pinyin = on; store.set("pinyin", on);
  $("poemView").classList.toggle("no-py", !on); syncControls();
}
function setVeil(on) {
  if (on && state.dict) state.dict = null;
  state.view.veil = on;
  state.view.veiled = new Set(on && state.poem ? state.poem.lines.map((_, i) => i) : []);
  draw(false);
  if (on) toast("点一句，显示或遮住");
}

/* ---------------- 搜索弹层（本地诗库） ---------------- */
function openSheet(q = "") {
  const sheet = $("sheet");
  if (sheet.hidden) {
    sheet.hidden = false; $("scrim").hidden = false;
    document.body.classList.add("sheet-open");
  }
  if (q !== undefined) { $("q2").value = q; }
  if (isMobile()) setTimeout(() => $("q2").focus(), 60);
}
function closeSheet() {
  if ($("sheet").hidden) return;
  $("sheet").hidden = true;
  if ($("browse").hidden && $("textbook").hidden) { $("scrim").hidden = true; document.body.classList.remove("sheet-open"); }   // 遮罩可能正被浏览/课本面板用着
}

function hl(text, q) {
  const k = hanOnly(q) || q;
  if (!k) return esc(text);
  const i = String(text).indexOf(k);
  return i < 0 ? esc(text) : esc(text.slice(0, i)) + "<mark>" + esc(k) + "</mark>" + esc(text.slice(i + k.length));
}
function firstLineWith(p, q) {
  const k = hanOnly(q);
  return (k && p.lines.find((l) => hanOnly(l).includes(k))) || p.lines[0] || "";
}

const poemKey = (p) => baseTitle(view(p).simp.title) + "|" + view(p).simp.author;
const itemKey = (p) => { const s = view(p).simp; return s.author + "|" + hanOnly(s.lines.join("")).slice(0, 12); };
function resItem(p, i, q, badge) {
  const d = view(p).disp;
  q = toDisp(q);
  const tb = p.source === "textbook" ? poems.tbBadge(p) : "";
  const bd = badge || tb;
  return `<li class="res-li"><button class="res" type="button" data-i="${i}">
      <span class="res-t">${hl(d.title || "（无题）", q)}${bd ? `<span class="res-badge${tb ? " tb" : ""}">${esc(bd)}</span>` : ""}</span>
      <span class="res-m">${esc(d.author)}${d.dynasty ? " · " + esc(d.dynasty) : ""}</span>
      <span class="res-l">${hl(firstLineWith(d, q), q)}</span>
    </button></li>`;
}
function renderResults() {
  const { q, local, author } = state.search;
  const ol = $("results");
  const au = author && author.list.length ? author : null;
  const items = [];
  const html = [];
  const push = (p, badge, hq = q) => { html.push(resItem(p, items.length, hq, badge)); items.push(p); };
  if (au) {
    // 某位诗人的诗：本地池里先列课本精选，再列其余
    const top = local.slice(0, 6);
    const topKeys = new Set(local.map(poemKey));
    if (top.length) { html.push(`<li class="res-sec">课本精选</li>`); top.forEach((p) => push(p, "")); }
    const name = toDisp(au.name);
    html.push(`<li class="res-sec res-sec-au">${esc(name)}的诗<small>本地诗库 ${au.list.length} 首</small></li>`);
    au.list.filter((p) => !topKeys.has(poemKey(p))).forEach((p) => push(p, "", ""));
  } else {
    local.forEach((p) => push(p, ""));
  }
  if (!items.length) { ol.innerHTML = q ? "" : `<li class="res-empty">输入诗名、诗句或诗人，搜${libName()}（${libSize()} 首）</li>`; ol._items = []; return; }
  ol.innerHTML = html.join("");
  ol._items = items;
}

function setStatus(html) { $("sheetStatus").innerHTML = html; }

let liveTimer;
function liveSearch(q) {
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => {
    state.search = { q, local: poems.search(q), author: null };
    renderResults();
    if (!q) setStatus("");
    else setStatus(state.search.local.length ? `本地诗库里找到 ${state.search.local.length} 首，点一首读` : "本地诗库里没有找到，换个说法试试");
  }, 220);
}

function fullSearch(q) {
  q = String(q || "").trim();
  clearTimeout(liveTimer);
  if (!q) return;
  openSheet(isMobile() ? q : undefined);
  const k = toSimp(hanOnly(q));
  // 2–4 个字、像人名：同时按诗人列出，有就单列一节「某某的诗」
  const asAuthor = Array.from(k).length >= 2 && Array.from(k).length <= 4 && k === toSimp(q.replace(/\s+/g, ""));
  const list = poems.search(q);
  const auList = asAuthor ? poems.authorPoems(k) : [];
  state.search = { q, local: list, author: auList.length ? { name: k, list: auList } : null };
  renderResults();
  const n = new Set([...list, ...auList].map(itemKey)).size;
  if (n) setStatus(auList.length ? `${esc(toDisp(k))}的诗 ${auList.length} 首 · 点一首读` : `找到 ${n} 首，点一首读`);
  else setStatus(`没有找到「${esc(q)}」，换个说法试试`);
}

// 「更多某位的诗」：打开搜索层，列出这位诗人的本地诗
function authorSearch(name) {
  closePop();
  $("q").value = toDisp(name); $("q2").value = toDisp(name);
  openSheet(toDisp(name));
  fullSearch(toDisp(name));
}

/* ---------------- 随机 / 飞花令（本地） ---------------- */
let busy = false;
function doRandom() {
  if (busy) return;
  busy = true;
  const f = state.filters;
  setBusy(true);
  try {
    const p = poems.random({ dynasty: f.dynasty, type: f.types, author: f.author });
    if (!p) { toast(f.author && !f.dynasty && !f.types.length ? `本地诗库里没有「${toDisp(f.author)}」的诗` : "这个条件下没有找到诗，换个条件试试"); return; }
    setPoem(p);
  } finally { busy = false; setBusy(false); }
}

/* 诗历史：p / [ 退回上一首（误触随机、点开搜索结果后都能回去）。只存本会话，不进存储 */
const poemHist = [];
function histPush(p) {
  if (!p) return;
  if (poemHist.length && poemHist[poemHist.length - 1] === p) return;   // 相邻去重（重开同一首不堆栈）
  poemHist.push(p);
  if (poemHist.length > 50) poemHist.shift();
}
function prevPoem() {
  while (poemHist.length && poemHist[poemHist.length - 1] === state.poem) poemHist.pop();   // 栈顶的当前诗不算目标
  const prev = poemHist.pop();
  if (!prev) { toast("没有上一首了"); return; }
  setPoem(prev, { noHist: true });
}

function doFeihua(ch) {
  ch = Array.from(ch || "").find((c) => HAN.test(c));
  if (!ch) { toast("请输入一个汉字"); return; }
  closePop();
  if (busy) return;
  busy = true; setBusy(true);
  store.set("fh", ch);
  try {
    const p = poems.feihuaRandom(toSimp(ch));   // 池由版本定：儿童版恒课本 107 首，成人版全库
    if (!p) { toast(`诗库里没找到含「${toDisp(ch)}」的诗`); return; }
    setPoem(p, { hi: ch });
  } finally { busy = false; setBusy(false); }
}

function setBusy(on) {
  ["btnRandom", "btnFeihua", "dRandom", "dFeihua", "btnFilterGo"].forEach((id) => { $(id).disabled = on; });
  $("poem").setAttribute("aria-busy", String(on));
}

/* ---------------- 浮层 ---------------- */
let popAnchor = null;
function openPop(html, anchor, { sheetOnMobile = false, cls = "" } = {}) {
  const pop = $("pop");
  pop.innerHTML = html; pop.hidden = false; pop.className = "pop " + cls;
  popAnchor = anchor;
  if (anchor) anchor.setAttribute("aria-expanded", "true");
  if (sheetOnMobile && isMobile()) { pop.classList.add("as-sheet"); pop.style.left = ""; pop.style.top = ""; return pop; }
  const r = anchor.getBoundingClientRect();
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  let left = r.left + r.width / 2 - pw / 2;
  left = Math.max(12, Math.min(left, window.innerWidth - pw - 12));
  let top = r.bottom + 8;
  if (top + ph > window.innerHeight - 12 - (isMobile() ? 62 : 0)) top = Math.max(12, r.top - ph - 8);
  pop.style.left = left + "px"; pop.style.top = top + "px";
  return pop;
}
function closePop() {
  const pop = $("pop");
  if (pop.hidden) return;
  pop.hidden = true; pop.innerHTML = "";
  if (popAnchor) { popAnchor.setAttribute("aria-expanded", "false"); popAnchor.classList.remove("on"); }
  popAnchor = null;
}

function findCell(key) {
  const all = [...state.ann.title, ...state.ann.lines].flat();
  return all.find((c) => c.key === key);
}

function charPop(el) {
  const cell = findCell(el.dataset.k);
  if (!cell) return;
  if (cell.blank) { dictPop(el, cell); return; }
  if (popAnchor === el) { closePop(); return; }
  closePop();
  el.classList.add("on");
  const opts = optionsFor(cell);
  const setName = { textbook: "课本读音修正", recite: "吟诵旧读" };
  const note = cell.ov ? `已自定义（默认 ${esc(cell.auto)}），本诗会记住。`
    : cell.fix ? `${setName[cell.fix.set]}：${esc(cell.fix.note)}`
    : opts.length > 1 ? "多音字，按上下文自动选了一个读音。" : "";
  const n = noteFor(state.poem);
  const gloss = el.dataset.ci && n && n.ci && n.ci[el.dataset.ci];
  const pop = openPop(`
    ${gloss ? `<div class="gloss"><b>${esc(toDisp(el.dataset.ci))}</b><span>${esc(toDisp(gloss))}</span></div>` : ""}
    <h3><b>${esc(cell.ch)}</b><span>选择读音</span></h3>
    <div class="opts">${opts.map((p) => `<button class="opt" type="button" data-py="${esc(p)}" aria-pressed="${p === cell.py}">${esc(p)}</button>`).join("")}</div>
    ${note ? `<p class="pop-note">${note}</p>` : ""}
    <form class="pop-row" data-custom>
      <input type="text" placeholder="其他读音，如 xia2" aria-label="自定义读音" autocomplete="off" autocapitalize="off" spellcheck="false">
      <button class="btn solid" type="submit">确定</button>
    </form>
    ${cell.ov ? `<div class="pop-row"><button class="btn text" type="button" data-reset>恢复默认读音</button></div>` : ""}
  `, el, { cls: "pop-char" });
  pop.dataset.k = cell.key;
  const cur = pop.querySelector('.opt[aria-pressed="true"]') || pop.querySelector(".opt");
  if (cur) cur.focus({ preventScroll: true });
}

function setReading(key, py) {
  const cell = findCell(key);
  if (!cell) return;
  const all = overrides();
  if (!py || py === cell.auto) delete all[key]; else all[key] = py;
  store.set(ovKey(state.poem), all);
  closePop();
  draw(false);
  const el = document.querySelector(`ruby.c[data-k="${key}"]`);
  if (el) el.focus({ preventScroll: true });
  toast(!py || py === cell.auto ? `已恢复「${cell.ch}」默认读音` : `「${cell.ch}」改读 ${py}，本诗会记住`);
}

function authorPop(el) {
  if (popAnchor === el) { closePop(); return; }
  closePop();
  const name = el.dataset.author, d = toDisp(name);
  openPop(`
    <h3><b class="pop-au">${esc(d)}</b></h3>
    <div class="pop-col">
      <button class="btn solid" type="button" data-author-more="${esc(name)}">更多 ${esc(d)} 的诗</button>
      <button class="btn ghost" type="button" data-author-rand="${esc(name)}">随机一首 ${esc(d)} 的诗</button>
    </div>
  `, el, { cls: "pop-author" });
}

function feihuaPop(anchor) {
  if (popAnchor === anchor) { closePop(); return; }
  closePop();
  const last = store.get("fh", "");
  const pop = openPop(`
    <h3><span>飞花令 · 出一个字，找一首含它的诗</span></h3>
    <form class="pop-row" data-fh>
      <input class="fh-input" type="text" maxlength="2" value="${esc(last)}" aria-label="飞花令用字" autocomplete="off">
      <button class="btn zhu" type="submit">寻诗</button>
    </form>
    <div class="fh-sugg">${"春花月风山水云雪酒秋".split("").map((c) => `<button type="button" data-fh-ch="${c}">${c}</button>`).join("")}</div>
  `, anchor, { sheetOnMobile: true, cls: "pop-fh" });
  const inp = pop.querySelector("input");
  inp.focus(); inp.select();
}

function settingsPop(anchor) {
  if (popAnchor === anchor) { closePop(); return; }
  closePop();
  const n = Object.keys(overrides()).length;
  const cur = fonts.current();
  const segBtn = (attr, v, label, on, title = "") => `<button type="button" role="radio" ${attr}="${v}" aria-checked="${on}"${title ? ` title="${esc(title)}" aria-label="${esc(title)}"` : ""}>${label}</button>`;
  openPop(`
    <h3><span>设置</span></h3>
    <div class="set">
      <div class="set-row">
        <b>版本</b>
        <div class="seg seg-sm" role="radiogroup" aria-label="版本">
          ${segBtn("data-edition-k", "kids", "儿童版", state.edition === "kids")}${segBtn("data-edition-k", "adult", "成人版", state.edition !== "kids")}
        </div>
        <small>儿童版：课本 107 首，朗读跟读、背诵、默写；成人版：全库与飞花令、收藏等</small>
      </div>
      <div class="set-row">
        <b>字体</b>
        <div class="font-grid" role="radiogroup" aria-label="诗文字体">
          ${Object.entries(fonts.FONTS).map(([k, f]) => `<button type="button" role="radio" data-font="${k}" aria-checked="${k === cur}" title="${esc(f.note)}" aria-label="${esc(f.name + "（" + f.note + "）")}"><span class="fn">${esc(f.name)}</span><span class="fs">${esc(f.note)}</span></button>`).join("")}
        </div>
        <small>诗文所用字体，导出图片和打印也用它；只下载选中的那一种</small>
      </div>
      <div class="set-row">
        <b>纸面</b>
        <div class="theme-grid" role="radiogroup" aria-label="纸面主题">
          ${Object.entries(themes.THEMES).map(([k, t]) => `<button type="button" role="radio" data-theme-k="${k}" aria-checked="${k === themes.current()}" aria-label="${esc(t.name)}">${esc(t.name)}</button>`).join("")}
        </div>
        <div class="theme-custom" id="themeCustom" ${themes.current() === "custom" ? "" : "hidden"}>
          <span>遮罩</span><input type="range" min="0.1" max="0.9" step="0.05" value="${themes.veil()}" data-bg-veil aria-label="背景遮罩浓淡">
          <button class="btn text" type="button" data-bg-pick>换图</button><button class="btn text" type="button" data-bg-remove>移除</button>
        </div>
        <input type="file" accept="image/*" id="bgFile" hidden>
        <small>自定义背景的图片只存在这台设备的浏览器里，不会上传</small>
      </div>
      ${Object.entries({ size: "字号", py: "拼音", lh: "行距" }).map(([k, label]) => `<div class="set-row">
        <b>${label}</b>
        <div class="seg seg-sm" role="radiogroup" aria-label="${label}">
          ${Object.entries(DISPLAY[k]).map(([v, [name]]) => segBtn(`data-disp-${k}`, v, name, state.display[k] === v)).join("")}
        </div>
      </div>`).join("")}
      <div class="set-row">
        <b>简繁</b>
        <div class="seg seg-sm" role="radiogroup" aria-label="简体或繁体">
          ${Object.entries(LANGS).map(([k, [name]]) => segBtn("data-lang", k, name, state.lang === k)).join("")}
        </div>
      </div>
      <div class="set-row">
        <b>竖排方向</b>
        <div class="seg seg-sm" role="radiogroup" aria-label="竖排方向">
          ${segBtn("data-vdir", "rl", "从右到左", state.view.vdir === "rl")}${segBtn("data-vdir", "lr", "从左到右", state.view.vdir === "lr")}
        </div>
        <small>竖排时生效；在横排、田字格下点它会切到竖排</small>
      </div>
      <button class="btn text set-reset" type="button" data-reset-display>恢复默认</button>
      <p class="set-sub" data-need="adult">今日一诗</p>
      <label data-need="adult"><b>仅课本诗词</b><input type="checkbox" data-set="tbDaily" ${state.settings.tbDaily ? "checked" : ""}><small>打开后今日一诗从统编版课本的 ${poems.tbAll().length} 首里轮换；节日节气优先不变</small></label>
      <p class="set-sub">读音</p>
      <label><b>课本读音修正</b><input type="checkbox" data-set="textbook" ${state.settings.textbook ? "checked" : ""}><small>按统编版课本通行读音，如 朝 zhāo、还 huán</small></label>
      <label data-need="adult"><b>吟诵旧读</b><input type="checkbox" data-set="recite" ${state.settings.recite ? "checked" : ""}><small>叶音、旧读，如 斜 xiá、衰 cuī；课本已不采用</small></label>
      <label data-need="adult"><b>平仄标注</b><input type="checkbox" data-set="pingze" ${state.settings.pingze ? "checked" : ""}><small>参考：只标五七言绝句、律诗；按普通话声调，常见入声字算仄</small></label>
      ${n ? `<button class="btn text" type="button" data-clear-ov>清除本诗的 ${n} 处自定义读音</button>` : ""}
    </div>
  `, anchor, { sheetOnMobile: true, cls: "pop-set" });
  fonts.loadPreviews();
}

function setFont(k) {
  fonts.choose(k);
  document.querySelectorAll("#pop [data-font]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.font === k)));
  if (state.poem) fit($("poemView"), state.view.mode);
  fonts.ready(state.poem ? state.poem.title + state.poem.lines.join("") : "").then(() => state.poem && fit($("poemView"), state.view.mode));
}
function syncDisplayButtons() {
  ["size", "py", "lh"].forEach((k) => document.querySelectorAll(`#pop [data-disp-${k}]`).forEach((b) =>
    b.setAttribute("aria-checked", String(b.getAttribute("data-disp-" + k) === state.display[k]))));
  document.querySelectorAll("#pop [data-vdir]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.vdir === state.view.vdir)));
  document.querySelectorAll("#pop [data-font]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.font === fonts.current())));
}
const DISP_LABEL = { size: "字号", py: "拼音", lh: "行距" };
function setDisplay(k, v) {
  if (!DISPLAY[k] || !DISPLAY[k][v]) return;
  state.display[k] = v; store.set("display", state.display);
  syncDisplayButtons();
  if (state.poem) { applyDisplay(); fit($("poemView"), state.view.mode); }
  previewBehindSheet();
  toast(`${DISP_LABEL[k]}：${DISPLAY[k][v][0]}`, 1200);
}
// 手机上设置是底部面板，会挡住诗文：改完把诗笺滚到面板上方，让人看得到变化
function previewBehindSheet() {
  const pop = $("pop");
  if (pop.hidden || !pop.classList.contains("as-sheet")) return;
  const body = document.querySelector("#poemView .poem-body");
  if (!body) return;
  const free = pop.getBoundingClientRect().top;
  const r = body.getBoundingClientRect();
  const want = Math.max(8, Math.min(free - Math.min(r.height, free - 16) - 8, 60));
  window.scrollBy({ top: r.top - want, behavior: "smooth" });
}
function resetDisplay() {
  state.display = { ...DISPLAY_DEFAULT }; store.del("display");
  state.view.vdir = "rl"; store.del("vdir");
  if (fonts.current() !== fonts.DEFAULT) setFont(fonts.DEFAULT);
  syncDisplayButtons();
  draw(false);
  toast("已恢复默认字体与大小");
}
function setVdir(d) {
  state.view.vdir = d === "lr" ? "lr" : "rl"; store.set("vdir", state.view.vdir);
  document.querySelectorAll("#pop [data-vdir]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.vdir === state.view.vdir)));
  const label = state.view.vdir === "lr" ? "从左到右" : "从右到左";
  if (state.view.mode !== "v") { state.view.mode = "v"; store.set("mode", "v"); toast(`已切到竖排 · ${label}`, 1600); }
  else toast(`竖排${label}`, 1200);
  draw(false);
  previewBehindSheet();
}

async function setTheme(k) {
  const ok = await themes.choose(k);
  if (!ok && k === "custom") { $("bgFile").click(); return; }
  syncThemeButtons();
  toast(`纸面：${themes.THEMES[k].name}`, 1200);
}
function syncThemeButtons() {
  const cur = themes.current();
  document.querySelectorAll("#pop [data-theme-k]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.themeK === cur)));
  const c = document.getElementById("themeCustom"); if (c) c.hidden = cur !== "custom";
}

async function setLang(l) {
  if (!LANGS[l]) return;
  if (l === "hant" && !zh.ready()) {
    toast("正在载入繁体字表…", 1600);
    try { await zh.load(); } catch (e) { toast("繁体字表没有载入"); return; }
  }
  state.lang = l; store.set("lang", l);
  document.documentElement.lang = LANGS[l][1];
  document.querySelectorAll("#pop [data-lang]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.lang === l)));
  if (state.poem) draw(false);
  if (!$("sheet").hidden) renderResults();
  if (!$("browse").hidden) renderBrowse();
  if (!$("textbook").hidden) renderTb();
  previewBehindSheet();
  toast(l === "hant" ? "已切换为繁体" : "已切换为简体", 1200);
}

/* ---------------- 筛选抽屉（本地池的朝代 / 体裁 / 诗人） ---------------- */
function renderChips(el, list, isOn, attr) {
  el.innerHTML = list.map((n) => `<button class="chip" type="button" ${attr}="${esc(n)}" aria-pressed="${isOn(n)}">${esc(toDisp(n))}</button>`).join("");
}
function drawChips() {
  renderChips($("chipsDyn"), poems.dynasties(), (n) => state.filters.dynasty === n, "data-dyn");
  renderChips($("chipsType"), poems.types(), (n) => state.filters.types.includes(n), "data-type");
}
function toggleDrawer(force) {
  const d = $("drawer");
  const open = force !== undefined ? force : d.hidden;
  d.hidden = !open;
  $("btnFilter").setAttribute("aria-expanded", String(open));
  if (open) { $("fAuthor").value = toDisp(state.filters.author); drawPoets(); drawChips();
    $("drawerNote").textContent = `${libName()}共 ${libSize()} 首。选好后点「按条件随机一首」，顶栏的「随机」也会沿用这些条件。`; }
}
function drawPoets() {
  const cur = state.filters.author;
  $("chipsPoet").innerHTML = poems.COMMON_POETS.map((n) => `<button class="chip chip-sm" type="button" data-poet="${esc(n)}" aria-pressed="${n === cur}">${esc(toDisp(n))}</button>`).join("");
  $("poetList").innerHTML = poems.COMMON_POETS.map((n) => `<option value="${esc(toDisp(n))}"></option>`).join("");
}
function setPoetFilter(v) {
  state.filters.author = toSimp(String(v || "").trim());
  saveFilters();
  $("chipsPoet").querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.poet === state.filters.author)));
}
function saveFilters() { store.set("filters", state.filters); syncControls(); }

/* ---------------- 学习：朗读 · 默写 · 收藏 · 背诵打卡 · 平仄提示 ---------------- */
/* 收藏/背诵记录键：作者|正文前 12 字。旧键「标题|作者」剥副题后撞车（悯农×2、绝句×2、
   隋宫×2、无题二首、送别×2…），boot 时用 migrateStoreKeys() 从记录自带的诗信息重算。 */
const pkey = (p) => { const s = view(p).simp; return s.author + "|" + hanOnly(s.lines.join("")).slice(0, 12); };
function migrateStoreKeys() {
  const newKey = (rec) => {
    const p = rec && rec.p;
    if (!p || !p.lines) return null;
    const s = view(p).simp;
    return s.author + "|" + hanOnly(s.lines.join("")).slice(0, 12);
  };
  const merge = (raw, keepOld) => {
    const out = {};
    for (const [k, rec] of Object.entries(raw || {})) {
      const nk = newKey(rec) || k;          // 没有诗信息的旧记录：原键保留，不丢数据
      const cur = out[nk];
      if (!cur) { out[nk] = rec; continue; }
      out[nk] = keepOld(cur, rec) ? cur : rec;   // 键撞车（同一文本）保留较完整/较新的一条
    }
    return out;
  };
  const fav = store.get("fav", {});
  const fav2 = merge(fav, (a, b) => (a.at || 0) >= (b.at || 0));
  if (JSON.stringify(fav2) !== JSON.stringify(fav)) store.set("fav", fav2);
  const rec = store.get("recite", {});
  const rec2 = merge(rec, (a, b) => (a.log || []).length >= (b.log || []).length);
  if (JSON.stringify(rec2) !== JSON.stringify(rec)) store.set("recite", rec2);
}
function drawTip(pz = null) {
  if (pz === null) pz = state.poem ? (state.settings.pingze && study.isJinti(view(state.poem).simp.lines)) : false;
  const tip = $("cardTip");
  const parts = [];
  if (state.settings.pingze) {
    parts.push(pz ? `<span class="pz-legend"><i class="pz pz-p">—</i>平 <i class="pz pz-z">|</i>仄 <i class="pz pz-r">|</i>入声（按仄）<small>参考</small></span>`
      : `<span class="muted">平仄只标五七言绝句、律诗</span>`);
  }
  if (state.dict) {
    const total = state.dict.blanks.size, done = Object.keys(state.dict.answers).length;
    const ok = Object.entries(state.dict.answers).filter(([k, v]) => (findCell(k) || {}).ch === v).length;
    parts.push(done < total ? `<span>默写：点空格填字（${done} / ${total}）</span><button class="btn text" type="button" data-dict-end>结束默写</button>`
      : `<span class="dict-score">默写完成：答对 <b>${ok}</b> / ${total}</span><button class="btn ghost" type="button" data-dict-again>再来一次</button><button class="btn text" type="button" data-dict-end>看原诗</button>`);
  }
  if (state.drill) {
    const d = state.drill, total = d.total, done = d.cur, loop = d.level === 1;
    const LV = ["", "跟背", "挖 1 字", "挖 2 字", "半句", "全遮"];
    const tipTxt = ["", "听一句跟背一句", "听到停就说出虚线框的字", "听到停就说出虚线框的字", "听到停，背出虚线框里的半句", "整句背出来，再听原音对答案"][d.level] || "";
    const seg = `<span class="drill-lv">${[1, 2, 3, 4, 5].map((lv) => `<button class="btn text${lv === d.level ? " cur" : ""}" type="button" data-drill-lv="${lv}">${LV[lv]}</button>`).join("")}</span>`;
    const unit = loop ? "句" : "个字";
    const doneScore = loop ? `共 ${total} 句` : `共 ${d.blanks.size} 个字`;
    parts.push(done < total
      ? `<span>背诵（${LV[d.level]}）：${tipTxt}${done ? `（${done} / ${total}）` : ""}</span>${seg}${loop ? `<button class="btn text" type="button" data-drill-replay ${d.waiting ? "" : "disabled"}>重听这句</button>` : ""}<button class="btn solid" type="button" data-drill-next ${d.waiting ? "" : "disabled"}>我说对了，${loop ? "下一句" : "继续"}</button><button class="btn text" type="button" data-drill-end>退出背诵</button>`
      : `<span class="dict-score">背完了，真棒！${doneScore}</span>${seg}<button class="btn ghost" type="button" data-drill-again>再背一遍</button><button class="btn text" type="button" data-drill-end>看原诗</button>`);
  }
  tip.innerHTML = parts.join("");
  tip.hidden = !parts.length;
}
function syncStudy() {
  const p = state.poem; if (!p) return;
  const k = pkey(p);
  const fav = !!study.favs()[k];
  $("btnFav").setAttribute("aria-pressed", String(fav));
  $("btnFav").querySelector("span").textContent = fav ? "已收藏" : "收藏";
  const rs = study.reciteState(k);
  const rb = $("btnRecited");
  rb.dataset.state = rs.state;
  rb.setAttribute("aria-pressed", String(rs.state !== "new"));
  rb.querySelector("span").textContent = { new: "背会了", due: "复习打卡", wait: `已背 · ${rs.r ? rs.r.next.slice(5).replace("-", "/") : ""} 复习`, done: "已掌握" }[rs.state];
  $("btnDictate").setAttribute("aria-pressed", String(!!state.dict));
  $("btnRecite").setAttribute("aria-pressed", String(!!state.drill));
  drawDue();
}
function drawDue() {
  const due = study.dueList();
  const chip = $("dueChip");
  chip.hidden = !due.length;
  chip.textContent = `今天有 ${due.length} 首诗该复习了`;
}
function toggleDictation() {
  if (!state.poem) return;
  closePop();
  exitRecite(true);
  if (state.dict) { state.dict = null; draw(false); return; }
  if (state.view.veil) { state.view.veil = false; state.view.veiled = new Set(); }
  state.dict = study.makeDictation(state.ann.lines);
  draw(false);
  toast("点空格填字，可以选也可以自己写", 2200);
}
/* ---------------- 背诵练习环（字暂停）：听停自报，T1 spike A 形态进主站 ---------------- */
let drillEngine = null;
let drillRunId = 0;                     // startRecite 重入令牌：每次开新链自增，旧链 async 恢复后比对过期即弃
function exitRecite(silent = false) {
  if (drillEngine) { drillEngine.stop(); drillEngine = null; }
  document.querySelectorAll("#poemView ruby.say, #poemView .mc.say").forEach((r) => r.classList.remove("say"));   // 背诵逐字高亮残留清场
  if (!state.drill) return;
  state.drill = null;
  document.querySelectorAll("#poemView ruby.c.ask").forEach((el) => el.classList.remove("ask"));
  if (!silent) draw(false);
}
async function toggleRecite(level) {
  if (!state.poem) return;
  if (state.drill || drillEngine) {
    exitRecite();
    if (!level) return;                // 无参点击=toggle 退出；带 level=切难度重开
  }
  return startRecite(level);
}
async function startRecite(level) {
  if (!state.poem) return;
  level = level || state.drillLevel || 1;
  state.drillLevel = level;
  closePop();
  if (state.dict) state.dict = null;
  if (state.view.veil) { state.view.veil = false; state.view.veiled = new Set(); }
  const p = state.poem;
  const rid = ++drillRunId;             // 重入令牌：切档/切诗会开新链，旧链 async 恢复后凭 rid 过期退出
  const ref = audioRef(p);
  if (!ref) { toast("这首没有真人音频，背不了"); return; }
  const s = view(p).simp;
  const plan = study.makeRecite(state.ann.lines, level);   // 挖空+停点同源规划（makeRecite 一处出双口径）
  const stops = plan.stops;
  if (!stops.length) { toast("这首诗太短，挖不了字"); return; }
  drillStopsCache = stops;
  const th = await study.thashOf(s);
  if (state.poem !== p || rid !== drillRunId) return;   // 等指纹期间切了诗/切了档：放弃
  state.drill = { ...plan, total: stops.length, cur: 0, waiting: false };
  draw(false);                          // 空框渲染（decorate 吃 state.drill）
  const engine = await study.startReciteDrill(s, {
    src: `${ref}.mp3`, metaUrl: `${ref}.json`, thash: th, stops,
    rows: s.lines, onChar: speakCells,       // 播放段逐字高亮（同朗读 .say 通道）
    onAsk: (st, i) => {
      if (!state.drill) return;
      state.drill.cur = i - 1;
      state.drill.waiting = true;
      speakCells(-1);                        // 播放段收尾：清逐字高亮，让位给 ask 组红框
      document.querySelectorAll("#poemView ruby.c.ask").forEach((el) => el.classList.remove("ask"));
      st.keys.forEach((k) => {          // 组高亮：半句/全遮整段闪红框
        const el = document.querySelector(`#poemView ruby.c[data-k="${k}"]`);
        if (el) el.classList.add("ask");
      });
      drawTip();                     // 刷新状态条（点亮「我说对了，继续」；无参=平仄图例内部重算）
    },
    onDone: () => {
      if (!state.drill) return;
      state.drill.cur = state.drill.total;
      speakCells(-1);
      document.querySelectorAll("#poemView ruby.c.ask").forEach((el) => el.classList.remove("ask"));
      drawTip();
      toast("全背完了，真棒！", 2200);
    },
    onFail: (msg) => { exitRecite(); toast(`这首暂时背不了：${msg}`, 2400); },
  });
  if (rid !== drillRunId || !engine || !state.drill) { if (engine) engine.stop(); return; }   // 已被新链取代：丢弃旧引擎
  drillEngine = engine;
  syncStudy();
  engine.advance();
}
function drillNext() {
  const eng = drillEngine;
  if (!eng || !state.drill || !state.drill.waiting) return;
  state.drill.waiting = false;
  const i = state.drill.cur;
  const st = drillStopAt(i);
  if (st) st.keys.forEach((k, j) => { state.drill.answers[k] = st.chs[j]; });   // 自报后组揭示（decorate → ans → ok 绿；句循环 blanks 空无渲染效果）
  document.querySelectorAll("#poemView ruby.c.ask").forEach((el) => el.classList.remove("ask"));
  state.drill.cur = i + 1;
  draw(false);
  eng.advance();
}
function drillReplay() {          // 句循环「重听这句」不限次：重放当前句，播完再停等跟背
  const eng = drillEngine;
  if (!eng || !state.drill || !state.drill.waiting) return;
  state.drill.waiting = false;
  document.querySelectorAll("#poemView ruby.c.ask").forEach((el) => el.classList.remove("ask"));
  drawTip();
  eng.redo();
}
let drillStopsCache = [];
function drillStopAt(i) { return drillStopsCache[i] || null; }
function dictPop(el, cell) {
  if (popAnchor === el) { closePop(); return; }
  closePop();
  el.classList.add("on");
  const pool = poems.dailyAll().map((d) => d.lines.join("")).join("") + state.poem.lines.join("");
  const ch = study.choicesFor(cell.ch, view({ ...state.poem, lines: [pool], title: "", author: "", dynasty: "", type: "" }).disp.lines[0]);
  const pop = openPop(`
    <h3><span>这里是什么字？</span><small class="py">${esc(cell.py)}</small></h3>
    <div class="opts dict-opts">${ch.map((c) => `<button class="dopt" type="button" data-dict-pick="${esc(c)}">${esc(toDisp(c))}</button>`).join("")}</div>
    <form class="pop-row" data-dict-type><input type="text" maxlength="2" placeholder="自己写" aria-label="自己写这个字" autocomplete="off"><button class="btn solid" type="submit">填</button></form>
  `, el, { cls: "pop-char" });
  pop.dataset.k = cell.key;
}
function dictAnswer(key, ch) {
  if (!state.dict) return;
  const c = Array.from(toSimp(ch || "")).find((x) => HAN.test(x));
  if (!c) { toast("请写一个汉字"); return; }
  state.dict.answers[key] = c;
  closePop(); draw(false);
  const total = state.dict.blanks.size, done = Object.keys(state.dict.answers).length;
  if (done >= total) {
    const ok = Object.entries(state.dict.answers).filter(([k, v]) => (findCell(k) || {}).ch === v).length;
    toast(ok === total ? `全对！${ok} / ${total}` : `答对 ${ok} / ${total}，红色的是写错的`, 2600);
  }
}
function setSpeakingUI(on) {
  const b = $("btnRead"); if (!b) return;
  b.setAttribute("aria-pressed", String(on));
  b.querySelector("span").textContent = on ? "停止" : "朗读";
  if (!on) document.querySelectorAll("#poemView ruby.say, #poemView .mc.say").forEach((r) => r.classList.remove("say"));
}
function speakCells(li, ci) {
  document.querySelectorAll("#poemView ruby.say, #poemView .mc.say").forEach((r) => r.classList.remove("say"));
  const el = li === -9
    ? document.querySelector(`#poemView .poem-head [data-hi="${ci}"]`)   // 头部行：标题 ruby / 朝代作者 span.mc，data-hi=头部段全局序
    : (li < 0 ? null : document.querySelector(`#poemView ruby.c[data-k="${li}:${ci}"]`));
  if (el) el.classList.add("say");
}
function readPop(anchor) {
  if (popAnchor === anchor) { closePop(); return; }   // 已开着再双击=关闭（双击的两下 click 在 toggle 下自行抵消）
  closePop();
  const d = state.disp || state.poem;
  const p = state.poem;
  const voiceLabel = audioRef(p) ? "鲍师傅 · 朗读音频" : (study.voiceName() || "系统语音");
  const pop = openPop(`
    <h3><span>朗读</span><small>${esc(voiceLabel)}</small></h3>
    <div class="read-row"><button class="btn solid" type="button" data-read-all>▶ 整首</button>
      <label class="read-loop"><input type="checkbox" data-read-loop ${store.get("readLoop", false) ? "checked" : ""}> 单句循环</label></div>
    <ol class="read-lines">${d.lines.map((l, i) => `<li><button type="button" data-read-line="${i}">▶ ${esc(l)}</button></li>`).join("")}</ol>
    <label class="read-rate"><span>语速</span><input type="range" min="0.5" max="1.5" step="0.1" value="${state.rate}" data-read-rate aria-label="语速"><b id="rateVal">${state.rate.toFixed(1)}</b></label>
  `, anchor, { sheetOnMobile: true, cls: "pop-read" });
  // 音频清单还没到就点了朗读：标签先按系统语音写，清单到了按真实情况改口
  const small = pop.querySelector("h3 small");
  if (small) tbAudioP.then(() => { if (small.isConnected) small.textContent = audioRef(p) ? "鲍师傅 · 朗读音频" : (study.voiceName() || "系统语音"); });
}
/* 内置朗读音频（鲍师傅，Fish Audio 合成）：tb-NNN=课本池、c-NNN=经典选本池、d-NNN=今日池独有诗。
   manifest 声明各池有音频的下标；判定链 tbIndexOf 共享 → classic → daily 独有，皆无则回退系统语音 */
let TB_AUDIO = new Set(), C_AUDIO = new Set(), D_AUDIO = new Set();
const tbAudioP = fetch("data/audio-manifest.json").then((r) => (r.ok ? r.json() : {})).then((d) => {
  TB_AUDIO = new Set(d.have || d.tb || []);
  C_AUDIO = new Set(d.classic || []);
  D_AUDIO = new Set(d.daily || []);
  return TB_AUDIO;
}).catch(() => (TB_AUDIO = new Set()));
const audioSlug = (pre, i) => `audio/${pre}-${String(i).padStart(3, "0")}`;

/** 当前诗可用的真人音频引用（"audio/xxx-NNN"），无则 null */
function audioRef(p) {
  const tbi = poems.tbIndexOf(p);
  if (tbi >= 0 && TB_AUDIO.has(tbi)) return audioSlug("tb", tbi);
  if (p && p.source === "classic" && C_AUDIO.has(p.classicIndex)) return audioSlug("c", p.classicIndex);
  if (p && p.source === "daily" && D_AUDIO.has(p.dailyIndex)) return audioSlug("d", p.dailyIndex);
  return null;
}

async function speak(which) {
  exitRecite(true);                     // 背诵与朗读互斥：点朗读=退出背诵（stopSpeak 已杀引擎会话）
  const s = view(state.poem).simp;
  // 头部行（li=-9）两分支都带上：对轨朗读要靠它算 marks 里头部段的长度（否则单行朗读起点错位）；
  // 系统语音单行朗读时滤掉它（系统语音的整首朗读读标题是原站行为，保留）。
  const head = { text: `${s.title}，${s.dynasty ? s.dynasty + "，" : ""}${s.author}。`, li: -9 };
  const body = s.lines.map((t, li) => ({ text: t, li }));
  const lines = which === "all" ? [head, ...body] : [head, body[which]];
  const loop = which !== "all" && store.get("readLoop", false);
  setSpeakingUI(true);
  if (isMobile()) closePop();
  const p = state.poem;
  const onChar = speakCells;   // li=-9（头部行）由 speakCells 内部按 data-hi 寻址逐字亮
  const ref = audioRef(p);
  if (ref) {
    const th = await study.thashOf(s);   // 音频指纹：sidecar 对不上（错绑/异文）时回退系统语音
    study.speakLinesAudio(lines, { src: `${ref}.mp3`, metaUrl: `${ref}.json`, thash: th, rows: s.lines, which, rate: state.rate, loop, onChar, onEnd: () => setSpeakingUI(false) });
    return;
  }
  study.speakLines(which === "all" ? lines : body.slice(which, which + 1), { rate: state.rate, loop, onChar, onEnd: () => setSpeakingUI(false) });
}

/* ---------------- 打印 / 导出选项 ---------------- */
const PRINT_DEFAULT = { py: true, yi: false, ci: false, shang: false, big: false };
const printOpts = () => Object.assign({}, PRINT_DEFAULT, store.get("printOpts", {}));
function printPop(anchor) {
  if (popAnchor === anchor) { closePop(); return; }
  closePop();
  const o = printOpts(), n = noteFor(state.poem);
  const box = (k, label, dis) => `<label class="pchk${dis ? " dis" : ""}"><input type="checkbox" data-popt="${k}" ${o[k] && !dis ? "checked" : ""} ${dis ? "disabled" : ""}> ${label}</label>`;
  openPop(`
    <h3><span>打印 / 导出</span></h3>
    <div class="pchks">${box("py", "拼音")}${box("big", "大字")}${box("yi", "译文", !(n && n.yi))}${box("ci", "注释", !(n && n.ci))}${box("shang", "赏析", !(n && (n.qing || n.bei)))}</div>
    <p class="pop-note">译文、注释、赏析只有收录了赏析的诗才有。大字只用于打印。</p>
    <div class="pop-row"><button class="btn solid" type="button" data-do-print>打印</button><button class="btn ghost" type="button" data-do-export>导出图片</button></div>
  `, anchor, { sheetOnMobile: true, cls: "pop-print" });
}
function extraBlocks() {
  const o = printOpts(), n = noteFor(state.poem);
  if (!n) return [];
  const out = [];
  if (o.yi && n.yi) out.push({ h: "译文", t: toDisp(n.yi) });
  if (o.ci && n.ci) out.push({ h: "注释", t: Object.entries(n.ci).map(([w, m]) => `${toDisp(w)}：${toDisp(m)}`).join("；") });
  if (o.shang && (n.qing || n.bei)) out.push({ h: "赏析", t: [n.qing, n.bei].filter(Boolean).map(toDisp).join("") });
  return out;
}
async function doPrint() {
  closePop();
  const o = printOpts();
  const box = $("printExtra");
  box.innerHTML = extraBlocks().map((b) => `<h4>${esc(b.h)}</h4><p>${esc(b.t)}</p>`).join("");
  document.body.classList.toggle("print-nopy", !o.py);
  document.body.classList.toggle("print-big", !!o.big);
  const d = state.disp || state.poem;
  if (d) await fonts.ready(d.title + d.lines.join("") + box.textContent);
  window.print();
}

/* ---------------- 小学课本专区（统编版 12 册 · 按年级 → 册 → 定位 / 体裁筛选） ---------------- */
let tbSel = { grade: "", vol: "", place: "", kind: "" };
let tbItems = [];
function openTb() {
  closePop(); closeSheet(); closeBrowse();
  $("textbook").hidden = false; $("scrim").hidden = false; document.body.classList.add("sheet-open");
  renderTb();
}
function closeTb() {
  if ($("textbook").hidden) return;
  $("textbook").hidden = true;
  if ($("sheet").hidden && $("browse").hidden) { $("scrim").hidden = true; document.body.classList.remove("sheet-open"); }
}
// 教材定位分组：课文N / 识字N / 日积月累 / 诵读N（课文1配套 归入「课文」）
function placeGroup(p) {
  const pl = String(p.place || "");
  if (/^课文/.test(pl)) return "课文";
  if (/^识字/.test(pl)) return "识字";
  if (/^诵读/.test(pl)) return "诵读";
  return pl;
}
const PLACE_GROUPS = ["课文", "识字", "日积月累", "诵读"];
function tbFilter() {
  return poems.tbAll().filter((p) =>
    (!tbSel.grade || String(p.grade) === String(tbSel.grade))
    && (!tbSel.vol || p.volume === tbSel.vol)
    && (!tbSel.place || placeGroup(p) === tbSel.place)
    && (!tbSel.kind || p.type === tbSel.kind));
}
function renderTb() {
  const body = $("tbBody");
  tbItems = [];
  const pool = poems.tbAll();
  const CN = ["", "一年级", "二年级", "三年级", "四年级", "五年级", "六年级"];
  const countG = (g) => pool.filter((p) => String(p.grade) === String(g)).length;
  const grades = `<p class="b-h">年级 <small>统编版语文 · 古诗词 ${pool.length} 首 · 按年级册次浏览</small></p>
    <div class="tb-grades">
      <button type="button" data-tb-g="" aria-pressed="${tbSel.grade === ""}"><b>全部</b><small>${pool.length} 首</small></button>
      ${[1, 2, 3, 4, 5, 6].map((g) => `<button type="button" data-tb-g="${g}" aria-pressed="${String(tbSel.grade) === String(g)}"><b>${esc(CN[g])}</b><small>${countG(g)} 首</small></button>`).join("")}
    </div>`;
  const vols = tbSel.grade ? `<div class="tb-vol">
      <button class="chip" type="button" data-tb-v="" aria-pressed="${tbSel.vol === ""}">上下册</button>
      <button class="chip" type="button" data-tb-v="上册" aria-pressed="${tbSel.vol === "上册"}">上册</button>
      <button class="chip" type="button" data-tb-v="下册" aria-pressed="${tbSel.vol === "下册"}">下册</button>
    </div>` : "";
  const countP = (g) => pool.filter((p) => String(p.grade) === String(tbSel.grade) && (!tbSel.vol || p.volume === tbSel.vol) && placeGroup(p) === g).length;
  const countK = (k) => pool.filter((p) => String(p.grade) === String(tbSel.grade) && (!tbSel.vol || p.volume === tbSel.vol) && (!tbSel.place || placeGroup(p) === tbSel.place) && p.type === k).length;
  const filters = tbSel.grade ? `<div class="tb-filters">
      <p class="b-h">教材定位</p>
      <div class="chips">
        <button class="chip" type="button" data-tb-p="" aria-pressed="${tbSel.place === ""}">全部</button>
        ${PLACE_GROUPS.map((g) => `<button class="chip" type="button" data-tb-p="${esc(g)}" aria-pressed="${tbSel.place === g}">${esc(g)}${countP(g) ? ` ${countP(g)}` : ""}</button>`).join("")}
      </div>
      <p class="b-h">诗 / 词</p>
      <div class="chips">
        <button class="chip" type="button" data-tb-k="" aria-pressed="${tbSel.kind === ""}">全部</button>
        ${["诗", "词"].map((k) => `<button class="chip" type="button" data-tb-k="${esc(k)}" aria-pressed="${tbSel.kind === k}">${esc(k)} ${countK(k)}</button>`).join("")}
      </div>
    </div>` : "";
  const list = tbSel.grade ? (function () {
    tbItems = tbFilter();
    if (!tbItems.length) return `<p class="muted b-empty">这个条件下没有诗，换一档试试。</p>`;
    return `<p class="b-h">${tbItems.length} 首</p><ol class="results">${tbItems.map((p, i) => {
      const d = view(p).disp;
      const n = p.note ? `<span class="res-badge" title="有诗意注释">诗意</span>` : "";
      return `<li class="res-li"><button class="res" type="button" data-tb-i="${i}">
        <span class="res-t">${esc(d.title)}${n}</span>
        <span class="res-m">${esc(d.author)}${d.dynasty ? " · " + esc(d.dynasty) : ""}<span class="res-badge tb">${esc(poems.tbBadge(p))}</span></span>
        <span class="res-l">${esc(d.lines[0] || "")}</span>
      </button></li>`;
    }).join("")}</ol>`;
  })() : `<p class="b-intro">选一个年级，按课本的册次与课次浏览；列表里的每一首都能用横排、竖排、田字格读，也能遮字背诵、默写。</p>`;
  // 收藏 / 该复习的（只收课本池的记录；入口原来只在全库「分类」面板里，课本模式下不可达）
  let extra = "";
  const tbRow = (p, badge) => {
    tbItems.push(p);
    const i = tbItems.length - 1, d = view(p).disp;
    return `<li class="res-li"><button class="res" type="button" data-tb-i="${i}">
      <span class="res-t">${esc(d.title)}${badge}</span>
      <span class="res-m">${esc(d.author)}${d.dynasty ? " · " + esc(d.dynasty) : ""}<span class="res-badge tb">${esc(poems.tbBadge(p))}</span></span>
      <span class="res-l">${esc(d.lines[0] || "")}</span>
    </button></li>`;
  };
  const favs = Object.entries(study.favs()).map(([, f]) => (f.p && f.p.lines ? { ...f.p, source: f.p.source || "daily" } : null)).filter((p) => p && p.source === "textbook");
  const due = study.dueList().filter((r) => r.p && (r.p.source || "daily") === "textbook");
  if (due.length) extra += `<p class="b-h">该复习了 <small>${due.length} 首到期的背诵</small></p><ol class="results">${due.map((r) => tbRow(r.p, `<span class="res-badge" title="到复习期了">复习</span>`)).join("")}</ol>`;
  if (favs.length) extra += `<p class="b-h">我的收藏 <small>课本里的 ${favs.length} 首</small></p><ol class="results">${favs.map((p) => tbRow(p, `<span class="res-badge" title="已收藏">收藏</span>`)).join("")}</ol>`;
  body.innerHTML = grades + vols + filters + list + extra;
}
/* ---------------- 分类找诗 · 我的收藏 ---------------- */
let browseSel = "";
function openBrowse() {
  closePop(); closeSheet(); closeTb();
  $("browse").hidden = false; $("scrim").hidden = false; document.body.classList.add("sheet-open");
  try { loadSide().catch(() => {}); } catch { /* 分类数据没载入时只显示能用的部分 */ }
  renderBrowse();
}
function closeBrowse() {
  if ($("browse").hidden) return;
  $("browse").hidden = true;
  if ($("sheet").hidden && $("textbook").hidden) { $("scrim").hidden = true; document.body.classList.remove("sheet-open"); }
}
// 「标题|作者」→ 本地诗：课本 72 首优先（课本版文字），否则用专区里的
function catalogPoem(key) {
  const [t, a] = key.split("|");
  return poems.findDaily(t, a) || poems.tbAll().find((p) => baseTitle(p.title) === baseTitle(t) && p.author === a) || null;
}
let browseItems = [];
function poemBtn(p, i, extra = "") {
  const d = view(p).disp;
  return `<li><button class="res" type="button" data-bp="${i}"><span class="res-t">${esc(d.title)}${extra}</span><span class="res-m">${esc(d.author)}${d.dynasty ? " · " + esc(d.dynasty) : ""}</span><span class="res-l">${esc(d.lines[0] || "")}</span></button></li>`;
}
function renderBrowse() {
  const body = $("browseBody");
  browseItems = [];
  const favs = Object.entries(study.favs()).sort((a, b) => (a[1].at || 0) - (b[1].at || 0));
  const favHTML = favs.length ? `<p class="b-h">我的收藏 <small>点诗笺下方的「收藏」放进来</small></p><ol class="results fav-ol">${favs.map(([k, f]) => {
    const p = f.p && f.p.lines ? { ...f.p, source: f.p.source || "daily" } : catalogPoem(k);
    if (!p) return "";
    browseItems.push(p);
    return poemBtn(p, browseItems.length - 1);
  }).join("")}</ol>` : `<p class="b-h">我的收藏</p><p class="muted b-empty">读完一首，点诗笺下方的「收藏」放进来。</p>`;
  const C = CATALOG;
  const chips = (obj, kind) => Object.keys(obj || {}).map((g) => `<button class="chip" type="button" data-bsel="${kind}:${esc(g)}" aria-pressed="${browseSel === kind + ":" + g}">${esc(toDisp(g))}</button>`).join("");
  let catHTML = "";
  if (C) {
    let list = "";
    if (browseSel) {
      const [kind, g] = browseSel.split(/:(.*)/);
      const keys = ((kind === "g" ? C.grades : C.themes)[g] || []);
      const poemsIn = keys.map(catalogPoem).filter(Boolean);
      browseItems = browseItems.concat(poemsIn);
      list = `<ol class="results">${poemsIn.map((p, i) => poemBtn(p, browseItems.length - poemsIn.length + i)).join("")}</ol>`;
    }
    catHTML = `<p class="b-h">按主题</p><div class="chips">${chips(C.themes, "t")}</div>
      ${poems.isTbMode() ? `<p class="b-h">按年级 <small>统编版小学课本</small></p><div class="chips">${chips(C.grades, "g")}</div>` : ""}${list}`;
  } else {
    catHTML = `<p class="muted b-empty">分类数据还没载入好。</p>`;
  }
  body.innerHTML = favHTML + catHTML;
}

/* ---------------- 事件 ---------------- */
function bind() {
  // 顶栏搜索：边打边搜本地诗库，回车也搜（含按诗人列出）
  $("q").addEventListener("input", (e) => { const q = e.target.value.trim(); if (q) { openSheet(); liveSearch(q); } else { liveSearch(""); } });
  $("q").addEventListener("focus", (e) => { if (e.target.value.trim()) { openSheet(); liveSearch(e.target.value.trim()); } });
  $("searchForm").addEventListener("submit", (e) => { e.preventDefault(); fullSearch($("q").value); });
  $("q2").addEventListener("input", (e) => liveSearch(e.target.value.trim()));
  $("sheetForm").addEventListener("submit", (e) => { e.preventDefault(); fullSearch($("q2").value); });
  $("sheetClose").addEventListener("click", closeSheet);
  $("scrim").addEventListener("click", () => { closeSheet(); closeTb(); closeBrowse(); });
  $("results").addEventListener("click", (e) => {
    const b = e.target.closest(".res"); if (!b) return;
    const p = $("results")._items[+b.dataset.i];
    if (p) setPoem(p, { hi: "" });
  });

  $("btnRandom").addEventListener("click", () => doRandom());
  $("dRandom").addEventListener("click", () => doRandom());
  $("btnFeihua").addEventListener("click", (e) => feihuaPop(e.currentTarget));
  $("dFeihua").addEventListener("click", (e) => feihuaPop(e.currentTarget));
  $("dSearch").addEventListener("click", () => { openSheet($("q2").value); liveSearch($("q2").value.trim()); });
  $("btnFilter").addEventListener("click", () => toggleDrawer());
  $("btnSettings").addEventListener("click", (e) => settingsPop(e.currentTarget));
  $("tbClose").addEventListener("click", closeTb);
  $("btnBrowse").addEventListener("click", () => openBrowse());
  $("browseClose").addEventListener("click", closeBrowse);

  // 课本专区：年级 / 册 / 定位 / 体裁 / 列表
  $("tbBody").addEventListener("click", (e) => {
    const g = e.target.closest("[data-tb-g]");
    if (g) { const v = g.dataset.tbG; tbSel = { grade: v, vol: "", place: "", kind: "" }; renderTb(); return; }
    const v = e.target.closest("[data-tb-v]");
    if (v) { tbSel.vol = v.dataset.tbV; renderTb(); return; }
    const p = e.target.closest("[data-tb-p]");
    if (p) { tbSel.place = p.dataset.tbP; renderTb(); return; }
    const k = e.target.closest("[data-tb-k]");
    if (k) { tbSel.kind = k.dataset.tbK; renderTb(); return; }
    const it = e.target.closest("[data-tb-i]");
    if (it) { const poem = tbItems[+it.dataset.tbI]; if (poem) setPoem(poem); }
  });

  $("modeSeg").addEventListener("click", (e) => { const b = e.target.closest("[data-mode]"); if (b) setMode(b.dataset.mode); });
  $("modeSeg").addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    const ks = Object.keys(MODES); const i = ks.indexOf(state.view.mode);
    const m = ks[(i + (e.key === "ArrowRight" ? 1 : ks.length - 1)) % ks.length];
    setMode(m); document.querySelector(`#modeSeg [data-mode="${m}"]`).focus();
  });
  $("dMode").addEventListener("click", () => { const ks = Object.keys(MODES); setMode(ks[(ks.indexOf(state.view.mode) + 1) % ks.length]); toast(MODES[state.view.mode], 1200); });
  $("togPinyin").addEventListener("click", () => setPinyin(!state.view.pinyin));
  $("dPinyin").addEventListener("click", () => setPinyin(!state.view.pinyin));
  $("togVeil").addEventListener("click", () => setVeil(!state.view.veil));
  $("dVeil").addEventListener("click", () => setVeil(!state.view.veil));

  // 诗笺：点字改读音 / 遮字模式点句
  $("poemView").addEventListener("click", (e) => {
    if (state.view.veil) {
      const line = e.target.closest(".line"); if (!line) return;
      const li = +line.dataset.li;
      const s = state.view.veiled; s.has(li) ? s.delete(li) : s.add(li);
      line.classList.toggle("veiled", s.has(li));
      return;
    }
    const au = e.target.closest("[data-author]"); if (au) { authorPop(au); return; }
    const c = e.target.closest("ruby.c") || nearCell(e);
    if (c) charPop(c);
  });
  $("poemView").addEventListener("keydown", (e) => {
    const c = e.target.closest("ruby.c"); if (!c) return;
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); charPop(c); return; }
    const dirs = state.view.mode === "v" ? { ArrowDown: 1, ArrowUp: -1, ArrowLeft: 1, ArrowRight: -1 } : { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1 };
    if (!(e.key in dirs)) return;
    e.preventDefault();
    const all = [...$("poemView").querySelectorAll("ruby.c")];
    const next = all[all.indexOf(c) + dirs[e.key]];
    if (next) { c.tabIndex = -1; next.tabIndex = 0; next.focus(); }
  });
  ["sideAu", "sideNote"].forEach((id) => $(id).addEventListener("click", (e) => {
    const w = e.target.closest("[data-side-search]");
    if (w) { const q = toDisp(w.dataset.sideSearch); $("q").value = q; openSheet(q); fullSearch(q); return; }
    const r = e.target.closest("[data-rel]"); if (r) setPoem((poems.isTbMode() ? poems.tbPoem : poems.dailyPoem)(+r.dataset.rel));   // 下标跟着当前池走
    if (e.target.closest(".side-toggle")) toggleSide($(id));
  }));

  // 浮层内
  $("pop").addEventListener("click", (e) => {
    const pop = $("pop");
    if (e.target.closest("[data-read-all]")) { speak("all"); return; }
    const rl = e.target.closest("[data-read-line]"); if (rl) { speak(+rl.dataset.readLine); return; }
    const dp = e.target.closest("[data-dict-pick]"); if (dp) { dictAnswer(pop.dataset.k, dp.dataset.dictPick); return; }
    const opt = e.target.closest(".opt"); if (opt) { setReading(pop.dataset.k, opt.dataset.py); return; }
    if (e.target.closest("[data-reset]")) { setReading(pop.dataset.k, ""); return; }
    const fh = e.target.closest("[data-fh-ch]"); if (fh) { doFeihua(fh.dataset.fhCh); return; }
    const fo = e.target.closest("button[data-font]"); if (fo) { setFont(fo.dataset.font); return; }
    const th = e.target.closest("[data-theme-k]"); if (th) { setTheme(th.dataset.themeK); return; }
    if (e.target.closest("[data-bg-pick]")) { $("bgFile").click(); return; }
    if (e.target.closest("[data-bg-remove]")) { themes.removeCustom().then(() => { syncThemeButtons(); toast("已移除自定义背景"); }); return; }
    const vd = e.target.closest("[data-vdir]"); if (vd) { setVdir(vd.dataset.vdir); return; }
    const ed = e.target.closest("[data-edition-k]"); if (ed) { setEdition(ed.dataset.editionK); return; }
    const lg = e.target.closest("[data-lang]"); if (lg) { setLang(lg.dataset.lang); return; }
    const am = e.target.closest("[data-author-more]"); if (am) { authorSearch(am.dataset.authorMore); return; }
    const ar = e.target.closest("[data-author-rand]"); if (ar) { closePop(); state.filters.author = toSimp(ar.dataset.authorRand); saveFilters(); doRandom(); return; }
    const ds = e.target.closest("[data-disp-size],[data-disp-py],[data-disp-lh]");
    if (ds) { const k = ["size", "py", "lh"].find((x) => ds.hasAttribute("data-disp-" + x)); setDisplay(k, ds.getAttribute("data-disp-" + k)); return; }
    if (e.target.closest("[data-reset-display]")) { resetDisplay(); return; }
    if (e.target.closest("[data-clear-ov]")) { store.del(ovKey(state.poem)); closePop(); draw(false); toast("已清除本诗的自定义读音"); }
  });
  $("pop").addEventListener("input", (e) => {
    if (e.target.matches("[data-bg-veil]")) themes.setVeil(+e.target.value);
    if (e.target.matches("[data-read-rate]")) { state.rate = +e.target.value; store.set("rate", state.rate); const v = $("rateVal"); if (v) v.textContent = state.rate.toFixed(1); }
  });
  $("pop").addEventListener("change", (e) => {
    if (e.target.matches("[data-read-loop]")) store.set("readLoop", e.target.checked);
    if (e.target.id === "bgFile") {
      const f = e.target.files && e.target.files[0]; e.target.value = "";
      if (!f) return;
      try { (async () => { await themes.setCustom(f); syncThemeButtons(); toast("已换上自定义背景（只存在本机）"); })().catch((err) => toast(err.message || "图片没能用上")); } catch (err) { toast(err.message || "图片没能用上"); }
      return;
    }
    const k = e.target.dataset.set; if (!k) return;
    state.settings[k] = e.target.checked; store.set("settings", state.settings); draw(false);
    if (k === "tbDaily") {
      if (state.view.today) openToday({ focus: false });   // 今日视图下切换开关，立即换到新池的今日诗
      const n = poems.dailyPool(state.settings.tbDaily).length;
      toast(state.settings.tbDaily ? `今日一诗改为仅课本诗词（${n} 首轮换）`
        : poems.isTbMode() ? `今日一诗跟随课本模式（${n} 首轮换）` : `今日一诗恢复必背池（${n} 首轮换）`, 1600);
    }
  });
  $("pop").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target;
    if (f.matches("[data-dict-type]")) { dictAnswer($("pop").dataset.k, f.querySelector("input").value); return; }
    if (f.matches("[data-fh]")) { doFeihua(f.querySelector("input").value); return; }
    if (f.matches("[data-custom]")) {
      const py = normalizePinyin(f.querySelector("input").value);
      if (!py) { toast("没看懂这个拼音，试试 xia2 或 xiá"); return; }
      setReading($("pop").dataset.k, py);
    }
  });

  // 抽屉
  $("drawer").addEventListener("click", (e) => {
    const d = e.target.closest("[data-dyn]");
    if (d) { state.filters.dynasty = state.filters.dynasty === d.dataset.dyn ? "" : d.dataset.dyn; saveFilters();
      $("chipsDyn").querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.dyn === state.filters.dynasty))); return; }
    const po = e.target.closest("[data-poet]");
    if (po) { const n = state.filters.author === po.dataset.poet ? "" : po.dataset.poet; $("fAuthor").value = toDisp(n); setPoetFilter(n); return; }
    const t = e.target.closest("[data-type]");
    if (t) { const s = new Set(state.filters.types); s.has(t.dataset.type) ? s.delete(t.dataset.type) : s.add(t.dataset.type); state.filters.types = [...s]; saveFilters();
      t.setAttribute("aria-pressed", String(s.has(t.dataset.type))); return; }
  });
  $("fAuthor").addEventListener("input", (e) => setPoetFilter(e.target.value));
  $("fAuthor").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("btnFilterGo").click(); } });
  $("btnFilterGo").addEventListener("click", () => { setPoetFilter($("fAuthor").value); toggleDrawer(false); doRandom(); });
  $("btnPoetList").addEventListener("click", () => { const n = toSimp($("fAuthor").value.trim()); if (n) { toggleDrawer(false); authorSearch(n); } else { toast("先填一位诗人"); $("fAuthor").focus(); } });
  $("btnFilterClear").addEventListener("click", () => { state.filters = { dynasty: "", types: [], author: "" }; $("fAuthor").value = ""; saveFilters(); drawPoets();
    document.querySelectorAll("#drawer .chip").forEach((c) => c.setAttribute("aria-pressed", "false")); });

  // 导出
  $("btnPrint").addEventListener("click", (e) => printPop(e.currentTarget));
  $("btnCopy").addEventListener("click", async () => {
    if (!state.ann) return;
    toast((await copyText(poemToText(state.disp || state.poem, state.ann))) ? "已复制带拼音的文本" : "复制失败，请手动选择");
  });
  $("btnImage").addEventListener("click", async () => {
    if (!state.poem) return;
    toast("正在研墨…", 1200);
    try {
      const d = state.disp || state.poem;
      await fonts.ready(d.title + d.lines.join("") + (d.author || "") + (d.dynasty || ""));
      const blob = await cardToPNG($("poem"), await themes.bgImage().catch(() => null), extraBlocks());
      download(blob, `吟诗-${baseTitle((state.disp || state.poem).title) || "古诗"}.png`);
      toast("图片已导出");
    } catch (e) { console.warn(e); toast("导出失败，可以先用打印"); }
  });

  // 键盘
  document.addEventListener("keydown", (e) => {
    const typing = e.target.matches("input, textarea, [contenteditable]");
    if (e.key === "Escape") {
      if (!$("pop").hidden) { const a = popAnchor; closePop(); if (a) a.focus(); return; }
      if (!$("sheet").hidden) { closeSheet(); $("q").blur(); return; }
      if (!$("textbook").hidden) { closeTb(); return; }
      if (!$("browse").hidden) { closeBrowse(); return; }
      if (!$("drawer").hidden) { toggleDrawer(false); return; }
    }
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "/") { e.preventDefault(); if (isMobile()) openSheet($("q2").value); else $("q").focus(); }
    else if (e.key === "r" || e.key === "R" || e.key === "n" || e.key === "]") doRandom();   // 换一首：r 之外加 n / ] 别名
    else if (e.key === "p" || e.key === "[") prevPoem();                                     // 回到上一首（误触随机可挽回）
  });
  // 存储写不进（配额满/隐私模式）：收藏等在内存里活着但刷新就丢，告诉用户一声
  let storeFailAt = 0;
  document.addEventListener("yinshi:store-fail", () => {
    const now = Date.now();
    if (now - storeFailAt < 3000) return;   // 连续失败只提醒一次
    storeFailAt = now;
    setTimeout(() => toast("浏览器存储空间不足，这次改动刷新后可能丢失", 3200), 60);   // 让它盖过「已收藏」，成为用户看到的最后一条
  });
  document.addEventListener("click", (e) => {
    if ($("pop").hidden) return;
    if (e.target.closest("#pop") || (popAnchor && popAnchor.contains(e.target))) return;
    closePop();
  });
  // 筛选抽屉点空白收起（btnFilter 自己的 toggle 与抽屉内部点击除外）
  document.addEventListener("click", (e) => {
    if ($("drawer").hidden) return;
    if (e.target.closest("#drawer") || e.target.closest("#btnFilter")) return;
    toggleDrawer(false);
  });
  // 品牌旁版本徽标=切换入口（显示当前版本，点击切到另一版）
  document.querySelector(".brand-edition").addEventListener("click", () => setEdition(state.edition === "kids" ? "adult" : "kids"));
  let rz;
  window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (state.poem) fit($("poemView"), state.view.mode); closePop(); }, 120); });
  if (document.fonts) document.fonts.ready.then(() => state.poem && fit($("poemView"), state.view.mode));
}

function bindStudy() {
  // 单击=延迟 ~260ms 等双击判定，窗口内无第二击才整首朗读（避免双击先出声再停）；
  // 朗读中的停止立即生效不吃延迟；双击=打开朗读面板（单句、单句循环、语速）。
  let readClickTimer = 0;
  $("btnRead").addEventListener("click", () => {
    if (state.drill) exitRecite();                   // 背诵中点朗读：先退背诵（清 audioEl+重绘），别让 speaking() 误判成「停止」分支
    if (study.speaking()) { clearTimeout(readClickTimer); readClickTimer = 0; study.stopSpeak(); setSpeakingUI(false); return; }
    if (readClickTimer) return;                      // 第二击：交给 dblclick 处理
    readClickTimer = setTimeout(() => { readClickTimer = 0; speak("all"); }, 260);
  });
  $("btnRead").addEventListener("dblclick", (e) => {
    e.preventDefault();
    clearTimeout(readClickTimer); readClickTimer = 0;   // 取消单击起播
    readPop(e.currentTarget);
  });
  $("btnDictate").addEventListener("click", () => toggleDictation());
  $("btnRecite").addEventListener("click", () => toggleRecite());
  $("btnFav").addEventListener("click", () => {
    if (!state.poem) return;
    const k = pkey(state.poem);
    const on = study.toggleFav(k, view(state.poem).simp);
    syncStudy();
    toast(on ? "已收藏，在「分类」里能找到" : "已取消收藏", 1600);
  });
  $("btnRecited").addEventListener("click", () => {
    if (!state.poem) return;
    const k = pkey(state.poem);
    const r = study.checkIn(k, view(state.poem).simp);
    syncStudy();
    if (!r.changed) { toast(r.r.stage >= study.INTERVALS.length ? "这首已经掌握了" : `下次复习：${r.r.next}`, 1800); return; }
    toast(r.r.stage === 0 ? `背会了！${study.INTERVALS[0]} 天后提醒复习` : r.r.next ? `复习打卡，下次 ${r.r.next}` : "五次复习都完成了，已掌握", 2200);
  });
  $("dueChip").addEventListener("click", () => openTb());   // 复习列表在课本专区（分类里已无专区入口）
  $("cardTip").addEventListener("click", (e) => {
    if (e.target.closest("[data-dict-end]")) { state.dict = null; draw(false); }
    if (e.target.closest("[data-dict-again]")) { state.dict = null; toggleDictation(); }
    if (e.target.closest("[data-drill-next]")) { drillNext(); }
    if (e.target.closest("[data-drill-replay]")) { drillReplay(); }
    const dlv = e.target.closest("[data-drill-lv]");
    if (dlv) { exitRecite(); toggleRecite(+dlv.dataset.drillLv); }   // 切难度：清场重开（drillLevel 记档位）
    if (e.target.closest("[data-drill-again]")) { exitRecite(); toggleRecite(); }
    if (e.target.closest("[data-drill-end]")) { exitRecite(); }
  });
  // 分类 sheet：选中分类 / 课本开关 / 打开列表里的诗
  $("browse").addEventListener("click", (e) => {
    const sel = e.target.closest("[data-bsel]"); if (sel) { browseSel = browseSel === sel.dataset.bsel ? "" : sel.dataset.bsel; renderBrowse(); return; }
    const bp = e.target.closest("[data-bp]"); if (bp) { const p = browseItems[+bp.dataset.bp]; if (p) { closeBrowse(); setPoem(p); } return; }
  });
  window.addEventListener("afterprint", () => { document.body.classList.remove("print-nopy", "print-big"); });
  // 朗读按钮：真人音频清单到位即亮（不等慢速的语音枚举）；清单为空再看系统语音
  tbAudioP.then(() => {
    if (TB_AUDIO.size || C_AUDIO.size || D_AUDIO.size) { $("btnRead").hidden = false; $("btnRecite").hidden = false; return; }
    return study.ttsReady().then((ok) => { $("btnRead").hidden = !ok; });
  }).catch(() => study.ttsReady().then((ok) => { $("btnRead").hidden = !ok; }));
}

/* ---------------- 启动：读本地数据，不发任何外部请求 ---------------- */
async function boot() {
  bind();
  bindStudy();
  applyEditionState();   // 版本（儿童/成人）：儿童版强制课本池，成人版全库；品牌徽标同步为切换入口
  syncControls();
  if (state.lang === "hant") {
    document.documentElement.lang = "zh-Hant";
    try { await zh.load(); } catch (e) { state.lang = "hans"; console.warn(e); }
  }
  let fixes;
  try {
    const [daily, tb, reads] = await Promise.all([
      fetch("poem/daily-poems.json").then((r) => r.json()),
      fetch("data/xiaoxue-poems.json").then((r) => r.json()),
      fetch("poem/poem-readings.json").then((r) => r.json()),
    ]);
    poems.init(daily.poems || [], tb.poems || [], []);
    migrateStoreKeys();   // 旧「标题|作者」键撞车（悯农×2、绝句×2…），迁移到「作者|正文前12字」
    fixes = reads;
    // classics.json 是最大的一份（220KB）：后台补池，不挡今日诗。搜索/随机/飞花令实时读 allPoems()，并入即生效
    fetch("data/classics.json").then((r) => r.json())
      .then((c) => {
        poems.setClassics(c.poems || []);
        const qv = ($("sheet").hidden ? "" : ($("q").value || $("q2").value || "").trim());   // 搜索开着时补池后重跑一次，结果补齐经典池
        if (qv) fullSearch(qv);
      })
      .catch(() => { /* 经典池没载入：今日池+课本池照常可用 */ });
  } catch (e) {
    $("poemView").innerHTML = `<p class="res-empty">诗文数据没有载入。请通过网站地址或本地服务器打开（例如 <code>python3 -m http.server -d app 8080</code>），不要直接双击 index.html。</p>`;
    console.error(e);
    return;
  }
  loadFixes(fixes);
  try { CATALOG = await fetch("data/catalog.json").then((r) => r.json()); study.setCatalog(CATALOG); } catch { /* 分类数据没载入：分类页提示 */ }
  // 今日一诗：逢节日、节气（北京时间）优先选应景的课本诗
  openToday({ focus: false });
}
/** 打开今日一诗（节日节气优先）；课本模式/「仅课本」开关决定用哪个池 */
function openToday(extra = {}) {
  let first = todayIndex(), tag;
  try {
    const sp = study.seasonPick(CATALOG);
    if (sp) {
      const pool = poems.dailyPool(state.settings.tbDaily);
      const i = pool.findIndex((d) => sp.poems.includes((d.title || d.t) + "|" + (d.author || d.a)));
      if (i >= 0) { first = i; tag = sp.name; }
    }
  } catch { /* 分类数据没载入：照常轮换 */ }
  const pool = poems.dailyPool(state.settings.tbDaily);
  const p0 = pool[first];
  setPoem(p0, Object.assign({ focus: false, today: true, tag: tag || undefined }, extra));   // 当日轮换的诗都标「今日」；应景时另加节令名
}
fonts.apply();
themes.apply();
boot();
