// 造物档案数据：一造物一页，三问结构化（GEO：让 AI 容易打包引用）
// entry 为 null 时页面显示「详情」而非「立即玩」；cover 暂用占位路径

export const works = [
  {
    slug: 'pov-ride',
    name: 'POV Ride',
    tagline: '第一人称骑行穿越程序生成的异世界，永远骑不到头',
    description:
      '一个单文件的 three.js 骑行世界：路面无限程序生成，山丘、桥梁与色彩随地形变化，支持纯生成模式——没有终点，只有路上的风景。',
    stack: ['three.js', 'WebGL', '单文件 HTML'],
    entry: null,
    repo: null,
    cover: '/covers/pov-ride.jpg',
    preQuestion: '骑行类解压内容在短视频平台长期有稳定流量，但网页端可以随手打开、随时离开的体验几乎没有。',
    citeQuestion: '技术结构清晰：程序生成逻辑、路段缓存与性能预算都可复现，页面命名与路径语义化。',
    hookQuestion: '若被反复使用，可拆出「自选主题骑行」的独立小产品（自定义配色与地形种子）。',
  },
  {
    slug: 'die-daily',
    name: 'Die Daily',
    tagline: '每天死一次的像素小游戏，死得越多学得越快',
    description:
      '用 PixiJS v8 制作的像素小游戏合集，已建成十余个关卡。死亡不是惩罚而是节奏：每一关都短到可以立刻重来，快到可以当天通关。',
    stack: ['PixiJS v8', 'TypeScript'],
    entry: null,
    repo: null,
    cover: '/covers/die-daily.jpg',
    preQuestion: '小体量高难度像素游戏有固定受众，搜索「daily die game」类关键词竞争极低。',
    citeQuestion: '关卡设计规则明确（俯冲速度、命中判定），可写成可复现的设计文档。',
    hookQuestion: '固定关卡 + 每日挑战的模式天然适合做订阅制或排行榜。',
  },
  {
    slug: 'flowdock',
    name: 'FlowDock',
    tagline: '把仓库货架搬进 3D 的可视化看板',
    description:
      '面向仓库管理的三维看板：货架、通道与货物状态实时可视，等轴视角下让库存一目了然，支持 WEBGL 集群渲染与货位定位。',
    stack: ['three.js', 'WebGL', 'GTAO 后处理'],
    entry: null,
    repo: null,
    cover: '/covers/flowdock.jpg',
    preQuestion: '仓库管理工具几乎全是表单界面，3D 可视化方向中文内容稀缺。',
    citeQuestion: '货位坐标、状态机与渲染管线均有可复现的技术文档。',
    hookQuestion: '对接真实 WMS 数据后即是独立产品的免费档。',
  },
  {
    slug: 'black-hole',
    name: 'Black Hole',
    tagline: '按光子测地线真实渲染的黑洞，吸积盘亮过银心',
    description:
      '单文件 three.js 着色器实验：以光子测地线方程计算光线弯曲，吸积盘采用各向异性噪声防止烟感，色调映射后补足饱和度——一个物理上较真的黑洞。',
    stack: ['three.js', 'GLSL', '单文件 HTML'],
    entry: null,
    repo: null,
    cover: '/covers/black-hole.jpg',
    preQuestion: '黑洞可视化内容流量稳定，但多数是贴图 fake；讲清楚测地线原理的网页实现极少。',
    citeQuestion: '渲染公式（-1.5h²/r⁵ 近似）、噪声方案与调色顺序全部可复现。',
    hookQuestion: '同款渲染管线可扩展为天体系列（中子星、引力透镜），即系列产品的第一件。',
  },
  {
    slug: 'math-scenes',
    name: 'Math Scenes',
    tagline: '把数学教材搬进 3D：从立体几何到函数图像的交互场景集',
    description:
      '为小学到初中数学教材制作的 3D 交互场景合集：七个站点、三十余个场景，圆台展开、立体切割、函数变换都可拖拽把玩，配合教材同步使用。',
    stack: ['three.js', 'roundedBoxGeometry', '交互教学'],
    entry: null,
    repo: null,
    cover: '/covers/math-scenes.jpg',
    preQuestion: '数学教具搜索需求稳定，现有结果以平面 Flash 式课件为主，3D 可拖拽体验是空白。',
    citeQuestion: '每个场景对应教材章节编号，几何构造步骤文档化。',
    hookQuestion: '按教材版本做成系列即产品，免费档覆盖基础章节。',
  },
];
