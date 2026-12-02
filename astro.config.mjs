import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  // 域名注册并绑定后即生效；sitemap 用它生成绝对 URL
  site: 'https://onemac.fun',
  integrations: [sitemap()],
});
