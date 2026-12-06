// 学习功能：朗读、点词看注释、平仄标注、默写、收藏与背诵打卡（间隔复习）、相关的诗、今日节令。
// 全部在浏览器本地完成：收藏、背诵记录存在 localStorage，不需要账号。
import * as store from "./store.js";

const HAN = /[\u3400-\u9fff\uf900-\ufaff]/;
const hanOnly = (s) => Array.from(String(s || "")).filter((c) => HAN.test(c)).join("");
const PUNCT = /[，。！？；：、,.!?;:]/;
export const DAY = 864e5;

/* ---------------- 日期（按北京时间） ---------------- */
export function todayParts(now = new Date()) {
  const forced = new URL(location.href).searchParams.get("date");      // 测试用：?date=2027-02-06
  const parsed = forced && /^\d{4}-\d{2}-\d{2}$/.test(forced) ? new Date(forced + "T12:00:00+08:00") : null;
  const d = parsed && !isNaN(parsed) ? parsed : now;      // 形合法但语义坏（2027-13-99）→ Invalid Date，回退今天
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const [y, m, dd] = f.split("-").map(Number);
  let lunar = null;
  try {
    const parts = new Intl.DateTimeFormat("zh-CN-u-ca-chinese", { timeZone: "Asia/Shanghai", month: "numeric", day: "numeric" }).formatToParts(d);
    const lm = parts.find((p) => p.type === "month"), ld = parts.find((p) => p.type === "day");
    if (lm && ld && !/闰/.test(lm.value)) lunar = { m: parseInt(lm.value, 10), d: parseInt(ld.value, 10) };
  } catch { /* 浏览器不支持农历 */ }
  return { ymd: f, y, m, d: dd, lunar, date: d };
}
const dayNum = (ymd) => Math.floor(Date.parse(ymd + "T00:00:00Z") / DAY);
const ymdOf = (n) => new Date(n * DAY).toISOString().slice(0, 10);

/** 今天对应的节日 / 节气（今日一诗优先选它的诗）：{ name, poems } 或 null */
export function seasonPick(cat, t = todayParts()) {
  if (!cat) return null;
  for (const f of cat.festivals || []) {
    if (f.lunar && t.lunar && t.lunar.m === f.lunar[0] && t.lunar.d >= f.lunar[1] && t.lunar.d < f.lunar[1] + (f.span || 1)) return f;
    if (f.solar) {
      const diff = dayNum(t.ymd) - dayNum(`${t.y}-${String(f.solar[0]).padStart(2, "0")}-${String(f.solar[1]).padStart(2, "0")}`);
      if (diff >= 0 && diff < (f.span || 1)) return f;
    }
  }
  for (const j of cat.jieqi || []) {
    const diff = dayNum(t.ymd) - dayNum(`${t.y}-${String(j.m).padStart(2, "0")}-${String(j.d).padStart(2, "0")}`);
    if (Math.abs(diff) <= 1) return j;      // 节气日期每年前后差一天，前后一天都算
  }
  return null;
}

/* ---------------- 平仄（参考） ---------------- */
// 常见入声字（普通话里多读平声，古诗格律算仄声）
const RU = new Set(Array.from("一七八十石日月出入国竹绿发别不雪节叶绝独落黑立学读识得急屋足菊叔北客色百夕惜积席极湿拾食实熟夺薄鹤寂白乞忆译益亦役疫逸壁碧璧滴敌笛狄的迪嫡籍集辑吉疾即级寂击激鲫戚漆膝析昔息熄锡惜袭习席隔革格阁葛国郭蝈各骨谷鹄忽斛福幅蝠伏服复腹覆蝶跌叠碟谍迭结洁杰截劫捷睫接揭协胁穴学雪薛血削约月阅悦越岳乐药跃钥略掠虐烈裂列猎劣灭蔑捏聂孽蹑业页叶液腋越粤哲折辙浙摄设舌涉说朔烁硕铄勺芍酌着桌捉卓浊拙啄茁琢灼斫作昨凿柞鹊雀确却阙缺榷屈曲麴觉角脚爵掘厥决诀绝倔崛莫寞默墨陌脉麦没末抹沫秣迫泊博搏驳帛舶薄魄拍白百柏伯泽择宅窄摘谪责赜则仄测侧册策色涩瑟啬塞得德特忒勒肋墨贼克刻客赫鹤喝渴壳各阁革割葛隔合核盒涸貉"));
const isZe = (py) => /[ǎěǐǒǔǚàèìòùǜ]/.test(py);

