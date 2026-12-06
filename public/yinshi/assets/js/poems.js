// 本地诗库：今日一诗 72 首（小学必背，课本版文本）+ 小学课本专区 107 首（统编版 12 册）
// + 经典选本库（唐诗三百首 311 首新收 + 宋词三百首 280 首）。
// 全部内置、离线可用，不发任何外部诗词 API 请求。
// 诗对象的形状与原站一致：{ id, title, author, dynasty, type, lines, source, lang, ... }
//   source: "daily"（今日一诗池）| "textbook"（专区池）| "classic"（经典选本池）；专区诗另有 grade/volume/book/place/kind/note。

const HAN = /[㐀-鿿豈-﫿]/;
const hanOnly = (s) => Array.from(String(s || "")).filter((c) => HAN.test(c)).join("");
const baseTitle = (t) => String(t || "").replace(/[（(][^）)]*[）)]/g, "").replace(/\s+/g, "");
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// 今日池数据没有体裁字段，按词牌前缀推断（长相思/忆江南/渔歌子…否则按诗处理）
const CIPAI = ["长相思", "忆江南", "渔歌子", "卜算子", "如梦令", "清平乐", "西江月", "浣溪沙", "菩萨蛮", "虞美人"];

export const CN_NUM = ["", "一", "二", "三", "四", "五", "六"];

let DAILY = [];        // 今日一诗：[{ t, a, d, lines }]
let TB = [];           // 专区：[{ title, poet, dynasty, grade, volume, book, place, kind, lines, note, poet_note }]
let CLASSICS = [];     // 经典选本：[{ t, a, d, type, lines }]
let BY_KEY = new Map(); // 「标题|作者」→ daily 下标（课本版优先）
let READY = false;

/** 注入三个诗池（main 启动时 fetch JSON 后调用） */
export function init(dailyPoems, tbPoems, classicsPoems) {
  DAILY = (dailyPoems || []).map((d, i) => ({
    id: "d" + i,
    title: String(d.t || "").trim(),
    author: String(d.a || "").trim(),
    dynasty: String(d.d || "").trim(),
    type: CIPAI.some((c) => String(d.t || "").startsWith(c)) ? "词" : "诗",
    lines: (d.lines || []).slice(),
    source: "daily",
    dailyIndex: i,
    lang: "hans",
  }));
  TB = (tbPoems || []).map((p, i) => ({
    id: "t" + i,
    title: String(p.title || "").trim(),
    author: String(p.poet || "").trim(),
    dynasty: String(p.dynasty || "").trim(),
    type: p.kind === "词" ? "词" : "诗",
    lines: (p.lines || []).slice(),
    source: "textbook",
    tbIndex: i,
    grade: p.grade, volume: p.volume, book: p.book, place: p.place, kind: p.kind,
    note: p.note || null, poetNote: p.poet_note || "", placeNote: p.place_note || "",
    lang: "hans",
  }));
  CLASSICS = classicsList(classicsPoems);
  BY_KEY = new Map();
  DAILY.forEach((p, i) => BY_KEY.set(p.base = baseTitle(p.title) + "|" + p.author, i));
  READY = true;
}
/* 经典池映射（init 与后台补池共用：classics.json 晚到时并入，搜索/随机/飞花令实时读 allPoems 即生效） */
function classicsList(poems) {
  return (poems || []).map((p, i) => ({
    id: "c" + i,
    title: String(p.t || "").trim(),
    author: String(p.a || "").trim(),
    dynasty: String(p.d || "").trim(),
    type: p.type === "词" ? "词" : "诗",
    lines: (p.lines || []).slice(),
    source: "classic",
    classicIndex: i,
    lang: "hans",
  }));
}
/** 后台补经典池（首屏不等 classics.json，今日诗先行） */
export function setClassics(poems) { CLASSICS = classicsList(poems); }

/* ---------------- 池 ---------------- */
export const dailyAll = () => DAILY;
export const tbAll = () => TB;
export const classicsAll = () => CLASSICS;
export const dailyPoem = (i) => DAILY[i] || null;
export const tbPoem = (i) => TB[i] || null;

// 去重键：同一位诗人、正文开头相同才算同一首（诗名常同名，如杜甫两首《绝句》）
const textKey = (p) => p.author + "|" + hanOnly(p.lines.join("")).slice(0, 12);

/** 全部本地诗（今日池优先；专区/经典池里与之相同的诗不再重复进通用池） */
export function allPoems() {
  if (tbMode) return TB.slice();
  const seen = new Set(DAILY.map(textKey));
  const out = DAILY.concat(TB.filter((p) => !seen.has(textKey(p))));
  const seenAll = new Set(out.map(textKey));
  return out.concat(CLASSICS.filter((p) => !seenAll.has(textKey(p))));
}

/* ---------------- 课本模式（全局开关） ---------------- */
/* 开：搜索/随机/今日一诗/飞花令/分类等所有功能只作用统编版课本 107 首；关：全库照旧 */
let tbMode = false;
export function setTbMode(on) { tbMode = !!on; }
export const isTbMode = () => tbMode;

/** 「标题|作者」找今日池里的诗（课本版优先）；找不到返回 null。
 *  副题剥掉后键可能撞车（悯农其一/其二、绝句×2）：有精确同名者优先，否则取首个。 */
