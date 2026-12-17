/* ============================================================
   星塵防線 Starfall — 手機優先太空射擊
   單檔遊戲核心：迴圈 / 觸控 / 敵人 / 道具 / 魔王 / 粒子 / 音效
   ============================================================ */
(() => {
"use strict";

// ---------- 畫布與尺寸 ----------
const canvas = document.getElementById("game");
// Every frame covers the screen, so the large display canvas needs no alpha channel.
const ctx = canvas.getContext("2d", { alpha: false });
const FONT_DISPLAY = '"Copperplate", "Georgia", "Baskerville", "PingFang TC", "Microsoft JhengHei", serif';
const FONT_UI = '"Georgia", "Baskerville", "PingFang TC", "Microsoft JhengHei", serif';
let DPR = 1, W = 0, H = 0, scale = 1, SAFE = { top: 0, right: 0, bottom: 0, left: 0 };

// Pre-baked 128x128 monochrome celluloid grain tile (zero per-frame ImageData cost).
const filmGrainCanvas = (() => {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  const g = c.getContext("2d");
  const img = g.createImageData(128, 128), d = img.data;
  let s = 19341937;
  for (let i = 0; i < d.length; i += 4) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const v = (s >>> 24) & 255;
    const shade = v > 150 ? 250 : v < 100 ? 22 : 138;
    d[i] = shade; d[i + 1] = Math.max(0, shade - 8); d[i + 2] = Math.max(0, shade - 18);
    d[i + 3] = v > 185 || v < 65 ? 92 : 28;
  }
  g.putImageData(img, 0, 0);
  return c;
})();
let filmGrainPattern = null;
// Stepped 12fps animation-on-twos cel-boil micro-offset (purely visual; never affects hitboxes).
function celBoil(seed) {
  const f = Math.floor(G.time * 12) + (seed | 0) * 7;
  const h1 = Math.sin(f * 12.9898) * 43758.5453;
  const h2 = Math.sin(f * 78.233) * 43758.5453;
  return {
    dx: ((h1 - Math.floor(h1)) - 0.5) * 1.1 * scale,
    dy: ((h2 - Math.floor(h2)) - 0.5) * 1.1 * scale,
    rot: ((h1 - Math.floor(h1)) - 0.5) * 0.022,
  };
}

function readSafeInsets() {
  const d = document.createElement("div");
  d.style.cssText =
    "position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;" +
    "padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);";
  document.body.appendChild(d);
  const cs = getComputedStyle(d);
  const r = {
    top: parseFloat(cs.paddingTop) || 0,
    right: parseFloat(cs.paddingRight) || 0,
    bottom: parseFloat(cs.paddingBottom) || 0,
    left: parseFloat(cs.paddingLeft) || 0,
  };
  d.remove();
  return r;
}

function resize() {
  // Do not squeeze a live portrait battle into the short landscape rotation prompt.
  if (W && window.starfallOrientationBlocked) return;
  const box = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(box.width || window.innerWidth));
  const h = Math.max(1, Math.round(box.height || window.innerHeight));
  // Cap backing-store cost on large Retina tablets; controls stay in CSS pixels.
  const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.max(1, Math.sqrt(2400000 / (w * h))));
  const insets = readSafeInsets();
  if (w === W && h === H && DPR === ratio && Object.keys(SAFE).every(k => SAFE[k] === insets[k])) return;
  W = w; H = h; DPR = ratio; SAFE = insets;
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  scale = clamp(W / 420, 0.72, 2.0);
  bgGrad = null;   // 尺寸改變，下一幀重建背景漸層
  mapCanvas = null; mapScrollCanvas = null; mapVeilCanvas = null; mapLayerStage = -1;   // 地圖預繪層依尺寸重建
  weatherStage = -1; weatherParticles.length = 0;
  terrainFlowStage = -1; terrainFlowParticles.length = 0;
  layoutButtons();
  if (player) {
    constrainPlayerToControls(player.x, player.y);
    player.bank = 0; player.bankSpeed = 0; player.bankSampleX = player.x;
    syncWingmen(true);
  }
}
let resizePending = false;
function scheduleResize() {
  if (resizePending) return;
  resizePending = true;
  requestAnimationFrame(() => { resizePending = false; resize(); });
}
window.addEventListener("resize", scheduleResize);
window.visualViewport?.addEventListener("resize", scheduleResize);
window.addEventListener("starfall:orientation-block", scheduleResize);
window.addEventListener("orientationchange", () => setTimeout(scheduleResize, 200));

// ---------- 工具 ----------
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const choice = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
function circleHit(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, r = a.r + b.r;
  return dx * dx + dy * dy <= r * r;
}
const drillParams = new URLSearchParams(location.search);
const counterDrill = drillParams.get("practice") === "counter";
const drillSave = counterDrill || (drillParams.has("sftest") && drillParams.get("sfscene") === "counter") ? new Map() : null;
function store(key, val) {
  if (drillSave) { drillSave.set(key, String(val)); return; }
  try { localStorage.setItem(key, val); } catch (e) {}
}
function load(key, def) {
  if (drillSave) {
    if (drillSave.has(key)) return drillSave.get(key);
    if (key !== "starfall_muted" && key !== "starfall_haptics") return def;
  }
  try { const v = localStorage.getItem(key); return v == null ? def : v; } catch (e) { return def; }
}
// 原地壓縮陣列（保留 keep 為真者），避免每幀用 .filter() 配置新陣列
function compact(arr, keep) { let n = 0; for (let i = 0; i < arr.length; i++) if (keep(arr[i])) arr[n++] = arr[i]; arr.length = n; }

// ---------- 音訊引擎：完整 BGM + 即時合成戰鬥音效 ----------
const Sound = {
  ctx: null, master: null, sfx: null, weapon: null, music: null, musicEq: null, noiseBuf: null,
  musicMain: null, musicBoss: null, bossMusicEq: null, _bossOn: false,
  musicScene: null, counterBass: null, _sceneOn: false,
  muted: load("starfall_muted", "0") === "1",
  lastImpact: -1, lastBigPop: -1, lastTeslaSfx: -99, lastAlertSfx: -99,
  bgmBpm: 130,
  bgmBase: 0.50,
  bgmBuffer: null, bgmSource: null, bgmLoading: false, bgmFailed: false,
  bossBgmBuffer: null, bossBgmSource: null, bossBgmLoading: false, bossBgmFailed: false,
  musicDuckUntil: 0, musicDuckDepth: 1,
  beatLen: 60 / 130, beatAnchor: 0, beatIndex: 0, anchorLocked: false,
  bossSfxAt: [-99, -99, -99, -99, -99, -99],

  init() {
    if (this.ctx) { this.wake(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.88;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.knee.value = 8; comp.ratio.value = 7;
    comp.attack.value = 0.002; comp.release.value = 0.22;
    this.master.connect(comp); comp.connect(this.ctx.destination);

    // 武器重複聲壓低，提示/受傷/魔王聲走前景；BGM 留出中頻空間給戰鬥資訊。
    this.sfx = this.ctx.createGain(); this.sfx.gain.value = 0.9; this.sfx.connect(this.master);
    this.weapon = this.ctx.createGain(); this.weapon.gain.value = 0.46; this.weapon.connect(this.sfx);
    // music = 共用 duck 匯流排（沿用原本 bgmBase／duckMusic 全套邏輯，行為不變）；
    // musicMain／musicBoss 是掛在 duck 匯流排「之下」的獨立 0..1 混音層，
    // 兩層各自對應一首完整不同的曲子（非同曲分軌），魔王戰只是把混音權重交叉淡化過去，
    // 不會跟 duckMusic() 對 music.gain 的既有自動化互搶。
    // musicScene = 「這個畫面該不該有音樂」的獨立開關層（大廳/機庫/結算＝0、戰鬥中＝1）。
    // 刻意獨立於 music.gain(duckMusic) 與 musicMain/musicBoss.gain(syncBossMusic)，三者各自排程不互搶；
    // 兩首曲子的 BufferSource 全程不停（beatAnchor 拍點時鐘要連續），大廳只是把這層拉到 0。
    this.musicScene = this.ctx.createGain(); this.musicScene.gain.value = 0.68; this.musicScene.connect(this.master);
    this._sceneOn = 0.68;
    // Normally transparent; the red cannon's latch briefly cuts kick/bass weight
    // without stopping the shared soundtrack/firing clock or muffling warning SFX.
    this.counterBass = this.ctx.createBiquadFilter();
    this.counterBass.type = "lowshelf"; this.counterBass.frequency.value = 430;
    this.counterBass.gain.value = 0; this.counterBass.connect(this.musicScene);
    this.music = this.ctx.createGain(); this.music.gain.value = this.bgmBase; this.music.connect(this.counterBass);
    this.musicEq = this.ctx.createBiquadFilter();
    this.musicEq.type = "lowpass"; this.musicEq.frequency.value = 14500; this.musicEq.Q.value = 0.4;
    this.musicMain = this.ctx.createGain(); this.musicMain.gain.value = 1; this.musicMain.connect(this.music);
    this.musicEq.connect(this.musicMain);
    this.bossMusicEq = this.ctx.createBiquadFilter();
    this.bossMusicEq.type = "lowpass"; this.bossMusicEq.frequency.value = 14500; this.bossMusicEq.Q.value = 0.4;
    this.musicBoss = this.ctx.createGain(); this.musicBoss.gain.value = 0; this.musicBoss.connect(this.music);
    this.bossMusicEq.connect(this.musicBoss);

    const n = Math.round(this.ctx.sampleRate * 0.75);
    this.noiseBuf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;
    this.beatLen = 60 / this.bgmBpm;
    this.beatAnchor = this.ctx.currentTime + 0.08;
    this.startMusic();
    this.startBossMusic();
  },
  resume() {
    const a = this.ctx;
    // 部分行動瀏覽器在電話／鎖屏後是 interrupted；使用者點「繼續」時也要恢復這種狀態。
    if (a && (a.state === "suspended" || a.state === "interrupted")) a.resume()?.catch?.(() => {});
  },
  sleep() { if (this.ctx && this.ctx.suspend && this.ctx.state !== "closed") this.ctx.suspend()?.catch?.(() => {}); },
  wake() {
    if (!this.ctx) return;
    this.resume();
    this.startMusic();
    this.startBossMusic();
  },
  stopMusic() {
    if (this.bgmSource) { try { this.bgmSource.stop(); } catch (e) {} }
    this.bgmSource = null;
  },
  // 兩首曲子都各自 loop=true 常駐播放（boss 層預設 gain=0 靜音掛底），魔王戰只是交叉淡化混音權重
  // （見 syncBossMusic）。這裡算出「加入播放」的起點：誰先解碼完就把 beatAnchor 釘死一次，
  // 另一首晚到就用同一個 anchor 換算 buffer 內的正確 offset 續播，兩首曲子的拍點才會對在同一格。
  joinAnchor(bufferDuration) {
    const now = this.ctx.currentTime;
    if (this.anchorLocked) {
      const startAt = now + 0.02;
      const offset = ((startAt - this.beatAnchor) % bufferDuration + bufferDuration) % bufferDuration;
      return { startAt, offset };
    }
    const startAt = now + 0.08;
    this.beatAnchor = startAt;
    this.anchorLocked = true;
    return { startAt, offset: 0 };
  },
  startMusic() {
    if (!this.ctx || this.bgmSource || this.bgmLoading || this.bgmFailed) return;
    this.bgmLoading = true;
    Promise.resolve(this.bgmBuffer || window.StarfallScore.render(this.ctx, this.bgmBpm, false))
      .then((buffer) => {
        if (!this.ctx || this.bgmSource) return;
        this.bgmBuffer = buffer;
        const src = this.ctx.createBufferSource();
        src.buffer = buffer; src.loop = true; src.connect(this.musicEq);
        this.beatLen = 60 / this.bgmBpm;
        const { startAt, offset } = this.joinAnchor(buffer.duration);
        this.beatIndex = 0;
        this.bgmSource = src;
        src.onended = () => { if (this.bgmSource === src) this.bgmSource = null; };
        src.start(startAt, offset);
      })
      .catch((err) => {
        this.bgmFailed = true;
        console.warn("Starfall BGM unavailable; using silent beat clock.", err);
      })
      .finally(() => { this.bgmLoading = false; });
  },
  startBossMusic() {
    if (!this.ctx || this.bossBgmSource || this.bossBgmLoading || this.bossBgmFailed) return;
    this.bossBgmLoading = true;
    Promise.resolve(this.bossBgmBuffer || window.StarfallScore.render(this.ctx, this.bgmBpm, true))
      .then((buffer) => {
        if (!this.ctx || this.bossBgmSource) return;
        this.bossBgmBuffer = buffer;
        const src = this.ctx.createBufferSource();
        src.buffer = buffer; src.loop = true; src.connect(this.bossMusicEq);
        const { startAt, offset } = this.joinAnchor(buffer.duration);
        this.bossBgmSource = src;
        src.onended = () => { if (this.bossBgmSource === src) this.bossBgmSource = null; };
        src.start(startAt, offset);
      })
      .catch((err) => {
        this.bossBgmFailed = true;
        console.warn("Starfall boss BGM unavailable; boss fights will keep the main track.", err);
      })
      .finally(() => { this.bossBgmLoading = false; });
  },
  // 魔王戰只交叉淡化 musicMain/musicBoss 這層混音權重，跟 duckMusic() 操作的 music.gain（共用 duck 匯流排）
  // 完全分開，兩者不會互搶同一個 AudioParam 的排程。
  // 大廳/機庫/排行/結算靜音，進戰鬥（含教學）才淡入音樂。曲子本身不停，只切這層混音權重。
  syncMusicScene(target) {
    if (!this.ctx || !this.musicScene) return;
    const level = typeof target === "number" ? clamp(target, 0, 1) : (target ? 1 : 0);
    if (this._sceneOn === level) return;
    this._sceneOn = level;
    const t = this.ctx.currentTime, g = this.musicScene.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(level, t + 0.35);
  },
  syncBossMusic(active) {
    if (!this.ctx || !this.musicMain || !this.musicBoss) return;
    if (this._bossOn === active) return;
    this._bossOn = active;
    const t = this.ctx.currentTime, dur = 0.7;
    const a = this.musicMain.gain, b = this.musicBoss.gain;
    a.cancelScheduledValues(t); b.cancelScheduledValues(t);
    a.setValueAtTime(a.value, t); b.setValueAtTime(b.value, t);
    a.linearRampToValueAtTime(active ? 0.05 : 1, t + dur);
    b.linearRampToValueAtTime(active ? 1 : 0, t + dur);
  },
  setMuted(m) {
    this.muted = m; store("starfall_muted", m ? "1" : "0");
    if (this.master) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(m ? 0 : 0.88, t, 0.015);
    }
  },
  duckMusic(depth, dur) {
    if (!this.ctx || !this.music) return;
    const t = this.ctx.currentTime, g = this.music.gain;
    const alreadyDucked = t < this.musicDuckUntil;
    const targetDepth = alreadyDucked ? Math.min(this.musicDuckDepth, depth) : depth;
    const end = Math.max(this.musicDuckUntil, t + dur);
    this.musicDuckDepth = targetDepth; this.musicDuckUntil = end;
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t);
    else { g.cancelScheduledValues(t); g.setValueAtTime(Math.max(0.0001, Math.min(g.value, this.bgmBase)), t); }
    g.linearRampToValueAtTime(Math.max(0.015, this.bgmBase * targetDepth), t + 0.025);
    g.exponentialRampToValueAtTime(this.bgmBase, end);
  },

  connectPan(node, dest, pan, t) {
    if (this.ctx.createStereoPanner && pan) {
      const p = this.ctx.createStereoPanner(); p.pan.setValueAtTime(pan, t);
      node.connect(p); p.connect(dest);
    } else node.connect(dest);
  },
  tone(freq, dur, type, vol, dest, slideTo, cutoff, pan, delay) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + (delay || 0);
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type || "square";
    o.frequency.setValueAtTime(Math.max(20, freq), t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol), t + 0.007);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (cutoff) {
      const f = this.ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = cutoff; f.Q.value = 0.85;
      o.connect(f); f.connect(g);
    } else o.connect(g);
    this.connectPan(g, dest || this.sfx, pan || 0, t);
    o.start(t); o.stop(t + dur + 0.025);
  },
  noise(dur, vol, filterFreq, slideTo, pan, dest, filterType, delay) {
    if (!this.ctx || !this.noiseBuf || this.muted) return;
    const t = this.ctx.currentTime + (delay || 0);
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = filterType || "lowpass";
    f.frequency.setValueAtTime(Math.max(80, filterFreq), t); f.Q.value = 0.75;
    if (slideTo) f.frequency.exponentialRampToValueAtTime(Math.max(80, slideTo), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0001, vol), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); this.connectPan(g, dest || this.sfx, pan || 0, t);
    src.start(t); src.stop(t + dur + 0.025);
  },

  // A slide whistle / rubber reed with a brief attack, two pitch bends and a round tail.
  // The pitch peaks while the sound is still loud enough to read behind the band.
  slide(from, pinch, to, seconds, type, level, dest, pan = 0, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const voice = this.ctx.createOscillator(), envelope = this.ctx.createGain();
    voice.type = type;
    voice.frequency.setValueAtTime(from, t);
    voice.frequency.exponentialRampToValueAtTime(pinch, t + seconds * .28);
    voice.frequency.exponentialRampToValueAtTime(to, t + seconds);
    envelope.gain.setValueAtTime(.0001, t);
    envelope.gain.exponentialRampToValueAtTime(level, t + .005);
    envelope.gain.exponentialRampToValueAtTime(level * .52, t + seconds * .46);
    envelope.gain.exponentialRampToValueAtTime(.0001, t + seconds);
    voice.connect(envelope);
    this.connectPan(envelope, dest || this.sfx, pan, t);
    voice.start(t); voice.stop(t + seconds + .01);
  },
  shoot(accent = false) {
    const pitch = [960, 1090, 1010, 1140][this.shotStep % 4];
    const pan = this.shotStep++ % 2 ? .13 : -.13;
    if (accent) this.slide(1320, 1650, 725, .060, "triangle", .105, this.weapon, pan);
    else this.slide(pitch, pitch * 1.25, 320, .093, "sine", .135, this.weapon, pan);
  },
  impact(armored, combo) {
    if (!this.ctx || this.muted || this.ctx.currentTime - this.lastImpact < .045) return;
    this.lastImpact = this.ctx.currentTime;
    const p = 1 + Math.min(0.45, (combo || 0) * 0.025);
    const pan = (this.impactStep = ((this.impactStep || 0) + 1)) % 2 ? .18 : -.18;
    if (armored) { // Crisp brass-rivet clank + high metallic ping
      this.tone(690 * Math.min(1.2, p), .09, "triangle", .20, this.sfx, 540, 0, pan);
      this.tone(1240, .065, "sine", .12, this.sfx, 980, 0, -pan, .01);
      this.noise(.035, .20, 4200, 1400, pan, this.sfx, "bandpass");
    } else { // Punchy cartoon smack + spark transient
      this.slide(260 * p, 480 * p, 125 * p, .075, "triangle", .22, this.sfx, pan);
      this.noise(.032, .18, 3400, 1100, -pan, this.sfx, "bandpass");
    }
  },
  explosion(big, combo) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (big && now - this.lastBigPop < .075) return;
    if (big) this.lastBigPop = now;
    const pan = rand(-.32, .32);
    // Deep sub-bass punch
    this.slide(big ? 135 : 165, big ? 210 : 250, big ? 36 : 48, big ? .34 : .20,
      "sine", big ? .44 : .30, this.sfx, pan);
    // Crisp comic firecracker CRACK
    this.noise(big ? .26 : .14, big ? .38 : .26, 3800, 320, pan, this.sfx, "bandpass");
    // Metallic crunch body
    this.slide(big ? 190 : 310, big ? 360 : 520, big ? 58 : 95, big ? .28 : .16,
      "triangle", big ? .30 : .22, this.sfx, -pan);
    // Escalating pentatonic kill-streak chime
    const chimes = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66];
    this.tone(chimes[(combo || 0) % chimes.length], big ? .22 : .15, "sine", big ? .16 : .12, this.sfx, 0, 0, pan * 0.5, .035);
    if (big) {
      this.tone(620, .085, "sine", .10, this.sfx, 410, 0, -pan, .105);
      this.duckMusic(.52, .32);
    }
  },
  hurt() {
    this.duckMusic(.22, .58);
    this.slide(440, 190, 340, .19, "triangle", .26, this.sfx, -.08);
    this.slide(320, 130, 91, .30, "triangle", .23, this.sfx, .08, .12);
  },
  power() {
    this.slide(520, 720, 660, .095, "sine", .20, this.sfx, -.12);
    this.tone(990, .19, "triangle", .20, this.sfx, 0, 0, .12, .08);
  },
  bomb() {
    this.duckMusic(.15, .82);
    this.slide(220, 470, 56, .38, "triangle", .39, this.sfx);
    this.noise(.38, .48, 2850, 160, 0);
    this.slide(710, 560, 250, .22, "sine", .15, this.sfx, -.27, .13);
    this.tone(330, .11, "triangle", .14, this.sfx, 125, 0, .31, .26);
  },
  enemyShot() {
    const f = [374, 411, 355][this.enemyShotStep % 3];
    const pan = this.enemyShotStep++ % 2 ? .14 : -.14;
    this.slide(f, f * .69, f * 1.18, .115, "triangle", .105, this.weapon, pan);
  },
  warn() {
    this.duckMusic(.44, .75);
    for (let i = 0; i < 2; i++) this.slide(425, 645, 505, .16, "triangle", .18, this.sfx, i ? .21 : -.21, i * .23);
  },
  wave() {
    this.slide(392, 493, 587, .14, "triangle", .16, this.sfx);
    this.tone(784, .18, "sine", .17, this.sfx, 0, 0, .17, .11);
    this.tone(659, .16, "triangle", .08, this.sfx, 0, 1800, -.15, .13);
  },
  evolve() {
    this.duckMusic(.48, .48);
    [440, 554, 659, 740, 880].forEach((f,i) => this.slide(f * .9, f, f * 1.03, .15, "triangle", .16, this.sfx, -.24 + i * .12, i * .06));
  },
  achievement() {
    [784, 1046, 1318].forEach((f,i) => this.tone(f, i === 2 ? .29 : .14, "sine", .22, this.sfx, 0, 0, -.24 + i * .24, i * .082));
  },
  cancel() {
    this.slide(1270, 1780, 2150, .072, "sine", .135, this.sfx, .13);
  },
  counterPing(count) {
    if (!this.ctx || this.muted) return;
    const pitch = [587.33, 739.99, 880][count - 1]; // D5 → F♯5 → A5, one note per actual interception
    if (!pitch) return;
    this.tone(pitch, .125, "triangle", .22, this.sfx);
    this.tone(pitch * 2, .055, "sine", .066, this.sfx, pitch * 1.98, 0, 0, .008);
  },
  counterBreak() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime, halfBeat = 30 / this.bgmBpm, gain = this.counterBass?.gain;
    if (gain) {
      if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
      else { gain.cancelScheduledValues(now); gain.setValueAtTime(gain.value, now); }
      gain.linearRampToValueAtTime(-18, now + .025);
      gain.setValueAtTime(-18, now + halfBeat * .73);
      gain.linearRampToValueAtTime(0, now + halfBeat);
    }
    // The latch and the short air release sit after the last confirmation note.
    this.slide(330, 390, 96, .14, "triangle", .22, this.sfx, 0, .048);
    this.noise(.10, .15, 2400, 510, 0, this.sfx, "bandpass", .12);
  },
  comboBreak() {
    this.duckMusic(.5, .36);
    this.slide(420, 292, 104, .245, "triangle", .20, this.sfx);
  },
  overdriveOn() {
    this.duckMusic(.5, .42);
    [523, 659, 784, 932, 1046].forEach((f,i) => this.slide(f * .88, f, f * 1.06, .15, "triangle", .16, this.sfx, -.3 + i * .15, i * .05));
  },
  overdriveOff() { this.slide(880, 698, 440, .22, "sine", .15, this.sfx); },
  cannon() {
    this.duckMusic(.12, .76);
    this.slide(245, 1190, 144, .58, "triangle", .29, this.sfx);
    this.noise(.35, .25, 2900, 600, .12, this.sfx, "bandpass", .045);
    this.slide(820, 1730, 530, .39, "sine", .14, this.sfx, -.18, .085);
  },
  heroEnter(stageNum) {
    if (!this.ctx || this.muted) return;
    this.duckMusic(.30, 1.25);
    const shift = [1, 1.06, 1.12][(Math.max(1, stageNum || 1) - 1) % 3];
    // Takeoff rev + rising slide-whistle + wind rush
    this.slide(190 * shift, 440 * shift, 880 * shift, .38, "triangle", .21, this.sfx, -.10, 0);
    this.noise(.36, .20, 420, 1950, 0, this.sfx, "bandpass", 0);
    // Jaunty 1930s swing brass fanfare on settle
    const fanfare = [587.33, 698.46, 880, 1174.66];
    const delays = [.36, .45, .54, .64];
    for (let i = 0; i < fanfare.length; i++) {
      const f = fanfare[i] * shift, dur = i === 3 ? .28 : .14, pan = i % 2 ? .18 : -.18;
      this.tone(f, dur, "sawtooth", .085, this.sfx, f * 1.01, 1650, pan, delays[i]);
      this.tone(f, dur, "triangle", .13, this.sfx, 0, 0, -pan, delays[i]);
    }
    this.slide(540 * shift, 920 * shift, 720 * shift, .12, "sine", .15, this.sfx, 0, .62);
    // Punchy "WALLOP!" brass sting at lock-release
    this.tone(293.66 * shift, .20, "sawtooth", .11, this.sfx, 0, 1300, -.18, 1.02);
    this.tone(440 * shift, .20, "triangle", .15, this.sfx, 0, 0, .18, 1.02);
    this.tone(587.33 * shift, .22, "triangle", .14, this.sfx, 0, 0, 0, 1.02);
    this.noise(.08, .18, 2200, 900, 0, this.sfx, "bandpass", 1.02);
  },
  bossEnter(kind) {
    if (!this.ctx || this.muted) return;
    this.duckMusic(.18, 2.15);
    // Beat 1 (0..0.65s): Vintage steamboat / air-raid brass warning horn + snare drumroll
    this.slide(255, 395, 235, .26, "sawtooth", .11, this.sfx, -.22, 0);
    this.tone(255, .26, "triangle", .15, this.sfx, 235, 0, -.22, 0);
    this.slide(235, 365, 205, .28, "sawtooth", .12, this.sfx, .22, .27);
    this.tone(235, .28, "triangle", .16, this.sfx, 205, 0, .22, .27);
    const roll = [.10, .20, .30, .40, .50, .58];
    for (let i = 0; i < roll.length; i++) {
      this.noise(.065, .07 + i * .025, 1900, 750, i % 2 ? .1 : -.1, this.sfx, "bandpass", roll[i]);
    }
    // Beat 2 (0.65..1.12s): Giant overhead flyover dive whistle & air rush
    this.slide(660, 410, 115, .46, "triangle", .18, this.sfx, 0, .65);
    this.noise(.46, .22, 1650, 260, 0, this.sfx, "bandpass", .65);
    // Impact slam (1.12s): Heavy cartoon bass-anvil thump + cymbal crash
    this.slide(148, 208, 44, .34, "triangle", .34, this.sfx, 0, 1.12);
    this.noise(.28, .26, 2600, 480, 0, this.sfx, "bandpass", 1.12);
    // Beat 3 (1.36..1.9s): Diminished big-band brass fanfare + boss's unique roar
    const chord = [146.83, 174.61, 207.65, 293.66];
    for (let i = 0; i < chord.length; i++) {
      const f = chord[i], pan = i % 2 ? .2 : -.2;
      this.tone(f, .14, "sawtooth", .07, this.sfx, 0, 1150, pan, 1.36);
      this.tone(f, .24, "sawtooth", .085, this.sfx, 0, 1200, pan, 1.52);
      this.tone(f, .24, "triangle", .11, this.sfx, 0, 0, -pan, 1.52);
    }
    this.bossVoice(kind, "enter", 1.50);
  },
  uiClick(kind = "tap") {
    if (!this.ctx || this.muted) return;
    if (kind === "buy") {
      // 1930s cash-register KA-CHING!
      this.noise(.045, .18, 2800, 1200, 0, this.sfx, "bandpass", 0);
      this.tone(1568, .16, "sine", .20, this.sfx, 1580, 0, -.12, .035);
      this.tone(3136, .20, "sine", .10, this.sfx, 0, 0, .14, .04);
      this.tone(1174.66, .14, "triangle", .12, this.sfx, 0, 0, 0, .09);
    } else if (kind === "confirm") {
      this.tone(587.33, .08, "triangle", .16, this.sfx, 0, 0, -.12, 0);
      this.tone(880, .14, "sine", .17, this.sfx, 0, 0, .12, .055);
    } else if (kind === "back") {
      this.slide(520, 440, 310, .11, "triangle", .14, this.sfx, -.08, 0);
    } else if (kind === "tab") {
      this.noise(.03, .11, 2200, 900, 0, this.sfx, "bandpass", 0);
      this.tone(680, .06, "triangle", .12, this.sfx, 820, 0, 0, 0);
    } else if (kind === "error") {
      this.slide(185, 165, 130, .18, "sawtooth", .12, this.sfx, 0, 0);
      this.tone(155, .16, "triangle", .14, this.sfx, 118, 0, 0, 0);
    } else {
      // Snappy 1930s brass/woodblock click
      this.slide(460, 740, 560, .065, "triangle", .14, this.sfx, 0, 0);
      this.noise(.024, .09, 2500, 1100, 0, this.sfx, "bandpass", 0);
    }
  },
  introFanfare() {
    if (!this.ctx || this.muted) return;
    [392, 493.88, 587.33, 783.99].forEach((f, i) => {
      this.tone(f, i === 3 ? .34 : .13, "sawtooth", .075, this.sfx, 0, 1500, i % 2 ? .18 : -.18, i * .09);
      this.tone(f, i === 3 ? .34 : .13, "triangle", .12, this.sfx, 0, 0, i % 2 ? -.18 : .18, i * .09);
    });
  },
  pinkAbsorb(combo = 0) {
    if (!this.ctx || this.muted) return;
    const mul = 1 + Math.min(10, combo || 0) * 0.055;
    this.slide(540 * mul, 1080 * mul, 1380 * mul, .14, "sine", .17, this.sfx, .1, 0);
    this.tone(1760 * mul, .12, "triangle", .12, this.sfx, 0, 0, -.12, .05);
  },
  ultActivate() {
    if (!this.ctx || this.muted) return;
    this.duckMusic(.18, .9);
    [293.66, 369.99, 440, 587.33].forEach((f, i) => {
      this.tone(f, .38, "sawtooth", .085, this.sfx, 0, 1800, i % 2 ? .2 : -.2, i * .045);
      this.tone(f, .42, "triangle", .14, this.sfx, 0, 0, 0, i * .045);
    });
  },
  cardFlip() {
    if (!this.ctx || this.muted) return;
    this.noise(.045, .14, 2400, 900, 0, this.sfx, "bandpass", 0);
    [523.25, 659.25, 783.99].forEach((f, i) => {
      this.tone(f, .12, "triangle", .13, this.sfx, 0, 0, (i - 1) * 0.16, i * .045);
    });
  },
  evoFanfare() {
    if (!this.ctx || this.muted) return;
    this.duckMusic(.42, .65);
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      this.tone(f, i === 4 ? .42 : .16, "triangle", .18, this.sfx, 0, 0, (i - 2) * .12, i * .06);
      this.tone(f * 1.5, .14, "sine", .08, this.sfx, 0, 0, 0, i * .06 + .02);
    });
  },
  teslaZap() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastTeslaSfx < 0.12) return;
    this.lastTeslaSfx = now;
    this.slide(1280, 620, 1820, .065, "sawtooth", .085, this.sfx, rand(-.25, .25), 0);
    this.noise(.045, .07, 3600, 1400, 0, this.sfx, "bandpass", 0);
  },
  airstrikeBoom() {
    if (!this.ctx || this.muted) return;
    this.duckMusic(.45, .32);
    this.slide(160, 88, 36, .30, "triangle", .32, this.sfx, 0, 0);
    this.noise(.26, .28, 720, 140, 0, this.sfx, "lowpass", .01);
    this.tone(620, .12, "sine", .10, this.sfx, 0, 0, 0, .02);
  },
  phaseBreak() {
    if (!this.ctx || this.muted) return;
    this.duckMusic(.32, .55);
    this.slide(260, 92, 42, .38, "sawtooth", .22, this.sfx, 0, 0);
    this.noise(.28, .26, 2200, 320, 0, this.sfx, "bandpass", .02);
    [440, 659.25, 880].forEach((f, i) => {
      this.tone(f, .24, "triangle", .15, this.sfx, 0, 0, (i - 1) * .2, .05 + i * .04);
    });
  },
  alertSiren() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastAlertSfx < 0.8) return;
    this.lastAlertSfx = now;
    this.slide(680, 940, 640, .22, "sawtooth", .11, this.sfx, -.15, 0);
    this.slide(680, 980, 660, .22, "sawtooth", .11, this.sfx, .15, .20);
  },
  crateBreak() {
    if (!this.ctx || this.muted) return;
    this.noise(.07, .16, 1400, 420, 0, this.sfx, "bandpass", 0);
    [659.25, 880, 1174.66].forEach((f, i) => {
      this.tone(f, .13, "triangle", .16, this.sfx, 0, 0, (i - 1) * .16, i * .045);
    });
  },
  switchStinger() {
    if (!this.ctx || this.muted) return;
    this.duckMusic(.35, .5);
    [392, 493.88, 587.33, 783.99].forEach((f, i) => {
      this.tone(f, i === 3 ? .28 : .11, "triangle", .18, this.sfx, 0, 0, (i - 1.5) * .14, i * .04);
    });
    this.noise(.06, .12, 2600, 900, 0, this.sfx, "bandpass", 0);
  },
  clearSlam() {
    if (!this.ctx || this.muted) return;
    this.duckMusic(.38, .85);
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, i === 3 ? .46 : .14, "triangle", .19, this.sfx, 0, 0, (i - 1.5) * .15, i * .055);
    });
    this.noise(.08, .18, 2200, 700, 0, this.sfx, "bandpass", 0);
  },
  barBreak() {
    if (!this.ctx || this.muted) return;
    this.slide(520, 320, 780, .18, "sawtooth", .14, this.sfx, 0, 0);
    this.noise(.10, .16, 2800, 900, 0, this.sfx, "bandpass", .02);
  },
  focusPickup() {
    if (!this.ctx || this.muted) return;
    [880, 1174.66, 1567.98].forEach((f, i) => {
      this.tone(f, .12, "sine", .16, this.sfx, 0, 0, (i - 1) * .15, i * .045);
    });
  },
  pinkStarSpawn() {
    if (!this.ctx || this.muted) return;
    this.tone(1318.5, .10, "sine", .11, this.sfx, 0, 0, -.12, 0);
    this.tone(1760.0, .14, "triangle", .11, this.sfx, 0, 0, .12, .055);
  },
  comicPanel() {
    if (!this.ctx || this.muted) return;
    this.noise(.055, .16, 1900, 600, 0, this.sfx, "bandpass", 0);
    this.slide(220, 420, 310, .12, "triangle", .17, this.sfx, 0, .01);
  },
  bossShot(kind, variant) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const gaps = [.16, .19, .20, .18, .26, .20];
    if (now - this.bossSfxAt[kind] < gaps[kind]) return;
    this.bossSfxAt[kind] = now;
    const pan = this.enemyShotStep++ % 2 ? .28 : -.28;
    if (kind === 0) { // cork cannon
      this.slide(200, 330, 82, .19, "triangle", .16, this.weapon, pan);
      if (variant === "special") this.noise(.092, .12, 1670, 440, pan, this.weapon);
    } else if (kind === 1) { // corkscrew whistle
      this.slide(455, 690, 490, .16, "sine", .14, this.weapon, pan);
    } else if (kind === 2) { // two chirps on a duck caller
      this.slide(534, 320, 410, .105, "triangle", .15, this.weapon, pan);
      this.tone(350, .07, "triangle", .08, this.weapon, 250, 0, pan, .07);
    } else if (kind === 3) { // tuned glass
      this.tone(1245, .19, "sine", .12, this.weapon, 1200, 0, pan);
      this.tone(1840, .11, "sine", .09, this.weapon, 1800, 0, -pan, .035);
    } else if (kind === 4) { // wobbling wash tub
      this.slide(156, 83, 200, .31, "triangle", .19, this.weapon, pan);
    } else { // slide-whistle rockets and little air pops
      if (variant === "missile") this.slide(450, 1130, 360, .34, "sine", .15, this.weapon, pan);
      else this.slide(351, 482, 152, .14, "triangle", .14, this.weapon, pan);
    }
  },
  bossRage(kind, phase) {
    this.duckMusic(phase >= 2 ? .16 : .25, .80);
    this.bossVoice(kind, phase >= 2 ? "last" : "rage", 0);
  },
  bossDeath(kind) {
    this.duckMusic(.12, 1.30);
    this.noise(.29, .33, 2160, 150, 0);
    this.slide(188, 315, 48, .48, "triangle", .34, this.sfx);
    this.bossVoice(kind, "death", .18);
  },
  bossVoice(kind, mode, delay) {
    const pitches = [185, 370, 294, 698, 116, 493];
    const voice = ["triangle","sine","sawtooth","sine","triangle","triangle"][kind];
    const pitch = pitches[kind];
    const line = mode === "death" ? [1.5, 1.2, .85, .49] :
      mode === "last" ? [1, 1, 1.33, 1.58] : mode === "rage" ? [1, 1.12, 1.50] : [.77, 1, 1.25];
    const gap = mode === "last" ? .105 : .15;
    line.forEach((ratio,i) => {
      const f = pitch * ratio, end = i === line.length - 1;
      const sec = end ? .32 : .14;
      const at = delay + i * gap;
      // Six distinct character registers; slide shapes follow the glass, vortex and horn motifs.
      this.slide(f * .86, f * (kind === 1 ? 1.43 : 1.06), f * (mode === "death" ? .60 : .97),
        sec, voice, kind === 2 ? .105 : .17, this.sfx, i % 2 ? .17 : -.17, at);
      if (kind === 3) this.tone(f * 2.45, .13, "sine", .064, this.sfx, 0, 0, .27, at);
      if (kind === 4 && end) this.tone(f * 1.5, .24, "sine", .11, this.sfx, f * 1.05, 0, 0, at + .09);
    });
  },

  // 玩法仍與完整曲目的 130 BPM 對齊；無 Web Audio 時以同 BPM 的軟拍降級。
  beatInfo() {
    const bl = 60 / this.bgmBpm;
    const audioRunning = this.ctx?.state === "running";
    const now = audioRunning ? this.ctx.currentTime : performance.now() / 1000;
    const anchor = audioRunning ? this.beatAnchor : 0;
    const position = (now - anchor) / bl, phase = position - Math.floor(position);
    return { position, phase, dist: Math.min(phase, 1 - phase) * bl, beatLen: bl };
  },
};

const CONTENT = window.StarfallContent || {};
const STORY_ARC = CONTENT.STORY_ARC || { title: "星塵大冒險", subtitle: "", summary: "" };
const STORY_CHAPTERS = CONTENT.STORY_CHAPTERS || [];
const STORY_STAR_CHESTS = CONTENT.STORY_STAR_CHESTS || [];
const PILOT_PROFILES = CONTENT.PILOT_PROFILES || {};
const SKINS = CONTENT.SKINS || [{ id: "classic", name: "經典復古白", tier: "default", costPoints: 0, priceNT: 0, desc: "", tint: null, tintAlpha: 0, mono: false, wakeColor: null, bulletColor: null, aura: null }];
const SHOP_BUNDLES = CONTENT.SHOP_BUNDLES || [];
const ACHIEVEMENT_CATS = CONTENT.ACHIEVEMENT_CATS || [{ id: "all", name: "全部" }];
const ACHIEVEMENTS = CONTENT.ACHIEVEMENTS || [];
const ACH_MAP = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
const SKIN_MAP = new Map(SKINS.map((s) => [s.id, s]));

// ---------- 遊戲狀態 ----------
const G = {
  state: "intro",         // intro | menu | story | cutscene | shop | playing | paused | gameover | enterscore | leaderboard | achievements | levelup | hangar | tutorial
  introT: 0,
  introDur: 4.6,
  mode: "challenge",      // story | challenge
  storyChapter: 1,
  storyWave: 1,
  storyScene: null,       // { chapterId, phase: "intro"|"outro", idx, starsEarned, ptsEarned, starBonus, dustEarned }
  storyHit: false,
  pendingStoryClear: false,
  pointsEarned: 0,
  runKills: 0,
  runBosses: 0,
  runFlawless: 0,
  pinkShotSeq: 0,
  pinkAbsorbed: 0,
  ultCutin: null,
  hitStop: 0,
  score: 0,
  high: parseInt(load("starfall_highscore", "0"), 10) || 0,
  newRecord: false,
  wave: 1,
  killsThisWave: 0,
  killGoal: 8,
  bossActive: false,
  bossNum: 0,
  spawnTimer: 1.2,
  combo: 0,
  comboTimer: 0,
  bombs: 1,
  shake: 0,
  flash: 0,
  flashColor: "180,220,255",
  banner: null,           // { text, sub, time }
  overTimer: 0,
  time: 0,
  session: 0,             // 每次開新局 +1，讓延遲特效不會誤入新局
  maxCombo: 0,
  bombsUsed: 0,
  hitThisWave: false,     // 本波是否受過傷（成就「毫髮無傷」用）
  draft: null,            // 升級三選一的當前三張卡
  pendingDraft: false,    // 過關後待彈出的強化抽牌
  draftDelay: 0,          // 過關後到彈出抽牌的緩衝（讓魔王爆炸特效播完）
  upgrades: 0,            // 本局已選的強化次數（成就用）
  starsEarned: 0,         // 本局獲得的星塵幣
  // ── 彈幕取消層 ──
  cancelCombo: 0,          // 連續取消連段（只由消彈累積）→ 驅動火力 cancelDmg 與 Overdrive（核心因果）
  cancelTimer: 0,          // 連段保鮮計時（一段時間沒消彈 → cancelCombo 歸零）
  overdrive: 0,            // Overdrive 量表 0..1（消彈充能）
  overdriveActive: false,  // Overdrive 爆發狀態（分數/火力 ×1.5、可放超載光柱）
  beatTick: false,         // 本幀是否剛跨過一個拍點（敵人開火/玩家鎖拍開火節奏用，與取消機制無關）
  prevPhase: 0,            // 上一幀拍相位（偵測跨拍）
  cancelFxCd: 0,           // 取消特效節流（避免一幀多彈時音效/文字/震動爆量）
  cancelTotal: 0,          // 本局總取消數（評級用）
  maxCancelCombo: 0,       // 本局最高連段（評級用）
  beamT: 0,                // 超載光柱剩餘持續時間（>0＝正在放）
  dryT: 0,                // 場上無 shooter 的累積時間（供氧：補生會射的敵人）
  warpT: 0,               // 新關躍遷轉場計時（星流加速＋暫緩生怪）
  heroIntro: null,        // 關卡開頭主角登場演出狀態
  waveT: 0,               // 本波經過時間（前 1-3 波節奏導入用）
  earlyTempoSpawned: false,
  featuredSpawned: false, // 本波的新敵首秀是否已安排
  waveClearPending: false,// 同一幀大量擊殺時延後到 update 尾端只結算一次
  miniDraftTaken: false,  // 第 2 波後的小型二選一只給一次
  draftKind: "boss",      // boss | mini | xp
  draftRerolls: 0,        // 本次三選一剩餘免費重抽次數
  partnerCharge: 0.5,     // 副駕駛接力支援蓄能 0..1
  partnerActiveT: 0,      // 副駕駛並肩掃射剩餘秒數
  partnerShotCd: 0,
  partnerId: "vulcan",
  switchBannerT: 0,
  alertBannerT: 0,
  alertLabel: "",
  crateSpawnedThisWave: false,
  eliteAlertedThisWave: false,
  clearBannerT: 0,
  pinkStarTimer: 6.5,
  rankQualified: false,   // 結算頁顯示「可登錄排行榜」而非直接跳進輸名
  rating: "",             // 結算評級 D~SS
};

// 彈幕取消層參數（手感微調集中在這）
const OVERDRIVE_DRAIN = 1 / 10;  // Overdrive 期間每秒衰退（約 10 秒），配合期間內回充加倍，讓持續消彈能「踩住」狀態
const OVERDRIVE_GAIN = 0.04;     // 每消一顆敵彈 +4%（約 25 顆充滿），首關就能真正體驗核心爆發
const BEAM_TIME = 1.6;           // 超載光柱持續秒數
const BEAM_HALF_W = 28;          // 光柱半寬（×scale）；玩家 r=15*scale，約機身兩倍寬 → 要瞄但不苛刻
const BEAM_BOSS_DPS = 40;        // 光柱打魔王的每秒傷害（另加 bossNum×10）

function activeChapter() {
  return STORY_CHAPTERS.find((c) => c.id === G.storyChapter) || STORY_CHAPTERS[0];
}
function effectiveWave() {
  if (G.mode === "story") {
    const ch = activeChapter();
    return (ch ? ch.waveOffset : 0) + Math.max(1, G.storyWave || G.wave);
  }
  return G.wave;
}
function earlyWaveActive() { return !G.bossActive && effectiveWave() <= 3; }
function rookieAssistActive() { return !G.bossActive && effectiveWave() <= 2; }
function earlyCollisionSoftActive() { return !G.bossActive && (effectiveWave() <= 2 || G.time <= 45); }

let player = null;
let tut = null;            // 新手教學控制器（進教學時建立、結束時歸 null；所有讀取處先判 tut &&）
let bullets = [];
let ebullets = [];
let enemies = [];
let wingmen = [];          // 側翼僚機實體：跟隨主機、各自顯示並從機首開火
let powerups = [];
let particles = [];
let texts = [];
let techOrbs = [];         // 《發條特攻隊》超武實體（特斯拉電球、彈射電球）
let airstrikes = [];       // 《發條特攻隊》精準空襲目標圓圈
let crates = [];           // 關卡中段空投補給箱
let stars = [];
let bgGrad = null;   // 背景漸層快取（resize 或換關時重建，避免每幀重算）
let bgZone = -1;     // 目前背景所屬關卡主題（換關才重建漸層）
let mapCanvas = null;
let mapScrollCanvas = null;
let mapVeilCanvas = null;
let mapLayerStage = -1, mapLayerW = 0, mapLayerH = 0, mapLayerRatio = 0;
let mapArtImages = [], mapArtState = [];
let sceneryFrame = null, livingPatches = []; // original painting's crop and its flexible sections
let weatherParticles = [], weatherStage = -1;
let terrainFlowParticles = [], terrainFlowStage = -1, mapTravelT = 0;
const SPRITE_ATLAS_DEF = {
  player: { src: "art/sprites/toon-player.png", cols: 3, rows: 2 },
  enemy: { src: "art/sprites/toon-enemy.png", cols: 4, rows: 3 },
  boss: { src: "art/comic/boss-fleet.webp", cols: 3, rows: 2 },
};
const PLAYER_SPRITE_INDEX = { vanguard: 0, vulcan: 1, spreader: 2, piercer: 3, hunter: 4, aegis: 5 };
const ENEMY_SPRITE_INDEX = {
  grunt: 0, zigzag: 1, shooter: 2, tank: 3,
  diver: 4, splitter: 5, shard: 6, fanwing: 7,
  skimmer: 8, minelayer: 9, curver: 10, warden: 11,
};
const PLAYER_ENGINE_PORTS = Object.freeze({
  vanguard: Object.freeze([-5, 5]), vulcan: Object.freeze([0]), spreader: Object.freeze([0]),
  piercer: Object.freeze([-7, 7]), hunter: Object.freeze([0]), aegis: Object.freeze([0]),
});
const ENEMY_SPRITE_SCALE = Object.freeze({
  grunt: 5.0, zigzag: 5.1, shooter: 5.0, tank: 5.25,
  diver: 5.1, splitter: 5.0, shard: 4.8, fanwing: 5.6,
  skimmer: 5.25, minelayer: 5.3, curver: 5.35, warden: 5.7,
});
const ENEMY_PLAYER_SHOT_HIT_SCALE = Object.freeze({
  grunt: 1.75, zigzag: 1.75, shooter: 1.7, tank: 1.85,
  diver: 1.6, splitter: 1.65, shard: 1.65, fanwing: 2.15,
  skimmer: 1.65, minelayer: 1.8, curver: 2.05, warden: 2.0,
});
const BOSS_SPRITE_SIZE = Object.freeze([
  Object.freeze([3.45, 3.08]), Object.freeze([3.62, 3.14]), Object.freeze([3.40, 3.18]),
  Object.freeze([3.46, 3.14]), Object.freeze([3.36, 3.08]), Object.freeze([3.36, 3.08]),
]);
const BOSS_CORE_OFFSET_Y = Object.freeze([0.32, 0.02, 0.08, 0.02, 0.0, 0.08]);
const FLIGHT_BANK = Object.freeze({
  player: Object.freeze({ max: 0.34, ref: 330, engage: 32, release: 8 }),
  wingman: Object.freeze({ max: 0.38, ref: 230, engage: 13, release: 8 }),
  enemy: Object.freeze({ max: 0.30, ref: 65, engage: 11, release: 7 }),
  boss: Object.freeze({ max: 0.22, ref: 70, engage: 9, release: 6 }),
});
let spriteAtlases = {}, spriteAtlasState = {};
const impactMasks = Object.create(null);
const shadowMasks = Object.create(null);
const SHIP_ENGINES = [[0], [0], [-4, 4], [-5, 5], [-7, 0, 7]];   // 各階引擎位置（避免每幀配置）
const THRUST_COLORS = ["#eab43d", "#d96b38", "#f6e7c1"];

function playerShotHitsEnemy(b, e) {
  const mul = e.type === "boss" ? 1.25 : (ENEMY_PLAYER_SHOT_HIT_SCALE[e.type] || 1);
  const dx = b.x - e.x, dy = b.y - e.y, r = b.r + e.r * mul;
  return dx * dx + dy * dy <= r * r;
}

// 機體 banking 只改視覺姿態，不動座標、碰撞或子彈方向。
// bank 的正負固定代表螢幕上的水平速度：向右為正、向左為負；
// 朝下的敵機／魔王在繪製時再反轉旋轉方向，讓機首同樣朝移動方向傾斜。
function updateAircraftBank(body, horizontalSpeed, dt, profile) {
  if (!body || !(dt > 0)) return body ? (body.bank || 0) : 0;
  const cfg = FLIGHT_BANK[profile] || FLIGHT_BANK.enemy;
  const normalized = Math.tanh((Number.isFinite(horizontalSpeed) ? horizontalSpeed : 0) / Math.max(1, cfg.ref * scale));
  const target = normalized * cfg.max;
  const current = Number.isFinite(body.bank) ? body.bank : 0;
  const engaging = Math.abs(target) > Math.abs(current) || Math.sign(target) !== Math.sign(current);
  const follow = 1 - Math.exp(-(engaging ? cfg.engage : cfg.release) * dt);
  body.bank = current + (target - current) * follow;
  if (Math.abs(body.bank) < 0.0008 && Math.abs(target) < 0.0008) body.bank = 0;
  body.bankSpeed = Number.isFinite(horizontalSpeed) ? horizontalSpeed : 0;
  return body.bank;
}

function updatePlayerBank(dt) {
  if (!player || !(dt > 0)) return;
  const previousX = Number.isFinite(player.bankSampleX) ? player.bankSampleX : player.x;
  updateAircraftBank(player, (player.x - previousX) / dt, dt, "player");
  player.bankSampleX = player.x;
}

function updateSkimmerHeading(e, dx, dy, dt) {
  if (!e || !(dt > 0)) return;
  const fallback = e.vx < 0 ? Math.PI / 2 : -Math.PI / 2;
  const target = Math.abs(dx) + Math.abs(dy) > 0.001 ? Math.atan2(dy, dx) - Math.PI / 2 : fallback;
  if (!Number.isFinite(e.heading)) e.heading = fallback;
  let delta = (target - e.heading + Math.PI) % TAU;
  if (delta < 0) delta += TAU;
  delta -= Math.PI;
  e.heading += delta * (1 - Math.exp(-10 * dt));
}

function bankedPoint(body, localX, localY, downFacing) {
  const angle = (downFacing ? -1 : 1) * (body && Number.isFinite(body.bank) ? body.bank : 0);
  const c = Math.cos(angle), s = Math.sin(angle);
  return {
    x: body.x + localX * c - localY * s,
    y: body.y + localX * s + localY * c,
  };
}

// ---------- 震動回饋（只在玩家受傷時觸發）----------
const Haptics = {
  enabled: load("starfall_haptics", "1") === "1",
  can: typeof navigator !== "undefined" && !!navigator.vibrate,
  buzz(pattern) { if (this.enabled && this.can) { try { navigator.vibrate(pattern); } catch (e) {} } },
  toggle() {
    this.enabled = !this.enabled;
    store("starfall_haptics", this.enabled ? "1" : "0");
    if (this.enabled) this.buzz(25);
  },
};

// ---------- 本機排行榜（前 10 名，存在裝置上）----------
const Board = {
  list: [],
  load() {
    try { this.list = JSON.parse(load("starfall_scores", "[]")); } catch (e) { this.list = []; }
    if (!Array.isArray(this.list)) this.list = [];
  },
  qualifies(score) {
    return score > 0 && (this.list.length < 10 || score > this.list[this.list.length - 1].score);
  },
  add(name, score, wave) {
    const entry = { name: (name || "YOU").slice(0, 3), score, wave };
    this.list.push(entry);
    this.list.sort((a, b) => b.score - a.score);
    this.list = this.list.slice(0, 10);
    store("starfall_scores", JSON.stringify(this.list));
    return this.list.indexOf(entry);
  },
};
Board.load();

// ---------- 成就（108 項系統）----------
const ACH_TOAST_TIME = 2.8;
const Ach = {
  unlocked: new Set(load("starfall_ach", "").split(",").filter(Boolean)),
  toasts: [],
  has(id) { return this.unlocked.has(id); },
  count() { return this.unlocked.size; },
  unlock(id) {
    if (this.unlocked.has(id)) return false;
    const a = ACH_MAP.get(id);
    if (!a) return false;
    this.unlocked.add(id);
    store("starfall_ach", Array.from(this.unlocked).join(","));
    if (a.pts && typeof Meta !== "undefined" && Meta.addPoints) {
      Meta.addPoints(a.pts, "ach");
    }
    this.toasts.push({ name: a.name, desc: a.desc + (a.pts ? " (+" + a.pts + "積分)" : ""), time: ACH_TOAST_TIME });
    Sound.achievement();
    const n = this.unlocked.size;
    if (n >= 25 && !this.unlocked.has("ach_25")) this.unlock("ach_25");
    if (n >= 50 && !this.unlocked.has("ach_50")) this.unlock("ach_50");
    if (n >= 75 && !this.unlocked.has("ach_75")) this.unlock("ach_75");
    if (n >= 100 && !this.unlocked.has("ach_100")) this.unlock("ach_100");
    return true;
  },
  evaluate() {
    const st = Meta.stats || {}, ek = st.enemyKills || {};
    const kills = st.kills || 0, cancels = st.cancels || 0, bosses = st.bosses || 0;
    if (kills >= 1) this.unlock("first_blood");
    if (kills >= 25) this.unlock("kill_25");
    if (kills >= 100) this.unlock("kill_100");
    if (kills >= 500) this.unlock("kill_500");
    if (kills >= 1500) this.unlock("kill_1500");
    if (kills >= 5000) this.unlock("kill_5000");
    if (bosses >= 1) this.unlock("boss_slayer");
    if (bosses >= 5) this.unlock("boss_5");
    if (bosses >= 15) this.unlock("boss_15");
    if (bosses >= 40) this.unlock("boss_40");
    if ((ek.grunt || 0) >= 50) this.unlock("grunt_50");
    if ((ek.zigzag || 0) >= 40) this.unlock("zigzag_40");
    if ((ek.shooter || 0) >= 30) this.unlock("shooter_30");
    if ((ek.tank || 0) >= 20) this.unlock("tank_20");
    if ((ek.diver || 0) >= 25) this.unlock("diver_25");
    if ((ek.splitter || 0) >= 20) this.unlock("splitter_20");
    if ((ek.fanwing || 0) >= 20) this.unlock("fanwing_20");
    if ((ek.skimmer || 0) >= 15) this.unlock("skimmer_15");
    if ((ek.warden || 0) >= 10) this.unlock("warden_10");

    if (cancels >= 10) this.unlock("cancel_10");
    if (cancels >= 100) this.unlock("cancel_100");
    if (cancels >= 500) this.unlock("cancel_500");
    if (cancels >= 2000) this.unlock("cancel_2000");
    if (cancels >= 5000) this.unlock("cancel_5000");
    if (cancels >= 10000) this.unlock("cancel_10000");
    if (G.cancelCombo >= 15 || (st.maxCancelCombo || 0) >= 15) this.unlock("ccombo_15");
    if (G.cancelCombo >= 30 || G.combo >= 30 || (st.maxCancelCombo || 0) >= 30) this.unlock("combo_master");
    if (G.cancelCombo >= 50 || (st.maxCancelCombo || 0) >= 50) this.unlock("ccombo_50");
    if (G.cancelCombo >= 80 || (st.maxCancelCombo || 0) >= 80) this.unlock("ccombo_80");
    if (G.cancelCombo >= 120 || (st.maxCancelCombo || 0) >= 120) this.unlock("ccombo_120");
    if ((st.overdrives || 0) >= 1) this.unlock("od_1");
    if ((st.overdrives || 0) >= 10) this.unlock("od_10");
    if ((st.overdrives || 0) >= 30) this.unlock("od_30");
    if ((st.beams || 0) >= 1) this.unlock("beam_1");
    if ((st.beams || 0) >= 10) this.unlock("beam_10");
    if ((st.beams || 0) >= 30) this.unlock("beam_30");
    if ((st.counters || 0) >= 1) this.unlock("counter_1");
    if ((st.counters || 0) >= 5) this.unlock("counter_5");
    if (G.cancelTotal >= 300) this.unlock("run_cancel_300");

    // Story progress
    const sc = Meta.storyCleared || {};
    let clearedCount = 0, threeStars = 0, totalStars = 0;
    for (let i = 1; i <= 10; i++) {
      const rec = sc[String(i)];
      if (rec && rec.stars > 0) {
        clearedCount++;
        totalStars += rec.stars;
        if (rec.stars >= 3) threeStars++;
        this.unlock("story_ch" + i);
      }
    }
    if (clearedCount >= 5) this.unlock("story_half");
    if (clearedCount >= 10) this.unlock("story_all");
    if (threeStars >= 1) this.unlock("story_3s_1");
    if (threeStars >= 3) this.unlock("story_3s_3");
    if (threeStars >= 6) this.unlock("story_3s_6");
    if (threeStars >= 10) this.unlock("story_3s_10");
    if (totalStars >= 15) this.unlock("story_stars_15");
    if (totalStars >= 25) this.unlock("story_stars_25");
    if ((st.storyPoints || 0) >= 5000) this.unlock("story_pts_5k");

    // Challenge & score
    const mw = st.maxWave || 0, ms = Math.max(G.score, st.maxScore || 0);
    if (mw >= 5) this.unlock("wave_5");
    if (mw >= 10) this.unlock("wave_10");
    if (mw >= 15) this.unlock("wave_15");
    if (mw >= 20) this.unlock("wave_20");
    if (mw >= 25) this.unlock("wave_25");
    if (mw >= 30) this.unlock("wave_30");
    if (mw >= 40) this.unlock("wave_40");
    if (mw >= 50) this.unlock("wave_50");
    if (ms >= 10000) this.unlock("score_10k");
    if (ms >= 25000) this.unlock("score_25k");
    if (ms >= 50000) this.unlock("score_50k");
    if (ms >= 100000) this.unlock("score_100k");
    if (ms >= 250000) this.unlock("score_250k");
    if (G.runBosses >= 3) this.unlock("chal_boss_3");
    if (G.runBosses >= 5) this.unlock("chal_boss_5");
    if ((st.challengeRuns || 0) >= 5) this.unlock("chal_runs_5");
    if ((st.challengeRuns || 0) >= 20) this.unlock("chal_runs_20");
    if ((st.challengePoints || 0) >= 5000) this.unlock("chal_pts_5k");

    // Collection
    if (Meta.ships.size >= 2) this.unlock("ship_2");
    if (Meta.ships.size >= 4) this.unlock("ship_4");
    if (SHIPS.every((sh) => Meta.ships.has(sh.id))) this.unlock("collector");
    const totalPerks = PERKS.reduce((sum, p) => sum + Meta.perkLevel(p.id), 0);
    const maxPerks = PERKS.reduce((sum, p) => sum + p.max, 0);
    if (totalPerks >= 1) this.unlock("perk_first");
    if (totalPerks >= 5) this.unlock("perk_5");
    if (totalPerks >= maxPerks) this.unlock("perk_max");
    const extraSkins = Math.max(0, Meta.skins.size - 1);
    if (extraSkins >= 1) this.unlock("skin_first");
    if (extraSkins >= 3) this.unlock("skin_3");
    if (SKINS.filter((s) => s.tier === "points").every((s) => Meta.skins.has(s.id))) this.unlock("skin_all_pts");
    if (SKINS.some((s) => s.tier === "premium" && Meta.skins.has(s.id))) this.unlock("skin_premium");
    if (SKINS.every((s) => Meta.skins.has(s.id))) this.unlock("skin_all");
    if ((st.bundlesClaimed || 0) >= 1) this.unlock("bundle_1");
    if ((st.bundlesClaimed || 0) >= 3) this.unlock("bundle_3");
    const pe = st.pointsEarned || 0;
    if (pe >= 1000) this.unlock("pts_1k");
    if (pe >= 5000) this.unlock("pts_5k");
    if (pe >= 15000) this.unlock("pts_15k");

    // Feats
    if ((st.flawlessWaves || 0) >= 5) this.unlock("flawless_5");
  },
  // 只倒數最前面那一則，讓同時解鎖的多個成就會逐一完整顯示（不會被一起吃掉）
  update(dt) {
    if (!this.toasts.length || G.bossActive || G.banner) return;   // 魔王戰／關卡橫幅後再顯示，不遮讀彈
    this.toasts[0].time -= dt;
    if (this.toasts[0].time <= 0) this.toasts.shift();
  },
};

// 各畫面即時模式的可點區域（每幀繪製時更新，onDown 讀取）
const ui = {};
// 全畫面 UI 狀態（成就牆分類/分頁、劇情章節頁、商城分頁/預覽/模擬儲值彈窗）
let achCat = "all", achPage = 0;
let storyPage = 0;
let shopTab = "points", shopPage = 0, shopPreviewSkin = "classic", shopModal = null;
let hangarTab = "pilots";
// 點擊特效粒子
const uiFx = [];
function spawnUiFx(x, y, style = "tap") {
  const isBuy = style === "buy", isErr = style === "error", isConfirm = style === "confirm";
  const ringCol = isBuy ? "#eab43d" : isErr ? "#c93b2b" : isConfirm ? "#5fa89b" : "#f6e7c1";
  uiFx.push({ kind: "ring", x, y, life: 0.28, max: 0.28, r: (isBuy ? 42 : 26) * scale, color: ringCol });
  const count = isBuy ? 12 : 6;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + rand(-0.25, 0.25);
    const sp = rand(65, isBuy ? 185 : 130) * scale;
    uiFx.push({
      kind: "spark", x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: isBuy ? 0.42 : 0.26, max: isBuy ? 0.42 : 0.26,
      size: rand(2.2, isBuy ? 4.4 : 3.2) * scale,
      color: isBuy ? choice(["#eab43d", "#fbf0d2", "#c93b2b"]) : isErr ? "#c93b2b" : choice(["#eab43d", "#f6e7c1", "#5fa89b"]),
    });
  }
  if (isBuy) {
    uiFx.push({ kind: "label", x, y: y - 10 * scale, vy: -42 * scale, life: 0.65, max: 0.65, text: "KA-CHING!", color: "#eab43d" });
  }
}
function updateUiFx(dt) {
  for (let i = uiFx.length - 1; i >= 0; i--) {
    const f = uiFx[i];
    f.life -= dt;
    if (f.vx) f.x += f.vx * dt;
    if (f.vy) f.y += f.vy * dt;
    if (f.life <= 0) uiFx.splice(i, 1);
  }
}
function drawUiFx() {
  if (!uiFx.length) return;
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (const f of uiFx) {
    const k = clamp(f.life / f.max, 0, 1);
    ctx.globalAlpha = k;
    if (f.kind === "ring") {
      const r = f.r * (1 - k * 0.72);
      ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, TAU);
      ctx.lineWidth = (1.5 + 3.2 * k) * scale; ctx.strokeStyle = INK; ctx.stroke();
      ctx.lineWidth = (0.8 + 1.8 * k) * scale; ctx.strokeStyle = f.color; ctx.stroke();
    } else if (f.kind === "spark") {
      ctx.fillStyle = f.color; ctx.strokeStyle = INK; ctx.lineWidth = 1.1 * scale;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.size * (0.4 + 0.6 * k), 0, TAU); ctx.fill(); ctx.stroke();
    } else if (f.kind === "label") {
      ctx.font = "900 " + (14 * scale) + "px " + FONT_DISPLAY;
      ctx.textAlign = "center";
      ctx.lineWidth = 3 * scale; ctx.strokeStyle = INK; ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
    }
  }
  ctx.restore();
}
function uiTap(px, py, kind = "tap") {
  Sound.uiClick(kind);
  spawnUiFx(px, py, kind);
}
// 排行榜名字輸入
let nameSlots = ["A", "A", "A"], nameSlot = 0, lastRank = -1;

// ---------- Meta 進度（星塵幣 / 遊戲積分 / 戰機 / 皮膚 / 劇情章節 / 生涯統計）----------
const SHIPS = [
  { id: "vanguard", name: "先鋒", color: "#5fa89b", cost: 0,   desc: "均衡機體，新手首選",   start: {} },
  { id: "vulcan",   name: "火神", color: "#c93b2b", cost: 300, desc: "高射速起手",           start: { rapid: 2 } },
  { id: "spreader", name: "散華", color: "#eab43d", cost: 300, desc: "起手寬幅散彈＋側翼",   start: { spread: 1, side: 1 } },
  { id: "piercer",  name: "雷霆", color: "#5a769e", cost: 600, desc: "主砲貫穿、單體高傷",   start: { pierce: 1, dmg: 1 } },
  { id: "hunter",   name: "獵鷹", color: "#6b9963", cost: 600, desc: "自帶追蹤飛彈",         start: { homing: 1 } },
  { id: "aegis",    name: "磐盾", color: "#8eb2be", cost: 900, desc: "多一命＋起手護盾，耐打", start: { shield: 1, lives: 1 } },
];
const PERKS = [
  { id: "max_life",     name: "額外生命", desc: "起始＋最大生命 +1", max: 2, cost: (l) => 250 * (l + 1) },
  { id: "magnet",       name: "道具磁吸", desc: "自動吸附道具範圍",   max: 3, cost: (l) => 200 * (l + 1) },
  { id: "start_bomb",   name: "起始炸彈", desc: "開局多帶 1 顆炸彈",  max: 2, cost: (l) => 200 * (l + 1) },
  { id: "start_shield", name: "起始護盾", desc: "開局自帶 1 層護盾",  max: 1, cost: () => 400 },
  { id: "start_dmg",    name: "起始火力", desc: "開局子彈傷害 +1",    max: 2, cost: (l) => 300 * (l + 1) },
  { id: "star_gain",    name: "星塵加成", desc: "局末星塵 +15%",      max: 3, cost: (l) => 250 * (l + 1) },
];
function defaultMetaStats() {
  return {
    kills: 0, cancels: 0, bosses: 0, runs: 0, challengeRuns: 0, overdrives: 0, beams: 0,
    bombs: 0, counters: 0, flawlessWaves: 0, maxWave: 0, maxScore: 0, maxCombo: 0,
    maxCancelCombo: 0, storyPoints: 0, challengePoints: 0, pointsEarned: 0, bundlesClaimed: 0,
    enemyKills: {},
  };
}
function todayKey() {
  const d = new Date();
  return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
}
const Meta = {
  stars: parseInt(load("starfall_stars", "0"), 10) || 0,
  points: parseInt(load("starfall_points", "0"), 10) || 0,
  ships: new Set(load("starfall_ships", "vanguard").split(",").filter(Boolean)),
  selected: load("starfall_ship", "vanguard"),
  skins: new Set(load("starfall_skins", "classic").split(",").filter(Boolean)),
  equippedSkin: load("starfall_skin", "classic"),
  claimedPacks: new Set(load("starfall_packs", "").split(",").filter(Boolean)),
  claimedChests: new Set(load("starfall_chests", "").split(",").filter(Boolean)),
  dailyGiftDate: load("starfall_daily", ""),
  lastPatrolAt: parseInt(load("starfall_patrol_ts", "0"), 10) || (Date.now() - 1800000),
  storyCleared: {},
  pilotLevels: {},
  stats: defaultMetaStats(),
  perks: {},
  load() {
    try { this.perks = JSON.parse(load("starfall_perks", "{}")) || {}; } catch (e) { this.perks = {}; }
    try { this.storyCleared = JSON.parse(load("starfall_story", "{}")) || {}; } catch (e) { this.storyCleared = {}; }
    try { this.pilotLevels = JSON.parse(load("starfall_pilot_lv", "{}")) || {}; } catch (e) { this.pilotLevels = {}; }
    try {
      const s = JSON.parse(load("starfall_stats", "{}"));
      this.stats = Object.assign(defaultMetaStats(), s || {});
      if (!this.stats.enemyKills || typeof this.stats.enemyKills !== "object") this.stats.enemyKills = {};
    } catch (e) { this.stats = defaultMetaStats(); }
    this.ships.add("vanguard");
    if (!this.ships.has(this.selected)) this.selected = "vanguard";
    this.skins.add("classic");
    if (!this.skins.has(this.equippedSkin)) this.equippedSkin = "classic";
    shopPreviewSkin = this.equippedSkin;
  },
  shipDef(id) { return SHIPS.find((s) => s.id === (id || this.selected)) || SHIPS[0]; },
  pilotProfile(id) {
    const key = id || this.selected;
    return PILOT_PROFILES[key] || {
      id: key, pilotName: this.shipDef(key).name, rarity: "A", element: "疾風", elColor: "#5fa89b",
      title: "王牌飛行員", portrait: "ace", gunName: "發條主砲", stuntName: "逆轉反擊",
      stuntDesc: "吸收粉紅子彈觸發反擊彈幕", ultName: "超載終極技", ultDesc: "清空全場彈幕並重創敵陣", passive: "",
    };
  },
  pilotLevel(id) { return Math.max(1, Math.min(10, this.pilotLevels[id || this.selected] || 1)); },
  pilotUpgradeCost(id) { return 180 * this.pilotLevel(id); },
  upgradePilot(id) {
    const key = id || this.selected;
    const lv = this.pilotLevel(key);
    if (lv >= 10 || !this.ships.has(key)) return false;
    const cost = this.pilotUpgradeCost(key);
    if (this.points < cost) return false;
    this.points -= cost;
    this.pilotLevels[key] = lv + 1;
    this.save();
    Ach.evaluate();
    return true;
  },
  patrolPending() {
    const mins = clamp(Math.floor((Date.now() - (this.lastPatrolAt || Date.now())) / 60000), 0, 480);
    return { mins, points: Math.floor(mins * 6), stars: Math.floor(mins * 2) };
  },
  claimPatrol() {
    const p = this.patrolPending();
    if (p.points <= 0 && p.stars <= 0) return false;
    this.stars += p.stars;
    this.addPoints(p.points, "patrol");
    this.lastPatrolAt = Date.now();
    this.save();
    Ach.evaluate();
    return true;
  },
  totalStoryStars() {
    return Object.values(this.storyCleared).reduce((sum, v) => sum + ((v && v.stars) || 0), 0);
  },
  canClaimChest(c) {
    return !!(c && !this.claimedChests.has(c.id) && this.totalStoryStars() >= c.stars);
  },
  claimChest(c) {
    if (!this.canClaimChest(c)) return false;
    this.claimedChests.add(c.id);
    if (c.dust) this.stars += c.dust;
    if (c.points) this.addPoints(c.points, "story");
    this.save();
    Ach.evaluate();
    return true;
  },
  skinDef(id) { return SKIN_MAP.get(id || this.equippedSkin) || SKINS[0]; },
  perkLevel(id) { return this.perks[id] || 0; },
  save() {
    store("starfall_stars", String(this.stars));
    store("starfall_points", String(this.points));
    store("starfall_ships", Array.from(this.ships).join(","));
    store("starfall_ship", this.selected);
    store("starfall_skins", Array.from(this.skins).join(","));
    store("starfall_skin", this.equippedSkin);
    store("starfall_packs", Array.from(this.claimedPacks).join(","));
    store("starfall_chests", Array.from(this.claimedChests).join(","));
    store("starfall_daily", this.dailyGiftDate || "");
    store("starfall_patrol_ts", String(this.lastPatrolAt || Date.now()));
    store("starfall_story", JSON.stringify(this.storyCleared));
    store("starfall_pilot_lv", JSON.stringify(this.pilotLevels));
    store("starfall_stats", JSON.stringify(this.stats));
    store("starfall_perks", JSON.stringify(this.perks));
  },
  addStars(n) { if (!n) return; this.stars += n; this.save(); },
  addPoints(n, source) {
    if (!(n > 0)) return;
    this.points += n;
    this.stats.pointsEarned = (this.stats.pointsEarned || 0) + n;
    if (source === "story") this.stats.storyPoints = (this.stats.storyPoints || 0) + n;
    if (source === "challenge") this.stats.challengePoints = (this.stats.challengePoints || 0) + n;
    this.save();
  },
  incStat(key, delta = 1) {
    this.stats[key] = (this.stats[key] || 0) + delta;
  },
  incEnemyKill(type) {
    if (!this.stats.enemyKills) this.stats.enemyKills = {};
    this.stats.enemyKills[type] = (this.stats.enemyKills[type] || 0) + 1;
  },
  maxStat(key, val) {
    if ((val || 0) > (this.stats[key] || 0)) this.stats[key] = val;
  },
  storyUnlocked(chId) {
    if (chId <= 1) return true;
    const prev = this.storyCleared[String(chId - 1)];
    return !!(prev && prev.stars > 0);
  },
  recordStoryClear(chId, stars, score) {
    const key = String(chId);
    const cur = this.storyCleared[key] || { stars: 0, best: 0 };
    this.storyCleared[key] = {
      stars: Math.max(cur.stars || 0, stars || 1),
      best: Math.max(cur.best || 0, score || 0),
    };
    this.save();
    Ach.evaluate();
  },
  equipSkin(id) {
    if (!this.skins.has(id)) return false;
    this.equippedSkin = id;
    shopPreviewSkin = id;
    this.save();
    return true;
  },
  buySkin(skin) {
    if (!skin || this.skins.has(skin.id)) return false;
    if (skin.tier === "points") {
      if (this.points < skin.costPoints) return false;
      this.points -= skin.costPoints;
    }
    this.skins.add(skin.id);
    this.equippedSkin = skin.id;
    shopPreviewSkin = skin.id;
    this.save();
    Ach.evaluate();
    return true;
  },
  canClaimBundle(b) {
    if (!b) return false;
    if (b.kind === "free_once") return !this.claimedPacks.has(b.id);
    if (b.kind === "daily") return this.dailyGiftDate !== todayKey();
    if (b.kind === "stars") return this.stars >= (b.costStars || 0);
    if (b.kind === "paid") return !this.claimedPacks.has(b.id);
    return false;
  },
  claimBundle(b) {
    if (!this.canClaimBundle(b)) return false;
    if (b.kind === "stars") this.stars -= b.costStars;
    else if (b.kind === "daily") this.dailyGiftDate = todayKey();
    else this.claimedPacks.add(b.id);
    if (b.grantStars) this.stars += b.grantStars;
    if (b.grantPoints) this.addPoints(b.grantPoints, "bundle");
    if (Array.isArray(b.grantSkins)) {
      for (const sid of b.grantSkins) {
        this.skins.add(sid);
        this.equippedSkin = sid;
        shopPreviewSkin = sid;
      }
    }
    this.incStat("bundlesClaimed", 1);
    this.save();
    Ach.evaluate();
    return true;
  },
  unlockShip(s) {
    if (this.ships.has(s.id) || this.stars < s.cost) return false;
    this.stars -= s.cost; this.ships.add(s.id);
    if (this.selected === "vanguard") this.selected = s.id;   // 只在仍用預設機時自動換上，不覆蓋玩家刻意的選擇
    this.save();
    Ach.evaluate();
    return true;
  },
  buyPerk(p) {
    const l = this.perkLevel(p.id);
    if (l >= p.max) return false;
    const c = p.cost(l);
    if (this.stars < c) return false;
    this.stars -= c; this.perks[p.id] = l + 1; this.save();
    Ach.evaluate();
    return true;
  },
};
Meta.load();

// 升級三選一的卡池（cap 回傳 true 才會出現）
const SUPER_TECH_DEF = {
  tesla: {
    id: "tesla", icon: "⚡", name: "特斯拉電球", evoName: "特斯拉超載電球", color: "#5ce1ff",
    desc: ["發射貫穿電球持續電擊周遭", "雙發電球＋擴大電擊範圍", "★EVO 雙聯超載電漿球・融王神技"],
  },
  orbit: {
    id: "orbit", icon: "🪐", name: "迴轉星球", evoName: "雙軌流星環", color: "#ffd34d",
    desc: ["召喚 2 顆公轉星球撞擊近敵", "增至 3 顆高速公轉星球", "★EVO 4 顆流星環・自動消毀敵彈"],
  },
  fireworks: {
    id: "fireworks", icon: "🎆", name: "追蹤煙花", evoName: "滿天星煙花齊射", color: "#ff7cb8",
    desc: ["定時發射 2 枚追蹤爆裂煙花", "增至 3 枚煙花＋大範圍濺射", "★EVO 5 枚滿天星齊射・清屏爆破"],
  },
  bouncer: {
    id: "bouncer", icon: "🔮", name: "彈射電球", evoName: "連鎖彈球發射器", color: "#7effb2",
    desc: ["發射可於螢幕與敵間彈跳的電球", "彈跳次數提升至 4 次＋提速", "★EVO 雙發 6 連彈跳・割草清場"],
  },
  airstrike: {
    id: "airstrike", icon: "✈️", name: "精準空襲", evoName: "毀滅者地毯轟炸", color: "#ff6b4a",
    desc: ["鎖定最強敵機呼叫高爆空襲", "縮短冷卻＋擴大轟炸衝擊波", "★EVO 連續 3 發地毯轟炸重創魔王"],
  },
};
const CARDS = [
  { id: "tesla",     techId: "tesla",     icon: "⚡", name: "特斯拉電球", desc: "發射貫穿電球電擊敵陣", cap: (p) => (p.tech?.tesla || 0) < 3,     apply: (p) => { p.tech.tesla = (p.tech.tesla || 0) + 1; } },
  { id: "orbit",     techId: "orbit",     icon: "🪐", name: "迴轉星球",   desc: "公轉行星繞身護航撞敵", cap: (p) => (p.tech?.orbit || 0) < 3,     apply: (p) => { p.tech.orbit = (p.tech.orbit || 0) + 1; } },
  { id: "fireworks", techId: "fireworks", icon: "🎆", name: "追蹤煙花",   desc: "自動鎖敵發射爆裂煙花", cap: (p) => (p.tech?.fireworks || 0) < 3, apply: (p) => { p.tech.fireworks = (p.tech.fireworks || 0) + 1; } },
  { id: "bouncer",   techId: "bouncer",   icon: "🔮", name: "彈射電球",   desc: "在戰場與敵群間反彈貫穿", cap: (p) => (p.tech?.bouncer || 0) < 3,   apply: (p) => { p.tech.bouncer = (p.tech.bouncer || 0) + 1; } },
  { id: "airstrike", techId: "airstrike", icon: "✈️", name: "精準空襲",   desc: "鎖定高威脅敵機空投轟炸", cap: (p) => (p.tech?.airstrike || 0) < 3, apply: (p) => { p.tech.airstrike = (p.tech.airstrike || 0) + 1; } },
  { id: "spread", icon: "💥", name: "三向散彈", desc: "散射多一道",     cap: (p) => p.spread < 3,        apply: (p) => p.spread++ },
  { id: "rapid",  icon: "💨", name: "加速射擊", desc: "增加每四拍的齊射次數", cap: (p) => p.rapid < 5,         apply: (p) => p.rapid++ },
  { id: "power",  icon: "🔺", name: "強化彈頭", desc: "子彈傷害 +1",    cap: (p) => p.dmg < 5,           apply: (p) => p.dmg++ },
  { id: "side",   icon: "🛩", name: "側翼僚機", desc: "實體僚機分列兩翼", cap: (p) => p.side < 2,          apply: (p) => p.side++ },
  { id: "homing", icon: "🚀", name: "追蹤飛彈", desc: "自動鎖敵飛彈",   cap: (p) => p.homing < 3,        apply: (p) => p.homing++ },
  { id: "pierce", icon: "🏹", name: "貫穿彈",   desc: "子彈可穿透敵人", cap: (p) => p.pierce < 3,        apply: (p) => p.pierce++ },
  { id: "shield", icon: "🛡", name: "能量護盾", desc: "護盾 +1",        cap: (p) => p.shield < 3,        apply: (p) => p.shield++ },
  { id: "bomb",   icon: "💣", name: "追加炸彈", desc: "炸彈 +1",        cap: () => G.bombs < 3,           apply: () => { G.bombs = Math.min(3, G.bombs + 1); } },
  { id: "life",   icon: "❤️", name: "修復裝甲", desc: "生命 +1",        cap: (p) => p.lives < p.maxLives, apply: (p) => { p.lives = Math.min(p.maxLives, p.lives + 1); } },
  { id: "magnet", icon: "🧲", name: "道具磁吸", desc: "吸附道具範圍 +", cap: (p) => p.magnet < 4,        apply: (p) => p.magnet++ },
];
const BONUS = { id: "bonus", icon: "✨", name: "緊急補給", desc: "補給並加分", cap: () => true, apply: (p) => {
  if (p.shield < 3) p.shield++; else if (G.bombs < 3) G.bombs++; else G.score += 500;   // 永不浪費
  G.score += 300;
} };
const MINI_CARDS = [
  { id: "mini_rapid",  icon: "💨", name: "射速校準", desc: "每四拍打出更多齊射", cap: (p) => p.rapid < 5, apply: (p) => p.rapid++ },
  { id: "mini_power",  icon: "🔺", name: "彈頭校準", desc: "子彈傷害 +1",  cap: (p) => p.dmg < 5,   apply: (p) => p.dmg++ },
  { id: "mini_shield", icon: "🛡", name: "護盾補給", desc: "護盾 +1",      cap: (p) => p.shield < 3, apply: (p) => p.shield++ },
  { id: "mini_bomb",   icon: "💣", name: "炸彈補給", desc: "炸彈 +1",      cap: () => G.bombs < 3,   apply: () => { G.bombs = Math.min(3, G.bombs + 1); } },
];
const MINI_BONUS = { id: "mini_bonus", icon: "✨", name: "安全補給", desc: "護盾或分數補給", cap: () => true, apply: (p) => {
  if (p.shield < 3) p.shield++; else G.score += 300;
} };

// ---------- 星空背景 ----------
const STAR_LAYERS = [
  // 遠星數量最多且近乎點狀；真正有尾跡的近星只占約一成，避免整片像下雨。
  { share: 0.58, r: [0.28, 0.55], v: [7, 13],  a: [0.16, 0.32], trail: [0, 0.35],  spread: 0.06 },
  { share: 0.31, r: [0.48, 0.88], v: [18, 30], a: [0.28, 0.52], trail: [0.35, 1.25], spread: 0.13 },
  { share: 0.11, r: [0.78, 1.3],  v: [42, 68], a: [0.5, 0.82],  trail: [1.2, 3.8],   spread: 0.22 },
];
function pickStarLayer() {
  const n = Math.random();
  return n < STAR_LAYERS[0].share ? 0 : n < STAR_LAYERS[0].share + STAR_LAYERS[1].share ? 1 : 2;
}
function resetStar(s, initial) {
  const d = STAR_LAYERS[s.layer];
  s.x = rand(-W * 0.04, W * 1.04);
  s.y = initial ? rand(-H * 0.06, H * 1.04) : rand(-H * 0.14, -4);
  s.r = rand(d.r[0], d.r[1]) * scale;
  s.v = rand(d.v[0], d.v[1]) * scale;
  s.a = rand(d.a[0], d.a[1]);
  s.trail = rand(d.trail[0], d.trail[1]) * scale;
  s.phase = rand(0, TAU);
  s.twinkle = rand(0.45, 1.05);
  s.tint = Math.random() < 0.72 ? 0 : Math.random() < 0.62 ? 1 : Math.random() < 0.72 ? 2 : 3;
  s.glint = s.layer > 0 && Math.random() < (s.layer === 2 ? 0.18 : 0.035);
  s.dirX = 0; s.dirY = 1;
}
function initStars() {
  stars = [];
  const count = clamp(Math.round((W * H) / 3200), 100, 260);
  for (let i = 0; i < count; i++) {
    const s = { layer: pickStarLayer() };
    resetStar(s, true);
    stars.push(s);
  }
}
function updateStars(dt) {
  const rawWarp = clamp(G.warpT / 0.75, 0, 1);
  const warp = rawWarp * rawWarp * (3 - 2 * rawWarp);
  const vanishX = W * 0.5 + Math.sin(G.time * 0.11) * W * 0.025;
  const vanishY = -H * 0.18;
  for (const s of stars) {
    const d = STAR_LAYERS[s.layer];
    const dx = s.x - vanishX, dy = s.y - vanishY;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const speed = s.v * (1 + warp * (6 + s.layer * 2.3));
    const vx = (dx / dist) * speed * d.spread + Math.sin(G.time * 0.17 + s.phase) * 0.24 * s.layer * scale;
    const vy = speed * (0.96 + (dy / dist) * 0.04);
    const mag = Math.max(1, Math.hypot(vx, vy));
    s.dirX = vx / mag; s.dirY = vy / mag;
    s.x += vx * dt; s.y += vy * dt;
    if (s.x < -12 || s.x > W + 12 || s.y > H + 12) resetStar(s, false);
  }
}

// ---------- 程序式關卡地圖 ----------
// 靜態大地標只在換關或 resize 時預繪一次；每幀只 drawImage + 少量寬幅動態線條。
// seed 使用完整 stage（非 zone modulo），所以第 6 關回到外環主題時仍會有不同構圖。
function makeMapRandom(stage) {
  let state = (0x9e3779b9 ^ Math.imul(stage + 1, 0x85ebca6b)) >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
function mapPoly(m, pts) {
  m.beginPath();
  for (let i = 0; i < pts.length; i++) i ? m.lineTo(pts[i][0], pts[i][1]) : m.moveTo(pts[i][0], pts[i][1]);
  m.closePath();
}
function bakeOrbitMap(m, rnd, stage) {
  const side = stage % 2 ? 1 : -1;
  const px = side < 0 ? -W * 0.18 : W * 1.18;
  const py = H * (0.72 + rnd() * 0.08);
  const pr = Math.max(W, H) * 0.4;
  const planet = m.createRadialGradient(px - side * pr * 0.2, py - pr * 0.24, pr * 0.05, px, py, pr);
  planet.addColorStop(0, "rgba(55,72,122,0.72)");
  planet.addColorStop(0.58, "rgba(18,24,58,0.9)");
  planet.addColorStop(1, "rgba(3,5,18,0.98)");
  m.fillStyle = planet; m.beginPath(); m.arc(px, py, pr, 0, TAU); m.fill();
  m.strokeStyle = "rgba(88,220,238,0.22)"; m.lineWidth = 3 * scale;
  m.beginPath(); m.arc(px, py, pr * 1.01, -1.9, 0.4); m.stroke();

  m.save();
  m.translate(W * 0.5, H * (0.34 + rnd() * 0.05));
  m.rotate(side * (-0.1 + rnd() * 0.04));
  for (let i = 0; i < 3; i++) {
    m.strokeStyle = i === 0 ? "rgba(72,230,240,0.2)" : "rgba(130,160,230,0.1)";
    m.lineWidth = (i === 0 ? 2.2 : 1) * scale;
    m.beginPath(); m.ellipse(0, 0, W * (0.62 + i * 0.12), H * (0.09 + i * 0.025), 0, 0, TAU); m.stroke();
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + stage * 0.37;
    const bx = Math.cos(a) * W * 0.62, by = Math.sin(a) * H * 0.09;
    m.fillStyle = "rgba(120,245,255,0.28)";
    m.fillRect(bx - 5 * scale, by - 2 * scale, 10 * scale, 4 * scale);
  }
  m.restore();

  const sx = side < 0 ? W * 0.82 : W * 0.18, sy = H * 0.2;
  m.fillStyle = "rgba(7,12,30,0.88)";
  m.fillRect(sx - 24 * scale, sy - 46 * scale, 48 * scale, 92 * scale);
  m.fillRect(sx - 58 * scale, sy - 9 * scale, 116 * scale, 18 * scale);
  m.strokeStyle = "rgba(72,230,240,0.2)"; m.lineWidth = 1.4 * scale;
  m.strokeRect(sx - 24 * scale, sy - 46 * scale, 48 * scale, 92 * scale);
  m.beginPath(); m.moveTo(sx, sy - 46 * scale); m.lineTo(sx, sy - 82 * scale); m.stroke();
}
function bakeCrystalMap(m, rnd) {
  for (let i = 0; i < 6; i++) {
    const x = rnd() * W, y = H * (0.08 + rnd() * 0.82), r = Math.max(W, H) * (0.16 + rnd() * 0.16);
    const cloud = m.createRadialGradient(x, y, 0, x, y, r);
    const warm = i % 2 === 0;
    cloud.addColorStop(0, warm ? "rgba(177,72,255,0.14)" : "rgba(70,90,210,0.11)");
    cloud.addColorStop(0.52, warm ? "rgba(104,36,180,0.075)" : "rgba(44,54,140,0.06)");
    cloud.addColorStop(1, "rgba(40,20,80,0)");
    m.fillStyle = cloud; m.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const h = (62 + rnd() * 135) * scale, w = (18 + rnd() * 34) * scale;
      const x = side < 0 ? rnd() * W * 0.13 : W - rnd() * W * 0.13;
      const y = H * (0.12 + i * 0.125 + rnd() * 0.05);
      const lean = side * (8 + rnd() * 18) * scale;
      mapPoly(m, [[x, y - h], [x + w * 0.52, y - h * 0.18], [x + lean, y + h * 0.12], [x - w * 0.48, y - h * 0.12]]);
      m.fillStyle = "rgba(125,72,210,0.11)"; m.fill();
      m.strokeStyle = "rgba(214,166,255,0.2)"; m.lineWidth = 1.2 * scale; m.stroke();
      m.beginPath(); m.moveTo(x, y - h); m.lineTo(x + lean * 0.25, y - h * 0.08); m.stroke();
    }
  }
}
function bakeDebrisMap(m, rnd, stage) {
  const side = stage % 2 ? -1 : 1;
  const gx = side < 0 ? W * 0.1 : W * 0.9, gy = H * 0.22, gr = Math.max(W, H) * 0.28;
  const glow = m.createRadialGradient(gx, gy, 0, gx, gy, gr);
  glow.addColorStop(0, "rgba(255,118,50,0.16)"); glow.addColorStop(0.45, "rgba(170,48,25,0.07)"); glow.addColorStop(1, "rgba(80,20,10,0)");
  m.fillStyle = glow; m.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);

  m.save(); m.translate(W * 0.5, H * 0.57); m.rotate(-0.34 + rnd() * 0.18);
  m.strokeStyle = "rgba(10,8,15,0.9)"; m.lineWidth = 18 * scale;
  for (const a of [[0.15, 1.8], [2.18, 3.9], [4.35, 5.65]]) { m.beginPath(); m.arc(0, 0, W * 0.48, a[0], a[1]); m.stroke(); }
  m.strokeStyle = "rgba(255,112,48,0.14)"; m.lineWidth = 2 * scale;
  for (const a of [[0.15, 1.8], [2.18, 3.9], [4.35, 5.65]]) { m.beginPath(); m.arc(0, 0, W * 0.48, a[0], a[1]); m.stroke(); }
  m.restore();

  for (let i = 0; i < 12; i++) {
    const edge = rnd() < 0.72;
    const x = edge ? (rnd() < 0.5 ? rnd() * W * 0.18 : W * (0.82 + rnd() * 0.18)) : rnd() * W;
    const y = edge ? rnd() * H : rnd() * H * 0.24;
    const rr = (10 + rnd() * 25) * scale, pts = [];
    for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU, r = rr * (0.72 + rnd() * 0.38); pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); }
    mapPoly(m, pts); m.fillStyle = "rgba(23,15,20,0.86)"; m.fill();
    m.strokeStyle = "rgba(255,126,62,0.16)"; m.lineWidth = 1.2 * scale; m.stroke();
    m.beginPath(); m.moveTo(x - rr * 0.55, y + rr * 0.1); m.lineTo(x - rr * 0.08, y - rr * 0.2); m.lineTo(x + rr * 0.45, y + rr * 0.18); m.stroke();
  }
}
function bakeIceMap(m, rnd, stage) {
  const side = stage % 2 ? -1 : 1;
  const mx = side < 0 ? W * 0.16 : W * 0.84, my = H * 0.2, mr = Math.max(W, H) * 0.24;
  const moon = m.createRadialGradient(mx - side * mr * 0.22, my - mr * 0.18, mr * 0.04, mx, my, mr);
  moon.addColorStop(0, "rgba(188,239,255,0.5)"); moon.addColorStop(0.45, "rgba(48,92,120,0.5)"); moon.addColorStop(1, "rgba(4,16,28,0.96)");
  m.fillStyle = moon; m.beginPath(); m.arc(mx, my, mr, 0, TAU); m.fill();
  m.strokeStyle = "rgba(160,240,255,0.22)"; m.lineWidth = 2.4 * scale;
  m.beginPath(); m.arc(mx, my, mr * 1.01, -2.2, 0.9); m.stroke();

  for (const edge of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const x = edge < 0 ? -W * 0.02 + rnd() * W * 0.16 : W * 1.02 - rnd() * W * 0.16;
      const y = H * (0.22 + i * 0.13 + rnd() * 0.045);
      const h = (70 + rnd() * 125) * scale, w = (28 + rnd() * 45) * scale;
      mapPoly(m, [[x, y - h * 0.55], [x + edge * w, y], [x + edge * w * 0.28, y + h * 0.55], [x - edge * w * 0.18, y + h * 0.12]]);
      m.fillStyle = "rgba(102,194,224,0.075)"; m.fill();
      m.strokeStyle = "rgba(178,239,255,0.18)"; m.lineWidth = 1.1 * scale; m.stroke();
    }
  }
  m.strokeStyle = "rgba(164,232,255,0.075)"; m.lineWidth = 1 * scale;
  for (let i = 0; i < 5; i++) {
    const x = W * (0.18 + rnd() * 0.64), y = H * (0.34 + rnd() * 0.52);
    m.beginPath(); m.moveTo(x, y); m.lineTo(x + (rnd() - 0.5) * 90 * scale, y + 55 * scale); m.lineTo(x + (rnd() - 0.5) * 130 * scale, y + 120 * scale); m.stroke();
  }
}
function bakeCoreMap(m, rnd, stage) {
  const cx = W * 0.5, cy = H * (0.39 + rnd() * 0.04), base = Math.min(W, H) * 0.34;
  const core = m.createRadialGradient(cx, cy, 0, cx, cy, base * 1.25);
  core.addColorStop(0, "rgba(255,211,77,0.17)"); core.addColorStop(0.28, "rgba(135,84,18,0.08)"); core.addColorStop(1, "rgba(60,36,5,0)");
  m.fillStyle = core; m.fillRect(cx - base * 1.3, cy - base * 1.3, base * 2.6, base * 2.6);
  m.save(); m.translate(cx, cy); m.rotate(stage * 0.17);
  for (let ring = 1; ring <= 5; ring++) {
    const r = base * (0.42 + ring * 0.28);
    m.strokeStyle = "rgba(255,211,77," + (0.19 - ring * 0.023) + ")";
    m.lineWidth = (ring % 2 ? 2 : 1) * scale;
    m.beginPath();
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6; i ? m.lineTo(Math.cos(a) * r, Math.sin(a) * r) : m.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    m.closePath(); m.stroke();
  }
  m.fillStyle = "rgba(255,226,125,0.16)"; m.beginPath(); m.arc(0, 0, base * 0.15, 0, TAU); m.fill();
  m.restore();

  for (const side of [-1, 1]) {
    const x = side < 0 ? W * 0.06 : W * 0.94;
    m.fillStyle = "rgba(20,14,8,0.88)"; m.fillRect(x - 34 * scale, H * 0.08, 68 * scale, H * 0.84);
    m.strokeStyle = "rgba(255,211,77,0.13)"; m.lineWidth = 1.4 * scale; m.strokeRect(x - 34 * scale, H * 0.08, 68 * scale, H * 0.84);
    for (let y = H * 0.15; y < H * 0.88; y += 76 * scale) {
      m.beginPath(); m.moveTo(x - 26 * scale, y); m.lineTo(x + 26 * scale, y); m.stroke();
    }
  }
}
function drawMapArtCover(m, img, stage) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!iw || !ih) return false;
  const cycle = Math.floor(stage / ZONES.length);
  const zoom = 1.025 + (stage % 3) * 0.008;
  const fit = Math.max(W / iw, H / ih) * zoom;
  const dw = iw * fit, dh = ih * fit;
  const maxPan = Math.max(0, (dw - W) * 0.32);
  const dx = (W - dw) * 0.5 + Math.sin(stage * 1.73) * maxPan;
  const dy = (H - dh) * 0.5 + Math.cos(stage * 0.91) * Math.max(0, (dh - H) * 0.12);
  sceneryFrame = { stage, dx, dy, dw, dh, flip: !!(cycle % 2) };
  m.save();
  // 同一氣候進入下一輪時左右翻轉並換裁切位置，避免第 31 波後完全重播同一張地貌。
  if (cycle % 2) { m.translate(W, 0); m.scale(-1, 1); }
  m.drawImage(img, dx, dy, dw, dh);
  m.restore();
  return true;
}
function drawMapReadabilityVeil(m, zone) {
  // 地貌保留在兩側，中央飛行帶壓暗；敵彈不用另加粗描邊也能維持辨識度。
  const lane = m.createLinearGradient(0, 0, W, 0);
  const a = zone.combatVeil || 0.28;
  lane.addColorStop(0, "rgba(1,4,8,0.04)");
  lane.addColorStop(0.22, "rgba(1,4,8,0.1)");
  lane.addColorStop(0.39, "rgba(1,4,8," + (a * 0.72) + ")");
  lane.addColorStop(0.5, "rgba(1,4,8," + a + ")");
  lane.addColorStop(0.61, "rgba(1,4,8," + (a * 0.72) + ")");
  lane.addColorStop(0.78, "rgba(1,4,8,0.1)");
  lane.addColorStop(1, "rgba(1,4,8,0.04)");
  m.fillStyle = lane; m.fillRect(0, 0, W, H);

  const hudShade = m.createLinearGradient(0, 0, 0, H);
  hudShade.addColorStop(0, "rgba(1,4,9,0.32)");
  hudShade.addColorStop(0.22, "rgba(1,4,9,0.06)");
  hudShade.addColorStop(0.7, "rgba(1,4,9,0)");
  hudShade.addColorStop(1, "rgba(1,4,9,0.2)");
  m.fillStyle = hudShade; m.fillRect(0, 0, W, H);
}
function buildMapLayer(stage) {
  sceneryFrame = null;
  const ratio = Math.min(DPR, 1.25);   // 背景不需主畫布的高 DPR，限制記憶體與換圖卡頓
  mapCanvas = document.createElement("canvas");
  mapCanvas.width = Math.max(1, Math.round(W * ratio));
  mapCanvas.height = Math.max(1, Math.round(H * ratio));
  const m = mapCanvas.getContext("2d");
  m.setTransform(ratio, 0, 0, ratio, 0, 0);
  m.imageSmoothingEnabled = true;
  m.imageSmoothingQuality = "high";
  const rnd = makeMapRandom(stage), zi = stage % ZONES.length, zone = ZONES[zi];
  const img = mapArtImages[zi];
  const artReady = mapArtState[zi] === "ready" && drawMapArtCover(m, img, stage);
  if (!artReady) {
    // 圖片仍在載入或離線檔案受損時保留程序式備援，不讓遊戲只剩黑畫面。
    if (zi === 0) bakeOrbitMap(m, rnd, stage);
    else if (zi === 1) bakeIceMap(m, rnd, stage);
    else if (zi === 2 || zi === 3) bakeDebrisMap(m, rnd, stage);
    else if (zi === 4) bakeIceMap(m, rnd, stage);
    else bakeCoreMap(m, rnd, stage);
  }
  // 俯視飛行使用固定比例地貌 tile。下一張 tile 的頂端在重疊帶內淡入，
  // 上一張底部仍保持不透明，因此畫面能持續由上往下捲動而不露縫、不閃暗。
  const overlap = clamp(H * 0.10, 56 * scale, 96 * scale);
  mapScrollCanvas = document.createElement("canvas");
  mapScrollCanvas.width = mapCanvas.width;
  mapScrollCanvas.height = mapCanvas.height;
  const sm = mapScrollCanvas.getContext("2d");
  sm.setTransform(ratio, 0, 0, ratio, 0, 0);
  sm.imageSmoothingEnabled = true;
  sm.imageSmoothingQuality = "high";
  sm.drawImage(mapCanvas, 0, 0, W, H);
  sm.globalCompositeOperation = "destination-in";
  const mask = sm.createLinearGradient(0, 0, 0, H);
  mask.addColorStop(0, "rgba(255,255,255,0)");
  mask.addColorStop(overlap / H, "rgba(255,255,255,1)");
  mask.addColorStop(1, "rgba(255,255,255,1)");
  sm.fillStyle = mask;
  sm.fillRect(0, 0, W, H);
  sm.globalCompositeOperation = "source-over";

  // 戰鬥走廊遮罩必須固定在螢幕座標；若烘進地貌，它會跟鏡頭一起漂移。
  mapVeilCanvas = document.createElement("canvas");
  mapVeilCanvas.width = Math.max(1, Math.round(W * ratio));
  mapVeilCanvas.height = Math.max(1, Math.round(H * ratio));
  const v = mapVeilCanvas.getContext("2d");
  v.setTransform(ratio, 0, 0, ratio, 0, 0);
  drawMapReadabilityVeil(v, zone);
  mapLayerStage = stage; mapLayerW = W; mapLayerH = H; mapLayerRatio = ratio;
  livingPatches = buildLivingPatches(zi, overlap);
}
function ensureMapLayer() {
  const stage = stageOf(G.wave), ratio = Math.min(DPR, 1.25);
  if (!mapCanvas || mapLayerStage !== stage || mapLayerW !== W || mapLayerH !== H || mapLayerRatio !== ratio) buildMapLayer(stage);
}
function drawMapLayer() {
  ensureMapLayer();
  const reveal = G.warpT > 0 ? clamp((1.18 - G.warpT) / 0.72, 0.12, 1) : 1;
  // 固定俯視鏡頭：地貌只沿 Y 軸由上往下通過戰機，尺寸與 X 位置全程不變。
  // 三張重疊 tile 讓循環索引交棒時仍保持連續，不再用縮放假裝前進。
  const overlap = clamp(H * 0.10, 56 * scale, 96 * scale);
  const stride = Math.max(1, H - overlap);
  const cycleLength = 8.4;
  const travel = mapTravelT / cycleLength + mapLayerStage * 0.137;
  const offsetY = (travel - Math.floor(travel)) * stride;
  const tile = mapScrollCanvas || mapCanvas;
  ctx.save();
  ctx.globalAlpha = reveal;
  for (let i = -2; i <= 0; i++) {
    const y = offsetY + i * stride;
    ctx.drawImage(tile, 0, y, W, H);
    if (livingPatches.length && y < H && y+H > 0) drawLivingPatches(mapTravelT, y);
  }
  drawLivingWorld(mapLayerStage, mapTravelT, offsetY, stride);
  ctx.restore();
  if (mapVeilCanvas) {
    ctx.save(); ctx.globalAlpha = reveal;
    ctx.drawImage(mapVeilCanvas, 0, 0, W, H);
    ctx.restore();
  }
}
// Animated background cels. Anchors are fractions of the six actual paintings, not
// screen-space emitters: a lava fountain travels with its crater. Only the camera's
// travel clock is used, so the art freezes with the battle and resumes in the same pose.
const WORLD_PINS = [
  [[.21,.61,1], [.85,.36,0]], [[.17,.68,0], [.81,.46,1]],
  [[.17,.47,1], [.83,.77,0]], [[.12,.207,0], [.835,.728,1]],
  [[.14,.32,0], [.83,.65,1]], [[.15,.56,1], [.85,.38,0]],
];
// Two flexible regions in each ORIGINAL illustration (left/top/right/bottom,
// displacement, angular speed, vertical curl). Keep the rest rigid, including
// the combat lane: a wave crest should roll, an entire planet should not wobble.
const WORLD_FLEX = [
  [[.13,.35,.39,.55,5,1.5,1.5],[.58,.12,.77,.27,5,1.4,1.4]],
  [[0,.40,.28,.64,6,1.9,2.6],[.70,.22,1,.41,6,1.7,2.3]],
  [[.11,.36,.27,.49,3.8,1.8,2.1],[.65,.52,.83,.66,4.8,1.55,2.3]],
  [[0,.015,.23,.20,8,2.05,5.6],[.72,.49,1,.72,9,1.95,5.4]],
  [[0,.22,.35,.49,11,2.15,5.4],[.58,.53,1,.84,12,2.2,5.8]],
  [[0,.195,.40,.37,9,1.65,3.1],[.58,.375,1,.57,9,1.8,3.2]],
];
function buildLivingPatches(zi, overlap) {
  const f=sceneryFrame, out=[];
  if(!f)return out;
  for(const [x0,y0,x1,y1,amplitude,speed,turn] of WORLD_FLEX[zi]){
    const left=(x0+x1 < 1)!==f.flip;
    const lo=f.flip?W-f.dx-f.dw*x1:f.dx+f.dw*x0;
    const hi=f.flip?W-f.dx-f.dw*x0:f.dx+f.dw*x1;
    const x0px=Math.max(left?0:W*.715,lo), x1px=Math.min(left?W*.285:W,hi);
    const top=Math.max(overlap+2,f.dy+f.dh*y0), end=Math.min(H-overlap-2,f.dy+f.dh*y1);
    const width=x1px-x0px, height=end-top;
    if(width<10 || height<12)continue;
    const strips=Math.max(4,Math.min(15,Math.ceil(height/10)));
    const stripH=height/strips, half=width*.5;
    // Fixed boundaries avoid UV seams. Only the interior pivot of a row moves.
    // Precompute sin/cos coefficients once; animated frames need two trig calls per patch.
    const a=Math.min(width*.14,amplitude*scale), rows=[];
    for(let j=0;j<strips;j++){
      const r=(j+.5)/strips, env=Math.sin(r*Math.PI)*a, phase=r*turn+zi*.67+(left?0:1.83);
      rows.push({y:top+j*stripH, h:stripH, a:Math.cos(phase)*env, b:Math.sin(phase)*env});
    }
    out.push({x:x0px,half,top,end,speed,rows});
  }
  return out;
}
function drawLivingPatches(t, tileY) {
  const rx=mapCanvas.width/W, ry=mapCanvas.height/H;
  for(const p of livingPatches){
    if(tileY+p.end<=0 || tileY+p.top>=H)continue;
    const s=Math.sin(t*p.speed), c=Math.cos(t*p.speed), half=p.half, srcX=p.x*rx;
    for(const row of p.rows){
      const y=tileY+row.y;
      if(y+row.h<=0 || y>=H)continue;
      const d=row.a*s+row.b*c, sy=row.y*ry, sh=row.h*ry;
      ctx.drawImage(mapCanvas,srcX,sy,half*rx,sh,p.x,y,half+d,row.h);
      ctx.drawImage(mapCanvas,srcX+half*rx,sy,half*rx,sh,p.x+half+d,y,half-d,row.h);
    }
  }
}
function worldCel(fill, ink, width = 1.8) {
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  if (ink) { ctx.strokeStyle = ink; ctx.lineWidth = width; ctx.stroke(); }
}
function worldOval(x,y,rx,ry,fill,ink,rot=0) {
  ctx.beginPath(); ctx.ellipse(x,y,rx,ry,rot,0,TAU); worldCel(fill,ink);
}
function dockCel(t, cargo) {
  const ink = "#241811", metal = "#728c88", brass = "#c8924e";
  worldOval(2,7,29,9,"rgba(18,35,47,.36)");
  ctx.beginPath(); ctx.moveTo(-23,-4); ctx.lineTo(15,-8); ctx.lineTo(25,3);
  ctx.lineTo(11,12); ctx.lineTo(-24,9); worldCel(metal,ink);
  if (cargo) {
    // Shoulder and elbow have separate pivots. The hoist keeps the hook level.
    const a=-1.17+Math.sin(t*1.14)*.39, b=-.16+Math.sin(t*1.14-1)*.48;
    const x1=Math.cos(a)*31-13, y1=Math.sin(a)*31-4;
    const x2=x1+Math.cos(b)*28, y2=y1+Math.sin(b)*28;
    ctx.strokeStyle=ink; ctx.lineWidth=9; ctx.beginPath();ctx.moveTo(-13,-4);
    ctx.lineTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
    ctx.strokeStyle="#b96c45"; ctx.lineWidth=5; ctx.stroke();
    worldOval(-13,-4,6,5,brass,ink); worldOval(x1,y1,4,4,metal,ink);
    const drop=13+Math.sin(t*1.14+.8)*6, yy=y2+drop;
    ctx.strokeStyle=ink; ctx.lineWidth=1.6; ctx.beginPath();ctx.moveTo(x2,y2);
    ctx.lineTo(x2,yy);ctx.lineTo(x2-7,yy+4);ctx.moveTo(x2,yy);ctx.lineTo(x2+7,yy+4);ctx.stroke();
    ctx.save(); ctx.translate(x2,yy+8);ctx.rotate(Math.sin(t*1.14+.8)*.09);
    ctx.fillStyle="#bc995a";ctx.strokeStyle=ink;ctx.fillRect(-9,-5,18,12);ctx.strokeRect(-9,-5,18,12);
    ctx.fillStyle="#6b6853";ctx.fillRect(-5,-4,3,10);ctx.fillRect(3,-4,3,10);ctx.restore();
  } else {
    // A ground-station radar swings laterally, with a feed horn anchored to its bowl.
    ctx.fillStyle=ink;ctx.fillRect(-4,-17,8,19);
    ctx.save();ctx.translate(0,-17);ctx.rotate(Math.sin(t*1.25)*.43);
    const tilt=Math.sin(t*.92);
    ctx.beginPath();ctx.moveTo(-25,-9);ctx.quadraticCurveTo(-4,24,26,-9+tilt*7);
    ctx.quadraticCurveTo(2,-3,-25,-9);worldCel("#80989b",ink,2.4);
    ctx.beginPath();ctx.moveTo(-22,-9);ctx.quadraticCurveTo(1,2,24,-9+tilt*7);
    ctx.quadraticCurveTo(2,-17,-22,-9);worldCel("#c1bda1",ink);
    ctx.beginPath();ctx.moveTo(-13,-7);ctx.lineTo(2,-25);ctx.lineTo(12,-8);
    ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.stroke();worldOval(2,-25,3,2,brass,ink);
    ctx.restore();
  }
}
function glacierCel(t) {
  // A snow cornice sheds three angular slabs in staggered arcs. Powder blooms on landing.
  const ink="#2b3842", sway=Math.sin(t*1.9)*2.6;
  ctx.beginPath();ctx.moveTo(-31,-10);ctx.lineTo(-17,-24);ctx.lineTo(-2,-19);
  ctx.lineTo(8,-10);ctx.lineTo(18,-5);ctx.lineTo(9,3);ctx.lineTo(-16,3);
  worldCel("#76a4ba",ink);
  ctx.beginPath();ctx.moveTo(-31,-10);ctx.quadraticCurveTo(-27,-17,-20,-17);
  ctx.quadraticCurveTo(-13,-30,-5,-21);ctx.quadraticCurveTo(2,-20,5,-14);
  ctx.quadraticCurveTo(15,-14,18,-5);ctx.lineTo(8,-8);ctx.lineTo(2,-4);
  ctx.lineTo(-5,-9);ctx.lineTo(-16,-5);worldCel("#d8e4e5",ink);
  for(let i=0;i<3;i++){
    const p=(t*.38+i*.31)%1, drop=Math.min(p/.73,1), x=2+i*4+drop*(10+i*3)+sway*drop;
    const y=-7+i*2+33*drop*drop, size=6.2-i*.9;
    if(p<.74) {
      ctx.save();ctx.translate(x,y);ctx.rotate(drop*(1.9+i));
      ctx.beginPath();ctx.moveTo(-size,-size*.65);ctx.lineTo(size*.45,-size);ctx.lineTo(size,size*.18);
      ctx.lineTo(size*.12,size);ctx.lineTo(-size*.85,size*.55);worldCel("#8bb9c8",ink);
      ctx.beginPath();ctx.moveTo(-size,-size*.65);ctx.lineTo(size*.45,-size);
      ctx.lineTo(size*.12,0);ctx.lineTo(-size*.7,size*.18);worldCel("#e1eaeb");ctx.restore();
    } else {
      const q=(p-.74)/.26;
      ctx.save();ctx.globalAlpha*=1-q;worldOval(x+q*6,y-3*q,5+9*q,2+4*q,"#d4e3e4");
      worldOval(x-5*q,y-5*q,3+4*q,3+3*q,"#bfdae0");ctx.restore();
    }
  }
}
function dustCel(t) {
  const ink="#523523", gust=Math.sin(t*1.45), bend=Math.sin(t*2.05+.3);
  worldOval(gust*9,12,18+3*gust,4,"rgba(103,65,48,.29)");
  ctx.translate(gust*9,10);
  // The ribbon fronts, occluded backs and shifting spine read as a turning column.
  ctx.beginPath();ctx.moveTo(-2,1);ctx.bezierCurveTo(-5,-10,-10+bend*4,-20,-21+bend*7,-30);
  ctx.quadraticCurveTo(-29+bend*7,-40,-8+bend*7,-39);ctx.quadraticCurveTo(18+bend*7,-42,26+bend*7,-34);
  ctx.bezierCurveTo(16+bend*7,-21,4-bend*2,-9,3,0);worldCel("#bd9160",ink,1.4);
  for(let i=0;i<4;i++) {
    const p=((t*.75+i/4)%1), r=3+p*22, y=-p*35, x=bend*p*p*7+Math.sin(t*3+p*3)*2.6;
    ctx.beginPath();ctx.moveTo(x-r,y);ctx.bezierCurveTo(x-r*.42,y+4+r*.25,x+r*.91,y+1,x+r,y-4);
    ctx.quadraticCurveTo(x+r*.64,y+6-r*.05,x-r*.62,y+4);worldCel("#e0af72");
    ctx.beginPath();ctx.moveTo(x-r*.8,y+2);ctx.quadraticCurveTo(x+r*.08,y+7,x+r*.86,y-1);
    ctx.strokeStyle="#a4754f";ctx.lineWidth=1.1;ctx.stroke();
  }
}
function lavaCel(t) {
  const ink="#361f19", p=(t*.37)%1;
  const lift=Math.pow(Math.max(0,Math.sin(TAU*(p-.015))),1.25);
  const h=7+35*lift, lean=Math.sin(t*2.4)*5;
  worldOval(0,1,19+lift*2,5+lift,"#af553c",ink);
  worldOval(0,0,16,3.7,"#ed9a51");
  ctx.beginPath();ctx.moveTo(-15,0);ctx.bezierCurveTo(-7,-2,-11+lean,-h*.5,-4+lean,-h*.68);
  ctx.quadraticCurveTo(-2+lean,-h*.57,1+lean,-h);ctx.quadraticCurveTo(10+lean,-h*.78,6+lean,-h*.35);
  ctx.quadraticCurveTo(11,-h*.42,11,-h*.23);ctx.quadraticCurveTo(8,-6,16,0);
  ctx.quadraticCurveTo(0,5,-15,0);worldCel("#e77943",ink);
  ctx.beginPath();ctx.moveTo(-7,-1);ctx.quadraticCurveTo(0,-4,-2+lean,-h*.57);
  ctx.quadraticCurveTo(4+lean,-h*.48,4,-h*.17);ctx.quadraticCurveTo(5,-3,9,0);
  worldCel("#efb15e");
  for(let i=0;i<3;i++){
    const q=p*2.7-i*.15-.24;
    if(q<=0||q>=1) continue;
    const x=(i===1?-1:1)*(6+q*(13+i*4)), y=-7-4*q*(1-q)*(27+8*i);
    worldOval(x,y,2.4,5.3,"#da8251",ink, (q-.55)*(i===1?-1:1));
  }
  // Detached smoke uses large flat soot shapes, never glowing bullet-shaped sparks.
  for(let i=0;i<3;i++){
    const q=(t*.36+i/3)%1, x=lean+q*17, y=-16-q*47;
    ctx.save();ctx.globalAlpha*=Math.sin(q*Math.PI)*.55;
    worldOval(x,y,5+q*9,4+q*7,"#9c8291");worldOval(x+4+q*3,y+2,4+q*6,3+q*5,"#ae929b");ctx.restore();
  }
}
function swellCel(t, storm) {
  const w=Math.sin(t*1.85), xx=w*5, h=18+7*Math.sin(t*1.85-.5), ink="#1f2d36";
  ctx.beginPath();ctx.moveTo(-33,10);ctx.bezierCurveTo(-13,10,-18+xx,-h,3+xx,-h);
  ctx.quadraticCurveTo(17+xx,-h-5,25+xx,-h+9);ctx.quadraticCurveTo(9+xx,-h+3,7+xx,-h+14);
  ctx.quadraticCurveTo(6,11,35,9);ctx.quadraticCurveTo(6,19,-33,10);worldCel("#4d919e",ink);
  ctx.beginPath();ctx.moveTo(-24,7);ctx.bezierCurveTo(-14,4,-14+xx,-h+6,1+xx,-h+1);
  ctx.quadraticCurveTo(17+xx,-h-6,25+xx,-h+9);ctx.lineTo(17+xx,-h+6);
  ctx.quadraticCurveTo(12+xx,-h+12,8+xx,-h+8);ctx.quadraticCurveTo(1+xx,-h+12,-5+xx,-h+11);
  ctx.quadraticCurveTo(-17,5,-24,7);worldCel("#a8c9c8");
  if(!storm) return;
  // A single local current under the cloud, held then faded (no strobe or screen wash).
  const q=(t+.5)%3.6, cy=-52+Math.sin(t*.8)*2;
  if(q<.77) {
    ctx.save();ctx.globalAlpha*=Math.min(q/.13,1,(.77-q)/.29)*.9;
    ctx.beginPath();ctx.moveTo(2,cy);ctx.lineTo(-9,cy+16);ctx.lineTo(-2,cy+14);
    ctx.lineTo(-11,cy+36);ctx.lineTo(7,cy+10);ctx.lineTo(1,cy+12);
    worldCel("#b8cfd4",ink,1.1);
    ctx.beginPath();ctx.moveTo(-6,cy+21);ctx.lineTo(-14,cy+22);ctx.lineTo(-18,cy+29);
    ctx.strokeStyle="#aec5d2";ctx.lineWidth=1.8;ctx.stroke();ctx.restore();
  }
  ctx.beginPath();ctx.moveTo(-22,cy);ctx.quadraticCurveTo(-21,cy-10,-13,cy-8);
  ctx.quadraticCurveTo(-6,cy-21,5,cy-11);ctx.quadraticCurveTo(17,cy-12,19,cy-3);
  ctx.quadraticCurveTo(33,cy+3,16,cy+5);ctx.lineTo(-18,cy+4);worldCel("#938da8","#63647e");
}
function bloomCel(t) {
  const bend=Math.sin(t*1.4)*6, breath=(1+Math.sin(t*2.15))*.5, cap=23+breath*4;
  worldOval(1,10,23,6,"rgba(32,24,18,.28)");
  ctx.beginPath();ctx.moveTo(-13,10);ctx.bezierCurveTo(-6,7,-7+bend,-3,-6+bend,-20);
  ctx.lineTo(1+bend,-23);ctx.bezierCurveTo(-3+bend,-4,0,6,12,9);
  ctx.lineTo(4,12);ctx.lineTo(-1,8);worldCel("#6e9478","#2b221e");
  ctx.translate(bend,-20-breath*4);
  // Seeds swing on their own stems, delayed relative to the cap's inhale.
  for(let i=0;i<3;i++) {
    const x=(i-1)*11, q=Math.sin(t*1.8+i*.65), px=x+q*(4+i), py=12+i*3+breath*2;
    ctx.beginPath();ctx.moveTo(x,0);ctx.quadraticCurveTo(x,9,px,py);
    ctx.lineWidth=1.5;ctx.strokeStyle="#40686d";ctx.stroke();
    worldOval(px,py+3,3.2+breath,6,"#a78eaa","#685e7e",-.15*q);
  }
  ctx.beginPath();ctx.moveTo(-cap,1);ctx.bezierCurveTo(-cap+3,-9,-8,-18-breath*4,2,-15-breath*6);
  ctx.bezierCurveTo(14,-14,cap-4,-8,cap,0);ctx.quadraticCurveTo(3,8,-cap,1);
  worldCel("#b881a2","#5e556f");
  ctx.beginPath();ctx.moveTo(-cap+2,1);ctx.quadraticCurveTo(0,-2,cap-1,0);
  ctx.quadraticCurveTo(7,9,-cap+2,1);worldCel("#d0acb2","#826b84",1.1);
  ctx.strokeStyle="#946b8e";ctx.lineWidth=1.1;
  ctx.beginPath();for(let i=-2;i<=2;i++){ctx.moveTo(2,-14-breath*4);ctx.quadraticCurveTo(i*7,-8,i*9,0);}ctx.stroke();
}
const WORLD_CELS=[dockCel,glacierCel,dustCel,lavaCel,swellCel,bloomCel];
function drawLivingWorld(stage, time, offset, stride) {
  const zi=stage%WORLD_CELS.length, draw=WORLD_CELS[zi], frame=sceneryFrame?.stage===stage ? sceneryFrame : null;
  const pins=WORLD_PINS[zi], mirror=frame ? frame.flip : !!(Math.floor(stage/ZONES.length)%2);
  ctx.save();ctx.lineCap="round";ctx.lineJoin="round";
  for (let n=0;n<pins.length;n++) {
    const pin=pins[n];let x=frame ? frame.dx+frame.dw*pin[0] : W*pin[0];
    let y=frame ? frame.dy+frame.dh*pin[1] : H*pin[1];
    // In a wide crop or very tall phone the original prop may be outside the painting.
    // Compose it back into the side scenery, keeping the middle 42% of combat untouched.
    const left=pin[0]<.5;
    x=left?clamp(x,W*.05,W*.16):clamp(x,W*.84,W*.95);
    if(y<H*.12||y>H*.86)y=H*pin[1];
    if(mirror)x=W-x;
    const facing=(left!==mirror)?1:-1;
    const u=Math.min(1.78,scale*1.08,H/520) * (n ? .92 : 1);
    for(let tile=-2;tile<=0;tile++){
      const sy=y+offset+tile*stride;
      if(sy< -40*u || sy>H+83*u) continue;
      ctx.save();ctx.translate(x,sy);ctx.scale(facing*u,u);
      draw(time+stage*.81+n*2.7,pin[2]);
      ctx.restore();
    }
  }
  ctx.restore();
}
function resetMapWeather(stage) {
  weatherParticles.length = 0;
  weatherStage = stage;
  const zone = ZONES[stage % ZONES.length], kind = zone.weather;
  const baseCount = { orbital: 14, snow: 48, sand: 24, ash: 34, rain: 56, spore: 18 }[kind] || 20;
  const count = Math.round(baseCount * clamp((W * H) / (430 * 820), 0.72, 1.28));
  const rnd = makeMapRandom(stage + 7907);
  for (let i = 0; i < count; i++) {
    const p = {
      x: rnd() * W, y: rnd() * H, phase: rnd() * TAU,
      a: 0.28 + rnd() * 0.58, width: 0.55 + rnd() * 1.25,
      len: 5 + rnd() * 12, size: 8 + rnd() * 24, vx: 0, vy: 0,
    };
    if (kind === "orbital") {
      p.vx = -3 + rnd() * 6; p.vy = 12 + rnd() * 22; p.len = 6 + rnd() * 16; p.width = 1 + rnd() * 2;
    } else if (kind === "snow") {
      p.vx = -28 + rnd() * 15; p.vy = 52 + rnd() * 62; p.len = 5 + rnd() * 11;
    } else if (kind === "sand") {
      p.vx = 58 + rnd() * 72; p.vy = -5 + rnd() * 13; p.len = 42 + rnd() * 88; p.width = 0.8 + rnd() * 2.2;
    } else if (kind === "ash") {
      p.vx = -9 + rnd() * 18; p.vy = -(12 + rnd() * 27); p.len = 3 + rnd() * 8; p.width = 1 + rnd() * 2.2;
    } else if (kind === "rain") {
      p.vx = -(24 + rnd() * 29); p.vy = 128 + rnd() * 94; p.len = 16 + rnd() * 24;
    } else {
      p.vx = -3 + rnd() * 6; p.vy = -4 + rnd() * 12; p.size = 16 + rnd() * 38; p.width = 0.45 + rnd() * 0.7;
    }
    weatherParticles.push(p);
  }
  resetTerrainFlow(stage);
}
function updateMapWeather(dt) {
  const stage = stageOf(G.wave);
  if (weatherStage !== stage) resetMapWeather(stage);
  const rate = mapMotionRate();
  if (!rate) return;
  dt *= Math.min(rate, 1.7);
  const kind = ZONES[stage % ZONES.length].weather;
  for (const p of weatherParticles) {
    p.x += (p.vx + (kind === "spore" ? Math.sin(mapTravelT * 0.35 + p.phase) * 5 : 0)) * dt;
    p.y += p.vy * dt;
    const pad = Math.max(30, p.len + p.size);
    if (p.x > W + pad) p.x = -pad;
    else if (p.x < -pad) p.x = W + pad;
    if (p.y > H + pad) p.y = -pad;
    else if (p.y < -pad) p.y = H + pad;
  }
}
function resetTerrainFlow(stage) {
  terrainFlowParticles.length = 0;
  terrainFlowStage = stage;
  const kind = ZONES[stage % ZONES.length].weather;
  const baseCount = { orbital: 13, snow: 16, sand: 14, ash: 15, rain: 17, spore: 13 }[kind] || 14;
  const count = Math.round(baseCount * clamp(W / 430, 0.8, 1.3));
  const rnd = makeMapRandom(stage + 13919);
  for (let i = 0; i < count; i++) {
    const side = rnd() < 0.5 ? -1 : 1;
    const edgeDepth = Math.pow(rnd(), 1.65);
    const x = side < 0
      ? W * (0.02 + edgeDepth * 0.29)
      : W * (0.98 - edgeDepth * 0.29);
    terrainFlowParticles.push({
      x, y: rnd() * H, side,
      vx: (-5 + rnd() * 10) * scale,
      vy: (58 + rnd() * 88) * scale,
      size: (28 + rnd() * 74) * scale,
      len: (44 + rnd() * 118) * scale,
      width: (5 + rnd() * 17) * scale,
      a: 0.28 + rnd() * 0.64,
      phase: rnd() * TAU,
      tilt: (-0.28 + rnd() * 0.56) + side * 0.08,
    });
  }
}
function mapMotionRate() {
  if (G.state === "paused" || G.state === "levelup") return 0;
  if (G.state === "playing" || G.state === "tutorial") {
    return 1 + clamp(G.warpT / 1.1, 0, 1) * 2.2;
  }
  return 0.28;   // 大廳仍有很慢的環境呼吸；進戰鬥後速度立刻清楚提升。
}
function updateMapTravel(dt) {
  mapTravelT += dt * mapMotionRate();
}
function updateTerrainFlow(dt) {
  const stage = stageOf(G.wave);
  if (terrainFlowStage !== stage) resetTerrainFlow(stage);
  const rate = mapMotionRate();
  if (rate <= 0) return;
  for (const p of terrainFlowParticles) {
    p.y += p.vy * dt * rate;
    p.x += (p.vx + Math.sin(mapTravelT * 0.9 + p.phase) * 2.5 * scale) * dt * Math.min(rate, 1.7);
    const pad = Math.max(p.size, p.len * 0.35);
    if (p.y > H + pad) p.y = -pad;
    if (p.x < -pad) p.x = W + pad;
    else if (p.x > W + pad) p.x = -pad;
  }
}
function weatherEdgeAlpha(x) {
  const edge = clamp(Math.abs(x / Math.max(1, W) - 0.5) * 2, 0, 1);
  return 0.2 + Math.pow(edge, 1.35) * 0.8;
}
function drawTerrainFlow(kind, reveal) {
  if (terrainFlowStage !== stageOf(G.wave)) resetTerrainFlow(stageOf(G.wave));
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const p of terrainFlowParticles) {
    const edge = weatherEdgeAlpha(p.x);
    const alpha = reveal * p.a * edge;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.tilt);
    if (kind === "orbital") {
      ctx.globalAlpha = alpha * 0.13;
      ctx.strokeStyle = p.side < 0 ? "#75c9df" : "#486d83";
      ctx.lineWidth = p.width;
      ctx.beginPath(); ctx.moveTo(0, -p.len * 0.5); ctx.lineTo(p.side * p.size * 0.32, p.len * 0.5); ctx.stroke();
      ctx.globalAlpha = alpha * 0.16;
      ctx.strokeStyle = "#b6e6ed"; ctx.lineWidth = Math.max(1, p.width * 0.12);
      ctx.beginPath(); ctx.moveTo(-p.side * 3 * scale, -p.len * 0.45); ctx.lineTo(p.side * p.size * 0.27, p.len * 0.45); ctx.stroke();
    } else if (kind === "snow") {
      ctx.globalAlpha = alpha * 0.115;
      ctx.strokeStyle = "#69dce4"; ctx.lineWidth = p.width * 0.62;
      ctx.beginPath(); ctx.moveTo(0, -p.len * 0.5);
      ctx.bezierCurveTo(p.side * p.size * 0.24, -p.len * 0.15, -p.side * p.size * 0.2, p.len * 0.12, p.side * p.size * 0.08, p.len * 0.5); ctx.stroke();
      ctx.globalAlpha = alpha * 0.18;
      ctx.strokeStyle = "#d7fbff"; ctx.lineWidth = Math.max(1, p.width * 0.13);
      ctx.stroke();
    } else if (kind === "sand") {
      ctx.globalAlpha = alpha * 0.095;
      ctx.strokeStyle = p.side < 0 ? "#d78442" : "#8e4c2d";
      ctx.lineWidth = p.width * 1.35;
      ctx.beginPath(); ctx.moveTo(-p.size * 0.48, -p.len * 0.35);
      ctx.quadraticCurveTo(p.side * p.size * 0.5, 0, p.size * 0.48, p.len * 0.36); ctx.stroke();
      ctx.globalAlpha = alpha * 0.14;
      ctx.strokeStyle = "#f0b16e"; ctx.lineWidth = Math.max(1, p.width * 0.11); ctx.stroke();
    } else if (kind === "ash") {
      ctx.globalAlpha = alpha * 0.16;
      ctx.fillStyle = "#160f12";
      ctx.beginPath();
      ctx.moveTo(-p.size * 0.42, -p.len * 0.42); ctx.lineTo(p.size * 0.28, -p.len * 0.5);
      ctx.lineTo(p.size * 0.48, p.len * 0.38); ctx.lineTo(-p.size * 0.3, p.len * 0.5);
      ctx.closePath(); ctx.fill();
      ctx.globalAlpha = alpha * (0.08 + 0.05 * Math.sin(mapTravelT * 2.2 + p.phase));
      ctx.strokeStyle = "#ff582c"; ctx.lineWidth = Math.max(1, p.width * 0.16);
      ctx.beginPath(); ctx.moveTo(-p.size * 0.3, -p.len * 0.28);
      ctx.lineTo(p.size * 0.08, 0); ctx.lineTo(-p.size * 0.04, p.len * 0.32); ctx.stroke();
    } else if (kind === "rain") {
      ctx.globalAlpha = alpha * 0.105;
      ctx.strokeStyle = "#7ecad9"; ctx.lineWidth = p.width * 1.15;
      ctx.beginPath(); ctx.moveTo(-p.size * 0.5, -p.len * 0.32);
      ctx.bezierCurveTo(-p.size * 0.1, -p.len * 0.05, p.size * 0.12, p.len * 0.08, p.size * 0.5, p.len * 0.34); ctx.stroke();
      ctx.globalAlpha = alpha * 0.17;
      ctx.strokeStyle = "#e4fbff"; ctx.lineWidth = Math.max(1, p.width * 0.12); ctx.stroke();
    } else {
      ctx.globalAlpha = alpha * 0.105;
      ctx.strokeStyle = p.side < 0 ? "#5ee1c0" : "#8969c9";
      ctx.lineWidth = p.width;
      ctx.beginPath(); ctx.moveTo(0, -p.len * 0.5);
      ctx.bezierCurveTo(p.side * p.size * 0.65, -p.len * 0.18, -p.side * p.size * 0.55, p.len * 0.18, 0, p.len * 0.5); ctx.stroke();
      ctx.globalAlpha = alpha * 0.13;
      ctx.strokeStyle = "#d2fff3"; ctx.lineWidth = Math.max(1, p.width * 0.11); ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}
function drawMapMotion() {
  const stage = stageOf(G.wave), zi = stage % ZONES.length, kind = ZONES[zi].weather, t = mapTravelT;
  if (weatherStage !== stage) resetMapWeather(stage);
  const reveal = G.warpT > 0 ? clamp((1.18 - G.warpT) / 0.72, 0.08, 1) : 1;
  drawTerrainFlow(kind, reveal);
  ctx.save(); ctx.globalAlpha = reveal; ctx.lineCap = "round";

  if (kind === "orbital") {
    const side = stage % 2 ? 1 : -1;
    const x = side < 0 ? W * 0.82 : W * 0.18, y = H * 0.2;
    const a = -0.42 + Math.sin(t * 0.34) * 0.35;
    ctx.fillStyle = "rgba(102,216,255,0.032)";
    ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, Math.max(W, H) * 0.48, a - 0.13, a + 0.13); ctx.closePath(); ctx.fill();
    for (const p of weatherParticles) {
      const ea = weatherEdgeAlpha(p.x);
      ctx.strokeStyle = "rgba(115,150,170," + (p.a * ea * 0.09) + ")";
      ctx.lineWidth = p.width * scale;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.2, p.y - p.len * scale); ctx.stroke();
    }
  } else if (kind === "snow") {
    for (let i = 0; i < 3; i++) {
      const yy = H * (0.08 + i * 0.05);
      ctx.strokeStyle = "rgba(" + (80 + i * 22) + "," + (220 - i * 10) + "," + (218 + i * 10) + "," + (0.035 + i * 0.01) + ")";
      ctx.lineWidth = (20 + i * 10) * scale;
      ctx.beginPath(); ctx.moveTo(-W * 0.12, yy);
      ctx.bezierCurveTo(W * 0.24, yy + Math.sin(t * 0.16 + i) * 25 * scale, W * 0.68, yy - 28 * scale, W * 1.12, yy + 12 * scale); ctx.stroke();
    }
    for (const p of weatherParticles) {
      const ea = weatherEdgeAlpha(p.x);
      ctx.strokeStyle = "rgba(210,242,248," + (p.a * ea * 0.18) + ")";
      ctx.lineWidth = p.width * scale;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.08, p.y - p.len * scale); ctx.stroke();
    }
  } else if (kind === "sand") {
    for (let i = 0; i < 3; i++) {
      const yy = H * (0.24 + i * 0.25) + Math.sin(t * 0.13 + i * 1.8) * 20 * scale;
      ctx.strokeStyle = "rgba(218,139,78," + (0.026 + i * 0.009) + ")";
      ctx.lineWidth = (28 + i * 13) * scale;
      ctx.beginPath(); ctx.moveTo(-W * 0.18, yy);
      ctx.bezierCurveTo(W * 0.25, yy - 26 * scale, W * 0.68, yy + 22 * scale, W * 1.18, yy - 10 * scale); ctx.stroke();
    }
    for (const p of weatherParticles) {
      const ea = weatherEdgeAlpha(p.x);
      ctx.strokeStyle = "rgba(230,165,105," + (p.a * ea * 0.105) + ")";
      ctx.lineWidth = p.width * scale;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.len * scale, p.y - p.vy * 0.12); ctx.stroke();
    }
  } else if (kind === "ash") {
    for (const p of weatherParticles) {
      const ea = weatherEdgeAlpha(p.x);
      ctx.strokeStyle = "rgba(255,183,118," + (p.a * ea * .55) + ")";
      ctx.lineWidth = p.width * scale;
      ctx.beginPath(); ctx.moveTo(p.x, p.y);
      ctx.quadraticCurveTo(p.x + Math.sin(t * 2 + p.phase) * 4 * scale, p.y + 4 * scale, p.x - p.vx * .18, p.y + p.len * scale);
      ctx.stroke();
    }
  } else if (kind === "rain") {
    for (const p of weatherParticles) {
      const ea = weatherEdgeAlpha(p.x);
      ctx.strokeStyle = "rgba(178,223,238," + (p.a * ea * 0.12) + ")";
      ctx.lineWidth = p.width * scale;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.1, p.y - p.len * scale); ctx.stroke();
    }
  } else {
    ctx.fillStyle = "#d6aacf"; ctx.strokeStyle = "#5f4d84";
    for (const p of weatherParticles) {
      const ea = weatherEdgeAlpha(p.x);
      ctx.globalAlpha = reveal * p.a * ea * 0.48;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.size * .25 * scale, p.size * .08 * scale, Math.sin(t + p.phase) * .6, 0, TAU);
      ctx.fill(); ctx.lineWidth = scale; ctx.stroke();
    }
  }
  ctx.restore();
}

// ---------- 玩家 ----------
function newPlayer(rookieRun) {
  const ship = Meta.shipDef();
  const s = ship.start || {};
  const plv = Meta.pilotLevel(ship.id);
  const lifeBonus = Meta.perkLevel("max_life") + (plv >= 8 ? 1 : 0);
  const shieldBonus = plv >= 5 ? 1 : 0;
  return {
    x: W / 2, y: H - 140 - SAFE.bottom, r: 15 * scale,
    bank: 0, bankSpeed: 0, bankSampleX: W / 2,
    lives: 3 + lifeBonus + (s.lives || 0), maxLives: 5 + lifeBonus,
    fireBeat: null,
    spread: s.spread || 0,   // 0..3 -> 1,3,5,7 發
    rapid: s.rapid || 0,     // 0..5 射速等級
    shield: (s.shield || 0) + shieldBonus + (Meta.perkLevel("start_shield") ? 1 : 0) + (rookieRun ? 1 : 0),
    dmg: Number((1 + (s.dmg || 0) + Meta.perkLevel("start_dmg") + (plv - 1) * 0.14).toFixed(2)),
    side: s.side || 0,       // 側翼僚機 0..2
    homing: s.homing || 0,   // 追蹤飛彈 0..3
    pierce: s.pierce || 0,   // 貫穿數 0..3
    homingTimer: 0,
    magnet: Meta.perkLevel("magnet"),
    invuln: 1.2,             // 出生無敵
    thrust: 0,
    tier: clamp((s.spread || 0) + Math.floor((s.rapid || 0) / 2), 0, 4),
    evolveT: 0,
    color: ship.color,
    absorbing: false,
    absorbT: 0,
    stuntStacks: 0,
    frenzyT: 0,
    dualFlameT: 0,
    drillRushT: 0,
    hasDragged: false,
    tech: { tesla: 0, orbit: 0, fireworks: 0, bouncer: 0, airstrike: 0 },
    techTimers: { tesla: 0.6, fireworks: 0.9, bouncer: 0.7, airstrike: 1.8 },
    orbitAngle: 0,
    xp: 0,
    xpGoal: 120,
    runLv: 1,
    focusT: 0,
  };
}
// 綜合火力 → 外型階段：每升一階戰機外型明顯升級
function shipTier() { return clamp(player.spread + Math.floor(player.rapid / 2) + Math.min(2, player.pierce + player.homing + player.side), 0, 4); }
function wingmanTarget(w) {
  const ox = (46 + (w.slot - 1) * 30) * scale;
  const oy = (8 + (w.slot - 1) * 20) * scale;
  return {
    x: clamp(player.x + w.side * ox, 10 * scale, W - 10 * scale),
    y: clamp(player.y + oy, SAFE.top + 12 * scale, H - SAFE.bottom - 10 * scale),
  };
}
function syncWingmen(snap) {
  if (!player) { wingmen = []; return; }
  const next = [];
  for (let slot = 1; slot <= player.side; slot++) {
    for (const side of [-1, 1]) {
      let w = wingmen.find((it) => it.side === side && it.slot === slot);
      if (!w) w = {
        side, slot, x: player.x, y: player.y + 12 * scale,
        bank: 0, bankSpeed: 0, fireFlash: 0, phase: rand(0, TAU),
      };
      const target = wingmanTarget(w);
      if (snap) { w.x = target.x; w.y = target.y; w.bank = 0; w.bankSpeed = 0; }
      next.push(w);
    }
  }
  wingmen = next;
}
function updateWingmen(dt) {
  syncWingmen(false);
  const follow = 1 - Math.exp(-12 * dt);
  for (const w of wingmen) {
    const target = wingmanTarget(w);
    const previousX = w.x;
    w.x += (target.x - w.x) * follow;
    w.y += (target.y - w.y) * follow;
    updateAircraftBank(w, (w.x - previousX) / Math.max(dt, 1 / 240), dt, "wingman");
    w.phase += dt * 4;
    if (w.fireFlash > 0) w.fireFlash = Math.max(0, w.fireFlash - dt);
  }
}
function buildDraft() {
  const pool = CARDS.filter((c) => c.cap(player));
  const pick = [];
  while (pick.length < 3 && pool.length) pick.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  while (pick.length < 3) pick.push(BONUS);
  return pick;
}
function buildMiniDraft() {
  const pool = MINI_CARDS.filter((c) => c.cap(player));
  const pick = [];
  while (pick.length < 2 && pool.length) pick.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  while (pick.length < 2) pick.push(MINI_BONUS);
  return pick;
}
function openDraft(kind) {
  resetControls();
  G.draftKind = kind || G.draftKind || "boss";
  G.draft = G.draftKind === "mini" ? buildMiniDraft() : buildDraft();
  G.draftRerolls = 1;
  Sound.cardFlip?.();
  G.state = "levelup";
}
function rerollDraft() {
  if (!G.draft || G.draftRerolls <= 0) return;
  G.draftRerolls--;
  G.draft = G.draftKind === "mini" ? buildMiniDraft() : buildDraft();
  Sound.cardFlip?.();
}
function gainRunXp(amount) {
  if (!player || G.state !== "playing" || !Number.isFinite(amount) || amount <= 0) return;
  player.xp += amount;
  if (player.xp >= player.xpGoal && !G.pendingDraft && !G.pendingStoryClear && !G.heroIntro) {
    player.xp -= player.xpGoal;
    player.runLv++;
    player.xpGoal = Math.round(player.xpGoal * 1.32 + 45);
    openDraft("xp");
  }
}
function chooseCard(i) {
  if (!G.draft || !G.draft[i]) return;
  const card = G.draft[i];
  const wasMini = G.draftKind === "mini";
  const wasXp = G.draftKind === "xp";
  card.apply(player);
  const justEvo = Boolean(card.techId && player.tech[card.techId] >= 3);
  syncWingmen(false);
  if (justEvo) {
    const def = SUPER_TECH_DEF[card.techId];
    Sound.evoFanfare?.();
    G.flash = Math.max(G.flash, 0.35); G.flashColor = "255,215,90";
    G.shake = Math.max(G.shake, 9);
    for (let k = 0; k < 24 && particles.length < particleLimit(); k++) {
      const a = (k / 24) * TAU;
      particles.push({ x: player.x, y: player.y, vx: Math.cos(a) * 260 * scale, vy: Math.sin(a) * 260 * scale,
        life: 0.58, max: 0.58, size: 3.4 * scale, color: choice(["#ffd34d", def ? def.color : "#7af0ff", "#fff6d6"]), glow: true });
    }
    texts.push({ x: player.x, y: player.y - 52 * scale, text: "★ EVO 超武進化！" + (def ? def.evoName : ""), comic: true, life: 1.35, max: 1.35, color: "#ffd34d", vy: -30 });
  } else {
    Sound.power();
  }
  if (player.spread >= 3 && player.rapid >= 4) Ach.unlock("fully_loaded");
  const nt = shipTier();
  if (nt > player.tier) { player.tier = nt; triggerEvolve(); if (nt >= 4) Ach.unlock("evolved"); }
  G.upgrades++;
  if (G.upgrades >= 5) Ach.unlock("armed_up");
  // 選完強化 → 若為局內經驗升級則無縫回到當前戰局；若為波次／魔王抽卡則進入下一波
  player.fireBeat = null;
  G.draft = null;
  G.draftRerolls = 0;
  G.state = "playing";
  if (wasXp) {
    G.draftKind = "boss";
    player.invuln = Math.max(player.invuln, 0.7);
  } else {
    G.draftKind = "boss";
    G.bossActive = false;
    startWave(G.wave + 1);
    player.invuln = Math.max(player.invuln, 0.8);   // 進入新一關短暫無敵，避免一解凍就被偷襲
    if (wasMini) texts.push({ x: player.x, y: player.y - 48 * scale, text: "起手強化完成", life: 1.2, max: 1.2, color: "#7af0ff", vy: -34 });
  }
  Sound.wake();
}
function triggerEvolve() {
  player.evolveT = 0.7;
  Sound.evolve();
  texts.push({ x: player.x, y: player.y - 48 * scale, text: "戰機進化！", life: 1.5, max: 1.5, color: "#ffd34d", vy: -34 });
  for (let i = 0; i < 28 && particles.length < particleLimit(); i++) {
    const a = (i / 28) * TAU;
    particles.push({ x: player.x, y: player.y, vx: Math.cos(a) * 230 * scale, vy: Math.sin(a) * 230 * scale,
      life: 0.6, max: 0.6, size: 3 * scale, color: choice(["#5fa89b", "#eab43d", "#f6e7c1"]), glow: true });
  }
  G.flash = 0.3; G.flashColor = "120,240,255";
}
// 偶數級保留原本二／三／四等分；奇數級每四拍在尾音與下一拍之間加一輪。
// 同一張節奏表用於主砲、僚機和教學；不再用不同等級的格子編號互相比較。
function weaponSalvosPerBeat(rapid) {
  const level = clamp(rapid || 0, 0, 5);
  return 2 + Math.floor(level / 2) + (level % 2) / 4;
}
function updateWeaponRhythm(bi, dt) {
  const prev = player.fireBeat;
  const now = bi ? bi.position : (prev ?? 0) + dt * Sound.bgmBpm / 60;
  player.fireBeat = now;
  // 起跑、重新對拍或長時間中斷只定位，不補射過去整串子彈。
  if (prev == null || now <= prev || now - prev > 1) return;
  const rate = weaponSalvosPerBeat(player.rapid), divisions = Math.floor(rate);
  // 每拍 24 格可整除二／三／四等分以及它們的半格，避免浮點三連音剛好踩線時漏發。
  const slot = Math.floor(now * 24 + 1e-7), before = Math.floor(prev * 24 + 1e-7);
  if (slot <= before) return;
  const beat = Math.floor(slot / 24), part = slot - beat * 24;
  const stride = 24 / divisions, tail = 24 - stride / 2;
  const accent = rate !== divisions && beat % 4 === 0 && part >= tail;
  const pulse = 24 * beat + (accent ? tail : Math.floor(part / stride) * stride);
  if (pulse > before) fireWeapon(accent);
}
// 每發傷害隨「連續取消連段 cancelCombo」放大 → 想火力高就要持續用子彈消掉敵彈（狂射雜兵不再是捷徑）。
// 基礎 ×2 維持原本起手擊殺速度；每 3 次消彈約再 +0.25，首關就能感到火力變化。
// 保留浮點傷害，避免 Math.round 讓前 23 次消彈看似加成、實際卻完全相同。
// 連段最高再 +1.8；Overdrive 期間再 ×1.5（合計上限約 ×5.7）。
function cancelMult() { return 2 + Math.min(1.8, G.cancelCombo / 12); }
function formatMult(value) { return value.toFixed(2).replace(/0+$/, "").replace(/\.$/, ""); }
function overdriveMul() { return G.overdriveActive ? 1.5 : 1; }
function cancelDmg() { return Math.max(1, player.dmg * cancelMult() * overdriveMul()); }
function spawnBullet(x, y, vx, vy, opts) {
  if (bullets.length > 400) return;   // 安全上限（與敵彈一致），防極端火力下無上限增長
  bullets.push(Object.assign({ x, y, vx, vy, r: 5 * scale, dmg: cancelDmg(), pierce: player.pierce }, opts || {}));
}
function fireWeapon(accent = false) {
  player.muzzleAt = G.time;
  player.muzzleAccent = accent;
  const ways = [1, 3, 5, 7][player.spread];
  const speed = 880 * scale;
  const spreadMul = Meta.selected === "spreader" ? 1.15 : 1;
  // 較窄的扇形：高散彈等級仍維持向前火力密度（不會把魔王 DPS 攤散掉）
  const spreadArc = ways === 1 ? 0 : (Math.PI / 15) * (ways - 1) * spreadMul;
  const start = -Math.PI / 2 - spreadArc / 2;
  const stepA = ways === 1 ? 0 : spreadArc / (ways - 1);
  const frenzy = (player.frenzyT || 0) > 0;
  const focused = (player.focusT || 0) > 0;
  for (let i = 0; i < ways; i++) {
    const a = start + stepA * i;
    spawnBullet(player.x, player.y - 22 * scale, Math.cos(a) * speed, Math.sin(a) * speed,
      frenzy ? { pierce: Math.max(player.pierce, 2), dmg: cancelDmg() * 1.22, tint: "#ff6ea8" }
        : focused ? { pierce: Math.max(player.pierce, 2), dmg: cancelDmg() * 1.32, tint: "#7af0ff" }
        : undefined);
  }
  // 艾爾莎 S 級被動 / 狂熱交叉彈道
  if (frenzy) {
    for (const side of [-1, 1]) {
      const ca = -Math.PI / 2 + side * 0.28;
      spawnBullet(player.x + side * 20 * scale, player.y - 13 * scale, Math.cos(ca) * speed * 1.05, Math.sin(ca) * speed * 1.05, {
        pierce: 2, dmg: cancelDmg() * 0.9, tint: "#ff9ed0",
      });
    }
  }
  // 側翼僚機是持久存在的編隊實體；每一發都從各自機首射出，並略向中央收束。
  syncWingmen(false);
  for (const w of wingmen) {
    spawnBullet(w.x, w.y - 11 * scale, -w.side * 46 * scale, -speed, { fromWing: true });
    w.fireFlash = 0.09;
  }
  Sound.shoot(accent);
}
function fireHoming() {
  if (bullets.length > 400) return;
  const sp = 540 * scale;
  for (let i = 0; i < player.homing; i++) {
    const a = -Math.PI / 2 + rand(-0.6, 0.6);
    bullets.push({ x: player.x, y: player.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 5.5 * scale, dmg: cancelDmg() + 1, pierce: 0, hom: true, life: 2.6 });
  }
  Sound.shoot();
}
function steerHoming(b, dt) {
  sampleWake(b, dt);
  let best = null, bd = Infinity;
  for (const e of enemies) { if (e.dead) continue; const dx = e.x - b.x, dy = e.y - b.y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = e; } }
  if (!best) return;
  const sp = Math.hypot(b.vx, b.vy) || 540 * scale;
  const desired = Math.atan2(best.y - b.y, best.x - b.x);
  let cur = Math.atan2(b.vy, b.vx);
  let diff = ((desired - cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  cur += clamp(diff, -7 * dt, 7 * dt);
  b.vx = Math.cos(cur) * sp; b.vy = Math.sin(cur) * sp;
}

// ---------- 敵人 ----------
const ENEMY_DEF = {
  grunt:    { name: "突擊兵",   hp: 1, r: 16, speed: 150, score: 100, color: "#c93b2b", threat: 1,    goalValue: 1,    maxAlive: 7, maxAge: 11, formationEligible: true,  unlockWave: 1 },
  zigzag:   { name: "之字機",   hp: 1, r: 14, speed: 130, score: 150, color: "#9c679b", threat: 1,    goalValue: 1,    maxAlive: 4, maxAge: 12, formationEligible: true,  unlockWave: 2 },
  shooter:  { name: "節拍射手", hp: 2, r: 18, speed: 90,  score: 220, color: "#eab43d", threat: 1.5,  goalValue: 1,    maxAlive: 3, maxAge: 14, tempoSource: true, tempoFallback: true, unlockWave: 2 },
  tank:     { name: "重甲艇",   hp: 7, r: 27, speed: 64,  score: 450, color: "#6d8c4d", threat: 3,    goalValue: 1.5,  maxAlive: 2, maxAge: 18, large: true, showHp: true, guaranteedDrop: true, unlockWave: 8,
              intro: "高耐久重甲，優先集中火力" },
  diver:    { name: "俯衝兵",   hp: 1, r: 15, speed: 130, score: 180, color: "#d96b38", threat: 1.75, goalValue: 1,    maxAlive: 2, maxAge: 8,  formationEligible: true,  unlockWave: 7,
              intro: "先對準，再沿預告線高速俯衝" },
  splitter: { name: "分裂者",   hp: 3, r: 21, speed: 78,  score: 300, color: "#5fa89b", threat: 2.5,  goalValue: 1.5,  maxAlive: 2, maxAge: 16, large: true, guaranteedDrop: true, unlockWave: 11,
              intro: "本體擊破後裂成兩枚碎片" },
  shard:    { name: "分裂碎片", hp: 1, r: 10, speed: 210, score: 50,  color: "#a8d2bd", threat: 0.4,  goalValue: 0,    maxAlive: 6, maxAge: 6 },

  // 第二關：取代單一射手的節奏供彈者。V 字扇射有 0.45 秒明確蓄力。
  fanwing:  { name: "扇射翼",   hp: 4, r: 22, speed: 78,  score: 360, color: "#b55d6d", threat: 2,    goalValue: 1.25, maxAlive: 2, maxAge: 22, tempoSource: true, tempoFallback: true, formationEligible: true, unlockWave: 6,
              intro: "蓄力後展開三向扇射" },
  // 第三關：從左右切進戰線，水平掃過並沿途投下直落彈。
  skimmer:  { name: "掃掠機",   hp: 2, r: 17, speed: 120, score: 280, color: "#72aebc", threat: 2.25, goalValue: 1.25, maxAlive: 1, maxAge: 7, tempoSource: true, tempoFallback: true, unlockWave: 12,
              intro: "橫越戰線並投下彈雨" },
  // 第三關後段：慢雷能消掉換雙倍收益，放著不管則裂成五向彈。
  minelayer:{ name: "星雷艇",   hp: 5, r: 24, speed: 62,  score: 480, color: "#eab43d", threat: 3,    goalValue: 1.5,  maxAlive: 1, maxAge: 26, tempoSource: true, large: true, showHp: true, control: true, unlockWave: 13,
              intro: "星雷可消；逾時裂成五向彈" },
  // 第四關：成對弧彈先交叉再外彎，要求玩家讀路徑而非只躲直線。
  curver:   { name: "弧光獵手", hp: 3, r: 19, speed: 88,  score: 390, color: "#68789e", threat: 2.4,  goalValue: 1.25, maxAlive: 2, maxAge: 23, tempoSource: true, tempoFallback: true, formationEligible: true, unlockWave: 16,
              intro: "成對弧彈交叉封路" },
  // 第五關：護盾期間只吃少量傷害；消掉鑰彈可令護盾過載。
  warden:   { name: "護盾衛",   hp: 5, r: 26, speed: 58,  score: 560, color: "#78a674", threat: 3.2,  goalValue: 1.5,  maxAlive: 1, maxAge: 28, tempoSource: true, large: true, showHp: true, control: true, unlockWave: 21,
              intro: "消掉鑰彈，令護盾短暫過載" },
};

// 完整關卡敵人池：舊兵在最後一關逐波淡出，下一關正式退役。
// 權重不必加總為 100；director 只在通過數量／威脅護欄的候選中重算比例。
const ENEMY_ROSTERS = [
  [
    { type: "grunt", weight: 46, retiring: true },
    { type: "shooter", weight: 25 },
    { type: "zigzag", weight: 18 },
  ],
  [
    { type: "shooter", weight: 24 },
    { type: "zigzag", weight: 20, retiring: true },
    { type: "diver", weight: 18 },
    { type: "tank", weight: 14 },
    { type: "splitter", weight: 12 },
    { type: "fanwing", weight: 24 },
  ],
  [
    { type: "shooter", weight: 18, retiring: true },
    { type: "diver", weight: 16 },
    { type: "tank", weight: 13 },
    { type: "splitter", weight: 14 },
    { type: "fanwing", weight: 19 },
    { type: "skimmer", weight: 12 },
    { type: "minelayer", weight: 8 },
  ],
  [
    { type: "diver", weight: 12 },
    { type: "tank", weight: 10, retiring: true },
    { type: "splitter", weight: 12 },
    { type: "fanwing", weight: 24 },
    { type: "skimmer", weight: 16 },
    { type: "minelayer", weight: 11 },
    { type: "curver", weight: 15 },
  ],
  [
    { type: "diver", weight: 9 },
    { type: "splitter", weight: 11 },
    { type: "fanwing", weight: 22 },
    { type: "skimmer", weight: 16 },
    { type: "minelayer", weight: 12 },
    { type: "curver", weight: 15 },
    { type: "warden", weight: 15 },
  ],
  [
    { type: "diver", weight: 7 },
    { type: "splitter", weight: 10 },
    { type: "fanwing", weight: 23 },
    { type: "skimmer", weight: 17 },
    { type: "minelayer", weight: 13 },
    { type: "curver", weight: 17 },
    { type: "warden", weight: 15 },
  ],
];

function enemyHpMultiplier(w, type) {
  if (type === "shard") return 1;
  return Math.min(2.25, 1 + stageOf(w) * 0.25);
}
function enemyThreatCap(w) {
  return [7, 9, 11, 12, 13, 14][Math.min(5, stageOf(w))];
}
function enemyCapForWave(w) {
  return [9, 11, 13, 15, 17, 18][Math.min(5, stageOf(w))];
}
function enemyPoolForWave(w) {
  w = w == null ? G.wave : w;
  const stage = Math.min(5, stageOf(w));
  const phase = clamp((w - 1) % 5, 0, 3);
  const retireMul = [1.15, 0.9, 0.55, 0.25][phase];
  return ENEMY_ROSTERS[stage]
    .filter((entry) => ENEMY_DEF[entry.type] && ENEMY_DEF[entry.type].unlockWave <= w)
    .map((entry) => {
      const d = ENEMY_DEF[entry.type];
      const sinceUnlock = w - d.unlockWave;
      const introMul = sinceUnlock === 0 ? 0.65 : sinceUnlock === 1 ? 0.85 : sinceUnlock === 2 ? 1 : 1.15;
      return { type: entry.type, weight: entry.weight * (entry.retiring ? retireMul : introMul) };
    });
}
function weightedEnemyEntry(entries) {
  let total = 0;
  for (const entry of entries) total += Math.max(0, entry.weight);
  if (total <= 0) return null;
  let roll = Math.random() * total;
  for (const entry of entries) {
    roll -= Math.max(0, entry.weight);
    if (roll <= 0) return entry;
  }
  return entries[entries.length - 1] || null;
}
function activeEnemyCount() {
  let n = 0;
  for (const e of enemies) if (!e.dead && e.type !== "boss") n++;
  return n;
}
function activeEnemyThreat() {
  let total = 0;
  for (const e of enemies) {
    if (e.dead || e.type === "boss") continue;
    total += (ENEMY_DEF[e.type] && ENEMY_DEF[e.type].threat) || 0;
  }
  return total;
}
function activeCombatTypes() {
  const types = new Set();
  for (const e of enemies) if (!e.dead && e.type !== "boss" && e.goalValue > 0) types.add(e.type);
  return types;
}
function canSpawnEnemy(type, opts) {
  opts = opts || {};
  const d = ENEMY_DEF[type];
  if (!d) return false;
  const ew = effectiveWave();
  let same = 0, control = 0;
  for (const e of enemies) {
    if (e.dead || e.type === "boss") continue;
    if (e.type === type) same++;
    if (ENEMY_DEF[e.type] && ENEMY_DEF[e.type].control) control++;
  }
  if (same >= d.maxAlive) return false;
  if (d.control && control >= 1) return false;
  if (activeEnemyCount() >= enemyCapForWave(ew)) return false;
  if (opts.source !== "boss" && activeEnemyThreat() + d.threat > enemyThreatCap(ew)) return false;
  const types = activeCombatTypes();
  if (opts.source !== "boss" && opts.source !== "child") {
    const hasTempo = enemies.some((e) => !e.dead && e.type !== "boss" && ENEMY_DEF[e.type] && ENEMY_DEF[e.type].tempoSource);
    if (!types.has(type) && !hasTempo && !d.tempoSource && types.size >= 2) return false; // 預留一席供彈者
    if (!types.has(type) && types.size >= 3 && !(opts.source === "tempo" && d.tempoSource)) return false;
  }
  return true;
}
function pickType(excludeType) {
  const candidates = enemyPoolForWave(effectiveWave()).filter((entry) => entry.type !== excludeType && canSpawnEnemy(entry.type));
  const picked = weightedEnemyEntry(candidates);
  return picked ? picked.type : null;
}
function featuredEnemyForWave(w) {
  return ({
    6: "fanwing", 7: "diver", 8: "tank",
    11: "splitter", 12: "skimmer", 13: "minelayer",
    16: "curver", 21: "warden",
  })[w] || null;
}
function combatLaneBounds(edge) {
  const margin = edge == null ? 40 * scale : edge;
  const half = Math.max(1, Math.min(W / 2 - margin, 280 * scale));
  return { min: W / 2 - half, max: W / 2 + half };
}
function spawnEnemy(type, x, opts) {
  opts = opts || {};
  const d = ENEMY_DEF[type];
  if (!d) return null;
  const ew = effectiveWave();
  let speedMul = 1 + Math.min(0.85, (ew - 1) * 0.025);
  if (rookieAssistActive() && type !== "shard") speedMul *= type === "shooter" ? 0.82 : 0.74;
  const hpMul = enemyHpMultiplier(ew, type);
  const hp = Math.max(1, Math.round(d.hp * hpMul));
  const defaultX = () => {
    if (x != null) return x;
    if (rookieAssistActive() && type !== "diver" && type !== "shard") {
      const half = W * (ew === 1 ? 0.22 : 0.28);
      return clamp(W / 2 + rand(-half, half), 40 * scale, W - 40 * scale);
    }
    const lane = combatLaneBounds();
    return rand(lane.min, lane.max);
  };
  const e = {
    type, x: defaultX(), y: opts.y != null ? opts.y : -40 * scale,
    r: d.r * scale, hp, maxhp: hp,
    speed: d.speed * speedMul * scale, color: d.color,
    flash: 0, t: rand(0, TAU), age: 0, maxAge: d.maxAge, shotTimer: rand(0.8, 2.0), baseX: 0, dead: false,
    vx: opts.vx || 0, dvx: 0, dvy: 0, bank: 0, bankSpeed: 0, heading: null, phase: "", training: !!opts.training,
    source: opts.source || "director",
    bornWave: opts.bornWave != null ? opts.bornWave : G.wave,
    goalValue: opts.goalValue != null ? opts.goalValue : d.goalValue,
    chargeT: 0, chargeMax: 0, hoverT: 0,
  };
  if (e.training) e.shotTimer = rand(1.0, 1.45);
  e.baseX = e.x;
  if (type === "diver") { e.phase = "aim"; e.aimT = rand(0.4, 0.9); }
  if (type === "shard") e.vx = opts.vx || 0;
  if (type === "fanwing" || type === "minelayer" || type === "curver" || type === "warden") {
    e.targetY = opts.targetY != null ? opts.targetY : rand(SAFE.top + 84 * scale, H * 0.30);
    const enterTime = Math.max(0, e.targetY - e.y) / Math.max(1, e.speed);
    const exitTime = (e.targetY + e.r * 3) / Math.max(1, e.speed * 1.25);
    e.maxAge = Math.max(e.maxAge, enterTime + 8.5 + exitTime + 2);
    e.phase = e.y >= e.targetY ? "hover" : "enter";
    e.shotTimer = type === "fanwing" ? rand(0.9, 1.35) : rand(1.25, 1.8);
    if (type === "warden") e.shieldDownT = 0;
  }
  if (type === "skimmer") {
    e.fromLeft = opts.fromLeft != null ? !!opts.fromLeft : Math.random() < 0.5;
    if (x == null) e.x = e.fromLeft ? -e.r * 2 : W + e.r * 2;
    e.y = opts.y != null ? opts.y : rand(SAFE.top + 95 * scale, H * 0.48);
    e.vx = (e.fromLeft ? 1 : -1) * e.speed * 1.45;
    e.heading = e.vx < 0 ? Math.PI / 2 : -Math.PI / 2;
    e.maxAge = Math.max(e.maxAge, (W + e.r * 6) / Math.max(1, Math.abs(e.vx)) + 2);
    e.baseX = e.x; e.phase = "sweep"; e.shotTimer = 0.38;
  }
  enemies.push(e);
  return e;
}
function spawnFormation(excludeType) {
  const candidates = enemyPoolForWave(effectiveWave()).filter((entry) => {
    const d = ENEMY_DEF[entry.type];
    return entry.type !== excludeType && d.formationEligible && canSpawnEnemy(entry.type);
  });
  const picked = weightedEnemyEntry(candidates);
  if (!picked) return 0;
  const type = picked.type;
  const complex = ENEMY_DEF[type].threat >= 1.75;
  const n = complex ? 2 : randInt(3, 4);
  const lane = combatLaneBounds(60 * scale);
  const gap = (lane.max - lane.min) / (n - 1);
  let spawned = 0;
  for (let i = 0; i < n; i++) {
    if (!canSpawnEnemy(type)) break;
    if (spawnEnemy(type, lane.min + gap * i, { source: "formation" })) spawned++;
  }
  return spawned;
}
function bossMinionType() {
  const candidates = enemyPoolForWave(G.wave).filter((entry) => {
    const d = ENEMY_DEF[entry.type];
    return d.formationEligible && !d.large && canSpawnEnemy(entry.type, { source: "boss" });
  });
  const picked = weightedEnemyEntry(candidates);
  return picked ? picked.type : null;
}
function spawnBossMinion(preferred, x) {
  if (activeEnemyCount() >= 5) return null;
  let type = preferred;
  const allowed = enemyPoolForWave(G.wave).some((entry) => entry.type === type);
  if (!allowed || !canSpawnEnemy(type, { source: "boss" })) type = bossMinionType();
  if (!type) return null;
  return spawnEnemy(type, x, { source: "boss", goalValue: 0 });
}

const BOSS_KINDS = [
  { name: "緋紅殲星", color: "#c93b2b", core: "#eab43d", trait: "三段火網" },
  { name: "紫渦風暴", color: "#8b5e8e", core: "#eab43d", trait: "螺旋彈幕" },
  { name: "蒼藍突擊", color: "#4375a3", core: "#f6e7c1", trait: "俯衝追擊" },
  { name: "稜鏡裁決", color: "#5fa89b", core: "#fbf0d2", trait: "折射跳彈" },
  { name: "引力深淵", color: "#6d8c4d", core: "#f2d675", trait: "重力脈衝" },
  { name: "黃昏獵艦", color: "#d98236", core: "#fbf0d2", trait: "追蹤飛彈" },
];
// 魔王耐久不能再跟玩家的「射速 × 彈頭 × 僚機」乘法火力只做線性競賽。
// 主曲線保留首王原有約 120 HP 的新手節奏，之後以二次曲線成長且跨輪絕不回退；
// 第 4 王後才依已裝上的單體火力追加少量裝甲（最多 30%），避免永久強化被完全抵銷。
const BOSS_PHASES = Object.freeze([
  Object.freeze({ rage: 1, threshold: 0.50, armorTime: 0.85, armorFloor: 0.42, title: "⚡ 狂暴", sub: "RAGE · 裝甲重構" }),
  Object.freeze({ rage: 2, threshold: 0.25, armorTime: 1.20, armorFloor: 0.08, title: "⚠ 絕死", sub: "LAST PHASE · 裝甲重構" }),
]);
const BOSS_ENTRY_HP_FLOOR = 0.78;
const BOSS_PHASE_DAMAGE_MUL = 0.20;
function bossBuildRating(p) {
  if (!p) return 0;
  const rapidTier = Math.min(2, weaponSalvosPerBeat(p.rapid || 0) - 2); // keep the original armor cap
  return Math.max(0, (p.dmg || 1) - 1) +
    Math.max(0, p.side || 0) * 2 +                  // 每級僚機實際增加左右各一條單體火線
    rapidTier * 1.5 +
    Math.max(0, p.homing || 0) * 0.5 +
    Math.max(0, p.spread || 0) * 0.25;             // 遠距離對王通常只有散彈中央道命中
}
function bossEstimatedDps(p) {
  if (!p) return 130 / 60 * 2 * 2;
  const rate = Sound.bgmBpm / 60 * weaponSalvosPerBeat(p.rapid || 0);
  const lanes = 1 + Math.max(0, p.side || 0) * 2;
  const dmg = Math.max(1, p.dmg || 1);
  return rate * lanes * dmg * 2 + Math.max(0, p.homing || 0) * (dmg * 2 + 1) / 0.95;
}
function bossFightCeiling(num) {
  // 純防禦配裝也能合法抵達後期；允許戰鬥隨關卡變長，但不讓 B6/B12 變成數分鐘血袋。
  return 13 + Math.max(1, num) * 3.25;
}
function bossBaseHp(num, kind) {
  const x = Math.max(0, num - 1);
  return Math.round(120 + 55 * x + 50 * x * x + Math.max(0, kind || 0) * 20);
}
function bossHpFor(num, kind, p) {
  const base = bossBaseHp(num, kind);
  const lateRamp = clamp((num - 3) / 3, 0, 1);     // B4/B5 漸入，B6 起完整生效
  const expected = 2 + num * 0.65;
  const excess = Math.max(0, bossBuildRating(p) - expected);
  const armorBonus = lateRamp * Math.min(0.30, excess * 0.065);
  const scaled = base * (1 + armorBonus);
  const lowPowerCeiling = bossEstimatedDps(p) * bossFightCeiling(num);
  return Math.round(Math.min(scaled, lowPowerCeiling));
}
function bossPressureDepth(num) { return Math.min(5, Math.max(0, num - 1)); }
function bossBombDamage(e) { return e ? Math.max(18 + G.bossNum * 4, e.maxhp * 0.05) : (18 + G.bossNum * 4); }
function bossBeamDps(e) { return Math.max(BEAM_BOSS_DPS + G.bossNum * 10, e.maxhp * 0.10 / BEAM_TIME); }
// 關卡主題：每 5 波一關。六張實景與六種魔王完整對齊，首輪不重複地圖。
// starAlpha 會把有大氣／地表的關卡星光壓低，避免看起來仍像同一片太空只換色。
const ZONES = [
  {
    id: "orbit", name: "晨曦軌道港", art: "art/comic/orbit.webp", weather: "orbital",
    bg: ["#1d1924", "#17141e", "#0e0b11"], star: "#f6e7c1", starAlpha: 0.22, accent: "#5fa89b", combatVeil: 0.24,
  },
  {
    id: "ice", name: "極光冰原", art: "art/comic/ice.webp", weather: "snow",
    bg: ["#1a2b36", "#16242d", "#0c1419"], star: "#f0e6cc", starAlpha: 0.035, accent: "#7fb8b0", combatVeil: 0.28,
  },
  {
    id: "desert", name: "赤砂荒星", art: "art/comic/desert.webp", weather: "sand",
    bg: ["#382115", "#27160e", "#140b06"], star: "#f6deb4", starAlpha: 0.012, accent: "#d98236", combatVeil: 0.28,
  },
  {
    id: "lava", name: "熔火裂谷", art: "art/comic/lava.webp", weather: "ash",
    bg: ["#2a1814", "#1d100d", "#0e0705"], star: "#f5cfa0", starAlpha: 0.008, accent: "#d95b2b", combatVeil: 0.34,
  },
  {
    id: "storm", name: "永夜風暴海", art: "art/comic/storm.webp", weather: "rain",
    bg: ["#14242b", "#0f1c22", "#070e12"], star: "#eee3c6", starAlpha: 0, accent: "#6fa6b2", combatVeil: 0.28,
  },
  {
    id: "core", name: "噬星活核", art: "art/comic/core.webp", weather: "spore",
    bg: ["#1d171c", "#141014", "#090709"], star: "#ecd8b8", starAlpha: 0, accent: "#a87ba3", combatVeil: 0.33,
  },
];
function stageOf(w) {
  if (G.mode === "story") return activeChapter().zone || 0;
  return Math.max(0, Math.floor((w - 1) / 5));
}
function zoneOf(w) {
  if (G.mode === "story") return activeChapter().zone || 0;
  return stageOf(w) % ZONES.length;
}
function preloadMapArt() {
  mapArtImages = new Array(ZONES.length);
  mapArtState = new Array(ZONES.length).fill("loading");
  for (let i = 0; i < ZONES.length; i++) {
    const img = new Image();
    img.decoding = "async";
    img.fetchPriority = i === 0 ? "high" : "low";
    img.onload = () => {
      mapArtState[i] = "ready";
      if (zoneOf(G.wave) === i) mapLayerStage = -1;
    };
    img.onerror = () => { mapArtState[i] = "fallback"; };
    img.src = ZONES[i].art;
    mapArtImages[i] = img;
  }
}
preloadMapArt();
function preloadSpriteAtlases() {
  for (const key of Object.keys(SPRITE_ATLAS_DEF)) {
    const def = SPRITE_ATLAS_DEF[key];
    const img = new Image();
    spriteAtlasState[key] = "loading";
    img.decoding = "async";
    img.fetchPriority = key === "boss" ? "low" : "auto";
    img.onload = () => { spriteAtlasState[key] = "ready"; };
    img.onerror = () => { spriteAtlasState[key] = "fallback"; };
    img.src = def.src;
    spriteAtlases[key] = img;
  }
}
function spriteAtlasReady(key) {
  const img = spriteAtlases[key];
  return spriteAtlasState[key] === "ready" && img && (img.naturalWidth || img.width) > 0;
}
// Bake a compact alpha-only cel per fleet once. No per-hit filters/readback, and
// transparent cockpit holes/space between wings stay transparent on WebKit too.
function whiteAtlas(key) {
  if (impactMasks[key]) return impactMasks[key];
  const img = spriteAtlases[key], grid = SPRITE_ATLAS_DEF[key];
  const cel = key === "boss" ? 220 : 112;
  const mask = document.createElement("canvas");
  mask.width = grid.cols * cel;
  mask.height = grid.rows * Math.max(1, Math.round(cel * (img.naturalHeight / grid.rows) / (img.naturalWidth / grid.cols)));
  const m = mask.getContext("2d");
  m.drawImage(img, 0, 0, mask.width, mask.height);
  m.globalCompositeOperation = "source-in";
  m.fillStyle = "#fff"; m.fillRect(0, 0, mask.width, mask.height);
  impactMasks[key] = mask;
  return mask;
}
function darkAtlas(key) {
  if (shadowMasks[key]) return shadowMasks[key];
  const img = spriteAtlases[key], grid = SPRITE_ATLAS_DEF[key];
  const cel = key === "boss" ? 220 : 112;
  const mask = document.createElement("canvas");
  mask.width = grid.cols * cel;
  mask.height = grid.rows * Math.max(1, Math.round(cel * (img.naturalHeight / grid.rows) / (img.naturalWidth / grid.cols)));
  const m = mask.getContext("2d");
  m.drawImage(img, 0, 0, mask.width, mask.height);
  m.globalCompositeOperation = "source-in";
  m.fillStyle = "#1e140e"; m.fillRect(0, 0, mask.width, mask.height);
  shadowMasks[key] = mask;
  return mask;
}
const skinAtlases = Object.create(null);
function skinAtlas(skinId) {
  const def = Meta.skinDef(skinId);
  if (!def || def.id === "classic") return spriteAtlases.player;
  if (skinAtlases[def.id]) return skinAtlases[def.id];
  const img = spriteAtlases.player;
  if (!img || !(img.naturalWidth || img.width)) return img;
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const m = c.getContext("2d");
  m.drawImage(img, 0, 0, w, h);
  if (def.mono && m.getImageData) {
    try {
      const idata = m.getImageData(0, 0, w, h), d = idata.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 0) {
          const lum = Math.round(d[i] * 0.30 + d[i + 1] * 0.58 + d[i + 2] * 0.12);
          d[i] = Math.min(255, Math.round(lum * 1.05));
          d[i + 1] = Math.min(255, Math.round(lum * 0.99));
          d[i + 2] = Math.min(255, Math.round(lum * 0.88));
        }
      }
      m.putImageData(idata, 0, 0);
    } catch (e) {}
  }
  if (def.tint && def.tintAlpha > 0) {
    m.globalCompositeOperation = "source-atop";
    m.globalAlpha = def.tintAlpha;
    m.fillStyle = def.tint;
    m.fillRect(0, 0, w, h);
    m.globalAlpha = 1;
  }
  skinAtlases[def.id] = c;
  return c;
}
function drawAtlasCell(key, index, drawW, drawH, white = false, dark = false, skinId = null) {
  if (!spriteAtlasReady(key)) return false;
  const img = dark ? darkAtlas(key) : white ? whiteAtlas(key) : (key === "player" && skinId ? skinAtlas(skinId) : spriteAtlases[key]);
  const def = SPRITE_ATLAS_DEF[key];
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const sw = iw / def.cols, sh = ih / def.rows;
  const safeIndex = clamp(index | 0, 0, def.cols * def.rows - 1);
  const sx = (safeIndex % def.cols) * sw, sy = Math.floor(safeIndex / def.cols) * sh;
  ctx.drawImage(img, sx, sy, sw, sh, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
  return true;
}
// ── 3D 飛行立體感：高度投影地面黑影 ＋ 外輪廓反差光暈 ＋ 動態受光金屬光澤 ＋ 螺旋槳殘影 ─────────────
function drawAircraftShadow(key, index, drawW, drawH, bank, altPx, rot = 0) {
  const rollSquash = Math.max(0.55, 1 - Math.abs(bank || 0) * 0.42);
  ctx.save();
  ctx.translate(altPx * 0.62, altPx);
  ctx.rotate(rot);
  ctx.scale(rollSquash * 0.74, 0.74);
  ctx.globalAlpha = 0.38;
  const drawn = spriteAtlasReady(key) && drawAtlasCell(key, index, drawW, drawH, false, true);
  if (!drawn) {
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.ellipse(0, 0, drawW * 0.34, drawH * 0.28, 0, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
function drawAircraftRimHalo(key, index, drawW, drawH, facingUp, glowColor) {
  const r = Math.max(drawW, drawH) * 0.56;
  ctx.save();
  const grad = ctx.createRadialGradient(0, 0, r * 0.14, 0, 0, r);
  grad.addColorStop(0, glowColor);
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  if (spriteAtlasReady(key)) {
    ctx.globalAlpha = 0.72;
    drawAtlasCell(key, index, drawW * 1.055, drawH * 1.055, false, true);
    ctx.save();
    ctx.translate(-drawW * 0.022, (facingUp ? -1 : 1) * drawH * 0.026);
    ctx.globalAlpha = facingUp ? 0.58 : 0.44;
    drawAtlasCell(key, index, drawW * 1.025, drawH * 1.025, true, false);
    ctx.restore();
  }
  ctx.restore();
}
function draw3DFuselageSheen(w, h, bank, facingUp, glintPhase = 0) {
  const b = clamp(bank || 0, -0.5, 0.5);
  const sign = facingUp ? -1 : 1;
  ctx.save();
  // 滾轉反側暗面陰影，強化機翼厚實弧度與反差
  ctx.globalAlpha = 0.24 + Math.abs(b) * 0.26;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.ellipse((b >= 0 ? -1 : 1) * w * 0.16, -sign * h * 0.04, w * 0.16, h * 0.30, 0, 0, TAU);
  ctx.fill();

  // 加法混色金屬／琺瑯漆光澤：讓機身迎光面、翼前緣、掃光與玻璃反光真正跳出背景
  ctx.globalCompositeOperation = "lighter";

  // 寬暖白漆面高光帶（隨傾斜側移）
  ctx.globalAlpha = 0.34;
  ctx.fillStyle = "#fff8dc";
  ctx.beginPath();
  ctx.ellipse(-w * 0.035 + b * w * 0.22, sign * h * 0.05, w * 0.085, h * 0.28, b * 0.4, 0, TAU);
  ctx.fill();

  // 機身中軸銳利鏡面反光脊線
  ctx.globalAlpha = 0.68;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.ellipse(-w * 0.02 + b * w * 0.18, sign * h * 0.07, w * 0.032, h * 0.23, b * 0.35, 0, TAU);
  ctx.fill();

  // 雙翼前緣亮白勾邊高光，拉開機翼與背景雲海／地形邊界
  ctx.strokeStyle = "#fffdf2";
  ctx.lineWidth = Math.max(1.4, w * 0.026);
  ctx.lineCap = "round";
  ctx.globalAlpha = 0.62;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * w * 0.08, sign * h * 0.11);
    ctx.quadraticCurveTo(side * w * 0.24, sign * h * 0.03, side * w * 0.38, -sign * h * 0.07);
    ctx.stroke();
  }

  // 週期性金屬斜向掃光，保持動態反光質感
  const glintT = (G.time * 0.85 + glintPhase) % 2.6;
  if (glintT < 0.7) {
    const p = glintT / 0.7;
    ctx.save();
    ctx.globalAlpha = Math.sin(p * Math.PI) * 0.42;
    ctx.fillStyle = "#fffef5";
    ctx.rotate(-0.42);
    ctx.beginPath();
    ctx.ellipse((p - 0.5) * w * 0.48, 0, w * 0.042, h * 0.24, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // 座艙玻璃高光雙反射（主亮帶 ＋ 針尖高光）
  ctx.fillStyle = "#ffffff";
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.ellipse(-w * 0.02 + b * w * 0.12, sign * h * 0.14, w * 0.038, h * 0.072, -0.25, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 0.90;
  ctx.beginPath();
  ctx.arc(w * 0.02 + b * w * 0.10, sign * h * 0.18, Math.max(1.2, w * 0.018), 0, TAU);
  ctx.fill();
  ctx.restore();
}
function drawPropellerBlur(x, y, span, t) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = 0.30;
  ctx.fillStyle = "#fbf0d2";
  ctx.beginPath(); ctx.ellipse(0, 0, span, span * 0.22, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1, span * 0.10);
  ctx.globalAlpha = 0.50;
  const blade = Math.sin(t * 42);
  ctx.beginPath();
  ctx.moveTo(-span * Math.abs(blade), 0); ctx.lineTo(span * Math.abs(blade), 0);
  ctx.stroke();
  ctx.restore();
}
function drawSkinAura(x, y, s, skinId, t) {
  const def = Meta.skinDef(skinId);
  if (!def || !def.aura) return;
  ctx.save();
  ctx.translate(x, y);
  if (def.aura === "gold_sparkle") {
    ctx.strokeStyle = "rgba(234, 180, 61, 0.55)"; ctx.lineWidth = 1.6 * s;
    ctx.setLineDash([6 * s, 5 * s]);
    ctx.beginPath(); ctx.arc(0, 0, 26 * s, t * 1.4, t * 1.4 + TAU); ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < 4; i++) {
      const a = t * 1.8 + i * TAU / 4;
      const gx = Math.cos(a) * 28 * s, gy = Math.sin(a) * 28 * s;
      const r = (3.4 + Math.sin(t * 7 + i) * 1.3) * s;
      ctx.fillStyle = "#fbf0d2"; ctx.strokeStyle = INK; ctx.lineWidth = 1.1 * s;
      ctx.beginPath();
      ctx.moveTo(gx, gy - r); ctx.lineTo(gx + r * 0.35, gy - r * 0.35);
      ctx.lineTo(gx + r, gy); ctx.lineTo(gx + r * 0.35, gy + r * 0.35);
      ctx.lineTo(gx, gy + r); ctx.lineTo(gx - r * 0.35, gy + r * 0.35);
      ctx.lineTo(gx - r, gy); ctx.lineTo(gx - r * 0.35, gy - r * 0.35);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  } else if (def.aura === "ruby_halo") {
    ctx.strokeStyle = "rgba(201, 59, 43, 0.55)"; ctx.lineWidth = 2.2 * s;
    ctx.beginPath(); ctx.arc(0, 0, 27 * s, 0, TAU); ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const a = -t * 1.5 + i * TAU / 6;
      const bx = Math.cos(a) * 27 * s, by = Math.sin(a) * 27 * s;
      const lit = Math.floor(t * 8 + i) % 2 === 0;
      ctx.fillStyle = lit ? "#eab43d" : "#c93b2b";
      ctx.strokeStyle = INK; ctx.lineWidth = 1.1 * s;
      ctx.beginPath(); ctx.arc(bx, by, (lit ? 3.1 : 2.3) * s, 0, TAU); ctx.fill(); ctx.stroke();
    }
  } else if (def.aura === "jazz_notes") {
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const glyphs = ["♪", "♫", "♩"];
    for (let i = 0; i < 3; i++) {
      const p = (t * 0.8 + i / 3) % 1;
      const nx = ((i - 1) * 18 + Math.sin(t * 4 + i * 2) * 5) * s;
      const ny = (12 + p * 24) * s;
      ctx.globalAlpha = Math.sin(p * Math.PI) * 0.92;
      ctx.font = "900 " + (13 * s) + "px " + FONT_DISPLAY;
      ctx.lineWidth = 2.4 * s; ctx.strokeStyle = INK; ctx.strokeText(glyphs[i], nx, ny);
      ctx.fillStyle = "#eab43d"; ctx.fillText(glyphs[i], nx, ny);
    }
  } else if (def.aura === "clockwork_aurora") {
    // Rotating golden clockwork gear ring + Technicolor ribbon arcs
    ctx.save();
    ctx.rotate(t * 1.2);
    ctx.strokeStyle = "rgba(234, 180, 61, 0.72)"; ctx.lineWidth = 1.8 * s;
    ctx.beginPath(); ctx.arc(0, 0, 27 * s, 0, TAU); ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8;
      ctx.fillStyle = "#eab43d"; ctx.strokeStyle = INK; ctx.lineWidth = 1 * s;
      ctx.beginPath(); ctx.arc(Math.cos(a) * 29 * s, Math.sin(a) * 29 * s, 2.4 * s, 0, TAU); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
    const cols = ["#c93b2b", "#eab43d", "#5fa89b"];
    for (let i = 0; i < 3; i++) {
      const a0 = t * 2.2 + i * (TAU / 3);
      ctx.strokeStyle = cols[i]; ctx.lineWidth = 2.1 * s; ctx.globalAlpha = 0.65;
      ctx.beginPath(); ctx.arc(0, 0, (22 + i * 2.2) * s, a0, a0 + 1.15); ctx.stroke();
    }
  }
  ctx.restore();
  ctx.textBaseline = "alphabetic";
}
preloadSpriteAtlases();
function startHeroIntro(stageNum, zoneName) {
  if (!player) return;
  const targetY = H - 140 - SAFE.bottom;
  const startY = H + 76 * scale;
  G.heroIntro = {
    t: 0, dur: 1.45, lock: 1.05,
    stage: stageNum, name: zoneName || "",
    startX: W / 2, startY, targetY,
    popped: false, stamped: false, puffCd: 0,
  };
  player.x = W / 2; player.y = startY;
  player.bank = 0; player.bankSpeed = 0; player.bankSampleX = player.x;
  player.introSX = 1; player.introSY = 1;
  player.invuln = Math.max(player.invuln || 0, 1.8);
  for (const w of wingmen) {
    const tgt = wingmanTarget(w);
    w.x = tgt.x; w.y = startY + (42 + (w.slot - 1) * 18) * scale; w.bank = 0;
  }
  Sound.heroEnter(stageNum);
}
function spawnBoss(forcedKind) {
  G.bossNum++;
  const kind = forcedKind != null ? forcedKind : (G.bossNum - 1) % BOSS_KINDS.length;
  const k = BOSS_KINDS[kind];
  const hp = bossHpFor(G.bossNum, kind, player);
  ebullets.length = 0;
  enemies.push({
    type: "boss", kind,
    x: W / 2, y: -150 * scale, r: 50 * scale,
    hp, maxhp: hp, color: k.color, core: k.core,
    flash: 0, t: 0, dead: false,
    entering: true, enterT: 0, enterDur: 2.15, enterSlammed: false, enterRoared: false,
    enterSX: 1, enterSY: 1, enterPuffCd: 0,
    dir: 1, bank: 0, bankSpeed: 0,
    rage: 0, phaseArmorT: 0, phaseArmorMax: 0, phaseArmorFloor: 0, phaseArmorHitT: 0,
    pattern: 0, patternTimer: 2.0, shotTimer: 0, spin: 0, telegraph: 0,
    telegraphMax: 0, rainXs: null, rainIndex: 0, counter: null,
    barkText: "看我的發條彈雨！", barkT: 2.8,
  });
  G.banner = null;
  G.flash = 0.4; G.flashColor = "185,55,38";
  triggerAlert("WARNING · BOSS!");
  Sound.bossEnter(kind);
}

// ---------- 波次 ----------
function startWave(n) {
  if (G.state !== "playing") return;   // 玩家已陣亡的同一幀內，不再推進波次/生魔王
  G.wave = n;
  G.hitThisWave = false;
  G.dryT = 0;                           // 清供氧殘值，保證新關/新波開場的和緩節奏（不會一進場就補生 shooter）
  G.waveT = 0;
  G.earlyTempoSpawned = false;
  G.featuredSpawned = false;
  G.waveClearPending = false;
  G.crateSpawnedThisWave = false;
  G.eliteAlertedThisWave = false;
  if (G.mode === "story") {
    const ch = activeChapter();
    G.storyWave = n;
    if (n >= ch.waves) {
      G.bossActive = true;
      G.bossNum = Math.max(0, ch.id - 1);
      spawnBoss(ch.bossKind);
    } else {
      G.bossActive = false;
      G.killsThisWave = 0;
      const ew = effectiveWave();
      G.killGoal = ew <= 2 ? 4 + ew * 2 : Math.min(26, 6 + Math.round(ew * 0.7));
      G.spawnTimer = 0.8;
      if (n === 1) {
        G.banner = null;
        startHeroIntro(ch.id, ch.title);
      } else {
        G.banner = { text: ch.ep + " · 第 " + n + "/" + ch.waves + " 波", sub: ch.title, time: 1.2 };
        Sound.wave();
      }
    }
    return;
  }
  // 無盡挑戰模式：隨波數無限提升難度，無終點
  Meta.maxStat("maxWave", n);
  Ach.evaluate();
  if (n % 5 === 0) {
    G.bossActive = true;
    spawnBoss();
  } else {
    G.bossActive = false;
    G.killsThisWave = 0;
    // 前兩波讓新手更快看到小強化；後期封頂，避免普通波只靠擊殺數越拖越久。
    G.killGoal = n <= 2 ? 4 + n * 2 : Math.min(28, 6 + n * 2);
    G.spawnTimer = 0.8;
    if ((n - 1) % 5 === 0) {                 // 進新關（每 5 波）：主角登場表演＋劇院片頭卡＋躍遷轉場
      const st = Math.floor((n - 1) / 5) + 1;
      const zoneName = ZONES[zoneOf(n)].name;
      G.banner = null;
      if (n > 1) {
        mapLayerStage = -1;                  // 選完魔王獎勵後才切換並重建下一關地圖
        weatherStage = -1; weatherParticles.length = 0;
        terrainFlowStage = -1; terrainFlowParticles.length = 0;
        G.warpT = 1.1;
        G.spawnTimer = 1.3;
      }
      startHeroIntro(st, zoneName);
    } else if (n > 1) {
      G.banner = { text: "第 " + n + " 波", sub: "WAVE " + n, time: 1.1 }; Sound.wave();
    }
  }
}

// ---------- 道具 ----------
// 場上掉落物＝即時消耗品（火力 build 改由升級三選一提供，避免重複）
const POWER_DEF = {
  gem:    { color: "#eab43d", label: "✦" },
  shield: { color: "#5fa89b", label: "+" },
  bomb:   { color: "#d96b38", label: "B" },
  life:   { color: "#c93b2b", label: "♥" },
  focus:  { color: "#7af0ff", label: "◎" },
};
function dropPowerup(x, y, forced) {
  if (!forced && Math.random() > 0.16) return;
  const bag = ["gem", "gem", "shield", "bomb", "focus"];
  if (Math.random() < 0.1) bag.push("life");
  const type = choice(bag);
  powerups.push({ type, x, y, r: 13 * scale, vy: 90 * scale, t: 0, color: POWER_DEF[type].color });
}
function applyPowerup(type) {
  if (type === "focus") Sound.focusPickup?.();
  else Sound.power();
  let label;
  if (type === "gem") { G.score += 400; label = "✦ +400"; }
  else if (type === "shield") { player.shield = Math.min(3, player.shield + 1); label = "護盾 +1"; }
  else if (type === "bomb") { G.bombs = Math.min(3, G.bombs + 1); label = "炸彈 +1"; }
  else if (type === "life") { player.lives = Math.min(player.maxLives, player.lives + 1); label = "生命 +1"; }
  else if (type === "focus") { player.focusT = Math.max(player.focusT || 0, 5.5); label = "◎ 準心聚焦 5.5s!"; }
  texts.push({ x: player.x, y: player.y - 40 * scale, text: label, life: 1.1, max: 1.1, color: POWER_DEF[type].color, vy: -40 });
}

// ---------- 傷害 / 死亡 ----------
function beginMiniDraft() {
  G.waveClearPending = false;
  G.miniDraftTaken = true;
  G.pendingDraft = true;
  G.draftKind = "mini";
  G.draftDelay = 0.45;
  G.banner = { text: "啟航補給", sub: "QUICK UPGRADE", time: 1.0 };
  ebullets.length = 0;
  for (const en of enemies) if (en.type !== "boss") en.dead = true;
}

function addScore(n) {
  G.score += Math.round(n * comboMult() * overdriveMul());
}
function comboMult() { return 1 + Math.min(7, Math.floor(G.combo / 4)); }

function triggerBossPhase(e, phaseNumber) {
  const phase = BOSS_PHASES[phaseNumber - 1];
  if (!phase || e.rage >= phase.rage || e.dead) return false;
  e.rage = phase.rage;
  e.phaseArmorT = phase.armorTime;
  e.phaseArmorMax = phase.armorTime;
  e.phaseArmorFloor = phase.armorFloor;
  e.phaseArmorHitT = 0.18;
  // 不打斷已經畫在場上的預告；沒有招式進行時，下一幀強制讓每艘王施放招牌攻勢。
  if (!(e.telegraph > 0) && !(e.counter && e.pattern % 3 === 2)) {
    e.shotTimer = 0.32;                       // 先讀招牌技，再接普通射擊，不在相位橫幅下同幀疊招
    e.patternTimer = 0;
    if (e.kind === 0) {
      e.pattern = 1;                         // 先瞄準一發，隨即進入可見的艦背彈雨蓄力
      e.rainXs = null;
      e.rainIndex = 0;
    }
  }
  G.banner = { text: phase.title, sub: phase.sub, time: phase.rage === 1 ? 0.9 : 1.0 };
  G.flash = phase.rage === 1 ? 0.4 : 0.5;
  G.flashColor = phase.rage === 1 ? "255,120,60" : "255,60,90";
  G.hitStop = Math.max(G.hitStop || 0, 0.08);
  texts.push({ x: e.x, y: e.y - 36 * scale, text: "PHASE BREAK!", comic: true, life: 1.05, max: 1.05, color: "#ff7854", vy: -24 });
  if (particles.length < particleLimit()) {
    particles.push({ fx: "shock", x: e.x, y: e.y, vx: 0, vy: 0, life: 0.48, max: 0.48, size: e.r * 3.8, color: e.core });
  }
  Sound.phaseBreak?.();
  Sound.barBreak?.();
  e.barkText = phase.rage === 1 ? "別想逃出雲海！" : "全火力解放！！";
  e.barkT = 2.6;
  Sound.bossRage(e.kind, phase.rage);
  return true;
}
const IMPACT_HOLD = 0.105;
function markHullHit(e, oldHp) {
  if (e.hp >= oldHp) return;
  e.hitRecoilY = Math.max(e.hitRecoilY || 0, e.type === "boss" ? 3.5 * scale : 6.5 * scale);
  if ((e.nextWhiteAt || 0) > G.time) return;
  e.flash = 0.085;
  e.nextWhiteAt = G.time + 0.065;
}
function stampDefeat(e) {
  // Gameplay removes the target immediately. Hold only its drawing for a few frames
  // so a one-shot grunt also shows an impact cel before its smoke clears.
  particles.push({fx:"inkStamp", ship:e, x:e.x, y:e.y, vx:0, vy:0, life:.095, max:.095});
}
function damageBoss(e, dmg) {
  if (!Number.isFinite(dmg) || dmg <= 0 || e.dead) return;
  const oldHp = e.hp;
  if (e.counterDrill) {
    e.hp = Math.max(e.maxhp * .78, e.hp - dmg);
    markHullHit(e, oldHp);
    return;
  }

  // 魔王由畫外進場時仍能被削血，但不能在玩家看清本體前就被僚機擊破。
  if (e.entering) {
    e.hp = Math.max(e.maxhp * BOSS_ENTRY_HP_FLOOR, e.hp - dmg * 0.25);
    markHullHit(e, oldHp);
    e.phaseArmorHitT = 0.10;
    return;
  }

  // 轉階不是完全無敵：血條仍會移動，但短窗內吸收 80% 並保留下一階的表演空間。
  if (e.phaseArmorT > 0) {
    e.hp = Math.max(e.maxhp * e.phaseArmorFloor, e.hp - dmg * BOSS_PHASE_DAMAGE_MUL);
    markHullHit(e, oldHp);
    e.phaseArmorHitT = 0.12;
    return;
  }

  const nextPhase = BOSS_PHASES[e.rage || 0];
  if (nextPhase && e.hp - dmg <= e.maxhp * nextPhase.threshold) {
    e.hp = e.maxhp * nextPhase.threshold;    // 丟棄跨門檻溢傷，單次爆發最多開一道相位
    markHullHit(e, oldHp);
    triggerBossPhase(e, nextPhase.rage);
    return;
  }

  e.hp -= dmg;
  markHullHit(e, oldHp);
  if (e.hp <= 0) { e.dead = true; onEnemyDeath(e); }
}
function damageEnemy(e, dmg) {
  if (e.dead || !Number.isFinite(dmg) || dmg <= 0) return;
  if (e.type === "boss") { damageBoss(e, dmg); return; }
  if (e.type === "warden" && (e.shieldDownT || 0) <= 0 && dmg < 90) {
    dmg *= 0.22;
    e.shieldHitT = 0.12;
  }
  const oldHp = e.hp;
  e.hp -= dmg;
  markHullHit(e, oldHp);
  if (e.hp <= 0) { e.dead = true; onEnemyDeath(e); }
}
function onEnemyDeath(e) {
  stampDefeat(e);
  if (e.type === "boss") {
    bossDeath(e);
    return;
  }
  const def = ENEMY_DEF[e.type];
  if (!def) return;
  const big = !!def.large;
  G.combo++; G.comboTimer = 2.4;
  if (G.combo > G.maxCombo) G.maxCombo = G.combo;
  G.runKills++;
  Meta.incStat("kills", 1);
  Meta.incEnemyKill(e.type);
  addScore(def.score);
  Meta.maxStat("maxScore", G.score);
  gainRunXp(big ? 32 : 18);
  G.partnerCharge = Math.min(1, (G.partnerCharge || 0) + (big ? 0.08 : 0.035));
  Ach.evaluate();
  texts.push({ x: e.x, y: e.y - 10 * scale, text: "+" + def.score * comboMult(), life: 0.72, max: 0.72, color: "#fff", vy: -52 });
  explode(e.x, e.y, e.color, big ? 30 : 18, e.r * (big ? 3.4 : 2.6));
  if (particles.length < particleLimit()) {
    particles.push({ fx: "shock", x: e.x, y: e.y, vx: 0, vy: 0, life: big ? 0.42 : 0.28, max: big ? 0.42 : 0.28, size: e.r * (big ? 4.4 : 3.2), color: big ? "#ff4d6d" : "#ffe066" });
  }
  if (big || (G.combo >= 4 && G.runKills % 2 === 0) || G.runKills % 3 === 0) {
    texts.push({
      x: e.x + rand(-14, 14) * scale, y: e.y - 24 * scale,
      text: choice(big ? ["KABOOM!", "SMASH!", "WHAM!"] : ["POW!", "BAM!", "BLAM!"]),
      comic: true, life: 0.56, max: 0.56, color: big ? "#ff7b54" : "#ffd34d", vy: -30,
    });
  }
  Sound.explosion(big, G.combo);
  G.shake = Math.max(G.shake, big ? 13 : 6.5);
  if (big) {
    G.flash = Math.max(G.flash, 0.22);
    G.flashColor = "255,215,130";
    G.hitStop = Math.max(G.hitStop || 0, 0.022);
  }
  Haptics.buzz?.(big ? 16 : 8);
  const forceDrop = !!def.guaranteedDrop || (big && Math.random() < 0.38);
  dropPowerup(e.x, e.y, forceDrop);
  // 分裂者：死亡時噴出兩片碎片向兩側散開
  if (e.type === "splitter") {
    for (const dir of [-1, 1]) {
      if (!canSpawnEnemy("shard", { source: "child" })) break;
      spawnEnemy("shard", e.x, {
        y: e.y, vx: dir * 130 * scale, source: "child", goalValue: 0,
        bornWave: e.bornWave,
      });
    }
  }
  if (!G.bossActive && e.goalValue > 0 && e.bornWave === G.wave) {
    G.killsThisWave += e.goalValue;
    if (G.killsThisWave >= G.killGoal && !G.pendingDraft) G.waveClearPending = true;
  }
}
function resolveWaveClear() {
  if (!G.waveClearPending || G.state !== "playing" || G.bossActive || G.pendingDraft) return false;
  G.waveClearPending = false;
  if (effectiveWave() >= 3 && !G.hitThisWave) {
    G.runFlawless++;
    Meta.incStat("flawlessWaves", 1);
    Ach.unlock("untouchable");
    Ach.evaluate();
  }
  if (G.wave === 2 && !G.miniDraftTaken) {
    beginMiniDraft();
  } else {
    const nextWave = G.wave + 1;
    const bossNext = G.mode === "story" ? nextWave >= activeChapter().waves : nextWave % 5 === 0;
    if (bossNext) {
      // 魔王開場保留乾淨舞台，避免普通波殘兵／敵彈壓住進場演出或堵住召喚名額。
      for (const en of enemies) if (en.type !== "boss") en.dead = true;
      ebullets.length = 0;
    } else {
      // 同幀已死亡的敵人不會「溢算」到下一波；仍活著的殘兵則自然延續。
      for (const en of enemies) {
        if (!en.dead && en.type !== "boss" && en.goalValue > 0) en.bornWave = nextWave;
      }
    }
    startWave(nextWave);
  }
  return true;
}
function bossDeath(e) {
  G.runBosses++;
  Meta.incStat("bosses", 1);
  Sound.bossDeath(e.kind);
  G.combo++; G.comboTimer = 3;
  if (G.combo > G.maxCombo) G.maxCombo = G.combo;
  addScore(3000 + G.bossNum * 1000);
  Meta.maxStat("maxScore", G.score);
  Ach.evaluate();
  texts.push({ x: e.x, y: e.y, text: "KABOOM!!", comic: true, life: 1.25, max: 1.25, color: "#ffdb54", vy: -22 });
  G.hitStop = Math.max(G.hitStop || 0, 0.22);
  G.clearBannerT = 1.65;
  Sound.clearSlam?.();
  G.flash = Math.max(G.flash, 0.65); G.flashColor = "255,228,150";
  if (particles.length < particleLimit()) {
    particles.push({ fx: "shock", x: e.x, y: e.y, vx: 0, vy: 0, life: 0.55, max: 0.55, size: e.r * 5.2, color: "#ffd34d" });
  }
  // 連環爆炸（綁定當前局，重開後不會誤觸發）
  const sid = G.session;
  for (let i = 0; i < 18; i++) {
    setTimeout(() => {
      if (G.state !== "playing" || G.session !== sid) return;
      explode(e.x + rand(-e.r * 1.4, e.r * 1.4), e.y + rand(-e.r * 1.4, e.r * 1.4), choice(["#ff3d6e", "#ffd34d", "#ff8c3c"]), 16, 36 * scale);
      Sound.explosion(true, G.combo + i);
      G.shake = 16;
    }, i * 70);
  }
  // 魔王敗北金幣／星塵噴泉（源自實機影片 #14/#56/#58）
  for (let i = 0; i < 6; i++) {
    powerups.push({
      type: "gem", x: e.x + rand(-48, 48) * scale, y: e.y + rand(-24, 24) * scale,
      vy: rand(-70, 50) * scale, r: 13 * scale, t: rand(0, 3), color: POWER_DEF.gem.color, coinMagnet: true,
    });
  }
  for (let i = 0; i < 3; i++) dropPowerup(e.x + rand(-40, 40) * scale, e.y + rand(-20, 20) * scale, true);
  ebullets.length = 0;
  for (const en of enemies) if (en.type !== "boss") en.dead = true;
  if (G.mode === "story") {
    G.pendingStoryClear = true;
    G.draftDelay = 1.5;
  } else {
    G.pendingDraft = true;
    G.draftKind = "boss";
    G.draftDelay = 1.5;
  }
}

function clearNearCollisionThreats() {
  const rr = 116 * scale;
  for (const b of ebullets) {
    if (Math.hypot(b.x - player.x, b.y - player.y) < rr) b.dead = true;
  }
  for (const e of enemies) {
    if (e.type !== "boss" && Math.hypot(e.x - player.x, e.y - player.y) < rr) e.dead = true;
  }
  texts.push({ x: player.x, y: player.y - 50 * scale, text: "危險清除", life: 0.8, max: 0.8, color: "#7af0ff", vy: -34 });
}

function damageSourceText(source) {
  if (source === "bullet") return "敵彈命中";
  if (source === "collision") return "撞上敵機";
  return "撞上魔王";
}
function hitPlayer(source) {
  if (player.invuln > 0) return;
  if (player.counterDrill) {
    player.invuln = .5;
    explode(player.x, player.y, "#7af0ff", 8, player.r);
    Sound.hurt();
    return;
  }
  if (player.shield > 0) {
    player.shield--;
    player.invuln = 0.9;
    explode(player.x, player.y, "#7af0ff", 16, player.r * 1.5);
    Sound.hurt(); G.shake = 10;
    Haptics.buzz(35);                       // 護盾被打掉：短震
    texts.push({ x: player.x, y: player.y - 38 * scale, text: "護盾擋下 · " + damageSourceText(source), life: 1.35, max: 1.35, color: "#7af0ff", vy: -28 });
    if (source === "collision" && earlyCollisionSoftActive()) clearNearCollisionThreats();
    return;                                 // 護盾擋下不算「受傷」，仍可達成毫髮無傷
  }
  G.hitThisWave = true;                     // 真正失去生命才算本波受過傷
  G.storyHit = true;
  player.lives--;
  player.invuln = 2.0;
  player.spread = Math.max(0, player.spread - 1);
  player.tier = shipTier();                 // 失去火力，外型可能降階
  // 斷連段負回饋：連段夠高才觸發，讓「維持」有情緒重量
  if (G.cancelCombo >= 8) {
    texts.push({ x: player.x, y: player.y - 42 * scale, text: "COMBO BREAK", life: 1.0, max: 1.0, color: "#ff5b6e", vy: -30 });
    Sound.comboBreak();
    Haptics.buzz([40, 30, 80]);
  }
  G.combo = 0;
  G.cancelCombo = 0; G.cancelTimer = 0;
  const wasOverdrive = G.overdriveActive;
  G.overdrive = 0; G.overdriveActive = false;
  if (wasOverdrive) Sound.overdriveOff();   // 掉出 Overdrive：播放狀態結束提示
  explode(player.x, player.y, "#5fa89b", 30, player.r * 2);
  texts.push({ x: player.x, y: player.y - 44 * scale, text: damageSourceText(source), life: 1.4, max: 1.4, color: "#ff8f9c", vy: -30 });
  Sound.explosion(true); Sound.hurt();
  G.shake = 18; G.flash = 0.5; G.flashColor = "255,80,80";
  Haptics.buzz(player.lives <= 0 ? [70, 40, 70, 40, 140] : [45, 30, 90]); // 死亡：較長震動模式
  if (source === "collision" && earlyCollisionSoftActive()) clearNearCollisionThreats();
  if (player.lives <= 0) gameOver();
}

function useBomb() {
  if (G.bombs <= 0 || G.state !== "playing" || G.pendingDraft) return;   // 過關結算緩衝期不放，免白耗炸彈
  G.bombs--;
  G.bombsUsed++;
  Meta.incStat("bombs", 1);
  if (G.bombsUsed >= 3) Ach.unlock("bomberman");
  Ach.evaluate();
  Sound.bomb();
  if (particles.length < particleLimit()) {
    particles.push({ fx: "shock", x: player.x, y: player.y, vx: 0, vy: 0,
      size: Math.hypot(Math.max(player.x, W - player.x), Math.max(player.y, H - player.y)),
      color: "#ffe9a4", life: 0.55, max: 0.55 });
  }
  G.shake = 24; G.flash = 0.7; G.flashColor = "180,220,255";
  ebullets.length = 0;
  const n = enemies.length;   // 只炸當下的敵人；分裂者噴出的碎片不會在同一幀被一起秒殺
  for (let i = 0; i < n; i++) {
    const e = enemies[i];
    if (e.type === "boss") damageEnemy(e, bossBombDamage(e));
    else damageEnemy(e, 999);
  }
  for (let i = 0; i < 40 && particles.length < particleLimit(); i++) {
    const a = (i / 40) * TAU;
    particles.push({ x: player.x, y: player.y, vx: Math.cos(a) * 300 * scale, vy: Math.sin(a) * 300 * scale, life: 0.6, max: 0.6, size: 3 * scale, color: "#bfe6ff", glow: true });
  }
}

// ---------- 彈幕取消：子彈消彈 / Overdrive / 超載光柱 ----------
// 玩家子彈打到敵彈 → 消掉敵彈，子彈本身不消耗（不吃 pierce、不會被移除，可繼續往前打）。
// 重力井（kind==="gravity"）是定點光環＋週期彈幕生成器，不是一般彈幕，排除在可取消範圍外。
function resolveBulletCancels() {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    for (let k = ebullets.length - 1; k >= 0; k--) {
      const eb = ebullets[k];
      if (eb.kind === "gravity") continue;
      if (circleHit(b, eb)) { cancelEnemyBullet(eb); ebullets.splice(k, 1); }
    }
  }
}
function cancelEnemyBullet(b, chargeMeter) {
  let specialPing = false;
  if (b.kind === "crimsonKey" && !b.dead && !b.counted) {
    const e = b.owner, c = b.counter;
    if (e && c && !e.dead && e.counter === c && e.telegraph > 0 && !c.broken) {
      b.counted = true;
      c.hits++;
      c.signal = .18;
      specialPing = true;
      Sound.counterPing?.(c.hits);
      if (c.hits === 3) {
        c.broken = true; c.recoil = 1.05;
        Sound.counterBreak?.();
        Meta.incStat("counters", 1);
        Ach.evaluate();
      }
    }
  }
  if (b.kind === "shieldKey" && b.owner && !b.owner.dead) {
    b.owner.shieldDownT = 1.8;
    b.owner.shieldHitT = 0;
    texts.push({ x: b.owner.x, y: b.owner.y - b.owner.r - 10 * scale, text: "護盾過載!", life: 1.0, max: 1.0, color: "#caffd8", vy: -34 });
    explode(b.owner.x, b.owner.y, "#7dff9c", 12, b.owner.r);
  }
  onBulletCancel(b.x, b.y, chargeMeter, b.cancelValue || 1, specialPing);
}
// chargeMeter=false 用於超載光柱掃到的敵彈：照樣給連段與分數，但**不回充量表**，
// 否則「光柱消一堆彈 → 量表again充滿 → 再放光柱」會變成無限迴圈。
function onBulletCancel(x, y, chargeMeter, cancelValue, specialPing) {
  const value = Math.max(1, cancelValue || 1);
  G.cancelTotal += value;
  Meta.incStat("cancels", value);
  if (tut) tut.cancels += value;   // 教學 step「消彈」計數
  G.cancelCombo += value; G.cancelTimer = 2.8;
  if (G.cancelCombo > G.maxCancelCombo) G.maxCancelCombo = G.cancelCombo;
  Meta.maxStat("maxCancelCombo", G.cancelCombo);
  G.score += Math.round(20 * value * comboMult() * overdriveMul());
  Meta.maxStat("maxScore", G.score);
  Ach.evaluate();
  if (chargeMeter !== false) {
    const gain = OVERDRIVE_GAIN * value;
    G.overdrive = Math.min(1, G.overdrive + gain + (G.overdriveActive ? gain * 2 : 0));   // Overdrive 內回充加倍 → 持續消彈即可踩住狀態
    if (!G.overdriveActive && G.overdrive >= 1) enterOverdrive();
  }
  if (G.cancelFxCd <= 0) {   // 特效節流：一幀多彈時不爆量（計分/連段/量表不受節流影響）
    G.cancelFxCd = 0.06;
    explode(x, y, "#cdefff", 6, 8 * scale);
    texts.push({ x, y: y - 6 * scale, text: value > 1 ? "✕" + value : "✕", life: 0.35, max: 0.35, color: "#9ff3ff", vy: -50 });
    if (!specialPing) Sound.cancel();
    Haptics.buzz(4);
  }
}
function enterOverdrive() {
  G.overdriveActive = true; G.overdrive = 1;
  Meta.incStat("overdrives", 1);
  Ach.evaluate();
  Sound.overdriveOn();
  texts.push({ x: player.x, y: player.y - 52 * scale, text: "🔥 OVERDRIVE!", life: 1.3, max: 1.3, color: "#ffd34d", vy: -40 });
  G.flash = 0.5; G.flashColor = "255,210,90";
}
function overdriveUpdate(dt) {
  if (!G.overdriveActive) return;
  G.overdrive -= OVERDRIVE_DRAIN * dt;
  if (G.overdrive <= 0) { G.overdrive = 0; G.overdriveActive = false; Sound.overdriveOff(); }
}
// 超載光柱：只在 Overdrive 期間可放的處決技（消耗當前量表）。
// **刻意跟 💣 炸彈完全不同**：炸彈＝瞬間、全場、防禦性的緊急鈕；
// 光柱＝持續 1.6s、只覆蓋機首正上方一條垂直光柱、要靠拖曳把它掃到目標上的攻擊技。
// 光柱會持續消掉柱內敵彈（＝玩家子彈「消彈」特性的放大版），雜兵秒殺、魔王吃高 DPS。
// 飛行員吸收粉紅彈幕特技：依駕駛員角色放出專屬反擊彈
function firePilotStunt() {
  if (!player) return;
  const pid = Meta.selected;
  const baseDmg = Math.max(2, cancelDmg() * 1.45);
  player.stuntStacks = (player.stuntStacks || 0) + 1;
  if (pid === "vanguard") {
    // 艾克：旋風烈焰 — 3 枚追蹤火彈
    for (const aOff of [-0.45, 0, 0.45]) {
      const a = -Math.PI / 2 + aOff;
      spawnBullet(player.x, player.y - 12 * scale, Math.cos(a) * 580 * scale, Math.sin(a) * 580 * scale, {
        hom: true, life: 2.5, r: 6.2 * scale, dmg: baseDmg * 0.9, pierce: 0, tint: "#ff7847",
      });
    }
  } else if (pid === "vulcan") {
    // 查理：幽靈飛盤 — 貫穿斜向高速飛盤
    for (const side of [-1, 1]) {
      spawnBullet(player.x + side * 8 * scale, player.y - 10 * scale, side * 190 * scale, -720 * scale, {
        pierce: 4, r: 7.5 * scale, dmg: baseDmg * 1.15, tint: "#ffaf4a",
      });
    }
  } else if (pid === "spreader") {
    // 黛西：霜星扇射 — 7 發扇形穿透冰晶
    for (let i = -3; i <= 3; i++) {
      const a = -Math.PI / 2 + i * 0.14;
      spawnBullet(player.x, player.y - 10 * scale, Math.cos(a) * 760 * scale, Math.sin(a) * 760 * scale, {
        pierce: 2, r: 5.5 * scale, dmg: baseDmg * 0.72, tint: "#7fe4ff",
      });
    }
  } else if (pid === "piercer") {
    // 亞梅莉亞：剃刀雷射 — 超高速貫穿電漿劍氣
    spawnBullet(player.x, player.y - 18 * scale, 0, -1180 * scale, {
      pierce: 8, r: 9 * scale, dmg: baseDmg * 2.1, tint: "#c792ff",
    });
  } else if (pid === "hunter") {
    // 喬伊 S 級：穿甲三段鑽 ＋ 每 3 顆額外雙追蹤小鑽頭
    spawnBullet(player.x, player.y - 16 * scale, 0, -920 * scale, {
      pierce: 5, r: 8.5 * scale, dmg: baseDmg * 1.85, tint: "#ffd25a",
    });
    if (player.stuntStacks % 3 === 0) {
      for (const side of [-1, 1]) {
        spawnBullet(player.x + side * 14 * scale, player.y, side * 220 * scale, -540 * scale, {
          hom: true, life: 2.6, r: 6.5 * scale, dmg: baseDmg * 1.35, pierce: 2, tint: "#eab43d",
        });
      }
      texts.push({ x: player.x, y: player.y - 44 * scale, text: "★ S被動 雙鑽齊發！", life: 0.75, max: 0.75, color: "#ffd25a", vy: -32 });
    }
  } else if (pid === "aegis") {
    // 艾爾莎 S 級：狂熱穿透連射 ＋ 每 4 顆交叉副彈道
    player.frenzyT = Math.max(player.frenzyT || 0, 2.5);
    if (player.stuntStacks % 4 === 0) {
      player.frenzyT = Math.max(player.frenzyT, 5.0);
      texts.push({ x: player.x, y: player.y - 44 * scale, text: "★ S被動 狂熱彈幕！", life: 0.85, max: 0.85, color: "#ff7cb8", vy: -32 });
    }
  }
}

// 飛行員專屬終極技（由超載蓄滿後點按發動；各角色擁有獨立演出與全屏清彈特技）
function castPilotUltimate() {
  if (!G.overdriveActive || G.state !== "playing" || G.pendingDraft) return;
  const pid = Meta.selected;
  const pf = Meta.pilotProfile(pid);
  G.overdriveActive = false; G.overdrive = 0;
  G.ultCutin = { pilotId: pid, t: 0, dur: 1.35 };
  player.invuln = Math.max(player.invuln, 1.8);
  Meta.incStat("beams", 1);
  Ach.evaluate();
  Sound.ultActivate();
  G.shake = 22; G.flash = 0.55; G.flashColor = "255,220,120";
  texts.push({ x: player.x, y: player.y - 54 * scale, text: "★ " + pf.ultName + "！", life: 1.4, max: 1.4, color: "#ffd34d", vy: -36 });

  if (pid === "piercer") {
    // 亞梅莉亞：強化加寬雷射光柱
    G.beamT = BEAM_TIME * 1.25;
  } else if (pid === "vanguard") {
    // 艾克：全屏發條大爆破（清光敵彈＋全場高傷）
    let cleared = 0;
    for (let i = ebullets.length - 1; i >= 0; i--) {
      if (ebullets[i].kind === "gravity") continue;
      cancelEnemyBullet(ebullets[i], false);
      ebullets.splice(i, 1);
      cleared++;
    }
    const bossEnt = enemies.find((e) => e.type === "boss");
    const baseDmg = bossEnt ? bossBombDamage(bossEnt) : 34;
    for (const e of [...enemies]) {
      if (!e.dead) damageEnemy(e, e.type === "boss" ? baseDmg * 1.15 : 999);
    }
    if (cleared) Sound.bomb();
  } else if (pid === "vulcan") {
    // 查理：汪汪幽靈衝鋒（8 道跨場貫穿幻影彈掃蕩並消彈）
    for (let i = 0; i < 8; i++) {
      const lx = (0.08 + (i / 7) * 0.84) * W;
      spawnBullet(lx, H - SAFE.bottom - 10 * scale, 0, -960 * scale, {
        pierce: 10, r: 10 * scale, dmg: cancelDmg() * 2.4, tint: "#fff3c4", hound: true,
      });
    }
    for (let i = ebullets.length - 1; i >= 0; i--) {
      if (ebullets[i].kind !== "gravity") { cancelEnemyBullet(ebullets[i], false); ebullets.splice(i, 1); }
    }
  } else if (pid === "spreader") {
    // 黛西：極光寒霜風暴（清彈＋24 發扇形貫穿冰晶）
    for (let i = ebullets.length - 1; i >= 0; i--) {
      if (ebullets[i].kind !== "gravity") { cancelEnemyBullet(ebullets[i], false); ebullets.splice(i, 1); }
    }
    for (let i = 0; i < 24; i++) {
      const a = -Math.PI + (i / 23) * Math.PI;
      spawnBullet(player.x, player.y - 12 * scale, Math.cos(a) * 820 * scale, Math.sin(a) * 820 * scale, {
        pierce: 3, r: 6.5 * scale, dmg: cancelDmg() * 1.5, tint: "#89e8ff",
      });
    }
  } else if (pid === "hunter") {
    // 喬伊：鑽機穿甲突擊（持續衝擊＋噴出 6 枚穿透追蹤鑽頭）
    player.drillRushT = 2.0;
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI * 0.88 + (i / 5) * Math.PI * 0.76;
      spawnBullet(player.x, player.y - 14 * scale, Math.cos(a) * 620 * scale, Math.sin(a) * 620 * scale, {
        hom: true, life: 2.8, pierce: 5, r: 8.5 * scale, dmg: cancelDmg() * 2.1, tint: "#ffd25a",
      });
    }
  } else if (pid === "aegis") {
    // 艾爾莎：雙焰機槍狂掃（4.2 秒雙側自動重火力＋持續消彈）
    player.dualFlameT = 4.2;
    player.frenzyT = Math.max(player.frenzyT || 0, 4.2);
  } else {
    G.beamT = BEAM_TIME;
  }

  for (let i = 0; i < 26 && particles.length < particleLimit(); i++) {
    const a = rand(0, TAU), sp = rand(120, 320) * scale;
    particles.push({ x: player.x, y: player.y - 12 * scale, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.5, max: 0.5, size: 3.2 * scale, color: choice(["#ffe27a", "#ffd34d", "#ffffff"]), glow: true });
  }
}
function overloadCannon() {
  return castPilotUltimate();
}
function updatePilotEffects(dt) {
  if (!player) return;
  if (player.frenzyT > 0) player.frenzyT = Math.max(0, player.frenzyT - dt);
  if (player.dualFlameT > 0) {
    player.dualFlameT = Math.max(0, player.dualFlameT - dt);
    player._dualCd = (player._dualCd || 0) - dt;
    if (player._dualCd <= 0) {
      player._dualCd = 0.085;
      for (const side of [-1, 1]) {
        spawnBullet(player.x + side * 20 * scale, player.y - 14 * scale, side * 35 * scale, -1020 * scale, {
          pierce: 2, r: 6.2 * scale, dmg: cancelDmg() * 1.05, tint: "#ff6ea8",
        });
      }
      // 雙焰掃射附近敵彈同步安全消彈
      for (let i = ebullets.length - 1; i >= 0; i--) {
        const b = ebullets[i];
        if (b.kind !== "gravity" && Math.abs(b.x - player.x) < 44 * scale && b.y < player.y && b.y > player.y - 260 * scale) {
          cancelEnemyBullet(b, false);
          ebullets.splice(i, 1);
        }
      }
    }
  }
  if (player.drillRushT > 0) {
    player.drillRushT = Math.max(0, player.drillRushT - dt);
    for (let i = ebullets.length - 1; i >= 0; i--) {
      const b = ebullets[i];
      if (b.kind !== "gravity" && circleHit(b, { x: player.x, y: player.y, r: 74 * scale })) {
        cancelEnemyBullet(b, false);
        ebullets.splice(i, 1);
      }
    }
  }
}
// 光柱每幀結算：柱＝以 player.x 為中心、機首往上到畫面頂端的垂直帶（跟著玩家移動，可橫掃）
function updateBeam(dt) {
  if (G.beamT <= 0) return;
  G.beamT = Math.max(0, G.beamT - dt);
  const hw = BEAM_HALF_W * scale;
  const topY = player.y - 12 * scale;
  G.shake = Math.max(G.shake, 5);   // 持續低頻震動，表現「一直在轟」
  // 柱內敵彈：持續消掉（重力井一樣排除，維持它的光環/脈衝生命週期）
  for (let i = ebullets.length - 1; i >= 0; i--) {
    const b = ebullets[i];
    if (b.kind === "gravity") continue;
    if (b.y > topY || Math.abs(b.x - player.x) > hw + b.r) continue;
    cancelEnemyBullet(b, false);       // 不回充量表，避免「光柱→充滿→再光柱」無限迴圈
    ebullets.splice(i, 1);
  }
  // 柱內敵人：雜兵秒殺、魔王吃 DPS（依 dt 積分，不受幀率影響）
  const n = enemies.length;            // 快照：分裂碎片不在同幀被一起秒殺
  for (let i = 0; i < n; i++) {
    const e = enemies[i];
    if (e.dead || e.y > topY || Math.abs(e.x - player.x) > hw + e.r) continue;
    if (e.type === "boss") damageEnemy(e, bossBeamDps(e) * dt);
    else damageEnemy(e, 999);
    if (particles.length < particleLimit() && Math.random() < 0.4) {
      particles.push({ x: e.x + rand(-e.r, e.r), y: e.y + rand(-e.r, e.r), vx: rand(-60, 60) * scale, vy: rand(-40, 180) * scale,
        life: 0.35, max: 0.35, size: 2.8 * scale, color: choice(["#ffe27a", "#ffffff"]), glow: true });
    }
  }
  // 柱身火花（沿柱往上竄，讓「一直在發射」有動態）
  if (particles.length < particleLimit() && Math.random() < 0.7) {
    particles.push({ x: player.x + rand(-hw, hw), y: rand(0, topY), vx: rand(-20, 20) * scale, vy: -rand(200, 460) * scale,
      life: 0.3, max: 0.3, size: 2.4 * scale, color: choice(["#ffe27a", "#ffffff", "#fff3c4"]), glow: true });
  }
}
// 結算評級：以總取消數為主，最高連段與抵達關卡加權
function computeRating() {
  const cancelTerm = Math.min(90, G.cancelTotal / 4);
  const comboTerm = Math.min(45, G.maxCancelCombo * 1.8);
  const waveTerm = Math.min(25, (G.wave / 5) * 5);
  const sc = cancelTerm + comboTerm + waveTerm;
  let r = "D";
  if (sc >= 150) r = "SS"; else if (sc >= 128) r = "S"; else if (sc >= 104) r = "A"; else if (sc >= 78) r = "B"; else if (sc >= 52) r = "C";
  return { rating: r };
}

// ---------- 粒子 / 特效 ----------
function particleLimit() { return W <= 600 && DPR > 1 ? 280 : 420; }
function explode(x, y, color, count, radius) {
  if (particles.length >= particleLimit()) return;
  const big = count >= 10;
  // 爆裂閃星 + 膨脹墨線衝擊波 + 卡通濃煙 + 飛散鐵片碎片 + 高速火星
  const available = Math.min(big ? Math.ceil(count * 0.65) : count, particleLimit() - particles.length);
  for (let i = 0; i < available; i++) {
    const a = rand(0, TAU);
    let fx = "dash";
    if (i === 0) fx = "burst";
    else if (big && i === 1) fx = "shock";
    else if (big && i <= 5) fx = "puff";
    else if (i <= (big ? 9 : 3)) fx = "debris";
    const sp = (fx === "burst" || fx === "shock") ? 0 : fx === "puff" ? rand(45, 110) * scale : fx === "debris" ? rand(95, 240) * scale : rand(150, 320) * scale;
    const life = fx === "burst" ? (big ? 0.30 : 0.18) : fx === "shock" ? 0.34 : fx === "puff" ? 0.48 : fx === "debris" ? rand(0.32, 0.50) : 0.25;
    const size = fx === "burst" ? Math.max(8 * scale, radius * (big ? 1.18 : 0.95))
      : fx === "shock" ? Math.max(22 * scale, radius * 1.9)
      : fx === "puff" ? Math.max(5 * scale, radius * 0.36)
      : fx === "debris" ? rand(3.2, big ? 6.2 : 4.8) * scale
      : rand(2.2, 3.8) * scale;
    particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, fx, angle: a,
      spin: fx === "debris" ? rand(-14, 14) : 0,
      life, max: life, size, color: fx === "dash" ? choice([color, "#ffe066", "#fff6cc"]) : color,
    });
  }
}
function thrustParticle() {
  if (particles.length >= particleLimit()) return;
  particles.push({
    x: player.x + rand(-3, 3) * scale, y: player.y + 12 * scale,
    vx: rand(-20, 20) * scale, vy: rand(120, 200) * scale,
    fx: "exhaust", life: 0.24, max: 0.24, size: rand(2, 3.8) * scale,
    color: choice(THRUST_COLORS), glow: true,
  });
  // 大角度側滾時從壓低翼尖飄出翼尖凝結尾流
  if (Math.abs(player.bank || 0) > 0.13 && Math.random() < 0.65 && particles.length < particleLimit()) {
    const side = player.bank > 0 ? 1 : -1;
    particles.push({
      x: player.x + side * 22 * scale, y: player.y + 8 * scale,
      vx: -player.bank * 40 * scale, vy: rand(130, 175) * scale,
      fx: "exhaust", life: 0.20, max: 0.20, size: rand(1.6, 2.6) * scale,
      color: "rgba(251, 240, 210, 0.72)",
    });
  }
}

// ---------- 輸入：觸控 ----------
const buttons = { pause: null, mute: null, bomb: null, drop: null, partner: null };
function layoutButtons() {
  const s = 44 * Math.max(1, scale * 0.9);
  const top = SAFE.top + 12;
  buttons.pause = { x: W - SAFE.right - 12 - s, y: top, w: s, h: s };
  buttons.mute = { x: W - SAFE.right - 12 - s * 2 - 10, y: top, w: s, h: s };
  const bs = 64 * Math.max(1, scale * 0.9);
  buttons.bomb = { x: SAFE.left + 18, y: H - SAFE.bottom - 18 - bs, w: bs, h: bs };
  buttons.partner = { x: SAFE.left + 18, y: buttons.bomb.y - bs - 12 * scale, w: bs, h: bs };
  // 炸彈、超載分置左右角，中央保留完整閃躲通道，避免左下形成半屏寬隱形牆。
  buttons.drop = { x: W - SAFE.right - 18 - bs, y: H - SAFE.bottom - 18 - bs, w: bs, h: bs };
}
function constrainPlayerToControls(prevX, prevY) {
  if (!player) return;
  const oldX = Number.isFinite(prevX) ? prevX : player.x;
  const oldY = Number.isFinite(prevY) ? prevY : player.y;
  player.x = clamp(player.x, player.r, W - player.r);
  player.y = clamp(player.y, player.r + SAFE.top, H - player.r - SAFE.bottom);

  if (G.state !== "playing" || !buttons.bomb || !buttons.drop) return;
  const pad = player.r + 7 * scale;
  // 每顆按鈕各自使用圓形安全區；進入時沿徑向推出，拖曳會自然滑過圓角，不再突然吸到矩形上緣。
  for (let pass = 0; pass < 2; pass++) {
    for (const r of [buttons.bomb, buttons.drop, buttons.partner]) {
      if (!r) continue;
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      const radius = Math.max(r.w, r.h) / 2 + pad;
      let dx = player.x - cx, dy = player.y - cy, d = Math.hypot(dx, dy);
      if (d >= radius) continue;
      if (d < 0.001) {
        dx = oldX - cx; dy = oldY - cy; d = Math.hypot(dx, dy);
        if (d < 0.001) { dx = 0; dy = -1; d = 1; }
      }
      player.x = cx + dx / d * radius;
      player.y = cy + dy / d * radius;
    }
    player.x = clamp(player.x, player.r, W - player.r);
    player.y = clamp(player.y, player.r + SAFE.top, H - player.r - SAFE.bottom);
  }
}
function inRect(px, py, r) { return r && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h; }

// 追蹤所有按著的觸點 (id -> 最後位置)；dragId 為目前操控戰機的那一根
const pointers = new Map();
let dragId = null;
const keys = Object.create(null);
let pausedFrom = "playing", orientationBlocked = Boolean(window.starfallOrientationBlocked);

function resetControls() {
  pointers.clear(); dragId = null;
  for (const key of Object.keys(keys)) delete keys[key];
}
function beginDrag(id, x, y) {
  // 落指只建立相對座標原點，任何位置都能起拖；抬起再落指也不會把飛機拉到拇指底下。
  pointers.set(id, { x, y });
  if (dragId === null) dragId = id;
  if (player) player.hasDragged = true;
}

function onDown(px, py, id) {
  if (orientationBlocked || document.hidden) return;
  if (G.state !== "paused") Sound.init();
  switch (G.state) {
    case "intro": return introTap(px, py);
    case "menu": return menuTap(px, py);
    case "story": return storyTap(px, py);
    case "cutscene": return cutsceneTap(px, py);
    case "shop": return shopTap(px, py);
    case "gameover":
      if (G.overTimer <= 0) {
        if (inRect(px, py, ui.shareBtn)) { uiTap(px, py, "confirm"); shareResult(); return; }
        if (inRect(px, py, ui.scoreEntryBtn)) { uiTap(px, py, "confirm"); prepareScoreEntry(); return; }
        if (inRect(px, py, ui.overMenuBtn)) { uiTap(px, py, "back"); G.state = "menu"; return; }
        if (inRect(px, py, ui.replayBtn)) {
          uiTap(px, py, "confirm");
          if (G.mode === "story") startStoryChapter(G.storyChapter, true);
          else startChallengeRun();
          return;
        }
        // 先攔結果頁按鈕，其餘空白處仍是主行為：立刻再玩同模式一局。
        uiTap(px, py, "confirm");
        if (G.mode === "story") startStoryChapter(G.storyChapter, true);
        else startChallengeRun();
      }
      return;
    case "leaderboard":
      uiTap(px, py, "back");
      G.state = "menu";
      return;
    case "achievements": return achWallTap(px, py);
    case "enterscore": return enterScoreTap(px, py);
    case "levelup": return draftTap(px, py);
    case "hangar": return hangarTap(px, py);
    case "paused":
      if (inRect(px, py, ui.pauseQuit)) { uiTap(px, py, "back"); quitToMenu(); return; }
      if (inRect(px, py, ui.pauseResume)) { uiTap(px, py, "confirm"); resumeGame(); return; }
      return;   // 轉回直向或解除鎖屏後，握持螢幕並不等於確認繼續。
    case "tutorial":
      if (tutorialTap(px, py)) return;          // 跳過鈕/慶祝結束消耗掉
      return beginDrag(id, px, py);
  }
  // playing：按鈕優先
  if (inRect(px, py, buttons.pause)) { uiTap(px, py, "tap"); pauseGame(); return; }
  if (inRect(px, py, buttons.mute)) { Sound.setMuted(!Sound.muted); uiTap(px, py, "tap"); return; }
  if (inRect(px, py, buttons.bomb)) { uiTap(px, py, "confirm"); useBomb(); return; }
  if (inRect(px, py, buttons.partner)) { uiTap(px, py, "confirm"); triggerPartnerSwitch(); return; }
  if (inRect(px, py, buttons.drop)) { uiTap(px, py, "confirm"); overloadCannon(); return; }
  beginDrag(id, px, py);
}

function hubNavTap(px, py) {
  if (inRect(px, py, ui.navShop)) { uiTap(px, py, "tab"); shopModal = null; G.state = "shop"; return true; }
  if (inRect(px, py, ui.navHangar)) { uiTap(px, py, "tab"); G.state = "hangar"; return true; }
  if (inRect(px, py, ui.navMenu)) { uiTap(px, py, "tab"); G.state = "menu"; return true; }
  if (inRect(px, py, ui.navStory)) { uiTap(px, py, "tab"); G.state = "story"; return true; }
  if (inRect(px, py, ui.navAch)) { uiTap(px, py, "tab"); G.state = "achievements"; return true; }
  if (inRect(px, py, ui.navPilot)) { uiTap(px, py, "confirm"); hangarTab = "pilots"; G.state = "hangar"; return true; }
  if (inRect(px, py, ui.navSound)) { Sound.setMuted(!Sound.muted); uiTap(px, py, "tap"); return true; }
  if (inRect(px, py, ui.navBoard)) { uiTap(px, py, "tap"); lastRank = -1; G.state = "leaderboard"; return true; }
  if (inRect(px, py, ui.navIntro)) { uiTap(px, py, "tap"); G.state = "intro"; G.introT = 0; Sound.introFanfare(); return true; }
  return false;
}

function menuTap(px, py) {
  if (hubNavTap(px, py)) return;
  if (inRect(px, py, ui.menuPatrol)) {
    if (Meta.claimPatrol()) {
      uiTap(px, py, "buy");
      texts.push({ x: px, y: py - 16 * scale, text: "巡邏領獎成功！", life: 1.2, max: 1.2, color: "#eab43d", vy: -24 });
    } else {
      uiTap(px, py, "error");
      texts.push({ x: px, y: py - 16 * scale, text: "巡邏補能中（1分鐘起領）", life: 1.0, max: 1.0, color: "#ff9ed0", vy: -20 });
    }
    return;
  }
  if (inRect(px, py, ui.menuIntro)) { uiTap(px, py, "tap"); G.state = "intro"; G.introT = 0; Sound.introFanfare(); return; }
  if (inRect(px, py, ui.menuApp)) { uiTap(px, py, "tap"); window.StarfallShell?.showGuide(); return; }
  if (inRect(px, py, ui.menuCounter)) { uiTap(px, py, "tap"); location.search = "?practice=counter"; return; }
  if (inRect(px, py, ui.menuTut)) { uiTap(px, py, "tap"); enterTutorial(true); return; }
  if (inRect(px, py, ui.menuStory)) { uiTap(px, py, "confirm"); G.state = "story"; return; }
  if (inRect(px, py, ui.menuChallenge) || inRect(px, py, ui.menuStart)) {
    uiTap(px, py, "confirm");
    if (!load("starfall_seen_tutorial", "")) enterTutorial(false);
    else startChallengeRun();
    return;
  }
}
function cycleLetter(i, dir) {
  const c = (nameSlots[i].charCodeAt(0) - 65 + dir + 26) % 26;
  nameSlots[i] = String.fromCharCode(65 + c);
}
function prepareScoreEntry() {
  if (!G.rankQualified) return;
  const last = load("starfall_lastname", "AAA");
  nameSlots = [last[0] || "A", last[1] || "A", last[2] || "A"];
  nameSlot = 0; lastRank = -1;
  G.state = "enterscore";
}
function confirmName() {
  const name = nameSlots.join("");
  store("starfall_lastname", name);
  lastRank = Board.add(name, G.score, G.wave);
  G.rankQualified = false;
  G.state = "leaderboard";
}
function enterScoreTap(px, py) {
  if (!ui.nameUp) return;
  for (let i = 0; i < 3; i++) {
    if (inRect(px, py, ui.nameUp[i])) { nameSlot = i; cycleLetter(i, 1); uiTap(px, py, "tap"); return; }
    if (inRect(px, py, ui.nameDown[i])) { nameSlot = i; cycleLetter(i, -1); uiTap(px, py, "tap"); return; }
    if (inRect(px, py, ui.nameSlotRect[i])) { nameSlot = i; uiTap(px, py, "tap"); return; }
  }
  if (inRect(px, py, ui.nameOK)) { uiTap(px, py, "confirm"); confirmName(); }
}
function onMove(px, py, id) {
  const p = pointers.get(id);
  if (!p) return;
  const dx = px - p.x, dy = py - p.y;       // 以相對位移移動，避免戰機被手指蓋住
  p.x = px; p.y = py;
  if (id !== dragId) return;   // 備用指只更新原點，交棒後不跳位；教學與戰鬥規則相同。
  if (G.state === "tutorial" && tut && player) {
    if (tut.lockMove) return;   // 示範中鎖住拖曳，讓玩家專心看
    tut.moved += Math.hypot(dx, dy);
    player.x = clamp(player.x + dx, player.r, W - player.r);
    player.y = clamp(player.y + dy, player.r + SAFE.top, H - player.r - SAFE.bottom);
    return;
  }
  if (G.state !== "playing") return;
  if (G.heroIntro && G.heroIntro.t < G.heroIntro.lock) return;
  const prevX = player.x, prevY = player.y;
  player.x += dx;
  player.y += dy;
  constrainPlayerToControls(prevX, prevY);
}
function onUp(id) {
  pointers.delete(id);
  // 操控的手指放開時，若還有別的手指按著，無縫交棒（從它的位置續接，不跳動）
  if (id === dragId) dragId = pointers.size ? pointers.keys().next().value : null;
}

canvas.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "mouse" && e.button !== 0) return;
  e.preventDefault();
  try { canvas.setPointerCapture(e.pointerId); } catch (err) {}   // 拖到畫面邊緣也不丟失
  onDown(e.clientX, e.clientY, e.pointerId);
}, { passive: false });
canvas.addEventListener("pointermove", (e) => { e.preventDefault(); onMove(e.clientX, e.clientY, e.pointerId); }, { passive: false });
canvas.addEventListener("pointerup", (e) => { onUp(e.pointerId); }, { passive: false });
canvas.addEventListener("pointercancel", (e) => { onUp(e.pointerId); }, { passive: false });
canvas.addEventListener("lostpointercapture", (e) => { onUp(e.pointerId); });

// ---------- 輸入：鍵盤 (桌機測試) ----------
window.addEventListener("keydown", (e) => {
  if (orientationBlocked || document.hidden || document.getElementById("app-guide")?.open
      || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey
      || e.target?.closest?.("button, input, textarea, select, a[href], [contenteditable=true]")) return;
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) e.preventDefault();
  if (e.repeat) return;  // 長按仍靠 keys 持續移動；不要重複投彈、切靜音或開關暫停。
  if (G.state === "paused") {
    if (["p", "escape", "enter", " "].includes(e.key.toLowerCase())) resumeGame();
    return;
  }
  keys[e.key.toLowerCase()] = true;
  Sound.init();

  // 排行榜輸入名字
  if (G.state === "enterscore") {
    const k = e.key;
    if (k === "Enter") confirmName();
    else if (k === "ArrowLeft" || k === "Backspace") nameSlot = (nameSlot + 2) % 3;
    else if (k === "ArrowRight") nameSlot = (nameSlot + 1) % 3;
    else if (k === "ArrowUp") cycleLetter(nameSlot, 1);
    else if (k === "ArrowDown") cycleLetter(nameSlot, -1);
    else if (/^[a-zA-Z]$/.test(k)) { nameSlots[nameSlot] = k.toUpperCase(); nameSlot = Math.min(2, nameSlot + 1); }
    return;
  }
  if (G.state === "intro") {
    if (e.key === "Escape" || e.key === "Enter" || e.key === " ") { uiTap(W / 2, H / 2, "confirm"); G.state = "menu"; }
    return;
  }
  if (G.state === "leaderboard") {
    if (e.key === "Escape" || e.key === "Enter" || e.key === " ") { uiTap(W / 2, H * 0.85, "back"); G.state = "menu"; }
    return;
  }
  if (G.state === "achievements") {
    if (e.key === "Escape") { uiTap(W / 2, H * 0.9, "back"); G.state = "menu"; }
    else if (e.key === "ArrowLeft") { achPage = Math.max(0, achPage - 1); uiTap(W * 0.3, H * 0.9, "tab"); }
    else if (e.key === "ArrowRight") { achPage++; uiTap(W * 0.7, H * 0.9, "tab"); }
    return;
  }
  if (G.state === "story") {
    if (e.key === "Escape") { uiTap(W / 2, H * 0.9, "back"); G.state = "menu"; }
    else if (e.key === "ArrowLeft") { storyPage = Math.max(0, storyPage - 1); uiTap(W * 0.3, H * 0.9, "tab"); }
    else if (e.key === "ArrowRight") { storyPage = Math.min(1, storyPage + 1); uiTap(W * 0.7, H * 0.9, "tab"); }
    return;
  }
  if (G.state === "shop") {
    if (e.key === "Escape") { if (shopModal) shopModal = null; else G.state = "menu"; uiTap(W / 2, H * 0.9, "back"); }
    return;
  }
  if (G.state === "cutscene") {
    if (e.key === "Escape" || e.key === "Enter" || e.key === " ") cutsceneTap(W * 0.5, H * 0.8);
    return;
  }
  if (G.state === "levelup") {
    if (e.key === "1") chooseCard(0); else if (e.key === "2") chooseCard(1); else if (e.key === "3") chooseCard(2);
    return;
  }
  if (G.state === "hangar") { if (e.key === "Escape") { uiTap(W / 2, H * 0.9, "back"); G.state = "menu"; } return; }
  if (G.state === "tutorial") { if (e.key === "Escape") { uiTap(W * 0.8, H * 0.1, "back"); endTutorial("skip"); } return; }

  if (e.key === " " || e.key === "Enter") {
    if (G.state === "menu") { uiTap(W / 2, H * 0.5, "confirm"); startChallengeRun(); }
    else if (G.state === "gameover" && G.overTimer <= 0) {
      uiTap(W / 2, H * 0.8, "confirm");
      if (G.mode === "story") startStoryChapter(G.storyChapter, true); else startChallengeRun();
    }
  }
  if (G.state === "gameover" && G.overTimer <= 0 && e.key.toLowerCase() === "l") prepareScoreEntry();
  if (e.key.toLowerCase() === "b") useBomb();
  if (e.key.toLowerCase() === "e") triggerPartnerSwitch();
  if (e.key.toLowerCase() === "c") overloadCannon();   // 超載光柱（桌機測試）
  if (e.key.toLowerCase() === "p" || e.key === "Escape") {
    if (G.state === "playing") pauseGame();
  }
  if (e.key.toLowerCase() === "m") Sound.setMuted(!Sound.muted);
});
window.addEventListener("keyup", (e) => { keys[e.key.toLowerCase()] = false; });

function interruptPlay() {
  if (G.state === "playing" || G.state === "tutorial") pauseGame();
  else { resetControls(); Sound.sleep(); }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) interruptPlay();
  else if (!orientationBlocked && G.state !== "paused") Sound.wake();
});
window.addEventListener("blur", interruptPlay);
window.addEventListener("pagehide", interruptPlay);
window.addEventListener("starfall:interrupt", interruptPlay);
window.addEventListener("starfall:orientation-block", (e) => {
  orientationBlocked = Boolean(e.detail?.blocked);
  if (orientationBlocked) interruptPlay();
});

// ---------- 狀態切換 ----------
function startGame(rookieOrOpts) {
  const opts = typeof rookieOrOpts === "object" && rookieOrOpts ? rookieOrOpts : { rookie: !!rookieOrOpts };
  resetControls();
  player = newPlayer(!!opts.rookie);
  bullets = []; ebullets = []; enemies = []; wingmen = []; powerups = []; particles = []; texts = [];
  techOrbs = []; airstrikes = []; crates = [];
  syncWingmen(true);
  const pilotIds = Object.keys(PILOT_PROFILES);
  G.partnerId = pilotIds[(pilotIds.indexOf(Meta.selected) + 1) % pilotIds.length];
  G.partnerCharge = 0.5; G.partnerActiveT = 0; G.partnerShotCd = 0;
  G.switchBannerT = 0; G.alertBannerT = 0; G.alertLabel = "";
  G.clearBannerT = 0; G.pinkStarTimer = 6.5;
  G.crateSpawnedThisWave = false; G.eliteAlertedThisWave = false;
  G.mode = opts.mode === "story" ? "story" : "challenge";
  G.storyChapter = opts.chapterId || G.storyChapter || 1;
  G.storyWave = 1;
  G.storyScene = null;
  G.storyHit = false;
  G.pendingStoryClear = false;
  G.state = "playing"; G.score = 0; G.newRecord = false;
  G.combo = 0; G.comboTimer = 0; G.bombs = Math.min(3, 1 + Meta.perkLevel("start_bomb")); G.bossNum = 0;
  G.shake = 0; G.flash = 0; G.hitStop = 0; G.banner = null; G.time = 0;
  G.maxCombo = 0; G.bombsUsed = 0; G.hitThisWave = false;
  G.draft = null; G.pendingDraft = false; G.draftDelay = 0; G.upgrades = 0; G.starsEarned = 0; G.pointsEarned = 0;
  G.draftRerolls = 0;
  G.runKills = 0; G.runBosses = 0; G.runFlawless = 0;
  G.miniDraftTaken = false; G.draftKind = "boss"; G.rankQualified = false;
  G.cancelCombo = 0; G.cancelTimer = 0; G.overdrive = 0; G.overdriveActive = false; G.beamT = 0;
  G.beatTick = false; G.prevPhase = 0;
  G.cancelFxCd = 0;
  G.cancelTotal = 0; G.maxCancelCombo = 0;
  G.pinkShotSeq = 0; G.pinkAbsorbed = 0; G.ultCutin = null;
  G.dryT = 0; G.warpT = 0; G.waveT = 0; G.earlyTempoSpawned = false;
  G.featuredSpawned = false; G.waveClearPending = false; G.rating = "";
  G.heroIntro = null;
  G.session++;
  mapLayerStage = -1; bgGrad = null; bgZone = -1;
  weatherStage = -1; weatherParticles.length = 0;
  terrainFlowStage = -1; terrainFlowParticles.length = 0;
  Meta.incStat("runs", 1);
  if (G.mode === "story") {
    Ach.unlock("story_start");
  } else {
    Meta.incStat("challengeRuns", 1);
    Ach.unlock("chal_start");
  }
  Ach.evaluate();
  Sound.init(); Sound.wake();
  startWave(1);
  if (opts.rookie) {
    texts.push({ x: W / 2, y: H * 0.29, text: "新手護盾已啟動", life: 2.1, max: 2.1, color: "#7af0ff", vy: -12 });
  }
}
function startStoryChapter(chId, skipCutscene) {
  const ch = STORY_CHAPTERS.find((c) => c.id === chId) || STORY_CHAPTERS[0];
  if (!ch || !Meta.storyUnlocked(ch.id)) return false;
  G.mode = "story";
  G.storyChapter = ch.id;
  if (skipCutscene || !ch.intro || !ch.intro.length) {
    startGame({ mode: "story", chapterId: ch.id });
    return true;
  }
  resetControls();
  G.storyScene = { chapterId: ch.id, phase: "intro", idx: 0, panelT: 0, starsEarned: 0, ptsEarned: 0, starBonus: 0, dustEarned: 0 };
  G.state = "cutscene";
  Sound.comicPanel?.();
  return true;
}
function startChallengeRun() {
  startGame({ mode: "challenge", rookie: false });
}
function openStoryVictory() {
  const ch = activeChapter();
  const maxLives = player ? player.maxLives : 3;
  const stars = !G.storyHit ? 3 : (player && player.lives >= Math.max(2, maxLives - 1) ? 2 : 1);
  const starBonus = stars === 3 ? 150 : stars === 2 ? 70 : 0;
  const ptsEarned = (ch.clearPoints || 350) + starBonus + Math.round(G.cancelTotal * 1.5);
  const dustEarned = (ch.clearStars || 80) + Math.round(stars * 25);
  G.pointsEarned = ptsEarned;
  G.starsEarned = dustEarned;
  G.bossActive = false;
  G.pendingStoryClear = false;
  Meta.addStars(dustEarned);
  Meta.addPoints(ptsEarned, "story");
  Meta.recordStoryClear(ch.id, stars, G.score);
  if (G.score > G.high) { G.high = G.score; G.newRecord = true; store("starfall_highscore", String(G.high)); }
  Ach.evaluate();
  resetControls();
  G.storyScene = {
    chapterId: ch.id, phase: "outro", idx: 0, panelT: 0,
    starsEarned: stars, ptsEarned, starBonus, dustEarned,
  };
  G.state = "cutscene";
  Sound.comicPanel?.();
}
function pauseGame() {
  if (G.state !== "playing" && G.state !== "tutorial") return;
  pausedFrom = G.state; G.state = "paused";
  ui.pauseResume = null; ui.pauseQuit = null;
  resetControls(); Sound.sleep();
}
function resumeGame() {
  if (G.state !== "paused" || orientationBlocked || document.hidden) return;
  player.fireBeat = null;
  resetControls(); G.state = pausedFrom; Sound.wake();
}
// 從遊戲中途離開回主選單（放棄這一局；下次 startGame 會重置一切）
function quitToMenu() {
  bullets = []; ebullets = []; enemies = []; wingmen = []; powerups = []; particles = []; texts = [];
  techOrbs = []; airstrikes = [];   // 清場，免殘留物畫到選單
  resetControls(); tut = null;
  G.state = "menu"; G.banner = null; G.bossActive = false; G.pendingDraft = false; G.pendingStoryClear = false;
  G.overdriveActive = false; G.overdrive = 0; G.cancelCombo = 0; G.cancelTimer = 0; G.warpT = 0; G.beamT = 0; G.heroIntro = null;
  Sound.wake();   // 暫停時 sleep 過；音樂本身由 syncMusicScene 依畫面決定（大廳靜音）
  if (counterDrill) window.dispatchEvent(new Event("starfall:drill-menu"));
}
window.addEventListener("starfall:drill-start", () => {
  if (counterDrill && (G.state === "menu" || G.state === "intro") && !window.starfallOrientationBlocked) startCounterDrill();
});
function gameOver() {
  resetControls();
  G.overTimer = 0.8;
  G.banner = null;   // 別讓波次/魔王橫幅蓋到結算/輸入名字畫面
  G.bossActive = false; G.pendingDraft = false; G.pendingStoryClear = false;
  G.overdriveActive = false; G.overdrive = 0; G.warpT = 0; G.beamT = 0; G.heroIntro = null;
  const rr = computeRating(); G.rating = rr.rating;   // 結算評級（總取消數為主）
  if (G.rating === "S" || G.rating === "SS") Ach.unlock("rating_s");
  if (G.rating === "SS") Ach.unlock("rating_ss");
  // 結算星塵幣與遊戲積分
  G.starsEarned = Math.floor((G.score / 180 + G.wave * 3) * (1 + 0.15 * Meta.perkLevel("star_gain")));
  G.pointsEarned = Math.max(15, Math.floor(G.score / 55 + G.cancelTotal * 1.4 + G.wave * 18 + G.runBosses * 60));
  Meta.addStars(G.starsEarned);
  Meta.addPoints(G.pointsEarned, G.mode === "story" ? "story" : "challenge");
  Meta.maxStat("maxScore", G.score);
  if (G.mode === "challenge") Meta.maxStat("maxWave", G.wave);
  Ach.evaluate();
  if (G.score > G.high) { G.high = G.score; G.newRecord = true; store("starfall_highscore", String(G.high)); }
  G.rankQualified = Board.qualifies(G.score);
  G.state = "gameover";
}

// ---------- 新手教學（首戰互動：教會「子彈消彈 → 疊連段 → 火力暴增」）----------
// 四步：移動 → 消彈 → 疊連段 → 親眼看火力隨連段變猛。
// 全程零死亡（靠 tutSoftCollision 的安全網，不用無敵以免關掉消彈判定）、
// 隨時可跳過、每個技能步都有逾時自動放行。
const TUT_STEPS = ["move", "cancel", "chain", "firepower"];
const TUT_COPY = {
  "move":       "任意空白處滑動就能移動，不用按住戰機。電腦可用方向鍵。",
  "cancel":     "你的子彈能『消掉』敵彈——把船移到彈道上試試",
  "chain":      "連續消彈 → 疊出連段！",
  "firepower":  "連段越高，火力越猛 🔥 擊碎它！",
};

function enterTutorial(fromMenu) {
  player = newPlayer();
  player.invuln = 0;
  bullets = []; ebullets = []; enemies = []; wingmen = []; powerups = []; particles = []; texts = [];
  techOrbs = []; airstrikes = []; crates = [];
  syncWingmen(true);
  const pilotIds = Object.keys(PILOT_PROFILES);
  G.partnerId = pilotIds[(pilotIds.indexOf(Meta.selected) + 1) % pilotIds.length];
  G.partnerCharge = 0.5; G.partnerActiveT = 0; G.partnerShotCd = 0;
  G.switchBannerT = 0; G.alertBannerT = 0; G.alertLabel = "";
  G.clearBannerT = 0; G.pinkStarTimer = 6.5;
  G.crateSpawnedThisWave = false; G.eliteAlertedThisWave = false;
  resetControls();
  G.state = "tutorial";
  G.cancelCombo = 0; G.cancelTimer = 0; G.overdrive = 0; G.overdriveActive = false; G.beamT = 0;
  G.combo = 0; G.comboTimer = 0; G.bossActive = false; G.prevPhase = 0;
  G.cancelTotal = 0; G.cancelFxCd = 0;
  tut = {
    step: 0, t: 0, doneT: 0, moved: 0, cancels: 0, attempts: 0, spawnT: 0.8,
    fromMenu: !!fromMenu, skipGlow: 2.0, msg: "", msgT: 0,
    tank: null, celebrated: false,
    // 「消彈」步的子階段：先自動示範(demo)一次消彈長什麼樣，再換玩家練習(practice)
    phase: "practice", demoT: 0, freezeT: 0, demoBaseline: null, reDemo: false, lockMove: false,
  };
  Sound.init(); Sound.wake();
}

function endTutorial(reason) {
  store("starfall_seen_tutorial", "1");   // 只在結束（完成或跳過）時寫，中途被中斷下次仍會再邀請
  const fromMenu = tut ? tut.fromMenu : false;
  resetControls();
  tut = null;
  G.cancelCombo = 0; G.cancelTimer = 0; G.overdrive = 0; G.overdriveActive = false; G.beamT = 0;
  if (fromMenu) {
    ebullets = []; enemies = []; wingmen = []; particles = []; texts = [];
    G.state = "menu";
  } else {
    startGame(true);   // 首戰（含中途跳過）附一層新手護盾；之後重玩恢復正式配置
    if (reason === "skip") texts.push({ x: W / 2, y: H * 0.30, text: "隨時可從選單重看教學", life: 2.4, max: 2.4, color: "#9aa3d0", vy: -12 });
  }
}

function advanceTut() {
  if (tut.step >= TUT_STEPS.length - 1) return;   // firepower 由 tutFinish/endTutorial 收尾
  tut.step++;
  tut.t = 0; tut.doneT = 0; tut.attempts = 0;
  tut.moved = 0; tut.cancels = 0;
  tut.spawnT = 0.5; tut.msg = ""; tut.msgT = 0; player.fireBeat = null;
  // 進「消彈」步先跑一次自動示範；其餘步直接練習
  tut.phase = (TUT_STEPS[tut.step] === "cancel") ? "demo" : "practice";
  tut.demoT = 0; tut.freezeT = 0; tut.demoBaseline = null; tut.reDemo = false; tut.lockMove = false;
  ebullets = [];   // 每步從乾淨場面開始
}

function tutTooClose() {
  if (G.cancelFxCd > 0) return;
  G.cancelFxCd = 0.2;
  texts.push({ x: player.x, y: player.y - 30 * scale, text: "太近了！別碰到中心", life: 0.6, max: 0.6, color: "#ff8f9c", vy: -40 });
  Haptics.buzz(3);
}

function tutFinish() {
  if (tut.celebrated) return;
  tut.celebrated = true; tut.doneT = 0;
  const e = tut.tank;
  explode(e.x, e.y, "#ffd34d", 30, e.r);
  G.shake = 14; G.flash = 0.6; G.flashColor = "255,210,90";
  texts.push({ x: W / 2, y: H * 0.42, text: "火力來自連段！", life: 1.6, max: 1.6, color: "#ffd34d", vy: -24 });
  Sound.explosion(true); Sound.cancel(); Haptics.buzz(7);
  compact(enemies, (en) => en !== tut.tank);   // 移除靶，避免殘留繪製
  tut.tank = null;   // 斷開參照，慶祝期間別再讀寫已移除的死靶（審查 MEDIUM）
}

function updateTutorial(dt) {
  if (!tut) return;
  tut.t += dt;
  if (tut.skipGlow > 0) tut.skipGlow = Math.max(0, tut.skipGlow - dt);
  if (tut.msgT > 0) tut.msgT -= dt;
  if (G.cancelFxCd > 0) G.cancelFxCd -= dt;
  // 進入最後火力示範的前 1.5 秒先保留剛疊好的連段，確保玩家看見完整因果；之後恢復正式衰退規則。
  const holdFirepowerCombo = TUT_STEPS[tut.step] === "firepower" && tut.t < 1.5;
  if (!holdFirepowerCombo && G.cancelTimer > 0) { G.cancelTimer -= dt; if (G.cancelTimer <= 0) G.cancelCombo = 0; }

  // 鍵盤移動（桌機測試；手機用拖曳走 onMove）
  const sp = 560 * scale * dt; let kdx = 0, kdy = 0;
  if (keys["arrowleft"] || keys["a"]) kdx -= sp;
  if (keys["arrowright"] || keys["d"]) kdx += sp;
  if (keys["arrowup"] || keys["w"]) kdy -= sp;
  if (keys["arrowdown"] || keys["s"]) kdy += sp;
  if (!tut.lockMove && (kdx || kdy)) {
    player.x = clamp(player.x + kdx, player.r, W - player.r);
    player.y = clamp(player.y + kdy, player.r + SAFE.top, H - player.r - SAFE.bottom);
    tut.moved += Math.hypot(kdx, kdy);
  }
  updateWingmen(dt);
  if (player.invuln > 0) player.invuln = 0;   // 保險：教學全程不吃無敵（與消彈判定無關，純粹保守）

  const bi = Sound.beatInfo();
  const id = TUT_STEPS[tut.step];

  // 敵彈移動（沿用正式遊戲積分）＋出界/被刪清除
  const tutBulletN = ebullets.length;
  for (let i = 0; i < tutBulletN; i++) updateEnemyBullet(ebullets[i], dt);
  // 教學敵彈以縮放後的負座標生成；清理邊界也要同步縮放，否則寬畫面會在進場前就把子彈刪掉。
  compact(ebullets, (b) => !b.dead && b.y > -60 * scale && b.y < H + 40 * scale && b.x > -40 * scale && b.x < W + 40 * scale);

  if (id !== "move") {
    // 自動開火（沿用正式遊戲節奏開火路徑；子彈 dmg 由 cancelDmg() 真實決定）
    // Stage the demonstration before firing: a bullet already above the top edge
    // must not cancel the incoming example before the player can see its descent.
    const demoReady = id !== "cancel" || tut.phase !== "demo" ||
      ebullets.some(b => b.y >= Math.min(H * .24, SAFE.top + 82 * scale));
    if (demoReady) updateWeaponRhythm(bi, dt);
    // 玩家子彈移動（教學不走正式 update()，這裡自理）
    for (const b of bullets) { b.x += b.vx * dt; b.y += b.vy * dt; if (b.life != null) b.life -= dt; }
    compact(bullets, (b) => b.x > -30 && b.x < W + 30 && b.y > -60 && b.y < H + 30 && (b.life == null || b.life > 0));
    // 消彈判定（與正式遊戲共用同一段邏輯）＋安全網（太近仍不致死）
    resolveBulletCancels();
    tutSoftCollision();
  }

  if (id === "move") tutStepMove(dt);
  else if (id === "cancel") tutStepCancel(dt);
  else if (id === "chain") tutStepChain(dt);
  else if (id === "firepower") tutStepFirepower(dt);

  thrustParticle();
}

// 教學安全網：敵彈進了玩家真實命中半徑就直接消滅＋柔性提示，永不致死（嚴格鎖 tutorial，不外洩到正式遊戲）
function tutSoftCollision() {
  const hitR = player.r * 0.7;
  for (const b of ebullets) {
    if (circleHit(b, { x: player.x, y: player.y, r: hitR })) { b.dead = true; tutTooClose(); }
  }
}

function tutStepMove(dt) {
  if (tut.moved > 60 * scale) { tut.doneT += dt; if (tut.doneT > 0.3) advanceTut(); return; }
  if (tut.t > 6) { tut.msg = "沒關係，先繼續下一步 →"; tut.msgT = 0.5; if (tut.t > 6.9) advanceTut(); }
}

// 「消彈」步：先自動示範一次(demo)，再換玩家練習(practice)；卡關會「再示範一次」而不是硬推過去
function tutStepCancel(dt) {
  if (tut.phase === "demo") { tutCancelDemo(dt); return; }
  tut.lockMove = false;
  tut.spawnT -= dt;
  const slow = tut.t > 8;
  if (tut.spawnT <= 0 && ebullets.length === 0) {
    // 偏移玩家 x 一小段，逼玩家移動把船（＝火線）對上彈道，複製示範看到的「消彈」
    const off = choice([-1, 1]) * rand(30, 70) * scale;
    const sx = clamp(player.x + off, 30 * scale, W - 30 * scale);
    enemyShoot(sx, -40 * scale, Math.PI / 2, (slow ? 90 : 120) * scale);   // scale=2 下約 4.4s/3.3s 越過螢幕
    tut.spawnT = 1.3;
  }
  if (tut.cancels >= 2) { advanceTut(); return; }
  // 卡關 re-teach：練習 10 秒還沒消到一次 → 再自動示範一次（只再示範一次）
  if (!tut.reDemo && tut.t > 10 && tut.cancels === 0) {
    tut.reDemo = true; tut.phase = "demo"; tut.demoT = 0; tut.freezeT = 0; tut.demoBaseline = null;
    ebullets = []; bullets = [];
    return;
  }
  if (tut.t > 20) { tut.msg = "沒關係，實戰再慢慢體會 →"; tut.msgT = 0.6; advanceTut(); }
}

// 自動示範：把戰機擺中央、鎖住拖曳，讓一顆慢彈直接落在船的火線正上方，被自動開火消掉的瞬間凍結＋大標籤
function tutCancelDemo(dt) {
  tut.lockMove = true;
  if (tut.demoBaseline == null) tut.demoBaseline = G.cancelTotal;
  if (tut.freezeT > 0) {   // 消彈瞬間：凍結、秀「子彈消掉了」
    tut.msg = "看！你的子彈把敵彈消掉了 ✕"; tut.msgT = 0.3;
    tut.freezeT -= dt;
    if (tut.freezeT <= 0) {   // 示範結束 → 換玩家練習
      tut.phase = "practice"; tut.lockMove = false; tut.demoBaseline = null;
      tut.t = 0; tut.cancels = 0; tut.spawnT = 0.5;
      tut.msg = "換你試 → 把船移到彈道上"; tut.msgT = 2.6;
    }
    return;
  }
  tut.msg = "示範：你的子彈會自動消掉擋路的敵彈"; tut.msgT = 0.3;
  player.x = W / 2;
  player.bank = 0; player.bankSpeed = 0; player.bankSampleX = player.x;
  tut.demoT += dt;
  if (ebullets.length === 0 && tut.demoT > 0.3) {
    enemyShoot(player.x, -30 * scale, Math.PI / 2, 65 * scale);   // 慢速、直接落在船的火線正上方
    tut.demoT = 0;
  }
  if (G.cancelTotal > tut.demoBaseline) {   // 剛被 resolveBulletCancels() 消掉 → 觸發凍結
    tut.freezeT = 1.3;
  }
}

function tutStepChain(dt) {
  tut.spawnT -= dt;   // 較密的慢速彈場，讓玩家連續消彈疊連段
  if (tut.spawnT <= 0 && ebullets.length < 5) {
    const off = choice([-1, 1]) * rand(40, 100) * scale;
    enemyShoot(clamp(player.x + off, 30 * scale, W - 30 * scale), -40 * scale, Math.PI / 2, 110 * scale);
    tut.spawnT = 0.85;
  }
  if (G.cancelCombo >= 3) { advanceTut(); return; }
  if (tut.t > 16) { tut.msg = "差一點！實戰再多練 →"; tut.msgT = 0.5; advanceTut(); }
}

function tutStepFirepower(dt) {
  if (tut.celebrated) {   // 靶已爆＝慶祝收尾：只倒數 hold，不再生靶（tut.tank 已在 tutFinish 斷開）
    tut.doneT += dt;
    if (tut.doneT > 1.4) endTutorial("finish");
    return;
  }
  if (!tut.tank) {   // 生一隻靜止練習靶（HP 依當前 cancelDmg 調成約 7 發可爆）
    spawnEnemy("tank");
    const e = enemies[enemies.length - 1];
    e.tut = true; e.x = W / 2; e.y = 66 * scale; e.speed = 0; e.vx = 0;
    e.hp = e.maxhp = Math.max(6, Math.round(cancelDmg() * 7));
    tut.tank = e;
  }
  // 保持輕度供彈，讓玩家能維持/補回連段、火力讀數持續有意義
  tut.spawnT -= dt;
  if (tut.spawnT <= 0 && ebullets.length < 3) {
    const off = choice([-1, 1]) * rand(50, 100) * scale;
    enemyShoot(clamp(player.x + off, 30 * scale, W - 30 * scale), -40 * scale, Math.PI / 2, 110 * scale);
    tut.spawnT = 1.1;
  }
  // 子彈 vs 靶（手動；不走 collisions() 以免觸發敵彈vs玩家/敵撞玩家/onEnemyDeath 連鎖）
  const e = tut.tank;
  if (e && !e.dead) {
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      if (!playerShotHitsEnemy(b, e)) continue;
      if (b.pierce > 0) {
        if (!b.hits) b.hits = new Set();
        if (b.hits.has(e)) continue;
        b.hits.add(e); b.pierce--;
      } else { bullets.splice(i, 1); }
      const oldHp = e.hp;
      e.hp -= b.dmg; markHullHit(e, oldHp); explode(b.x, b.y, "#cdefff", 3, 6 * scale);
      if (e.hp <= 0) { e.dead = true; stampDefeat(e); tutFinish(); break; }
    }
  }
  if (e && e.flash > 0) e.flash -= dt;
  // 逾時保險：真傷仍是主路徑，此僅最後一擊（絕非主要機制）
  if (tut.t > 12 && e && !e.dead) { e.hp = 0; e.dead = true; tutFinish(); }
}

function tutorialTap(px, py) {
  if (inRect(px, py, ui.tutSkip)) { uiTap(px, py, "back"); endTutorial("skip"); return true; }
  if (tut && tut.celebrated) { uiTap(px, py, "confirm"); endTutorial("finish"); return true; }   // 慶祝畫面點擊提前結束
  return false;   // 未消耗 → onDown 交給拖曳
}

function drawTutorial() {
  if (!tut) return;
  const id = TUT_STEPS[tut.step], stepNames = ["移動", "消彈", "連段", "火力"];
  const u = Math.min(1.25, (W - SAFE.left - SAFE.right) / 350, (H - SAFE.top - SAFE.bottom) / 480);
  const cx = (W + SAFE.left - SAFE.right) / 2;
  ctx.save();
  if (id === "move" && tut.moved <= 60 * scale) {
    const wiggle = (3 + 2 * Math.sin(tut.t * 6)) * scale;
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const side of [-1, 1]) {
      const x = player.x + side * (30 * scale + wiggle), y = player.y;
      ctx.beginPath(); ctx.moveTo(x - side * 6 * scale, y - 5 * scale);
      ctx.lineTo(x, y); ctx.lineTo(x - side * 6 * scale, y + 5 * scale);
      ctx.strokeStyle = INK; ctx.lineWidth = 5 * scale; ctx.stroke();
      ctx.strokeStyle = PAPER; ctx.lineWidth = 2.5 * scale; ctx.stroke();
    }
  }
  if (id === "cancel" && tut.phase === "practice" && ebullets.length) {
    const b = ebullets.reduce((best, cur) => cur.y > best.y ? cur : best);
    ctx.save();
    ctx.globalAlpha = 0.74; ctx.strokeStyle = "#ff8393"; ctx.lineWidth = 1.6 * scale;
    ctx.setLineDash([4 * scale, 7 * scale]);
    ctx.beginPath(); ctx.moveTo(b.x, b.y + b.r); ctx.lineTo(b.x, player.y - 14 * scale); ctx.stroke();
    ctx.setLineDash([]); ctx.strokeStyle = PAPER; ctx.lineWidth = 2 * scale;
    ctx.beginPath(); ctx.arc(b.x, player.y, 9 * scale, 0, TAU); ctx.stroke(); ctx.restore();
  }

  const skipW = 73 * u, skipH = Math.max(44, 37 * u);
  ui.tutSkip = { x: W - SAFE.right - skipW - 10 * u, y: SAFE.top + 9 * u, w: skipW, h: skipH };
  const skip = ui.tutSkip;
  inkPanel(skip.x, skip.y, skip.w, skip.h, PAPER, 7 * u, 2);
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = INK;
  ctx.font = "800 " + 14 * u + "px " + FONT_UI;
  ctx.fillText("跳過 ›", skip.x + skip.w / 2, skip.y + skip.h / 2);

  // Leave the practice target at the top and the player's starting position above the caption clear.
  const width = Math.min(W - SAFE.left - SAFE.right - 20 * u, 496 * u), left = cx - width / 2;
  const gutter = 13 * u, maxCopyWidth = width - gutter * 2;
  const copy = (tut.msgT > 0 && tut.msg) ? tut.msg : TUT_COPY[id];
  ctx.font = "800 " + 15 * u + "px " + FONT_UI;
  const lines = [];
  let line = "";
  for (const char of copy) {
    if (line && ctx.measureText(line + char).width > maxCopyWidth) { lines.push(line); line = ""; }
    line += char;
  }
  if (line) lines.push(line);
  const height = (39 + lines.length * 18) * u;
  const footer = H - SAFE.bottom - 10 * u - height;
  // When dragged across the caption, move it into the clear band below the practice target.
  const top = player.y + player.r > footer - 4 * u
    ? Math.max(skip.y + skip.h + 8 * u, id === "firepower" ? 124 * scale : 0)
    : footer;
  inkPanel(left, top, width, height, PAPER, 8 * u, 3 * u, true);
  ctx.textAlign = "left"; ctx.fillStyle = INK; ctx.font = "900 " + 12 * u + "px " + FONT_DISPLAY;
  ctx.fillText("飛行教學  " + (tut.step + 1) + " / " + TUT_STEPS.length + "　" + stepNames[tut.step],
    left + gutter, top + 14 * u);
  if (id === "chain" || id === "firepower") {
    ctx.textAlign = "right"; ctx.fillStyle = "#35665d";
    ctx.fillText("連段 " + G.cancelCombo + "　火力 ×" + formatMult(cancelMult()),
      left + width - gutter, top + 14 * u, width * 0.45);
  }
  ctx.fillStyle = INK; ctx.textAlign = "left"; ctx.font = "800 " + 15 * u + "px " + FONT_UI;
  lines.forEach((text, i) => ctx.fillText(text, left + gutter, top + (37 + i * 18) * u));
  ctx.restore();
}

// ── 《發條特攻隊》超武配件系統（特斯拉電球、迴轉星球、追蹤煙花、彈射電球、精準空襲）──────
function updateSuperTech(dt) {
  if (!player || G.state !== "playing") return;
  const tech = player.tech;
  const tt = player.techTimers;
  if (!tech || !tt) return;
  const introLocked = Boolean(G.heroIntro && G.heroIntro.t < G.heroIntro.lock);

  // 1. 迴轉星球 / 雙軌流星環 (Orbit + ★EVO 清彈)
  if (tech.orbit > 0) {
    const lv = tech.orbit;
    const count = lv === 1 ? 2 : lv === 2 ? 3 : 4;
    const spd = lv === 1 ? 3.2 : lv === 2 ? 4.1 : 5.0;
    const rad = (52 + (lv >= 3 ? 10 : 0)) * scale;
    const hitR = (lv >= 3 ? 13 : 10) * scale;
    const orbDmg = Math.max(2.2, cancelDmg() * (lv === 1 ? 1.05 : lv === 2 ? 1.45 : 1.95));
    player.orbitAngle = (player.orbitAngle + spd * dt) % TAU;
    for (let i = 0; i < count; i++) {
      const a = player.orbitAngle + (i / count) * TAU;
      const ox = player.x + Math.cos(a) * rad, oy = player.y + Math.sin(a) * rad;
      for (let j = enemies.length - 1; j >= 0; j--) {
        const e = enemies[j];
        if (e.dead) continue;
        if ((e.orbitCd || 0) > G.time) continue;
        if (Math.hypot(e.x - ox, e.y - oy) <= e.r + hitR) {
          e.orbitCd = G.time + 0.18;
          damageEnemy(e, orbDmg);
          explode(ox, oy, "#ffd34d", 4, 12 * scale);
        }
      }
      if (lv >= 3) {
        for (let k = ebullets.length - 1; k >= 0; k--) {
          const eb = ebullets[k];
          if (eb.dead || eb.kind === "crimsonKey" || eb.kind === "shieldKey") continue;
          if (Math.hypot(eb.x - ox, eb.y - oy) <= eb.r + hitR * 1.15) {
            eb.dead = true;
            explode(eb.x, eb.y, "#ffd34d", 3, 10 * scale);
          }
        }
      }
    }
  }

  if (!introLocked) {
    // 2. 特斯拉電球 (緩速貫穿＋連鎖閃電)
    if (tech.tesla > 0) {
      tt.tesla -= dt;
      if (tt.tesla <= 0) {
        const lv = tech.tesla;
        tt.tesla = lv === 1 ? 2.1 : lv === 2 ? 1.75 : 1.4;
        const shots = lv >= 2 ? [-20, 20] : [0];
        for (const ox of shots) {
          techOrbs.push({
            kind: "tesla", x: player.x + ox * scale, y: player.y - 24 * scale,
            vx: ox * 1.1 * scale, vy: (lv >= 3 ? -105 : -125) * scale,
            r: (lv >= 3 ? 13.5 : 10.5) * scale, life: lv >= 3 ? 4.4 : 3.6, maxLife: lv >= 3 ? 4.4 : 3.6,
            zapCd: 0.04, lv, zapLinks: [],
          });
        }
      }
    }

    // 3. 追蹤煙花 / 滿天星煙花齊射
    if (tech.fireworks > 0) {
      tt.fireworks -= dt;
      if (tt.fireworks <= 0) {
        const lv = tech.fireworks;
        tt.fireworks = lv === 1 ? 2.2 : lv === 2 ? 1.85 : 1.5;
        const n = lv === 1 ? 2 : lv === 2 ? 3 : 5;
        const dmg = Math.max(2.2, cancelDmg() * (lv === 1 ? 1.15 : lv === 2 ? 1.45 : 1.75));
        for (let i = 0; i < n; i++) {
          const spread = (i - (n - 1) / 2) * 0.24;
          const a = -Math.PI / 2 + spread;
          spawnBullet(player.x, player.y - 16 * scale, Math.cos(a) * 470 * scale, Math.sin(a) * 470 * scale, {
            hom: true, firework: true, life: 2.7, r: (lv >= 3 ? 7.2 : 6.0) * scale,
            dmg, pierce: 0, tint: i % 2 ? "#ff7cb8" : "#ffd34d",
          });
        }
      }
    }

    // 4. 彈射電球 / 連鎖彈球發射器
    if (tech.bouncer > 0) {
      tt.bouncer -= dt;
      if (tt.bouncer <= 0) {
        const lv = tech.bouncer;
        tt.bouncer = lv === 1 ? 1.85 : lv === 2 ? 1.55 : 1.25;
        const sides = lv >= 3 ? [-0.30, 0.30] : [(Math.random() < 0.5 ? -1 : 1) * 0.22];
        const spd = (lv === 1 ? 470 : lv === 2 ? 560 : 650) * scale;
        for (const aOff of sides) {
          const a = -Math.PI / 2 + aOff;
          techOrbs.push({
            kind: "bouncer", x: player.x, y: player.y - 22 * scale,
            vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            r: (lv >= 3 ? 9.5 : 8.0) * scale, life: 4.5, maxLife: 4.5,
            bouncesLeft: lv === 1 ? 2 : lv === 2 ? 4 : 6,
            lv, lastHit: null,
          });
        }
      }
    }

    // 5. 精準空襲 / 毀滅者地毯轟炸
    if (tech.airstrike > 0) {
      tt.airstrike -= dt;
      if (tt.airstrike <= 0 && enemies.length > 0) {
        const lv = tech.airstrike;
        tt.airstrike = lv === 1 ? 2.7 : lv === 2 ? 2.15 : 1.85;
        let tgt = enemies.find((e) => !e.dead && e.type === "boss");
        if (!tgt) {
          for (const e of enemies) {
            if (!e.dead && (!tgt || e.hp > tgt.hp)) tgt = e;
          }
        }
        if (tgt) {
          const salvos = lv >= 3 ? 3 : 1;
          for (let sIdx = 0; sIdx < salvos; sIdx++) {
            const ox = sIdx === 0 ? 0 : (sIdx === 1 ? -46 : 46) * scale;
            const oy = sIdx === 0 ? 0 : -20 * scale;
            airstrikes.push({
              x: clamp(tgt.x + ox, 32 * scale, W - 32 * scale),
              y: clamp(tgt.y + oy, SAFE.top + 48 * scale, H - SAFE.bottom - 60 * scale),
              t: -sIdx * 0.16, dur: 0.62,
              rad: (lv === 1 ? 66 : lv === 2 ? 78 : 88) * scale,
              dmg: Math.max(6, cancelDmg() * (lv === 1 ? 3.2 : lv === 2 ? 4.2 : 4.6)),
            });
          }
        }
      }
    }
  }

  // 更新場上的特斯拉／彈射電球
  for (let i = techOrbs.length - 1; i >= 0; i--) {
    const o = techOrbs[i];
    o.x += o.vx * dt; o.y += o.vy * dt; o.life -= dt;
    if (o.kind === "tesla") {
      o.zapCd -= dt;
      o.zapLinks = [];
      if (o.zapCd <= 0) {
        o.zapCd = o.lv >= 3 ? 0.17 : 0.24;
        const zapRange = (o.lv === 1 ? 128 : o.lv === 2 ? 156 : 184) * scale;
        const maxZaps = o.lv >= 3 ? 3 : 2;
        const zapDmg = Math.max(1.8, cancelDmg() * (o.lv === 1 ? 0.85 : o.lv === 2 ? 1.15 : 1.5));
        let zapped = 0;
        for (const e of enemies) {
          if (e.dead || zapped >= maxZaps) continue;
          if (Math.hypot(e.x - o.x, e.y - o.y) <= zapRange + e.r) {
            damageEnemy(e, zapDmg);
            o.zapLinks.push({ x: e.x, y: e.y });
            zapped++;
          }
        }
        if (zapped > 0) Sound.teslaZap?.();
      }
      if (o.life <= 0 || o.y < -60) techOrbs.splice(i, 1);
    } else if (o.kind === "bouncer") {
      // 螢幕四邊反彈
      if ((o.x < 12 * scale && o.vx < 0) || (o.x > W - 12 * scale && o.vx > 0)) {
        if (o.bouncesLeft > 0) { o.vx *= -1; o.bouncesLeft--; }
      }
      if ((o.y < SAFE.top + 12 * scale && o.vy < 0) || (o.y > H - SAFE.bottom - 12 * scale && o.vy > 0)) {
        if (o.bouncesLeft > 0) { o.vy *= -1; o.bouncesLeft--; }
      }
      for (const e of enemies) {
        if (e.dead || e === o.lastHit) continue;
        if (Math.hypot(e.x - o.x, e.y - o.y) <= e.r + o.r) {
          o.lastHit = e;
          const bDmg = Math.max(2.5, cancelDmg() * (o.lv === 1 ? 1.45 : o.lv === 2 ? 1.85 : 2.35));
          damageEnemy(e, bDmg);
          explode(o.x, o.y, "#7effb2", 5, 14 * scale);
          if (o.bouncesLeft > 0) {
            o.bouncesLeft--;
            let nextT = null, bestD = 1e9;
            for (const c of enemies) {
              if (c.dead || c === e) continue;
              const d = Math.hypot(c.x - o.x, c.y - o.y);
              if (d < bestD) { bestD = d; nextT = c; }
            }
            const spd = Math.hypot(o.vx, o.vy) || 520 * scale;
            if (nextT) {
              const a = Math.atan2(nextT.y - o.y, nextT.x - o.x);
              o.vx = Math.cos(a) * spd; o.vy = Math.sin(a) * spd;
            } else {
              o.vy = -Math.abs(o.vy);
              o.vx = (o.vx >= 0 ? -1 : 1) * Math.max(Math.abs(o.vx), 180 * scale);
            }
          } else {
            o.life = 0;
          }
          break;
        }
      }
      if (o.life <= 0 || o.x < -50 || o.x > W + 50 || o.y < -50 || o.y > H + 50) techOrbs.splice(i, 1);
    }
  }

  // 更新空襲轟炸倒數與爆炸
  for (let i = airstrikes.length - 1; i >= 0; i--) {
    const as = airstrikes[i];
    as.t += dt;
    if (as.t >= as.dur) {
      for (const e of enemies) {
        if (!e.dead && Math.hypot(e.x - as.x, e.y - as.y) <= as.rad + e.r) {
          damageEnemy(e, as.dmg);
        }
      }
      for (let c = crates.length - 1; c >= 0; c--) {
        if (Math.hypot(crates[c].x - as.x, crates[c].y - as.y) <= as.rad + crates[c].r) {
          damageCrate(crates[c], as.dmg);
        }
      }
      explode(as.x, as.y, "#ff7854", 18, as.rad * 0.65);
      if (particles.length < particleLimit()) {
        particles.push({ fx: "shock", x: as.x, y: as.y, vx: 0, vy: 0, life: 0.36, max: 0.36, size: as.rad * 1.45, color: "#ff7854" });
      }
      texts.push({ x: as.x, y: as.y - 16 * scale, text: "BOOM!", comic: true, life: 0.52, max: 0.52, color: "#ffaa44", vy: -32 });
      G.shake = Math.max(G.shake, 7.5);
      Sound.airstrikeBoom?.();
      airstrikes.splice(i, 1);
    }
  }
}

function drawSuperTech() {
  if (!player) return;
  ctx.save();
  // 1. 迴轉星球 / 流星環
  if (player.tech && player.tech.orbit > 0) {
    const lv = player.tech.orbit;
    const count = lv === 1 ? 2 : lv === 2 ? 3 : 4;
    const rad = (52 + (lv >= 3 ? 10 : 0)) * scale;
    const pr = (lv >= 3 ? 10.5 : 8.2) * scale;
    ctx.strokeStyle = lv >= 3 ? "rgba(255, 211, 77, 0.35)" : "rgba(255, 211, 77, 0.18)";
    ctx.lineWidth = (lv >= 3 ? 1.8 : 1.1) * scale;
    ctx.setLineDash([6 * scale, 8 * scale]);
    ctx.beginPath(); ctx.arc(player.x, player.y, rad, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < count; i++) {
      const a = player.orbitAngle + (i / count) * TAU;
      const ox = player.x + Math.cos(a) * rad, oy = player.y + Math.sin(a) * rad;
      ctx.beginPath(); ctx.arc(ox, oy, pr, 0, TAU);
      ctx.fillStyle = lv >= 3 ? "#ffe066" : "#f4b942";
      ctx.fill();
      ctx.lineWidth = 1.8 * scale; ctx.strokeStyle = FX_INK; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(ox, oy, pr * 1.55, pr * 0.42, a + 0.5, 0, TAU);
      ctx.strokeStyle = lv >= 3 ? "#fff4c7" : "#ffd34d"; ctx.lineWidth = 1.4 * scale; ctx.stroke();
      pip(ox - pr * 0.25, oy - pr * 0.25, pr * 0.26, FX_PAPER);
    }
  }

  // 2. 特斯拉電球與彈射電球
  for (const o of techOrbs) {
    if (o.kind === "tesla") {
      if (o.zapLinks && o.zapLinks.length) {
        ctx.strokeStyle = "#9bf2ff";
        ctx.lineWidth = (o.lv >= 3 ? 3.2 : 2.2) * scale;
        for (const tgt of o.zapLinks) {
          const mx = (o.x + tgt.x) / 2 + rand(-14, 14) * scale;
          const my = (o.y + tgt.y) / 2 + rand(-14, 14) * scale;
          ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(mx, my); ctx.lineTo(tgt.x, tgt.y); ctx.stroke();
        }
      }
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r * 1.35, 0, TAU);
      ctx.fillStyle = "rgba(92, 225, 255, 0.24)"; ctx.fill();
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, TAU);
      inkFill(o.lv >= 3 ? "#9bf2ff" : "#5ce1ff");
      pip(o.x, o.y, o.r * 0.44, FX_PAPER);
    } else if (o.kind === "bouncer") {
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, TAU);
      inkFill(o.lv >= 3 ? "#9affca" : "#7effb2");
      pip(o.x - o.r * 0.22, o.y - o.r * 0.24, o.r * 0.34, FX_PAPER);
    }
  }

  // 3. 精準空襲鎖定圓圈
  for (const as of airstrikes) {
    if (as.t < 0) continue;
    const p = clamp(as.t / as.dur, 0, 1);
    ctx.save();
    ctx.translate(as.x, as.y);
    ctx.fillStyle = "rgba(255, 92, 64, " + (0.12 + p * 0.22) + ")";
    ctx.beginPath(); ctx.arc(0, 0, as.rad, 0, TAU); ctx.fill();
    ctx.strokeStyle = "#ff6b4a"; ctx.lineWidth = 2.2 * scale;
    ctx.setLineDash([8 * scale, 6 * scale]);
    ctx.beginPath(); ctx.arc(0, 0, as.rad, p * 4, p * 4 + TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = "#fff4c7"; ctx.lineWidth = 2 * scale;
    ctx.beginPath(); ctx.arc(0, 0, as.rad * (1 - p * 0.85), 0, TAU); ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

// ── 《發條特攻隊》30 支實機影片統合：ALERT 警報、SWITCH 搭檔接力、空投補給箱與愛心粉彈 ──
function triggerAlert(label) {
  G.alertBannerT = 1.05;
  G.alertLabel = label || "ALERT!!";
  Sound.alertSiren?.();
}
function damageCrate(c, dmg) {
  if (!c || c.dead) return;
  c.hp -= dmg;
  c.hitFlash = 0.08;
  if (c.hp <= 0) {
    c.dead = true;
    Sound.crateBreak?.();
    explode(c.x, c.y, "#ffd34d", 16, c.r * 2.1);
    if (particles.length < particleLimit()) {
      particles.push({ fx: "shock", x: c.x, y: c.y, vx: 0, vy: 0, life: 0.34, max: 0.34, size: c.r * 3.0, color: "#ffd34d" });
    }
    texts.push({ x: c.x, y: c.y - 16 * scale, text: "SUPPLY CRATE!", comic: true, life: 0.9, max: 0.9, color: "#ffd34d", vy: -32 });
    addScore(450);
    gainRunXp(40);
    G.partnerCharge = Math.min(1, (G.partnerCharge || 0) + 0.25);
    for (const off of [-14, 14]) {
      powerups.push({ x: c.x + off * scale, y: c.y, vy: 82 * scale, r: 12 * scale, t: rand(0, 3), type: "gem", color: POWER_DEF.gem.color });
    }
  }
}
function triggerPartnerSwitch() {
  if (!player || G.state !== "playing" || G.pendingDraft) return;
  if ((G.partnerCharge || 0) < 1) {
    texts.push({ x: player.x, y: player.y - 34 * scale, text: "搭檔蓄能中 " + Math.round((G.partnerCharge || 0) * 100) + "%", life: 0.65, max: 0.65, color: "#cfb482", vy: -30 });
    return;
  }
  G.partnerCharge = 0;
  G.partnerActiveT = 4.2;
  G.partnerShotCd = 0.02;
  G.switchBannerT = 0.95;
  player.invuln = Math.max(player.invuln, 0.95);
  for (let i = ebullets.length - 1; i >= 0; i--) {
    const eb = ebullets[i];
    if (Math.hypot(eb.x - player.x, eb.y - player.y) <= 95 * scale && eb.kind !== "crimsonKey" && eb.kind !== "shieldKey") {
      eb.dead = true;
      explode(eb.x, eb.y, "#ffd34d", 3, 10 * scale);
    }
  }
  G.shake = Math.max(G.shake, 7);
  G.flash = Math.max(G.flash, 0.22); G.flashColor = "255,220,120";
  if (particles.length < particleLimit()) {
    particles.push({ fx: "shock", x: player.x, y: player.y, vx: 0, vy: 0, life: 0.40, max: 0.40, size: 105 * scale, color: "#ffd34d" });
  }
  Sound.switchStinger?.();
}
function absorbPinkBullet(b) {
  b.dead = true;
  G.pinkAbsorbed++;
  Meta.incStat("cancels", 1);
  G.cancelCombo++; G.cancelTimer = 2.8;
  if (G.cancelCombo > G.maxCancelCombo) G.maxCancelCombo = G.cancelCombo;
  Meta.maxStat("maxCancelCombo", G.cancelCombo);
  G.score += Math.round((b.heartPink ? 130 : 60) * comboMult() * overdriveMul());
  const chg = OVERDRIVE_GAIN * (Meta.selected === "vanguard" ? 2.4 : 2.1) * (b.heartPink ? 1.8 : 1);
  G.overdrive = Math.min(1, G.overdrive + chg);
  if (!G.overdriveActive && G.overdrive >= 1) enterOverdrive();
  Sound.pinkAbsorb(G.cancelCombo + (b.heartPink ? 3 : 0));
  gainRunXp(b.heartPink ? 24 : 12);
  G.partnerCharge = Math.min(1, (G.partnerCharge || 0) + (b.heartPink ? 0.16 : 0.08));
  explode(player.x, player.y - 6 * scale, b.heartPink ? "#ffd34d" : "#ff6ea8", b.heartPink ? 12 : 7, 15 * scale);
  if (b.heartPink) {
    texts.push({ x: player.x, y: player.y - 36 * scale, text: "♥ 愛心反擊!", comic: true, life: 0.72, max: 0.72, color: "#ffd34d", vy: -48 });
    for (const side of [-1, 1]) {
      spawnBullet(player.x + side * 12 * scale, player.y - 12 * scale, side * 160 * scale, -640 * scale, {
        hom: true, life: 2.4, r: 6.8 * scale, dmg: Math.max(3, cancelDmg() * 2.1), pierce: 2, tint: "#ffd34d",
      });
    }
  } else if (G.cancelFxCd <= 0) {
    G.cancelFxCd = 0.08;
    texts.push({ x: player.x, y: player.y - 30 * scale, text: "吸收！", life: 0.48, max: 0.48, color: "#ff7cb8", vy: -46 });
  }
  firePilotStunt();
  Ach.evaluate();
}
function updateCratesAndPartner(dt) {
  if (G.switchBannerT > 0) G.switchBannerT = Math.max(0, G.switchBannerT - dt);
  if (G.alertBannerT > 0) G.alertBannerT = Math.max(0, G.alertBannerT - dt);
  if (G.clearBannerT > 0) G.clearBannerT = Math.max(0, G.clearBannerT - dt);
  if (player && player.focusT > 0) player.focusT = Math.max(0, player.focusT - dt);
  // 勝利金幣噴泉全場自動吸向玩家
  if (player && (G.clearBannerT > 0 || G.pendingDraft || G.pendingStoryClear)) {
    for (const p of powerups) {
      if (p.coinMagnet || p.type === "gem") {
        const dx = player.x - p.x, dy = player.y - p.y, d = Math.hypot(dx, dy) || 1;
        const pull = 460 * scale * dt;
        p.x += (dx / d) * pull; p.y += (dy / d) * pull;
      }
    }
  }
  // 《發條特攻隊》Pink Star 被動節奏（源自影片 #49）：定時生成一顆可吸收粉紅星彈，維持吸粉節奏感
  if (player && G.state === "playing" && !G.pendingDraft && !G.pendingStoryClear && !G.heroIntro) {
    G.pinkStarTimer = (G.pinkStarTimer ?? 6.5) - dt;
    if (G.pinkStarTimer <= 0) {
      G.pinkStarTimer = 9.5;
      enemyShoot(rand(52 * scale, W - 52 * scale), -18 * scale, Math.PI / 2, 92 * scale, {
        pink: true, pinkStar: true, r: 9.2 * scale, life: 8.5,
      });
      Sound.pinkStarSpawn?.();
    }
  }
  for (let i = crates.length - 1; i >= 0; i--) {
    const c = crates[i];
    c.y += c.vy * dt;
    c.sway += dt * 2.4;
    c.x += Math.sin(c.sway) * 18 * scale * dt;
    if (c.hitFlash > 0) c.hitFlash = Math.max(0, c.hitFlash - dt);
    if (c.dead || c.y > H + 40 * scale) crates.splice(i, 1);
  }
  if (G.partnerActiveT > 0 && player && G.state === "playing") {
    G.partnerActiveT = Math.max(0, G.partnerActiveT - dt);
    G.partnerShotCd -= dt;
    if (G.partnerShotCd <= 0) {
      G.partnerShotCd = 0.17;
      const px = clamp(player.x + 56 * scale * Math.sin(G.time * 2.6), 22 * scale, W - 22 * scale);
      const py = clamp(player.y + 18 * scale, SAFE.top + 30 * scale, H - SAFE.bottom - 24 * scale);
      const pDmg = Math.max(2, cancelDmg() * 0.95);
      for (const side of [-1, 1]) {
        spawnBullet(px + side * 8 * scale, py - 14 * scale, side * 50 * scale, -780 * scale, {
          fromWing: true, dmg: pDmg, pierce: 1, tint: "#ffd34d", r: 5.2 * scale,
        });
      }
    }
  }
}
function drawCrates() {
  for (const c of crates) {
    ctx.save();
    ctx.translate(c.x, c.y);
    const s = c.r;
    // 1930s 條紋降落傘
    ctx.strokeStyle = FX_INK; ctx.lineWidth = 1.4 * scale;
    ctx.beginPath(); ctx.moveTo(-s * 0.9, -s * 0.95); ctx.lineTo(-s * 0.35, -s * 0.15);
    ctx.moveTo(s * 0.9, -s * 0.95); ctx.lineTo(s * 0.35, -s * 0.15);
    ctx.moveTo(0, -s * 1.15); ctx.lineTo(0, -s * 0.15); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -s * 0.95, s * 0.92, Math.PI, 0); ctx.closePath();
    inkFill(c.hitFlash > 0 ? "#ffffff" : "#ff6b4a");
    // 木箱／金色補給箱本體
    ctx.fillStyle = c.hitFlash > 0 ? "#ffffff" : "#eab43d";
    ctx.strokeStyle = FX_INK; ctx.lineWidth = 2.2 * scale;
    roundRect(-s * 0.72, -s * 0.25, s * 1.44, s * 1.12, 4 * scale);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = FX_PAPER; ctx.font = "900 " + (s * 0.65) + "px " + FONT_DISPLAY;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("★", 0, s * 0.31);
    ctx.restore();
  }
  ctx.textBaseline = "alphabetic";
}
function drawPartnerAircraft() {
  if (!player || G.partnerActiveT <= 0 || G.state !== "playing") return;
  const px = clamp(player.x + 56 * scale * Math.sin(G.time * 2.6), 22 * scale, W - 22 * scale);
  const py = clamp(player.y + 18 * scale, SAFE.top + 30 * scale, H - SAFE.bottom - 24 * scale);
  const pf = Meta.pilotProfile(G.partnerId);
  ctx.save();
  ctx.translate(px, py);
  ctx.globalAlpha = clamp(G.partnerActiveT / 0.45, 0, 1);
  drawSkinAura(0, 0, scale * 1.28, null, G.time);
  drawPlayerShip(scale * 1.32, Math.min(2, player.tier + 1), pf.color || "#ffd34d", G.partnerId, null);
  ctx.restore();
}

// ---------- 更新 ----------
function update(dt) {
  G.time += dt;
  updateUiFx(dt);
  Sound.syncBossMusic(G.bossActive);   // G.bossActive 涵蓋魔王戰全程（含擊破後的過關抽卡畫面），不額外卡 G.state
  // 戰鬥中滿音量、大廳與各選單播放溫潤復古爵士背景音樂、暫停/結算柔聲陪伴
  const musicVol = (G.state === "playing" || G.state === "tutorial" || G.state === "levelup") ? 1.0
    : (G.state === "paused" || G.state === "gameover" || G.state === "enterscore") ? 0.35
    : 0.68;
  Sound.syncMusicScene(musicVol);
  updateStars(dt);
  updateMapTravel(dt);
  updateMapWeather(dt);
  updateTerrainFlow(dt);
  if (G.shake > 0) G.shake = Math.max(0, G.shake - 40 * dt);
  if (G.flash > 0) G.flash = Math.max(0, G.flash - dt * 1.4);
  if (G.banner) { G.banner.time -= dt; if (G.banner.time <= 0) G.banner = null; }
  if (G.overTimer > 0) G.overTimer -= dt;

  updateParticles(dt);
  updateTexts(dt);
  Ach.update(dt);

  if (G.state === "intro") {
    G.introT += dt;
    if (G.introT >= G.introDur) {
      G.state = "menu";
      Ach.unlock("cinema_lover");
    }
    return;
  }
  if (G.state === "cutscene" && G.storyScene) {
    G.storyScene.panelT = (G.storyScene.panelT || 0) + dt;
    return;
  }
  if (G.state === "tutorial") { updateTutorial(dt); updatePlayerBank(dt); return; }
  if (G.state !== "playing") return;
  if (G.hitStop > 0) {
    G.hitStop = Math.max(0, G.hitStop - dt);
    return;
  }

  // 擊殺連擊衰減（只餵計分乘數）
  if (G.comboTimer > 0) { G.comboTimer -= dt; if (G.comboTimer <= 0) G.combo = 0; }
  // 消彈連段衰減（一段時間沒消彈就斷）＋ Overdrive 衰退
  if (G.cancelTimer > 0) { G.cancelTimer -= dt; if (G.cancelTimer <= 0) G.cancelCombo = 0; }
  overdriveUpdate(dt);
  if (G.warpT > 0) G.warpT = Math.max(0, G.warpT - dt);
  G.waveT += dt;

  // 玩家
  if (player.invuln > 0) player.invuln -= dt;
  if (player.evolveT > 0) player.evolveT -= dt;
  const hi = G.heroIntro;
  if (hi) {
    hi.t += dt;
    if (hi.t < hi.lock) {
      const t = hi.t;
      if (t < 0.55) {
        const u = t / 0.55;
        const ease = 1 - Math.pow(1 - u, 3);
        const peakY = hi.targetY - 42 * scale;
        player.x = hi.startX + Math.sin(u * Math.PI * 1.5) * 26 * scale * (1 - u);
        player.y = hi.startY + (peakY - hi.startY) * ease;
        player.introSX = 0.84 + 0.12 * ease;
        player.introSY = 1.24 - 0.18 * ease;
        hi.puffCd -= dt;
        if (hi.puffCd <= 0 && particles.length < particleLimit()) {
          hi.puffCd = 0.035;
          particles.push({
            fx: "puff", x: player.x + rand(-8, 8) * scale, y: player.y + 20 * scale,
            vx: rand(-26, 26) * scale, vy: rand(70, 145) * scale,
            life: 0.44, max: 0.44, size: rand(6, 11) * scale, color: "#f4e2bc",
          });
          particles.push({
            fx: "dash", x: player.x + rand(-14, 14) * scale, y: player.y + 18 * scale,
            vx: 0, vy: rand(220, 320) * scale, angle: Math.PI / 2,
            life: 0.22, max: 0.22, size: rand(2.2, 3.6) * scale, color: "#eab43d",
          });
        }
      } else {
        const v = (t - 0.55) / (hi.lock - 0.55);
        const settle = 1 - Math.pow(1 - v, 2);
        const peakY = hi.targetY - 42 * scale;
        player.x = hi.startX;
        player.y = peakY + (hi.targetY - peakY) * settle;
        const bounce = Math.sin(v * Math.PI) * (1 - v);
        player.introSX = 1 + 0.16 * bounce;
        player.introSY = 1 - 0.14 * bounce;
        player.bank = Math.sin(v * Math.PI * 3) * 0.24 * (1 - v);
        if (!hi.popped && t >= 0.58) {
          hi.popped = true;
          explode(player.x, player.y - 18 * scale, "#eab43d", 6, 12 * scale);
          player.muzzleAt = G.time; player.muzzleAccent = true;
        }
      }
      updateWingmen(dt);
    } else {
      if (!hi.stamped) {
        hi.stamped = true;
        player.x = hi.startX; player.y = hi.targetY;
        player.introSX = 1; player.introSY = 1; player.fireBeat = null;
        G.shake = Math.max(G.shake, 5.5);
        texts.push({ x: W / 2, y: H * 0.44, text: "出擊！", comic: true, life: 0.65, max: 0.65, color: "#eab43d", vy: -18 });
      }
      if (hi.t >= hi.dur) G.heroIntro = null;
    }
  }
  const introLocked = Boolean(G.heroIntro && G.heroIntro.t < G.heroIntro.lock);
  if (!introLocked) {
    // 鍵盤移動
    const sp = 560 * scale * dt;
    const movePrevX = player.x, movePrevY = player.y;
    if (keys["arrowleft"] || keys["a"]) player.x -= sp;
    if (keys["arrowright"] || keys["d"]) player.x += sp;
    if (keys["arrowup"] || keys["w"]) player.y -= sp;
    if (keys["arrowdown"] || keys["s"]) player.y += sp;
    constrainPlayerToControls(movePrevX, movePrevY);
    updateWingmen(dt);
  }
  // 消彈特效計時
  if (G.cancelFxCd > 0) G.cancelFxCd -= dt;

  // 主砲只在實際跨過齊射拍點時開火；靜音和無 Web Audio 都保留相同節奏。
  const bi = Sound.beatInfo();
  G.beatTick = false;
  if (bi) {
    if (bi.phase < G.prevPhase) G.beatTick = true;   // 相位回繞 = 跨過一個拍點
    G.prevPhase = bi.phase;
  }
  if (!introLocked) {
    updateWeaponRhythm(bi, dt);
    if (player.homing > 0) { player.homingTimer -= dt; if (player.homingTimer <= 0) { fireHoming(); player.homingTimer = 0.95; } }
  }
  thrustParticle();

  // 生怪
  director(dt);

  // 玩家子彈（追蹤飛彈會轉向；有壽命的會逐漸消失）
  for (const b of bullets) {
    if (b.hom) steerHoming(b, dt);
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.life != null) b.life -= dt;
  }
  compact(bullets, (b) => b.x > -30 && b.x < W + 30 && b.y > -60 && b.y < H + 30 && (b.life == null || b.life > 0));

  // 敵彈（重力井可能在更新時追加脈衝彈，因此只更新本幀開始時已存在的項目）
  const enemyBulletN = ebullets.length;
  const gravityPrevX = player.x, gravityPrevY = player.y;
  for (let i = 0; i < enemyBulletN; i++) updateEnemyBullet(ebullets[i], dt);
  constrainPlayerToControls(gravityPrevX, gravityPrevY);

  // 《發條特攻隊》核心機制：鬆手 / 按住空白鍵張開粉色發條吸收渦流，吸入粉紅子彈轉為特技反擊！
  const manualMoveKey = keys["arrowleft"] || keys["arrowright"] || keys["arrowup"] || keys["arrowdown"]
    || keys["a"] || keys["d"] || keys["w"] || keys["s"];
  player.absorbing = !introLocked && Boolean(keys[" "] || keys["shift"] || (player.hasDragged && pointers.size === 0 && !manualMoveKey));
  if (player.absorbing) {
    player.absorbT = (player.absorbT || 0) + dt;
    const absorbPullR = 132 * scale, absorbHitR = 26 * scale;
    for (let i = 0; i < ebullets.length; i++) {
      const b = ebullets[i];
      if (!b.pink || b.dead) continue;
      const dx = player.x - b.x, dy = player.y - b.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= absorbHitR + b.r) {
        absorbPinkBullet(b);
      } else if (dist <= absorbPullR) {
        const pull = 780 * scale * dt;
        b.x += (dx / dist) * pull;
        b.y += (dy / dist) * pull;
      }
    }
  } else {
    player.absorbT = 0;
  }

  updatePlayerBank(dt);   // 取本幀最終位置：同時涵蓋觸控、鍵盤與重力井推拉。
  compact(ebullets, (b) => !b.dead && b.y > -30 && b.y < H + 30 && b.x > -30 && b.x < W + 30);

  // 飛行員特技／終極技持續效果 ＋ 終極技特寫動畫計時
  updatePilotEffects(dt);
  if (G.ultCutin) {
    G.ultCutin.t += dt;
    if (G.ultCutin.t >= G.ultCutin.dur) G.ultCutin = null;
  }

  // 敵人（快照：分裂碎片／魔王召喚物不會在出生同幀立刻移動或攻擊）
  const enemyN = enemies.length;
  for (let i = 0; i < enemyN; i++) {
    const e = enemies[i], previousX = e.x, previousY = e.y;
    updateEnemy(e, dt);
    if (!(e.type === "boss" && e.entering)) {
      const vx = (e.x - previousX) / Math.max(dt, 1 / 240);
      updateAircraftBank(e, vx, dt, e.type === "boss" ? "boss" : "enemy");
    }
    if (e.type === "skimmer") updateSkimmerHeading(e, e.x - previousX, e.y - previousY, dt);
  }

  // 超載光柱（放在敵人/敵彈都動完之後結算，柱內判定吃的是本幀最終位置）
  updateBeam(dt);
  updateSuperTech(dt);
  updateCratesAndPartner(dt);

  // 道具（磁吸：靠近時自動吸向戰機）
  for (const p of powerups) {
    if (player.magnet > 0) {
      const dx = player.x - p.x, dy = player.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (d < (70 + player.magnet * 55) * scale) { const pull = 240 * scale * dt; p.x += (dx / d) * pull; p.y += (dy / d) * pull; }
    }
    p.y += p.vy * dt; p.t += dt;
  }
  compact(powerups, (p) => p.y < H + 30);

  collisions();

  // 清除死亡 / 出界敵人（四面都要界限，避免俯衝兵往上或側邊飛出後永遠殘留）
  compact(enemies, (e) => !e.dead && e.y < H + 80 * scale &&
    (e.type === "boss" || (e.y > -200 * scale && e.x > -160 * scale && e.x < W + 160 * scale)));

  // 炸彈／光柱可能同幀擊破許多敵人；所有碰撞結算完後只推進一次波次。
  resolveWaveClear();

  // 過關後：等魔王爆炸特效播完（draftDelay）再彈出強化三選一或劇情勝利謝幕；
  if (G.pendingStoryClear && G.state === "playing") {
    G.draftDelay -= dt;
    if (G.draftDelay <= 0) { G.pendingStoryClear = false; openStoryVictory(); }
  } else if (G.pendingDraft && G.state === "playing") {
    G.draftDelay -= dt;
    if (G.draftDelay <= 0) { G.pendingDraft = false; openDraft(G.draftKind); }
  }
}

function director(dt) {
  if (G.bossActive || G.warpT > 0 || G.pendingDraft || G.pendingStoryClear || G.waveClearPending) return;   // 魔王戰／關卡躍遷／升級緩衝期間不生怪
  if (G.heroIntro && G.heroIntro.t < G.heroIntro.lock) return;   // 主角登場表演期間暫不生怪
  const ew = effectiveWave();
  const pool = enemyPoolForWave(ew);
  const poolTypes = new Set(pool.map((entry) => entry.type));
  const hasAnyTempo = enemies.some((e) => !e.dead && e.type !== "boss" && ENEMY_DEF[e.type] && ENEMY_DEF[e.type].tempoSource);
  const hasTempo = earlyWaveActive()
    ? hasAnyTempo
    : enemies.some((e) => !e.dead && poolTypes.has(e.type) && ENEMY_DEF[e.type].tempoSource);
  G.dryT = hasTempo ? 0 : G.dryT + dt;
  const pulseBeat = G.beatTick || !Sound.beatLen;

  // 新兵種第一次登場由導演保證一次獨立首秀，玩家能先看懂輪廓與攻擊說明。
  if (!G.crateSpawnedThisWave && G.waveT >= 3.2 && crates.length === 0) {
    G.crateSpawnedThisWave = true;
    crates.push({
      x: rand(54 * scale, W - 54 * scale), y: -28 * scale,
      r: 21 * scale, hp: Math.max(8, cancelDmg() * 4.5), maxhp: Math.max(8, cancelDmg() * 4.5),
      vy: 52 * scale, hitFlash: 0, sway: rand(0, TAU), dead: false,
    });
  }
  const featured = G.mode === "challenge" ? featuredEnemyForWave(ew) : null;
  const spawnPool = featured && !G.featuredSpawned ? pool.filter((entry) => entry.type !== featured) : pool;
  if (featured && !G.featuredSpawned && G.waveT >= 1.9) {
    if (canSpawnEnemy(featured)) {
      const showcaseY = SAFE.top + 210 * scale;
      const e = spawnEnemy(featured, null, { source: "featured", y: showcaseY, targetY: showcaseY });
      if (e) {
        const d = ENEMY_DEF[featured];
        G.featuredSpawned = true;
        G.dryT = 0;
        G.spawnTimer = Math.max(G.spawnTimer, 0.75);
        G.banner = { text: "新敵影 · " + d.name, sub: d.intro, time: 1.35 };
        explode(e.x, e.y, d.color, 10, e.r);
        Sound.warn();
        return;
      }
    }
  }

  // 供氧：不再硬塞已退役 shooter，而是從本關仍在役的 tempoSource 中挑選。
  if (earlyWaveActive()) {
    const ready = ew > 1 || G.waveT >= 4.0;
    const gap = ew === 1 ? 1.8 : 1.25;
    const cap = ew === 1 ? 9 : 12;
    const forceFirstTempo = ready && !G.earlyTempoSpawned && G.dryT > 0.5;
    if ((forceFirstTempo || (ready && G.dryT > gap && pulseBeat && activeEnemyCount() < cap)) &&
        canSpawnEnemy("shooter", { source: "tempo" })) {
      spawnEnemy("shooter", ew === 1 && !G.earlyTempoSpawned ? W / 2 : null,
        { training: true, source: "tempo", y: ew === 1 && !G.earlyTempoSpawned ? SAFE.top + 72 * scale : undefined });
      G.dryT = 0;
      G.earlyTempoSpawned = true;
    }
  } else if (G.dryT > 1.15 && pulseBeat && activeEnemyCount() < enemyCapForWave(ew)) {
    const tempo = spawnPool.filter((entry) => ENEMY_DEF[entry.type].tempoFallback && canSpawnEnemy(entry.type, { source: "tempo" }));
    const picked = weightedEnemyEntry(tempo);
    if (picked && spawnEnemy(picked.type, null, { source: "tempo" })) {
      G.dryT = 0;
      G.spawnTimer = Math.max(G.spawnTimer, 0.28);
    }
  }

  G.spawnTimer -= dt;
  if (G.spawnTimer <= 0) {
    // 波內張力曲線：複合兵種靠搭配升壓，波末只小幅加速，避免手機上變成無法閱讀的怪海。
    const p = clamp(G.killsThisWave / G.killGoal, 0, 1);
    const curve = p < 0.15 ? (earlyWaveActive() ? 1.9 : 1.6) : p > 0.75 ? 0.78 : 1;
    let spawned = 0;
    if (ew >= 3 && Math.random() < (p > 0.75 ? 0.20 : 0.12)) {
      spawned = spawnFormation(featured && !G.featuredSpawned ? featured : null);
    }
    if (!spawned) {
      const type = pickType(featured && !G.featuredSpawned ? featured : null);
      if (type && spawnEnemy(type)) {
        spawned = 1;
        if ((type === "tank" || type === "warden") && ew >= 2 && !G.eliteAlertedThisWave) {
          G.eliteAlertedThisWave = true;
          triggerAlert("ELITE INCOMING!");
        }
      }
    }
    if (!spawned) {
      G.spawnTimer = 0.18;   // 沒有合法威脅預算時短暫等待，不 fallback 成第一關雜兵
      return;
    }
    const earlySlow = earlyWaveActive() ? (G.wave === 1 ? 1.18 : 1.06) : 1;
    const base = [1.05, 0.90, 0.78, 0.68, 0.60, 0.56][Math.min(5, stageOf(G.wave))];
    G.spawnTimer = base * rand(0.78, 1.22) * curve * earlySlow;
  }
}

function updateEnemy(e, dt) {
  if (!e || e.dead) return;
  if (e.flash > 0) e.flash -= dt;
  if (e.type === "boss") { updateBoss(e, dt); return; }
  e.age = (e.age || 0) + dt;
  e.t += dt;
  if (e.maxAge && e.age >= e.maxAge) { e.dead = true; return; }
  if (e.shieldHitT > 0) e.shieldHitT -= dt;
  if (e.shieldDownT > 0) e.shieldDownT = Math.max(0, e.shieldDownT - dt);

  // 神風俯衝者：先緩慢對準，再朝玩家高速直線俯衝
  if (e.type === "diver") {
    if (e.phase === "aim") {
      e.y += e.speed * 0.5 * dt;
      e.x += clamp(player.x - e.x, -70 * scale, 70 * scale) * dt;
      e.aimT -= dt;
      if (e.aimT <= 0 || e.y > H * 0.45) {
        let a = Math.atan2(player.y - e.y, player.x - e.x);
        a = clamp(a, 0.12 * Math.PI, 0.88 * Math.PI); // 永遠朝下方俯衝，不會往上飛出畫面卡住
        const sp = Math.min(e.speed * 2.8, 560 * scale);
        e.dvx = Math.cos(a) * sp; e.dvy = Math.sin(a) * sp;
        e.phase = "dive"; enemyShootAimed(e.x, e.y, 240 * scale); Sound.enemyShot();   // 俯衝起手吐一顆瞄準彈＝可貼彈素材
      }
    } else {
      e.x += e.dvx * dt; e.y += e.dvy * dt;
    }
    return;
  }
  // 碎片：帶著側向速度散開
  if (e.type === "shard") { e.x += e.vx * dt; e.y += e.speed * dt; return; }

  // 掃掠機：唯一的水平入場兵，航線本身就是落彈前的長預告。
  if (e.type === "skimmer") {
    if (e.baseY == null) e.baseY = e.y;
    e.x += e.vx * dt;
    e.y = e.baseY + Math.sin(e.t * 4.2) * 9 * scale;
    e.shotTimer -= dt;
    if (e.shotTimer <= 0 && e.x > 22 * scale && e.x < W - 22 * scale) {
      enemyShoot(e.x, e.y + e.r * 0.5, Math.PI / 2, 205 * scale, {
        kind: "skimmerDrop", color: "#8cecff", r: 4.8 * scale, life: 4.5,
      });
      e.shotTimer = rand(0.42, 0.55);
      Sound.enemyShot();
    }
    if (e.x < -e.r * 3 || e.x > W + e.r * 3) e.dead = true;
    return;
  }

  // 新型懸停兵：先進入上方戰區，停留數秒後主動撤離，避免定點怪永久佔用名額。
  const hovering = e.type === "fanwing" || e.type === "minelayer" || e.type === "curver" || e.type === "warden";
  if (hovering) {
    if (e.phase === "enter") {
      e.y += e.speed * dt;
      if (e.y >= e.targetY) { e.y = e.targetY; e.phase = "hover"; e.baseX = e.x; }
      return;
    }
    if (e.phase === "hover") {
      e.hoverT = (e.hoverT || 0) + dt;
      const hold = e.type === "warden" ? 8 : e.type === "minelayer" ? 7.5 : 7;
      if (e.hoverT >= hold) e.phase = "exit";
    }
    if (e.phase === "exit") {
      e.y -= e.speed * 1.25 * dt;
      e.x += Math.sin(e.t * 2.2) * 18 * scale * dt;
      if (e.y < -e.r * 2) e.dead = true;
      return;
    }

    const amp = e.type === "warden" ? 28 : e.type === "minelayer" ? 36 : 50;
    const rate = e.type === "curver" ? 1.9 : e.type === "fanwing" ? 2.2 : 1.35;
    e.x = clamp(e.baseX + Math.sin(e.t * rate) * amp * scale, e.r + 8 * scale, W - e.r - 8 * scale);
    const onBeat = Sound.beatLen ? G.beatTick : true;

    if (e.chargeT > 0) {
      e.chargeT -= dt;
      if (e.chargeT <= 0) {
        e.chargeT = 0;
        if (e.type === "fanwing") {
          const a0 = Math.atan2(player.y - e.y, player.x - e.x);
          for (const off of [-0.23, 0, 0.23]) {
            enemyShoot(e.x, e.y + e.r * 0.35, a0 + off, 225 * scale, {
              kind: "fanShot", color: "#ff9ce8", r: 5 * scale, life: 4.8,
            });
          }
          e.shotTimer = rand(1.35, 1.75);
        } else if (e.type === "minelayer") {
          const aim = clamp(Math.atan2(player.y - e.y, player.x - e.x), Math.PI * 0.36, Math.PI * 0.64);
          enemyShoot(e.x, e.y + e.r * 0.4, aim, 105 * scale, {
            kind: "mine", color: "#ffd25a", r: 10 * scale, life: 1.45,
            cancelValue: 2,
          });
          e.shotTimer = rand(2.15, 2.55);
        } else if (e.type === "curver") {
          for (const side of [-1, 1]) {
            enemyShoot(e.x + side * e.r * 0.48, e.y + e.r * 0.2, Math.PI / 2 + side * 0.22, 215 * scale, {
              kind: "curveShot", color: "#b9a8ff", r: 5.5 * scale, curve: -side * 0.5, life: 5.0,
            });
          }
          e.shotTimer = rand(1.45, 1.8);
        } else if (e.type === "warden") {
          enemyShootAimed(e.x, e.y + e.r * 0.45, 175 * scale, {
            kind: "shieldKey", color: "#9dffb4", r: 8 * scale, life: 5.2,
            cancelValue: 2, owner: e,
          });
          e.shotTimer = rand(2.0, 2.4);
        }
        Sound.enemyShot();
      }
    } else {
      e.shotTimer -= dt;
      if (e.shotTimer <= 0 && onBeat && e.y > 0 && e.y < H * 0.58) {
        e.chargeMax = e.type === "minelayer" || e.type === "warden" ? 0.55 : 0.45;
        e.chargeT = e.chargeMax;
      }
    }
    return;
  }

  e.y += e.speed * dt;
  if (e.type === "zigzag") e.x = e.baseX + Math.sin(e.t * 3) * (rookieAssistActive() ? 38 : 70) * scale;
  if (e.type === "splitter") e.x = e.baseX + Math.sin(e.t * 2) * 28 * scale;
  if (e.type === "shooter") {
    e.shotTimer -= dt;
    // 充能完成後，對齊拍點才開火（有音訊時鐘時）＝敵彈踩著拍子飛來，玩家好踩拍貼彈；
    // 無時鐘則沿用原本一到時間就開火。
    const onBeat = Sound.beatLen ? G.beatTick : true;
    if (e.shotTimer <= 0 && onBeat && e.y > 0 && e.y < H * 0.7) {
      const training = e.training || earlyWaveActive();
      enemyShootAimed(e.x, e.y, (training ? 220 : 300) * scale);
      Sound.enemyShot();
      e.shotTimer = training ? rand(1.45, 1.9) : rand(1.2, 2.0);
    }
  }
}

// The marked outer barrel feeds one of the pre-existing rain lanes. The ship
// braces during the warning so a player can hold a line rather than chase it.
function armCrimsonCounter(e) {
  const side = e.x <= W / 2 ? 1 : -1, slot = side * 2;
  const aim = e.x + side * e.r * 1.70;
  let lane = 0;
  for (let i = 1; i < e.rainXs.length; i++)
    if (Math.abs(e.rainXs[i] - aim) < Math.abs(e.rainXs[lane] - aim)) lane = i;
  const idx = slot + 2;
  [e.rainXs[idx], e.rainXs[lane]] = [e.rainXs[lane], e.rainXs[idx]];
  e.rainIndex = idx;
  e.counter = { slot, laneX: e.rainXs[idx], safeSide: -side, hits: 0, sent: 0,
    broken: false, recoil: 0, signal: 0 };
}
function startCounterDrill() {
  startGame(false);
  G.heroIntro = null;
  Object.assign(player, { counterDrill:true, dmg:1, side:0, rapid:0, spread:0, pierce:0,
    homing:0, shield:0, tier:0, invuln:0, color:SHIPS[0].color, lives:3, maxLives:5,
    x: W / 2, y: H - 140 - SAFE.bottom, introSX: 1, introSY: 1, bank: 0 });
  syncWingmen(true);
  G.bombs = 1; G.warpT = 0;
  startWave(5);
  const e = enemies.find(en => en.type === "boss");
  e.counterDrill = true; e.entering = false; e.enterSX = 1; e.enterSY = 1;
  e.x = W / 2; e.y = 110 * scale + SAFE.top;
  e.pattern = 1; e.patternTimer = .55; e.shotTimer = 1;
  G.flash = 0; G.banner = null;
}
function releaseCrimsonKeys(e) {
  const c = e.counter, elapsed = e.telegraphMax - e.telegraph;
  while (c.sent < 3 && elapsed >= .25 + c.sent * .43) {
    const bay = crimsonPort(e, c.slot);
    enemyShoot(bay.x, bay.y, Math.PI / 2, 262 * scale, {
      kind: "crimsonKey", owner: e, counter: c, fromX: bay.x, color: "#ffbf55", r: 7 * scale,
    });
    c.sent++;
  }
}
function updateBoss(e, dt) {
  e.t += dt;
  if (e.phaseArmorT > 0) e.phaseArmorT = Math.max(0, e.phaseArmorT - dt);
  if (e.phaseArmorHitT > 0) e.phaseArmorHitT = Math.max(0, e.phaseArmorHitT - dt);
  if (e.barkT > 0) e.barkT = Math.max(0, e.barkT - dt);
  if (e.entering) {
    e.enterT = (e.enterT || 0) + dt;
    const t = e.enterT, dockY = 110 * scale + SAFE.top;
    if (t < 0.65) {
      e.x = W / 2; e.y = -150 * scale;
      e.enterSX = 1; e.enterSY = 1; e.bank = 0;
      G.shake = Math.max(G.shake, 2.5);
    } else if (t < 1.45) {
      const plungeY = dockY + 34 * scale;
      if (t < 1.12) {
        const u = clamp((t - 0.65) / 0.47, 0, 1);
        const p = u * u * (3 - 2 * u);
        e.y = -150 * scale + (plungeY + 150 * scale) * p;
        e.enterSX = 0.88 + 0.04 * (1 - u);
        e.enterSY = 1.16 - 0.04 * (1 - u);
        e.enterPuffCd = (e.enterPuffCd || 0) - dt;
        if (e.enterPuffCd <= 0 && particles.length < particleLimit()) {
          e.enterPuffCd = 0.045;
          particles.push({
            fx: "puff", x: e.x + rand(-e.r * 0.5, e.r * 0.5), y: e.y - e.r * 0.4,
            vx: rand(-30, 30) * scale, vy: -rand(50, 110) * scale,
            life: 0.45, max: 0.45, size: rand(7, 13) * scale, color: "#f4e2bc",
          });
        }
      } else {
        if (!e.enterSlammed) {
          e.enterSlammed = true;
          G.shake = Math.max(G.shake, 16);
          G.flash = Math.max(G.flash, 0.45); G.flashColor = "220,95,55";
          if (particles.length < particleLimit()) {
            particles.push({ fx: "shock", x: e.x, y: dockY, vx: 0, vy: 0, size: 170 * scale, color: e.core, life: 0.48, max: 0.48 });
          }
          for (let i = 0; i < 10 && particles.length < particleLimit(); i++) {
            const a = (i / 10) * TAU + rand(-0.15, 0.15), sp = rand(95, 195) * scale;
            particles.push({ fx: "puff", x: e.x, y: dockY, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.5, max: 0.5, size: rand(8, 15) * scale, color: "#f4e2bc" });
          }
          if (e.kind === 0) {
            for (let slot = -2; slot <= 2 && particles.length < particleLimit(); slot++) {
              const port = crimsonPort(e, slot);
              particles.push({ fx: "puff", x: port.x, y: port.y, vx: slot * 22 * scale, vy: -rand(55, 110) * scale, life: 0.48, max: 0.48, size: rand(7, 11) * scale, color: "#f4e2bc" });
            }
          } else if (e.kind === 4 && particles.length < particleLimit()) {
            particles.push({ fx: "shock", x: e.x, y: dockY, vx: 0, vy: 0, size: 115 * scale, color: "#b2ea78", life: 0.42, max: 0.42 });
          } else if (e.kind === 5) {
            for (const side of [-1, 1]) {
              if (particles.length < particleLimit()) {
                particles.push({ fx: "puff", x: e.x + side * e.r * 0.93, y: dockY + e.r * 0.2, vx: side * 35 * scale, vy: 90 * scale, life: 0.45, max: 0.45, size: 10 * scale, color: "#f4e2bc" });
              }
            }
          }
        }
        const u = clamp((t - 1.12) / 0.33, 0, 1);
        const back = 1 - Math.pow(1 - u, 2);
        e.y = plungeY + (dockY - plungeY) * back;
        const s = Math.sin(u * Math.PI * 2) * (1 - u);
        e.enterSX = 1 + 0.24 * (1 - u) - 0.08 * s;
        e.enterSY = 1 - 0.22 * (1 - u) + 0.08 * s;
      }
    } else if (t < (e.enterDur || 2.15)) {
      const u = clamp((t - 1.45) / ((e.enterDur || 2.15) - 1.45), 0, 1);
      e.y = dockY;
      if (!e.enterRoared && t >= 1.50) {
        e.enterRoared = true;
        G.shake = Math.max(G.shake, 8);
        const roars = ["轟鳴！", "呼嘯！", "俯衝！", "閃耀！", "震顫！", "齊射！"];
        texts.push({ x: e.x, y: e.y + e.r * 0.9, text: roars[e.kind] || "登場！", comic: true, life: 0.7, max: 0.7, color: e.core, vy: 18 });
      }
      const swell = t >= 1.50 ? Math.sin(clamp((t - 1.50) / 0.45, 0, 1) * Math.PI) * 0.12 : 0;
      e.enterSX = 1 + swell;
      e.enterSY = 1 + swell;
      if (e.kind === 1 || e.kind === 3 || e.kind === 4) e.spin += dt * 7;
      else e.bank = Math.sin(u * Math.PI * 4) * 0.16 * (1 - u);
    } else {
      e.y = dockY; e.bank = 0;
      e.enterSX = 1; e.enterSY = 1;
      e.entering = false;
      e.patternTimer = 0.85;
    }
    return;
  }
  // 每隻後續魔王都比前一隻更積極，不必再等六艘完整輪替後才升壓。
  const depth = bossPressureDepth(G.bossNum);
  const pressureRf = Math.max(0.82, 1 - depth * 0.035);
  // 每種魔王有自己的巡航速度；獵艦靈活、重力核心最沉重。
  const mv = ([90, 90, 160, 76, 58, 122][e.kind] || 90) * (1 + depth * 0.035) * scale;
  const braced = e.counter && (e.telegraph > 0 || e.counter.recoil > 0);
  if (!braced) e.x += e.dir * mv * dt;
  const bossLane = combatLaneBounds(e.r + 10);
  if (e.x < bossLane.min) { e.x = bossLane.min; e.dir = 1; }
  if (e.x > bossLane.max) { e.x = bossLane.max; e.dir = -1; }
  if (braced) {
    // Keep the lamps below the health bar, even on the narrowest phones.
    const dockY = SAFE.top + 57 + 22 * scale + e.r;
    e.y += (dockY - e.y) * (1 - Math.exp(-6 * dt));
  } else {
    const cruiseY = (110 * scale + SAFE.top) + Math.sin(e.t * 1.2) * 22 * scale;
    if (e.counter) e.y += (cruiseY - e.y) * (1 - Math.exp(-6 * dt));
    else e.y = cruiseY;
  }
  if (e.counter) {
    e.counter.recoil = Math.max(0, e.counter.recoil - dt);
    e.counter.signal = Math.max(0, e.counter.signal - dt);
  }

  e.patternTimer -= dt;
  e.shotTimer -= dt;

  // 相位由 damageBoss 在命中當幀切換，這裡只負責依狀態升壓，不再留下同幀跳過相位的漏洞。
  if (e.rage == null) e.rage = 0;
  const phaseRf = e.rage >= 2 ? 0.6 : e.rage >= 1 ? 0.78 : 1;
  const rf = Math.max(0.45, phaseRf * pressureRf);            // 後王更積極，但仍保留可讀的閃躲窗口
  const cyc = Math.min(2, Math.floor((G.bossNum - 1) / BOSS_KINDS.length)); // 六隻完整輪過一次才升壓

  if (e.kind === 1) {
    // 紫渦風暴：旋轉螺旋彈 + 有蓄力預告的整圈爆發（避免第二王無警告難度尖峰）
    e.spin += dt * (2.6 + 0.5 * e.rage);
    if (e.telegraph > 0) {
      e.telegraph = Math.max(0, e.telegraph - dt);
      if (e.telegraph <= 0) {
        const ring = 20 + cyc * 4 + e.rage * 4;
        for (let i = 0; i < ring; i++) enemyShoot(e.x, e.y, (i / ring) * TAU, 200 * scale);
        e.patternTimer = rand(2.8, 3.6) * rf;
        e.shotTimer = Math.max(e.shotTimer, 0.22);
        Sound.bossShot(e.kind, "special");
      }
      return;
    }
    if (e.shotTimer <= 0) {
      const arms = Math.min(6, 3 + e.rage + cyc);   // 封頂旋臂：避免高輪次+絕死時螺旋彈量逼近上限、遠比另兩隻難
      for (let arm = 0; arm < arms; arm++) enemyShoot(e.x, e.y, e.spin + arm * (TAU / arms), 230 * scale);
      e.shotTimer = (0.11 + 0.015 * e.rage) * pressureRf; // 初相位降壓；後王只做小幅且可預期的加速
      Sound.bossShot(e.kind, "spiral");
    }
    if (e.patternTimer <= 0) {
      e.telegraphMax = 0.65;
      e.telegraph = e.telegraphMax;
      e.shotTimer = Math.max(e.shotTimer, e.telegraphMax);
      Sound.warn();
    }
  } else if (e.kind === 2) {
    // 蒼藍突擊：瞄準連發 + 召喚俯衝兵（狂暴/輪次加寬扇與召喚數）
    if (e.shotTimer <= 0) {
      const a0 = Math.atan2(player.y - (e.y + e.r), player.x - e.x);
      const offs = (e.rage >= 1 || cyc >= 1) ? [-0.24, -0.12, 0, 0.12, 0.24] : [-0.12, 0, 0.12];
      for (const off of offs) enemyShoot(e.x, e.y + e.r, a0 + off, 330 * scale);
      e.shotTimer = 0.55 * rf;
      Sound.bossShot(e.kind, "burst");
    }
    if (e.patternTimer <= 0) {
      spawnBossMinion("diver", rand(80 * scale, W - 80 * scale));
      if (G.bossNum >= 3 || e.rage >= 1) spawnBossMinion("diver", rand(80 * scale, W - 80 * scale));
      e.patternTimer = rand(2.8, 3.6) * rf;
      Sound.bossShot(e.kind, "special");
    }
  } else if (e.kind === 3) {
    // 稜鏡裁決：普通折射彈會撞牆反彈；大招先畫出扇形警示，再放出高密度跳彈。
    e.spin += dt * (1.1 + e.rage * 0.25);
    if (e.telegraph > 0) {
      e.telegraph -= dt;
      if (e.telegraph <= 0) {
        const span = 3 + e.rage + cyc;
        for (let i = -span; i <= span; i++) {
          enemyShoot(e.x, e.y + e.r * 0.45, Math.PI / 2 + i * 0.18, 280 * scale, {
            kind: "prism", color: "#7af7e8", r: 5.5 * scale, bounces: 2,
          });
        }
        e.patternTimer = rand(3.2, 4.0) * rf;
        e.shotTimer = 0.55;
        Sound.bossShot(e.kind, "special");
      }
    } else {
      if (e.shotTimer <= 0) {
        const sweep = Math.sin(e.t * 1.35) * 0.16;
        for (const off of [-0.28, 0, 0.28]) {
          enemyShoot(e.x, e.y + e.r * 0.55, Math.PI / 2 + sweep + off, 245 * scale, {
            kind: "prism", color: "#7af7e8", r: 5 * scale, bounces: 1 + (e.rage >= 2 ? 1 : 0),
          });
        }
        e.shotTimer = 0.86 * rf;
        Sound.bossShot(e.kind, "main");
      }
      if (e.patternTimer <= 0) {
        e.pattern++;
        e.telegraph = 0.72;
        e.shotTimer = Math.max(e.shotTimer, 0.72);
        Sound.bossShot(e.kind, "telegraph");
      }
    }
  } else if (e.kind === 4) {
    // 引力深淵：曲射重力子彈掩護，並把會牽引玩家、週期放出環狀脈衝的重力井送進場中。
    e.spin += dt * (0.55 + e.rage * 0.15);
    if (e.shotTimer <= 0) {
      const a0 = Math.atan2(player.y - (e.y + e.r), player.x - e.x);
      for (const off of [-0.2, 0, 0.2]) {
        enemyShoot(e.x, e.y + e.r * 0.55, a0 + off, 225 * scale, {
          kind: "graviton", color: "#b6ff72", r: 5.5 * scale,
          curve: off === 0 ? 0 : -Math.sign(off) * 0.22,
        });
      }
      e.shotTimer = 1.0 * rf;
      Sound.bossShot(e.kind, "main");
    }
    if (e.patternTimer <= 0) {
      const wells = e.rage >= 2 ? 2 : 1;
      for (let i = 0; i < wells; i++) {
        const tx = clamp(player.x + rand(-80, 80) * scale, 70 * scale, W - 70 * scale);
        const ty = clamp(player.y - rand(110, 190) * scale, H * 0.38, H * 0.70);
        const a = Math.atan2(ty - e.y, tx - e.x) + (i ? 0.16 : 0);
        enemyShoot(e.x, e.y + e.r * 0.25, a, 185 * scale, {
          kind: "gravity", color: "#9eff62", r: 12 * scale, life: 5.3,
          pulseTimer: 0.85 + i * 0.25, pullRadius: 145 * scale,
          pull: (46 + e.rage * 7) * scale, targetX: tx, targetY: ty, settleAfter: 2.0,
        });
      }
      e.patternTimer = rand(3.6, 4.4) * rf;
      Sound.bossShot(e.kind, "special");
    }
  } else if (e.kind === 5) {
    // 黃昏獵艦：兩側砲艙交叉射擊，定期放出會持續修正航向的獵殺飛彈。
    if (e.shotTimer <= 0) {
      for (const side of [-1, 1]) {
        const sx = e.x + side * e.r * 0.78;
        const a = Math.atan2(player.y - e.y, player.x - sx) - side * 0.1;
        enemyShoot(sx, e.y + e.r * 0.15, a, 295 * scale, {
          kind: "carrier", color: "#ffc46b", r: 5 * scale,
        });
      }
      e.shotTimer = 0.68 * rf;
      Sound.bossShot(e.kind, "main");
    }
    if (e.patternTimer <= 0) {
      const missiles = Math.min(5, 2 + e.rage + cyc);
      for (let i = 0; i < missiles; i++) {
        const side = i % 2 ? 1 : -1;
        const sx = e.x + side * e.r * 0.9;
        const a = Math.PI / 2 + side * (0.32 + i * 0.035);
        enemyShoot(sx, e.y + e.r * 0.05, a, 205 * scale, {
          kind: "seeker", color: "#ffb44d", r: 6 * scale, life: 5.8,
          turnRate: 1.15 + e.rage * 0.22 + cyc * 0.12,
        });
      }
      e.patternTimer = rand(3.0, 3.8) * rf;
      Sound.bossShot(e.kind, "missile");
    }
  } else {
    // 緋紅殲星：扇形 / 瞄準連射 / 艦背彈雨三段循環。
    // 彈雨先把能量彈從艦背送往畫面頂端，完成蓄力後才沿預告過的落點往下砸。
    if (e.telegraph > 0) {
      e.telegraph = Math.max(0, e.telegraph - dt);
      if (e.counter) releaseCrimsonKeys(e);
      if (e.telegraph <= 0) {
        e.shotTimer = 0;
        e.patternTimer = rand(2.5, 3.5) * rf;
        if (!e.counter?.broken) { G.flash = Math.max(G.flash, 0.18); G.flashColor = "255,70,105"; }
        Sound.bossShot(e.kind, "special");
      }
      return;
    }

    if (e.shotTimer <= 0) {
      const p = e.pattern % 3;
      if (p === 0) {
        const span = 3 + cyc;
        for (let i = -span; i <= span; i++) enemyShoot(e.x, e.y + e.r, Math.PI / 2 + i * 0.16, 260 * scale);
        if (e.rage >= 2) enemyShoot(rand(40 * scale, W - 40 * scale), 0, Math.PI / 2, 240 * scale);  // 絕死：扇形同時落雨
        e.shotTimer = 0.9 * rf;
      } else if (p === 1) {
        enemyShootAimed(e.x, e.y + e.r, 340 * scale);
        e.shotTimer = 0.32 * rf;
      } else {
        const lanes = e.rainXs && e.rainXs.length ? e.rainXs : [rand(40 * scale, W - 40 * scale)];
        const lane = e.rainIndex % lanes.length, laneX = lanes[lane], rainSlot = lane % 5 - 2;
        e.rainIndex++;
        e.shotTimer = 0.18 * rf;
        if (!e.counter?.broken || e.counter.slot !== rainSlot) {
          enemyShoot(clamp(laneX + rand(-8, 8) * scale, 24 * scale, W - 24 * scale), -10 * scale, Math.PI / 2, 240 * scale, {
            kind: "crimsonRain", rainSlot, color: "#ff426f", r: 5.5 * scale,
          });
          Sound.bossShot(e.kind, "main");
        }
      }
      if (p !== 2) Sound.bossShot(e.kind, p === 0 ? "special" : "main");
    }
    if (e.patternTimer <= 0) {
      e.pattern++;
      if (e.pattern % 3 === 2) {
        const firstRed = G.bossNum === 1;
        const laneN = 7 + e.rage + cyc;
        const clearEdge = firstRed ? Math.min(W * .17, 61 * scale) : 0;
        const start = e.x <= W / 2 ? clearEdge : 0, gap = (W - clearEdge) / laneN;
        e.rainXs = [];
        for (let i = 0; i < laneN; i++) {
          e.rainXs.push(clamp(start + (i + 0.5) * gap + rand(-gap * 0.2, gap * 0.2), 24 * scale, W - 24 * scale));
        }
        // 打亂發射順序，保留彈幕壓力；所有落點仍已在蓄力動畫裡先預告。
        for (let i = e.rainXs.length - 1; i > 0; i--) {
          const j = randInt(0, i), tmp = e.rainXs[i]; e.rainXs[i] = e.rainXs[j]; e.rainXs[j] = tmp;
        }
        e.rainIndex = 0;
        if (firstRed) armCrimsonCounter(e);
        e.telegraphMax = firstRed ? 2.7 : .95;
        e.telegraph = e.telegraphMax;
        e.patternTimer = 0;
        e.shotTimer = e.telegraphMax;
        Sound.warn();
      } else {
        e.rainXs = null; e.rainIndex = 0; e.counter = null;
        if (e.counterDrill) {
          e.pattern = 1; e.patternTimer = .85; e.shotTimer = 1.0;
          e.hp = e.maxhp;
          return;
        }
        e.patternTimer = rand(2.5, 3.5) * rf; e.shotTimer = 0.3;
        if (e.pattern % 4 === 0) {
          spawnBossMinion(null, rand(60 * scale, W - 60 * scale));
          spawnBossMinion(null, rand(60 * scale, W - 60 * scale));
        }
      }
    }
  }
}

function enemyShoot(x, y, angle, speed, opts) {
  const cap = G.bossActive ? 600 : 160;
  if (ebullets.length >= cap) return;   // 普通波採較低 soft cap；魔王才保留大型彈幕額度
  const k = opts?.kind || "";
  const canBePink = !k || k === "graviton" || k === "fanShot" || k === "curveShot" || k === "crimsonRain" || k === "skimmerDrop" || k === "prism" || k === "mineShard";
  let pink = Boolean(opts?.pink);
  if (canBePink && !pink) {
    G.pinkShotSeq = (G.pinkShotSeq || 0) + 1;
    if (G.pinkShotSeq % 5 === 0) pink = true;
  }
  const b = Object.assign({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, r: 5 * scale }, opts || {});
  if (pink) {
    b.pink = true;
    b.color = "#ff4fa3";
    b.r = Math.max(b.r, 5.8 * scale);
    if (G.pinkShotSeq % 20 === 0) {
      b.heartPink = true;
      b.r = Math.max(b.r, 7.4 * scale);
    }
  }
  ebullets.push(b);
  return b;
}
function enemyShootAimed(x, y, speed, opts) {
  if (ebullets.length >= (G.bossActive ? 600 : 160)) return;
  const a = Math.atan2(player.y - y, player.x - x);
  return enemyShoot(x, y, a, speed, opts);
}

function spawnGravityRing(b, count, speed) {
  for (let i = 0; i < count; i++) {
    enemyShoot(b.x, b.y, (i / count) * TAU + (b.age || 0) * 0.35, speed * scale, {
      kind: "gravityShard", color: "#c9ff8e", r: 4.5 * scale, life: 4.2,
    });
  }
}
function spawnMineBurst(b) {
  for (const off of [-0.52, -0.26, 0, 0.26, 0.52]) {
    enemyShoot(b.x, b.y, Math.PI / 2 + off, 185 * scale, {
      kind: "mineShard", color: "#ffe38a", r: 4.8 * scale, life: 4.2,
    });
  }
  explode(b.x, b.y, "#ffd25a", 10, b.r * 1.3);
  Sound.enemyShot();
}

function updateEnemyBullet(b, dt) {
  b.age = (b.age || 0) + dt;
  if (b.kind === "crimsonKey") {
    // A short sideways ejection clears the hull; the rest is a straight,
    // predictable line. Muting audio or waiting off to the side is always viable.
    const t = Math.min(1, b.age / .32);
    b.x = b.fromX + (b.counter.laneX - b.fromX) * t * (2 - t);
  }
  if (b.curve || b.bounces > 0 || b.kind === "seeker") sampleWake(b, dt);

  if (b.kind === "seeker" && b.age > 0.35 && player) {
    const speed = Math.hypot(b.vx, b.vy) || 205 * scale;
    const desired = Math.atan2(player.y - b.y, player.x - b.x);
    let current = Math.atan2(b.vy, b.vx);
    const diff = ((desired - current + Math.PI * 3) % TAU) - Math.PI;
    current += clamp(diff, -b.turnRate * dt, b.turnRate * dt);
    b.vx = Math.cos(current) * speed; b.vy = Math.sin(current) * speed;
  }

  if (b.curve) {
    const a = b.curve * dt, c = Math.cos(a), s = Math.sin(a);
    const vx = b.vx * c - b.vy * s;
    b.vy = b.vx * s + b.vy * c; b.vx = vx;
  }

  if (b.kind === "gravity") {
    if (!b.settled) {
      const dx = b.targetX - b.x, dy = b.targetY - b.y, d = Math.hypot(dx, dy);
      if (d < 14 * scale || b.age >= b.settleAfter) {
        b.settled = true; b.vx = 0; b.vy = 0;
      }
    } else {
      const drag = Math.pow(0.90, dt * 60);
      b.vx *= drag; b.vy *= drag;
    }
    b.pulseTimer -= dt;
    if (b.pulseTimer <= 0) {
      spawnGravityRing(b, 8, 145);
      b.pulseTimer = 1.25;
    }
    if (player) {
      const dx = b.x - player.x, dy = b.y - player.y, d = Math.hypot(dx, dy) || 1;
      if (d < b.pullRadius) {
        const pull = b.pull * (1 - d / b.pullRadius) * dt;
        player.x += (dx / d) * pull; player.y += (dy / d) * pull;
      }
    }
  }

  b.x += b.vx * dt; b.y += b.vy * dt;

  if (b.bounces > 0) {
    if (b.x <= b.r && b.vx < 0) { b.x = b.r; b.vx = Math.abs(b.vx); b.bounces--; }
    else if (b.x >= W - b.r && b.vx > 0) { b.x = W - b.r; b.vx = -Math.abs(b.vx); b.bounces--; }
  }

  if (b.life != null) {
    b.life -= dt;
    if (b.life <= 0) {
      if (b.kind === "mine" && !b.finalBurst) { b.finalBurst = true; spawnMineBurst(b); }
      if (b.kind === "gravity" && !b.finalBurst) { b.finalBurst = true; spawnGravityRing(b, 12, 175); }
      b.dead = true;
    }
  }
}

function registerShotImpact(b, e) {
  const oldHp = e.hp;
  damageEnemy(e, b.dmg);
  if (e.hp >= oldHp || e.dead || (e.nextHitFx || 0) > G.time) return;
  e.nextHitFx = G.time + 0.045;
  // 彈著漫畫衝擊閃星 ＋ 飛濺火花 ＋ 浮動傷害數字 ＋ 微震手感
  if (particles.length < particleLimit()) {
    particles.push({ fx: "burst", x: b.x, y: b.y, vx: 0, vy: 0, life: 0.13, max: 0.13, size: 15 * scale, color: "#ffe066" });
    for (let i = 0; i < 5 && particles.length < particleLimit(); i++) {
      const a = rand(0, TAU), sp = rand(140, 290) * scale;
      particles.push({ fx: "dash", x: b.x, y: b.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, angle: a, life: 0.16, max: 0.16, size: rand(2.5, 4.0) * scale, color: i % 2 ? "#fff4c4" : "#ff9b42" });
    }
  }
  const dmgNum = Math.max(1, Math.round(b.dmg));
  if ((e.nextDmgNum || 0) <= G.time) {
    e.nextDmgNum = G.time + 0.11;
    texts.push({ x: b.x + rand(-10, 10) * scale, y: b.y - 6 * scale, text: String(dmgNum), life: 0.38, max: 0.38, color: dmgNum >= 5 ? "#ffaa44" : "#fff6d6", vy: -42 });
  }
  G.shake = Math.max(G.shake, e.type === "boss" ? 2.4 : 1.6);
  const armored = e.type === "boss" || e.type === "warden";
  Sound.impact?.(armored, G.combo);
  if (armored) Haptics.buzz?.(3);
  if (b.firework) {
    b.firework = false;
    const rad = 54 * scale, splash = b.dmg * 0.55;
    for (const other of enemies) {
      if (other !== e && !other.dead && Math.hypot(other.x - b.x, other.y - b.y) <= rad + other.r) {
        damageEnemy(other, splash);
      }
    }
    explode(b.x, b.y, choice(["#ff7cb8", "#ffd34d", "#7fe4ff"]), 10, 26 * scale);
    if (particles.length < particleLimit()) {
      particles.push({ fx: "shock", x: b.x, y: b.y, vx: 0, vy: 0, life: 0.24, max: 0.24, size: rad * 1.1, color: "#ff7cb8" });
    }
  }
}
function collisions() {
  // 玩家子彈 vs 敵彈（消彈：子彈本身不消耗，可繼續往前打敵人；無敵時間內不判定，避免無傷期間洗連段/分數）
  if (player.invuln <= 0) resolveBulletCancels();
  // 玩家子彈 vs 空投補給箱
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    let hitCrate = false;
    for (let c = crates.length - 1; c >= 0; c--) {
      if (!crates[c].dead && circleHit(b, crates[c])) {
        damageCrate(crates[c], b.dmg);
        if (b.pierce > 0) b.pierce--;
        else { bullets.splice(i, 1); hitCrate = true; }
        break;
      }
    }
    if (hitCrate) continue;
  }
  // 玩家子彈 vs 敵人（貫穿彈可穿過多個敵人，但每個敵人只吃一次傷害）
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    const elen = enemies.length;   // 快照：分裂碎片不會被同一發在同幀一起秒殺
    for (let j = 0; j < elen; j++) {
      const e = enemies[j];
      if (e.dead) continue;
      if (playerShotHitsEnemy(b, e)) {
        if (b.pierce > 0) {
          if (!b.hits) b.hits = new Set();
          if (b.hits.has(e)) continue;          // 同一發不重複打同一敵（避免重疊每幀重擊）
          b.hits.add(e);
          registerShotImpact(b, e);
          b.pierce--; continue;                 // 穿透剩餘數 -1，繼續往前找下一個敵人
        }
        registerShotImpact(b, e);
        bullets.splice(i, 1);
        break;
      }
    }
  }
  // 敵彈 vs 玩家（張開吸收渦流時，粉紅彈幕不會傷人）
  for (let i = ebullets.length - 1; i >= 0; i--) {
    const eb = ebullets[i];
    if (circleHit(eb, { x: player.x, y: player.y, r: player.r * 0.7 })) {
      ebullets.splice(i, 1);
      if (eb.pink && player.absorbing) {
        absorbPinkBullet(eb);
      } else {
        hitPlayer("bullet");
      }
    }
  }
  // 敵人 vs 玩家 (撞擊)：快照長度，避免 splitter 撞擊死亡噴出的碎片在同幀被納入本次判撞
  const enN = enemies.length;
  for (let i = 0; i < enN; i++) {
    const e = enemies[i];
    if (e.dead) continue;
    const soft = earlyCollisionSoftActive() && e.type !== "boss";
    const enemyBody = soft ? { x: e.x, y: e.y, r: e.r * 0.68 } : e;
    const playerBody = { x: player.x, y: player.y, r: player.r * (soft ? 0.58 : 0.8) };
    if (circleHit(enemyBody, playerBody)) {
      if (e.type === "boss") { hitPlayer("boss"); }
      else { damageEnemy(e, 99); hitPlayer("collision"); }
    }
  }
  // 道具 vs 玩家
  for (let i = powerups.length - 1; i >= 0; i--) {
    if (circleHit(powerups[i], { x: player.x, y: player.y, r: player.r * 1.6 })) {
      applyPowerup(powerups[i].type);
      powerups.splice(i, 1);
    }
  }
}

function updateParticles(dt) {
  const drag = Math.pow(0.96, dt * 60);
  for (const p of particles) {
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= drag; p.vy *= drag;
    p.life -= dt;
  }
  compact(particles, (p) => p.life > 0);
}
function updateTexts(dt) {
  for (const t of texts) { t.y += t.vy * dt; t.life -= dt; }
  compact(texts, (t) => t.life > 0);
}

// ---------- 繪製 ----------
function render() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (G.state === "intro") {
    drawIntro();
    drawUiFx();
    drawVintageFilmOverlay();
    return;
  }
  // 背景（漸層快取，resize 或換關主題時重建）
  const zi = zoneOf(G.wave);
  if (!bgGrad || bgZone !== zi) {
    bgZone = zi;
    const z = ZONES[zi];
    bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, z.bg[0]);
    bgGrad.addColorStop(0.5, z.bg[1]);
    bgGrad.addColorStop(1, z.bg[2]);
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);
  drawMapLayer();
  drawStars();
  drawMapMotion();
  if (G.state === "playing" || G.state === "paused" || G.state === "levelup" || G.state === "tutorial") {
    ctx.fillStyle = "rgba(12, 16, 26, 0.22)";
    ctx.fillRect(0, 0, W, H);
  }

  // 世界 (含震動)
  ctx.save();
  if (G.shake > 0) ctx.translate(rand(-G.shake, G.shake), rand(-G.shake, G.shake));
  drawPowerups();
  drawCrates();
  drawEnemies();
  drawParticles();
  drawBullets();
  drawSuperTech();
  drawBeam();
  drawEnemyBullets();
  if (G.state === "playing" || G.state === "paused" || G.state === "levelup" || G.state === "tutorial") {
    if (player) { drawPlayer(); drawPartnerAircraft(); }
  }
  drawTexts();
  ctx.restore();

  // 閃光與 Overdrive 復古暖金染色
  if (G.overdriveActive && G.state === "playing") {
    ctx.fillStyle = "rgba(234, 180, 61, 0.085)";
    ctx.fillRect(0, 0, W, H);
  }
  if (G.flash > 0) {
    ctx.fillStyle = "rgba(" + G.flashColor + "," + (G.flash * 0.5) + ")";
    ctx.fillRect(0, 0, W, H);
  }

  // HUD / 畫面
  if (G.state === "playing" || (G.state === "paused" && pausedFrom === "playing") || G.state === "levelup") drawHUD();
  if (G.state === "menu") drawMenu();
  if (G.state === "story") drawStorySelect();
  if (G.state === "cutscene") drawCutscene();
  if (G.state === "shop") drawShop();
  if (G.state === "paused") drawPaused();
  if (G.state === "gameover") drawGameOver();
  if (G.state === "enterscore") drawEnterScore();
  if (G.state === "leaderboard") drawLeaderboard();
  if (G.state === "achievements") drawAchievements();
  if (G.state === "levelup") drawDraft();
  if (G.state === "hangar") drawHangar();
  if (G.state === "tutorial") drawTutorial();
  if (G.banner && G.state === "playing") drawBanner();
  if (G.alertBannerT > 0 && G.state === "playing") drawAlertOverlay();
  if (G.switchBannerT > 0 && G.state === "playing") drawSwitchOverlay();
  if (G.clearBannerT > 0 && G.state === "playing") drawClearOverlay();
  if (G.heroIntro && G.state === "playing") drawHeroIntroCard();
  if (G.bossActive && G.state === "playing") drawBossIntroCard();
  if (G.ultCutin && G.state === "playing") drawUltCutin();
  if (G.state !== "enterscore") drawAchToasts();
  drawUiFx();
  drawVintageFilmOverlay();
}

let vignetteCache = null, vignetteW = 0, vignetteH = 0;
function drawVintageFilmOverlay() {
  // 1930s celluloid film look: warm sepia glaze, 12fps stepped film grain, delicate scratches,
  // corner projector vignette, and classic cartoon iris-fade during stage warps.
  ctx.save();
  ctx.fillStyle = "rgba(205, 155, 85, 0.055)";
  ctx.fillRect(0, 0, W, H);

  if (!filmGrainPattern) filmGrainPattern = ctx.createPattern(filmGrainCanvas, "repeat");
  if (filmGrainPattern) {
    const f = Math.floor(G.time * 12);
    const ox = ((f * 53) % 128) - 128;
    const oy = ((f * 89) % 128) - 128;
    ctx.save();
    ctx.globalAlpha = 0.065;
    ctx.translate(ox, oy);
    ctx.fillStyle = filmGrainPattern;
    ctx.fillRect(-ox, -oy, W + 256, H + 256);
    ctx.restore();
  }

  // Subtle vertical celluloid scratch & dust specks stepped at 12fps (kept faint so bullets stay clear).
  const tick = Math.floor(G.time * 12);
  if (tick % 5 === 0 || tick % 7 === 0) {
    const h = Math.sin(tick * 19.31) * 43758.5453;
    const frac = h - Math.floor(h);
    const sx = (0.08 + frac * 0.84) * W;
    ctx.strokeStyle = frac > 0.5 ? "rgba(246, 231, 193, 0.08)" : "rgba(30, 20, 14, 0.08)";
    ctx.lineWidth = Math.max(1, 0.9 * scale);
    ctx.beginPath();
    ctx.moveTo(sx, 0); ctx.lineTo(sx + (frac - 0.5) * 4 * scale, H);
    ctx.stroke();
  }
  if (tick % 3 === 0) {
    const h = Math.sin(tick * 71.17) * 19341.73;
    const fx = (h - Math.floor(h)) * W;
    const h2 = Math.sin(tick * 37.91) * 28411.19;
    const fy = (h2 - Math.floor(h2)) * H;
    ctx.fillStyle = "rgba(30, 20, 14, 0.10)";
    ctx.beginPath(); ctx.arc(fx, fy, 1.3 * scale, 0, TAU); ctx.fill();
  }

  // Cached radial corner vignette (rebuilt only on resize).
  if (!vignetteCache || vignetteW !== W || vignetteH !== H) {
    vignetteW = W; vignetteH = H;
    const r = Math.hypot(W, H) * 0.56;
    vignetteCache = ctx.createRadialGradient(W * 0.5, H * 0.5, r * 0.44, W * 0.5, H * 0.5, r);
    vignetteCache.addColorStop(0, "rgba(24, 14, 7, 0)");
    vignetteCache.addColorStop(0.72, "rgba(24, 14, 7, 0.12)");
    vignetteCache.addColorStop(1, "rgba(20, 11, 5, 0.40)");
  }
  ctx.fillStyle = vignetteCache;
  ctx.fillRect(0, 0, W, H);

  // Classic 1930s cartoon iris-out / iris-in during warp transitions.
  if (G.warpT > 0) {
    const p = clamp(G.warpT / 0.9, 0, 1);
    const irisAlpha = Math.sin(p * Math.PI) * 0.55;
    if (irisAlpha > 0.02) {
      const maxR = Math.hypot(W, H) * 0.58;
      const holeR = maxR * (1 - Math.sin(p * Math.PI) * 0.72);
      ctx.fillStyle = "rgba(22, 13, 6, " + irisAlpha.toFixed(3) + ")";
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      ctx.arc(player ? player.x : W * 0.5, player ? player.y : H * 0.72, Math.max(12, holeR), 0, TAU, true);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawStars() {
  const zone = ZONES[zoneOf(G.wave)], zoneStar = zone.star;
  const palette = [zoneStar, "#fbf0d2", "#a8d2c6", "#f2cf8d"];
  const rawWarp = clamp(G.warpT / 0.75, 0, 1);
  const warp = rawWarp * rawWarp * (3 - 2 * rawWarp);
  const starVis = (zone.starAlpha || 0) + warp * (1 - (zone.starAlpha || 0));
  const warpTrails = [9, 24, 52];
  ctx.save();
  ctx.lineCap = "round";
  for (const s of stars) {
    const color = palette[s.tint];
    const pulse = 0.88 + Math.sin(G.time * s.twinkle + s.phase) * 0.12;
    const len = s.trail + warp * warpTrails[s.layer] * scale;
    if (len > 1.05) {
      ctx.strokeStyle = color;
      if (warp > 0.05 && len > 6 * scale) {
        // 兩段式衰減：長尾細淡、靠近星體的前段較亮，避免整條像等粗的白線。
        ctx.globalAlpha = s.a * pulse * (0.1 + warp * 0.13) * starVis;
        ctx.lineWidth = Math.max(0.32, s.r * 0.34);
        ctx.beginPath();
        ctx.moveTo(s.x - s.dirX * len, s.y - s.dirY * len);
        ctx.lineTo(s.x, s.y); ctx.stroke();
        ctx.globalAlpha = s.a * pulse * (0.32 + warp * 0.3) * starVis;
        ctx.lineWidth = Math.max(0.45, s.r * (0.62 + warp * 0.2));
        ctx.beginPath();
        ctx.moveTo(s.x - s.dirX * len * 0.3, s.y - s.dirY * len * 0.3);
        ctx.lineTo(s.x, s.y); ctx.stroke();
      } else {
        ctx.globalAlpha = s.a * pulse * 0.34 * starVis;
        ctx.lineWidth = Math.max(0.42, s.r * 0.52);
        ctx.beginPath();
        ctx.moveTo(s.x - s.dirX * len, s.y - s.dirY * len);
        ctx.lineTo(s.x, s.y); ctx.stroke();
      }
    }
    ctx.fillStyle = color;
    ctx.globalAlpha = Math.min(0.92, s.a * pulse * (1 + warp * 0.12)) * starVis;
    const rr = s.r * (1 + warp * 0.12);
    ctx.beginPath(); ctx.arc(s.x, s.y, rr, 0, TAU); ctx.fill();
    if (s.glint && warp < 0.35) {
      const gl = s.r * (s.layer === 2 ? 3.3 : 2.5);
      ctx.strokeStyle = color; ctx.globalAlpha = s.a * pulse * 0.28 * starVis; ctx.lineWidth = 0.45 * scale;
      ctx.beginPath();
      ctx.moveTo(s.x - gl, s.y); ctx.lineTo(s.x + gl, s.y);
      ctx.moveTo(s.x, s.y - gl); ctx.lineTo(s.x, s.y + gl);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawPlayerAtlasShip(s, tier, shipId, hull, skinId) {
  if (!spriteAtlasReady("player")) return false;
  const id = Object.prototype.hasOwnProperty.call(PLAYER_SPRITE_INDEX, shipId) ? shipId : "vanguard";
  const index = PLAYER_SPRITE_INDEX[id];
  const visualScale = 1 + tier * 0.045;
  const engines = PLAYER_ENGINE_PORTS[id];
  // Animate the two cel-painted exhausts on twos. The root stays inside the
  // nozzle as the flame tip alternates between the short and long drawings.
  ctx.save();
  ctx.scale(s * visualScale, s * visualScale);
  ctx.shadowBlur = 0;
  const beat = Math.floor(G.time * 12);
  for (let i = 0; i < engines.length; i++) {
    const ex = engines[i], tip = 25.5 + (beat + i) % 3 * 1.7 + tier * 0.7;
    ctx.strokeStyle = FX_INK; ctx.lineWidth = 1.8; ctx.lineJoin = "round";
    ctx.fillStyle = "#e68a3e";
    ctx.beginPath();
    ctx.moveTo(ex - 2.8, 16); ctx.lineTo(ex + 2.8, 16);
    ctx.quadraticCurveTo(ex + 4.3, 23, ex, tip);
    ctx.quadraticCurveTo(ex - 4, 23, ex - 2.8, 16); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#fbf0d2"; ctx.beginPath(); ctx.moveTo(ex - 1.6, 17);
    ctx.lineTo(ex + 1.6, 17); ctx.lineTo(ex, tip - 3); ctx.fill();
  }
  ctx.restore();

  ctx.save();
  ctx.shadowBlur = 0;
  const dw = 62 * s * visualScale, dh = 62 * s * visualScale;
  drawAircraftRimHalo("player", index, dw, dh, true, "rgba(255, 240, 178, 0.36)");
  drawAtlasCell("player", index, dw, dh, false, false, skinId || Meta.equippedSkin);
  draw3DFuselageSheen(dw, dh, player ? player.bank : 0, true, 0);
  drawPropellerBlur(0, -dh * 0.37, dw * 0.24, G.time);
  ctx.restore();

  // Inked wing rivets, wing stripes and a brass cockpit surround mark each tier.
  if (tier >= 1) {
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.fillStyle = tier >= 3 ? "#eab43d" : "#f6e7c1";
    ctx.strokeStyle = FX_INK; ctx.lineWidth = 1.3 * s;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(side * (13 + tier * 1.1) * s, 8 * s, 1.5 * s, (3 + tier * 0.35) * s, 0, 0, TAU); ctx.fill(); ctx.stroke();
    }
    if (tier >= 2) {
      ctx.strokeStyle = "rgba(246, 231, 193, 0.85)"; ctx.lineWidth = 1.15 * s;
      ctx.beginPath(); ctx.moveTo(-17 * s, 5 * s); ctx.lineTo(-8 * s, 1 * s);
      ctx.moveTo(17 * s, 5 * s); ctx.lineTo(8 * s, 1 * s); ctx.stroke();
    }
    if (tier >= 3) {
      ctx.fillStyle = "#eab43d";
      for (const side of [-1, 1]) {
        ctx.beginPath(); ctx.arc(side * (20 + tier) * s, 6 * s, 1.8 * s, 0, TAU); ctx.fill();
      }
    }
    if (tier >= 4) {
      ctx.strokeStyle = "#eab43d"; ctx.lineWidth = 1.8 * s;
      ctx.globalAlpha = 0.72 + Math.sin(G.time * 8) * 0.18;
      ctx.beginPath(); ctx.arc(0, -2 * s, 6.2 * s, 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }
  return true;
}

function drawShip(x, y, s, color, shipId) {
  ctx.save();
  ctx.translate(x, y);
  if (drawPlayerAtlasShip(s * 0.62, 0, shipId || Meta.selected, color)) {
    ctx.restore();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(0, -14 * s);
  ctx.lineTo(11 * s, 11 * s);
  ctx.lineTo(0, 6 * s);
  ctx.lineTo(-11 * s, 11 * s);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -1 * s, 3.4 * s, 0, TAU);
  ctx.fillStyle = "#c93b2b";
  ctx.fill();
  ctx.restore();
}

// 玩家戰機：依進化階段 0..4 改變外型（越升越帥）；hull 可指定機體主色（不同戰機）
function drawPlayerShip(s, tier, hull, shipId, skinId) {
  if (drawPlayerAtlasShip(s, tier, shipId || Meta.selected, hull, skinId)) return;
  const HULL = hull || "#5fa89b", HULL2 = "#f6e7c1", GOLD = "#eab43d", COCK = "#c93b2b", WHITE = "#fbf0d2";
  // 引擎尾焰光點（階段越高引擎越多）
  const engines = SHIP_ENGINES[tier];
  ctx.fillStyle = GOLD;
  for (const ex of engines) { ctx.beginPath(); ctx.ellipse(ex * s, 12 * s, 2 * s, 4.5 * s, 0, 0, TAU); ctx.fill(); }

  // 機翼
  if (tier >= 2) {
    ctx.fillStyle = tier >= 4 ? GOLD : HULL;
    const wspan = (tier >= 4 ? 21 : tier >= 3 ? 17 : 14) * s, wy = 8 * s;
    ctx.beginPath();
    ctx.moveTo(0, -2 * s); ctx.lineTo(wspan, wy); ctx.lineTo(wspan * 0.5, wy + 5 * s);
    ctx.lineTo(0, 4 * s); ctx.lineTo(-wspan * 0.5, wy + 5 * s); ctx.lineTo(-wspan, wy);
    ctx.closePath(); ctx.fill();
  } else if (tier === 1) {
    ctx.fillStyle = HULL;
    ctx.beginPath();
    ctx.moveTo(8 * s, 2 * s); ctx.lineTo(13 * s, 11 * s); ctx.lineTo(6 * s, 8 * s); ctx.closePath();
    ctx.moveTo(-8 * s, 2 * s); ctx.lineTo(-13 * s, 11 * s); ctx.lineTo(-6 * s, 8 * s); ctx.closePath();
    ctx.fill();
  }
  // 側引擎艙（旗艦）
  if (tier >= 4) {
    ctx.fillStyle = HULL2;
    ctx.fillRect(-7.5 * s, 5 * s, 4 * s, 9 * s);
    ctx.fillRect(3.5 * s, 5 * s, 4 * s, 9 * s);
  }
  // 主機身
  const noseY = (tier >= 3 ? -17 : -14) * s;
  ctx.fillStyle = HULL;
  ctx.beginPath();
  ctx.moveTo(0, noseY); ctx.lineTo(11 * s, 11 * s); ctx.lineTo(0, 6 * s); ctx.lineTo(-11 * s, 11 * s);
  ctx.closePath(); ctx.fill();
  // 機身脊線高光
  ctx.fillStyle = tier >= 3 ? WHITE : HULL2;
  ctx.beginPath();
  ctx.moveTo(0, noseY + 1 * s); ctx.lineTo(3 * s, 6 * s); ctx.lineTo(-3 * s, 6 * s); ctx.closePath(); ctx.fill();
  // 翼尖砲（金）
  if (tier >= 3) {
    ctx.fillStyle = GOLD;
    const wx = (tier >= 4 ? 21 : 17) * s, wy = 7 * s;
    ctx.fillRect(wx - 2 * s, wy, 3 * s, 7 * s);
    ctx.fillRect(-wx - 1 * s, wy, 3 * s, 7 * s);
  }
  // 駕駛艙 / 能量核心
  ctx.fillStyle = COCK;
  ctx.beginPath(); ctx.arc(0, -1 * s, (tier >= 4 ? 4.2 : 3.4) * s, 0, TAU); ctx.fill();
  if (tier >= 4) {
    ctx.strokeStyle = GOLD; ctx.lineWidth = 1.4 * s;
    ctx.beginPath(); ctx.arc(0, -1 * s, 6.5 * s, 0, TAU); ctx.stroke();
  }
}

function drawWingmen() {
  for (const w of wingmen) {
    const s = scale * (w.slot === 1 ? 1.18 : 0.96);
    const bob = Math.sin(w.phase + w.side) * 2.2 * scale;
    const bank = w.bank || 0;
    const pIdx = Object.prototype.hasOwnProperty.call(PLAYER_SPRITE_INDEX, Meta.selected) ? PLAYER_SPRITE_INDEX[Meta.selected] : 0;
    const ws = s * 0.72 * (1 + Math.min(2, player.tier) * 0.045) * 62;
    ctx.save();
    ctx.translate(w.x, w.y + bob);
    drawAircraftShadow("player", pIdx, ws, ws, bank, 22 * scale, bank * 0.62);
    ctx.rotate(bank * 0.62);
    ctx.scale(1 - Math.abs(bank) * 0.40, 1);
    ctx.shadowBlur = 0;
    const rasterWingman = drawPlayerAtlasShip(s * 0.72, Math.min(2, player.tier), Meta.selected, player.color);
    if (!rasterWingman) {
    // 小型推進器與尾焰
    ctx.fillStyle = "#ffd34d";
    ctx.beginPath(); ctx.ellipse(0, 8 * s, 1.8 * s, 4.5 * s, 0, 0, TAU); ctx.fill();
    // 實體機身：外張機翼 + 尖鼻，輪廓刻意與主機不同，讀起來像護航機而非裝飾光點
    ctx.fillStyle = player.color || "#5fa89b";
    ctx.beginPath();
    ctx.moveTo(0, -12 * s); ctx.lineTo(8 * s, 8 * s); ctx.lineTo(2.5 * s, 5 * s);
    ctx.lineTo(0, 10 * s); ctx.lineTo(-2.5 * s, 5 * s); ctx.lineTo(-8 * s, 8 * s);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#f6e7c1";
    ctx.beginPath(); ctx.moveTo(0, -10 * s); ctx.lineTo(2 * s, 5 * s); ctx.lineTo(-2 * s, 5 * s); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#c93b2b";
    ctx.beginPath(); ctx.arc(0, 0, 2.2 * s, 0, TAU); ctx.fill();
    }
    // 開火瞬間在機首閃一下，讓「這台僚機正在射擊」一眼可見
    if (w.fireFlash > 0) {
      ctx.globalAlpha = clamp(w.fireFlash / 0.09, 0, 1);
      ctx.translate(0, (rasterWingman ? -17 : -13) * s);
      ctx.strokeStyle = "#37263b"; ctx.lineWidth = 1.2 * s;
      ctx.fillStyle = "#ffde73";
      ctx.beginPath(); ctx.moveTo(0, -6 * s); ctx.lineTo(1.4 * s, -1.4 * s);
      ctx.lineTo(4.3 * s, 0); ctx.lineTo(1.2 * s, 1.7 * s);
      ctx.lineTo(0, 4 * s); ctx.lineTo(-1.4 * s, 1.4 * s);
      ctx.lineTo(-4.3 * s, 0); ctx.lineTo(-1.6 * s, -1.5 * s); ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
}

function drawPlayer() {
  const blink = player.invuln > 0 && Math.floor(player.invuln * 12) % 2 === 0;
  if (blink) return;
  const altBob = Math.sin(G.time * 3.2);
  let s = scale * 1.66, glow = 6;
  if (player.evolveT > 0) { const k = player.evolveT / 0.7; s *= 1 + 0.18 * k; glow = 6 + 16 * k; }
  // 粉色發條吸收渦流環（鬆手／按住空白鍵張開）
  if (player.absorbing && G.state === "playing") {
    const rot = G.time * 4.5, vr = (106 + Math.sin(G.time * 10) * 6) * scale;
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.fillStyle = "rgba(255, 79, 163, 0.10)";
    ctx.beginPath(); ctx.arc(0, 0, vr, 0, TAU); ctx.fill();
    ctx.rotate(rot);
    ctx.strokeStyle = "#ff4fa3"; ctx.lineWidth = 2.4 * scale;
    ctx.setLineDash([12 * scale, 10 * scale]);
    ctx.beginPath(); ctx.arc(0, 0, vr, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    // 發條渦流旋轉星芒
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      ctx.fillStyle = i % 2 ? "#ffd34d" : "#ff89c4";
      ctx.beginPath(); ctx.arc(Math.cos(a) * vr * 0.74, Math.sin(a) * vr * 0.74, 3.2 * scale, 0, TAU); ctx.fill();
    }
    ctx.restore();
    // 粉彈牽引能量絲帶：直觀呈現每顆粉紅子彈正被吸入機身能量核心
    ctx.save();
    for (const b of ebullets) {
      if (!b.pink || b.dead) continue;
      const dx = player.x - b.x, dy = player.y - b.y;
      if (dx * dx + dy * dy <= 140 * scale * 140 * scale) {
        ctx.strokeStyle = "rgba(255, 137, 196, 0.72)";
        ctx.lineWidth = 2.0 * scale;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.quadraticCurveTo((b.x + player.x) / 2 + dy * 0.16, (b.y + player.y) / 2 - dx * 0.16, player.x, player.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  drawWingmen();
  const bank = player.bank || 0;
  const visScale = 1 + player.tier * 0.045;
  const pIdx = Object.prototype.hasOwnProperty.call(PLAYER_SPRITE_INDEX, Meta.selected) ? PLAYER_SPRITE_INDEX[Meta.selected] : 0;
  ctx.save();
  ctx.translate(player.x, player.y + altBob * 2.2 * scale);
  // 高空地面投影黑影（立刻拉出戰機與地面的懸浮立體高度差）
  drawAircraftShadow("player", pIdx, 62 * s * visScale, 62 * s * visScale, bank, (28 + altBob * 4) * scale, bank * 0.62);
  // 3D 橫滾透視壓縮：轉彎時單側機翼朝鏡頭立起、視覺寬度立體縮窄
  ctx.rotate(bank * 0.62);
  ctx.scale((1 - Math.abs(bank) * 0.44) * (1 + altBob * 0.03), 1 + altBob * 0.03);
  if (G.heroIntro) ctx.scale(player.introSX || 1, player.introSY || 1);
  drawSkinAura(0, 0, s, Meta.equippedSkin, G.time);
  ctx.shadowColor = player.evolveT > 0 ? "#eab43d" : "rgba(246, 231, 193, 0.45)"; ctx.shadowBlur = glow;
  drawPlayerShip(s, player.tier, player.color, Meta.selected, Meta.equippedSkin);
  ctx.restore();
  // 護盾環 (復古雙線墨環)
  if (player.shield > 0) {
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.r * 2.55, 0, TAU);
    ctx.strokeStyle = "rgba(30, 20, 14, 0.55)";
    ctx.lineWidth = 4 + player.shield;
    ctx.stroke();
    ctx.strokeStyle = "rgba(148, 214, 196, " + (0.55 + 0.15 * player.shield) + ")";
    ctx.lineWidth = 2 + player.shield * 0.6;
    ctx.stroke();
  }
  // 真正受擊判定集中在機身中心；高壓彈幕時外圍加一道亮金安全重心光圈（源自實戰影片 #13）。
  ctx.save();
  if (player.absorbing || G.bossActive) {
    ctx.strokeStyle = "rgba(255, 211, 77, 0.55)"; ctx.lineWidth = 1.6 * scale;
    ctx.beginPath(); ctx.arc(player.x, player.y, player.r * 1.95, 0, TAU); ctx.stroke();
  }
  ctx.fillStyle = FX_INK;
  ctx.beginPath(); ctx.arc(player.x, player.y, 4.2 * scale, 0, TAU); ctx.fill();
  ctx.fillStyle = G.wave <= 2 ? "#fbf0d2" : "#f0d48a";
  ctx.beginPath(); ctx.arc(player.x, player.y, 2.2 * scale, 0, TAU); ctx.fill();
  // 戰機頭頂隨身小護盾徽章 ＋ 聚焦徽章（源自實機影片 #35/#47）
  if (player.shield > 0 || (player.focusT || 0) > 0) {
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = "900 " + (11 * scale) + "px " + FONT_UI;
    const badge = (player.shield > 0 ? "🛡".repeat(player.shield) : "") + ((player.focusT || 0) > 0 ? " ◎" : "");
    ctx.lineWidth = 3 * scale; ctx.strokeStyle = FX_INK;
    ctx.strokeText(badge.trim(), player.x, player.y - 36 * scale);
    ctx.fillStyle = (player.focusT || 0) > 0 ? "#7af0ff" : "#ffd34d";
    ctx.fillText(badge.trim(), player.x, player.y - 36 * scale);
  }
  ctx.restore();
}

const FX_INK = "#21150f";
const FX_PAPER = "#fbf0d2";
function inkFill(color) {
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = FX_INK;
  ctx.stroke();
}
function pip(x, y, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(x, y, radius, 0, TAU); ctx.fill();
}
// An asymmetric cut-paper flash. The same silhouette reads at muzzle and explosion sizes.
const FLASH_VERTS = [[0.02,-1], [0.19,-0.38], [0.74,-0.74], [0.52,-0.13], [1,0.01],
  [0.46,0.20], [0.67,0.72], [0.13,0.42], [-0.16,0.93], [-0.28,0.36],
  [-0.86,0.56], [-0.55,0.12], [-1,-0.13], [-0.38,-0.31], [-0.54,-0.83], [-0.13,-0.48]];
function flashPath(x, y, rx, ry) {
  ctx.beginPath();
  for (let i = 0; i < FLASH_VERTS.length; i++) {
    const v = FLASH_VERTS[i];
    if (i) ctx.lineTo(x + v[0] * rx, y + v[1] * ry);
    else ctx.moveTo(x + v[0] * rx, y + v[1] * ry);
  }
  ctx.closePath();
}
// Two real historical points only for steering/ricocheting rounds; the other
// streaks use velocity. Tail art never enlarges the damage/cancel circles.
function sampleWake(b, dt) {
  b.wakeT = (b.wakeT || 0) - dt;
  if (b.wakeT > 0) return;
  b.wakeT = .050;
  b.wakeX2 = b.wakeX1; b.wakeY2 = b.wakeY1;
  b.wakeX1 = b.x; b.wakeY1 = b.y;
}
function drawWake(b, r, hostile) {
  const speed = Math.hypot(b.vx, b.vy);
  if (speed < 10 || b.kind === "mine" || b.kind === "gravity") return;
  const ux = b.vx / speed, uy = b.vy / speed;
  const len = clamp(speed * (hostile ? .085 : .070), r * 2.5, r * (hostile ? 4.6 : 7.5));
  const w = r * (hostile ? .64 : .69), nx = -uy * w, ny = ux * w;
  let tx = -ux * len, ty = -uy * len, cx = tx * .50, cy = ty * .50;
  if (b.wakeX2 != null) {
    tx = b.wakeX2 - b.x; ty = b.wakeY2 - b.y;
    cx = b.wakeX1 - b.x; cy = b.wakeY1 - b.y;
  }
  ctx.beginPath(); ctx.moveTo(nx, ny);
  ctx.quadraticCurveTo(cx + nx*.56, cy + ny*.56, tx, ty);
  ctx.quadraticCurveTo(cx - nx*.56, cy - ny*.56, -nx, -ny);
  ctx.closePath();
  const skinWake = !hostile && !b.fromWing && !b.hom ? Meta.skinDef().wakeColor : null;
  ctx.fillStyle = hostile ? "rgba(209, 76, 56, 0.56)" : b.fromWing || b.hom ? "rgba(234, 180, 61, 0.72)" : (skinWake || "rgba(116, 196, 182, 0.72)");
  ctx.fill();
}
function drawBullets() {
  ctx.save();
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  if (player && player.muzzleAt != null && G.state !== "menu") {
    const t = (G.time - player.muzzleAt) / 0.095;
    if (t >= 0 && t < 1) {
      const k = Math.sin(Math.PI * (0.14 + t * 0.86));
      ctx.lineWidth = 1.45 * scale;
      if (player.muzzleAccent) {
        // 雙尖槍焰對準真正的切分音，靜音時也分得出這一發，範圍只限機鼻。
        for (const side of [-1, 1]) {
          flashPath(player.x + side * 6.4 * scale, player.y - (36 + k * 5.5) * scale,
            (3.8 + 3.8 * k) * scale, (7.5 + 12 * k) * scale);
          inkFill("#a8dcd2");
        }
      } else {
        flashPath(player.x, player.y - (35 + k * 5) * scale, (5 + 5 * k) * scale, (5.5 + 11 * k) * scale);
        inkFill("#eab43d");
      }
      pip(player.x, player.y - 38 * scale, 3.1 * scale, FX_PAPER);
    }
  }
  for (const b of bullets) {
    const r = Math.max(b.fromWing ? 5.2 : 6.0, b.r * (b.fromWing ? 1.25 : 1.52));
    ctx.save(); ctx.translate(b.x, b.y);
    drawWake(b, r, false);
    // Artwork points up in local space. The missile's nose follows its steering curve.
    ctx.rotate(Math.atan2(b.vx, -b.vy));
    ctx.lineWidth = Math.max(1.65, 1.95 * scale);
    if (b.hom) {
      ctx.beginPath(); ctx.moveTo(-0.45*r, r); ctx.lineTo(0, 2.7*r); ctx.lineTo(0.45*r, r);
      inkFill("#d96b38");
      ctx.beginPath(); ctx.moveTo(0, -1.5*r); ctx.quadraticCurveTo(1.1*r, -0.7*r, 0.7*r, 0.4*r);
      ctx.lineTo(r, 1.45*r); ctx.lineTo(0, r); ctx.lineTo(-r, 1.45*r); ctx.lineTo(-0.7*r, 0.4*r);
      ctx.quadraticCurveTo(-1.1*r, -0.7*r, 0, -1.5*r);
      inkFill(b.tint || "#eab43d"); pip(0, -0.27*r, 0.42*r, "#2a4743"); pip(-r*.11, -r*.38, r*.15, FX_PAPER);
    } else {
      const wing = b.fromWing;
      const len = r * (wing ? 1.32 : 1.72);
      // Arrowhead, clipped shoulders and a flat ink keel: separate from round hostile pearls.
      ctx.beginPath(); ctx.moveTo(0, -len); ctx.lineTo(r*.91, -r*.25);
      ctx.lineTo(r*.67,r*.59); ctx.lineTo(r*.25,r*.39); ctx.lineTo(0,len);
      ctx.lineTo(-r*.25,r*.39); ctx.lineTo(-r*.67,r*.59); ctx.lineTo(-r*.91,-r*.25);
      inkFill(b.tint || (wing ? "#eab43d" : (Meta.skinDef().bulletColor || "#74c4b6")));
      ctx.fillStyle = FX_PAPER; ctx.beginPath(); ctx.moveTo(0,-len*.72);
      ctx.lineTo(r*.31,-r*.09); ctx.lineTo(0,b.pierce > 0 ? len*.75 : r*.44); ctx.lineTo(-r*.31,-r*.09); ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}
function drawBeam() {
  if (G.beamT <= 0 || !player) return;
  const elapsed = BEAM_TIME - G.beamT;
  const env = clamp(Math.min(elapsed / 0.10, G.beamT / 0.24), 0, 1);
  if (env <= 0) return;
  const w = BEAM_HALF_W * scale * env, x = player.x, muzzle = player.y - 12 * scale;
  ctx.save();
  ctx.translate(x, 0);
  ctx.lineJoin = "round"; ctx.lineWidth = 3.0 * scale;
  ctx.fillStyle = "#d97e38"; ctx.fillRect(-w, 0, w*2, muzzle);
  ctx.strokeStyle = FX_INK; ctx.strokeRect(-w, -4*scale, w*2, muzzle+4*scale);
  ctx.fillStyle = "#f2c65a"; ctx.fillRect(-w*0.76, 0, w*1.52, muzzle);
  // Advect the cream lightning zigzags toward the screen top.
  ctx.save(); ctx.beginPath(); ctx.rect(-w, 0, 2*w, muzzle); ctx.clip();
  const stride = 93 * scale, offset = (elapsed * 410 * scale) % stride;
  for (let y = -offset - stride; y < muzzle; y += stride) {
    ctx.fillStyle = FX_PAPER;
    ctx.beginPath(); ctx.moveTo(-w*0.38,y); ctx.lineTo(w*0.58,y);
    ctx.lineTo(-w*0.12,y+stride*0.36); ctx.lineTo(w*0.43,y+stride*0.29);
    ctx.lineTo(-w*0.46,y+stride); ctx.lineTo(w*0.02,y+stride*0.48); ctx.lineTo(-w*0.61,y+stride*0.57); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  flashPath(0,muzzle,w*1.18,w*0.74); inkFill("#eab43d");
  flashPath(0,muzzle,w*0.71,w*0.47); ctx.fillStyle = FX_PAPER; ctx.fill();
  ctx.restore();
}
function drawEnemyBullets() {
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (const b of ebullets) {
    // The opaque centre reads as dangerous; the casing/tracer is deliberately forgiving.
    // Collision and tutorial grazing still use b.r and the original pilot hit radius.
    const r = Math.max(6.1, b.r * (b.kind === "gravity" || b.kind === "mine" ? 1.22 : 1.45)), age = b.age || 0;
    const color = b.kind === "prism" ? "#d6829d" : b.color || "#d64f3a";
    ctx.save();
    ctx.translate(b.x, b.y);
    drawWake(b, r, true);
    ctx.lineWidth = Math.max(1.85, 2.15 * scale);
    if (b.kind === "gravity") {
      // Outer circle tracks the real pull radius. Keep the field open around other shots.
      ctx.strokeStyle = "#addb95"; ctx.globalAlpha = 0.52; ctx.setLineDash([5*scale, 10*scale]);
      ctx.beginPath(); ctx.arc(0, 0, b.pullRadius, 0, TAU); ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 1; ctx.rotate(age*2.2);
      ctx.beginPath(); ctx.arc(0,0,r,0,TAU); inkFill("#b2ea78");
      ctx.beginPath(); ctx.arc(0,0,r*0.66,-1,4.1); ctx.arc(0,0,r*0.27,4.1,1.6,true);
      ctx.strokeStyle = FX_INK; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0,0,r*1.6,r*0.53,-0.25,0.15,3.25); ctx.stroke();
    } else if (b.kind === "mine") {
      ctx.rotate(age*2.2); flashPath(0,0,r*1.14,r*1.14); inkFill("#ffaf4a");
      ctx.beginPath(); ctx.arc(0,0,r*0.60,0,TAU); inkFill("#ef626c");
      pip(-r*0.15,-r*0.15,r*0.2,FX_PAPER);
      ctx.strokeStyle = "#ffde79"; ctx.lineWidth = 1.2*scale; ctx.globalAlpha = 0.72;
      ctx.beginPath(); ctx.arc(0,0,r*(1.20 + 0.13*Math.sin(age*11)),0,TAU); ctx.stroke();
    } else if (b.kind === "crimsonKey" && b.owner.telegraph > 0 && b.owner.counter === b.counter) {
      // Two ivory rings and a pointed red core: not a coin, even in grayscale.
      const k = r * (1.06 + .05 * Math.sin(age * 14));
      for (const radius of [k * 1.17, k * .68]) {
        ctx.beginPath(); ctx.arc(0, 0, radius, 0, TAU);
        ctx.lineWidth = 4.0 * scale; ctx.strokeStyle = FX_INK; ctx.stroke();
        ctx.lineWidth = 1.85 * scale; ctx.strokeStyle = FX_PAPER; ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(0,-k*.67); ctx.lineTo(k*.41,-k*.06);
      ctx.lineTo(0,k*.77); ctx.lineTo(-k*.41,-k*.06); ctx.lineWidth = 1.45*scale; inkFill("#fa695d");
    } else if (b.kind === "shieldKey") {
      ctx.rotate(Math.sin(age*5)*0.25);
      ctx.beginPath(); ctx.moveTo(-r*0.25,-r*1.1); ctx.lineTo(r*0.65,-r*0.65); ctx.lineTo(r*0.65,0);
      ctx.lineTo(r*0.14,r*0.26); ctx.lineTo(r*0.14,r*0.62); ctx.lineTo(r*0.55,r*0.62);
      ctx.lineTo(r*0.55,r*0.99); ctx.lineTo(-r*0.28,r*0.99); ctx.lineTo(-r*0.28,r*0.26);
      ctx.lineTo(-r*0.82,0); ctx.lineTo(-r*0.84,-r*0.62); inkFill("#b6fa80");
      pip(-r*0.12,-r*0.46,r*0.24,FX_INK);
    } else if (b.kind === "prism" || b.kind === "mineShard") {
      ctx.rotate(Math.atan2(b.vx,-b.vy));
      ctx.beginPath(); ctx.moveTo(0,-r*1.22); ctx.lineTo(r,0); ctx.lineTo(0,r*1.22); ctx.lineTo(-r,0); inkFill(color);
      ctx.fillStyle = FX_PAPER; ctx.beginPath(); ctx.moveTo(0,-r*0.8); ctx.lineTo(-r*0.57,0); ctx.lineTo(0,r*0.55); ctx.closePath(); ctx.fill();
    } else if (b.kind === "seeker" || b.kind === "crimsonRain" || b.kind === "skimmerDrop") {
      ctx.rotate(Math.atan2(b.vx,-b.vy)); const seeker = b.kind === "seeker";
      ctx.beginPath(); ctx.moveTo(-r*0.46,r*0.6); ctx.lineTo(-r*0.25,r*2.4);
      ctx.lineTo(0,r*1.65); ctx.lineTo(r*0.24,r*2.7); ctx.lineTo(r*0.47,r*0.63);
      ctx.fillStyle = "#ffbb56"; ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(0,-r*1.24); ctx.quadraticCurveTo(r,-r*0.8,r*0.72,r*0.25);
      if (seeker) { ctx.lineTo(r*1.14,r*0.94); ctx.lineTo(0,r*0.68); ctx.lineTo(-r*1.14,r*0.94); }
      else ctx.quadraticCurveTo(r*0.4,r*1.13,-r*0.7,r*0.28);
      ctx.lineTo(-r*0.72,r*0.25); ctx.quadraticCurveTo(-r,-r*0.8,0,-r*1.24);
      inkFill(seeker ? "#fb865a" : "#ff647a"); pip(-r*0.15,-r*0.39,r*0.23,FX_PAPER);
    } else if (b.kind === "curveShot") {
      ctx.rotate(Math.atan2(b.vy,b.vx)); ctx.beginPath(); ctx.moveTo(-r*0.55,-r);
      ctx.quadraticCurveTo(r*1.8,0,-r*0.55,r); ctx.quadraticCurveTo(r*0.04,0,-r*0.55,-r); inkFill("#e5a7ff");
    } else if (b.pinkStar) {
      // 《發條特攻隊》Pink Star 定時生成粉星（源自實機影片 #49）
      const pulse = 1 + 0.14 * Math.sin(age * 12);
      ctx.strokeStyle = "rgba(255, 130, 196, 0.85)"; ctx.lineWidth = 1.8 * scale;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.48 * pulse, 0, TAU); ctx.stroke();
      ctx.rotate(age * 2.6);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU - Math.PI / 2, rad = i % 2 ? r * 0.56 : r * 1.24;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      inkFill("#ff5ca8");
      pip(0, 0, r * 0.34, FX_PAPER);
    } else if (b.heartPink) {
      // 《發條特攻隊》愛心超載粉彈：雙倍吸粉充能＋自動反擊雙追蹤金星（源自影片 #30）
      const pulse = 1 + 0.16 * Math.sin(age * 15);
      ctx.strokeStyle = "rgba(255, 211, 77, 0.85)"; ctx.lineWidth = 2.0 * scale;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.52 * pulse, 0, TAU); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, r * 0.95);
      ctx.bezierCurveTo(r * 1.25, r * 0.18, r * 1.15, -r * 0.98, 0, -r * 0.34);
      ctx.bezierCurveTo(-r * 1.15, -r * 0.98, -r * 1.25, r * 0.18, 0, r * 0.95);
      inkFill("#ff4fa3");
      pip(-r * 0.3, -r * 0.28, r * 0.24, FX_PAPER);
    } else if (b.pink) {
      // 《發條特攻隊》可吸收粉紅彈幕：雙層亮粉脈動光環 ＋ 旋轉星芒內核
      const pulse = 1 + 0.14 * Math.sin(age * 14);
      ctx.strokeStyle = "rgba(255, 130, 196, 0.75)"; ctx.lineWidth = 1.6 * scale;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.42 * pulse, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r * 1.05, 0, TAU); inkFill("#ff4fa3");
      pip(0, 0, r * 0.56, "#ff9ed0");
      ctx.save();
      ctx.rotate(age * 4.5);
      ctx.fillStyle = FX_PAPER;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU, rad = i % 2 ? r * 0.22 : r * 0.62;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath(); ctx.fill();
      ctx.restore();
    } else {
      ctx.beginPath(); ctx.arc(0,0,r,0,TAU); inkFill("#ffb7a3");
      pip(0,0,b.r*.98,color);
      pip(-r*.25,-r*.37,r*.23,"#fff9e7");
      if (b.kind === "graviton" || b.kind === "fanShot") {
        ctx.strokeStyle = FX_INK; ctx.lineWidth = 1.15*scale;
        ctx.beginPath(); ctx.ellipse(0,0,r*1.24,r*0.39,-0.42,0,Math.PI*1.12); ctx.stroke();
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawHullCel(key, index, w, h, flash, stamp) {
  if (stamp) return drawAtlasCell(key, index, w, h, true);
  const white = clamp((flash || 0) / .050, 0, 1);
  drawAtlasCell(key, index, w, h);
  if (white > 0) {
    ctx.globalAlpha *= white;
    // Thin edge from the normal ink cel makes the white silhouette legible over ice.
    drawAtlasCell(key, index, w * .977, h * .977, true);
  }
}
function drawEnemySprite(e, stamp = false) {
  const index = ENEMY_SPRITE_INDEX[e.type];
  if (index == null || !spriteAtlasReady("enemy")) return false;
  const sizeMul = ENEMY_SPRITE_SCALE[e.type] || 3.05;
  const boil = celBoil(index + 1);
  ctx.save();
  ctx.shadowBlur = 0;
  ctx.translate(boil.dx * 0.45, boil.dy * 0.45);
  ctx.rotate(boil.rot * 0.65);
  if (e.type === "skimmer") ctx.rotate(Number.isFinite(e.heading) ? e.heading : (e.vx < 0 ? Math.PI / 2 : -Math.PI / 2));
  if (e.hitRecoilY > 0.1) {
    ctx.translate(0, -e.hitRecoilY);
    e.hitRecoilY *= 0.82;
  } else {
    e.hitRecoilY = 0;
  }
  // A two-frame squash on contact; the collision circle stays in world space.
  if (e.flash > 0) {
    const squash = Math.min(1, e.flash / 0.08);
    ctx.scale(1 + squash * 0.18, 1 - squash * 0.15);
  }
  // 1930s敵機圖集每格皆為 320×320 正方格、機首統一朝下；以 1:1 比例繪製並疊加 3D 光影。
  const dw = e.r * sizeMul;
  if (!stamp && e.flash <= 0) {
    drawAircraftRimHalo("enemy", index, dw, dw, false, "rgba(255, 108, 72, 0.28)");
  }
  drawHullCel("enemy", index, dw, dw, e.flash, stamp);
  if (!stamp && e.flash <= 0) {
    draw3DFuselageSheen(dw, dw, -(e.bank || 0), false, index * 0.55);
    if (e.type !== "splitter" && e.type !== "shard") {
      drawPropellerBlur(0, dw * 0.36, dw * 0.22, G.time + index);
    }
  }
  ctx.restore();
  return true;
}

function drawEnemies() {
  for (const e of enemies) {
    if (e.type === "boss") { drawBoss(e); continue; }
    const altBob = Math.sin(G.time * 2.8 + e.r + (e.t || 0));
    const bank = e.bank || 0;
    const eIdx = ENEMY_SPRITE_INDEX[e.type];
    const sizeMul = ENEMY_SPRITE_SCALE[e.type] || 4.0;
    const rot = e.type === "skimmer" ? (Number.isFinite(e.heading) ? e.heading : 0) : -bank * 0.62;
    ctx.save();
    ctx.translate(e.x, e.y + altBob * 2.0 * scale);
    // 敵機投影在雲層／地面的立體黑影
    drawAircraftShadow("enemy", eIdx == null ? 0 : eIdx, e.r * sizeMul, e.r * sizeMul, bank, (24 + altBob * 3.5) * scale, rot);
    if (e.type !== "skimmer") {
      ctx.rotate(-bank * 0.62);
      ctx.scale((1 - Math.abs(bank) * 0.44) * (1 + altBob * 0.03), 1 + altBob * 0.03);
    }
    const col = e.flash > 0 || e.shieldHitT > 0 ? "#ffffff" : e.color;
    ctx.shadowColor = e.color; ctx.shadowBlur = 10;
    const spriteDrawn = drawEnemySprite(e);
    if (!spriteDrawn) {
    ctx.save();
    ctx.scale(1.66, 1.66);
    ctx.fillStyle = col;
    if (e.type === "grunt") {
      ctx.beginPath();
      ctx.moveTo(0, e.r); ctx.lineTo(e.r, -e.r * 0.7); ctx.lineTo(-e.r, -e.r * 0.7);
      ctx.closePath(); ctx.fill();
    } else if (e.type === "zigzag") {
      ctx.beginPath();
      ctx.moveTo(0, -e.r); ctx.lineTo(e.r, 0); ctx.lineTo(0, e.r); ctx.lineTo(-e.r, 0);
      ctx.closePath(); ctx.fill();
    } else if (e.type === "shooter") {
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
      ctx.fillStyle = "#1a0a00";
      ctx.fillRect(-e.r * 0.25, e.r * 0.4, e.r * 0.5, e.r * 0.6);
    } else if (e.type === "tank") {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + Math.PI / 6;
        const px = Math.cos(a) * e.r, py = Math.sin(a) * e.r;
        i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill();
    } else if (e.type === "diver") {
      // 俯衝飛鏢：朝下尖角 + 兩側倒鉤
      ctx.beginPath();
      ctx.moveTo(0, e.r); ctx.lineTo(e.r * 0.7, -e.r * 0.5);
      ctx.lineTo(e.r * 0.25, -e.r * 0.2); ctx.lineTo(0, -e.r * 0.6);
      ctx.lineTo(-e.r * 0.25, -e.r * 0.2); ctx.lineTo(-e.r * 0.7, -e.r * 0.5);
      ctx.closePath(); ctx.fill();
      if (e.phase === "dive") { ctx.fillStyle = "#fff2c0"; ctx.beginPath(); ctx.arc(0, 0, e.r * 0.18, 0, TAU); ctx.fill(); }
    } else if (e.type === "splitter") {
      // 分裂細胞：圓 + 中線分隔
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
      ctx.strokeStyle = "rgba(6,20,18,0.9)"; ctx.lineWidth = 2.5 * scale;
      ctx.beginPath(); ctx.moveTo(0, -e.r * 0.9); ctx.lineTo(0, e.r * 0.9); ctx.stroke();
      ctx.fillStyle = "rgba(6,20,18,0.7)";
      ctx.beginPath(); ctx.arc(-e.r * 0.35, 0, e.r * 0.16, 0, TAU); ctx.arc(e.r * 0.35, 0, e.r * 0.16, 0, TAU); ctx.fill();
    } else if (e.type === "shard") {
      ctx.beginPath();
      ctx.moveTo(0, e.r); ctx.lineTo(e.r, -e.r * 0.6); ctx.lineTo(-e.r, -e.r * 0.6);
      ctx.closePath(); ctx.fill();
    } else if (e.type === "fanwing") {
      // 寬 V 翼面：蓄力時兩側翼尖一起發亮，對應接下來的三向扇射。
      ctx.beginPath();
      ctx.moveTo(0, e.r * 0.82); ctx.lineTo(e.r * 1.05, -e.r * 0.55);
      ctx.lineTo(e.r * 0.35, -e.r * 0.28); ctx.lineTo(0, e.r * 0.12);
      ctx.lineTo(-e.r * 0.35, -e.r * 0.28); ctx.lineTo(-e.r * 1.05, -e.r * 0.55);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#fff0fb";
      ctx.beginPath(); ctx.arc(0, e.r * 0.05, e.r * 0.2, 0, TAU); ctx.fill();
    } else if (e.type === "skimmer") {
      // 船首永遠朝航向，讓玩家一眼讀出它會橫掃哪一側。
      ctx.rotate(Number.isFinite(e.heading) ? e.heading + Math.PI / 2 : (e.vx < 0 ? Math.PI : 0));
      ctx.beginPath();
      ctx.moveTo(e.r * 1.2, 0); ctx.lineTo(e.r * 0.15, -e.r * 0.55);
      ctx.lineTo(-e.r, -e.r * 0.85); ctx.lineTo(-e.r * 0.58, 0);
      ctx.lineTo(-e.r, e.r * 0.85); ctx.lineTo(e.r * 0.15, e.r * 0.55);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#e8fcff"; ctx.fillRect(-e.r * 0.3, -e.r * 0.12, e.r * 0.7, e.r * 0.24);
    } else if (e.type === "minelayer") {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = i * TAU / 6 + Math.PI / 6;
        const px = Math.cos(a) * e.r, py = Math.sin(a) * e.r;
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#4a3200";
      ctx.beginPath(); ctx.arc(0, 0, e.r * 0.34, 0, TAU); ctx.fill();
      ctx.strokeStyle = "#fff0a8"; ctx.lineWidth = 2 * scale;
      ctx.beginPath(); ctx.arc(0, e.r * 0.64, e.r * 0.26, 0, TAU); ctx.stroke();
    } else if (e.type === "curver") {
      // 不對稱新月輪廓，和它的成對弧線彈同一套視覺語言。
      ctx.strokeStyle = col; ctx.lineWidth = e.r * 0.42; ctx.lineCap = "round";
      ctx.beginPath(); ctx.arc(-e.r * 0.1, 0, e.r * 0.68, -Math.PI * 0.72, Math.PI * 0.72); ctx.stroke();
      ctx.fillStyle = "#ece7ff";
      ctx.beginPath(); ctx.moveTo(e.r * 0.05, -e.r * 0.42); ctx.lineTo(e.r * 0.95, 0); ctx.lineTo(e.r * 0.05, e.r * 0.42); ctx.closePath(); ctx.fill();
    } else if (e.type === "warden") {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = i * TAU / 6 - Math.PI / 2;
        const px = Math.cos(a) * e.r * 0.78, py = Math.sin(a) * e.r * 0.78;
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#16351f";
      ctx.beginPath(); ctx.arc(0, 0, e.r * 0.27, 0, TAU); ctx.fill();
      if ((e.shieldDownT || 0) <= 0) {
        ctx.strokeStyle = e.shieldHitT > 0 ? "#ffffff" : "#aaffbd";
        ctx.lineWidth = 3 * scale; ctx.globalAlpha = 0.72 + 0.18 * Math.sin(e.t * 6);
        ctx.beginPath(); ctx.arc(0, 0, e.r * 1.16, 0, TAU); ctx.stroke();
        ctx.globalAlpha = 1;
      } else {
        ctx.strokeStyle = "rgba(170,255,189,0.42)"; ctx.lineWidth = 2 * scale;
        ctx.beginPath(); ctx.arc(0, 0, e.r * 1.12, -0.7, 0.7); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, e.r * 1.12, Math.PI - 0.7, Math.PI + 0.7); ctx.stroke();
      }
    } else {
      // 新資料若暫時還沒專屬畫法，至少顯示安全的可碰撞輪廓，不會整隻隱形。
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.moveTo(0, -e.r * 0.55); ctx.lineTo(e.r * 0.45, e.r * 0.35); ctx.lineTo(-e.r * 0.45, e.r * 0.35); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    }
    // 護盾與蓄力屬於即時戰鬥狀態；即使換成精緻機體貼圖也必須清楚顯示。
    if (spriteDrawn && e.type === "warden") {
      if ((e.shieldDownT || 0) <= 0) {
        ctx.strokeStyle = e.shieldHitT > 0 ? "#ffffff" : "#aaffbd";
        ctx.lineWidth = 3.2 * scale; ctx.globalAlpha = 0.72 + 0.18 * Math.sin(e.t * 6);
        ctx.beginPath(); ctx.arc(0, 0, e.r * 1.85, 0, TAU); ctx.stroke();
        ctx.globalAlpha = 1;
      } else {
        ctx.strokeStyle = "rgba(170,255,189,0.42)"; ctx.lineWidth = 2.2 * scale;
        ctx.beginPath(); ctx.arc(0, 0, e.r * 1.78, -0.7, 0.7); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, e.r * 1.78, Math.PI - 0.7, Math.PI + 0.7); ctx.stroke();
      }
    }
    if (e.chargeT > 0 && e.chargeMax > 0) {
      const p = clamp(1 - e.chargeT / e.chargeMax, 0, 1);
      ctx.strokeStyle = "#fff4c7"; ctx.lineWidth = (1.6 + p * 1.6) * scale;
      ctx.globalAlpha = 0.45 + p * 0.5;
      ctx.beginPath(); ctx.arc(0, 0, e.r * (1.85 + 0.16 * p), -Math.PI / 2, -Math.PI / 2 + TAU * p); ctx.stroke();
      ctx.fillStyle = "#ffffff"; ctx.globalAlpha = 0.45 + p * 0.55;
      ctx.beginPath(); ctx.arc(0, 0, e.r * (0.14 + p * 0.14), 0, TAU); ctx.fill();
    }
    ctx.restore();
    // 亮黃預告瞄準線（源自影片 #17）：蓄力攻擊前標示明確危險彈道
    if (e.chargeT > 0 && e.chargeMax > 0 && player && (e.type === "fanwing" || e.type === "warden" || e.type === "curver")) {
      const p = clamp(1 - e.chargeT / e.chargeMax, 0, 1);
      ctx.save();
      ctx.strokeStyle = "rgba(255, 224, 92, " + (0.28 + p * 0.45) + ")";
      ctx.lineWidth = (1.4 + p * 1.4) * scale;
      ctx.setLineDash([7 * scale, 7 * scale]);
      ctx.beginPath(); ctx.moveTo(e.x, e.y + e.r * 0.35); ctx.lineTo(player.x, player.y); ctx.stroke();
      ctx.restore();
    }
    const d = ENEMY_DEF[e.type];
    if (d && d.showHp && e.hp < e.maxhp) {
      const hpHalfW = e.r * 1.48;
      const hpTop = e.r * 2.05;
      drawBar(e.x - hpHalfW, e.y - hpTop - 8 * scale, hpHalfW * 2, 4.2 * scale, e.hp / e.maxhp, e.color);
    }
  }
}

function crimsonPort(e, slot) {
  // 五支黃銅背砲沿艦背排成淺弧，對齊 1930s boss-action.png 實測座標：
  // x=146/197/256/315/366, y=115/86/74/86/115 (512×512 格投影到 2.8r × 2.5r)。
  const xOff = [-0.602, -0.323, 0, 0.323, 0.602][slot + 2] || 0;
  return bankedPoint(e, xOff * e.r, (-0.89 + slot * slot * 0.052) * e.r, true);
}
function drawCrimsonRainCharge(e) {
  if (e.kind !== 0 || e.telegraph <= 0 || !e.rainXs || !e.rainXs.length) return;
  const progress = clamp(1 - e.telegraph / (e.telegraphMax || 0.95), 0, 1);
  const pulse = 0.5 + 0.5 * Math.sin(e.t * 18);
  const endY = SAFE.top + 4 * scale;
  const n = e.rainXs.length;
  ctx.save();
  ctx.lineCap = "round";
  for (let i = 0; i < n; i++) {
    if (e.counter?.broken && i % 5 - 2 === e.counter.slot) continue;
    const targetX = e.rainXs[i];
    const start = crimsonPort(e, i % 5 - 2);
    const startX = start.x, startY = start.y;
    const controlX = e.x + (targetX - e.x) * 0.35;
    const controlY = Math.min(startY - e.r * (1.25 + (i % 2) * 0.18), endY + 20 * scale);

    // 淡淡的拋射路徑先告訴玩家：能量正從魔王背後送往哪些天空落點。
    ctx.globalAlpha = 0.32 + progress * 0.32;
    ctx.strokeStyle = "#ff8d89"; ctx.lineWidth = Math.max(2, 2.25 * scale);
    ctx.setLineDash([7 * scale, 9 * scale]);
    ctx.beginPath(); ctx.moveTo(startX, startY); ctx.quadraticCurveTo(controlX, controlY, targetX, endY); ctx.stroke();

    const travel = clamp(progress * 1.34 - (i % 3) * 0.07, 0, 1);
    const omt = 1 - travel;
    const px = omt * omt * startX + 2 * omt * travel * controlX + travel * travel * targetX;
    const py = omt * omt * startY + 2 * omt * travel * controlY + travel * travel * endY;
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.7 + pulse * 0.3;
    ctx.shadowColor = "#ff2f63"; ctx.shadowBlur = 12 * scale;
    ctx.fillStyle = "#ff6a8a";
    ctx.beginPath(); ctx.arc(px, py, (4.6 + pulse * 1.4) * scale, 0, TAU); ctx.fill();

    if (travel > 0.7) {
      ctx.globalAlpha = (travel - 0.7) / 0.3 * (0.42 + pulse * 0.25);
      ctx.strokeStyle = "#ff5b7d"; ctx.lineWidth = 2 * scale;
      ctx.beginPath(); ctx.moveTo(targetX, endY); ctx.lineTo(targetX, endY + 28 * scale); ctx.stroke();
      ctx.beginPath(); ctx.arc(targetX, endY + 4 * scale, 7 * scale, 0, TAU); ctx.stroke();
    }
  }

  // 艦背發射槽：蓄力時依序亮起，讓攻擊確實看起來是由魔王本體發動。
  ctx.setLineDash([]);
  for (let i = -2; i <= 2; i++) {
    if (e.counter?.slot === i) continue; // the working/closed relay has its own ink cel
    const lit = clamp(progress * 1.35 - Math.abs(i) * 0.07, 0, 1);
    const bay = crimsonPort(e, i);
    ctx.globalAlpha = 0.28 + lit * 0.72;
    ctx.shadowColor = "#ff2f63"; ctx.shadowBlur = (6 + 12 * lit) * scale;
    ctx.fillStyle = lit > 0.55 ? "#ffd0d8" : "#ff426f";
    ctx.beginPath(); ctx.arc(bay.x, bay.y, (3.5 + lit * 2.2) * scale, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function drawCrimsonCounter(e) {
  const c = e.counter;
  if (!c || (e.telegraph <= 0 && !c.broken)) return;
  const bay = crimsonPort(e, c.slot), s = scale, side = Math.sign(c.slot);
  ctx.save(); ctx.lineJoin = "round"; ctx.lineCap = "round";
  if (e.telegraph > 0 && !c.broken) {
    // Trace the actual ejection curve and leave the lower playfield clear.
    const y = bay.y + 262 * .32 * s;
    ctx.strokeStyle = "#fff0c9"; ctx.lineWidth = 1.8*s; ctx.globalAlpha = .64;
    ctx.setLineDash([3*s, 8*s]);
    ctx.beginPath(); ctx.moveTo(bay.x,bay.y);
    ctx.quadraticCurveTo(c.laneX, bay.y+42*s, c.laneX, y);
    ctx.lineTo(c.laneX,y+50*s); ctx.stroke(); ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }
  ctx.translate(bay.x,bay.y);
  ctx.rotate(-(e.bank || 0));
  // A physical black-lined shutter covers the original illustrated barrel.
  ctx.fillStyle = FX_INK;
  ctx.beginPath(); ctx.ellipse(0,0,12*s,8.5*s,0,0,TAU); ctx.fill();
  const kick = c.broken ? Math.min(1, (1.05 - c.recoil) / .14) : 0;
  ctx.save(); ctx.translate(0, kick*4*s);
  ctx.lineWidth = 2*s; ctx.beginPath(); ctx.ellipse(0,0,10*s,(7.5-2.5*kick)*s,0,0,TAU);
  inkFill(c.broken ? "#717887" : c.signal > 0 ? "#fff9e0" : "#ffb756");
  if (c.broken) {
    ctx.strokeStyle = FX_INK; ctx.beginPath(); ctx.moveTo(-8*s,1.4*s); ctx.lineTo(8*s,-1.4*s); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.ellipse(0,0,5.5*s,3.7*s,0,0,TAU); inkFill("#fff1b2");
  }
  ctx.restore();
  // Dark rectangular sockets remain after each successful hit. Readable with audio off.
  const railX = side * 6*s, railY = 15*s;
  ctx.fillStyle = FX_INK; ctx.fillRect(railX-12*s, railY-4*s,24*s,8*s);
  for (let i=0; i<3; i++) {
    const lit = i < 3-c.hits, px = railX + (i-1)*7*s;
    if (lit) pip(px, railY, 2.55*s, "#fff0b4");
    else { ctx.fillStyle = "#82717a"; ctx.fillRect(px-2*s,railY-.7*s,4*s,1.4*s); }
  }
  if (c.broken && c.recoil > 0) {
    const t = 1.05 - c.recoil;
    for (let i=0; i<3; i++) {
      const phase = (t-i*.17)/.7;
      if (phase<=0 || phase>=1) continue;
      ctx.globalAlpha = (1-phase)*.85;
      ctx.beginPath(); ctx.arc((side*6 + Math.sin(i+phase*2)*7 + side*phase*13)*s, -(2+phase*24)*s, (3.4+phase*4)*s,0,TAU);
      ctx.lineWidth=1.3*s; inkFill(i%2 ? "#c7bec2" : "#f0ded0");
    }
  }
  ctx.restore();
}

function drawBossSprite(e, stamp = false) {
  if (!spriteAtlasReady("boss")) return false;
  // 圖集本體在格內佔比很高；壓低縱向尺寸，讓可見輪廓與既有圓形判定接近，
  // 玩家打中艦首／艦尾時不會出現「明明命中卻穿過去」。
  const size = BOSS_SPRITE_SIZE[e.kind] || BOSS_SPRITE_SIZE[0];
  const boil = celBoil(e.kind + 21);
  ctx.save();
  ctx.shadowBlur = 0;
  ctx.translate(boil.dx * 0.4, boil.dy * 0.4);
  ctx.rotate(boil.rot * 0.45);
  // Large ships have weight: a short compression followed by a gentle release.
  if (e.entering) {
    ctx.scale(e.enterSX || 1, e.enterSY || 1);
  }
  if (e.hitRecoilY > 0.1) {
    ctx.translate(0, -e.hitRecoilY);
    e.hitRecoilY *= 0.82;
  } else {
    e.hitRecoilY = 0;
  }
  if (e.flash > 0) {
    const squash = Math.min(1, e.flash / 0.08);
    ctx.scale(1 + squash * 0.06, 1 - squash * 0.06);
  }
  if (!stamp && e.flash <= 0) {
    drawAircraftRimHalo("boss", e.kind, e.r * size[0], e.r * size[1], false, "rgba(255, 92, 64, 0.34)");
  }
  drawHullCel("boss", e.kind, e.r * size[0], e.r * size[1], e.flash, stamp);
  if (!stamp && e.flash <= 0) {
    draw3DFuselageSheen(e.r * size[0], e.r * size[1], -(e.bank || 0), false, e.kind * 0.7);
  }
  ctx.restore();
  return true;
}
function drawBossKineticOverlay(e) {
  ctx.save();
  ctx.strokeStyle = e.core;
  ctx.fillStyle = e.core;
  ctx.shadowColor = e.core; ctx.shadowBlur = 4 * scale;
  if (e.kind === 1) {
    ctx.rotate(e.spin);
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = 1.5 * scale;
    ctx.setLineDash([10 * scale, 13 * scale]);
    ctx.beginPath(); ctx.arc(0, 0, e.r * 1.33, 0, TAU); ctx.stroke();
    ctx.rotate(-e.spin * 1.8);
    ctx.beginPath(); ctx.arc(0, 0, e.r * 1.08, 0, TAU); ctx.stroke();
  } else if (e.kind === 3) {
    ctx.rotate(e.spin * 0.7);
    ctx.globalAlpha = 0.34;
    for (let i = 0; i < 4; i++) {
      ctx.rotate(TAU / 4);
      ctx.beginPath(); ctx.moveTo(0, -e.r * 1.18); ctx.lineTo(0, -e.r * 1.38); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -e.r * 1.42, 2.5 * scale, 0, TAU); ctx.fill();
    }
  } else if (e.kind === 4) {
    ctx.rotate(e.spin * 0.72);
    ctx.globalAlpha = 0.32;
    ctx.lineWidth = 1.8 * scale;
    ctx.beginPath(); ctx.ellipse(0, 0, e.r * 1.34, e.r * 0.5, 0, 0, TAU); ctx.stroke();
    ctx.rotate(Math.PI / 2.35);
    ctx.beginPath(); ctx.ellipse(0, 0, e.r * 1.24, e.r * 0.44, 0, 0, TAU); ctx.stroke();
  } else if (e.kind === 5 && e.telegraph > 0) {
    const pulse = 0.55 + Math.sin(e.t * 20) * 0.35;
    ctx.globalAlpha = pulse;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.arc(side * e.r * 0.93, 0, 4 * scale, 0, TAU); ctx.fill();
    }
  }
  ctx.restore();
}

function drawBossPhaseArmor(e) {
  if (!(e.phaseArmorT > 0) || !(e.phaseArmorMax > 0)) return;
  const remain = clamp(e.phaseArmorT / e.phaseArmorMax, 0, 1);
  const pulse = 0.5 + 0.5 * Math.sin(e.t * 18);
  const hit = clamp((e.phaseArmorHitT || 0) / 0.12, 0, 1);
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.rotate(e.t * (e.rage >= 2 ? -0.7 : 0.55));
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = hit > 0 ? "#ffffff" : e.core;
  ctx.shadowColor = e.core;
  ctx.shadowBlur = (12 + 12 * pulse + 10 * hit) * scale;
  ctx.lineWidth = (1.6 + 1.2 * pulse + 1.5 * hit) * scale;
  ctx.globalAlpha = 0.38 + 0.30 * pulse + 0.18 * hit;
  ctx.setLineDash([10 * scale, 7 * scale]);
  ctx.beginPath();
  ctx.arc(0, 0, e.r * (1.30 + 0.06 * pulse), -Math.PI / 2, -Math.PI / 2 + TAU * (0.25 + remain * 0.75));
  ctx.stroke();
  ctx.rotate(Math.PI);
  ctx.globalAlpha *= 0.72;
  ctx.beginPath();
  ctx.arc(0, 0, e.r * (1.48 - 0.05 * pulse), -Math.PI / 2, -Math.PI / 2 + TAU * (0.20 + remain * 0.80));
  ctx.stroke();
  ctx.restore();
}

function drawBoss(e) {
  if (e.entering && (e.enterT || 0) < 0.72) {
    const p = clamp((e.enterT || 0) / 0.72, 0, 1);
    const size = BOSS_SPRITE_SIZE[e.kind] || BOSS_SPRITE_SIZE[0];
    const sy = -180 * scale + p * (H + 360 * scale);
    ctx.save();
    ctx.translate(W / 2, sy);
    ctx.globalAlpha = 0.34 * Math.sin(p * Math.PI);
    const drawn = drawAtlasCell("boss", e.kind, e.r * size[0] * 1.75, e.r * size[1] * 1.75, false, true);
    if (!drawn) {
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.ellipse(0, 0, e.r * 1.7, e.r * 1.3, 0, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  if (e.kind === 1 && e.telegraph > 0) {
    const progress = clamp(1 - e.telegraph / (e.telegraphMax || 0.65), 0, 1);
    const pulse = 0.55 + 0.45 * Math.sin(e.t * 24);
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(-e.spin * 0.45);
    ctx.strokeStyle = "#d6a2ff";
    ctx.lineWidth = (1.5 + progress * 1.5) * scale;
    ctx.globalAlpha = 0.28 + progress * 0.42;
    for (let i = 0; i < 3; i++) {
      const rr = e.r * (2.45 - progress * 1.15 + i * 0.25);
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 0.22 + pulse * 0.28;
    ctx.setLineDash([8 * scale, 7 * scale]);
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * e.r * 0.7, Math.sin(a) * e.r * 0.7);
      ctx.lineTo(Math.cos(a) * e.r * 2.2, Math.sin(a) * e.r * 2.2); ctx.stroke();
    }
    ctx.restore();
  }
  if (e.kind === 3 && e.telegraph > 0) {
    const span = 3 + (e.rage || 0) + Math.min(2, Math.floor((G.bossNum - 1) / BOSS_KINDS.length));
    ctx.save();
    ctx.globalAlpha = 0.38 + 0.12 * Math.sin(e.telegraph * 18);
    ctx.strokeStyle = "#ffc4dd"; ctx.lineWidth = Math.max(2, 2.3 * scale); ctx.setLineDash([8 * scale, 11 * scale]);
    for (let i = -span; i <= span; i++) {
      const a = Math.PI / 2 + i * 0.18;
      ctx.beginPath(); ctx.moveTo(e.x, e.y + e.r * 0.45);
      ctx.lineTo(e.x + Math.cos(a) * H * 1.2, e.y + Math.sin(a) * H * 1.2); ctx.stroke();
    }
    ctx.restore();
  }
  drawBossPhaseArmor(e);
  const bSize = BOSS_SPRITE_SIZE[e.kind] || BOSS_SPRITE_SIZE[0];
  const bossBob = Math.sin(G.time * 1.9);
  ctx.save();
  ctx.translate(e.x, e.y + bossBob * 2.5 * scale);
  drawAircraftShadow("boss", e.kind, e.r * bSize[0], e.r * bSize[1], e.bank || 0, (38 + bossBob * 4) * scale, -(e.bank || 0) * 0.55);
  ctx.rotate(-(e.bank || 0) * 0.55);
  ctx.scale(1 - Math.abs(e.bank || 0) * 0.30, 1);
  const col = e.flash > 0 ? "#fbf0d2" : e.color;
  ctx.shadowColor = "rgba(30, 20, 14, 0.45)"; ctx.shadowBlur = 8;
  const spriteDrawn = drawBossSprite(e);
  if (spriteDrawn) drawBossKineticOverlay(e);
  if (!spriteDrawn) {
  // 紫渦：旋轉外圈尖刺
  if (e.kind === 1) {
    ctx.save(); ctx.rotate(e.spin);
    ctx.fillStyle = col;
    for (let i = 0; i < 8; i++) {
      ctx.rotate(TAU / 8);
      ctx.beginPath(); ctx.moveTo(0, -e.r * 0.7); ctx.lineTo(e.r * 0.16, -e.r * 1.15); ctx.lineTo(-e.r * 0.16, -e.r * 1.15); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  } else if (e.kind === 3) {
    // 稜鏡：四片旋轉鏡片，和跳彈的菱形彈同一套視覺語言。
    ctx.save(); ctx.rotate(e.spin);
    ctx.fillStyle = col;
    for (let i = 0; i < 4; i++) {
      ctx.rotate(TAU / 4);
      ctx.beginPath(); ctx.moveTo(0, -e.r * 1.25); ctx.lineTo(e.r * 0.25, -e.r * 0.78);
      ctx.lineTo(0, -e.r * 0.58); ctx.lineTo(-e.r * 0.25, -e.r * 0.78); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  } else if (e.kind === 4) {
    // 引力核心：不同傾角的軌道環持續轉動。
    ctx.save(); ctx.rotate(e.spin);
    ctx.strokeStyle = col; ctx.lineWidth = 3 * scale;
    ctx.beginPath(); ctx.ellipse(0, 0, e.r * 1.2, e.r * 0.48, 0, 0, TAU); ctx.stroke();
    ctx.rotate(Math.PI / 2.5);
    ctx.beginPath(); ctx.ellipse(0, 0, e.r * 1.12, e.r * 0.42, 0, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  // 本體
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(0, e.r);
  ctx.lineTo(e.r, -e.r * 0.3);
  ctx.lineTo(e.r * 0.5, -e.r * 0.8);
  ctx.lineTo(-e.r * 0.5, -e.r * 0.8);
  ctx.lineTo(-e.r, -e.r * 0.3);
  ctx.closePath(); ctx.fill();
  // 蒼藍：兩側機翼尖
  if (e.kind === 2) {
    ctx.beginPath();
    ctx.moveTo(e.r, -e.r * 0.3); ctx.lineTo(e.r * 1.4, e.r * 0.1); ctx.lineTo(e.r * 0.7, e.r * 0.1); ctx.closePath();
    ctx.moveTo(-e.r, -e.r * 0.3); ctx.lineTo(-e.r * 1.4, e.r * 0.1); ctx.lineTo(-e.r * 0.7, e.r * 0.1); ctx.closePath();
    ctx.fill();
  } else if (e.kind === 5) {
    // 獵艦：寬幅艦體與兩座獨立飛彈艙，對應實際左右發射點。
    ctx.fillStyle = col;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * e.r * 0.55, -e.r * 0.4); ctx.lineTo(side * e.r * 1.45, -e.r * 0.1);
      ctx.lineTo(side * e.r * 1.32, e.r * 0.42); ctx.lineTo(side * e.r * 0.52, e.r * 0.25); ctx.closePath(); ctx.fill();
      ctx.fillStyle = e.core;
      ctx.beginPath(); ctx.arc(side * e.r * 0.92, e.r * 0.04, e.r * 0.13, 0, TAU); ctx.fill();
      ctx.fillStyle = col;
    }
  }
  }
  // 精緻貼圖已包含實體核心，只疊一個小型材質光脈衝；舊幾何備援才保留大核心。
  if (spriteDrawn) {
    const coreOffsetY = BOSS_CORE_OFFSET_Y[e.kind] * e.r;
    const pulseR = (3.1 + Math.sin(e.t * 6) * 0.8) * scale;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.46 + Math.sin(e.t * 6) * 0.12;
    ctx.shadowColor = e.core; ctx.shadowBlur = 10 * scale;
    ctx.fillStyle = e.flash > 0 ? "#ffffff" : e.core;
    if (e.kind === 3) {
      ctx.translate(0, coreOffsetY); ctx.rotate(Math.PI / 4 + e.spin * 0.45);
      ctx.fillRect(-pulseR, -pulseR, pulseR * 2, pulseR * 2);
    } else {
      ctx.beginPath(); ctx.arc(0, coreOffsetY, pulseR, 0, TAU); ctx.fill();
    }
    ctx.restore();
  } else {
    ctx.shadowBlur = 16; ctx.fillStyle = e.flash > 0 ? "#ffffff" : e.core;
    const coreR = e.r * 0.3 + Math.sin(e.t * 6) * 3 * scale;
    if (e.kind === 3) {
      ctx.save(); ctx.translate(0, -e.r * 0.1); ctx.rotate(Math.PI / 4 + e.spin * 0.45);
      ctx.fillRect(-coreR * 0.72, -coreR * 0.72, coreR * 1.44, coreR * 1.44); ctx.restore();
    } else if (e.kind === 4) {
      ctx.fillStyle = "#13220d"; ctx.beginPath(); ctx.arc(0, -e.r * 0.1, coreR * 1.12, 0, TAU); ctx.fill();
      ctx.fillStyle = e.flash > 0 ? "#ffffff" : e.core; ctx.beginPath(); ctx.arc(0, -e.r * 0.1, coreR * 0.48, 0, TAU); ctx.fill();
    } else {
      ctx.beginPath(); ctx.arc(0, -e.r * 0.1, coreR, 0, TAU); ctx.fill();
    }
  }
  ctx.restore();
  drawCrimsonRainCharge(e);
  drawCrimsonCounter(e);
  // 魔王血條 (頂部；進場第 1 拍俯衝落下前隱藏)
  if (e.entering && (e.enterT || 0) < 1.12) return;
  // 魔王進階（rage >= 1）放招預告時，於畫面左右邊條亮出警戒線（源自影片 #44/#45）
  if (e.rage >= 1 && e.telegraph > 0) {
    const pulse = 0.35 + 0.35 * Math.sin(e.t * 22);
    ctx.save();
    ctx.fillStyle = "rgba(255, 68, 68, " + pulse + ")";
    ctx.fillRect(0, SAFE.top, 4 * scale, H - SAFE.top - SAFE.bottom);
    ctx.fillRect(W - 4 * scale, SAFE.top, 4 * scale, H - SAFE.top - SAFE.bottom);
    ctx.restore();
  }
  const bw = W * 0.7, bx = (W - bw) / 2, by = SAFE.top + 56;
  const hpFrac = clamp(e.hp / e.maxhp, 0, 1);
  // 3 層彩色堆疊魔王血條（x3 紫 → x2 橘 → x1 金紅）＋ 右側 xN 倍數標籤（源自影片 #41–#45/#57–#60）
  const tierIdx = hpFrac > 0.6667 ? 3 : hpFrac > 0.3334 ? 2 : 1;
  const tierColors = ["#e64833", "#ff8c3c", "#9b59ff"];
  const subFrac = clamp((hpFrac - (tierIdx - 1) / 3) * 3, 0, 1);
  ctx.fillStyle = INK; ctx.fillRect(bx - 2, by - 2, bw + 4, 10 * scale + 4);
  if (tierIdx > 1) {
    ctx.fillStyle = tierColors[tierIdx - 2];
    ctx.fillRect(bx, by, bw, 10 * scale);
  }
  drawBar(bx, by, bw, 10 * scale, subFrac, tierColors[tierIdx - 1]);
  const phaseTag = e.rage >= 2 ? "狂暴" : e.rage === 1 ? "P2" : "P1";
  ctx.fillStyle = e.color;
  ctx.font = "900 " + (13 * scale) + "px " + FONT_DISPLAY;
  ctx.textAlign = "center";
  inkLabel("B O S S　" + BOSS_KINDS[e.kind].name + " · " + phaseTag, W / 2, by - 6);
  ctx.fillStyle = "#ffd34d"; ctx.textAlign = "left";
  ctx.font = "900 " + (12 * scale) + "px " + FONT_DISPLAY;
  inkLabel("x" + tierIdx, bx + bw + 6 * scale, by + 9 * scale);
  ctx.textAlign = "center";
  if (e.phaseArmorT > 0) {
    ctx.fillStyle = e.core;
    ctx.font = "bold " + (10 * scale) + "px " + FONT_UI;
    inkLabel("相位裝甲重構", W / 2, by + 24 * scale);
  }
  // 魔王戰即時美漫對話氣泡（源自影片 #27）
  if (e.barkT > 0 && e.barkText) {
    const u = Math.min(scale, H / 640);
    const bw2 = Math.min(W * 0.54, 185 * u), bh2 = 30 * u;
    const bx2 = clamp(e.x + e.r * 0.45, SAFE.left + 10 * u, W - SAFE.right - bw2 - 10 * u);
    const by2 = Math.max(SAFE.top + 88 * u, e.y - e.r * 1.55);
    ctx.save();
    ctx.globalAlpha = clamp(e.barkT / 0.35, 0, 1);
    inkPanel(bx2, by2, bw2, bh2, PAPER, 8 * u, 2.2 * u);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = INK; ctx.font = "900 " + (11.5 * u) + "px " + FONT_UI;
    ctx.fillText("💬 " + e.barkText, bx2 + bw2 / 2, by2 + bh2 / 2, bw2 - 14 * u);
    ctx.restore();
  }
}

function drawBar(x, y, w, h, frac, color) {
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
}

function drawPowerups() {
  for (const p of powerups) {
    ctx.save();
    ctx.translate(p.x, p.y);
    const pulse = 1 + Math.sin(p.t * 6) * 0.1;
    const rad = p.r * pulse;
    ctx.fillStyle = FX_INK;
    ctx.beginPath(); ctx.arc(1.5 * scale, 2 * scale, rad + 1.5 * scale, 0, TAU); ctx.fill();
    ctx.fillStyle = "#f6e7c1";
    ctx.beginPath(); ctx.arc(0, 0, rad, 0, TAU); ctx.fill();
    ctx.lineWidth = 3.2 * scale; ctx.strokeStyle = p.color; ctx.stroke();
    ctx.lineWidth = 1.6 * scale; ctx.strokeStyle = FX_INK; ctx.stroke();
    ctx.fillStyle = FX_INK;
    ctx.font = "900 " + (14.5 * scale) + "px " + FONT_DISPLAY;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(POWER_DEF[p.type].label, 0, 1 * scale);
    ctx.restore();
  }
  ctx.textBaseline = "alphabetic";
}

function drawParticles() {
  ctx.save();
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  for (const p of particles) {
    const remaining = clamp(p.life / p.max, 0, 1), age = 1 - remaining;
    ctx.globalAlpha = Math.min(1, remaining * 3);
    if (p.fx === "inkStamp") {
      const e = p.ship;
      ctx.save(); ctx.translate(p.x, p.y);
      if (e.type !== "skimmer") ctx.rotate(-(e.bank || 0));
      const ready = e.type === "boss" ? drawBossSprite(e, true) : drawEnemySprite(e, true);
      if (!ready) { flashPath(0, 0, e.r, e.r); ctx.fillStyle = "#fff"; ctx.fill(); }
      ctx.restore();
    } else if (p.fx === "burst") {
      // Two hand-drawn keys: a thin contact flash, then a squat spreading star.
      const k = age < 0.28 ? 0.5 + age * 2 : 1.06 - (age - 0.28) * 0.8;
      const r = p.size * k;
      ctx.lineWidth = Math.min(r * 0.21, 2.3 * scale);
      flashPath(p.x, p.y, r*(0.76 + age*0.62), r*(1.18 - age*0.56));
      inkFill(p.color);
      flashPath(p.x, p.y, r*0.53, r*0.51);
      ctx.fillStyle = FX_PAPER; ctx.fill();
    } else if (p.fx === "puff") {
      const r = p.size * (0.62 + age * 0.88);
      ctx.beginPath();
      ctx.moveTo(p.x-r, p.y+r*0.25);
      ctx.bezierCurveTo(p.x-r*1.45,p.y-r*0.38,p.x-r*0.61,p.y-r*0.79,p.x-r*0.31,p.y-r*0.58);
      ctx.bezierCurveTo(p.x-r*0.13,p.y-r*1.36,p.x+r*0.87,p.y-r*1.06,p.x+r*0.73,p.y-r*0.34);
      ctx.bezierCurveTo(p.x+r*1.52,p.y-r*0.24,p.x+r*1.25,p.y+r*0.7,p.x+r*0.55,p.y+r*0.6);
      ctx.quadraticCurveTo(p.x-r*0.25,p.y+r,p.x-r,p.y+r*0.25);
      ctx.lineWidth = 1.55 * scale; inkFill("#f4e2bc");
    } else if (p.fx === "dash") {
      const length = p.size * (0.8 + remaining * 2.4);
      ctx.strokeStyle = p.color; ctx.lineWidth = Math.max(0.8 * scale, p.size * remaining);
      ctx.beginPath(); ctx.moveTo(p.x,p.y); ctx.lineTo(p.x - Math.cos(p.angle)*length,p.y - Math.sin(p.angle)*length); ctx.stroke();
    } else if (p.fx === "shock") {
      const r = p.size * (1 - remaining * remaining);
      ctx.globalAlpha = remaining * 0.82;
      ctx.beginPath(); ctx.arc(p.x,p.y,r,0,TAU);
      ctx.lineWidth = (3 + 9 * remaining) * scale; ctx.strokeStyle = FX_INK; ctx.stroke();
      ctx.lineWidth = (1 + 6 * remaining) * scale; ctx.strokeStyle = p.color; ctx.stroke();
    } else if (p.fx === "debris") {
      const s = p.size * (0.45 + 0.55 * remaining);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((p.angle || 0) + age * (p.spin || 8));
      ctx.fillStyle = p.color; ctx.strokeStyle = FX_INK; ctx.lineWidth = 1.6 * scale;
      ctx.beginPath();
      ctx.moveTo(-s, -s * 0.45); ctx.lineTo(s * 0.7, -s * 0.8); ctx.lineTo(s, s * 0.55); ctx.lineTo(-s * 0.4, s * 0.9);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    } else {
      // Exhaust bubbles and the short-lived confetti emitted on upgrades.
      const r = p.size * (0.2 + remaining * 0.8);
      pip(p.x, p.y, r, p.color);
    }
  }
  ctx.restore();
}
function drawTexts() {
  ctx.save();
  ctx.textAlign = "center";
  ctx.lineJoin = "round";
  for (const t of texts) {
    ctx.globalAlpha = clamp(t.life / t.max, 0, 1);
    if (t.comic) {
      const elapsed = 1 - t.life / t.max;
      const size = (28 + 8 * Math.sin(Math.min(1, elapsed * 4) * Math.PI)) * scale;
      ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(-0.15);
      ctx.font = "italic 900 " + size + "px " + FONT_DISPLAY;
      ctx.lineWidth = 5 * scale; ctx.strokeStyle = FX_INK;
      ctx.strokeText(t.text, 1.8*scale, 2.8*scale); ctx.strokeText(t.text, 0, 0);
      ctx.fillStyle = t.color; ctx.fillText(t.text, 0, 0); ctx.restore();
      continue;
    }
    ctx.fillStyle = t.color;
    ctx.font = "bold " + (15.5 * scale) + "px " + FONT_UI;
    ctx.lineWidth = 2.9 * scale; ctx.strokeStyle = FX_INK; ctx.strokeText(t.text, t.x, t.y);
    ctx.fillText(t.text, t.x, t.y);
  }
  ctx.restore();
}

// ---------- HUD ----------
function drawHUD() {
  // 頂部進度條：本波擊殺進度（魔王戰時隱藏，魔王有自己的血條）
  if (!G.bossActive) {
    const wf = clamp(G.killsThisWave / G.killGoal, 0, 1);
    ctx.fillStyle = "rgba(30,20,14,0.6)"; ctx.fillRect(0, SAFE.top, W, 5 * scale);
    ctx.fillStyle = SUN; ctx.fillRect(0, SAFE.top, W * wf, 4 * scale);
  }
  // 局內肉鴿經驗條：擊殺與吸粉集滿即彈出強化三選一
  if (player) {
    const xf = clamp((player.xp || 0) / Math.max(1, player.xpGoal || 120), 0, 1);
    const xy = SAFE.top + (G.bossActive ? 1 : 6 * scale);
    ctx.fillStyle = "rgba(18, 28, 38, 0.55)"; ctx.fillRect(0, xy, W, 4 * scale);
    ctx.fillStyle = "#5ce1ff"; ctx.fillRect(0, xy, W * xf, 3 * scale);
  }

  const top = SAFE.top + 16;
  ctx.textAlign = "left";
  ctx.fillStyle = PAPER;
  ctx.font = "900 " + (26 * scale) + "px " + FONT_DISPLAY;
  inkLabel(String(G.score), SAFE.left + 16, top + 22 * scale);
  ctx.fillStyle = "#e8d29d";
  ctx.font = "bold " + (12 * scale) + "px " + FONT_UI;
  const runSec = Math.floor(G.time || 0);
  const clockStr = String(Math.floor(runSec / 60)).padStart(2, "0") + ":" + String(runSec % 60).padStart(2, "0");
  inkLabel("⏱ " + clockStr + " · LV." + (player ? (player.runLv || 1) : 1), SAFE.left + 16, top + 40 * scale);
  // 左上角已裝備《發條特攻隊》超武配件徽章列
  if (player && player.tech) {
    const equippedTech = Object.keys(SUPER_TECH_DEF).filter((id) => (player.tech[id] || 0) > 0);
    let bx = SAFE.left + 16;
    const by = top + 50 * scale;
    for (const id of equippedTech) {
      const lv = player.tech[id];
      const def = SUPER_TECH_DEF[id];
      const bw = 34 * scale, bh = 18 * scale;
      inkPanel(bx, by, bw, bh, lv >= 3 ? SUN : PAPER, 4 * scale, 1.4 * scale);
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillStyle = INK; ctx.font = "bold " + (10 * scale) + "px " + FONT_UI;
      ctx.fillText(def.icon, bx + 3 * scale, by + bh / 2);
      ctx.textAlign = "right"; ctx.fillStyle = lv >= 3 ? VINTAGE_RED : INK;
      ctx.font = "900 " + (8.5 * scale) + "px " + FONT_DISPLAY;
      ctx.fillText(lv >= 3 ? "EVO" : "★".repeat(lv), bx + bw - 3 * scale, by + bh / 2);
      bx += bw + 4 * scale;
    }
    ctx.textBaseline = "alphabetic";
  }
  // 關卡指示 (中央上方)：區分劇情章節與無盡挑戰波次
  ctx.textAlign = "center";
  ctx.fillStyle = PAPER;
  ctx.font = "bold " + (13.5 * scale) + "px " + FONT_UI;
  if (!G.bossActive) {
    if (G.mode === "story") {
      const ch = activeChapter();
      inkLabel("第 " + ch.id + " 章 · 第 " + G.storyWave + "/" + ch.waves + " 波", W / 2, top + 14 * scale);
    } else {
      const toBoss = 5 - ((G.wave - 1) % 5 + 1);
      inkLabel("無盡挑戰 第 " + G.wave + " 波 · 距魔王 " + toBoss, W / 2, top + 14 * scale);
    }
  }

  // 消彈連段（火力來源，金色大字）＋ 擊殺乘數（小字）；魔王戰時往下移避開血條
  // Give the three physical lamps and shutter the stage during the counter.
  // The gap between the bottom action buttons stays clear of both rain lanes and top HUD.
  const counterActive = G.bossActive && G.bossNum === 1 && enemies.some(e => e.counter && !e.dead);
  const comboY = counterActive ? H - SAFE.bottom - 27 * scale : top + (G.bossActive ? 78 : 36) * scale;
  if (G.cancelCombo >= 2) {
    ctx.fillStyle = G.overdriveActive ? "#d96b38" : SUN;
    ctx.font = "900 " + ((counterActive ? 13 : G.overdriveActive ? 18 : 16) * scale) + "px " + FONT_DISPLAY;
    inkLabel((G.overdriveActive ? "🔥 " : "⊘ ") + "CANCEL x" + G.cancelCombo + " · 火力×" + formatMult(cancelMult()), W / 2, comboY);
  }
  if (G.combo >= 4) {
    ctx.fillStyle = PAPER;
    ctx.font = "bold " + (12 * scale) + "px " + FONT_UI;
    inkLabel("擊殺 x" + comboMult(), W / 2, comboY + 15 * scale);
  }

  // 生命 (右上，按鈕下方)
  const lifeY = top + 60 * scale;
  for (let i = 0; i < player.lives; i++) {
    drawShip(W - SAFE.right - 18 - i * 26 * scale, lifeY, scale * 0.7, "#5fa89b");
  }

  // 按鈕：暫停 / 靜音
  drawButton(buttons.pause, "❚❚");
  drawButton(buttons.mute, Sound.muted ? "🔇" : "🔊");
  // 新手吸粉提示（第 1 波且場上有粉紅彈幕時顯示）
  if (G.wave <= 2 && ebullets.some((b) => b.pink)) {
    ctx.save();
    ctx.textAlign = "center"; ctx.fillStyle = "#ff9ed0";
    ctx.font = "900 " + (11.5 * scale) + "px " + FONT_UI;
    inkLabel("💗 鬆手／Space 張開渦流吸收粉彈！", W / 2, H - SAFE.bottom - 16 * scale);
    ctx.restore();
  }
  // 炸彈 + 搭檔接力 SWITCH 鈕 + 飛行員終極技鈕
  drawBombButton();
  drawPartnerButton();
  drawOverdriveButton();
}

function drawPartnerButton() {
  const r = buttons.partner;
  if (!r) return;
  const chg = clamp(G.partnerCharge || 0, 0, 1);
  const ready = chg >= 1;
  const active = G.partnerActiveT > 0;
  const pf = Meta.pilotProfile(G.partnerId);
  ctx.save();
  inkPanel(r.x, r.y, r.w, r.h, active ? "#ff7cb8" : ready ? SUN : PAPER, 11, 3);
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, rad = r.w * 0.39;
  if (ready) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-G.time * 2.8);
    ctx.strokeStyle = "#ffd34d"; ctx.lineWidth = 2.4 * scale;
    ctx.setLineDash([6 * scale, 5 * scale]);
    ctx.beginPath(); ctx.arc(0, 0, r.w * 0.56, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
  ctx.lineWidth = 3.6 * scale; ctx.strokeStyle = "#cfb482";
  ctx.beginPath(); ctx.arc(cx, cy, rad, 0, TAU); ctx.stroke();
  ctx.strokeStyle = ready ? "#c93b2b" : "#ff6ea8";
  ctx.beginPath(); ctx.arc(cx, cy, rad, -Math.PI / 2, -Math.PI / 2 + TAU * chg); ctx.stroke();
  ctx.fillStyle = INK; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = "900 " + (9.5 * scale) + "px " + FONT_DISPLAY;
  ctx.fillText("SWITCH", cx, cy - 10 * scale);
  ctx.font = "bold " + (10 * scale) + "px " + FONT_UI;
  ctx.fillText(active ? "出擊中" : ready ? "★ " + pf.pilotName.slice(0, 3) : Math.round(chg * 100) + "%", cx, cy + 8 * scale);
  ctx.restore();
  ctx.textBaseline = "alphabetic";
}
function drawAlertOverlay() {
  const t = G.alertBannerT;
  if (!(t > 0)) return;
  const k = clamp(t / 0.16, 0, 1) * clamp((1.05 - (1.05 - t)) / 0.2, 0, 1);
  const pulse = 0.72 + 0.28 * Math.sin(G.time * 28);
  const cy = H * 0.34, u = Math.min(scale, H / 640);
  ctx.save();
  ctx.globalAlpha = clamp(t / 0.22, 0, 1) * 0.92;
  // 警示暗帶 ＋ 斜體紅框 ALERT!! 大字（源自影片 #15/#16）
  ctx.fillStyle = "rgba(40, 8, 8, 0.56)";
  ctx.fillRect(0, cy - 38 * u, W, 76 * u);
  ctx.fillStyle = "#c93b2b";
  ctx.fillRect(0, cy - 38 * u, W, 4 * u);
  ctx.fillRect(0, cy + 34 * u, W, 4 * u);
  ctx.translate(W / 2, cy);
  ctx.rotate(-0.04);
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = "900 " + (34 * u) + "px " + FONT_DISPLAY;
  ctx.lineWidth = 6 * u; ctx.strokeStyle = FX_INK;
  ctx.strokeText("⚠ ALERT!!", 0, -4 * u);
  ctx.fillStyle = pulse > 0.85 ? "#ffea70" : "#ff4b4b";
  ctx.fillText("⚠ ALERT!!", 0, -4 * u);
  ctx.font = "800 " + (12 * u) + "px " + FONT_UI;
  ctx.fillStyle = PAPER;
  ctx.fillText(G.alertLabel || "HIGH THREAT", 0, 22 * u);
  ctx.restore();
}
function drawSwitchOverlay() {
  const t = G.switchBannerT;
  if (!(t > 0)) return;
  const u = Math.min(scale, H / 640);
  const cy = H * 0.28;
  const pf = Meta.pilotProfile(G.partnerId);
  ctx.save();
  ctx.globalAlpha = clamp(t / 0.2, 0, 1);
  ctx.translate(W / 2, cy);
  ctx.rotate(-0.06);
  inkPanel(-150 * u, -34 * u, 300 * u, 68 * u, SUN, 8 * u, 4 * u, true);
  drawPilotPortrait(-108 * u, 0, 22 * u, G.partnerId, G.time);
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillStyle = FX_INK; ctx.font = "900 " + (28 * u) + "px " + FONT_DISPLAY;
  ctx.fillText("SWITCH!", -72 * u, -6 * u);
  ctx.fillStyle = VINTAGE_RED; ctx.font = "800 " + (12 * u) + "px " + FONT_UI;
  ctx.fillText("★ 搭檔 " + pf.pilotName + " 雙機協同出擊!", -70 * u, 18 * u, 210 * u);
  ctx.restore();
}
function drawClearOverlay() {
  const t = G.clearBannerT;
  if (!(t > 0)) return;
  const u = Math.min(scale, H / 640);
  const enter = clamp((1.65 - t) / 0.18, 0, 1);
  const exit = clamp(t / 0.25, 0, 1);
  const pop = enter * exit;
  ctx.save();
  ctx.globalAlpha = pop;
  ctx.translate(W / 2, H * 0.36);
  // 金色放射光芒（源自實機影片 #41/#56/#58）
  ctx.save();
  ctx.rotate(G.time * 0.7);
  ctx.fillStyle = "rgba(255, 224, 96, 0.22)";
  for (let i = 0; i < 10; i++) {
    ctx.rotate(TAU / 10);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-14 * u, -170 * u); ctx.lineTo(14 * u, -170 * u); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.rotate(-0.07);
  ctx.scale(0.85 + 0.15 * enter, 0.85 + 0.15 * enter);
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = "900 " + (46 * u) + "px " + FONT_DISPLAY;
  ctx.lineWidth = 8 * u; ctx.strokeStyle = FX_INK;
  ctx.strokeText("CLEAR!!", 0, 0);
  ctx.fillStyle = "#fff4d2";
  ctx.fillText("CLEAR!!", 0, 0);
  ctx.font = "900 " + (14 * u) + "px " + FONT_UI;
  ctx.lineWidth = 4 * u; ctx.strokeText("★ 魔王擊破 · 星塵金幣全回收!", 0, 34 * u);
  ctx.fillStyle = "#ffd34d"; ctx.fillText("★ 魔王擊破 · 星塵金幣全回收!", 0, 34 * u);
  ctx.restore();
}

// 飛行員專屬終極技特寫橫幅
function drawUltCutin() {
  const c = G.ultCutin;
  if (!c) return;
  const k = clamp(c.t / 0.16, 0, 1) * clamp((c.dur - c.t) / 0.25, 0, 1);
  if (k <= 0.02) return;
  const pf = Meta.pilotProfile(c.pilotId);
  const bh = 68 * scale, bw = Math.min(W - 24 * scale, 360 * scale);
  const bx = (W - bw) / 2, by = H * 0.24;
  ctx.save();
  ctx.globalAlpha = k;
  inkPanel(bx, by, bw, bh, SUN, 9 * scale, 4 * scale, true);
  drawPilotPortrait(bx + 36 * scale, by + bh / 2, 24 * scale, c.pilotId, G.time);
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillStyle = VINTAGE_RED; ctx.font = "900 " + (11 * scale) + "px " + FONT_DISPLAY;
  ctx.fillText(pf.pilotName + " · ULTIMATE!", bx + 70 * scale, by + bh * 0.32, bw - 82 * scale);
  ctx.fillStyle = INK; ctx.font = "900 " + (20 * scale) + "px " + FONT_DISPLAY;
  ctx.fillText("★ " + pf.ultName, bx + 70 * scale, by + bh * 0.68, bw - 82 * scale);
  ctx.restore();
}

// 終極技按鈕（超載蓄滿後發動各飛行員專屬必殺）
function drawOverdriveButton() {
  const r = buttons.drop;
  const active = G.overdriveActive;
  ctx.save();
  inkPanel(r.x, r.y, r.w, r.h, active ? SUN : PAPER, 11, 3);
  // 充能弧（從正上方順時針）
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, rad = r.w * 0.38;
  if (active) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(G.time * 3.2);
    ctx.strokeStyle = "#ffd34d"; ctx.lineWidth = 2.6 * scale;
    ctx.setLineDash([7 * scale, 5 * scale]);
    ctx.beginPath(); ctx.arc(0, 0, r.w * 0.57, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
  ctx.lineWidth = 4 * scale; ctx.strokeStyle = "#cfb482";
  ctx.beginPath(); ctx.arc(cx, cy, rad, 0, TAU); ctx.stroke();
  ctx.strokeStyle = active ? "#c93b2b" : "#4c8c80";
  ctx.beginPath(); ctx.arc(cx, cy, rad, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(G.overdrive, 0, 1)); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = INK;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = "bold " + (10 * scale) + "px " + FONT_UI;
  ctx.fillText("終極技", cx, cy - 9 * scale);
  ctx.font = "bold " + (active ? 12 : 13) * scale + "px " + FONT_DISPLAY;
  ctx.fillText(active ? "★ 發動" : Math.round(clamp(G.overdrive, 0, 1) * 100) + "%", cx, cy + 10 * scale);
  ctx.restore();
  ctx.textBaseline = "alphabetic";
}

function drawButton(r, label) {
  ctx.save();
  inkPanel(r.x, r.y, r.w, r.h, PAPER, 7, 2);
  ctx.fillStyle = INK;
  ctx.font = (18 * scale * 0.9) + "px " + FONT_UI;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + 1);
  ctx.restore();
  ctx.textBaseline = "alphabetic";
}
function drawBombButton() {
  const r = buttons.bomb;
  ctx.save();
  inkPanel(r.x, r.y, r.w, r.h, G.bombs > 0 ? "#e69258" : PAPER, 11, 3);
  ctx.fillStyle = INK;
  ctx.font = (26 * scale * 0.9) + "px " + FONT_UI;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("💣", r.x + r.w / 2, r.y + r.h / 2 - 2);
  ctx.fillStyle = INK;
  ctx.font = "bold " + (13 * scale) + "px " + FONT_DISPLAY;
  ctx.fillText("x" + G.bombs, r.x + r.w / 2, r.y + r.h - 8);
  ctx.restore();
  ctx.textBaseline = "alphabetic";
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------- 畫面：選單 / 暫停 / 結束 / 橫幅 ----------
const comicCover = new Image();
comicCover.decoding = "async";
comicCover.fetchPriority = "high";
comicCover.src = "art/comic/cover.webp";
const INK = "#1e140e", PAPER = "#f6e7c1", TURQUOISE = "#5fa89b", SUN = "#eab43d";
const VINTAGE_RED = "#c93b2b", VINTAGE_CARD = "#fbf0d2", SEPIA_MUTED = "#6d5640";
function inkPanel(x, y, w, h, fill, radius, depth = 3, innerRule = false) {
  ctx.fillStyle = INK;
  roundRect(x + depth, y + depth, w, h, radius); ctx.fill();
  ctx.fillStyle = fill; ctx.strokeStyle = INK; ctx.lineWidth = 2.6;
  roundRect(x, y, w, h, radius); ctx.fill(); ctx.stroke();
  if (innerRule && w > 80 && h > 80) {
    ctx.strokeStyle = "rgba(115, 84, 52, 0.35)"; ctx.lineWidth = 1.2;
    roundRect(x + 5, y + 5, w - 10, h - 10, Math.max(2, radius - 3)); ctx.stroke();
  }
}
// ── 1930s 復古卡通飛行員頭像繪製 ───────────────────────────────────────────
function drawPilotPortrait(cx, cy, r, pilotId, t = 0) {
  const pf = PILOT_PROFILES[pilotId] || PILOT_PROFILES.vanguard || {};
  const pk = pf.portrait || pilotId || "ace";
  const ringCol = pf.elColor || TURQUOISE;
  const lineW = Math.max(1.4, r * 0.085);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineJoin = "round"; ctx.lineCap = "round";

  // 外框黃銅徽章
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
  ctx.fillStyle = ringCol; ctx.fill();
  ctx.lineWidth = lineW * 1.15; ctx.strokeStyle = INK; ctx.stroke();

  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, r * 0.88, 0, TAU); ctx.clip();
  ctx.fillStyle = "#fbf0d2"; ctx.fillRect(-r, -r, r * 2, r * 2);

  // 背景復古放射線
  ctx.fillStyle = "rgba(234, 180, 61, 0.22)";
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + t * 0.2;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, a, a + 0.28); ctx.closePath(); ctx.fill();
  }

  // 角色耳朵／飾品（頭部底層）
  if (pk === "ace") {
    ctx.fillStyle = "#7a4a24"; ctx.strokeStyle = INK; ctx.lineWidth = lineW;
    ctx.beginPath(); ctx.ellipse(-r * 0.56, r * 0.08, r * 0.18, r * 0.34, 0.25, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(r * 0.56, r * 0.08, r * 0.18, r * 0.34, -0.25, 0, TAU); ctx.fill(); ctx.stroke();
  } else if (pk === "charlie") {
    ctx.fillStyle = "#e08538"; ctx.strokeStyle = INK; ctx.lineWidth = lineW;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * r * 0.2, -r * 0.38); ctx.lineTo(side * r * 0.54, -r * 0.72);
      ctx.lineTo(side * r * 0.56, -r * 0.22); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  } else if (pk === "daisy") {
    ctx.fillStyle = "#fff9e8"; ctx.strokeStyle = INK; ctx.lineWidth = lineW;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(side * r * 0.26, -r * 0.54, r * 0.14, r * 0.36, side * 0.18, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#f497b8";
      ctx.beginPath(); ctx.ellipse(side * r * 0.26, -r * 0.54, r * 0.07, r * 0.22, side * 0.18, 0, TAU); ctx.fill();
      ctx.fillStyle = "#fff9e8";
    }
  }

  // 領巾 / 衣領
  const scarfCol = pk === "ace" ? VINTAGE_RED : pk === "charlie" ? "#3b6da8" : pk === "daisy" ? "#5aa7c9" : pk === "amelia" ? "#8b6cc9" : pk === "joey" ? "#d9783b" : "#e05a8d";
  ctx.fillStyle = scarfCol; ctx.strokeStyle = INK; ctx.lineWidth = lineW;
  ctx.beginPath(); ctx.ellipse(0, r * 0.72, r * 0.56, r * 0.30, 0, 0, TAU); ctx.fill(); ctx.stroke();

  // 臉部輪廓
  const faceCol = pk === "charlie" ? "#f2a25c" : pk === "daisy" ? "#fff9e8" : "#f7dec0";
  ctx.fillStyle = faceCol; ctx.strokeStyle = INK; ctx.lineWidth = lineW;
  ctx.beginPath(); ctx.arc(0, r * 0.08, r * 0.45, 0, TAU); ctx.fill(); ctx.stroke();

  // 1930s 派對餅眼 (Pie-cut eyes)
  const bobY = Math.sin(t * 3.5) * r * 0.02;
  for (const side of [-1, 1]) {
    const ex = side * r * 0.17, ey = r * 0.02 + bobY;
    ctx.fillStyle = "#ffffff"; ctx.strokeStyle = INK; ctx.lineWidth = lineW * 0.8;
    ctx.beginPath(); ctx.ellipse(ex, ey, r * 0.10, r * 0.14, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.moveTo(ex, ey);
    ctx.arc(ex, ey, r * 0.068, 0.25, TAU - 0.35); ctx.closePath(); ctx.fill();
  }

  // 嘴巴／鼻子／鬍鬚細節
  ctx.strokeStyle = INK; ctx.lineWidth = lineW * 0.85;
  ctx.beginPath(); ctx.arc(0, r * 0.20, r * 0.16, 0.15, Math.PI - 0.15); ctx.stroke();
  if (pk === "ace" || pk === "charlie" || pk === "daisy") {
    ctx.fillStyle = pk === "daisy" ? "#e05a8d" : INK;
    ctx.beginPath(); ctx.ellipse(0, r * 0.12, r * 0.09, r * 0.06, 0, 0, TAU); ctx.fill();
  }
  if (pk === "charlie") {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * r * 0.24, r * 0.14); ctx.lineTo(side * r * 0.48, r * 0.10);
      ctx.moveTo(side * r * 0.24, r * 0.22); ctx.lineTo(side * r * 0.47, r * 0.24);
      ctx.stroke();
    }
  }

  // 飛行帽／眼鏡／皇冠（頂層特徵）
  if (pk === "ace" || pk === "daisy") {
    ctx.fillStyle = "#6e4628"; ctx.strokeStyle = INK; ctx.lineWidth = lineW;
    ctx.beginPath(); ctx.arc(0, -r * 0.04, r * 0.46, Math.PI, TAU); ctx.fill(); ctx.stroke();
    for (const side of [-1, 1]) {
      ctx.fillStyle = "#76d1e6";
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(side * r * 0.18 - r * 0.14, -r * 0.32, r * 0.28, r * 0.18, r * 0.05) : ctx.rect(side * r * 0.18 - r * 0.14, -r * 0.32, r * 0.28, r * 0.18);
      ctx.fill(); ctx.stroke();
    }
  } else if (pk === "charlie") {
    ctx.fillStyle = "#3b6da8"; ctx.strokeStyle = INK; ctx.lineWidth = lineW;
    ctx.beginPath(); ctx.arc(0, -r * 0.08, r * 0.45, Math.PI, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = VINTAGE_RED;
    ctx.beginPath(); ctx.ellipse(r * 0.14, -r * 0.14, r * 0.36, r * 0.10, -0.1, 0, TAU); ctx.fill(); ctx.stroke();
  } else if (pk === "amelia") {
    ctx.fillStyle = "#eab43d"; ctx.strokeStyle = INK; ctx.lineWidth = lineW;
    ctx.beginPath(); ctx.arc(0, -r * 0.06, r * 0.48, Math.PI * 0.9, TAU * 1.05); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#8b6cc9";
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.arc(side * r * 0.18, r * 0.01, r * 0.13, 0, TAU); ctx.fill(); ctx.stroke();
    }
  } else if (pk === "joey") {
    ctx.fillStyle = "#eab43d"; ctx.strokeStyle = INK; ctx.lineWidth = lineW;
    ctx.beginPath(); ctx.arc(0, -r * 0.05, r * 0.48, Math.PI, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = VINTAGE_RED;
    ctx.beginPath(); ctx.arc(0, -r * 0.27, r * 0.11, 0, TAU); ctx.fill(); ctx.stroke();
  } else if (pk === "elsa") {
    ctx.fillStyle = "#d9c2eb"; ctx.strokeStyle = INK; ctx.lineWidth = lineW;
    ctx.beginPath(); ctx.arc(0, -r * 0.06, r * 0.48, Math.PI, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = SUN;
    ctx.beginPath();
    ctx.moveTo(-r * 0.24, -r * 0.32); ctx.lineTo(-r * 0.16, -r * 0.62); ctx.lineTo(0, -r * 0.42);
    ctx.lineTo(r * 0.16, -r * 0.62); ctx.lineTo(r * 0.24, -r * 0.32); ctx.closePath();
    ctx.fill(); ctx.stroke();
  }
  ctx.restore();

  // S 級／A 級徽章角標（r 足夠大時顯示）
  if (r >= 22 && pf.rarity) {
    const bw = r * 0.48, bh = r * 0.34, bx = r * 0.52, by = -r * 0.68;
    inkPanel(bx - bw / 2, by - bh / 2, bw, bh, pf.rarity === "S" ? SUN : PAPER, 3, 1.4);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = pf.rarity === "S" ? VINTAGE_RED : INK;
    ctx.font = "900 " + (r * 0.26) + "px " + FONT_DISPLAY;
    ctx.fillText(pf.rarity, bx, by);
  }
  ctx.restore();
}

// ── 共用主城頂部資源欄與底部 5 頁導航列 ──────────────────────────────────────
function hubBounds() {
  const availW = W - SAFE.left - SAFE.right, availH = H - SAFE.top - SAFE.bottom;
  const wide = availW >= 690 && availW / availH > 1.1;
  const u = Math.min(wide ? 1.24 : 1.15, availW / (wide ? 900 : 380), availH / (wide ? 620 : 720));
  const w = Math.min(availW - 14 * u, (wide ? 980 : 454) * u);
  const left = SAFE.left + (availW - w) / 2;
  const topBarH = 44 * u, botNavH = 56 * u;
  const topBarY = SAFE.top + 6 * u;
  const botNavY = H - SAFE.bottom - botNavH - 6 * u;
  const contentTop = topBarY + topBarH + 8 * u;
  const contentH = Math.max(220 * u, botNavY - contentTop - 8 * u);
  return { availW, availH, wide, u, w, left, topBarY, topBarH, botNavY, botNavH, contentTop, contentH };
}

function drawLobbyTopBar(hb) {
  const { u, w, left, topBarY, topBarH } = hb;
  const pf = Meta.pilotProfile();
  const lv = Meta.pilotLevel();
  ctx.save();
  inkPanel(left, topBarY, w, topBarH, PAPER, 8 * u, 2.5 * u, true);

  // 左側：飛行員圓章＋稱號＋等級（點擊直達飛行員編隊）
  const pillW = Math.min(w * 0.43, 185 * u);
  ui.navPilot = { x: left + 3 * u, y: topBarY + 3 * u, w: pillW, h: topBarH - 6 * u };
  drawPilotPortrait(left + 23 * u, topBarY + topBarH / 2, 16 * u, Meta.selected, G.time);
  ctx.textBaseline = "middle"; ctx.textAlign = "left";
  ctx.fillStyle = INK; ctx.font = "900 " + 12 * u + "px " + FONT_DISPLAY;
  ctx.fillText(pf.pilotName.split(" ")[0] + " · Lv." + lv, left + 44 * u, topBarY + topBarH * 0.36, pillW - 46 * u);
  ctx.fillStyle = pf.rarity === "S" ? VINTAGE_RED : SEPIA_MUTED;
  ctx.font = "800 " + 9.5 * u + "px " + FONT_UI;
  ctx.fillText("[" + pf.rarity + "級 " + pf.element + "] 戰力強化", left + 44 * u, topBarY + topBarH * 0.72, pillW - 46 * u);

  // 右側快捷按鈕：🔊 聲音 / 🏅 榜單 / 🎬 片頭
  const iconS = 28 * u, iconGap = 4 * u, iconY = topBarY + (topBarH - iconS) / 2;
  const rightEdge = left + w - 7 * u;
  ui.navIntro = { x: rightEdge - iconS, y: iconY, w: iconS, h: iconS };
  ui.navBoard = { x: rightEdge - iconS * 2 - iconGap, y: iconY, w: iconS, h: iconS };
  ui.navSound = { x: rightEdge - iconS * 3 - iconGap * 2, y: iconY, w: iconS, h: iconS };
  for (const [r, lbl] of [[ui.navSound, Sound.muted ? "🔇" : "🔊"], [ui.navBoard, "🏅"], [ui.navIntro, "🎬"]]) {
    inkPanel(r.x, r.y, r.w, r.h, VINTAGE_CARD, 5 * u, 1.5 * u);
    ctx.textAlign = "center"; ctx.fillStyle = INK; ctx.font = 12 * u + "px " + FONT_UI;
    ctx.fillText(lbl, r.x + r.w / 2, r.y + r.h / 2 + 0.5 * u);
  }

  // 積分與星塵資源條
  const resRight = ui.navSound.x - 6 * u;
  ctx.textAlign = "right"; ctx.fillStyle = "#7a3b0e"; ctx.font = "900 " + 11.5 * u + "px " + FONT_UI;
  ctx.fillText("🎫 " + Meta.points + "  ✦ " + Meta.stars, resRight, topBarY + topBarH * 0.36, Math.max(60 * u, resRight - (left + pillW + 6 * u)));
  ctx.fillStyle = SEPIA_MUTED; ctx.font = "700 " + 9.5 * u + "px " + FONT_UI;
  ctx.fillText("最高 " + G.high + " · ★" + Meta.totalStoryStars() + "/30", resRight, topBarY + topBarH * 0.72, Math.max(60 * u, resRight - (left + pillW + 6 * u)));
  ctx.restore();
}

function drawBottomNav(activeState, hb) {
  const { u, w, left, botNavY, botNavH } = hb;
  const tabs = [
    { key: "navShop",   state: "shop",         icon: "🛍", label: "商城" },
    { key: "navHangar", state: "hangar",       icon: "✈",  label: "飛行員" },
    { key: "navMenu",   state: "menu",         icon: "☁",  label: "大廳" },
    { key: "navStory",  state: "story",        icon: "🗺", label: "冒險" },
    { key: "navAch",    state: "achievements", icon: "🏆", label: "成就" },
  ];
  ctx.save();
  inkPanel(left, botNavY, w, botNavH, "#e9d4a2", 9 * u, 3 * u, true);
  const gap = 5 * u, pad = 5 * u;
  const tw = (w - pad * 2 - gap * (tabs.length - 1)) / tabs.length;
  tabs.forEach((tb, i) => {
    const active = activeState === tb.state;
    const tx = left + pad + i * (tw + gap);
    const ty = botNavY + (active ? -4 * u : 4 * u), th = botNavH - (active ? 2 * u : 8 * u);
    ui[tb.key] = { x: tx, y: botNavY, w: tw, h: botNavH };
    inkPanel(tx, ty, tw, th, active ? SUN : VINTAGE_CARD, 7 * u, active ? 2.5 * u : 1.5 * u);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = active ? VINTAGE_RED : INK;
    ctx.font = (active ? 16 : 14) * u + "px " + FONT_UI;
    ctx.fillText(tb.icon, tx + tw / 2, ty + th * 0.38);
    ctx.fillStyle = INK;
    ctx.font = (active ? "900 " : "700 ") + 10.5 * u + "px " + FONT_UI;
    ctx.fillText(tb.label, tx + tw / 2, ty + th * 0.76, tw - 4 * u);
  });
  ctx.restore();
}

// ── 《發條特攻隊》風格雲端浮空艦大廳 ──────────────────────────────────────────
function drawMenu() {
  const hb = hubBounds();
  const { wide, u, w, left, contentTop, contentH } = hb;
  const pf = Meta.pilotProfile();
  const plv = Meta.pilotLevel();
  const patrol = Meta.patrolPending();
  const clearedCount = Object.values(Meta.storyCleared).filter((v) => v && v.stars > 0).length;
  const nextCh = STORY_CHAPTERS.find((c) => Meta.storyUnlocked(c.id) && !(Meta.storyCleared[String(c.id)]?.stars > 0))
    || STORY_CHAPTERS[Math.min(STORY_CHAPTERS.length - 1, clearedCount)]
    || STORY_CHAPTERS[0];

  ctx.save();
  ctx.fillStyle = "rgba(18, 12, 8, 0.76)"; ctx.fillRect(0, 0, W, H);
  drawLobbyTopBar(hb);

  // 中央舞台卡（天空雲海 + 旋轉發條齒輪 + 即時戰機與僚機編隊展示）
  const actionH = (wide ? 116 : 138) * u;
  const stageH = Math.max(150 * u, contentH - actionH - 10 * u);
  inkPanel(left, contentTop, w, stageH, "#23364b", 10 * u, 4 * u, true);

  ctx.save();
  ctx.beginPath(); ctx.rect(left + 4 * u, contentTop + 4 * u, w - 8 * u, stageH - 8 * u); ctx.clip();
  // 晴空雲層背景與發條大齒輪
  const skyG = ctx.createLinearGradient(0, contentTop, 0, contentTop + stageH);
  skyG.addColorStop(0, "#355e7d"); skyG.addColorStop(0.65, "#78a6b0"); skyG.addColorStop(1, "#e8d29d");
  ctx.fillStyle = skyG; ctx.fillRect(left, contentTop, w, stageH);

  // 慢轉復古黃銅齒輪剪影
  for (const [gx, gy, gr, teeth, dir] of [[left + w * 0.16, contentTop + stageH * 0.28, 48 * u, 10, 1], [left + w * 0.85, contentTop + stageH * 0.34, 58 * u, 12, -1]]) {
    ctx.save(); ctx.translate(gx, gy); ctx.rotate(G.time * 0.25 * dir);
    ctx.fillStyle = "rgba(234, 180, 61, 0.24)"; ctx.strokeStyle = "rgba(30, 20, 14, 0.32)"; ctx.lineWidth = 2 * u;
    ctx.beginPath();
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * TAU;
      ctx.lineTo(Math.cos(a) * gr * 1.15, Math.sin(a) * gr * 1.15);
      ctx.lineTo(Math.cos(a + 0.14) * gr * 0.9, Math.sin(a + 0.14) * gr * 0.9);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // 飄浮手繪卡通雲朵
  ctx.fillStyle = "rgba(251, 240, 210, 0.72)";
  for (let i = 0; i < 4; i++) {
    const cx0 = left + ((G.time * (18 + i * 7) + i * 130) % (w + 120)) - 60;
    const cy0 = contentTop + stageH * (0.18 + (i % 3) * 0.26);
    ctx.beginPath(); ctx.arc(cx0, cy0, 18 * u, 0, TAU); ctx.arc(cx0 + 18 * u, cy0 - 6 * u, 22 * u, 0, TAU); ctx.arc(cx0 + 38 * u, cy0, 16 * u, 0, TAU); ctx.fill();
  }

  // 左上角標題字樣
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.font = "italic 900 " + 28 * u + "px " + FONT_DISPLAY;
  ctx.lineWidth = 4.5 * u; ctx.strokeStyle = INK;
  ctx.strokeText("星塵防線", left + 16 * u, contentTop + 26 * u);
  ctx.fillStyle = PAPER; ctx.fillText("星塵防線", left + 16 * u, contentTop + 26 * u);
  ctx.font = "bold " + 10.5 * u + "px " + FONT_DISPLAY;
  ctx.strokeText("1930s CLOCKWORK ACE · " + STORY_ARC.title, left + 16 * u, contentTop + 48 * u);
  ctx.fillStyle = SUN; ctx.fillText("1930s CLOCKWORK ACE · " + STORY_ARC.title, left + 16 * u, contentTop + 48 * u);

  // 中央戰機與雙僚機懸停演出（跟隨目前塗裝與特效光環）
  const shipX = left + w * (wide ? 0.48 : 0.50);
  const shipY = contentTop + stageH * (wide ? 0.48 : 0.46) + Math.sin(G.time * 2.4) * 5 * u;
  const shipScale = (wide ? 1.55 : 1.38) * u;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(shipX + side * 62 * u, shipY + 18 * u + Math.cos(G.time * 2.8 + side) * 4 * u);
    drawPlayerShip(shipScale * 0.56, 2, Meta.shipDef().color, Meta.selected, Meta.equippedSkin);
    ctx.restore();
  }
  ctx.save(); ctx.translate(shipX, shipY);
  drawSkinAura(0, 0, shipScale, Meta.equippedSkin, G.time);
  drawPlayerShip(shipScale, 4, Meta.shipDef().color, Meta.selected, Meta.equippedSkin);
  ctx.restore();

  // 左下／左下角：雲端巡邏掛機飛船按鈕（有獎勵時金色脈動）
  const patW = Math.min(156 * u, w * 0.42), patH = 44 * u;
  const patX = left + 12 * u, patY = contentTop + stageH - patH - 12 * u;
  ui.menuPatrol = { x: patX, y: patY, w: patW, h: patH };
  const patReady = patrol.points > 0;
  inkPanel(patX, patY, patW, patH, patReady ? SUN : VINTAGE_CARD, 7 * u, 2.2 * u);
  ctx.textAlign = "left"; ctx.fillStyle = INK; ctx.font = "900 " + 11.5 * u + "px " + FONT_UI;
  ctx.fillText("⏱ 雲端巡邏" + (patReady ? " · 可領!" : ""), patX + 9 * u, patY + patH * 0.34, patW - 14 * u);
  ctx.fillStyle = patReady ? VINTAGE_RED : SEPIA_MUTED; ctx.font = "800 " + 10 * u + "px " + FONT_UI;
  ctx.fillText(patReady ? ("+" + patrol.points + "積分  +" + patrol.stars + "星塵") : "蓄能中 (1分起領)", patX + 9 * u, patY + patH * 0.72, patW - 14 * u);

  // 右下角：飛行員裝備＆特技銘牌（點擊可直達飛行員頁）
  const cardW = Math.min(182 * u, w * 0.48), cardH = 54 * u;
  const cardX = left + w - cardW - 12 * u, cardY = contentTop + stageH - cardH - 10 * u;
  inkPanel(cardX, cardY, cardW, cardH, PAPER, 7 * u, 2.2 * u);
  drawPilotPortrait(cardX + 26 * u, cardY + cardH / 2, 19 * u, Meta.selected, G.time);
  ctx.textAlign = "left"; ctx.fillStyle = INK; ctx.font = "900 " + 12 * u + "px " + FONT_DISPLAY;
  ctx.fillText(pf.pilotName + "  Lv." + plv, cardX + 50 * u, cardY + cardH * 0.30, cardW - 56 * u);
  ctx.fillStyle = "#8a271c"; ctx.font = "800 " + 9.5 * u + "px " + FONT_UI;
  ctx.fillText("吸粉特技：" + pf.stuntName, cardX + 50 * u, cardY + cardH * 0.58, cardW - 56 * u);
  ctx.fillStyle = SEPIA_MUTED; ctx.font = "700 " + 9 * u + "px " + FONT_UI;
  ctx.fillText("塗裝：" + Meta.skinDef().name, cardX + 50 * u, cardY + cardH * 0.82, cardW - 56 * u);
  ctx.restore();

  // 下方出擊控制台
  const actY = contentTop + stageH + 10 * u;
  const bigH = Math.min(62 * u, actionH * 0.52);
  const gap = 7 * u;
  if (wide) {
    const bw = (w - gap) / 2;
    ui.menuStory = { x: left, y: actY, w: bw, h: actionH * 0.62 };
    ui.menuChallenge = { x: left + bw + gap, y: actY, w: bw, h: actionH * 0.62 };
    ui.menuStart = ui.menuChallenge;
    inkPanel(ui.menuStory.x, ui.menuStory.y, ui.menuStory.w, ui.menuStory.h, SUN, 8 * u, 3 * u);
    ctx.textAlign = "center"; ctx.fillStyle = INK; ctx.font = "900 " + 18 * u + "px " + FONT_DISPLAY;
    ctx.fillText("▶ 主線冒險 · 第 " + nextCh.id + " 章", ui.menuStory.x + bw / 2, actY + ui.menuStory.h * 0.38, bw - 14 * u);
    ctx.fillStyle = "#5c2e0e"; ctx.font = "800 " + 11 * u + "px " + FONT_UI;
    ctx.fillText(nextCh.title + "（已破 " + clearedCount + "/10 章）", ui.menuStory.x + bw / 2, actY + ui.menuStory.h * 0.72, bw - 14 * u);

    inkPanel(ui.menuChallenge.x, ui.menuChallenge.y, ui.menuChallenge.w, ui.menuChallenge.h, TURQUOISE, 8 * u, 3 * u);
    ctx.fillStyle = INK; ctx.font = "900 " + 18 * u + "px " + FONT_DISPLAY;
    ctx.fillText("🔥 無盡挑戰模式", ui.menuChallenge.x + bw / 2, actY + ui.menuChallenge.h * 0.38, bw - 14 * u);
    ctx.fillStyle = "#16332d"; ctx.font = "800 " + 11 * u + "px " + FONT_UI;
    ctx.fillText("難度無上限 · 賺取商城積分與星塵", ui.menuChallenge.x + bw / 2, actY + ui.menuChallenge.h * 0.72, bw - 14 * u);

    const subY = actY + ui.menuStory.h + 8 * u, subH = Math.max(28 * u, actionH - ui.menuStory.h - 8 * u);
    const subCount = window.StarfallShell ? 3 : 1;
    const sw = (w - gap * (subCount - 1)) / subCount;
    ui.menuTut = pill(left + sw / 2, subY + subH / 2, sw, subH, "🎓 飛行＆吸粉教學", false, 11.5 * u);
    ui.menuApp = window.StarfallShell ? pill(left + sw * 1.5 + gap, subY + subH / 2, sw, subH, "離線安裝說明", false, 11 * u) : null;
    ui.menuCounter = window.StarfallShell ? pill(left + sw * 2.5 + gap * 2, subY + subH / 2, sw, subH, "紅王試飛場", false, 11 * u) : null;
  } else {
    ui.menuStory = { x: left, y: actY, w, h: bigH };
    inkPanel(left, actY, w, bigH, SUN, 8 * u, 3 * u);
    ctx.textAlign = "center"; ctx.fillStyle = INK; ctx.font = "900 " + 19 * u + "px " + FONT_DISPLAY;
    ctx.fillText("▶ 主線冒險 · 第 " + nextCh.id + " 章", left + w / 2, actY + bigH * 0.37, w - 18 * u);
    ctx.fillStyle = "#5c2e0e"; ctx.font = "800 " + 11 * u + "px " + FONT_UI;
    ctx.fillText(nextCh.title + " · 浮空島章節圖", left + w / 2, actY + bigH * 0.72, w - 18 * u);

    const row2Y = actY + bigH + 7 * u, row2H = Math.max(36 * u, actionH - bigH - 7 * u);
    const chalW = w * (window.StarfallShell ? 0.50 : 0.68);
    ui.menuChallenge = { x: left, y: row2Y, w: chalW, h: row2H };
    ui.menuStart = ui.menuChallenge;
    inkPanel(left, row2Y, chalW, row2H, TURQUOISE, 7 * u, 2.5 * u);
    ctx.fillStyle = INK; ctx.font = "900 " + 14.5 * u + "px " + FONT_DISPLAY;
    ctx.fillText("🔥 無盡挑戰", left + chalW / 2, row2Y + row2H * 0.37, chalW - 10 * u);
    ctx.fillStyle = "#16332d"; ctx.font = "700 " + 9.5 * u + "px " + FONT_UI;
    ctx.fillText("無限波次衝分", left + chalW / 2, row2Y + row2H * 0.73, chalW - 10 * u);

    const remX = left + chalW + gap, remW = w - chalW - gap;
    if (window.StarfallShell) {
      const sbW = (remW - gap) / 2;
      ui.menuTut = pill(remX + sbW / 2, row2Y + row2H / 2, sbW, row2H, "🎓 教學", false, 11 * u);
      ui.menuApp = pill(remX + sbW * 1.5 + gap, row2Y + row2H / 2, sbW, row2H, "離線", false, 11 * u);
      ui.menuCounter = null;
    } else {
      ui.menuTut = pill(remX + remW / 2, row2Y + row2H / 2, remW, row2H, "🎓 飛行教學", false, 11.5 * u);
      ui.menuApp = null;
      ui.menuCounter = null;
    }
  }

  drawBottomNav("menu", hb);
  // 兼容舊測試／快捷鍵參考矩形
  ui.menuShop = ui.navShop; ui.menuHangar = ui.navHangar; ui.menuAch = ui.navAch;
  ui.menuBoard = ui.navBoard; ui.menuSound = ui.navSound; ui.menuIntro = ui.navIntro;
  ctx.restore();
}
// 描邊保護淺色雪地與沙地上方的 HUD 文字。
function inkLabel(text, x, y) {
  ctx.save();
  ctx.lineJoin = "round"; ctx.strokeStyle = INK; ctx.lineWidth = 3.2 * scale;
  ctx.strokeText(text, x, y); ctx.fillText(text, x, y);
  ctx.restore();
}

// 膠囊按鈕（即時模式）：畫出並回傳可點矩形；w 由呼叫端依文字量測，不會溢出
function pill(cx, cy, w, h, label, active, fontPx) {
  const r = { x: cx - w / 2, y: cy - h / 2, w, h };
  ctx.save();
  inkPanel(r.x, r.y, w, h, active ? TURQUOISE : VINTAGE_CARD, 5, 2.5);
  ctx.fillStyle = INK;
  ctx.font = "bold " + (fontPx || 13 * scale) + "px " + FONT_UI;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(label, cx, cy + 0.5);
  ctx.restore();
  ctx.textBaseline = "alphabetic";
  return r;
}

function drawPaused() {
  ctx.fillStyle = "rgba(20, 12, 7, 0.76)";
  ctx.fillRect(0, 0, W, H);
  const cx = W / 2, cw = Math.min(W - 30 * scale, 320 * scale), hasBuild = pausedFrom === "playing" && player;
  const ch = (hasBuild ? 286 : 228) * scale;
  const topY = hasBuild ? H * 0.24 : H * 0.30;
  inkPanel(cx - cw / 2, topY, cw, ch, PAPER, 10 * scale, 5 * scale, true);
  ctx.textAlign = "center";
  ctx.fillStyle = INK;
  ctx.font = "900 " + (32 * scale) + "px " + FONT_DISPLAY;
  ctx.fillText(pausedFrom === "tutorial" ? "教學暫停" : "中場休息", cx, topY + 42 * scale);
  let btnStart = topY + 92 * scale;
  // 暫停畫面本局裝備與超武流派檢視器（源自實機影片 #37/#52）
  if (hasBuild) {
    const pf = Meta.pilotProfile(Meta.selected);
    const techList = Object.keys(SUPER_TECH_DEF).filter((id) => (player.tech?.[id] || 0) > 0);
    const techTxt = techList.length
      ? techList.map((id) => SUPER_TECH_DEF[id].icon + (player.tech[id] >= 3 ? "EVO" : "★".repeat(player.tech[id]))).join(" ")
      : "尚未取得超武配件";
    inkPanel(cx - cw * 0.44, topY + 62 * scale, cw * 0.88, 56 * scale, "#f4e5c0", 6 * scale, 1.5 * scale);
    ctx.fillStyle = INK; ctx.font = "900 " + (11.5 * scale) + "px " + FONT_UI;
    ctx.fillText(pf.pilotName + " · 散彈+" + player.spread + " · 攻+" + player.dmg + " · 速+" + player.rapid, cx, topY + 79 * scale, cw * 0.82);
    ctx.fillStyle = "#35665d"; ctx.font = "800 " + (11.5 * scale) + "px " + FONT_UI;
    ctx.fillText("超武：" + techTxt, cx, topY + 101 * scale, cw * 0.82);
    btnStart = topY + 150 * scale;
  }
  // 兩顆按鈕：繼續遊戲 / 回大廳
  const touchH = Math.max(44, 46 * scale), btn1Y = btnStart, nextY = btn1Y + touchH + Math.max(10, 14 * scale);
  ui.pauseResume = pill(cx, btn1Y, 210 * scale, touchH, pausedFrom === "tutorial" ? "▶ 繼續教學" : "▶ 繼續遊戲", true, 16 * scale);
  ui.pauseQuit = pill(cx, nextY, 210 * scale, touchH, counterDrill ? "回試飛簡報" : "⌂ 回大廳", false, 16 * scale);
  ctx.fillStyle = SEPIA_MUTED; ctx.font = (12 * scale) + "px " + FONT_UI;
  ctx.fillText(pausedFrom === "tutorial" ? "回大廳可重新開始教學" : "回大廳會結束這一局", cx, nextY + touchH / 2 + 16 * scale);
}

function drawGameOver() {
  ctx.fillStyle = "rgba(20, 12, 7, 0.84)";
  ctx.fillRect(0, 0, W, H);
  const cx = W / 2;
  const cw = Math.min(W - 24 * scale, 360 * scale), ch = Math.min(H - SAFE.top - SAFE.bottom - 18 * scale, 540 * scale);
  const cy = SAFE.top + (H - SAFE.top - SAFE.bottom - ch) / 2;
  inkPanel(cx - cw / 2, cy, cw, ch, PAPER, 10 * scale, 5 * scale, true);
  ctx.textAlign = "center";
  ctx.fillStyle = VINTAGE_RED;
  ctx.font = "900 " + (28 * scale) + "px " + FONT_DISPLAY;
  ctx.fillText("航程結束", cx, cy + 38 * scale);
  ctx.fillStyle = SEPIA_MUTED;
  ctx.font = "bold " + (12 * scale) + "px " + FONT_UI;
  ctx.fillText(G.mode === "story" ? ("劇情模式 · 第 " + G.storyChapter + " 章") : ("無盡挑戰 · 抵達第 " + G.wave + " 波"), cx, cy + 60 * scale);

  // 評級徽章（總取消數 + 最高連段 → D~SS）
  const rc = { SS: "#c93b2b", S: "#d4931d", A: "#3a7d72", B: "#567d46", C: "#4e5f7d", D: "#7b634b" }[G.rating] || INK;
  ctx.save();
  ctx.fillStyle = rc;
  ctx.strokeStyle = INK; ctx.lineWidth = 4 * scale;
  ctx.font = "900 " + (64 * scale) + "px " + FONT_DISPLAY;
  ctx.strokeText(G.rating || "-", cx, cy + 122 * scale);
  ctx.fillText(G.rating || "-", cx, cy + 122 * scale);
  ctx.restore();
  ctx.fillStyle = SEPIA_MUTED; ctx.font = "bold " + (11.5 * scale) + "px " + FONT_UI;
  ctx.fillText("評 級", cx, cy + 146 * scale);

  if (G.newRecord) {
    ctx.fillStyle = "#b87414";
    ctx.font = "bold " + (17 * scale) + "px " + FONT_DISPLAY;
    ctx.fillText("🏆 刷新紀錄！", cx, cy + 170 * scale);
  }
  ctx.fillStyle = INK;
  ctx.font = "900 " + (28 * scale) + "px " + FONT_DISPLAY;
  ctx.fillText(String(G.score), cx, cy + 204 * scale);
  ctx.fillStyle = SEPIA_MUTED;
  ctx.font = "bold " + (13 * scale) + "px " + FONT_UI;
  ctx.fillText("彈幕取消 " + G.cancelTotal + "　·　最高連段 " + G.maxCancelCombo, cx, cy + 230 * scale);
  ctx.fillText("最高分 " + G.high + "　·　抵達第 " + G.wave + " 波", cx, cy + 250 * scale);

  // 本局獲得積分與星塵
  inkPanel(cx - cw * 0.41, cy + 264 * scale, cw * 0.82, 28 * scale, "#f0ddb0", 6 * scale, 1.5 * scale);
  ctx.fillStyle = "#7a3b0e";
  ctx.font = "900 " + (13.5 * scale) + "px " + FONT_UI;
  ctx.fillText("🎫 +" + G.pointsEarned + " 遊戲積分   ·   ✦ +" + G.starsEarned + " 星塵", cx, cy + 282 * scale);

  ui.scoreEntryBtn = null;
  ui.replayBtn = null;
  if (G.rankQualified) {
    ctx.fillStyle = VINTAGE_RED;
    ctx.font = "bold " + (13.5 * scale) + "px " + FONT_UI;
    ctx.fillText("🏆 已進榜，可登錄名字", cx, cy + 310 * scale);
  }

  const ctaY = cy + (G.rankQualified ? 342 : 326) * scale;
  ui.replayBtn = pill(cx, ctaY, 190 * scale, 44 * scale, G.mode === "story" ? "再戰本章" : "再飛一趟", true, 16 * scale);
  if (G.rankQualified) {
    ui.scoreEntryBtn = pill(cx, ctaY + 49 * scale, 174 * scale, 36 * scale, "登錄排行榜", false, 13 * scale);
  }
  const secY = ctaY + (G.rankQualified ? 94 : 54) * scale;
  const secW = 122 * scale;
  ui.shareBtn = pill(cx - secW * 0.56, secY, secW, 36 * scale, "分享成績卡", false, 12.5 * scale);
  ui.overMenuBtn = pill(cx + secW * 0.56, secY, secW, 36 * scale, "⌂ 回大廳", false, 12.5 * scale);

  if (G.overTimer <= 0 && Math.floor(G.time * 1.5) % 2 === 0) {
    ctx.fillStyle = SEPIA_MUTED;
    ctx.font = "bold " + (12.5 * scale) + "px " + FONT_UI;
    ctx.fillText("點擊空白處也可再玩", cx, cy + ch - 14 * scale);
  }
}
// 分享/下載一張成績卡（離屏 canvas 繪製 → navigator.share 有就用、否則存圖）
function shareResult() {
  try {
    const c = document.createElement("canvas"); c.width = 600; c.height = 800;
    const g = c.getContext("2d");
    g.fillStyle = "#1e140e"; g.fillRect(0, 0, 600, 800);
    g.fillStyle = "#f6e7c1"; g.fillRect(22, 22, 556, 756);
    g.strokeStyle = "#1e140e"; g.lineWidth = 6; g.strokeRect(22, 22, 556, 756);
    g.strokeStyle = "#b59d6d"; g.lineWidth = 2; g.strokeRect(34, 34, 532, 732);
    g.textAlign = "center";
    g.fillStyle = "#1e140e"; g.font = "900 46px " + FONT_DISPLAY; g.fillText("星塵防線", 300, 114);
    g.fillStyle = "#c93b2b"; g.font = "bold 22px " + FONT_DISPLAY; g.fillText("S T A R F A L L · 1930s 復古空戰", 300, 154);
    const rc = { SS: "#c93b2b", S: "#d4931d", A: "#3a7d72", B: "#567d46", C: "#4e5f7d", D: "#7b634b" }[G.rating] || "#1e140e";
    g.fillStyle = rc; g.font = "900 160px " + FONT_DISPLAY; g.fillText(G.rating || "-", 300, 395);
    g.fillStyle = "#1e140e"; g.font = "900 56px " + FONT_DISPLAY; g.fillText(String(G.score), 300, 495);
    g.fillStyle = "#5c4734"; g.font = "bold 24px " + FONT_UI;
    g.fillText("彈幕取消 " + G.cancelTotal + "   ·   最高連段 " + G.maxCancelCombo, 300, 560);
    g.fillText("抵達第 " + G.wave + " 波", 300, 600);
    g.fillStyle = "#7b634b"; g.font = "bold 20px " + FONT_UI; g.fillText("子彈打子彈，你能拿幾級？", 300, 718);
    c.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], "starfall.png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: "星塵防線", text: "我拿到 " + G.rating + " 評級！" }).catch(() => {});
      } else {
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "starfall-score.png"; a.click();
      }
    }, "image/png");
  } catch (e) {}
}

// 進榜輸入名字
function drawEnterScore() {
  ctx.fillStyle = "rgba(20, 12, 7, 0.86)"; ctx.fillRect(0, 0, W, H);
  const cx = W / 2, cw = Math.min(W - 28 * scale, 340 * scale), ch = 400 * scale;
  const cy = SAFE.top + (H - SAFE.top - SAFE.bottom - ch) / 2;
  inkPanel(cx - cw / 2, cy, cw, ch, PAPER, 10 * scale, 5 * scale, true);
  ctx.textAlign = "center";
  ctx.fillStyle = VINTAGE_RED; ctx.font = "900 " + (28 * scale) + "px " + FONT_DISPLAY;
  ctx.fillText("🏆 進入排行榜！", cx, cy + 48 * scale);
  ctx.fillStyle = INK; ctx.font = "900 " + (28 * scale) + "px " + FONT_DISPLAY;
  ctx.fillText(String(G.score), cx, cy + 88 * scale);
  ctx.fillStyle = SEPIA_MUTED; ctx.font = "bold " + (14 * scale) + "px " + FONT_UI;
  ctx.fillText("輸入你的名字（3 個字母）", cx, cy + 120 * scale);

  const slotW = 56 * scale, gap = 18 * scale, total = slotW * 3 + gap * 2;
  const sx = cx - total / 2 + slotW / 2, sy = cy + 218 * scale;
  ui.nameUp = []; ui.nameDown = []; ui.nameSlotRect = [];
  for (let i = 0; i < 3; i++) {
    const x = sx + i * (slotW + gap), active = i === nameSlot;
    const aw = Math.max(54, 50 * scale), ah = Math.max(44, 40 * scale); // 觸控目標 ≥ 44px
    ui.nameUp[i] = pill(x, sy - 58 * scale, aw, ah, "▲", active);
    ctx.fillStyle = active ? SUN : VINTAGE_CARD;
    roundRect(x - slotW / 2, sy - 28 * scale, slotW, 56 * scale, 8); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = active ? 3 : 2; ctx.stroke();
    ui.nameSlotRect[i] = { x: x - slotW / 2, y: sy - 28 * scale, w: slotW, h: 56 * scale };
    ctx.fillStyle = INK; ctx.font = "900 " + (32 * scale) + "px " + FONT_DISPLAY;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(nameSlots[i], x, sy + 1 * scale);
    ctx.textBaseline = "alphabetic";
    ui.nameDown[i] = pill(x, sy + 58 * scale, aw, ah, "▼", active);
  }
  ui.nameOK = pill(cx, cy + ch - 44 * scale, 150 * scale, 46 * scale, "確定 ✓", true);
}

function drawLeaderboard() {
  ctx.fillStyle = "rgba(20, 12, 7, 0.88)"; ctx.fillRect(0, 0, W, H);
  const cx = W / 2, cw = Math.min(W - 24 * scale, 390 * scale), ch = Math.min(H - SAFE.top - SAFE.bottom - 28 * scale, 540 * scale);
  const cy = SAFE.top + (H - SAFE.top - SAFE.bottom - ch) / 2;
  inkPanel(cx - cw / 2, cy, cw, ch, PAPER, 10 * scale, 5 * scale, true);
  ctx.textAlign = "center";
  ctx.fillStyle = INK; ctx.font = "900 " + (28 * scale) + "px " + FONT_DISPLAY;
  ctx.fillText("🏅 排行榜", cx, cy + 46 * scale);
  const list = Board.list;
  if (!list.length) {
    ctx.fillStyle = SEPIA_MUTED; ctx.font = "bold " + (15 * scale) + "px " + FONT_UI;
    ctx.fillText("還沒有紀錄，快去刷新高分！", cx, cy + ch * 0.48);
  } else {
    const top = cy + 92 * scale, rowH = Math.min(40 * scale, (ch - 145 * scale) / list.length);
    for (let i = 0; i < list.length; i++) {
      const y = top + i * rowH, hot = i === lastRank;
      ctx.fillStyle = hot ? VINTAGE_RED : INK;
      ctx.font = (hot ? "900 " : "bold ") + (16 * scale) + "px " + FONT_UI;
      ctx.textAlign = "left";
      ctx.fillText((i + 1) + ".  " + list[i].name, cx - cw * 0.39, y);
      ctx.textAlign = "center"; ctx.fillStyle = hot ? VINTAGE_RED : SEPIA_MUTED;
      ctx.font = "bold " + (12 * scale) + "px " + FONT_UI;
      ctx.fillText("第 " + list[i].wave + " 波", cx, y);
      ctx.textAlign = "right"; ctx.fillStyle = hot ? VINTAGE_RED : INK;
      ctx.font = (hot ? "900 " : "bold ") + (16 * scale) + "px " + FONT_DISPLAY;
      ctx.fillText(String(list[i].score), cx + cw * 0.39, y);
    }
  }
  ctx.textAlign = "center"; ctx.fillStyle = SEPIA_MUTED; ctx.font = "bold " + (14 * scale) + "px " + FONT_UI;
  if (Math.floor(G.time * 1.5) % 2 === 0) ctx.fillText("點擊返回", cx, cy + ch - 22 * scale);
}

// 文字自動換行輔助（支援中文無空白字元逐字折行）
function wrapLines(text, maxW) {
  const out = [];
  let line = "";
  for (const ch of String(text || "")) {
    if (ch === "\n") { out.push(line); line = ""; continue; }
    const test = line + ch;
    if (line && ctx.measureText(test).width > maxW) {
      out.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) out.push(line);
  return out;
}

// ── 108 成就牆（含頂部資源欄與底部 5 頁導航列）────────────────────────────────
function drawAchievements() {
  const hb = hubBounds();
  const { wide, u, w, left, contentTop: top, contentH: h } = hb;
  const pad = 12 * u, x = left + pad, cw = w - pad * 2;

  ctx.save();
  ctx.fillStyle = "rgba(20, 12, 7, 0.88)"; ctx.fillRect(0, 0, W, H);
  drawLobbyTopBar(hb);
  inkPanel(left, top, w, h, PAPER, 10 * u, 4 * u, true);

  // 標頭與進度條
  ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.fillStyle = INK;
  ctx.font = "900 " + 19 * u + "px " + FONT_DISPLAY;
  ctx.fillText("🏆 榮耀成就牆", x, top + 22 * u);
  ctx.textAlign = "right"; ctx.font = "800 " + 12 * u + "px " + FONT_UI;
  ctx.fillText(Ach.count() + " / " + ACHIEVEMENTS.length + " 已達成", left + w - pad, top + 22 * u, cw * 0.5);

  const barY = top + 38 * u, barH = 11 * u;
  const pct = ACHIEVEMENTS.length ? Ach.count() / ACHIEVEMENTS.length : 0;
  inkPanel(x, barY, cw, barH, "#dfd1af", 4 * u, 1.5 * u);
  if (pct > 0) {
    ctx.fillStyle = SUN;
    ctx.fillRect(x + 2 * u, barY + 2 * u, Math.max(6 * u, (cw - 4 * u) * pct), barH - 4 * u);
  }
  ctx.textAlign = "center"; ctx.fillStyle = INK; ctx.font = "900 " + 9 * u + "px " + FONT_UI;
  ctx.fillText(Math.round(pct * 100) + "%", left + w / 2, barY + barH / 2 + 0.5 * u);

  // 7 大分類篩選按鈕列
  const tabY = top + 56 * u, tabH = 24 * u, tabGap = 4 * u;
  const tabW = (cw - (ACHIEVEMENT_CATS.length - 1) * tabGap) / ACHIEVEMENT_CATS.length;
  ui.achCatRects = [];
  ACHIEVEMENT_CATS.forEach((cat, i) => {
    const tx = x + i * (tabW + tabGap);
    const active = achCat === cat.id;
    ui.achCatRects.push({ x: tx, y: tabY, w: tabW, h: tabH, id: cat.id });
    inkPanel(tx, tabY, tabW, tabH, active ? SUN : VINTAGE_CARD, 5 * u, active ? 2 : 1);
    ctx.textAlign = "center"; ctx.fillStyle = INK;
    ctx.font = (active ? "900 " : "700 ") + 10.5 * u + "px " + FONT_UI;
    ctx.fillText(cat.name, tx + tabW / 2, tabY + tabH / 2, tabW - 4 * u);
  });

  // 篩選後分頁顯示
  const list = achCat === "all" ? ACHIEVEMENTS : ACHIEVEMENTS.filter((a) => a.cat === achCat);
  const cols = wide ? 3 : 2, rows = wide ? 4 : 5, perPage = cols * rows;
  const pages = Math.max(1, Math.ceil(list.length / perPage));
  achPage = clamp(achPage, 0, pages - 1);
  const slice = list.slice(achPage * perPage, (achPage + 1) * perPage);

  const gridTop = top + 88 * u, footerH = 38 * u, gridH = h - 88 * u - footerH - 8 * u;
  const gap = 6 * u, cardW = (cw - (cols - 1) * gap) / cols, cardH = (gridH - (rows - 1) * gap) / rows;
  slice.forEach((a, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const cx0 = x + col * (cardW + gap), cy0 = gridTop + row * (cardH + gap);
    const got = Ach.has(a.id);
    inkPanel(cx0, cy0, cardW, cardH, got ? "#fbf0d2" : "#e3d6b8", 6 * u, got ? 2.2 * u : 1.4 * u);

    const mx = cx0 + 16 * u, my = cy0 + cardH * 0.42;
    ctx.beginPath(); ctx.arc(mx, my, 9.5 * u, 0, TAU);
    ctx.fillStyle = got ? SUN : "#c6b796"; ctx.fill();
    ctx.lineWidth = 1.5 * u; ctx.strokeStyle = INK; ctx.stroke();
    ctx.textAlign = "center"; ctx.fillStyle = got ? VINTAGE_RED : "#6d5b46";
    ctx.font = "900 " + 10.5 * u + "px " + FONT_DISPLAY;
    ctx.fillText(got ? "★" : "🔒", mx, my + 0.5 * u);

    const tx = cx0 + 30 * u, tw = cardW - 35 * u;
    ctx.textAlign = "left";
    ctx.fillStyle = got ? INK : "#786651";
    ctx.font = "900 " + 11.5 * u + "px " + FONT_UI;
    ctx.fillText(a.name, tx, cy0 + cardH * 0.28, tw);

    ctx.fillStyle = got ? SEPIA_MUTED : "#92816c";
    ctx.font = "600 " + 9.5 * u + "px " + FONT_UI;
    ctx.fillText(a.desc, tx, cy0 + cardH * 0.59, tw);

    ctx.fillStyle = got ? "#2d6f62" : "#8b7256";
    ctx.font = "800 " + 9 * u + "px " + FONT_UI;
    ctx.fillText((got ? "✓ 已頒獎 · " : "獎勵 ") + "+" + (a.pts || 50) + " 積分", tx, cy0 + cardH * 0.84, tw);
  });

  // 頁尾分頁
  const footY = top + h - 22 * u, btnH = 26 * u;
  const pageBtnW = Math.min(86 * u, cw * 0.25);
  ui.achPrev = pill(x + pageBtnW / 2, footY, pageBtnW, btnH, "◀ 上一頁", achPage > 0, 11 * u);
  ui.achNext = pill(left + w - pad - pageBtnW / 2, footY, pageBtnW, btnH, "下一頁 ▶", achPage < pages - 1, 11 * u);

  ctx.textAlign = "center"; ctx.fillStyle = SEPIA_MUTED;
  ctx.font = "800 " + 10.5 * u + "px " + FONT_UI;
  ctx.fillText("第 " + (achPage + 1) + " / " + pages + " 頁（" + list.length + " 項）", left + w / 2, footY);

  drawBottomNav("achievements", hb);
  ui.achBack = ui.navMenu;
  ctx.restore();
}
function achWallTap(px, py) {
  if (hubNavTap(px, py)) return;
  if (inRect(px, py, ui.achBack)) { uiTap(px, py, "back"); G.state = "menu"; return; }
  if (inRect(px, py, ui.achPrev)) {
    if (achPage > 0) { achPage--; uiTap(px, py, "tab"); }
    else uiTap(px, py, "error");
    return;
  }
  if (inRect(px, py, ui.achNext)) {
    const list = achCat === "all" ? ACHIEVEMENTS : ACHIEVEMENTS.filter((a) => a.cat === achCat);
    const wide = (W - SAFE.left - SAFE.right) >= 690 && (W - SAFE.left - SAFE.right) / (H - SAFE.top - SAFE.bottom) > 1.1;
    const pages = Math.max(1, Math.ceil(list.length / (wide ? 12 : 10)));
    if (achPage < pages - 1) { achPage++; uiTap(px, py, "tab"); }
    else uiTap(px, py, "error");
    return;
  }
  if (ui.achCatRects) {
    for (const r of ui.achCatRects) {
      if (inRect(px, py, r)) {
        achCat = r.id; achPage = 0;
        uiTap(px, py, "tab");
        return;
      }
    }
  }
}

// ── 開場 1930s 短動畫（直達主選單）──────────────────────────────────────────
function drawIntro() {
  const t = clamp(G.introT, 0, G.introDur);
  const cx = W / 2, cy = H / 2, u = Math.min(1.3, W / 420, H / 680);

  // 最後 1.0 秒無縫虹膜圓形開閘切入主選單
  if (t >= 3.6) {
    const k = clamp((t - 3.6) / 1.0, 0, 1);
    const ease = 1 - Math.pow(1 - k, 3);
    const maxR = Math.hypot(W, H) * 0.65;
    ctx.fillStyle = "#160e08"; ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(4, maxR * ease), 0, TAU); ctx.clip();
    // 繪製底層選單背景與主選單卡片
    ctx.fillStyle = "#2b1c12"; ctx.fillRect(0, 0, W, H);
    drawMenu();
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = SUN; ctx.lineWidth = 4 * u;
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(4, maxR * ease), 0, TAU); ctx.stroke();
    ctx.restore();
    ui.introSkip = pill(W - SAFE.right - 66 * u, SAFE.top + 32 * u, 108 * u, 30 * u, "跳過動畫 ⏭", false, 11 * u);
    return;
  }

  ctx.save();
  ctx.fillStyle = "#1d130c"; ctx.fillRect(0, 0, W, H);

  // 旋轉復古放射線
  const rays = 16;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.45);
  for (let i = 0; i < rays; i++) {
    ctx.beginPath(); ctx.moveTo(0, 0);
    const a1 = (i / rays) * TAU, a2 = a1 + TAU / (rays * 2);
    ctx.arc(0, 0, Math.max(W, H), a1, a2); ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? "rgba(246, 231, 193, 0.06)" : "rgba(234, 180, 61, 0.03)";
    ctx.fill();
  }
  ctx.restore();

  if (t < 1.0) {
    // 電影倒數膠捲 3 → 2 → 1
    const r = 115 * u;
    ctx.strokeStyle = PAPER; ctx.lineWidth = 4 * u;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.78, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r); ctx.stroke();
    const ang = -Math.PI / 2 + (t % 0.34) / 0.34 * TAU;
    ctx.fillStyle = "rgba(246, 231, 193, 0.22)";
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, -Math.PI / 2, ang); ctx.closePath(); ctx.fill();
    const num = String(3 - Math.min(2, Math.floor(t * 3)));
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = PAPER; ctx.font = "900 " + 78 * u + "px " + FONT_DISPLAY;
    ctx.fillText(num, cx, cy);
    ctx.fillStyle = SUN; ctx.font = "bold " + 13 * u + "px " + FONT_UI;
    ctx.fillText("1930s FLEISCHER SKYWORKS · REEL #01", cx, cy + r + 30 * u);
  } else if (t < 2.25) {
    // 經典戲院標題卡
    const k = clamp((t - 1.0) / 0.35, 0, 1);
    const s = 0.72 + 0.28 * (1 + Math.sin(k * Math.PI) * 0.14);
    ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
    inkPanel(-170 * u, -98 * u, 340 * u, 196 * u, PAPER, 12 * u, 6 * u, true);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = VINTAGE_RED; ctx.font = "900 " + 13 * u + "px " + FONT_DISPLAY;
    ctx.fillText("★ A SOUND CARTOON PRODUCTION ★", 0, -64 * u);
    ctx.fillStyle = INK; ctx.font = "italic 900 " + 46 * u + "px " + FONT_DISPLAY;
    ctx.fillText("星塵防線", 0, -14 * u);
    ctx.fillStyle = "#b87414"; ctx.font = "italic 900 " + 19 * u + "px " + FONT_DISPLAY;
    ctx.fillText("S T A R F A L L", 0, 26 * u);
    ctx.fillStyle = SEPIA_MUTED; ctx.font = "bold " + 13 * u + "px " + FONT_UI;
    ctx.fillText("《失落的黃金發條》十章冒險劇院", 0, 62 * u);
    ctx.restore();
  } else {
    // 王牌機穿雲開火＋魔王剪影開場小短片
    const k = clamp((t - 2.25) / 1.35, 0, 1);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = PAPER; ctx.font = "900 " + 22 * u + "px " + FONT_DISPLAY;
    ctx.fillText("王牌出動！準備閃避漫天彈幕！", cx, SAFE.top + 86 * u);

    // 速度線
    ctx.strokeStyle = "rgba(246, 231, 193, 0.28)"; ctx.lineWidth = 2 * u;
    for (let i = 0; i < 8; i++) {
      const ly = cy - 110 * u + i * 32 * u;
      const lx0 = W - ((t * 520 + i * 97) % (W + 160));
      ctx.beginPath(); ctx.moveTo(lx0, ly); ctx.lineTo(lx0 + 70 * u, ly); ctx.stroke();
    }

    // 魔王剪影在右側挑釁
    ctx.save(); ctx.translate(W * 0.78, cy + Math.sin(t * 7) * 12 * u);
    ctx.fillStyle = VINTAGE_RED; ctx.strokeStyle = INK; ctx.lineWidth = 4 * u;
    ctx.beginPath(); ctx.arc(0, 0, 44 * u, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = SUN;
    ctx.beginPath(); ctx.arc(-14 * u, -8 * u, 7 * u, 0, TAU); ctx.arc(14 * u, -8 * u, 7 * u, 0, TAU); ctx.fill();
    ctx.restore();

    // 主角機從左飛向中央同時打出連發金彈
    const px0 = -50 * u + k * (W * 0.42 + 50 * u), py0 = cy + Math.sin(t * 9) * 16 * u;
    for (let b = 0; b < 5; b++) {
      const bx = px0 + 38 * u + ((k * 420 + b * 65) % (W * 0.45));
      ctx.fillStyle = SUN; ctx.strokeStyle = INK; ctx.lineWidth = 2 * u;
      ctx.beginPath(); ctx.ellipse(bx, py0, 9 * u, 4 * u, 0, 0, TAU); ctx.fill(); ctx.stroke();
    }
    ctx.save(); ctx.translate(px0, py0); ctx.rotate(Math.PI / 2);
    drawSkinAura(0, 0, 1.45 * u, Meta.equippedSkin, t);
    drawPlayerShip(1.45 * u, 4, Meta.shipDef().color, Meta.selected, Meta.equippedSkin);
    ctx.restore();

    ctx.fillStyle = SUN; ctx.font = "bold " + 14 * u + "px " + FONT_UI;
    ctx.fillText("點擊畫面立即進入遊戲大廳", cx, H - SAFE.bottom - 56 * u);
  }

  // 上下膠捲邊齒孔
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillRect(0, 0, 18 * u, H); ctx.fillRect(W - 18 * u, 0, 18 * u, H);
  ctx.fillStyle = "#523d28";
  const holeStep = 28 * u, off = (t * 90) % holeStep;
  for (let y = -holeStep; y < H + holeStep; y += holeStep) {
    ctx.fillRect(4 * u, y + off, 10 * u, 14 * u);
    ctx.fillRect(W - 14 * u, y + off, 10 * u, 14 * u);
  }
  ctx.restore();
  ui.introSkip = pill(W - SAFE.right - 66 * u, SAFE.top + 32 * u, 108 * u, 30 * u, "跳過動畫 ⏭", false, 11 * u);
}
function introTap(px, py) {
  uiTap(px, py, "confirm");
  G.state = "menu";
  G.introT = G.introDur;
  Sound.wake();
}

// ── 《發條特攻隊》風格浮空島主線冒險地圖 ＋ 星數里程碑寶箱 ────────────────────
function drawStorySelect() {
  const hb = hubBounds();
  const { wide, u, w, left, contentTop: top, contentH: h } = hb;
  const pad = 12 * u, x = left + pad, cw = w - pad * 2;

  ctx.save();
  ctx.fillStyle = "rgba(20, 12, 7, 0.88)"; ctx.fillRect(0, 0, W, H);
  drawLobbyTopBar(hb);
  inkPanel(left, top, w, h, PAPER, 10 * u, 4 * u, true);

  const clearedCount = Object.values(Meta.storyCleared).filter((v) => v && v.stars > 0).length;
  const totalStars = Meta.totalStoryStars();

  // 星數里程碑寶箱條 (6 / 15 / 24 / 30 ★)
  const chestBarH = (wide ? 48 : 54) * u;
  const chestY = top + 10 * u;
  inkPanel(x, chestY, cw, chestBarH, "#f0ddb0", 7 * u, 2 * u);
  ctx.textBaseline = "middle"; ctx.textAlign = "left";
  ctx.fillStyle = VINTAGE_RED; ctx.font = "900 " + 12 * u + "px " + FONT_DISPLAY;
  ctx.fillText("★ 冒險星數寶箱  (" + totalStars + " / 30)", x + 10 * u, chestY + 14 * u, cw * 0.44);
  ctx.fillStyle = INK; ctx.font = "700 " + 9.5 * u + "px " + FONT_UI;
  ctx.fillText(STORY_ARC.title + " · " + clearedCount + "/10 章", x + 10 * u, chestY + chestBarH - 13 * u, cw * 0.44);

  ui.storyChests = [];
  const trackX = x + cw * 0.46, trackW = cw * 0.52 - 6 * u;
  const cBtnW = Math.min(54 * u, (trackW - 12 * u) / Math.max(1, STORY_STAR_CHESTS.length));
  const cGap = (trackW - cBtnW * STORY_STAR_CHESTS.length) / Math.max(1, STORY_STAR_CHESTS.length - 1);
  STORY_STAR_CHESTS.forEach((c, idx) => {
    const cx0 = trackX + idx * (cBtnW + cGap), cy0 = chestY + 6 * u, ch0 = chestBarH - 12 * u;
    const claimed = Meta.claimedChests.has(c.id);
    const ready = Meta.canClaimChest(c);
    ui.storyChests.push({ x: cx0, y: cy0, w: cBtnW, h: ch0, chest: c });
    inkPanel(cx0, cy0, cBtnW, ch0, claimed ? "#d8cab0" : ready ? SUN : VINTAGE_CARD, 5 * u, ready ? 2.2 * u : 1.3 * u);
    ctx.textAlign = "center";
    ctx.fillStyle = claimed ? "#6e5f4b" : ready ? VINTAGE_RED : INK;
    ctx.font = "900 " + 11 * u + "px " + FONT_UI;
    ctx.fillText(claimed ? "✓" : ready ? "🎁" : "🔒", cx0 + cBtnW / 2, cy0 + ch0 * 0.36);
    ctx.fillStyle = INK; ctx.font = "800 " + 9 * u + "px " + FONT_UI;
    ctx.fillText(c.stars + "★", cx0 + cBtnW / 2, cy0 + ch0 * 0.74);
  });

  // 雲海地圖畫布區（5 座浮空島蜿蜒連線）
  const mapTop = chestY + chestBarH + 8 * u, footH = 38 * u;
  const mapH = top + h - footH - mapTop - 4 * u;
  inkPanel(x, mapTop, cw, mapH, "#4b7999", 8 * u, 2.5 * u);
  ctx.save();
  ctx.beginPath(); ctx.rect(x + 3 * u, mapTop + 3 * u, cw - 6 * u, mapH - 6 * u); ctx.clip();
  const mg = ctx.createLinearGradient(0, mapTop, 0, mapTop + mapH);
  mg.addColorStop(0, "#3b6587"); mg.addColorStop(1, "#82aeb6");
  ctx.fillStyle = mg; ctx.fillRect(x, mapTop, cw, mapH);

  // 背景漂浮白雲
  ctx.fillStyle = "rgba(251, 240, 210, 0.25)";
  for (let i = 0; i < 6; i++) {
    const clx = x + ((i * 89 + G.time * (10 + i * 3)) % (cw + 80)) - 40;
    const cly = mapTop + mapH * (0.14 + (i % 4) * 0.22);
    ctx.beginPath(); ctx.arc(clx, cly, 16 * u, 0, TAU); ctx.arc(clx + 18 * u, cly - 4 * u, 18 * u, 0, TAU); ctx.fill();
  }

  const perPage = 5, pages = Math.max(1, Math.ceil(STORY_CHAPTERS.length / perPage));
  storyPage = clamp(storyPage, 0, pages - 1);
  const slice = STORY_CHAPTERS.slice(storyPage * perPage, (storyPage + 1) * perPage);
  const rowStep = mapH / perPage;
  const nodePts = slice.map((ch, i) => {
    const zig = i % 2 === 0 ? 0.26 : 0.72;
    return {
      ch,
      nx: wide ? x + ((i + 0.5) / perPage) * cw : x + cw * zig,
      ny: wide ? mapTop + mapH * (i % 2 === 0 ? 0.36 : 0.64) : mapTop + (perPage - 1 - i + 0.5) * rowStep,
    };
  });

  // 虛線航跡連線
  ctx.strokeStyle = "#fbf0d2"; ctx.lineWidth = 3 * u; ctx.setLineDash([7 * u, 6 * u]);
  ctx.beginPath();
  nodePts.forEach((p, i) => { if (i === 0) ctx.moveTo(p.nx, p.ny); else ctx.lineTo(p.nx, p.ny); });
  ctx.stroke(); ctx.setLineDash([]);

  ui.storyCards = [];
  nodePts.forEach(({ ch, nx, ny }) => {
    const unlocked = Meta.storyUnlocked(ch.id);
    const rec = Meta.storyCleared[String(ch.id)];
    const stars = rec ? rec.stars : 0;
    const isFrontier = unlocked && stars === 0;
    const cardW = wide ? (cw - 36 * u) / 5 : cw * 0.56;
    const cardH = wide ? mapH * 0.44 : rowStep * 0.78;
    const rx = wide ? clamp(nx - cardW / 2, x + 6 * u, x + cw - cardW - 6 * u) : (nx < x + cw / 2 ? nx - cardW * 0.36 : nx - cardW * 0.64);
    const finalX = clamp(rx, x + 8 * u, x + cw - cardW - 8 * u);
    const finalY = clamp(ny - cardH / 2, mapTop + 6 * u, mapTop + mapH - cardH - 6 * u);
    ui.storyCards.push({ x: finalX, y: finalY, w: cardW, h: cardH, ch });

    // 浮空島底托雲影與卡片
    ctx.fillStyle = "rgba(30, 20, 14, 0.28)";
    ctx.beginPath(); ctx.ellipse(finalX + cardW / 2, finalY + cardH + 3 * u, cardW * 0.42, 5 * u, 0, 0, TAU); ctx.fill();
    const bgCol = !unlocked ? "#cfc2a6" : stars > 0 ? "#fbf0d2" : SUN;
    inkPanel(finalX, finalY, cardW, cardH, bgCol, 8 * u, unlocked ? 2.5 * u : 1.5 * u);

    // 左側島嶼徽章
    const tagS = Math.min(34 * u, cardH - 10 * u);
    inkPanel(finalX + 6 * u, finalY + (cardH - tagS) / 2, tagS, tagS, unlocked ? (ch.islandColor || TURQUOISE) : "#9f9177", 6 * u, 1.5 * u);
    ctx.textAlign = "center"; ctx.fillStyle = INK; ctx.font = "900 " + 11.5 * u + "px " + FONT_DISPLAY;
    ctx.fillText(ch.id + "章", finalX + 6 * u + tagS / 2, finalY + cardH * 0.40);
    ctx.font = "800 " + 8.5 * u + "px " + FONT_UI;
    ctx.fillText(unlocked ? ("★".repeat(stars) + "☆".repeat(3 - stars)) : "🔒", finalX + 6 * u + tagS / 2, finalY + cardH * 0.68);

    const tx = finalX + tagS + 12 * u, tw = cardW - tagS - 18 * u;
    ctx.textAlign = "left";
    ctx.fillStyle = unlocked ? INK : "#6e5f4b"; ctx.font = "900 " + 12 * u + "px " + FONT_DISPLAY;
    ctx.fillText(ch.title, tx, finalY + cardH * 0.30, tw);
    ctx.fillStyle = unlocked ? SEPIA_MUTED : "#857660"; ctx.font = "700 " + 9.2 * u + "px " + FONT_UI;
    ctx.fillText(unlocked ? (ch.waves + "波+王 · 🎫+" + ch.clearPoints) : "通關前章解鎖", tx, finalY + cardH * 0.68, tw);

    // 最新進度島嶼上方懸停迷你戰機標記
    if (isFrontier) {
      const mx = finalX + cardW - 14 * u, my = finalY - 4 * u + Math.sin(G.time * 4) * 3 * u;
      ctx.save(); ctx.translate(mx, my);
      drawPlayerShip(0.45 * u, 2, Meta.shipDef().color, Meta.selected, Meta.equippedSkin);
      ctx.restore();
    }
  });
  ctx.restore();

  // 分頁切換
  const footY = top + h - 22 * u, btnH = 26 * u, pBtnW = Math.min(106 * u, cw * 0.30);
  ui.storyPrev = pill(x + pBtnW / 2, footY, pBtnW, btnH, "◀ 第 1-5 章", storyPage > 0, 11 * u);
  ui.storyNext = pill(left + w - pad - pBtnW / 2, footY, pBtnW, btnH, "第 6-10 章 ▶", storyPage < pages - 1, 11 * u);
  ctx.textAlign = "center"; ctx.fillStyle = INK; ctx.font = "900 " + 11 * u + "px " + FONT_UI;
  ctx.fillText("第 " + (storyPage + 1) + " / " + pages + " 區", left + w / 2, footY);

  drawBottomNav("story", hb);
  ui.storyBack = ui.navMenu;
  ctx.restore();
}
function storyTap(px, py) {
  if (hubNavTap(px, py)) return;
  if (inRect(px, py, ui.storyBack)) { uiTap(px, py, "back"); G.state = "menu"; return; }
  if (inRect(px, py, ui.storyPrev)) {
    if (storyPage > 0) { storyPage--; uiTap(px, py, "tab"); }
    else uiTap(px, py, "error");
    return;
  }
  if (inRect(px, py, ui.storyNext)) {
    if (storyPage < 1) { storyPage++; uiTap(px, py, "tab"); }
    else uiTap(px, py, "error");
    return;
  }
  if (ui.storyChests) {
    for (const r of ui.storyChests) {
      if (inRect(px, py, r)) {
        if (Meta.claimChest(r.chest)) {
          uiTap(px, py, "buy");
          texts.push({ x: px, y: py - 14 * scale, text: "開啟" + r.chest.label + "！", life: 1.2, max: 1.2, color: "#eab43d", vy: -22 });
        } else {
          uiTap(px, py, "error");
          const msg = Meta.claimedChests.has(r.chest.id) ? "此星數寶箱已領取" : ("需累積 " + r.chest.stars + " ★");
          texts.push({ x: px, y: py - 14 * scale, text: msg, life: 1.0, max: 1.0, color: "#ff9ed0", vy: -22 });
        }
        return;
      }
    }
  }
  if (ui.storyCards) {
    for (const c of ui.storyCards) {
      if (inRect(px, py, c)) {
        if (Meta.storyUnlocked(c.ch.id)) {
          uiTap(px, py, "confirm");
          startStoryChapter(c.ch.id, false);
        } else {
          uiTap(px, py, "error");
          texts.push({ x: px, y: py - 14 * scale, text: "需先通關第 " + (c.ch.id - 1) + " 章", life: 1.0, max: 1.0, color: "#ff8f9c", vy: -26 });
        }
        return;
      }
    }
  }
}

// ── 美式復古漫畫分鏡輔助繪製 ─────────────────────────────────────────────────
function traceComicPoly(pts) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
    else ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
}
function beginComicPanel(pts, fill, u) {
  ctx.save();
  traceComicPoly(pts.map(([px, py]) => [px + 3 * u, py + 3 * u]));
  ctx.fillStyle = INK; ctx.fill();
  ctx.restore();
  ctx.save();
  traceComicPoly(pts);
  ctx.fillStyle = fill; ctx.fill();
  ctx.clip();
}
function endComicPanel(pts, u) {
  ctx.restore();
  ctx.save();
  traceComicPoly(pts);
  ctx.lineWidth = Math.max(2, 2.8 * u); ctx.strokeStyle = INK; ctx.lineJoin = "round";
  ctx.stroke();
  ctx.restore();
}
function drawBenDayDots(x, y, w, h, step, rad, color) {
  ctx.save();
  ctx.fillStyle = color;
  let row = 0;
  for (let dy = y; dy <= y + h; dy += step, row++) {
    const xOff = (row % 2) * (step * 0.5);
    for (let dx = x + xOff; dx <= x + w; dx += step) {
      ctx.beginPath(); ctx.arc(dx, dy, rad, 0, TAU); ctx.fill();
    }
  }
  ctx.restore();
}
function drawRadialSpeedlines(cx, cy, maxR, count, color, rot) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot || 0);
  ctx.strokeStyle = color;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU;
    const r0 = maxR * (0.28 + ((i * 37) % 13) * 0.02);
    ctx.lineWidth = (i % 3 === 0 ? 2.2 : 1.1);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * maxR, Math.sin(a) * maxR);
    ctx.stroke();
  }
  ctx.restore();
}
function drawComicBubble(bx, by, bw, bh, tailX, tailY, spiky, speakerTag, tagColor, text, u) {
  const cx = bx + bw / 2, cy = by + bh / 2;
  const rx = bw / 2, ry = bh / 2;
  const dirX = clamp(tailX - cx, -rx, rx);
  const tailBaseX1 = clamp(cx + dirX * 0.45 - 8 * u, bx + 12 * u, bx + bw - 22 * u);
  const tailBaseX2 = tailBaseX1 + 14 * u;
  const tailBaseY = clamp(cy + (tailY >= cy ? ry * 0.55 : -ry * 0.55), by + 8 * u, by + bh - 8 * u);

  ctx.save();
  ctx.lineJoin = "round"; ctx.lineCap = "round";

  const drawShape = (ox, oy) => {
    if (spiky) {
      const spikes = 18;
      let bestI = 0, bestD = Infinity;
      const pts = [];
      for (let i = 0; i < spikes; i++) {
        const a = (i / spikes) * TAU;
        const rScale = i % 2 === 0 ? 1.07 : 0.90;
        const vx = cx + ox + Math.cos(a) * rx * rScale;
        const vy = cy + oy + Math.sin(a) * ry * rScale;
        pts.push([vx, vy]);
        if (i % 2 === 0) {
          const d = Math.hypot(vx - (tailX + ox), vy - (tailY + oy));
          if (d < bestD) { bestD = d; bestI = i; }
        }
      }
      pts[bestI] = [tailX + ox, tailY + oy];
      traceComicPoly(pts);
    } else {
      roundRect(bx + ox, by + oy, bw, bh, 12 * u);
    }
  };

  // 硬黑偏移陰影
  ctx.fillStyle = INK;
  drawShape(2.5 * u, 2.5 * u); ctx.fill();
  if (!spiky) {
    ctx.beginPath();
    ctx.moveTo(tailBaseX1 + 2.5 * u, tailBaseY + 2.5 * u);
    ctx.lineTo(tailX + 2.5 * u, tailY + 2.5 * u);
    ctx.lineTo(tailBaseX2 + 2.5 * u, tailBaseY + 2.5 * u);
    ctx.closePath(); ctx.fill();
  }

  // 外黑墨框
  ctx.strokeStyle = INK; ctx.lineWidth = Math.max(2.4, 3.6 * u);
  drawShape(0, 0); ctx.stroke();
  if (!spiky) {
    ctx.beginPath();
    ctx.moveTo(tailBaseX1, tailBaseY); ctx.lineTo(tailX, tailY); ctx.lineTo(tailBaseX2, tailBaseY);
    ctx.closePath(); ctx.stroke();
  }

  // 內層純白/微黃氣泡填充，蓋掉尾巴接縫
  ctx.fillStyle = spiky ? "#fff5d6" : "#fffcf2";
  drawShape(0, 0); ctx.fill();
  if (!spiky) {
    ctx.beginPath();
    ctx.moveTo(tailBaseX1, tailBaseY); ctx.lineTo(tailX, tailY); ctx.lineTo(tailBaseX2, tailBaseY);
    ctx.closePath(); ctx.fill();
  }

  // 角色名牌貼條（微斜跨在氣泡左上）
  const tagFontSize = 10.2 * u;
  ctx.font = "900 " + tagFontSize + "px " + FONT_UI;
  const tagW = Math.min(bw - 18 * u, Math.max(74 * u, ctx.measureText(speakerTag).width + 18 * u));
  const tagH = 19 * u, tagX = bx + 10 * u, tagY = by - 9 * u;
  inkPanel(tagX, tagY, tagW, tagH, tagColor || SUN, 4 * u, 2 * u);
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = tagColor === VINTAGE_RED ? PAPER : INK;
  ctx.fillText(speakerTag, tagX + tagW / 2, tagY + tagH / 2 + 0.5 * u, tagW - 8 * u);

  // 氣泡內漫畫對白文字（設定字型後再折行量測）
  const padX = spiky ? 16 * u : 12 * u;
  const fontSize = Math.max(10.5, (bw > 240 ? 13 : 11.8) * u);
  ctx.font = "800 " + fontSize + "px " + FONT_UI;
  const maxTW = Math.max(60 * u, bw - padX * 2);
  const wrapped = wrapLines(text, maxTW);
  const maxLines = Math.max(2, Math.floor((bh - 22 * u) / (fontSize * 1.38)));
  const shown = wrapped.slice(0, maxLines);
  const lineH = fontSize * 1.36;
  const textStartY = by + Math.max(18 * u, (bh - shown.length * lineH) / 2 + lineH * 0.48 + 3 * u);
  ctx.textAlign = "left"; ctx.fillStyle = INK;
  shown.forEach((ln, li) => {
    ctx.fillText(ln, bx + padX, textStartY + li * lineH, maxTW);
  });
  ctx.restore();
}
function cutsceneSpeakerIsHero(speaker) {
  return speaker.indexOf("王牌") !== -1 || speaker.indexOf("巴尼") !== -1
    || speaker.indexOf("黛西") !== -1 || speaker.indexOf("奧托") !== -1
    || speaker.indexOf("哨兵") !== -1 || speaker.indexOf("燈塔") !== -1;
}
function cutsceneSpeakerPilotId(speaker) {
  if (speaker.indexOf("黛西") !== -1) return "spreader";
  if (speaker.indexOf("奧托") !== -1) return "hunter";
  if (speaker.indexOf("巴尼") !== -1) return "vanguard";
  if (speaker.indexOf("哨兵") !== -1) return "vulcan";
  if (speaker.indexOf("燈塔") !== -1) return "piercer";
  return Meta.selected;
}

// ── 《發條特攻隊》風格斜切三格美式漫畫過場 ────────────────────────────────────
function drawCutscene() {
  const sc = G.storyScene || { chapterId: G.storyChapter, phase: "intro", idx: 0, panelT: 1 };
  const ch = STORY_CHAPTERS.find((c) => c.id === sc.chapterId) || STORY_CHAPTERS[0];
  const lines = sc.phase === "outro" ? (ch.outro || []) : (ch.intro || []);
  const pt = sc.panelT != null ? sc.panelT : 1;

  const availW = W - SAFE.left - SAFE.right, availH = H - SAFE.top - SAFE.bottom;
  const wide = availW >= 690 && availW / availH > 1.1;
  const u = Math.min(wide ? 1.24 : 1.14, availW / (wide ? 820 : 372), availH / (wide ? 560 : 695));
  const w = Math.min(availW - 14 * u, (wide ? 840 : 448) * u);
  const h = Math.min(availH - 14 * u, (wide ? 540 : 685) * u);
  const left = SAFE.left + (availW - w) / 2, top = SAFE.top + (availH - h) / 2;
  const pad = 12 * u, x = left + pad, cw = w - pad * 2;

  ctx.save();
  ctx.fillStyle = "rgba(18, 10, 6, 0.92)"; ctx.fillRect(0, 0, W, H);
  // 復古報紙漫畫整頁底版 + 內雙框線
  inkPanel(left, top, w, h, "#f4e2b8", 8 * u, 5 * u, true);
  ctx.strokeStyle = INK; ctx.lineWidth = 1.6 * u;
  ctx.strokeRect(left + 5 * u, top + 5 * u, w - 10 * u, h - 10 * u);

  // 漫畫頁頂部刊頭（ISSUE 編號 + 章節大標題 + 10¢ 復古售價圓章）
  const headH = 44 * u;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = VINTAGE_RED; ctx.font = "900 " + 10.5 * u + "px " + FONT_DISPLAY;
  ctx.fillText("STARFALL COMICS · ISSUE #" + String(ch.id).padStart(2, "0") + (sc.phase === "outro" ? " [END]" : ""), x + 2 * u, top + 16 * u, cw - 52 * u);
  ctx.fillStyle = INK; ctx.font = "italic 900 " + 19 * u + "px " + FONT_DISPLAY;
  ctx.fillText("第 " + ch.id + " 章：" + ch.title, x + 2 * u, top + 34 * u, cw - 52 * u);

  const stampX = left + w - pad - 18 * u, stampY = top + 25 * u;
  ctx.beginPath(); ctx.arc(stampX, stampY, 15 * u, 0, TAU);
  ctx.fillStyle = SUN; ctx.fill();
  ctx.lineWidth = 2 * u; ctx.strokeStyle = INK; ctx.stroke();
  ctx.textAlign = "center"; ctx.fillStyle = INK; ctx.font = "900 " + 10 * u + "px " + FONT_DISPLAY;
  ctx.fillText("10¢", stampX, stampY + 0.5 * u);

  // 三格斜切幾何版面配置（直立三層瀑布分鏡 / 寬螢幕上全寬＋下兩分鏡）
  const comicTop = top + headH + 6 * u;
  const footH = 44 * u;
  const comicH = h - headH - footH - 12 * u;
  const gutter = 8 * u;
  const skew = 10 * u;

  // ── 第 1 格（建立場景寬幅圖：真實章節底圖 + 敵我對峙 / 勝利三星寶典）──────────
  const p1H = comicH * (wide ? 0.42 : 0.31);
  const p1Pts = wide
    ? [[x, comicTop], [x + cw, comicTop], [x + cw, comicTop + p1H], [x, comicTop + p1H + skew * 0.5]]
    : [[x, comicTop], [x + cw, comicTop], [x + cw, comicTop + p1H - skew], [x, comicTop + p1H + skew]];

  beginComicPanel(p1Pts, "#23364b", u);
  const zoneImg = mapArtImages[ch.zone];
  if (mapArtState[ch.zone] === "ready" && zoneImg && zoneImg.naturalWidth > 0) {
    const fit = Math.max(cw / zoneImg.naturalWidth, (p1H + skew) / zoneImg.naturalHeight);
    ctx.drawImage(zoneImg, x + (cw - zoneImg.naturalWidth * fit) / 2, comicTop + (p1H - zoneImg.naturalHeight * fit) * 0.4, zoneImg.naturalWidth * fit, zoneImg.naturalHeight * fit);
    ctx.fillStyle = "rgba(26, 17, 11, 0.34)";
    ctx.fillRect(x, comicTop - skew, cw, p1H + skew * 2);
  } else {
    const zg = ctx.createLinearGradient(0, comicTop, 0, comicTop + p1H);
    zg.addColorStop(0, "#2f4e6d"); zg.addColorStop(1, ch.islandColor || "#8ab3b8");
    ctx.fillStyle = zg; ctx.fillRect(x, comicTop - skew, cw, p1H + skew * 2);
  }
  drawRadialSpeedlines(x + cw * 0.5, comicTop + p1H * 0.5, cw * 0.65, 22, "rgba(251, 240, 210, 0.16)", G.time * 0.08);

  if (sc.phase === "outro") {
    const stars = sc.starsEarned || 3;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = INK; ctx.font = "900 " + 36 * u + "px " + FONT_DISPLAY;
    ctx.fillText("★".repeat(stars) + "☆".repeat(3 - stars), x + cw * 0.5 + 2 * u, comicTop + p1H * 0.42 + 2 * u);
    ctx.fillStyle = SUN;
    ctx.fillText("★".repeat(stars) + "☆".repeat(3 - stars), x + cw * 0.5, comicTop + p1H * 0.42);
    inkPanel(x + cw * 0.14, comicTop + p1H * 0.64, cw * 0.72, 26 * u, "#fbf0d2", 5 * u, 2 * u);
    ctx.fillStyle = "#7a3b0e"; ctx.font = "900 " + 12.5 * u + "px " + FONT_UI;
    ctx.fillText("戰利品：🎫 +" + (sc.ptsEarned || 0) + " 積分  ·  ✦ +" + (sc.dustEarned || 0) + " 星塵", x + cw * 0.5, comicTop + p1H * 0.64 + 13 * u, cw * 0.68);
  } else {
    // 英雄機左衝＋章節魔王右鎮
    ctx.save(); ctx.translate(x + cw * 0.25, comicTop + p1H * 0.58); ctx.rotate(0.42);
    drawSkinAura(0, 0, 1.45 * u, Meta.equippedSkin, G.time);
    drawPlayerShip(1.45 * u, 4, Meta.shipDef().color, Meta.selected, Meta.equippedSkin);
    ctx.restore();

    const bk = BOSS_KINDS[ch.bossKind % BOSS_KINDS.length];
    const bossIdx = ch.bossKind % 6;
    ctx.save(); ctx.translate(x + cw * 0.77, comicTop + p1H * 0.50);
    if (spriteAtlasReady("boss")) {
      drawAtlasCell("boss", bossIdx, 94 * u, 84 * u);
    } else {
      ctx.fillStyle = bk.color; ctx.strokeStyle = PAPER; ctx.lineWidth = 2.5 * u;
      ctx.beginPath(); ctx.arc(0, 0, 26 * u, 0, TAU); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  // 左上黃色漫畫旁白說明方塊
  const narTxt = sc.phase === "outro"
    ? ("【捷報】" + (ch.id >= 10 ? "黃金大擺錘重啟！" : "第 " + (ch.id + 1) + " 章浮空島解鎖"))
    : ("【旁白】" + ch.theme);
  ctx.font = "900 " + 10 * u + "px " + FONT_UI;
  const narW = Math.min(cw * 0.68, ctx.measureText(narTxt).width + 16 * u);
  inkPanel(x + 8 * u, comicTop + 7 * u, narW, 20 * u, "#f8d568", 2 * u, 2 * u);
  ctx.textAlign = "left"; ctx.fillStyle = INK;
  ctx.fillText(narTxt, x + 15 * u, comicTop + 17.5 * u, narW - 12 * u);
  endComicPanel(p1Pts, u);

  // 跨出第 1 格底邊的復古漫畫擬聲詞爆炸貼紙 (WHOOSH! / CLANG! / KABOOM!)
  if (sc.phase !== "outro") {
    ctx.save();
    ctx.translate(x + cw * 0.52, comicTop + p1H - 4 * u); ctx.rotate(-0.11);
    flashPath(0, 0, 48 * u, 22 * u); inkFill(SUN);
    ctx.textAlign = "center"; ctx.fillStyle = VINTAGE_RED;
    ctx.font = "italic 900 " + 13.5 * u + "px " + FONT_DISPLAY;
    ctx.fillText(ch.sfx || "CLANG!", 0, 1 * u);
    ctx.restore();
  }

  // ── 第 2 格與第 3 格（正反拍角色近景大頭＋尖尾漫畫對白氣泡）─────────────────────
  const row2Top = comicTop + p1H + gutter;
  const remH = comicH - p1H - gutter;
  const p2H = wide ? remH : (remH - gutter) * 0.50;
  const p3Top = wide ? row2Top : row2Top + p2H + gutter;
  const p3H = wide ? remH : remH - p2H - gutter;
  const halfW = (cw - gutter) * 0.5;

  const panelConfigs = [
    {
      idx: 0,
      pts: wide
        ? [[x, row2Top + skew * 0.5], [x + halfW, row2Top], [x + halfW - skew * 0.4, row2Top + p2H], [x, row2Top + p2H]]
        : [[x, row2Top + skew], [x + cw, row2Top - skew], [x + cw, row2Top + p2H + skew * 0.8], [x, row2Top + p2H - skew * 0.8]],
      box: wide ? { x, y: row2Top, w: halfW, h: p2H } : { x, y: row2Top, w: cw, h: p2H },
      reverse: false,
      bg: "#f9ecd0",
      dotCol: "rgba(217, 107, 56, 0.16)",
      speedCol: "rgba(201, 59, 43, 0.10)",
    },
    {
      idx: 1,
      pts: wide
        ? [[x + halfW + gutter, row2Top], [x + cw, row2Top], [x + cw, row2Top + p3H], [x + halfW + gutter - skew * 0.4, row2Top + p3H]]
        : [[x, p3Top - skew * 0.8], [x + cw, p3Top + skew * 0.8], [x + cw, p3Top + p3H], [x, p3Top + p3H]],
      box: wide ? { x: x + halfW + gutter, y: row2Top, w: halfW, h: p3H } : { x, y: p3Top, w: cw, h: p3H },
      reverse: true,
      bg: "#d9ece6",
      dotCol: "rgba(53, 102, 93, 0.16)",
      speedCol: "rgba(234, 180, 61, 0.16)",
    },
  ];

  for (const cfg of panelConfigs) {
    const ln = lines[cfg.idx] || lines[0] || { speaker: "指揮中心", role: "無線電", text: ch.theme };
    const revealed = cfg.idx <= (sc.idx || 0);
    const active = cfg.idx === (sc.idx || 0);
    const slam = active ? clamp(pt / 0.18, 0, 1) : 1;

    beginComicPanel(cfg.pts, revealed ? cfg.bg : "#d8c8a2", u);
    const bx0 = cfg.box.x, by0 = cfg.box.y, bw0 = cfg.box.w, bh0 = cfg.box.h;

    if (!revealed) {
      drawBenDayDots(bx0, by0 - skew, bw0, bh0 + skew * 2, 11 * u, 1.8 * u, "rgba(30, 20, 14, 0.10)");
      ctx.textAlign = "center"; ctx.fillStyle = "#5c4a35";
      ctx.font = "900 " + 13 * u + "px " + FONT_UI;
      ctx.fillText("⋯ 第 " + (cfg.idx + 2) + " 格待揭曉（點擊翻閱漫畫 ▶）", bx0 + bw0 / 2, by0 + bh0 / 2);
      endComicPanel(cfg.pts, u);
      continue;
    }

    ctx.save();
    if (active && slam < 1) {
      const scFactor = 0.92 + 0.08 * Math.sin(slam * Math.PI * 0.5);
      ctx.translate(bx0 + bw0 / 2, by0 + bh0 / 2);
      ctx.scale(scFactor, scFactor);
      ctx.translate(-(bx0 + bw0 / 2), -(by0 + bh0 / 2));
    }

    drawBenDayDots(bx0, by0 - skew, bw0, bh0 + skew * 2, 10 * u, 1.7 * u, cfg.dotCol);

    const isHero = cutsceneSpeakerIsHero(ln.speaker);
    const pR = clamp(Math.min(bh0 * 0.34, bw0 * 0.16), 24 * u, 38 * u);
    const charX = cfg.reverse ? (bx0 + bw0 - pR - 14 * u) : (bx0 + pR + 14 * u);
    const charY = by0 + bh0 * 0.54;
    drawRadialSpeedlines(charX, charY, bw0 * 0.72, 18, cfg.speedCol, (cfg.idx ? -1 : 1) * G.time * 0.12);

    // 繪製說話者大頭分鏡特寫（英雄或章節魔王）
    if (isHero) {
      drawPilotPortrait(charX, charY, pR, cutsceneSpeakerPilotId(ln.speaker), G.time);
    } else {
      const bk = BOSS_KINDS[ch.bossKind % BOSS_KINDS.length];
      ctx.save(); ctx.translate(charX, charY);
      ctx.beginPath(); ctx.arc(0, 0, pR, 0, TAU);
      ctx.fillStyle = "#3a1e18"; ctx.fill();
      ctx.lineWidth = 2.6 * u; ctx.strokeStyle = INK; ctx.stroke();
      ctx.save(); ctx.beginPath(); ctx.arc(0, 0, pR * 0.90, 0, TAU); ctx.clip();
      if (spriteAtlasReady("boss")) {
        drawAtlasCell("boss", ch.bossKind % 6, pR * 2.1, pR * 1.9);
      } else {
        ctx.fillStyle = bk.color;
        ctx.beginPath(); ctx.arc(0, 0, pR * 0.65, 0, TAU); ctx.fill();
      }
      ctx.restore();
      ctx.restore();
    }

    // 尖尾漫畫對白氣泡（Boss/反派使用鋸齒怒吼框，英雄使用經典白泡）
    const gapC = 14 * u;
    const bubW = Math.max(120 * u, bw0 - pR * 2 - 42 * u);
    const bubH = Math.min(bh0 - 26 * u, 106 * u);
    const bubX = cfg.reverse ? (bx0 + 12 * u) : (charX + pR + gapC);
    const bubY = by0 + (bh0 - bubH) / 2 + 4 * u;
    const tailTargetX = cfg.reverse ? (charX - pR * 0.72) : (charX + pR * 0.72);
    const tailTargetY = charY + 2 * u;

    drawComicBubble(
      bubX, bubY, bubW, bubH, tailTargetX, tailTargetY,
      !isHero, ln.speaker + " · " + ln.role, isHero ? TURQUOISE : VINTAGE_RED, ln.text, u
    );

    if (cfg.idx === 1) {
      ctx.textAlign = cfg.reverse ? "left" : "right";
      ctx.fillStyle = VINTAGE_RED; ctx.font = "italic 900 " + 10 * u + "px " + FONT_DISPLAY;
      ctx.fillText(sc.phase === "outro" ? "★ TO BE CONTINUED..." : "⚔ READY FOR TAKEOFF!",
        cfg.reverse ? bx0 + 12 * u : bx0 + bw0 - 12 * u, by0 + bh0 - 11 * u);
    }
    ctx.restore();
    endComicPanel(cfg.pts, u);
  }

  // 下方按鈕列
  const footY = top + h - 24 * u, bh = 32 * u;
  ui.cutNext = null; ui.cutSkip = null; ui.cutPlay = null; ui.cutNextChap = null; ui.cutReplay = null; ui.cutBack = null;
  const isLast = (sc.idx || 0) >= lines.length - 1;
  if (!isLast) {
    const bw = (cw - 10 * u) / 2;
    ui.cutSkip = pill(x + bw / 2, footY, bw, bh, sc.phase === "outro" ? "跳過結尾" : "直接出擊 ⏭", false, 12.5 * u);
    ui.cutNext = pill(x + bw + 10 * u + bw / 2, footY, bw, bh, "翻開下一格 ▶", true, 12.5 * u);
  } else if (sc.phase === "intro") {
    const bw = (cw - 10 * u) / 2;
    ui.cutBack = pill(x + bw / 2, footY, bw, bh, "← 返回地圖", false, 12.5 * u);
    ui.cutPlay = pill(x + bw + 10 * u + bw / 2, footY, bw, bh, "▶ 立即起飛作戰", true, 13 * u);
  } else {
    const bw = (cw - 12 * u) / 3;
    ui.cutBack = pill(x + bw / 2, footY, bw, bh, "← 回地圖", false, 11.5 * u);
    ui.cutReplay = pill(x + bw + 6 * u + bw / 2, footY, bw, bh, "↻ 重戰本章", false, 11.5 * u);
    ui.cutNextChap = ch.id < STORY_CHAPTERS.length
      ? pill(x + (bw + 6 * u) * 2 + bw / 2, footY, bw, bh, "▶ 第 " + (ch.id + 1) + " 章", true, 11.5 * u)
      : pill(x + (bw + 6 * u) * 2 + bw / 2, footY, bw, bh, "🏆 回大廳", true, 11.5 * u);
  }
  ctx.restore();
}
function cutsceneTap(px, py) {
  const sc = G.storyScene;
  if (!sc) { G.state = "menu"; return; }
  const ch = STORY_CHAPTERS.find((c) => c.id === sc.chapterId) || STORY_CHAPTERS[0];
  const lines = sc.phase === "outro" ? (ch.outro || []) : (ch.intro || []);
  if (inRect(px, py, ui.cutNext)) {
    uiTap(px, py, "tap");
    sc.idx = Math.min(lines.length - 1, (sc.idx || 0) + 1);
    sc.panelT = 0; G.shake = Math.max(G.shake, 4);
    Sound.comicPanel?.();
    return;
  }
  if (inRect(px, py, ui.cutSkip)) {
    uiTap(px, py, "confirm");
    if (sc.phase === "intro") startGame({ mode: "story", chapterId: ch.id });
    else { sc.idx = Math.max(0, lines.length - 1); sc.panelT = 0; Sound.comicPanel?.(); }
    return;
  }
  if (inRect(px, py, ui.cutPlay)) {
    uiTap(px, py, "confirm");
    startGame({ mode: "story", chapterId: ch.id });
    return;
  }
  if (inRect(px, py, ui.cutNextChap)) {
    uiTap(px, py, "confirm");
    if (ch.id < STORY_CHAPTERS.length) startStoryChapter(ch.id + 1, false);
    else G.state = "menu";
    return;
  }
  if (inRect(px, py, ui.cutReplay)) {
    uiTap(px, py, "confirm");
    startStoryChapter(ch.id, true);
    return;
  }
  if (inRect(px, py, ui.cutBack)) {
    uiTap(px, py, "back");
    G.state = "story";
    return;
  }
  // 點擊任意位置推進漫畫下一格
  if (sc.idx < lines.length - 1) {
    uiTap(px, py, "tap");
    sc.idx++;
    sc.panelT = 0; G.shake = Math.max(G.shake, 4);
    Sound.comicPanel?.();
  }
}

// ── 1930s 星塵造型商城（積分皮膚 / 課金華麗皮膚 / 禮包組合包）──────────────────
function drawShop() {
  const hb = hubBounds();
  const { wide, u, w, left, contentTop: top, contentH: h } = hb;
  const pad = 12 * u, x = left + pad, cw = w - pad * 2;

  ctx.save();
  ctx.fillStyle = "rgba(20, 12, 7, 0.88)"; ctx.fillRect(0, 0, W, H);
  drawLobbyTopBar(hb);
  inkPanel(left, top, w, h, PAPER, 10 * u, 4 * u, true);

  // 標頭
  ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.fillStyle = INK;
  ctx.font = "900 " + 18.5 * u + "px " + FONT_DISPLAY;
  ctx.fillText("🛍 星塵造型商城", x, top + 20 * u);
  ctx.textAlign = "right"; ctx.font = "800 " + 11.5 * u + "px " + FONT_UI;
  ctx.fillText("點擊預覽或裝備塗裝", left + w - pad, top + 20 * u, cw * 0.48);

  // 三大頁籤
  const tabs = [
    { id: "points", label: "🎫 積分換皮膚" },
    { id: "premium", label: "👑 課金尊榮特效" },
    { id: "bundles", label: "🎁 禮包組合包" },
  ];
  const tabY = top + 36 * u, tabH = 25 * u, tabGap = 6 * u, tabW = (cw - 2 * tabGap) / 3;
  ui.shopTabs = [];
  tabs.forEach((tb, i) => {
    const tx = x + i * (tabW + tabGap), active = shopTab === tb.id;
    ui.shopTabs.push({ x: tx, y: tabY, w: tabW, h: tabH, id: tb.id });
    inkPanel(tx, tabY, tabW, tabH, active ? SUN : VINTAGE_CARD, 6 * u, active ? 2.2 : 1.4);
    ctx.textAlign = "center"; ctx.fillStyle = INK;
    ctx.font = (active ? "900 " : "700 ") + 11 * u + "px " + FONT_UI;
    ctx.fillText(tb.label, tx + tabW / 2, tabY + tabH / 2, tabW - 6 * u);
  });

  // 即時造型特效展示窗（寬螢幕左側，直立頂部）
  const bodyTop = tabY + tabH + 8 * u, footH = 36 * u, bodyH = top + h - footH - bodyTop - 6 * u;
  const prevW = wide ? cw * 0.34 : cw, prevH = wide ? bodyH : 96 * u;
  const listX = wide ? x + prevW + 12 * u : x, listY = wide ? bodyTop : bodyTop + prevH + 8 * u;
  const listW = wide ? cw - prevW - 12 * u : cw, listH = wide ? bodyH : bodyH - prevH - 8 * u;

  const prevSkin = SKIN_MAP.get(shopPreviewSkin) || Meta.skinDef();
  inkPanel(x, bodyTop, prevW, prevH, "#231710", 8 * u, 3 * u);
  ctx.save();
  const shipCx = wide ? x + prevW / 2 : x + 58 * u;
  const shipCy = wide ? bodyTop + prevH * 0.40 : bodyTop + prevH / 2;
  ctx.translate(shipCx, shipCy);
  const prevScale = wide ? 1.9 * u : 1.35 * u;
  drawSkinAura(0, 0, prevScale, prevSkin.id, G.time);
  drawPlayerShip(prevScale, 4, Meta.shipDef().color, Meta.selected, prevSkin.id);
  ctx.restore();

  const pTextX = wide ? x + prevW / 2 : x + 116 * u;
  ctx.textAlign = wide ? "center" : "left";
  ctx.fillStyle = SUN; ctx.font = "900 " + 14.5 * u + "px " + FONT_DISPLAY;
  ctx.fillText(prevSkin.name, pTextX, wide ? bodyTop + prevH * 0.72 : bodyTop + 26 * u, wide ? prevW - 18 * u : prevW - 126 * u);
  ctx.fillStyle = PAPER; ctx.font = "700 " + 10.5 * u + "px " + FONT_UI;
  const tierTxt = prevSkin.tier === "premium" ? ("尊榮課金特效 NT$ " + prevSkin.priceNT) : prevSkin.tier === "points" ? ("積分造型 · " + prevSkin.costPoints + " 積分") : "原版免費造型";
  ctx.fillText(tierTxt, pTextX, wide ? bodyTop + prevH * 0.81 : bodyTop + 47 * u, wide ? prevW - 18 * u : prevW - 126 * u);
  ctx.fillStyle = "#e3cf9f"; ctx.font = "600 " + 10 * u + "px " + FONT_UI;
  const descLines = wrapLines(prevSkin.desc, wide ? prevW - 22 * u : prevW - 128 * u);
  descLines.slice(0, 2).forEach((ln, li) => {
    ctx.fillText(ln, pTextX, (wide ? bodyTop + prevH * 0.89 : bodyTop + 68 * u) + li * 13 * u);
  });

  // 商品清單
  const items = shopTab === "points"
    ? SKINS.filter((s) => s.tier !== "premium")
    : shopTab === "premium"
      ? SKINS.filter((s) => s.tier === "premium")
      : SHOP_BUNDLES;
  const cols = (shopTab === "bundles" || !wide) ? 1 : 2;
  const rows = shopTab === "bundles" ? (wide ? 4 : 4) : (wide ? 3 : 4);
  const perPage = cols * rows;
  const pages = Math.max(1, Math.ceil(items.length / perPage));
  shopPage = clamp(shopPage, 0, pages - 1);
  const slice = items.slice(shopPage * perPage, (shopPage + 1) * perPage);
  const gap = 7 * u, itemW = (listW - (cols - 1) * gap) / cols, itemH = (listH - (rows - 1) * gap) / rows;
  ui.shopItems = [];

  slice.forEach((item, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const ix = listX + col * (itemW + gap), iy = listY + row * (itemH + gap);

    if (shopTab === "bundles") {
      const claimable = Meta.canClaimBundle(item);
      ui.shopItems.push({ x: ix, y: iy, w: itemW, h: itemH, kind: "bundle", item });
      inkPanel(ix, iy, itemW, itemH, claimable ? "#fbf0d2" : "#ddd0b4", 7 * u, 2 * u);

      const tagW = 66 * u, tagH = 20 * u;
      inkPanel(ix + 8 * u, iy + 8 * u, tagW, tagH, item.kind === "paid" ? VINTAGE_RED : TURQUOISE, 4 * u, 1.5 * u);
      ctx.textAlign = "center"; ctx.fillStyle = PAPER; ctx.font = "900 " + 9.5 * u + "px " + FONT_UI;
      ctx.fillText(item.tag, ix + 8 * u + tagW / 2, iy + 8 * u + tagH / 2);

      const tx = ix + 82 * u, tw = itemW - 178 * u;
      ctx.textAlign = "left"; ctx.fillStyle = INK; ctx.font = "900 " + 13.5 * u + "px " + FONT_DISPLAY;
      ctx.fillText(item.name, tx, iy + itemH * 0.34, tw);
      ctx.fillStyle = SEPIA_MUTED; ctx.font = "600 " + 10.5 * u + "px " + FONT_UI;
      ctx.fillText(item.desc, ix + 10 * u, iy + itemH * 0.72, itemW - 106 * u);

      const bw = 82 * u, bh = 30 * u, bx = ix + itemW - bw - 8 * u, by = iy + (itemH - bh) / 2;
      const btnBg = !claimable ? "#c6b796" : item.kind === "paid" ? SUN : TURQUOISE;
      inkPanel(bx, by, bw, bh, btnBg, 5 * u, 1.5 * u);
      ctx.textAlign = "center"; ctx.fillStyle = INK; ctx.font = "900 " + 11 * u + "px " + FONT_UI;
      const bLbl = !claimable
        ? (item.kind === "daily" ? "今日已領" : item.kind === "stars" ? "星塵不足" : "✓ 已獲得")
        : item.kind === "paid" ? ("NT$ " + item.priceNT) : item.kind === "stars" ? ("✦ " + item.costStars + " 換") : "免費領取";
      ctx.fillText(bLbl, bx + bw / 2, by + bh / 2);
    } else {
      const owned = Meta.skins.has(item.id), equipped = Meta.equippedSkin === item.id;
      const isPreview = shopPreviewSkin === item.id;
      ui.shopItems.push({ x: ix, y: iy, w: itemW, h: itemH, kind: "skin", item });
      inkPanel(ix, iy, itemW, itemH, equipped ? TURQUOISE : isPreview ? "#fbf0d2" : VINTAGE_CARD, 7 * u, equipped ? 3 * u : 2 * u);

      ctx.save(); ctx.translate(ix + 28 * u, iy + itemH / 2);
      drawSkinAura(0, 0, 0.78 * u, item.id, G.time);
      drawPlayerShip(0.78 * u, 4, Meta.shipDef().color, Meta.selected, item.id);
      ctx.restore();

      const tx = ix + 56 * u, tw = itemW - 144 * u;
      ctx.textAlign = "left"; ctx.fillStyle = INK; ctx.font = "900 " + 13 * u + "px " + FONT_DISPLAY;
      ctx.fillText(item.name, tx, iy + itemH * 0.34, tw);
      ctx.fillStyle = SEPIA_MUTED; ctx.font = "600 " + 9.8 * u + "px " + FONT_UI;
      ctx.fillText(item.desc, tx, iy + itemH * 0.69, tw);

      const bw = 76 * u, bh = 28 * u, bx = ix + itemW - bw - 8 * u, by = iy + (itemH - bh) / 2;
      const canBuy = item.tier === "premium" || Meta.points >= item.costPoints;
      const col = equipped ? SUN : owned ? "#f3e3bd" : item.tier === "premium" ? "#f48c7f" : canBuy ? SUN : "#c6b796";
      inkPanel(bx, by, bw, bh, col, 5 * u, 1.5 * u);
      ctx.textAlign = "center"; ctx.fillStyle = INK; ctx.font = "900 " + 10.5 * u + "px " + FONT_UI;
      const lbl = equipped ? "✓ 穿戴中" : owned ? "點擊裝備" : item.tier === "premium" ? ("NT$ " + item.priceNT) : ("🎫 " + item.costPoints);
      ctx.fillText(lbl, bx + bw / 2, by + bh / 2);
    }
  });

  // 頁尾分頁導航 + 底部導航列
  const footY = top + h - 20 * u, btnH = 25 * u, pBtnW = Math.min(86 * u, cw * 0.26);
  ui.shopPrev = pill(x + pBtnW / 2, footY, pBtnW, btnH, "◀ 上一頁", shopPage > 0, 10.5 * u);
  ui.shopNext = pill(left + w - pad - pBtnW / 2, footY, pBtnW, btnH, "下一頁 ▶", shopPage < pages - 1, 10.5 * u);
  ctx.textAlign = "center"; ctx.fillStyle = SEPIA_MUTED; ctx.font = "800 " + 10.5 * u + "px " + FONT_UI;
  ctx.fillText("第 " + (shopPage + 1) + " / " + pages + " 頁", left + w / 2, footY);

  drawBottomNav("shop", hb);
  ui.shopBack = ui.navMenu;

  // 模擬真實儲值（NT$）確認彈窗（蓋過頂部與底部列）
  ui.shopModalConfirm = null; ui.shopModalCancel = null;
  if (shopModal) {
    ctx.fillStyle = "rgba(15, 9, 5, 0.78)"; ctx.fillRect(0, 0, W, H);
    const mw = Math.min(w - 22 * u, 336 * u), mh = 236 * u;
    const mx = (W - mw) / 2, my = (H - mh) / 2;
    inkPanel(mx, my, mw, mh, PAPER, 10 * u, 5 * u, true);
    ctx.textAlign = "center"; ctx.fillStyle = VINTAGE_RED;
    ctx.font = "900 " + 16 * u + "px " + FONT_DISPLAY;
    ctx.fillText("🎫 戲院售票櫃檯 · 模擬付款", W / 2, my + 28 * u);
    ctx.fillStyle = INK; ctx.font = "900 " + 18 * u + "px " + FONT_DISPLAY;
    ctx.fillText(shopModal.item.name, W / 2, my + 62 * u, mw - 24 * u);
    ctx.fillStyle = SEPIA_MUTED; ctx.font = "600 " + 11 * u + "px " + FONT_UI;
    wrapLines(shopModal.item.desc, mw - 30 * u).slice(0, 2).forEach((ln, li) => {
      ctx.fillText(ln, W / 2, my + (88 + li * 16) * u);
    });
    ctx.fillStyle = "#8a271c"; ctx.font = "900 " + 20 * u + "px " + FONT_DISPLAY;
    ctx.fillText("應付金額：NT$ " + shopModal.item.priceNT, W / 2, my + 134 * u);
    ctx.fillStyle = "#5c4a35"; ctx.font = "700 " + 10 * u + "px " + FONT_UI;
    ctx.fillText("（安全模擬模式：確認後直接解鎖，不會真實扣款）", W / 2, my + 158 * u, mw - 24 * u);

    const mbw = (mw - 42 * u) / 2, mby = my + mh - 32 * u;
    ui.shopModalCancel = pill(mx + 14 * u + mbw / 2, mby, mbw, 34 * u, "取消", false, 12.5 * u);
    ui.shopModalConfirm = pill(mx + mw - 14 * u - mbw / 2, mby, mbw, 34 * u, "✓ 確認付款", true, 12.5 * u);
  }
  ctx.restore();
}
function shopTap(px, py) {
  if (shopModal) {
    if (inRect(px, py, ui.shopModalCancel)) { uiTap(px, py, "back"); shopModal = null; return; }
    if (inRect(px, py, ui.shopModalConfirm)) {
      const m = shopModal;
      shopModal = null;
      const ok = m.kind === "bundle" ? Meta.claimBundle(m.item) : Meta.buySkin(m.item);
      if (ok) {
        uiTap(px, py, "buy");
        texts.push({ x: W / 2, y: H * 0.35, text: "已解鎖「" + m.item.name + "」！", life: 1.4, max: 1.4, color: "#eab43d", vy: -20 });
      } else uiTap(px, py, "error");
      return;
    }
    return;
  }
  if (hubNavTap(px, py)) return;
  if (inRect(px, py, ui.shopBack)) { uiTap(px, py, "back"); G.state = "menu"; return; }
  if (inRect(px, py, ui.shopPrev)) {
    if (shopPage > 0) { shopPage--; uiTap(px, py, "tab"); }
    else uiTap(px, py, "error");
    return;
  }
  if (inRect(px, py, ui.shopNext)) {
    const count = shopTab === "points"
      ? SKINS.filter((s) => s.tier !== "premium").length
      : shopTab === "premium"
        ? SKINS.filter((s) => s.tier === "premium").length
        : SHOP_BUNDLES.length;
    const wide = (W - SAFE.left - SAFE.right) >= 690 && (W - SAFE.left - SAFE.right) / (H - SAFE.top - SAFE.bottom) > 1.1;
    const perPage = shopTab === "bundles" ? 4 : (wide ? 6 : 4);
    const pages = Math.max(1, Math.ceil(count / perPage));
    if (shopPage < pages - 1) { shopPage++; uiTap(px, py, "tab"); }
    else uiTap(px, py, "error");
    return;
  }
  if (ui.shopTabs) {
    for (const t of ui.shopTabs) {
      if (inRect(px, py, t)) {
        shopTab = t.id; shopPage = 0;
        uiTap(px, py, "tab");
        return;
      }
    }
  }
  if (ui.shopItems) {
    for (const r of ui.shopItems) {
      if (inRect(px, py, r)) {
        if (r.kind === "bundle") {
          const b = r.item;
          if (b.kind === "paid") {
            if (!Meta.canClaimBundle(b)) { uiTap(px, py, "error"); return; }
            shopModal = { kind: "bundle", item: b };
            uiTap(px, py, "tap");
          } else {
            if (Meta.claimBundle(b)) uiTap(px, py, "buy");
            else uiTap(px, py, "error");
          }
          return;
        }
        const s = r.item;
        shopPreviewSkin = s.id;
        if (Meta.skins.has(s.id)) {
          Meta.equipSkin(s.id);
          uiTap(px, py, "confirm");
        } else if (s.tier === "premium") {
          shopModal = { kind: "skin", item: s };
          uiTap(px, py, "tap");
        } else {
          if (Meta.buySkin(s)) uiTap(px, py, "buy");
          else uiTap(px, py, "error");
        }
        return;
      }
    }
  }
}

function drawAchToasts() {
  if (!Ach.toasts.length || G.bossActive || G.banner) return;
  const t = Ach.toasts[0], u = Math.min(scale, 1.25);
  const w = Math.min(W - SAFE.left - SAFE.right - 24, 228 * u), h = 49 * u;
  const enter = clamp((ACH_TOAST_TIME - t.time) / 0.20, 0, 1);
  const x = SAFE.left + 11 * u - (1-enter)*(1-enter)*w;
  const y = SAFE.top + Math.max(72, 73 * scale);
  ctx.save();
  ctx.globalAlpha = Math.min(1, t.time / 0.28);
  inkPanel(x, y, w, h, PAPER, 7*u, 3*u);
  const mx = x + 22*u, my = y + h/2;
  ctx.beginPath(); ctx.arc(mx,my,12*u,0,TAU); ctx.fillStyle = SUN; ctx.fill();
  ctx.lineWidth = 2*u; ctx.strokeStyle = INK; ctx.stroke();
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = INK;
  ctx.font = "900 " + 17*u + "px " + FONT_DISPLAY; ctx.fillText("★", mx, my+u);
  const tx = x + 42*u, textWidth = w - 50*u;
  ctx.textAlign = "left"; ctx.font = "900 " + 15*u + "px " + FONT_DISPLAY;
  ctx.fillText(t.name, tx, y+16*u, textWidth);
  ctx.fillStyle = SEPIA_MUTED; ctx.font = "600 " + 11.5*u + "px " + FONT_UI;
  ctx.fillText(t.desc, tx, y+34*u, textWidth);
  ctx.restore();
}

function drawDraft() {
  const cards = G.draft || [], mini = G.draftKind === "mini", isXp = G.draftKind === "xp";
  const availH = H - SAFE.top - SAFE.bottom, availW = W - SAFE.right - SAFE.left;
  const u = Math.min(1.35, availH / 415, availW / 355);
  const cx = (W + SAFE.left - SAFE.right)/2, w = Math.min(430 * u, availW - 26 * u);
  const h = 76*u, gap = 9*u, topPad = 98*u;
  const rerollH = G.draftRerolls > 0 ? 34 * u : 0;
  const total = topPad + cards.length * h + Math.max(0,cards.length-1)*gap + rerollH + 22*u;
  const x = cx - w/2, y = SAFE.top + (availH-total)/2;
  ctx.save();
  ctx.fillStyle = "rgba(20, 12, 7, 0.82)"; ctx.fillRect(0,0,W,H);
  inkPanel(x,y,w,total,PAPER,9*u,5*u,true);
  ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillStyle = INK;
  ctx.font = "900 " + 24*u + "px " + FONT_DISPLAY;
  ctx.fillText(mini ? "起手強化" : isXp ? "⚡ 戰鬥升級 (LV." + (player?.runLv || 2) + ")" : "過關強化", x+17*u, y+24*u);
  ctx.fillStyle = SEPIA_MUTED; ctx.font = "700 " + 11.5*u + "px " + FONT_UI;
  ctx.fillText(mini ? "第 2 波補給，選一項裝上戰機" : isXp ? "選擇超武配件或戰機強化，集滿 3 星觸發 ★EVO 進化" : "魔王擊破，選一項裝上戰機",x+18*u,y+46*u);
  // 頂部已裝備武裝槽總覽條（源自實機影片 #37）
  if (player && player.tech) {
    const slots = Object.keys(SUPER_TECH_DEF);
    const slotW = (w - 36 * u - (slots.length - 1) * 4 * u) / slots.length;
    slots.forEach((id, si) => {
      const lv = player.tech[id] || 0;
      const sx = x + 18 * u + si * (slotW + 4 * u), sy = y + 60 * u;
      inkPanel(sx, sy, slotW, 24 * u, lv >= 3 ? SUN : lv > 0 ? "#fbf0d2" : "#dfd1b4", 4 * u, 1.2 * u);
      ctx.textAlign = "center"; ctx.fillStyle = lv >= 3 ? VINTAGE_RED : INK;
      ctx.font = "900 " + 9.5 * u + "px " + FONT_UI;
      ctx.fillText(SUPER_TECH_DEF[id].icon + (lv >= 3 ? " EVO" : lv > 0 ? "★".repeat(lv) : " ·"), sx + slotW / 2, sy + 12 * u, slotW - 4 * u);
    });
  }
  ui.cardRects = [];
  cards.forEach((c,i) => {
    const left = x+13*u, top = y+topPad+i*(h+gap), width = w-26*u;
    ui.cardRects[i] = {x:left,y:top,w:width,h};
    const techLv = c.techId && player && player.tech ? (player.tech[c.techId] || 0) : -1;
    const isEvo = c.techId && techLv === 2;
    const def = c.techId ? SUPER_TECH_DEF[c.techId] : null;
    inkPanel(left,top,width,h,isEvo ? "#ffe89e" : VINTAGE_CARD,6*u,isEvo ? 3*u : 2*u);
    const sw = 45*u, sx = left+9*u, sy = top+(h-sw)/2;
    inkPanel(sx,sy,sw,sw,isEvo ? "#ff7b54" : [TURQUOISE,SUN,"#d97e54"][i%3],7*u,1.5*u);
    ctx.textAlign = "center"; ctx.fillStyle = INK; ctx.font = "bold " + 24*u + "px " + FONT_UI;
    ctx.fillText(c.icon,sx+sw/2,sy+sw/2);
    const tx = left+66*u, tw = width-108*u;
    const title = isEvo && def ? "★EVO " + def.evoName : c.name;
    const desc = def ? (def.desc[techLv] || c.desc) : c.desc;
    const tag = isEvo ? "★ EVO 進化!" : c.techId ? ("超武 " + (techLv === 0 ? "☆→★" : "★→★★")) : "基礎強化";
    ctx.textAlign = "left";
    ctx.fillStyle = isEvo ? VINTAGE_RED : "#35665d";
    ctx.font = "900 " + 10*u + "px " + FONT_UI;
    ctx.fillText(tag, tx, top + 16*u, tw);
    ctx.fillStyle = INK; ctx.font = "900 " + 17*u + "px " + FONT_DISPLAY;
    ctx.fillText(title, tx, top+35*u, tw);
    ctx.fillStyle = SEPIA_MUTED; ctx.font = "600 " + 12*u + "px " + FONT_UI;
    ctx.fillText(desc, tx, top+57*u, tw);
    const keyX=left+width-23*u;
    ctx.strokeStyle=INK;ctx.lineWidth=u;roundRect(keyX-10*u,top+h/2-10*u,20*u,20*u,3*u);ctx.stroke();
    ctx.textAlign = "center"; ctx.fillStyle=INK; ctx.font="800 " + 13*u + "px " + FONT_DISPLAY;
    ctx.fillText(String(i+1),keyX,top+h/2);
  });
  ui.draftRerollRect = null;
  if (G.draftRerolls > 0) {
    const rw = 148 * u, rh = 28 * u;
    const rx = cx - rw / 2, ry = y + total - rh - 10 * u;
    ui.draftRerollRect = { x: rx, y: ry, w: rw, h: rh };
    inkPanel(rx, ry, rw, rh, TURQUOISE, 6 * u, 2 * u);
    ctx.textAlign = "center"; ctx.fillStyle = INK; ctx.font = "900 " + 12.5 * u + "px " + FONT_UI;
    ctx.fillText("🎲 免費重抽 (" + G.draftRerolls + ")", rx + rw / 2, ry + rh / 2);
  }
  ctx.restore();
}
function draftTap(px, py) {
  if (ui.draftRerollRect && inRect(px, py, ui.draftRerollRect)) { uiTap(px, py, "confirm"); rerollDraft(); return; }
  if (!ui.cardRects) return;
  for (let i = 0; i < ui.cardRects.length; i++) if (inRect(px, py, ui.cardRects[i])) { uiTap(px, py, "confirm"); chooseCard(i); return; }
}

// ── 《發條特攻隊》風格飛行員養成＆永久天賦機庫 ──────────────────────────────
function drawHangar() {
  const hb = hubBounds();
  const { wide, u, w, left, contentTop: top, contentH: h } = hb;
  const pad = 12 * u, x = left + pad, cw = w - pad * 2, gap = 7 * u;

  ctx.save();
  ctx.fillStyle = "rgba(20, 12, 7, 0.88)"; ctx.fillRect(0, 0, W, H);
  drawLobbyTopBar(hb);
  inkPanel(left, top, w, h, PAPER, 10 * u, 4 * u, true);

  // 標頭 ＋ 直立版頁籤切換（寬螢幕左右並排，全展示）
  ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.fillStyle = INK;
  ctx.font = "900 " + 19 * u + "px " + FONT_DISPLAY;
  ctx.fillText("✈ 飛行員與機庫改造", x, top + 20 * u);
  ui.hangarTabs = [];
  if (!wide) {
    const tW = 92 * u, tH = 24 * u, tY = top + 8 * u;
    for (let i = 0; i < 2; i++) {
      const id = i === 0 ? "pilots" : "perks";
      const lbl = i === 0 ? "飛行員陣容" : "永久天賦";
      const tx = left + w - pad - (2 - i) * tW - (1 - i) * 5 * u;
      ui.hangarTabs.push({ x: tx, y: tY, w: tW, h: tH, id });
      inkPanel(tx, tY, tW, tH, hangarTab === id ? SUN : VINTAGE_CARD, 5 * u, hangarTab === id ? 2 : 1.2);
      ctx.textAlign = "center"; ctx.fillStyle = INK; ctx.font = "800 " + 10.5 * u + "px " + FONT_UI;
      ctx.fillText(lbl, tx + tW / 2, tY + tH / 2);
    }
  }

  const bodyY = top + 38 * u, bodyH = h - 46 * u;
  const showPilots = wide || hangarTab === "pilots";
  const showPerks = wide || hangarTab === "perks";
  const pilotX = x, pilotW = wide ? cw * 0.56 : cw;
  const perkX = wide ? x + pilotW + 14 * u : x, perkW = wide ? cw - pilotW - 14 * u : cw;

  ui.pilotUpgradeBtn = null;
  ui.shipRects = [];
  if (showPilots) {
    // 當前飛行員詳情與升級卡
    const pf = Meta.pilotProfile(Meta.selected);
    const lv = Meta.pilotLevel(Meta.selected);
    const upCost = Meta.pilotUpgradeCost(Meta.selected);
    const canUp = lv < 10 && Meta.points >= upCost;
    const spotH = (wide ? 172 : 178) * u;
    inkPanel(pilotX, bodyY, pilotW, spotH, "#fbf0d2", 8 * u, 2.5 * u);

    drawPilotPortrait(pilotX + 42 * u, bodyY + 46 * u, 30 * u, Meta.selected, G.time);
    const infoX = pilotX + 82 * u, infoW = pilotW - 90 * u;
    ctx.textAlign = "left"; ctx.fillStyle = INK; ctx.font = "900 " + 15.5 * u + "px " + FONT_DISPLAY;
    ctx.fillText(pf.pilotName + " · Lv." + lv + "/10", infoX, bodyY + 21 * u, infoW);
    ctx.fillStyle = pf.rarity === "S" ? VINTAGE_RED : "#2d6f62"; ctx.font = "900 " + 10.5 * u + "px " + FONT_UI;
    ctx.fillText("[" + pf.rarity + "級 · " + pf.element + "屬性]  " + pf.title, infoX, bodyY + 40 * u, infoW);
    ctx.fillStyle = INK; ctx.font = "700 " + 10 * u + "px " + FONT_UI;
    ctx.fillText("主砲：" + pf.gunName, infoX, bodyY + 58 * u, infoW);
    ctx.fillText("特技：" + pf.stuntDesc, infoX, bodyY + 75 * u, infoW);

    // 下半部顯示終極技、被動與升級按鈕
    ctx.fillStyle = "#7a3b0e"; ctx.font = "800 " + 9.8 * u + "px " + FONT_UI;
    ctx.fillText("★ 終極技【" + pf.ultName + "】：" + pf.ultDesc, pilotX + 10 * u, bodyY + 102 * u, pilotW - 20 * u);
    ctx.fillStyle = SEPIA_MUTED; ctx.font = "700 " + 9.5 * u + "px " + FONT_UI;
    ctx.fillText("✦ 被動：" + (pf.passive || "無") + "（Lv.5起手+1盾 · Lv.8+1命）", pilotX + 10 * u, bodyY + 122 * u, pilotW - 20 * u);

    const upW = Math.min(200 * u, pilotW - 20 * u), upH = 30 * u;
    const upX = pilotX + (pilotW - upW) / 2, upY = bodyY + spotH - upH - 8 * u;
    ui.pilotUpgradeBtn = { x: upX, y: upY, w: upW, h: upH };
    inkPanel(upX, upY, upW, upH, lv >= 10 ? TURQUOISE : canUp ? SUN : "#dfd1af", 6 * u, 1.8 * u);
    ctx.textAlign = "center"; ctx.fillStyle = INK; ctx.font = "900 " + 11.5 * u + "px " + FONT_UI;
    ctx.fillText(lv >= 10 ? "★ 飛行員已滿級 (Lv.10)" : ("⬆ 升級戰力 Lv." + (lv + 1) + " · 🎫 " + upCost + " 積分"), upX + upW / 2, upY + upH / 2, upW - 10 * u);

    // 6 位飛行員陣容卡片 (3×2)
    const gridY = bodyY + spotH + 10 * u, gridH = bodyH - spotH - 10 * u;
    const cardW = (pilotW - 2 * gap) / 3, cardH = (gridH - gap) / 2;
    SHIPS.forEach((ship, i) => {
      const pInfo = Meta.pilotProfile(ship.id);
      const pLv = Meta.pilotLevel(ship.id);
      const sx = pilotX + (i % 3) * (cardW + gap), sy = gridY + Math.floor(i / 3) * (cardH + gap);
      const owned = Meta.ships.has(ship.id), selected = Meta.selected === ship.id;
      ui.shipRects[i] = { x: sx, y: sy, w: cardW, h: cardH, ship };
      inkPanel(sx, sy, cardW, cardH, selected ? TURQUOISE : VINTAGE_CARD, 6 * u, selected ? 2.5 * u : 1.5 * u);

      const cx = sx + cardW / 2;
      drawPilotPortrait(cx, sy + cardH * 0.34, Math.min(cardW * 0.24, cardH * 0.26), ship.id, G.time);
      ctx.textAlign = "center"; ctx.fillStyle = INK; ctx.font = "900 " + 11.5 * u + "px " + FONT_DISPLAY;
      ctx.fillText(pInfo.pilotName.split(" ")[0] + " (" + ship.name + ")", cx, sy + cardH * 0.70, cardW - 6 * u);
      ctx.font = "800 " + 9.5 * u + "px " + FONT_UI;
      ctx.fillStyle = selected ? "#16332d" : owned ? "#5c4a35" : VINTAGE_RED;
      ctx.fillText(selected ? "✓ 出戰中 Lv." + pLv : owned ? ("點擊換將 Lv." + pLv) : "✦ " + ship.cost + " 解鎖", cx, sy + cardH * 0.87, cardW - 6 * u);
    });
  }

  ui.perkRects = [];
  if (showPerks) {
    ctx.textAlign = "left"; ctx.fillStyle = INK; ctx.font = "900 " + 13 * u + "px " + FONT_UI;
    ctx.fillText("永久機體改造天賦（星塵升級）", perkX, bodyY + 10 * u);
    const perkStart = bodyY + 26 * u, availPerkH = bodyH - 28 * u;
    const stride = Math.min(54 * u, availPerkH / PERKS.length), rh = stride - 5 * u;
    PERKS.forEach((perk, i) => {
      const y = perkStart + i * stride, lv = Meta.perkLevel(perk.id), maxed = lv >= perk.max, fee = perk.cost(lv);
      ui.perkRects[i] = { x: perkX, y, w: perkW, h: stride, perk };
      inkPanel(perkX, y, perkW, rh, VINTAGE_CARD, 5 * u, 1.5 * u);
      const tx = perkX + 9 * u, tw = perkW - 82 * u;
      ctx.textAlign = "left"; ctx.fillStyle = INK; ctx.font = "900 " + 12.5 * u + "px " + FONT_UI;
      ctx.fillText(perk.name + "  " + lv + "/" + perk.max, tx, y + rh * 0.34, tw);
      ctx.fillStyle = SEPIA_MUTED; ctx.font = "600 " + 10.5 * u + "px " + FONT_UI;
      ctx.fillText(perk.desc, tx, y + rh * 0.72, tw);
      const pw = 58 * u, ph = 22 * u, bpx = perkX + perkW - pw - 7 * u, bpy = y + (rh - ph) / 2;
      inkPanel(bpx, bpy, pw, ph, maxed ? TURQUOISE : Meta.stars >= fee ? SUN : "#dfd1af", 4 * u, 1 * u);
      ctx.textAlign = "center"; ctx.fillStyle = INK; ctx.font = "800 " + 11 * u + "px " + FONT_UI;
      ctx.fillText(maxed ? "已滿" : "✦ " + fee, bpx + pw / 2, bpy + ph / 2);
    });
  }

  drawBottomNav("hangar", hb);
  ui.hangarBack = ui.navMenu;
  ctx.restore();
}
function hangarTap(px, py) {
  if (hubNavTap(px, py)) return;
  if (inRect(px, py, ui.hangarBack)) { uiTap(px, py, "back"); G.state = "menu"; Meta.save(); return; }
  if (ui.hangarTabs) {
    for (const tb of ui.hangarTabs) {
      if (inRect(px, py, tb)) { hangarTab = tb.id; uiTap(px, py, "tab"); return; }
    }
  }
  if (inRect(px, py, ui.pilotUpgradeBtn)) {
    if (Meta.upgradePilot(Meta.selected)) {
      uiTap(px, py, "buy");
      texts.push({ x: px, y: py - 14 * scale, text: "飛行員戰力提升！", life: 1.1, max: 1.1, color: "#eab43d", vy: -22 });
    } else uiTap(px, py, "error");
    return;
  }
  if (ui.shipRects) for (const r of ui.shipRects) if (inRect(px, py, r)) {
    const s = r.ship;
    if (Meta.ships.has(s.id)) { Meta.selected = s.id; Meta.save(); uiTap(px, py, "confirm"); }
    else { if (Meta.unlockShip(s)) uiTap(px, py, "buy"); else uiTap(px, py, "error"); }
    return;
  }
  if (ui.perkRects) for (const r of ui.perkRects) if (inRect(px, py, r)) {
    if (Meta.buyPerk(r.perk)) uiTap(px, py, "buy"); else uiTap(px, py, "error");
    return;
  }
}

function drawBanner() {
  const boss = G.bossActive;
  const u = Math.min(scale, H / 640);
  const y = SAFE.top + (boss ? 24 : 110) * u;
  const text = G.banner.text;
  ctx.save();
  ctx.globalAlpha = clamp(G.banner.time * 3, 0, 1);
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = "900 " + (boss ? 14 : 20) * u + "px " + FONT_DISPLAY;
  const width = Math.min(W * (boss ? .40 : .85), ctx.measureText(text).width + 24 * u);
  const height = (boss ? 24 : 44) * u;
  ctx.translate(W / 2, y); ctx.rotate(-0.032);
  // Two keyed paper shapes, like the corner caption on an action title card.
  const l=-width/2, r=width/2, h=height/2;
  ctx.save(); ctx.lineJoin="round"; ctx.lineWidth=2*u; ctx.strokeStyle=INK;
  ctx.beginPath();ctx.moveTo(l-8*u,-h*.56);ctx.lineTo(r-5*u,-h*.86);
  ctx.lineTo(r+9*u,h+4*u);ctx.lineTo(l-6*u,h+4*u);ctx.lineTo(l-2*u,1*u);
  ctx.closePath();ctx.fillStyle=boss ? "#a82c20" : "#4c8c80";ctx.fill();ctx.stroke();
  ctx.beginPath();ctx.moveTo(l+3*u,-h);ctx.lineTo(r+3*u,-h);
  ctx.lineTo(r-3*u,h);ctx.lineTo(l-3*u,h);ctx.closePath();
  ctx.fillStyle=boss ? "#e69258" : PAPER;ctx.fill();ctx.stroke();ctx.restore();
  ctx.fillStyle = INK;
  ctx.fillText(text, 0, boss ? 0 : -7 * u, width - 8 * u);
  if (!boss) {
    ctx.font = "bold " + 10 * u + "px " + FONT_UI;
    ctx.fillText(G.banner.sub || "", 0, 11 * u, width - 8 * u);
  }
  ctx.restore();
}

function drawHeroIntroCard() {
  const hi = G.heroIntro;
  if (!hi) return;
  const t = hi.t, u = Math.min(scale, H / 640);
  // Smooth enter (0..0.24s), hold, and snappy slide-out (1.20..1.45s)
  const enter = clamp(t / 0.24, 0, 1);
  const exit = t > 1.20 ? clamp((t - 1.20) / 0.25, 0, 1) : 0;
  const pop = (1 - Math.pow(1 - enter, 3)) * (1 - exit * exit);
  if (pop <= 0.02) return;

  const w = Math.min(W - 36 * scale, 290 * u), h = 92 * u;
  const cx = W / 2, cy = SAFE.top + Math.max(145 * scale, H * 0.27) - exit * 38 * scale;
  ctx.save();
  ctx.globalAlpha = pop;
  ctx.translate(cx, cy);
  ctx.rotate(-0.022);
  ctx.scale(0.84 + 0.16 * pop, 0.84 + 0.16 * pop);

  inkPanel(-w / 2, -h / 2, w, h, PAPER, 8 * u, 4 * u, true);
  // Crimson ribbon header
  const rw = 114 * u, rh = 20 * u;
  inkPanel(-rw / 2, -h / 2 - rh * 0.55, rw, rh, VINTAGE_RED, 4 * u, 2 * u);
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = PAPER;
  ctx.font = "900 " + 11 * u + "px " + FONT_DISPLAY;
  ctx.fillText("STAGE  " + hi.stage, 0, -h / 2 - rh * 0.05);

  // Brass corner stars
  ctx.fillStyle = SUN;
  ctx.font = "900 " + 13 * u + "px " + FONT_DISPLAY;
  ctx.fillText("★", -w / 2 + 16 * u, -4 * u);
  ctx.fillText("★", w / 2 - 16 * u, -4 * u);

  // Stage name
  ctx.fillStyle = INK;
  ctx.font = "900 " + 23 * u + "px " + FONT_DISPLAY;
  ctx.fillText(hi.name, 0, -4 * u, w - 46 * u);

  // Ready -> Wallop / 出擊！ flip
  const wallop = t >= 0.95;
  ctx.fillStyle = wallop ? VINTAGE_RED : SEPIA_MUTED;
  ctx.font = "900 " + (wallop ? 15 : 12.5) * u + "px " + FONT_DISPLAY;
  ctx.fillText(wallop ? "WALLOP!  全力出擊！" : "GET READY · 準備起飛", 0, 24 * u, w - 24 * u);
  ctx.restore();
  ctx.textBaseline = "alphabetic";
}

function drawBossIntroCard() {
  const b = enemies.find(e => e.type === "boss" && e.entering && !e.dead);
  if (!b) return;
  const t = b.enterT || 0, dur = b.enterDur || 2.15, u = Math.min(scale, H / 640);
  // Beat 1 (0..1.12s): Vintage 1930s Cinema Warning Stripes at top & bottom
  if (t < 1.15) {
    const fade = t < 0.15 ? t / 0.15 : t > 0.95 ? clamp((1.15 - t) / 0.20, 0, 1) : 1;
    const stripeH = 26 * u;
    ctx.save();
    ctx.globalAlpha = fade * 0.92;
    for (const sy of [SAFE.top + 8 * scale, H - SAFE.bottom - stripeH - 8 * scale]) {
      ctx.fillStyle = INK; ctx.fillRect(0, sy - 2, W, stripeH + 4);
      ctx.fillStyle = PAPER; ctx.fillRect(0, sy, W, stripeH);
      ctx.save();
      ctx.beginPath(); ctx.rect(0, sy, W, stripeH); ctx.clip();
      ctx.fillStyle = VINTAGE_RED;
      const step = 28 * u, shift = (t * 90 * u) % step;
      for (let x = -step * 2 + shift; x < W + step * 2; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, sy); ctx.lineTo(x + step * 0.48, sy);
        ctx.lineTo(x + step * 0.22, sy + stripeH); ctx.lineTo(x - step * 0.26, sy + stripeH);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = "900 " + 13 * u + "px " + FONT_DISPLAY;
      inkLabel("⚠  WARNING · 強敵接近  ⚠", W / 2, sy + stripeH / 2);
    }
    ctx.restore();
    ctx.textBaseline = "alphabetic";
  }

  // Beat 2-3 (1.10s..2.15s): Classic 1930s Cuphead Theatrical Boss Title Card
  if (t >= 1.10) {
    const enter = clamp((t - 1.10) / 0.18, 0, 1);
    const exit = t > dur - 0.22 ? clamp((t - (dur - 0.22)) / 0.22, 0, 1) : 0;
    const pop = (1 - Math.pow(1 - enter, 3)) * (1 - exit * exit);
    if (pop <= 0.02) return;

    const k = BOSS_KINDS[b.kind] || BOSS_KINDS[0];
    const w = Math.min(W - 32 * scale, 314 * u), h = 104 * u;
    const cx = W / 2, cy = Math.max(SAFE.top + 195 * scale, H * 0.43);
    ctx.save();
    ctx.globalAlpha = pop;
    ctx.translate(cx, cy);
    ctx.rotate(0.022);
    ctx.scale(0.78 + 0.22 * pop, 0.78 + 0.22 * pop);

    inkPanel(-w / 2, -h / 2, w, h, PAPER, 8 * u, 5 * u, true);
    const rw = 148 * u, rh = 22 * u;
    inkPanel(-rw / 2, -h / 2 - rh * 0.55, rw, rh, VINTAGE_RED, 4 * u, 2 * u);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = PAPER;
    ctx.font = "900 " + 11.5 * u + "px " + FONT_DISPLAY;
    ctx.fillText("BOSS · 強敵登場", 0, -h / 2 - rh * 0.05);

    ctx.fillStyle = INK;
    ctx.font = "900 " + 27 * u + "px " + FONT_DISPLAY;
    ctx.fillText(k.name, 0, -4 * u, w - 34 * u);

    const fight = t >= 1.75;
    ctx.fillStyle = fight ? VINTAGE_RED : SEPIA_MUTED;
    ctx.font = "900 " + (fight ? 15 : 13) * u + "px " + FONT_UI;
    ctx.fillText(fight ? "★  開戰！ A GOOD DAY FOR A SWELL BATTLE!  ★" : "特色 · " + k.trait, 0, 28 * u, w - 24 * u);
    ctx.restore();
    ctx.textBaseline = "alphabetic";
  }
}

// ---------- 主迴圈 ----------
let lastTime = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden || window.starfallOrientationBlocked) { lastTime = 0; return; }
  const live = G.state === "playing" || G.state === "tutorial" || G.state === "intro" || G.state === "menu" || G.state === "story" || G.state === "hangar" || G.state === "shop" || G.state === "cutscene" || uiFx.length > 0;
  // Keep aiming & animations responsive while saving battery when completely idle.
  if (!live && lastTime && now - lastTime < 1000 / 30 - .8) return;
  if (!lastTime) lastTime = now;
  let dt = (now - lastTime) / 1000;
  lastTime = now;
  if (dt > 0.05) dt = 0.05;     // 切換分頁後避免大跳
  update(dt);
  render();
}

// ---------- 啟動 ----------
resize();
initStars();
G.state = (counterDrill || window.__STARFALL_TEST__ || location.search.indexOf("sftest") !== -1) ? "menu" : "intro";
G.introT = 0;
requestAnimationFrame(frame);

// 測試掛鉤：僅在 window.__STARFALL_TEST__ 或網址帶 ?sftest 時暴露內部，正式遊玩不啟用
if (window.__STARFALL_TEST__ || location.search.indexOf("sftest") !== -1) {
  window.__sf = {
    G, ENEMY_DEF, BOSS_KINDS, ACHIEVEMENTS, ACHIEVEMENT_CATS,
    SKINS, SHOP_BUNDLES, STORY_CHAPTERS, STORY_ARC, STORY_STAR_CHESTS, PILOT_PROFILES,
    startGame, startCounterDrill, startStoryChapter, startChallengeRun, openStoryVictory,
    firePilotStunt, castPilotUltimate, hubNavTap,
    startWave, spawnBoss, spawnEnemy, spawnFormation,
    useBomb, hitPlayer, fireWeapon, update, render, resize, pauseGame, resumeGame, Sound,
    applyPowerup, gameOver, shipTier, confirmName, Board, Ach, Haptics,
    Meta, SHIPS, PERKS, CARDS, openDraft, chooseCard, buildDraft, fireHoming, damageEnemy, damageBoss, triggerBossPhase, syncWingmen,
    resolveBulletCancels, cancelEnemyBullet, onBulletCancel, enterOverdrive, overloadCannon, updateBeam, drawBeam, cancelDmg, computeRating, combatLaneBounds, particleLimit, explode, ZONES, stageOf, zoneOf, director, updateBoss, updateEnemyBullet,
    ENEMY_ROSTERS, enemyPoolForWave, pickType, featuredEnemyForWave, enemyHpMultiplier, enemyThreatCap, enemyCapForWave, activeEnemyThreat, canSpawnEnemy, resolveWaveClear,
    enterTutorial, endTutorial, updateTutorial, advanceTut, tutorialTap, drawTutorial, TUT_STEPS, quitToMenu, onDown, onMove, onUp,
    uiFx, uiTap, menuTap, storyTap, cutsceneTap, shopTap, achWallTap, introTap, hangarTap, draftTap, enterScoreTap,
    drawIntro, drawStorySelect, drawCutscene, drawShop, drawAchievements, drawMenu, drawGameOver, drawHUD,
    drawPilotPortrait, drawLobbyTopBar, drawBottomNav,
    SPRITE_ATLAS_DEF, PLAYER_SPRITE_INDEX, ENEMY_SPRITE_INDEX, FLIGHT_BANK,
    drawAtlasCell, drawPlayerShip, drawPlayer, drawWingmen, drawEnemySprite, drawBossSprite, drawEnemies, drawBoss, playerShotHitsEnemy,
    drawBullets, drawEnemyBullets, drawParticles, enemyShoot,
    updateAircraftBank, updatePlayerBank, updateSkimmerHeading, bankedPoint, drawMapLayer, updateMapTravel, drawLivingWorld, drawLivingPatches,
    BOSS_PHASES, bossBuildRating, bossEstimatedDps, bossFightCeiling, bossBaseHp, bossHpFor, bossPressureDepth, bossBombDamage, bossBeamDps, drawBossPhaseArmor,
    constrainPlayerToControls, buttons, pointers, get dragId() { return dragId; },
    get shopTab() { return shopTab; }, set shopTab(v) { shopTab = v; },
    get shopPage() { return shopPage; }, set shopPage(v) { shopPage = v; },
    get shopModal() { return shopModal; }, set shopModal(v) { shopModal = v; },
    get shopPreviewSkin() { return shopPreviewSkin; }, set shopPreviewSkin(v) { shopPreviewSkin = v; },
    get achCat() { return achCat; }, set achCat(v) { achCat = v; },
    get achPage() { return achPage; }, set achPage(v) { achPage = v; },
    get storyPage() { return storyPage; }, set storyPage(v) { storyPage = v; },
    get hangarTab() { return hangarTab; }, set hangarTab(v) { hangarTab = v; },
    get tut() { return tut; },
    get ui() { return ui; },
    get nameSlots() { return nameSlots; },
    get player() { return player; },
    get enemies() { return enemies; },
    get bullets() { return bullets; },
    get ebullets() { return ebullets; },
    get wingmen() { return wingmen; },
    get powerups() { return powerups; },
    get particles() { return particles; },
    get texts() { return texts; },
    get mapCanvas() { return mapCanvas; },
    get mapScrollCanvas() { return mapScrollCanvas; },
    get mapVeilCanvas() { return mapVeilCanvas; },
    get mapLayerStage() { return mapLayerStage; },
    get mapArtState() { return mapArtState; },
    get weatherParticles() { return weatherParticles; },
    get weatherStage() { return weatherStage; },
    get terrainFlowParticles() { return terrainFlowParticles; },
    get terrainFlowStage() { return terrainFlowStage; },
    get mapTravelT() { return mapTravelT; },
    get spriteAtlasState() { return spriteAtlasState; },
    get spriteAtlases() { return spriteAtlases; },
  };

  // 視覺 QA 場景：只在帶 sftest 的網址生效，不讀寫玩家機庫與貨幣進度。
  const testScene = new URLSearchParams(location.search).get("sfscene");
  if (testScene === "counter") {
    startCounterDrill();
  } else if (testScene) {
    startGame();
    G.heroIntro = null;
    player.x = W / 2; player.y = H - 140 - SAFE.bottom; player.introSX = 1; player.introSY = 1;
    player.invuln = 999;
    G.banner = null;
    if (/^map[0-5]$/.test(testScene)) {
      const mapIndex = parseInt(testScene.slice(3), 10);
      G.wave = mapIndex * 5 + 1;
      G.bossActive = true;                  // 凍結導演，單獨檢查地圖與彈幕對比
      G.warpT = 0;
      enemies.length = 0; bullets.length = 0; ebullets.length = 0; powerups.length = 0;
      mapLayerStage = -1; bgGrad = null; bgZone = -1;
      weatherStage = -1; weatherParticles.length = 0;
      terrainFlowStage = -1; terrainFlowParticles.length = 0; mapTravelT = 0;
    } else if (testScene.indexOf("enemy-") === 0 && ENEMY_DEF[testScene.slice(6)]) {
      const type = testScene.slice(6), d = ENEMY_DEF[type];
      G.wave = Math.max(1, d.unlockWave || 1);
      G.bossActive = true; G.warpT = 0;
      Sound.beatLen = 0;                    // 視覺場景採固定計時，不等待真實音訊拍點
      enemies.length = 0; bullets.length = 0; ebullets.length = 0; powerups.length = 0;
      player.x = W * 0.72; player.bankSampleX = player.x; player.bank = 0;
      const testY = SAFE.top + 230 * scale;
      const e = spawnEnemy(type, W / 2, { y: testY, targetY: testY, source: "test", goalValue: 0 });
      e.x = W / 2; e.y = testY; e.baseX = e.x; e.targetY = e.y;
      e.hp = 99999; e.maxhp = 99999; e.maxAge = 999; e.shotTimer = 0.65;
      if (type === "skimmer") { e.phase = "sweep"; e.vx = e.speed * 0.7; e.baseY = e.y; }
      else if (type !== "diver" && type !== "shard") e.phase = "hover";
      G.banner = { text: d.name, sub: d.intro || "ENEMY TEST", time: 999 };
    } else if (testScene === "wingmen") {
      player.side = 2;
      syncWingmen(true);
      G.bossActive = true;   // 只展示編隊，不讓一般波次生怪干擾
    } else if (/^boss[0-5]$/.test(testScene)) {
      const kind = parseInt(testScene.slice(4), 10);
      enemies.length = 0; ebullets.length = 0;
      G.bossNum = kind; G.wave = (kind + 1) * 5; G.bossActive = true;
      spawnBoss();
      const e = enemies[0];
      e.entering = false; e.enterSX = 1; e.enterSY = 1; e.x = W / 2; e.y = 110 * scale + SAFE.top;
      e.hp = 99999; e.maxhp = 99999; e.patternTimer = 0.15;
    }
  }
}

})();