/** 五七言绝句 / 律诗（每句 5 或 7 字、4 或 8 句）才标平仄 */
export function isJinti(lines) {
  const clauses = lines.join("").split(PUNCT).map(hanOnly).filter(Boolean);
  if (![4, 8].includes(clauses.length)) return false;
  const n = clauses[0].length;
  return (n === 5 || n === 7) && clauses.every((c) => c.length === n);
}

/* ---------------- 给注好音的格子加标记：注释词、平仄、默写挖空 ---------------- */
export function decorate(lines, simpLines, { note, pingze, dictation }) {
  lines.forEach((cells, li) => {
    const text = Array.from(simpLines[li] || "");
    if (note && note.ci) {
      for (const w of Object.keys(note.ci)) {
        const W = Array.from(w);
        if (!W.every((c) => HAN.test(c))) continue;
        for (let i = 0; i + W.length <= text.length; i++) {
          if (W.every((c, k) => text[i + k] === c)) for (let k = 0; k < W.length; k++) if (cells[i + k] && !cells[i + k].ci) cells[i + k].ci = w;
        }
      }
    }
    // 普通话一、二声为平，三、四声为仄；常见入声字一律算仄（标作「入」）
    if (pingze) cells.forEach((c, i) => { if (!c.han) return; c.pz = RU.has(text[i]) ? "r" : isZe(c.py) ? "z" : "p"; });
    if (dictation) cells.forEach((c) => { if (dictation.blanks.has(c.key)) { c.blank = true; c.ans = dictation.answers[c.key] || ""; } });
  });
  return lines;
}

/* ---------------- 默写：挖空 ---------------- */
export function makeDictation(ann, ratio = 0.3) {
  const blanks = new Set();
  ann.forEach((cells) => {
    // 每个分句挖 1–2 个连在一起的字
    let clause = [];
    const flush = () => {
      const hs = clause.filter((c) => c.han);
      if (hs.length >= 3) {
        const len = hs.length >= 5 && Math.random() < ratio * 2 ? 2 : 1;
        const st = Math.floor(Math.random() * (hs.length - len + 1));
        for (let k = 0; k < len; k++) blanks.add(hs[st + k].key);
      }
      clause = [];
    };
    cells.forEach((c) => { clause.push(c); if (PUNCT.test(c.ch)) flush(); });
    flush();
  });
  return { blanks, answers: {}, startedAt: Date.now() };
}
export function choicesFor(correct, pool, n = 4) {
  const out = new Set([correct]);
  const arr = Array.from(new Set(Array.from(pool).filter((c) => HAN.test(c) && c !== correct)));
  while (out.size < n && arr.length) out.add(arr.splice(Math.floor(Math.random() * arr.length), 1)[0]);
  return [...out].sort(() => Math.random() - 0.5);
}

/* ---------------- 背诵练习环（字暂停）：实测切点 + 80ms 淡出 + 重读被挖字（T1 spike 定稿口径） ---------------- */
/**
 * 背诵挖空规划：blanks 给渲染（decorate 同构）、stops 给引擎、level 供 UI 文案，三处同源不出双口径。
 * level 1 跟背（句循环：不挖字，播一句停一句跟背）/ 2 挖 1 字（每行第 2 个发音字，spike 定稿形态）/
 * 3 挖 2 字（每行随机挑 2 个）/ 4 半句（每分句随机滑窗挖连续 ⌊n/2⌋ 字，起点 ∈ [1, n-w] 保底听到 1 个字提示）/
 * 5 全遮（每分句全挖，停点=句首，句间验证播放）。3/4 档每次重开重随机，防「位置固定」被摸规律。
 * mi=正文段发音字全局序号（引擎 body 对齐）；stops 严格按 mi 升序（=播放序列）；组 stop 统一 keys/chs 数组。
 * 句循环 stop 带 mode:"loop"（引擎播到下一句首前停=句末收音，from=本句句首而非上一停点）。
 */
