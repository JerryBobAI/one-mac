// 大资产路由 → R2（onemac-audio 桶）：不上 git 的音频/游戏资产，线上请求
// 未命中 assets 时由这里兜底读 R2。本地预览不受影响（serve-all 伺服的
// 项目源仓库/本地副本是真实文件）。
//   /yinshi/audio/          吟诗朗读 308MB（鲍师傅 TTS + 词级时间戳）
//   /word-beat/voice/       单词节拍语音 83MB（651 词 / 5678 clips）
//   /otherworld-ride/assets/ 骑行游戏 GLB 模型 / BGM / 音效 12MB
// /api/notes → KV 留言板「给工友留活儿」（2026-12-06）。防恶意脚本三道闸：
// KV 只存纯文本字段、API 只吐 JSON、前端 textContent 渲染（无 innerHTML 路径）；
// Turnstile 人机验证 + per-IP 每日限流防刷（KV 免费档 1000 写/天本身也是熔断）。
const R2_ROUTES = {
  "/yinshi/audio/": "yinshi/audio/",
  "/word-beat/voice/": "word-beat/voice/",
  "/otherworld-ride/assets/": "otherworld-ride/assets/",
};
const TYPES = {
  ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".json": "application/json",
  ".glb": "model/gltf-binary", ".png": "image/png", ".svg": "image/svg+xml",
};

const NOTE_MAX = 140; // 留言正文上限（短句墙）
const NOTE_IP_DAILY = 3; // 每 IP 每日写入上限
const NOTES_LIST = 20; // GET 返回条数
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,OPTIONS",
  "access-control-allow-headers": "content-type",
};

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    for (const [path, keyPrefix] of Object.entries(R2_ROUTES)) {
      if (url.pathname.startsWith(path)) return r2Get(env, keyPrefix + url.pathname.slice(path.length - 1));
    }
    if (url.pathname === "/api/notes") return notes(req, env);
    return env.ASSETS.fetch(req);
  },
};

async function r2Get(env, key) {
  const obj = await env.AUDIO.get(key);
  if (!obj) return new Response("Not found", { status: 404 });
  const ext = key.slice(key.lastIndexOf("."));
  const headers = new Headers({
    "Cache-Control": "public, max-age=31536000, immutable",
    "Content-Type": TYPES[ext] || "application/octet-stream",
  });
  return new Response(obj.body, { headers });
}

const jsonRes = (obj, status, extra = {}) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { ...CORS, "content-type": "application/json", ...extra },
  });

async function notes(req, env) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

  if (req.method === "GET") {
    // KV 最终一致：刚写入的留言几秒内可能不出现，留言墙场景可接受
    const items = [];
    const it = await env.NOTES.list({ prefix: "note:", limit: NOTES_LIST });
    for (const k of it.keys) {
      const v = await env.NOTES.get(k.name);
      if (!v) continue;
      try {
        items.push(JSON.parse(v));
      } catch { /* 烂行跳过 */ }
    }
    return jsonRes({ notes: items }, 200, { "cache-control": "no-cache" });
  }

  if (req.method !== "POST") return jsonRes({ error: "method" }, 405);

  let body;
  try {
    body = await req.json();
  } catch {
    return jsonRes({ error: "bad-json" }, 400);
  }
  // 纯文本闸：trim 后非空、≤140、不收任何其他字段
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text || text.length > NOTE_MAX) return jsonRes({ error: "bad-text" }, 400);
  const token = typeof body?.cfToken === "string" ? body.cfToken : "";
  if (!token) return jsonRes({ error: "no-token" }, 400);

  // Turnstile 第一道闸：无 token / 假 token 的脚本流量进不了 KV 写
  const ip = req.headers.get("cf-connecting-ip") || "0.0.0.0";
  let vj = null;
  try {
    const vr = await fetch(SITEVERIFY, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }),
    });
    vj = await vr.json();
  } catch { /* siteverify 网络错误按拒绝处理 */ }
  if (!vj?.success) return jsonRes({ error: "challenge-failed" }, 403);

  // per-IP 每日限流（读改写有竞态，留言场景可容忍；TTL 一天自动清零）
  const day = new Date().toISOString().slice(0, 10);
  const rlKey = `rl:${ip}:${day}`;
  const n = parseInt((await env.NOTES.get(rlKey)) || "0", 10);
  if (n >= NOTE_IP_DAILY) return jsonRes({ error: "rate-limited" }, 429);
  await env.NOTES.put(rlKey, String(n + 1), { expirationTtl: 86400 });

  // inverse-ts 前缀：list 天然新→旧，不用排序
  const at = Date.now();
  const key = `note:${(9999999999999 - at).toString().padStart(13, "0")}:${Math.random().toString(36).slice(2, 8)}`;
  await env.NOTES.put(key, JSON.stringify({ t: text, at }));
  return jsonRes({ ok: true }, 201);
}
