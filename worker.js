// /yinshi/audio/* → R2（onemac-audio 桶，key 前缀 yinshi/audio/）。
// 吟诗的预生成朗读音频（308MB）不上 git：CF 构建机的 assets 没有这个
// 目录，线上音频请求未命中 assets 时由这里兜底读 R2。本地预览不受影响
// （serve-all 伺服的 site/audio 是真实文件）。
const AUDIO_PREFIX = "/yinshi/audio/";
const TYPES = { ".mp3": "audio/mpeg", ".json": "application/json" };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith(AUDIO_PREFIX)) return env.ASSETS.fetch(req);
    const key = "yinshi/audio" + url.pathname.slice(AUDIO_PREFIX.length - 1);
    const obj = await env.AUDIO.get(key);
    if (!obj) return new Response("Not found", { status: 404 });
    const ext = key.slice(key.lastIndexOf("."));
    const headers = new Headers({
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Type": TYPES[ext] || "application/octet-stream",
    });
    return new Response(obj.body, { headers });
  },
};