export function makeRecite(ann, level = 1) {
  const blanks = new Set(), stops = [];
  const SENT_END = /[，。！？；,.!?;]/;
  const cutClauses = () => {           // 分句切割（发音字全局 mi 标号）
    const out = []; let mi = 0, cl = [];
    ann.forEach((cells) => cells.forEach((c) => {
      if (!c.han) { if (SENT_END.test(c.ch) && cl.length) { out.push(cl); cl = []; } return; }
      cl.push({ c, mi: mi++ });
    }));
    if (cl.length) out.push(cl);
    return out;
  };
  if (level === 1) {
    cutClauses().forEach((cl) => stops.push({
      key: cl[0].c.key, mi: cl[0].mi, ch: cl[0].c.ch,
      keys: cl.map((x) => x.c.key), chs: cl.map((x) => x.c.ch), mode: "loop",
    }));
    return { blanks, answers: {}, startedAt: Date.now(), stops, level };
  }
  if (level <= 3) {
    let mi = 0;
    ann.forEach((cells) => {
      const hs = cells.filter((c) => c.han);
      if (level === 2) {
        if (hs.length >= 3) {
          blanks.add(hs[1].key);
          stops.push({ key: hs[1].key, mi: mi + 1, ch: hs[1].ch, keys: [hs[1].key], chs: [hs[1].ch] });
        }
      } else {
        const k = hs.length >= 4 ? 2 : hs.length >= 3 ? 1 : 0;
        const idx = hs.map((_, i) => i).sort(() => Math.random() - 0.5).slice(0, k).sort((a, b) => a - b);   // 随机挑 k 个，回 mi 序=播放序
        idx.forEach((i) => {
          blanks.add(hs[i].key);
          stops.push({ key: hs[i].key, mi: mi + i, ch: hs[i].ch, keys: [hs[i].key], chs: [hs[i].ch] });
        });
      }
      mi += hs.length;
    });
    return { blanks, answers: {}, startedAt: Date.now(), stops, level };
  }
  cutClauses().forEach((cl) => {
    if (level === 4) {
      const w = Math.floor(cl.length / 2);
      if (cl.length >= 3 && w >= 1) {
        const s = 1 + Math.floor(Math.random() * (cl.length - w));   // 起点 ∈ [1, n-w]：首字可见+段长 w 连续
        const dig = cl.slice(s, s + w);
        dig.forEach((x) => blanks.add(x.c.key));
        stops.push({ key: dig[0].c.key, mi: dig[0].mi, ch: dig[0].c.ch, keys: dig.map((x) => x.c.key), chs: dig.map((x) => x.c.ch) });
      }
    } else {
      cl.forEach((x) => blanks.add(x.c.key));
      stops.push({ key: cl[0].c.key, mi: cl[0].mi, ch: cl[0].c.ch, keys: cl.map((x) => x.c.key), chs: cl.map((x) => x.c.ch) });
    }
  });
  return { blanks, answers: {}, startedAt: Date.now(), stops, level };
}

/**
 * 背诵练习环引擎：播到挖空字前实测切点暂停 → onAsk（孩子自报）→ advance() 从被挖字前间隙
 * 起播（重读该字一遍再续）到下一停点；全部走完 onDone。挂 speakSeq/audioEl 同款仲裁：
 * 外部 stopSpeak/stopAudio（切诗、点朗读）即静默终止。sidecar 缺失/指纹不符 → onFail（可见拦截，禁静默 fallback）。
 * stops=[{key, mi, ch}]：mi=正文段发音字全局序号（与 makeRecite 同源组装）；poem 为 simp 口径。
 * 返回 { advance(), stop() }，被外部仲裁杀掉后句柄作废。
 */
