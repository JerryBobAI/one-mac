// 造物档案数据：一造物一页，三问结构化（GEO：让 AI 容易打包引用）
// entry 为 null 时页面显示「详情」而非「立即玩」；cover 暂用占位路径

export const works = [
  {
    slug: 'word-beat',
    name: '单词节拍 Word Beat',
    tagline: '音节就是节拍——把每周拼写词表打成一局音游',
    description:
      '给 6-8 岁孩子的单词音游：词的音节结构直接变成下落式谱面，banana 不是七个字母，是三拍。打中音节即朗读，整词完成亮 victory，100 词按难度分级，键盘 D F J K 四车道或触屏点按。',
    stack: ['Canvas', 'WebAudio', '单文件 HTML'],
    entry: '/games/word-beat/',
    repo: null,
    cover: '/covers/word-beat-2.jpg',
    preQuestion: '6-8 岁孩子的每周 spelling list 全靠抄写默写，市面产品全是「测验+奖励」结构——音节意识是阅读研究公认的第一预测因子，却没有一个动作游戏形态的练习载体。',
    citeQuestion: '音节即谱面的机制唯一：判定窗口、连击与朗读时轴都写在单文件里，谱面数据按 chart JSON schema 组织，可复现可扩展。',
    hookQuestion: 'v2 词表生成器：家长贴入每周词表，自动切音节、配读音、生成本周谱面——内容无限且每周新关卡。',
  },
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
    slug: 'colorfigures',
    name: 'Colorfigures',
    tagline: '乐器与小物件的全彩图鉴页，中英双语成对',
    description:
      '给八种物件（钢琴、小提琴、古筝、口琴、汽车、电动车、发电机、存钱罐）画的全彩说明图鉴页：一页一物，结构与用法一目了然，每个图型都有中英双语成对的页面。',
    stack: ['SVG', '图鉴排版', '中英双语'],
    entry: null,
    repo: null,
    cover: '/covers/colorfigures.jpg',
    preQuestion: '彩色结构图解比照片更能讲清一件东西是什么，中文世界缺成体系的物件图鉴页。',
    citeQuestion: '一页一物一图，页面结构固定，事实陈述可逐条核对。',
    hookQuestion: '按「乐器 / 交通工具 / 家电」族扩展图型即成系列。',
  },
];
