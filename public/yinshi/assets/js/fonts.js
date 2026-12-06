// 诗文字体（只作用于中间的诗笺 .card，见 yinshi.css 的 :root[data-font=…] .card；页面其余部分固定用默认朱雀仿宋）。
// 全部本地托管（tools/selfhost_fonts.py 下载 CSS 与分片并改写本地路径），只加载选中的那一种
// （按需注入 <link>）；每份 CSS 按 unicode-range 分片，浏览器只下载用到的字所在分片。
// <head> 里的内联脚本会在首屏前读出选择并设好 data-font（和这里的 href 保持一致），避免闪烁。
import * as store from "./store.js";

export const FONTS = {
  fang:     { name: "仿宋", note: "朱雀仿宋", family: "Zhuque Fangsong", href: "fonts/zhuque-fangsong/zhuque-fangsong.css" },
  song:     { name: "宋体", note: "思源宋体", family: "Noto Serif SC", href: "fonts/song/song.css" },
  kai:      { name: "楷体", note: "霞鹜文楷", family: "LXGW WenKai", href: "fonts/kai/kai.css" },
  hei:      { name: "黑体", note: "思源黑体", family: "Noto Sans SC", href: "fonts/hei/hei.css" },
  xiaowei:  { name: "小薇", note: "站酷小薇", family: "ZCOOL XiaoWei", href: "fonts/xiaowei/xiaowei.css" },
  mashan:   { name: "毛笔", note: "马善政楷书", family: "Ma Shan Zheng", href: "fonts/mashan/mashan.css" },
  kuaile:   { name: "快乐", note: "站酷快乐体", family: "ZCOOL KuaiLe", href: "fonts/kuaile/kuaile.css" },
  longcang: { name: "行书", note: "龙藏体", family: "Long Cang", href: "fonts/longcang/longcang.css" },
};
export const DEFAULT = "fang";

export function current() {
  const k = store.get("font", DEFAULT);
  return FONTS[k] ? k : DEFAULT;
}

function addCss(id, href) {
  if (document.getElementById(id)) return;
  const l = document.createElement("link");
  l.rel = "stylesheet"; l.id = id; l.href = href;
  document.head.appendChild(l);
}
function ensureLink(key) {
  const f = FONTS[key];
  if (f && f.href) addCss("font-" + key, f.href);
}

export function apply(key = current()) {
  if (!FONTS[key]) key = DEFAULT;
  ensureLink(key);
  if (key === DEFAULT) delete document.documentElement.dataset.font;
  else document.documentElement.dataset.font = key;
}

export function choose(key) {
  if (!FONTS[key]) return;
  store.set("font", key);
  apply(key);
}

// 设置面板打开时：给每个字体按钮载入它的 CSS（分片按需，按钮上两个字只拉所在分片）
export function loadPreviews() {
  for (const k of Object.keys(FONTS)) ensureLink(k);
}

// 导出图片 / 打印前，确保选中字体里要用到的字已经下好
export async function ready(text = "") {
  if (!document.fonts || !document.fonts.load) return;
  const f = FONTS[current()];
  const sample = Array.from(new Set(Array.from(text + "吟诗"))).join("");
  try {
    await Promise.race([
      document.fonts.load(`400 32px "${f.family}"`, sample),
      new Promise((r) => setTimeout(r, 6000)),
    ]);
    await document.fonts.ready;
  } catch { /* 字体失败就用回退字体 */ }
}