export async function startReciteDrill(poem, { src, metaUrl, thash = "", stops = [], rows = null, onChar = () => {}, onAsk = () => {}, onDone = () => {}, onFail = () => {} } = {}) {
  stopSpeak(); stopAudio();
  const seq = speakSeq;
  const fail = (msg) => { stopAudio(); onFail(msg); return null; };
  const meta = await loadAudioMeta(metaUrl);
  if (seq !== speakSeq) return null;
  if (!meta || !meta.chars) return fail("没有字级时间戳");
  if (thash && meta.thash && thash !== meta.thash) return fail("音频与文本不符");
  const voicedN = (t) => [...String(t)].filter(isVoiced).length;
  const headN = voicedN(`${poem.title}，${poem.dynasty ? poem.dynasty + "，" : ""}${poem.author}。`);
  const body = meta.chars.slice(headN);
  if (!body.length || stops.some((s) => s.mi >= body.length)) return fail("时间戳与文本对不上");
  /* 切点实测：marks 起点与真实发音错位 0.05~0.2s，按 marks 推固定提前量必泄被挖字起音。
     20ms RMS 帧扫 [下一字标称起点, +0.22s] 取能量谷区左缘为切点；谷区常非静音而是下一字
     清擦音声母 + pause() 生效延迟 60-100ms → 切点前 ~80ms 音量线性淡出到 0 吃掉泄漏。 */
  let gaps = null;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC();
    const buf = await (await fetch(src)).arrayBuffer();
    const audio = await ctx.decodeAudioData(buf);
    const ch0 = audio.getChannelData(0), sr = audio.sampleRate, win = Math.round(0.02 * sr);
    const rmsAt = (t) => {
      const i0 = Math.max(0, Math.round(t * sr) - win / 2), i1 = Math.min(ch0.length, i0 + win);
      let s2 = 0; for (let i = i0; i < i1; i++) s2 += ch0[i] * ch0[i];
      return Math.sqrt(s2 / Math.max(1, i1 - i0));
    };
    gaps = [];
    for (let i = 0; i < body.length - 1; i++) {
      const b = body[i + 1].t;
      let vs = null, best = Infinity;
      for (let t = b; t <= b + 0.22; t += 0.02) {
        const r = rmsAt(t);
        if (r < 0.08 && vs === null) vs = t;
        if (r < best) best = r;
      }
      gaps.push(best < 0.08 ? vs : null);
    }
    ctx.close();
  } catch { gaps = null; }   // 解码失败不挡功能：退回 marks 口径
  const gapAt = (mi) => (gaps && mi > 0 && gaps[mi - 1] != null ? gaps[mi - 1] : Math.max(0, body[mi].t - 0.12));
  if (seq !== speakSeq) return null;   // decode/切点实测期间被切档/切诗/朗读抢占：过期引擎不得注册仲裁位（否则 au 顶掉现役引擎，一次 stopAudio 就打断它的 play()）
  /* 逐字高亮（与 speakLinesAudio 同口径）：播放中扫 marks 找当前字 → onChar(li, ci)；行结构对不上就静默关闭（背诵不因高亮回退） */
  let rowStarts = null;                // rowStarts[i]=正文行 i 首字的全局 mark 下标；null=高亮关闭
  let hiAt = () => {};
  if (rows && rows.length) {
    const rs = [headN];
    for (const t of rows) rs.push(rs[rs.length - 1] + voicedN(t));
    if (rs[rs.length - 1] === meta.chars.length) {
      rowStarts = rs;
      hiAt = (gk) => {
        if (gk < rs[0]) return;
        let j = 0;
        while (j + 1 < rs.length && rs[j + 1] <= gk) j++;
        onChar(j, rawAt(String(rows[j] ?? ""), gk - rs[j]));
      };
    }
  }
  const au = new Audio(src);
  audioEl = au;              // 挂 study 仲裁：外部 stopAudio/stopSpeak 可杀
  let cur = -1, tick = 0;
  const stopTick = () => { clearInterval(tick); tick = 0; };
  const stop = () => { stopTick(); if (audioEl === au) stopAudio(); };
  const tickLoop = (stopT, fromMi, onReach) => {   // 25ms 网格；逼近切点先淡出到 0 再 pause；播放中逐字高亮
    stopTick();
    tick = setInterval(() => {
      if (seq !== speakSeq || !audioEl) { stopTick(); return; }
      const t = au.currentTime;
      if (t >= stopT) {
        stopTick();
        try { au.pause(); } catch {}
        au.volume = 1;
        onReach();
      } else {
        if (t >= stopT - 0.08) au.volume = Math.max(0, (stopT - t) / 0.08);
        if (rowStarts) {
          let k = fromMi;
          while (k < body.length && body[k].t <= t) k++;
          if (k > fromMi) hiAt(headN + k - 1);
        }
      }
    }, 25);
  };
  const playFrom = (fromT, stopT, onReach, fromMi = 0) => {   // muted 起播 → play resolve 后 seek → seeked 确认再 unmute（三层坑口径）
    au.muted = true;
    const s = seq;
    au.play().then(() => {
      if (s !== seq) return;
      try { au.currentTime = fromT; } catch {}
      let done = false;
      const go = () => { au.muted = false; au.volume = 1; if (stopT != null) tickLoop(stopT, fromMi, onReach); };
      const fin = () => { if (!done) { done = true; au.removeEventListener("seeked", fin); go(); } };
      if (au.seeking) { au.addEventListener("seeked", fin); setTimeout(fin, 400); } else fin();
    }).catch(() => { if (s === seq && audioEl === au) fail("音频播放失败"); });   // audioEl 已换人/null=被外部仲裁正常清场（切档/切诗/朗读），别误报 fail 踩掉新档
  };
  const playSeg = (k) => {      // 播放第 k 停点段：挖字档停在被挖字前（from=上一停点=重读被挖字）；
                                // 句循环档（mode:"loop"）from=本句句首、停到下一句首前（=句末实测收音）
    const st = stops[k];
    const loop = st.mode === "loop";
    const fromMi = k === 0 ? 0 : (loop ? st.mi : stops[k - 1].mi);
    const fromT = k === 0 ? Math.max(0, body[0].t - 0.2) : gapAt(loop ? st.mi : stops[k - 1].mi);
    const toT = loop ? (k + 1 < stops.length ? gapAt(stops[k + 1].mi) : body[body.length - 1].t + 0.5) : gapAt(st.mi);
    playFrom(fromT, toT, () => onAsk(st, k + 1, stops.length), fromMi);
  };
  const advance = () => {
    cur++;
    if (cur >= stops.length) {   // 末段：最后一处重读后把剩余音频播完再收尾
      const lastMi = stops.length ? stops[stops.length - 1].mi : 0;
      playFrom(lastMi < body.length ? gapAt(lastMi) : 0, null, () => {}, lastMi);
      stopTick();
      tick = setInterval(() => {
        if (seq !== speakSeq || !audioEl) { stopTick(); return; }
        const t = au.currentTime;
        if (t >= body[body.length - 1].t + 0.5) { stop(); if (seq === speakSeq) onDone(); }
        else if (rowStarts) {
          let k = lastMi;
          while (k < body.length && body[k].t <= t) k++;
          if (k > lastMi) hiAt(headN + k - 1);
        }
      }, 50);
      return;
    }
    playSeg(cur);
  };
  const redo = () => {          // 重听当前停点段（句循环「重听这句」不限次）：cur 不变重放，播完再 onAsk
    if (cur < 0 || cur >= stops.length) return;
    playSeg(cur);
  };
  return { advance, redo, stop };
}