export function findDaily(title, author = "") {
  const k = baseTitle(title) + "|" + author;
  const i = BY_KEY.get(k);
  if (i != null) {
    const same = DAILY.filter((p) => p.base === k);
    return same.find((p) => p.title === title) || same[0] || null;
  }
  if (!author) {
    const hit = DAILY.findIndex((p) => baseTitle(p.title) === baseTitle(title));
    if (hit >= 0) return DAILY[hit];
  }
  return null;
}

/** 任意诗在专区池中的下标（真人音频按此编号）；不在专区返回 -1。
 *  今日池里的课本诗（如《赠刘景文》）借此共享专区的朗读音频。
 *  标题剥副题后撞车（悯农其一/其二、绝句×2）必须按正文消歧：宁缺毋错，
 *  正文不同就不算共享（如江畔独步寻花其六→走今日池独有音频 d-051）。 */
export function tbIndexOf(p) {
  if (!p) return -1;
  if (p.source === "textbook") return p.tbIndex;
  const tk = textKey(p);
  const k = baseTitle(p.title) + "|" + p.author;
  const hit = TB.findIndex((q) => baseTitle(q.title) + "|" + q.author === k && textKey(q) === tk);
  if (hit >= 0) return hit;
  return TB.findIndex((q) => textKey(q) === tk);   // 兜底：标题写法不同但正文相同（课本异文版则不匹配，回退系统语音）
}

/* ---------------- 教材定位徽标 ---------------- */
/** 「三上·课文4」「五上·日积月累」「六下·诵读3」「一上·识字6」 */
export function tbBadge(p) {
  if (!p || p.source !== "textbook") return "";
  const g = CN_NUM[p.grade] || String(p.grade);
  const v = String(p.volume || "").replace("册", "") || "上";
  const place = String(p.place || "").replace(/^课文(\d+)配套$/, "课文$1·配套");
  return `${g}${v}·${place}`;
}

/* ---------------- 筛选元数据 ---------------- */
const DYN_RANK = ["汉", "三国·魏", "南北朝", "唐", "宋", "元", "明", "清", "近现代"];
export function dynasties() {
  const set = new Set();
  allPoems().forEach((p) => p.dynasty && set.add(p.dynasty));
  return [...set].sort((a, b) => {
    const ra = DYN_RANK.indexOf(a), rb = DYN_RANK.indexOf(b);
    return (ra < 0 ? 99 : ra) - (rb < 0 ? 99 : rb);
  });
}
export function types() { return ["诗", "词"]; }
/** 常见诗人候选（筛选抽屉）：本地池里作品较多的几位 */
export const COMMON_POETS = ["李白", "杜甫", "白居易", "王维", "苏轼", "李清照", "辛弃疾", "陆游", "杜牧", "李商隐", "孟浩然", "王安石", "刘禹锡", "柳宗元", "王昌龄", "贺知章", "杨万里", "王之涣", "范成大", "袁枚", "龚自珍", "纳兰性德", "曹操", "曹植"];

/* ---------------- 搜索（本地） ---------------- */
export function search(q, { pool = null, limit = 60 } = {}) {
  const k = hanOnly(q);
  if (!k) return [];
  const src = pool || allPoems();
  const hits = [];
  src.forEach((p) => {
    const text = p.lines.join("");
    let score = 0;
    if (p.title === k || baseTitle(p.title) === k) score = 100;
    else if (String(p.title).replace(/\s+/g, "").includes(k)) score = 80;
    else if (p.author === k) score = 60;
    else if (p.author && p.author.includes(k)) score = 50;
    else if (hanOnly(text).includes(k)) score = 40;
    if (score) hits.push({ score, p });
  });
  // 今日池（课本精选文字）优先，再按分数
  return hits.sort((a, b) => (b.p.source === "daily") - (a.p.source === "daily") || b.score - a.score)
    .slice(0, limit).map((h) => h.p);
}

/** 某位诗人的全部本地诗（作者名可点 / 筛选抽屉「看这位诗人的诗」） */
export function authorPoems(name) {
  const n = String(name || "").trim();
  if (!n) return [];
  return allPoems().filter((p) => p.author === n);
}

/* ---------------- 随机（本地） ---------------- */
function matches(p, { dynasty, type, author } = {}) {
  if (dynasty && p.dynasty !== dynasty) return false;
  if (type && type.length && !type.includes(p.type)) return false;
  if (author && p.author !== author) return false;
  return true;
}
/** 按条件随机一首（params: { dynasty, type: [诗,词], author }）；pool 可指定池 */
export function random(params = {}, pool = null) {
  const src = (pool || allPoems()).filter((p) => matches(p, params));
  if (!src.length) return null;
  return src[Math.floor(Math.random() * src.length)];
}

/* ---------------- 飞花令 ---------------- */
/** 含某个字的本地诗；textbookOnly 或课本模式时只用专区 107 首 */
export function feihuaPool(ch, textbookOnly = false) {
  const c = hanOnly(ch);
  if (!c) return [];
  const src = (tbMode || textbookOnly) ? TB : allPoems();
  return src.filter((p) => p.lines.join("").includes(c));
}
export function feihuaRandom(ch, textbookOnly = false, excludeId = "") {
  const pool = feihuaPool(ch, textbookOnly).filter((p) => p.id !== excludeId);
  if (!pool.length) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

/* ---------------- 今日一诗 ---------------- */
/** 今日一诗用的池：默认 72 首必背；「仅课本诗词」开关或课本模式打开时用专区 107 首 */
export function dailyPool(textbookOnly = false) {
  return (tbMode || textbookOnly) ? TB : DAILY;
}
