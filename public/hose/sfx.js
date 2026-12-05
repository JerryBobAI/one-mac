// rubber-hose 外挂音效：WebAudio 程序化合成，零素材。
// 组件库本身只有视觉拟声符号（core.js 的 sfx 是绘制函数），这里补真声音。
// AudioContext 在用户手势内创建/resume，符合 autoplay 政策；document 级委托，不改 vendor 文件。
(() => {
  let ctx;
  const ac = () => (ctx ??= new (window.AudioContext || window.webkitAudioContext)());
  const arm = () => { const c = ac(); if (c.state === 'suspended') c.resume(); return c; };

  // 拳头闷响：低频正弦快速下扫
  function bop() {
    const c = arm(), t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(55, t + .09);
    g.gain.setValueAtTime(.5, t);
    g.gain.exponentialRampToValueAtTime(.001, t + .12);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + .13);
  }

  // 弹簧回弹：三角波上滑
  function boing(delay = .09) {
    const c = arm(), t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(420, t + .16);
    g.gain.setValueAtTime(.25, t);
    g.gain.exponentialRampToValueAtTime(.001, t + .18);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + .19);
  }

  // 拨杆咔哒：高通短噪声脉冲
  function switchClick() {
    const c = arm(), t = c.currentTime;
    const b = c.createBuffer(1, 1200, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = b; f.type = 'highpass'; f.frequency.value = 1800; g.gain.value = .35;
    s.connect(f).connect(g).connect(c.destination); s.start(t);
  }

  // 烤面包弹出：「叮」正弦双音 + 轻弹簧
  function ding() {
    const c = arm(), t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(660, t);
    o.frequency.setValueAtTime(880, t + .07);
    g.gain.setValueAtTime(.22, t);
    g.gain.exponentialRampToValueAtTime(.001, t + .22);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + .23);
    boing(.16);
  }

  // 卡片轻点：短促 pop（比 bop 干脆）
  function pop() {
    const c = arm(), t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(320, t);
    o.frequency.exponentialRampToValueAtTime(90, t + .07);
    g.gain.setValueAtTime(.3, t);
    g.gain.exponentialRampToValueAtTime(.001, t + .09);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + .1);
  }

  document.addEventListener('pointerdown', (e) => {
    if (e.target.closest?.('hose-button')) { arm(); bop(); boing(); }
  }, true);
  document.addEventListener('click', (e) => {
    if (e.target.closest?.('hose-toggle')) { arm(); switchClick(); boing(.02); }
    else if (e.target.closest?.('a.card, .linklike')) { arm(); pop(); }
  }, true);

  // 组件台词音：say() → emit('hose:line')，composed 冒泡出 shadow DOM
  document.addEventListener('hose:line', (e) => {
    const t = e.target?.tagName;
    if (t === 'HOSE-BUTTON') return;            // 已有 bop+boing，不叠加
    if (t === 'HOSE-TOAST') { arm(); ding(); }  // 烤面包弹出
    else { arm(); pop(); }                      // 点星、进度重放、打字
  });
})();