/* ---------------- 收藏与背诵（间隔复习 1/2/4/7/15 天） ---------------- */
export const INTERVALS = [1, 2, 4, 7, 15];
const slim = (p) => ({ title: p.title, author: p.author, dynasty: p.dynasty || "", lines: p.lines.slice(), source: p.source === "daily" ? "daily" : p.source || "textbook", dailyIndex: p.dailyIndex, tbIndex: p.tbIndex, classicIndex: p.classicIndex, grade: p.grade, volume: p.volume, place: p.place, lang: p.lang || "hans" });
export const favs = () => store.get("fav", {});
export function toggleFav(key, p) {
  const f = favs();
  if (f[key]) delete f[key]; else f[key] = { p: slim(p), at: Date.now() };
  store.set("fav", f);
  return !!f[key];
}
export const recites = () => store.get("recite", {});
export function reciteState(key, t = todayParts()) {
  const r = recites()[key];
  if (!r) return { state: "new" };
  if (r.stage >= INTERVALS.length) return { state: "done", r };
  return { state: dayNum(t.ymd) >= dayNum(r.next) ? "due" : "wait", r };
}
/** 打卡：第一次 = 已背；到期时 = 复习一次 */
export function checkIn(key, p, t = todayParts()) {
  const all = recites();
  const r = all[key] || { p: slim(p), stage: -1, log: [] };
  const st = reciteState(key, t).state;
  if (st === "wait" || st === "done") return { changed: false, r };
  r.stage += 1;
  r.log.push(t.ymd);
  r.next = r.stage < INTERVALS.length ? ymdOf(dayNum(t.ymd) + INTERVALS[r.stage]) : "";
  r.p = slim(p);
  all[key] = r;
  store.set("recite", all);
  return { changed: true, r };
}
export function dueList(t = todayParts()) {
  return Object.entries(recites()).filter(([k]) => reciteState(k, t).state === "due").map(([k, r]) => ({ key: k, ...r }));
}

/* ---------------- 朗读 · 内置真人音频（课本诗预生成，Fish Audio 对轨） ---------------- */
/* 每首课本诗带预生成 mp3 + 词级时间戳（audio/tb-NNN.mp3 + tb-NNN.json）：
   朗读优先播音频，时间戳驱动逐字高亮（比 speechSynthesis 的 boundary 更准）；
   没有音频的诗回退到下面的 Web Speech API 路径。 */
let audioEl = null, audioMetaCache = new Map();
export function stopAudio() {
  if (audioEl) { try { audioEl.pause(); } catch { /* ignore */ } audioEl = null; }
}
async function loadAudioMeta(url) {
  if (!audioMetaCache.has(url)) {
    audioMetaCache.set(url, fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  }
  return audioMetaCache.get(url);
}
/** 发音字符判定：非空白、非标点/符号——与 tools/fix_audio_meta.py 的 han_count 同一口径
 *  （lineStarts/marks 都按它编号），data-k 却是行内原始下标，两者靠 rawAt 换算。 */
const isVoiced = (c) => !/\s/.test(c) && !/[\p{P}\p{S}]/u.test(c);
/** 行内第 n 个发音字符的原始下标（data-k 口径）；行内含标点时与发音序号错位 */
const rawAt = (text, k) => {
  const chars = Array.from(String(text || ""));
  let seen = -1;
  for (let i = 0; i < chars.length; i++) if (isVoiced(chars[i]) && ++seen === k) return i;
  return chars.length;
};
/** 音频文本指纹：「标题，朝代，作者。」+ 正文连拼 的 SHA-1 前 12 位。
 *  与 tools/gen_audio.py 写入 sidecar 的 thash 同口径；播放前比对，不符回退系统语音（防错绑）。 */
export async function thashOf(s) {
  const text = `${s.title}，${s.dynasty || ""}，${s.author}。` + s.lines.join("");
  try {
    const buf = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 12);
  } catch { return ""; }   // 无 crypto.subtle 的环境：跳过校验
}
/**
 * 对轨朗读：marks=[{c,t}] 全部发音字符时刻（头部+正文连拼），行边界由传入的 lines/rows 自算
 * （sidecar 的 lineStarts 按生成时池数据切行，共享音频的其他池行数不同，勿用）。
 * lines 与 main.js speak() 的构造一致：[头部行(li=-9), 正文0(li=0), …]（单行朗读也带头部行）。
 * which="all" 读整首；数字读单行（正文行号）。loop 循环该窗口。
 */
export async function speakLinesAudio(lines, { src, metaUrl, thash = "", rows = null, which = "all", rate = 1, loop = false, onChar = () => {}, onEnd = () => {} } = {}) {
  stopSpeak(); stopAudio();
  const seq = speakSeq;                 // 立刻记下本批次号：加载期间再点停止会 ++，作废本次
  const row = which === "all" ? -1 : which;          // -1=整首；否则正文行号
  const fallback = () => speakLines(row >= 0 ? lines.filter((l) => l.li >= 0) : lines, { rate, loop, onChar, onEnd });   // 回退系统语音：单行朗读不带头部行
  const meta = await loadAudioMeta(metaUrl);
  if (seq !== speakSeq) return;         // 加载期间被停止/切诗：不再出声
  if (!meta || !meta.chars) return fallback();
  if (thash && meta.thash && thash !== meta.thash) return fallback();   // 音频与文本对不上（错绑/异文）：回退系统语音
  const marks = meta.chars;
  /* 行边界自算（勿用 sidecar 的 lineStarts）：marks 是「头部+正文连拼」的发音字符序列，
     行切分以传入的行文本为准。旧 lineStarts 按生成时的池数据切行（如课本池一句一行），
     共享音频的其他池（如今日池两句一行）行数不同，会高亮错行或越界丢高亮。 */
  const bodyRows = rows || lines.map((l) => l.text);   // 整首正文行文本；单行朗读时 main 必传
  const voicedN = (t) => [...String(t)].filter(isVoiced).length;
  const headN = lines[0].li === -9 ? voicedN(lines[0].text) : 0;
  const starts = [headN];               // starts[i] = 正文行 i 首字的全局 mark 下标；末项=哨兵
  for (const t of bodyRows) starts.push(starts[starts.length - 1] + voicedN(t));
  if (starts[starts.length - 1] !== marks.length) return fallback();   // 行结构/文本对不上：安全回退
  const fromC = row < 0 ? 0 : starts[row];
  const toC = row < 0 ? marks.length : (starts[row + 1] !== undefined ? starts[row + 1] : marks.length);
  const dur = marks[marks.length - 1].t + 0.8;
  const fromT = fromC < marks.length ? Math.max(0, marks[fromC].t - 0.12) : 0;
  const toT = toC < marks.length ? marks[toC].t : dur;
  const hi = (k) => {                   // marks 下标 → onChar(li, ci)，头部行走 li=-9 语义（ci=头部段全局序，DOM 按 data-hi 寻址）
    if (row >= 0) { onChar(row, rawAt(String(bodyRows[row] ?? ""), k - fromC)); return; }
    if (k < starts[0]) { onChar(-9, k); return; }   // 头部行（标题→朝代→作者）逐字亮
    let j = 0;
    while (j + 1 < starts.length && starts[j + 1] <= k) j++;
    onChar(j, rawAt(String(bodyRows[j] ?? ""), k - starts[j]));
  };
  const tick = () => {
    if (seq !== speakSeq || !audioEl) { clearInterval(timer); return; }   // 播放器没了：别留空转的定时器
    const t = audioEl.currentTime;
    let k = fromC;
    while (k < toC && marks[k].t <= t) k++;
    if (k > fromC) hi(k - 1);
    if (toT && t >= toT) { finish(); }
  };
  let timer = 0;
  const finish = () => {
    clearInterval(timer);
    if (loop && seq === speakSeq && audioEl) {
      audioEl.currentTime = fromT;
      timer = setInterval(tick, 50);    // 循环重播：重建高亮 tick（上面刚清掉了）
      audioEl.play().catch(() => {});
      return;
    }
    stopAudio();
    if (seq === speakSeq) { onChar(-1, -1); onEnd(); }
  };
  const au = new Audio(src);
  audioEl = au;
  au.playbackRate = Math.min(1.5, Math.max(0.5, rate));
  au.addEventListener("ended", finish);
  timer = setInterval(tick, 50);
  au.muted = true;                      // 静音起播推进加载：不 play 则 rs 停在 HAVE_METADATA，canplay 永不来（死锁）
  au.play().then(() => {
    if (seq !== speakSeq) return;       // 加载期间被切走/停止：不再出声
    try { au.currentTime = fromT; } catch {}   // play() resolve 时数据已就绪，seek 才生效；metadata 态 seek 会被弃掉从头播
    au.muted = false;
    if (fromC === 0) hi(0);
    if (fromT > 0.7) setTimeout(() => { // seek 生效校验：服务器不支持 Range（如 python http.server）时 Chromium 会拒掉
      if (seq !== speakSeq || au.currentTime > fromT - 0.5) return;   // seek 被拒=从头播，250ms 时 t 仍 ≈0
      stopAudio(); fallback();
    }, 250);
  }).catch(() => { stopAudio(); fallback(); });
}

/* ---------------- 朗读（Web Speech API，本地系统语音） ---------------- */
const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
let voice = null, voicesP = null;
function scoreVoice(v) {
  let s = 0;
  if (/^zh[-_]CN/i.test(v.lang) || /^cmn/i.test(v.lang)) s += 10;
  else if (/^zh/i.test(v.lang) && !/HK|TW|yue/i.test(v.lang)) s += 6;
  else if (/^zh/i.test(v.lang)) s += 1;
  if (/Xiaoxiao|Xiaoyi|Yunxi|Yunjian|Natural|Online/i.test(v.name)) s += 4;
  if (/Tingting|Ting-Ting|Google|普通话|Mandarin|Huihui|Yaoyao|Kangkang/i.test(v.name)) s += 2;
  if (v.localService) s += 1;
  return s;
}
/** 有没有可用的中文语音（等语音列表加载最多 1.5 秒） */
export function ttsReady() {
  if (!synth || typeof SpeechSynthesisUtterance === "undefined") return Promise.resolve(false);
  if (!voicesP) {
    voicesP = new Promise((res) => {
      const pick = () => {
        const vs = synth.getVoices().filter((v) => /^(zh|cmn)/i.test(v.lang));
        if (!vs.length) return false;
        voice = vs.sort((a, b) => scoreVoice(b) - scoreVoice(a))[0];
        return true;
      };
      if (pick()) return res(true);
      const t = setTimeout(() => res(pick()), 1500);
      synth.addEventListener && synth.addEventListener("voiceschanged", () => { if (pick()) { clearTimeout(t); res(true); } });
    });
  }
  return voicesP;
}
export const voiceName = () => (voice ? voice.name : "");

let speakSeq = 0, timer = null;
export function stopSpeak() {
  speakSeq++;
  clearInterval(timer); timer = null;
  try { synth && synth.cancel(); } catch { /* ignore */ }
  stopAudio();
}
export const speaking = () => !!audioEl || !!(synth && (synth.speaking || synth.pending));
/**
 * 依次读出若干行；onChar(li, ci) 用来高亮正在读的字（-1 表示结束）。
 * 支持 onboundary 的浏览器按真实位置走，否则按语速估算每个字的时长。
 */
export async function speakLines(lines, { rate = 0.9, loop = false, onChar = () => {}, onEnd = () => {} } = {}) {
  stopSpeak();
  const seq = speakSeq;
  await ttsReady();
  const sayOne = (li) => new Promise((res) => {
    const text = lines[li].text;
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.lang = voice ? voice.lang : "zh-CN";
    u.rate = rate;
    let gotBoundary = false;
    const chars = Array.from(text);
    const per = Math.max(140, 300 / rate);
    u.onstart = () => {
      if (seq !== speakSeq) return;
      let i = 0;
      onChar(lines[li].li, 0);
      clearInterval(timer);
      timer = setInterval(() => {
        if (gotBoundary || seq !== speakSeq) { clearInterval(timer); return; }
        i++;
        while (i < chars.length && !HAN.test(chars[i])) i++;
        if (i < chars.length) onChar(lines[li].li, i); else clearInterval(timer);
      }, per);
    };
    u.onboundary = (e) => {
      if (seq !== speakSeq || typeof e.charIndex !== "number") return;
      gotBoundary = true;
      // charIndex 是 UTF-16 下标；诗句都是基本平面的汉字，可直接当字序用
      onChar(lines[li].li, Array.from(text.slice(0, e.charIndex)).length);
    };
    u.onend = u.onerror = () => { clearInterval(timer); res(); };
    synth.speak(u);
  });
  do {
    for (let i = 0; i < lines.length; i++) {
      if (seq !== speakSeq) return;
      await sayOne(i);
      if (seq !== speakSeq) return;
      await new Promise((r) => setTimeout(r, 260));
    }
  } while (loop && seq === speakSeq);
  if (seq === speakSeq) { onChar(-1, -1); onEnd(); }
}

/* ---------------- 相关的诗 ---------------- */
const IMAGERY = Array.from("月春秋雨雪山水江花柳风乡酒夜云舟雁梅鸟");
export function related(cur, pool, n = 4) {
  const keyOf = (d) => d.t + "|" + d.a;
  const tagsOf = (k) => Object.entries((CATALOG_REF && CATALOG_REF.themes) || {}).filter(([, ks]) => ks.includes(k)).map(([t]) => t);
  const curKey = cur.title + "|" + cur.author;
  const curTags = tagsOf(curKey);
  const curText = cur.title + cur.lines.join("");
  return pool.map((d, i) => {
    if (keyOf(d) === curKey || (d.t === cur.title && d.a === cur.author)) return null;
    let s = 0;
    const why = [];
    if (d.a === cur.author) { s += 3; why.push("同一位诗人"); }
    const shared = tagsOf(keyOf(d)).filter((t) => curTags.includes(t));
    if (shared.length) { s += 2 * shared.length; why.push(shared[0]); }
    const text = d.t + d.lines.join("");
    const img = IMAGERY.filter((c) => curText.includes(c) && text.includes(c));
    s += Math.min(img.length, 3) * 0.8;
    if (!why.length && img.length) why.push("都写到「" + img[0] + "」");
    return s >= 1.6 ? { i, s, why: why[0] || "", d } : null;
  }).filter(Boolean).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, n);
}
// 分类数据由 main 注入（避免模块间循环依赖）
let CATALOG_REF = null;
export function setCatalog(c) { CATALOG_REF = c; }
