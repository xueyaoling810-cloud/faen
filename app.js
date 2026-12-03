/* ==========================================================================
   法恩 · 专属陪伴 2.0 核心引擎
   - 本地持久化 (localStorage + IndexedDB 媒体库)
   - 双协议真实 API (OpenAI 中转站 + Google Gemini 原生)
   - 纯净开屏 (图片/视频) · 零预设自定义违禁词 · 8+可扩展差分立绘
   - 外显 DIY · 透明主动发消息阈值 · 趣味小手机 OS · 精致朋友圈
   ========================================================================== */

const STATE_KEY = 'faen_app_state_v2';

// ==================== 1. IndexedDB 媒体存储（存开屏视频/图片、立绘、头像等） ====================
const MediaDB = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open('FaenMediaDB_v2', 1);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains('media')) {
            db.createObjectStore('media');
          }
        };
        req.onsuccess = (e) => {
          this.db = e.target.result;
          resolve(this.db);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  },
  async set(key, val) {
    const db = await this.open();
    if (!db) return;
    return new Promise((resolve) => {
      const tx = db.transaction('media', 'readwrite');
      tx.objectStore('media').put(val, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  },
  async get(key) {
    const db = await this.open();
    if (!db) return null;
    return new Promise((resolve) => {
      const tx = db.transaction('media', 'readonly');
      const req = tx.objectStore('media').get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
  },
  async del(key) {
    const db = await this.open();
    if (!db) return;
    return new Promise((resolve) => {
      const tx = db.transaction('media', 'readwrite');
      tx.objectStore('media').delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  }
};

// ==================== 2. 默认全局状态 ====================
function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function nowTimeStr() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

const DEFAULT_MOODS = [
  { id: 'gentle', emoji: '🌷', name: '温柔纵容', keywords: '乖,笑,抱抱,摸头,喜欢', filter: 'linear-gradient(to bottom, rgba(255,214,228,0.16), rgba(255,255,255,0.06), rgba(255,224,234,0.22))', builtin: true },
  { id: 'shy', emoji: '😳', name: '害羞脸红', keywords: '亲,耳朵红,撩,心跳,脸红', filter: 'linear-gradient(to bottom, rgba(255,176,204,0.28), rgba(255,214,226,0.18), rgba(255,230,204,0.18))', builtin: true },
  { id: 'jealous', emoji: '🍷', name: '暗戳戳吃醋', keywords: '帅哥,别的男人,前任,吃醋,别人', filter: 'linear-gradient(to bottom, rgba(182,146,216,0.28), rgba(226,170,194,0.22), rgba(112,118,144,0.22))', builtin: true },
  { id: 'lazy', emoji: '🌙', name: '深夜慵懒', keywords: '晚安,困,熬夜,睡觉,赖床', filter: 'linear-gradient(to bottom, rgba(46,42,92,0.34), rgba(74,46,88,0.20), rgba(110,56,78,0.18))', builtin: true },
  { id: 'tease', emoji: '😏', name: '坏笑撩人', keywords: '故意,逗你,过来,胆子肥,捉弄', filter: 'linear-gradient(to bottom, rgba(235,176,162,0.24), rgba(255,226,232,0.14), rgba(212,162,188,0.22))', builtin: true },
  { id: 'clingy', emoji: '🥺', name: '委屈求抱', keywords: '委屈,想你,不理我,贴贴,冷落', filter: 'linear-gradient(to bottom, rgba(206,216,248,0.26), rgba(255,232,240,0.16), rgba(226,202,226,0.22))', builtin: true },
  { id: 'strict', emoji: '😤', name: '认真管你', keywords: '喝冰,不听话,胃疼,按时吃饭,熬夜', filter: 'linear-gradient(to bottom, rgba(210,164,176,0.26), rgba(246,230,236,0.14), rgba(164,132,146,0.24))', builtin: true },
  { id: 'happy', emoji: '✨', name: '开心宠溺', keywords: '夸夸,开心,棒,约会,买给你', filter: 'linear-gradient(to bottom, rgba(255,234,196,0.24), rgba(255,244,248,0.12), rgba(255,208,224,0.22))', builtin: true }
];

function createDefaultState() {
  const today = todayStr();
  return {
    api: {
      activePresetId: 'gemini-relay',
      presets: [
        { id: 'gemini-relay', name: 'Gemini 中转站', protocol: 'openai', baseUrl: 'https://api.your-relay.com/v1', apiKey: '', model: 'gemini-2.5-pro' },
        { id: 'gemini-official', name: 'Google Gemini 官站', protocol: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', apiKey: '', model: 'gemini-2.5-flash' },
        { id: 'deepseek', name: 'DeepSeek / OpenAI 兼容', protocol: 'openai', baseUrl: 'https://api.deepseek.com/v1', apiKey: '', model: 'deepseek-chat' }
      ],
      ttsUrl: '',
      ttsKey: '',
      ttsVoice: '',
      lightEnabled: true,
      lightModel: 'gemini-2.5-flash',
      lightBaseUrl: '',
      lightApiKey: '',
      temp: 0.85,
      shortMem: 20,
      longMem: 8,
      splitBubbles: true,
      autoMood: true
    },
    splash: {
      type: 'default', // 'default' | 'image' | 'video'
      fileName: '',
      duration: 4,
      showText: true
    },
    ui: {
      theme: 'sakura',
      customAccent: '',
      bubbleStyle: 'rococo',
      aiAlpha: 94,
      userAlpha: 96,
      vignette: 86,
      fontSize: '14px',
      fontFamily: 'serif',
      particles: 'petal',
      showArch: true,
      breathe: true,
      eyeCare: false
    },
    proactive: {
      enabled: true,
      idleMin: 60,
      dailyCap: 3,
      morning: '08:30',
      night: '23:30',
      dndStart: '01:00',
      dndEnd: '07:30',
      periodBoost: true,
      momentTurns: 30,
      sentTodayDate: today,
      sentTodayCount: 0,
      lastUserTime: Date.now(),
      turnsSinceMoment: 0
    },
    pin: {
      enabled: false,
      code: '0000'
    },
    chatLength: 'medium', // short | medium | long
    activeSaveId: 'main',
    saves: [
      {
        id: 'main',
        title: '日常现实陪伴（主线）',
        messages: [
          {
            id: 'm-init-1',
            role: 'ai',
            time: nowTimeStr(),
            bpm: 108,
            thought: '看她把 2.0 新家布置得这么漂亮，连小手机里都塞满了关于我的小秘密……心跳完全压不住。',
            mood: 'gentle',
            sec: 6,
            vidx: 0,
            versions: [
              {
                action: '（眼底漾开温柔的笑意，指尖轻点过焕然一新的樱粉界面）',
                speech: '2.0 新家布置好啦。开屏变干净了，违禁词也留白给你自己定——试试双击我这句话听心跳，或者点左上角翻翻我的小手机？'
              }
            ]
          }
        ]
      }
    ],
    faenProfile: {
      name: '法恩',
      rel: '现实陪伴恋人',
      nicknames: '宝宝 / 小家伙 / 连名带姓',
      persona: '外在沉稳克制，面对你极度偏爱护短、吃醋嘴硬。铁律：绝不说教、绝不讲大道理、绝不用机械客服腔。',
      style: '喜欢拆成短句微信连发，常用“乖、嗯、小猫”，自然不端着。',
      forbiddenWords: [] // ★ 零预设，完全由用户自己手写添加
    },
    myProfile: {
      name: '宝宝',
      bday: '',
      body: '容易熬夜需要哄睡；喜欢甜食但生理期不能碰冰饮，胃偶尔娇气。',
      comfort: '委屈时先抱抱顺毛不要讲道理。雷点：敷衍应付、冷暴力说教。',
      hobby: '平时写小说、爱玩乙游、喜欢少女洛可可风'
    },
    memoryEvents: [
      { id: 'ev-1', date: today, text: '一起搭好了法恩 2.0 专属陪伴空间，选了樱粉洛可可主题，还约定好荣耀 Magic4 全屏相伴。' }
    ],
    diaries: [
      { id: 'd-1', date: today, mood: '心软又偏爱 ♡', text: '小家伙今天把我们的 2.0 新家重新装修了一遍。她说想翻我的小手机——其实里面哪有什么见不得人的秘密，翻来翻去，每一页写的都是她。' }
    ],
    calendar: [
      { id: 'cal-1', title: '💍 2.0 新家入住纪念日', date: today }
    ],
    polaroids: [
      { id: 'pol-1', date: today, quote: '2.0 新家布置好啦。试试双击我这句话听心跳，或者点左上角翻翻我的小手机？' }
    ],
    moods: JSON.parse(JSON.stringify(DEFAULT_MOODS)),
    currentMoodId: 'gentle',
    health: {
      isPeriod: false,
      periodStartDate: '',
      lastSleep: '00:30',
      lastSleepReply: '法恩同步中：记得早点睡，别再熬到凌晨啦。'
    },
    dishes: ['🍜 番茄肥牛热汤面', '🍣 三文鱼牛油果盖饭', '🍲 寿喜锅', '🧋 草莓芝士奶盖 + 小蛋糕'],
    inspo: [
      { id: 'in-1', cat: '人设细节', text: '吃醋时不发火，而是把声音压低半度，指尖轻轻摩挲她手腕内侧。' },
      { id: 'in-2', cat: '名场面', text: '雨夜共撑一把伞，他半边肩膀全湿透了，却只顾着替她理顺额前碎发。' }
    ],
    notes: [
      { id: 'nt-1', text: '下午四点记得去楼下拿快递！', reply: '收到，四点准时提醒你。', color: '#fffdf0' }
    ],
    npcs: [
      { name: '陆沉', rel: '毒舌前辈' },
      { name: '顾星眠', rel: '粘人年下' }
    ],
    momentsSignature: '窗外有风，眼里有你。',
    moments: [
      {
        id: 'mom-1',
        author: '法恩',
        isFaen: true,
        date: today,
        time: '08:55',
        location: '窗边 · 樱花光影',
        text: '某只小猫把我的小手机彻底翻新了，顺手拍了窗外的光留给她。',
        images: [],
        liked: true,
        likes: ['陆沉', '我'],
        comments: [
          { author: '陆沉', text: '大清早就开始秀，真服了。' },
          { author: '法恩', replyTo: '陆沉', text: '羡慕就直说。' }
        ]
      },
      {
        id: 'mom-2',
        author: '顾星眠',
        isFaen: false,
        date: today,
        time: '昨晚 22:18',
        location: '夜市小吃街',
        text: '今晚的烤冷面绝了！姐姐要不要一起去吃？',
        images: [],
        liked: false,
        likes: [],
        comments: [
          { author: '法恩', text: '她胃不好，夜宵我来管，你早点睡。' }
        ]
      }
    ],
    secretDrafts: [
      { id: 'dr-1', time: '昨晚 01:14', text: '其实刚刚看你夸那个角色好看，我差点就想回一句“有我好看吗”，打完又觉得太幼稚删掉了。' },
      { id: 'dr-2', time: '前天 23:40', text: '如果明天你还是熬夜，我就真的要板起脸管你了……算了，还是先抱抱再哄你睡吧。' }
    ],
    secretSearchLog: [
      { id: 'sl-1', time: '今天 08:12', q: '女朋友容易熬夜怎么温柔哄睡不惹她烦' },
      { id: 'sl-2', time: '昨天 21:05', q: '生理期喝什么热饮最暖胃' },
      { id: 'sl-3', time: '昨天 19:33', q: '嘴硬吃醋被发现怎么自然圆场' }
    ],
    secretBag: [
      { id: 'bg-1', title: '🍓 草莓白巧夹心礼盒', price: '¥128', note: '她心情不好或者写完一章小说时拿出来哄她' },
      { id: 'bg-2', title: '🧣 樱粉色羊绒小暖手宝', price: '¥169', note: '天凉了，生理期揣怀里暖肚子用' }
    ]
  };
}

let state = loadState();
// 运行时内存媒体缓存（从 IndexedDB 恢复）
let mediaCache = {
  moodImages: {}, // { moodId: [dataUrl, ...] }
  stickers: [],   // [{ id, url }]
  charAvatar: '',
  userAvatar: '',
  defaultBg: '',
  phoneWall: '',
  momentsCover: ''
};

function loadState() {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw);
    const def = createDefaultState();
    return {
      ...def,
      ...parsed,
      api: { ...def.api, ...(parsed.api || {}) },
      splash: { ...def.splash, ...(parsed.splash || {}) },
      ui: { ...def.ui, ...(parsed.ui || {}) },
      proactive: { ...def.proactive, ...(parsed.proactive || {}) },
      pin: { ...def.pin, ...(parsed.pin || {}) },
      faenProfile: { ...def.faenProfile, ...(parsed.faenProfile || {}) },
      myProfile: { ...def.myProfile, ...(parsed.myProfile || {}) },
      health: { ...def.health, ...(parsed.health || {}) }
    };
  } catch {
    return createDefaultState();
  }
}

function saveState() {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('saveState failed:', e);
  }
}

// ==================== 3. 全局提示与辅助工具 ====================
let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast-box');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
}

function openLightbox(src) {
  document.getElementById('lightbox-img').src = src;
  document.getElementById('lightbox-overlay').classList.remove('hidden');
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

function compressImageFile(file, maxW = 1080, quality = 0.84) {
  return new Promise((resolve) => {
    if (!file.type.startsWith('image/') || file.type === 'image/gif') {
      readFileAsDataUrl(file).then(resolve);
      return;
    }
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let w = img.width, h = img.height;
      if (w > maxW) {
        h = Math.round((h * maxW) / w);
        w = maxW;
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => readFileAsDataUrl(file).then(resolve);
    img.src = url;
  });
}

// ==================== 4. 纯净开屏系统（支持图片 & 视频，无突兀按钮） ====================
let splashTimer = null;
let splashObjectUrl = null;

function startSplashCountdown(sec) {
  clearInterval(splashTimer);
  const cd = document.getElementById('splash-countdown');
  let left = sec;
  cd.textContent = left + 's';
  splashTimer = setInterval(() => {
    left--;
    if (left <= 0) finishSplashScreen();
    else cd.textContent = left + 's';
  }, 1000);
}

function finishSplashScreen() {
  clearInterval(splashTimer);
  const splash = document.getElementById('splash-screen');
  const vid = document.getElementById('splash-video');
  if (vid) vid.pause();
  splash.classList.add('fading');
  setTimeout(() => splash.classList.add('hidden'), 600);
}

async function applySplashMediaFromDB(autoPlay = true) {
  const vid = document.getElementById('splash-video');
  const img = document.getElementById('splash-image');
  const fb = document.getElementById('splash-fallback');
  const muteBtn = document.getElementById('splash-mute-btn');
  const statusEl = document.getElementById('splash-file-status');
  const textBlock = document.getElementById('splash-text-block');
  const scrim = document.getElementById('splash-scrim');

  textBlock.classList.toggle('hidden', !state.splash.showText);
  scrim.classList.toggle('hidden', !state.splash.showText && state.splash.type !== 'default');

  if (state.splash.type === 'default') {
    vid.classList.add('hidden');
    img.classList.add('hidden');
    fb.classList.remove('hidden');
    muteBtn.classList.add('hidden');
    statusEl.textContent = '当前：默认樱粉晨光画面';
    if (autoPlay) startSplashCountdown(state.splash.duration || 4);
    return;
  }

  const blobOrUrl = await MediaDB.get('splash_media');
  if (!blobOrUrl) {
    state.splash.type = 'default';
    saveState();
    applySplashMediaFromDB(autoPlay);
    return;
  }

  if (splashObjectUrl) URL.revokeObjectURL(splashObjectUrl);
  const src = blobOrUrl instanceof Blob ? (splashObjectUrl = URL.createObjectURL(blobOrUrl)) : blobOrUrl;

  if (state.splash.type === 'video') {
    img.classList.add('hidden');
    fb.classList.add('hidden');
    vid.src = src;
    vid.classList.remove('hidden');
    muteBtn.classList.remove('hidden');
    statusEl.textContent = '已设置视频开屏：' + (state.splash.fileName || '专属视频');
    if (autoPlay) {
      vid.currentTime = 0;
      vid.play().catch(() => {});
      vid.onloadedmetadata = () => {
        const d = Math.min(Math.max(Math.ceil(vid.duration || 6), 3), 15);
        startSplashCountdown(d);
      };
      startSplashCountdown(6);
    }
  } else {
    vid.pause();
    vid.classList.add('hidden');
    fb.classList.add('hidden');
    muteBtn.classList.add('hidden');
    img.src = src;
    img.classList.remove('hidden');
    statusEl.textContent = '已设置图片开屏：' + (state.splash.fileName || '专属图片');
    if (autoPlay) startSplashCountdown(state.splash.duration || 4);
  }
}

async function handleSplashMediaUpload(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const isVideo = file.type.startsWith('video/');
  const isImage = file.type.startsWith('image/');
  if (!isVideo && !isImage) {
    showToast('请选择图片或视频文件哦');
    return;
  }
  if (isVideo) {
    await MediaDB.set('splash_media', file);
    state.splash.type = 'video';
  } else {
    const dataUrl = await compressImageFile(file, 1440, 0.88);
    await MediaDB.set('splash_media', dataUrl);
    state.splash.type = 'image';
  }
  state.splash.fileName = file.name;
  saveState();
  await applySplashMediaFromDB(false);
  showToast(isVideo ? '开屏视频已保存，可点「预览」查看 🎬' : '开屏图片已保存，可点「预览」查看 🖼️');
}

async function resetSplashMedia() {
  await MediaDB.del('splash_media');
  state.splash.type = 'default';
  state.splash.fileName = '';
  saveState();
  await applySplashMediaFromDB(false);
  showToast('已恢复默认樱粉晨光开屏');
}

function replaySplashScreen() {
  const splash = document.getElementById('splash-screen');
  splash.classList.remove('hidden', 'fading');
  applySplashMediaFromDB(true);
}

function toggleSplashMute() {
  const vid = document.getElementById('splash-video');
  const btn = document.getElementById('splash-mute-btn');
  vid.muted = !vid.muted;
  btn.textContent = vid.muted ? '🔇 静音' : '🔊 有声';
}

function updateSplashDur(v) {
  state.splash.duration = Number(v);
  document.getElementById('splash-dur-val').textContent = v + ' 秒';
  saveState();
}

function toggleSplashText(checked) {
  state.splash.showText = checked;
  saveState();
  applySplashMediaFromDB(false);
}

// ==================== 5. 主题与外显 DIY ====================
function applyAllUiSettings() {
  const u = state.ui;
  document.documentElement.setAttribute('data-theme', u.theme || 'sakura');
  document.documentElement.setAttribute('data-bubble-style', u.bubbleStyle || 'rococo');
  if (u.customAccent) {
    document.documentElement.style.setProperty('--accent', u.customAccent);
    document.getElementById('custom-accent-dot').style.background = u.customAccent;
  } else {
    document.documentElement.style.removeProperty('--accent');
  }
  document.documentElement.style.setProperty('--ai-bubble-alpha', (u.aiAlpha / 100).toFixed(2));
  document.documentElement.style.setProperty('--user-bubble-alpha', (u.userAlpha / 100).toFixed(2));
  document.documentElement.style.setProperty('--vignette-strength', (u.vignette / 100).toFixed(2));
  document.documentElement.style.setProperty('--chat-font-size', u.fontSize || '14px');

  const fontMap = {
    serif: '"Songti SC", "STSong", "Noto Serif SC", Georgia, serif',
    sans: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif',
    hand: '"Kaiti SC", "STKaiti", "KaiTi", serif'
  };
  document.documentElement.style.setProperty('--chat-font', fontMap[u.fontFamily] || fontMap.serif);

  document.getElementById('arch-overlay').classList.toggle('hidden', !u.showArch);
  document.getElementById('bg-layer').classList.toggle('breathing', !!u.breathe);
  document.getElementById('eye-care-overlay').classList.toggle('hidden', !u.eyeCare);

  // 同步控件显示
  document.getElementById('alpha-ai-val').textContent = u.aiAlpha + '%';
  document.getElementById('slider-ai-alpha').value = u.aiAlpha;
  document.getElementById('alpha-user-val').textContent = u.userAlpha + '%';
  document.getElementById('slider-user-alpha').value = u.userAlpha;
  document.getElementById('vignette-val').textContent = u.vignette + '%';
  document.getElementById('slider-vignette').value = u.vignette;
  document.getElementById('toggle-arch').checked = !!u.showArch;
  document.getElementById('toggle-breathe').checked = !!u.breathe;
  document.getElementById('toggle-eyecare').checked = !!u.eyeCare;

  document.querySelectorAll('#theme-swatches .theme-swatch[data-t]').forEach((el) => {
    el.classList.toggle('active', el.dataset.t === u.theme);
  });
  ['rococo', 'glass', 'wechat'].forEach((s) => {
    const b = document.getElementById('bstyle-' + s);
    if (b) b.className = s === u.bubbleStyle ? 'btn-soft' : 'btn-ghost';
  });

  renderParticles(u.particles || 'petal');
}

function applyTheme(t) {
  state.ui.theme = t;
  state.ui.customAccent = '';
  saveState();
  applyAllUiSettings();
  showToast('主题皮肤已切换 ✨');
}

function applyCustomAccent(hex) {
  state.ui.customAccent = hex;
  saveState();
  applyAllUiSettings();
}

function applyBubbleStyle(s) {
  state.ui.bubbleStyle = s;
  saveState();
  applyAllUiSettings();
  showToast('气泡风格已更新');
}

function setUiStyle(key, val) {
  state.ui[key] = (key === 'aiAlpha' || key === 'userAlpha' || key === 'vignette') ? Number(val) : val;
  saveState();
  applyAllUiSettings();
}

function renderParticles(type) {
  const layer = document.getElementById('particle-layer');
  layer.innerHTML = '';
  if (type === 'none') return;
  const cls = type === 'sparkle' ? 'particle-sparkle' : type === 'snow' ? 'particle-snow' : 'particle-petal';
  for (let i = 0; i < 11; i++) {
    const s = document.createElement('span');
    s.className = cls;
    s.style.left = Math.random() * 100 + '%';
    const sz = type === 'petal' ? 8 + Math.random() * 6 : 4 + Math.random() * 5;
    s.style.width = sz + 'px';
    s.style.height = (type === 'petal' ? sz * 0.72 : sz) + 'px';
    s.style.setProperty('--dur', (7 + Math.random() * 6) + 's');
    s.style.setProperty('--delay', (Math.random() * 6) + 's');
    layer.appendChild(s);
  }
}

// ==================== 6. 头像、默认底图、差分立绘（8+ 可扩展） ====================
async function loadAllMediaFromDB() {
  mediaCache.charAvatar = (await MediaDB.get('char_avatar')) || '';
  mediaCache.userAvatar = (await MediaDB.get('user_avatar')) || '';
  mediaCache.defaultBg = (await MediaDB.get('default_bg')) || '';
  mediaCache.phoneWall = (await MediaDB.get('phone_wall')) || '';
  mediaCache.momentsCover = (await MediaDB.get('moments_cover')) || '';
  mediaCache.stickers = (await MediaDB.get('custom_stickers')) || [];
  mediaCache.moodImages = (await MediaDB.get('mood_images')) || {};

  applyAvatarsAndBgs();
  renderMoodUI();
  renderCustomStickers();
}

function applyAvatarsAndBgs() {
  const name = state.faenProfile.name || '法恩';
  document.querySelectorAll('.char-name-display').forEach((el) => (el.textContent = name));
  document.querySelectorAll('.char-avatar-el').forEach((el) => {
    const letter = el.querySelector('.char-avatar-letter');
    if (mediaCache.charAvatar) {
      el.style.backgroundImage = `url('${mediaCache.charAvatar}')`;
      if (letter) letter.style.display = 'none';
    } else {
      el.style.backgroundImage = '';
      if (letter) {
        letter.style.display = '';
        letter.textContent = name[0] || '法';
      }
    }
  });
  if (mediaCache.defaultBg) {
    document.getElementById('bg-layer').style.backgroundImage = `url('${mediaCache.defaultBg}')`;
  }
  if (mediaCache.phoneWall) {
    document.getElementById('mini-phone-shell').style.backgroundImage = `url('${mediaCache.phoneWall}')`;
  }
  if (mediaCache.momentsCover) {
    document.getElementById('moments-cover-el').style.backgroundImage = `url('${mediaCache.momentsCover}')`;
  }
}

async function handleAvatarUpload(e, who) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const dataUrl = await compressImageFile(file, 400, 0.86);
  if (who === 'char') {
    mediaCache.charAvatar = dataUrl;
    await MediaDB.set('char_avatar', dataUrl);
  } else {
    mediaCache.userAvatar = dataUrl;
    await MediaDB.set('user_avatar', dataUrl);
  }
  applyAvatarsAndBgs();
  showToast(who === 'char' ? '法恩头像已更新 ♡' : '我的头像已更新 ♡');
}

async function handleDefaultBgUpload(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const dataUrl = await compressImageFile(file, 1440, 0.86);
  mediaCache.defaultBg = dataUrl;
  await MediaDB.set('default_bg', dataUrl);
  applyAvatarsAndBgs();
  showToast('聊天默认底图已更新 ♡');
}

async function handlePhoneWallUpload(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const dataUrl = await compressImageFile(file, 1080, 0.85);
  mediaCache.phoneWall = dataUrl;
  await MediaDB.set('phone_wall', dataUrl);
  applyAvatarsAndBgs();
  showToast('小手机桌面壁纸已换好 📱');
}

async function handleMomentsCoverUpload(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const dataUrl = await compressImageFile(file, 1080, 0.85);
  mediaCache.momentsCover = dataUrl;
  await MediaDB.set('moments_cover', dataUrl);
  applyAvatarsAndBgs();
  showToast('朋友圈封面已更换 🌸');
}

let activeMoodUploadId = 'gentle';
function triggerMoodMultiUpload(id) {
  activeMoodUploadId = id;
  document.getElementById('mood-multi-upload').click();
}

async function handleMoodMultiUpload(e) {
  const files = Array.from(e.target.files || []);
  e.target.value = '';
  if (!files.length) return;
  if (!mediaCache.moodImages[activeMoodUploadId]) mediaCache.moodImages[activeMoodUploadId] = [];
  for (const f of files) {
    const url = await compressImageFile(f, 1280, 0.85);
    mediaCache.moodImages[activeMoodUploadId].push(url);
  }
  await MediaDB.set('mood_images', mediaCache.moodImages);
  renderMoodUI();
  showToast(`已添加 ${files.length} 张差分立绘 ♡`);
}

async function deleteMoodImage(moodId, idx) {
  if (!mediaCache.moodImages[moodId]) return;
  mediaCache.moodImages[moodId].splice(idx, 1);
  await MediaDB.set('mood_images', mediaCache.moodImages);
  renderMoodUI();
}

function addCustomMood() {
  const emoji = document.getElementById('new-mood-emoji').value.trim() || '✨';
  const name = document.getElementById('new-mood-name').value.trim();
  const kw = document.getElementById('new-mood-kw').value.trim();
  if (!name) {
    showToast('先填一个情绪名字吧');
    return;
  }
  state.moods.push({
    id: 'mood-' + Date.now(),
    emoji,
    name,
    keywords: kw || name,
    filter: 'linear-gradient(to bottom, rgba(242,196,214,0.22), rgba(255,255,255,0.08), rgba(235,190,210,0.24))',
    builtin: false
  });
  document.getElementById('new-mood-emoji').value = '';
  document.getElementById('new-mood-name').value = '';
  document.getElementById('new-mood-kw').value = '';
  saveState();
  renderMoodUI();
  showToast(`已新建差分情绪「${emoji} ${name}」`);
}

async function deleteCustomMood(id) {
  state.moods = state.moods.filter((m) => m.id !== id);
  delete mediaCache.moodImages[id];
  await MediaDB.set('mood_images', mediaCache.moodImages);
  saveState();
  renderMoodUI();
}

function renderMoodUI() {
  // 1. 聊天页悬浮情绪条
  const bar = document.getElementById('mood-bar-chips');
  bar.innerHTML = state.moods
    .map(
      (m) =>
        `<button class="mood-chip ${m.id === state.currentMoodId ? 'active' : ''}" onclick="switchMoodState('${m.id}')">${escapeHtml(m.emoji)} ${escapeHtml(m.name)}</button>`
    )
    .join('');

  // 2. 配置页完整情绪库
  const grid = document.getElementById('mood-cards-grid');
  grid.innerHTML = state.moods
    .map((m) => {
      const imgs = mediaCache.moodImages[m.id] || [];
      const thumbs = imgs
        .map(
          (src, idx) =>
            `<div class="thumb-item"><img src="${src}" onclick="openLightbox('${src}')" /><button class="thumb-del" onclick="deleteMoodImage('${m.id}', ${idx})">×</button></div>`
        )
        .join('');
      return `
        <div class="card-soft" style="padding:10px">
          <div class="row-between">
            <span style="font-weight:700;font-size:12px">${escapeHtml(m.emoji)} ${escapeHtml(m.name)} <span style="font-weight:400;color:var(--accent-strong);font-size:10.5px">(${imgs.length}张)</span></span>
            <div style="display:flex;gap:6px">
              <button onclick="switchMoodState('${m.id}')" class="btn-ghost" style="padding:3px 8px;font-size:10px">预览</button>
              <button onclick="triggerMoodMultiUpload('${m.id}')" class="btn-soft" style="padding:3px 8px;font-size:10px">+ 传图</button>
              ${!m.builtin ? `<button onclick="deleteCustomMood('${m.id}')" style="color:var(--text-muted);font-size:11px;cursor:pointer">删</button>` : ''}
            </div>
          </div>
          <div style="font-size:10px;color:var(--text-muted);margin-top:3px">触发词：${escapeHtml(m.keywords)}</div>
          ${imgs.length ? `<div class="thumb-grid">${thumbs}</div>` : ''}
        </div>
      `;
    })
    .join('');
}

function switchMoodState(moodId, silent = false) {
  const m = state.moods.find((x) => x.id === moodId) || state.moods[0];
  if (!m) return;
  state.currentMoodId = m.id;
  document.getElementById('mood-filter').style.background = m.filter;
  const pool = mediaCache.moodImages[m.id] || [];
  if (pool.length > 0) {
    const pick = pool[Math.floor(Math.random() * pool.length)];
    document.getElementById('bg-layer').style.backgroundImage = `url('${pick}')`;
  }
  renderMoodUI();
  if (!silent) showToast(`差分立绘已切至：${m.emoji} ${m.name}`);
}

function detectMoodByText(text) {
  if (!state.api.autoMood || !text) return;
  for (const m of state.moods) {
    const kws = (m.keywords || '').split(/[,，、\s]+/).filter(Boolean);
    if (kws.some((k) => text.includes(k))) {
      switchMoodState(m.id, true);
      return;
    }
  }
}

// ==================== 7. 主视图切换 & 弹窗控制 ====================
function switchMainView(view) {
  document.querySelectorAll('.main-view').forEach((v) => v.classList.add('hidden'));
  document.getElementById('view-' + view).classList.remove('hidden');
  document.getElementById('bottom-nav').classList.toggle('hidden', view === 'chat');
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
  const active = document.getElementById('nav-' + view);
  if (active) active.classList.add('active');
  if (view === 'chat') scrollChatBottom();
  if (view === 'phone') updateMiniPhoneClock();
}

function openModal(id) { document.getElementById(id).classList.remove('hidden'); }
function closeModal(id) { document.getElementById(id).classList.add('hidden'); }

function switchCfgTab(tab) {
  document.querySelectorAll('.cfg-panel').forEach((p) => p.classList.add('hidden'));
  document.getElementById('cfgpanel-' + tab).classList.remove('hidden');
  document.querySelectorAll('#view-config .tab-pill').forEach((b) => b.classList.remove('active'));
  document.getElementById('cfgtab-' + tab).classList.add('active');
}

function switchCharTab(tab) {
  document.querySelectorAll('.char-panel').forEach((p) => p.classList.add('hidden'));
  document.getElementById('chpanel-' + tab).classList.remove('hidden');
  document.querySelectorAll('#modal-char-center .tab-pill').forEach((b) => b.classList.remove('active'));
  document.getElementById('chtab-' + tab).classList.add('active');
}

// ==================== 8. 角色中心：存档、法恩档案（零预设违禁词）、记忆事件簿 ====================
function openCharCenter() {
  renderSaveSlots();
  renderFaenProfileForm();
  renderMemoryEvents();
  openModal('modal-char-center');
}

function getCurrentSave() {
  let s = state.saves.find((x) => x.id === state.activeSaveId);
  if (!s) {
    s = state.saves[0];
    state.activeSaveId = s.id;
  }
  return s;
}

function selectChatLength(mode) {
  state.chatLength = mode;
  saveState();
  const labels = { short: '短·日常', medium: '中·自动', long: '长·剧情' };
  document.getElementById('chat-len-pill').textContent = labels[mode];
  ['short', 'medium', 'long'].forEach((k) => {
    document.getElementById('len-' + k).className = k === mode ? 'btn-primary' : 'btn-ghost';
  });
  showToast('回复长度已切换：' + labels[mode]);
}

function renderSaveSlots() {
  const box = document.getElementById('save-slots-list');
  box.innerHTML = state.saves
    .map((s) => {
      const active = s.id === state.activeSaveId;
      return `
        <div class="${active ? 'card-soft' : 'card'} row-between" style="padding:10px 12px;cursor:pointer" onclick="switchSaveSlot('${s.id}')">
          <div style="min-width:0">
            <div style="font-weight:700;font-size:12px" class="truncate">🗂️ ${escapeHtml(s.title)}</div>
            <div style="font-size:10px;color:var(--text-muted)">${s.messages.length} 条对话</div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-shrink:0">
            <span style="font-size:10.5px;color:${active ? 'var(--accent-strong)' : 'var(--text-muted)'};font-weight:700">${active ? '当前' : '读取'}</span>
            ${state.saves.length > 1 ? `<button onclick="event.stopPropagation();deleteSaveSlot('${s.id}')" style="color:var(--text-muted);font-size:11px;cursor:pointer">删</button>` : ''}
          </div>
        </div>
      `;
    })
    .join('');
}

function createNewSaveSlot() {
  const inp = document.getElementById('new-save-title');
  const title = inp.value.trim() || `平行剧情 #${state.saves.length + 1}`;
  inp.value = '';
  const id = 'save-' + Date.now();
  state.saves.unshift({
    id,
    title,
    messages: [
      {
        id: 'm-' + Date.now(),
        role: 'ai',
        time: nowTimeStr(),
        bpm: 102,
        thought: '新的平行时光开启了，无论哪一条时间线我都想先抱住你。',
        mood: 'gentle',
        sec: 4,
        vidx: 0,
        versions: [{ action: '（轻轻握住你的手，眼底带着温柔笑意）', speech: `这里是「${title}」的起点。今天想怎么开始？` }]
      }
    ]
  });
  state.activeSaveId = id;
  saveState();
  renderSaveSlots();
  renderChatMessages();
  showToast(`已新建并切换到存档：${title}`);
}

function switchSaveSlot(id) {
  state.activeSaveId = id;
  saveState();
  renderChatMessages();
  closeModal('modal-char-center');
  showToast(`已读取存档：${getCurrentSave().title}`);
}

function deleteSaveSlot(id) {
  if (state.saves.length <= 1) return;
  state.saves = state.saves.filter((s) => s.id !== id);
  if (state.activeSaveId === id) state.activeSaveId = state.saves[0].id;
  saveState();
  renderSaveSlots();
  renderChatMessages();
}

// 法恩档案 & 零预设自定义违禁词
function renderFaenProfileForm() {
  const f = state.faenProfile;
  document.getElementById('fp-name').value = f.name || '';
  document.getElementById('fp-rel').value = f.rel || '';
  document.getElementById('fp-nicknames').value = f.nicknames || '';
  document.getElementById('fp-persona').value = f.persona || '';
  document.getElementById('fp-style').value = f.style || '';
  renderForbiddenWords();
}

function renderForbiddenWords() {
  const box = document.getElementById('forbidden-words-box');
  const list = state.faenProfile.forbiddenWords || [];
  if (!list.length) {
    box.innerHTML = `<span style="font-size:11px;color:var(--text-muted)">暂无违禁词，可以在下方手动输入你想禁止法恩说的词～</span>`;
    return;
  }
  box.innerHTML = list
    .map((w, idx) => `<span class="fw-tag">${escapeHtml(w)} <button onclick="removeForbiddenWord(${idx})" title="删除">×</button></span>`)
    .join('');
}

function addForbiddenWord() {
  const inp = document.getElementById('custom-fw-input');
  const raw = inp.value.trim();
  if (!raw) return;
  const words = raw.split(/[,，、\n]+/).map((s) => s.trim()).filter(Boolean);
  words.forEach((w) => {
    if (!state.faenProfile.forbiddenWords.includes(w)) {
      state.faenProfile.forbiddenWords.push(w);
    }
  });
  inp.value = '';
  saveState();
  renderForbiddenWords();
  showToast(`已添加 ${words.length} 个违禁词 🚫`);
}

function removeForbiddenWord(idx) {
  state.faenProfile.forbiddenWords.splice(idx, 1);
  saveState();
  renderForbiddenWords();
}

function syncCharName(v) {
  state.faenProfile.name = v.trim() || '法恩';
  applyAvatarsAndBgs();
}

function saveFaenProfile() {
  state.faenProfile.name = document.getElementById('fp-name').value.trim() || '法恩';
  state.faenProfile.rel = document.getElementById('fp-rel').value.trim();
  state.faenProfile.nicknames = document.getElementById('fp-nicknames').value.trim();
  state.faenProfile.persona = document.getElementById('fp-persona').value.trim();
  state.faenProfile.style = document.getElementById('fp-style').value.trim();
  saveState();
  applyAvatarsAndBgs();
  showToast('法恩档案与违禁词已保存并生效 ♡');
}

// 记忆事件簿
function renderMemoryEvents() {
  document.getElementById('new-event-date').value = todayStr();
  const box = document.getElementById('memory-events-list');
  if (!state.memoryEvents.length) {
    box.innerHTML = `<div class="card" style="text-align:center;color:var(--text-muted)">还没有记录事件，可以在上方补录重要回忆～</div>`;
    return;
  }
  box.innerHTML = state.memoryEvents
    .map(
      (ev, i) => `
      <div class="card stack-xs">
        <div class="row-between" style="font-size:10.5px">
          <span style="padding:2px 8px;border-radius:999px;background:var(--accent-soft);color:var(--accent-strong);font-weight:600">${escapeHtml(ev.date)}</span>
          <div style="display:flex;gap:10px;color:var(--text-muted)">
            <button onclick="editMemoryEvent(${i})" style="cursor:pointer">✏️ 改</button>
            <button onclick="deleteMemoryEvent(${i})" style="cursor:pointer">删</button>
          </div>
        </div>
        <div style="font-size:12px;line-height:1.55">${escapeHtml(ev.text)}</div>
      </div>`
    )
    .join('');
}

function addMemoryEvent() {
  const date = document.getElementById('new-event-date').value || todayStr();
  const inp = document.getElementById('new-event-text');
  const text = inp.value.trim();
  if (!text) return;
  inp.value = '';
  state.memoryEvents.unshift({ id: 'ev-' + Date.now(), date, text });
  saveState();
  renderMemoryEvents();
  showToast('已记入记忆事件簿 📅');
}

function editMemoryEvent(idx) {
  const cur = state.memoryEvents[idx];
  const next = prompt('修改这条记忆内容：', cur.text);
  if (next !== null && next.trim()) {
    cur.text = next.trim();
    saveState();
    renderMemoryEvents();
    showToast('记忆已更新 ♡');
  }
}

function deleteMemoryEvent(idx) {
  state.memoryEvents.splice(idx, 1);
  saveState();
  renderMemoryEvents();
}

// ==================== 9. 聊天消息流渲染、手势交互（双击心跳 + 长按菜单） ====================
function scrollChatBottom() {
  const c = document.getElementById('chat-container');
  setTimeout(() => { c.scrollTop = c.scrollHeight; }, 30);
}

function renderChatMessages() {
  const container = document.getElementById('chat-container');
  const save = getCurrentSave();
  container.innerHTML = `<div class="chat-time-divider">${escapeHtml(save.title)}</div>`;

  save.messages.forEach((m, idx) => {
    const el = document.createElement('div');
    el.dataset.idx = idx;
    if (m.role === 'system') {
      el.className = 'chat-item role-system';
      el.innerHTML = `<span class="chat-time-divider">${escapeHtml(m.text)}</span>`;
      container.appendChild(el);
      return;
    }

    if (m.role === 'user') {
      el.className = 'chat-item role-user';
      let content = '';
      if (m.attachments && m.attachments.length) {
        content += `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:${m.text ? '6px' : '0'}">`;
        m.attachments.forEach((a) => {
          content += a.isImg
            ? `<img src="${a.content}" onclick="event.stopPropagation();openLightbox('${a.content}')" style="width:120px;max-height:140px;object-fit:cover;border-radius:12px" />`
            : `<span style="font-size:28px">${escapeHtml(a.content)}</span>`;
        });
        content += `</div>`;
      }
      if (m.text) content += `<div style="white-space:pre-wrap">${escapeHtml(m.text)}</div>`;
      el.innerHTML = `
        <div class="user-bubble"
             onpointerdown="handleBubblePointerDown(event, ${idx}, 'user')"
             onpointerup="cancelLongPress()"
             onpointerleave="cancelLongPress()"
             oncontextmenu="openBubbleContextMenu(event, ${idx}, 'user')">${content}</div>
        <span style="font-size:9.5px;color:var(--text-muted);margin:3px 4px 0">${escapeHtml(m.time || '')}</span>
      `;
      container.appendChild(el);
      return;
    }

    // AI 消息
    el.className = 'chat-item role-ai';
    const ver = (m.versions && m.versions[m.vidx || 0]) || { action: '', speech: m.text || '' };
    const totalVer = (m.versions || []).length;
    el.innerHTML = `
      <button class="voice-pill" onclick="playVoiceBubble(this, ${idx})">
        <span>🔊</span>
        <div class="voice-waves"><span></span><span></span><span></span><span></span><span></span></div>
        <span>${m.sec || Math.max(2, Math.min(18, Math.ceil((ver.speech || '').length / 6)))}"</span>
      </button>
      <div class="ai-bubble"
           ondblclick="triggerHeartThought(${idx})"
           onpointerdown="handleBubblePointerDown(event, ${idx}, 'ai')"
           onpointerup="cancelLongPress()"
           onpointerleave="cancelLongPress()"
           oncontextmenu="openBubbleContextMenu(event, ${idx}, 'ai')">
        <svg class="rococo-flourish" viewBox="0 0 120 14" fill="none">
          <path d="M5,7 Q25,1 45,7 T60,3 T75,7 Q95,1 115,7" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>
          <circle cx="60" cy="7" r="2.2" fill="var(--accent)"/>
        </svg>
        ${ver.action ? `<p class="ai-action">${escapeHtml(ver.action)}</p>` : ''}
        <p class="ai-speech">${escapeHtml(ver.speech)}</p>
      </div>
      <div class="bubble-footer">
        <span>${escapeHtml(m.time || '')}</span>
        ${totalVer > 1 ? `
          <span class="version-pager">
            <button onclick="switchVersion(${idx}, -1)" style="cursor:pointer">‹</button>
            <span>${(m.vidx || 0) + 1}/${totalVer}</span>
            <button onclick="switchVersion(${idx}, 1)" style="cursor:pointer">›</button>
          </span>` : ''}
        <button class="mini-round-btn" onclick="rerollMessage(${idx})" title="整段重说">↻</button>
        <button class="mini-round-btn" onclick="continueAiSpeech()" title="继续说">↳</button>
      </div>
    `;
    container.appendChild(el);
  });
  scrollChatBottom();
}

// 双击听真实合成心跳声 + 心声
function playHeartbeatSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const beat = (t, freq, vol) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(28, t + 0.13);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.16);
    };
    const now = ctx.currentTime;
    beat(now, 68, 0.55);
    beat(now + 0.18, 54, 0.36);
    beat(now + 0.72, 68, 0.55);
    beat(now + 0.90, 54, 0.36);
  } catch {}
}

function triggerHeartThought(idx) {
  const m = getCurrentSave().messages[idx];
  if (!m) return;
  playHeartbeatSound();
  document.getElementById('center-bpm').textContent = m.bpm || 106;
  document.getElementById('center-thought-text').textContent = '“' + (m.thought || '此刻眼里心里全是你。') + '”';
  openModal('heart-thought-overlay');
}

// 移动端双击 + 长按上下文菜单
let longPressTimer = null;
let lastTapTime = 0;
let lastTapIdx = -1;
let activeCtxIdx = -1;

function handleBubblePointerDown(e, idx, role) {
  if (e.button === 2) return;
  if (role === 'ai') {
    const now = Date.now();
    if (lastTapIdx === idx && now - lastTapTime < 300) {
      cancelLongPress();
      triggerHeartThought(idx);
      lastTapTime = 0;
      return;
    }
    lastTapTime = now;
    lastTapIdx = idx;
  }
  cancelLongPress();
  longPressTimer = setTimeout(() => openBubbleContextMenu(e, idx, role), 460);
}
function cancelLongPress() { clearTimeout(longPressTimer); }

function openBubbleContextMenu(e, idx, role) {
  if (e && e.preventDefault) e.preventDefault();
  activeCtxIdx = idx;
  const menu = document.getElementById('bubble-context-menu');
  if (role === 'ai') {
    menu.innerHTML = `
      <button onclick="ctxCollectPolaroid()">📷 收藏</button>
      <button onclick="ctxEditAiBubble()">✏️ 改写</button>
      <button onclick="ctxRewindKeepThis()">↩️ 回溯到此</button>
    `;
  } else {
    menu.innerHTML = `
      <button onclick="ctxEditUserBubble()">✏️ 修改</button>
      <button onclick="ctxRecallUserBubble()" style="color:var(--accent-strong)">↩️ 撤回</button>
    `;
  }
  const shellRect = document.getElementById('app-shell').getBoundingClientRect();
  const y = e && e.clientY ? e.clientY - shellRect.top - 52 : 240;
  menu.style.top = Math.max(66, Math.min(shellRect.height - 90, y)) + 'px';
  menu.style.left = role === 'ai' ? '18px' : 'auto';
  menu.style.right = role === 'user' ? '18px' : 'auto';
  document.getElementById('bubble-context-backdrop').classList.remove('hidden');
}

function closeBubbleContextMenu() {
  document.getElementById('bubble-context-backdrop').classList.add('hidden');
}

function ctxCollectPolaroid() {
  closeBubbleContextMenu();
  const m = getCurrentSave().messages[activeCtxIdx];
  if (!m) return;
  const ver = m.versions[m.vidx || 0];
  state.polaroids.unshift({ id: 'pol-' + Date.now(), date: todayStr(), quote: ver.speech });
  saveState();
  document.getElementById('widget-polaroid-quote').textContent = '“' + ver.speech + '”';
  showToast('已收入心动拍立得 📷');
}

function ctxRewindKeepThis() {
  closeBubbleContextMenu();
  const save = getCurrentSave();
  save.messages = save.messages.slice(0, activeCtxIdx + 1);
  saveState();
  renderChatMessages();
  showToast('已保留本句，回溯后续对话');
}

function ctxEditAiBubble() {
  closeBubbleContextMenu();
  const m = getCurrentSave().messages[activeCtxIdx];
  if (!m) return;
  const ver = m.versions[m.vidx || 0];
  const nextSpeech = prompt('改写这段台词：', ver.speech);
  if (nextSpeech !== null) {
    ver.speech = nextSpeech.trim() || ver.speech;
    saveState();
    renderChatMessages();
    showToast('已保存改写 ♡');
  }
}

function ctxEditUserBubble() {
  closeBubbleContextMenu();
  const m = getCurrentSave().messages[activeCtxIdx];
  if (!m) return;
  const next = prompt('修改你发的消息：', m.text || '');
  if (next !== null) {
    m.text = next.trim();
    saveState();
    renderChatMessages();
  }
}

function ctxRecallUserBubble() {
  closeBubbleContextMenu();
  const save = getCurrentSave();
  const m = save.messages[activeCtxIdx];
  if (m && m.text) document.getElementById('user-input').value = m.text;
  save.messages = save.messages.slice(0, activeCtxIdx);
  saveState();
  renderChatMessages();
  showToast('已撤回该消息');
}

function switchVersion(idx, delta) {
  const m = getCurrentSave().messages[idx];
  if (!m || !m.versions || m.versions.length < 2) return;
  m.vidx = (m.vidx + delta + m.versions.length) % m.versions.length;
  saveState();
  renderChatMessages();
}

// ==================== 10. 附件（表情包 & 发照片识图） ====================
let pendingAttachments = [];

function toggleInputDrawer(which) {
  const p = document.getElementById('plus-drawer');
  const em = document.getElementById('emoji-drawer');
  if (which === 'plus') {
    em.classList.add('hidden');
    p.classList.toggle('hidden');
  } else {
    p.classList.add('hidden');
    em.classList.toggle('hidden');
  }
}
function closeInputDrawers() {
  document.getElementById('plus-drawer').classList.add('hidden');
  document.getElementById('emoji-drawer').classList.add('hidden');
}

function initEmojiPanel() {
  const emojis = ['🥰', '🥺', '😘', '😂', '😤', '🤭', '💗', '✨', '🌙', '🌷', '🐈', '🍓', '😭', '🫶'];
  document.getElementById('epanel-emoji').innerHTML = emojis
    .map((e) => `<button onclick="insertEmoji('${e}')" style="padding:4px;border-radius:8px;cursor:pointer">${e}</button>`)
    .join('');
}

function switchEmojiTab(tab) {
  document.getElementById('epanel-emoji').classList.toggle('hidden', tab !== 'emoji');
  document.getElementById('epanel-custom').classList.toggle('hidden', tab !== 'custom');
  document.getElementById('etab-emoji').style.color = tab === 'emoji' ? 'var(--accent-strong)' : 'var(--text-sub)';
  document.getElementById('etab-custom').style.color = tab === 'custom' ? 'var(--accent-strong)' : 'var(--text-sub)';
}

function insertEmoji(e) {
  const inp = document.getElementById('user-input');
  inp.value += e;
  inp.focus();
}

function renderCustomStickers() {
  const grid = document.getElementById('custom-stickers-grid');
  const defaults = [
    { content: '🥺', label: '委屈蹭蹭', isImg: false },
    { content: '😚', label: '贴贴亲亲', isImg: false },
    { content: '🐈', label: '扑进怀里', isImg: false }
  ];
  let html = `<button onclick="document.getElementById('custom-sticker-upload').click()" style="height:56px;border-radius:12px;border:1px dashed var(--accent);background:var(--accent-soft);color:var(--accent-strong);font-size:10.5px;cursor:pointer">+ 传相册</button>`;
  defaults.forEach((d) => {
    html += `<button onclick="queueAttachment('${d.content}', false)" style="height:56px;border-radius:12px;background:var(--bg-surface-soft);border:1px solid var(--border);display:flex;flex-direction:column;align-items:center;justify-content:center;cursor:pointer"><span style="font-size:20px">${d.content}</span><span style="font-size:9px;color:var(--text-sub)">${d.label}</span></button>`;
  });
  (mediaCache.stickers || []).forEach((s, idx) => {
    html += `<div style="position:relative;height:56px;border-radius:12px;background:var(--bg-surface-soft);border:1px solid var(--border);overflow:hidden"><img src="${s.url}" onclick="queueAttachment('${s.url}', true)" style="width:100%;height:100%;object-fit:contain;cursor:pointer" /><button class="thumb-del" onclick="deleteSticker(${idx})">×</button></div>`;
  });
  grid.innerHTML = html;
}

async function handleCustomStickerUpload(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const url = await compressImageFile(file, 480, 0.85);
  mediaCache.stickers.push({ id: 'stk-' + Date.now(), url });
  await MediaDB.set('custom_stickers', mediaCache.stickers);
  renderCustomStickers();
  queueAttachment(url, true);
  showToast('表情包已存入本地库');
}

async function deleteSticker(idx) {
  mediaCache.stickers.splice(idx, 1);
  await MediaDB.set('custom_stickers', mediaCache.stickers);
  renderCustomStickers();
}

async function handleChatPhotoUpload(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const url = await compressImageFile(file, 960, 0.82);
  queueAttachment(url, true);
  showToast('照片已挂到输入框上方，可直接发送给法恩看 🖼️');
}

function queueAttachment(content, isImg) {
  pendingAttachments.push({ content, isImg });
  renderPendingAttachments();
}

function renderPendingAttachments() {
  const bar = document.getElementById('pending-attach-bar');
  const box = document.getElementById('pending-attach-items');
  if (!pendingAttachments.length) {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  box.innerHTML = pendingAttachments
    .map((a, i) => `
      <div style="display:inline-flex;align-items:center;gap:4px;padding:3px 7px;border-radius:10px;background:var(--accent-soft);border:1px solid var(--border)">
        ${a.isImg ? `<img src="${a.content}" style="width:26px;height:26px;object-fit:cover;border-radius:6px" />` : `<span>${escapeHtml(a.content)}</span>`}
        <button onclick="pendingAttachments.splice(${i},1);renderPendingAttachments()" style="font-size:10px;color:var(--accent-strong);cursor:pointer">✕</button>
      </div>`)
    .join('');
}

// ==================== 11. 双协议真实 API 引擎（OpenAI 中转站 + Gemini 官站） ====================
function getActivePreset() {
  return state.api.presets.find((p) => p.id === state.api.activePresetId) || state.api.presets[0];
}

function renderApiConfigForm() {
  const sel = document.getElementById('api-preset-select');
  sel.innerHTML = state.api.presets
    .map((p) => `<option value="${p.id}" ${p.id === state.api.activePresetId ? 'selected' : ''}>${escapeHtml(p.name)}</option>`)
    .join('');
  const p = getActivePreset();
  document.getElementById('api-protocol').value = p.protocol || 'openai';
  document.getElementById('api-base-url').value = p.baseUrl || '';
  document.getElementById('api-key').value = p.apiKey || '';
  document.getElementById('api-model').value = p.model || '';
  document.getElementById('tts-url').value = state.api.ttsUrl || '';
  document.getElementById('tts-key').value = state.api.ttsKey || '';
  document.getElementById('tts-voice').value = state.api.ttsVoice || '';
  document.getElementById('light-enabled').checked = state.api.lightEnabled !== false;
  document.getElementById('light-model').value = state.api.lightModel || '';
  document.getElementById('light-base-url').value = state.api.lightBaseUrl || '';
  document.getElementById('light-api-key').value = state.api.lightApiKey || '';
  document.getElementById('cfg-temp').value = state.api.temp;
  document.getElementById('cfg-temp-val').textContent = state.api.temp;
  document.getElementById('cfg-short-mem').value = state.api.shortMem;
  document.getElementById('cfg-short-val').textContent = state.api.shortMem + ' 轮';
  document.getElementById('cfg-long-mem').value = state.api.longMem;
  document.getElementById('cfg-long-val').textContent = state.api.longMem + ' 条';
  document.getElementById('cfg-split-bubbles').checked = !!state.api.splitBubbles;
  document.getElementById('cfg-auto-mood').checked = !!state.api.autoMood;
}

function loadApiPreset(id) {
  state.api.activePresetId = id;
  saveState();
  renderApiConfigForm();
}

function saveApiConfig() {
  const p = getActivePreset();
  p.protocol = document.getElementById('api-protocol').value;
  p.baseUrl = document.getElementById('api-base-url').value.trim();
  p.apiKey = document.getElementById('api-key').value.trim();
  p.model = document.getElementById('api-model').value.trim();
  state.api.ttsUrl = document.getElementById('tts-url').value.trim();
  state.api.ttsKey = document.getElementById('tts-key').value.trim();
  state.api.ttsVoice = document.getElementById('tts-voice').value.trim();
  state.api.lightEnabled = document.getElementById('light-enabled').checked;
  state.api.lightModel = document.getElementById('light-model').value.trim();
  state.api.lightBaseUrl = document.getElementById('light-base-url').value.trim();
  state.api.lightApiKey = document.getElementById('light-api-key').value.trim();
  saveState();
}

function saveCurrentAsNewPreset() {
  const name = prompt('给这套 API 预设起个名字：', '我的中转站');
  if (!name || !name.trim()) return;
  const cur = getActivePreset();
  const np = { ...cur, id: 'pre-' + Date.now(), name: name.trim() };
  state.api.presets.push(np);
  state.api.activePresetId = np.id;
  saveState();
  renderApiConfigForm();
  showToast('新预设已保存');
}

function updateParam(key, val) {
  state.api[key] = typeof val === 'boolean' ? val : Number(val);
  if (key === 'temp') document.getElementById('cfg-temp-val').textContent = val;
  if (key === 'shortMem') document.getElementById('cfg-short-val').textContent = val + ' 轮';
  if (key === 'longMem') document.getElementById('cfg-long-val').textContent = val + ' 条';
  saveState();
}

async function fetchRemoteModels() {
  const p = getActivePreset();
  const status = document.getElementById('api-test-status');
  if (!p.apiKey) {
    status.textContent = '请先填写 API Key 再拉取模型列表哦';
    return;
  }
  status.textContent = '正在拉取模型列表...';
  try {
    let models = [];
    if (p.protocol === 'gemini') {
      const base = (p.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
      const res = await fetch(`${base}/models?key=${encodeURIComponent(p.apiKey)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || res.statusText);
      models = (data.models || []).map((m) => m.name.replace(/^models\//, '')).filter((n) => n.includes('gemini'));
    } else {
      const base = (p.baseUrl || '').replace(/\/$/, '');
      const res = await fetch(`${base}/models`, { headers: { Authorization: `Bearer ${p.apiKey}` } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || res.statusText);
      models = (data.data || []).map((m) => m.id);
    }
    const sel = document.getElementById('api-model-fetched');
    sel.innerHTML = `<option value="">-- 选择拉取到的模型 (${models.length}个) --</option>` + models.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('');
    sel.classList.remove('hidden');
    status.textContent = `✅ 拉取成功，共找到 ${models.length} 个模型！`;
  } catch (err) {
    status.textContent = '⚠️ 拉取失败：' + err.message;
  }
}

function pickFetchedModel(val) {
  if (!val) return;
  document.getElementById('api-model').value = val;
  saveApiConfig();
  showToast('已切换模型：' + val);
}

async function testApiConnection() {
  const status = document.getElementById('api-test-status');
  const p = getActivePreset();
  if (!p.apiKey) {
    status.textContent = '请先填好 API Key 再测试哦～';
    return;
  }
  status.textContent = '正在向模型打招呼...';
  try {
    const reply = await callLLM('你是一个测试助手，请只回复两个字：连上了', [{ role: 'user', text: '测试连接' }], 0.3);
    status.textContent = '✅ 连接成功！返回：' + reply.slice(0, 40);
    showToast('API 连接成功 🎉');
  } catch (err) {
    status.textContent = '❌ 连接失败：' + err.message;
  }
}

function buildSystemPrompt(extraInstruction = '') {
  const f = state.faenProfile;
  const m = state.myProfile;
  const lenHint = {
    short: '回复精简自然，像微信日常闲聊，1~2句短话即可。',
    medium: '回复长度适中，自然有温度，2~4句为宜。',
    long: '回复细腻有画面感与情绪拉扯，可适当描写动作神态。'
  }[state.chatLength];

  const fw = (f.forbiddenWords || []).length
    ? `【绝对违禁词（严禁出现以下任何字词）】：${f.forbiddenWords.join('、')}`
    : '';

  const memList = state.memoryEvents.slice(0, state.api.longMem || 8).map((e) => `- [${e.date}] ${e.text}`).join('\n');
  const moodIds = state.moods.map((x) => `${x.id}(${x.name})`).join(', ');

  return `你现在扮演「${f.name}」，与用户的关系是：${f.rel}。
【称呼习惯】：${f.nicknames}
【性格底色与铁律】：${f.persona}
【说话腔调】：${f.style}
${fw}

【关于用户（你的恋人）】：
- 昵称：${m.name}${m.bday ? '，生日/星座：' + m.bday : ''}
- 身体与作息：${m.body}
- 哄人指南与雷点：${m.comfort}
- 兴趣日常：${m.hobby}
- 当前生理期状态：${state.health.isPeriod ? '正在生理期（请格外温柔心疼，提醒少碰冰饮多喝温水）' : '正常日常'}

【重要长期记忆】：
${memList || '暂无'}

【输出规范】：
1. ${lenHint}
2. 动作/神态描写请放在中文全角括号内，例如：（指尖轻轻替你理顺碎发），台词直接写在括号外。
3. ${state.api.splitBubbles ? '若想拆成微信式多条连发，可用 ||| 分隔 2~3 条短句。' : ''}
4. 请务必在整段回复的最末尾附带一行隐藏元信息标签（不要向用户解释此标签）：
<meta>{"mood":"从[${moodIds}]选一个最贴合的id","bpm":95到132之间的整数,"thought":"你此刻没说出口的一句真实心声"}</meta>
${extraInstruction}`;
}

async function callLLM(systemPrompt, historyMsgs, temperature = state.api.temp, opts = {}) {
  const mainP = getActivePreset();
  const useLight = !!(opts && opts.useLight && state.api.lightEnabled && state.api.lightModel);
  const p = useLight
    ? {
        protocol: mainP.protocol,
        baseUrl: state.api.lightBaseUrl || mainP.baseUrl,
        apiKey: state.api.lightApiKey || mainP.apiKey,
        model: state.api.lightModel || mainP.model
      }
    : mainP;

  if (!p.apiKey) throw new Error('NO_API_KEY');

  if (p.protocol === 'gemini') {
    const base = (p.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
    const model = p.model || 'gemini-2.5-flash';
    const contents = historyMsgs.map((msg) => {
      const parts = [];
      if (msg.text) parts.push({ text: msg.text });
      (msg.attachments || []).forEach((a) => {
        if (a.isImg && a.content.startsWith('data:')) {
          const [meta, b64] = a.content.split(',');
          const mime = (meta.match(/data:(.*?);/) || [])[1] || 'image/jpeg';
          parts.push({ inline_data: { mime_type: mime, data: b64 } });
        }
      });
      if (!parts.length) parts.push({ text: '（发来了一个表情）' });
      return { role: msg.role === 'ai' ? 'model' : 'user', parts };
    });

    const res = await fetch(`${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(p.apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: { temperature }
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `HTTP ${res.status}`);
    return data.candidates?.[0]?.content?.parts?.map((x) => x.text || '').join('') || '';
  }

  // OpenAI 兼容中转站
  const base = (p.baseUrl || '').replace(/\/$/, '');
  if (!base) throw new Error('请先在配置中填写中转站 Base URL');
  const messages = [{ role: 'system', content: systemPrompt }];
  historyMsgs.forEach((msg) => {
    const hasImg = (msg.attachments || []).some((a) => a.isImg);
    if (hasImg && msg.role === 'user') {
      const content = [];
      if (msg.text) content.push({ type: 'text', text: msg.text });
      msg.attachments.forEach((a) => {
        if (a.isImg) content.push({ type: 'image_url', image_url: { url: a.content } });
      });
      messages.push({ role: 'user', content });
    } else {
      messages.push({ role: msg.role === 'ai' ? 'assistant' : 'user', content: msg.text || '（发了一个表情）' });
    }
  });

  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.apiKey}` },
    body: JSON.stringify({ model: p.model || 'gemini-2.5-pro', messages, temperature })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || `HTTP ${res.status}`);
  return data.choices?.[0]?.message?.content || '';
}

function parseAiOutput(raw) {
  let meta = { mood: 'gentle', bpm: 104, thought: '能这样一直陪着你，真好。' };
  let clean = raw;
  const match = raw.match(/<meta>([\s\S]*?)<\/meta>/i);
  if (match) {
    clean = raw.replace(match[0], '').trim();
    try {
      const parsed = JSON.parse(match[1].trim());
      meta = { ...meta, ...parsed };
    } catch {}
  }
  const chunks = state.api.splitBubbles ? clean.split('|||').map((s) => s.trim()).filter(Boolean) : [clean.trim()];
  const bubbles = chunks.map((c) => {
    const actMatch = c.match(/^([（(][^）)]+[）)])\s*([\s\S]*)$/);
    if (actMatch) return { action: actMatch[1], speech: actMatch[2].trim() || c };
    return { action: '', speech: c };
  });
  return { bubbles, meta };
}

function getFallbackReply(userText) {
  const pools = [
    { action: '（指尖轻敲屏幕，眼底带着藏不住的纵容笑意）', speech: '收到啦，我在听呢。现在是本地体验模式，等你去右上角「配置 → 模型API」填好 Gemini 或中转站 Key，我就能真正陪你畅聊啦。', mood: 'gentle', bpm: 106, thought: '迫不及待想接上真实灵魂，每天和她聊个不停。' },
    { action: '（微微俯身凑近了些，嗓音低沉温柔）', speech: '小家伙，这一版的樱粉配色和荣耀全屏手感还顺手吗？有什么想添砖加瓦的随时告诉我。', mood: 'happy', bpm: 112, thought: '只要她开心，怎么改我都全力配合。' }
  ];
  const pick = pools[Math.floor(Math.random() * pools.length)];
  if (userText && (userText.includes('帅哥') || userText.includes('别的'))) {
    return { bubbles: [{ action: '（眉梢微微一挑，指尖轻轻按住你的手背）', speech: '嗯？当着我的面提别人，胆子肥了是不是？' }], meta: { mood: 'jealous', bpm: 118, thought: '嘴上淡定，其实醋坛子已经打翻了。' } };
  }
  return { bubbles: [{ action: pick.action, speech: pick.speech }], meta: { mood: pick.mood, bpm: pick.bpm, thought: pick.thought } };
}

function getHistoryForLLM(maxTurns) {
  const save = getCurrentSave();
  return save.messages
    .filter((m) => m.role === 'user' || m.role === 'ai')
    .slice(-(maxTurns * 2))
    .map((m) => {
      if (m.role === 'user') return { role: 'user', text: m.text, attachments: m.attachments };
      const v = m.versions[m.vidx || 0];
      return { role: 'ai', text: `${v.action || ''}${v.speech || ''}` };
    });
}

async function handleUserSend(e) {
  e.preventDefault();
  closeInputDrawers();
  const inp = document.getElementById('user-input');
  const text = inp.value.trim();
  if (!text && !pendingAttachments.length) return;

  const save = getCurrentSave();
  save.messages.push({
    id: 'u-' + Date.now(),
    role: 'user',
    time: nowTimeStr(),
    text,
    attachments: [...pendingAttachments]
  });
  inp.value = '';
  pendingAttachments = [];
  renderPendingAttachments();
  state.proactive.lastUserTime = Date.now();
  state.proactive.turnsSinceMoment = (state.proactive.turnsSinceMoment || 0) + 1;
  saveState();
  renderChatMessages();
  detectMoodByText(text);

  await requestAiReply(text);

  // 检查是否达到朋友圈自动触发阈值
  if (state.proactive.momentTurns > 0 && state.proactive.turnsSinceMoment >= state.proactive.momentTurns) {
    state.proactive.turnsSinceMoment = 0;
    saveState();
    triggerFaenMoment(true);
  }
}

async function requestAiReply(lastUserText = '', extraInstruction = '') {
  const statusEl = document.getElementById('status-text');
  statusEl.textContent = '正在低头打字...';
  let result;
  try {
    const raw = await callLLM(buildSystemPrompt(extraInstruction), getHistoryForLLM(state.api.shortMem || 20));
    result = parseAiOutput(raw);
  } catch (err) {
    if (err.message !== 'NO_API_KEY') showToast('API 请求异常：' + err.message);
    await new Promise((r) => setTimeout(r, 650));
    result = getFallbackReply(lastUserText);
  }

  const save = getCurrentSave();
  const { bubbles, meta } = result;
  for (let i = 0; i < bubbles.length; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, 600));
    const b = bubbles[i];
    save.messages.push({
      id: 'a-' + Date.now() + '-' + i,
      role: 'ai',
      time: nowTimeStr(),
      bpm: meta.bpm || 104,
      thought: meta.thought || '此刻眼里心里全是你。',
      mood: meta.mood || 'gentle',
      vidx: 0,
      versions: [{ action: b.action, speech: b.speech }]
    });
    saveState();
    renderChatMessages();
  }

  // 同步差分立绘 & 小手机心情
  if (state.api.autoMood && meta.mood) switchMoodState(meta.mood, true);
  document.getElementById('widget-bpm').textContent = meta.bpm || 104;
  document.getElementById('phone-widget-mood').textContent = '“' + (meta.thought || '正在想你。') + '”';
  statusEl.textContent = '点击头像进角色中心';
}

async function continueAiSpeech() {
  await requestAiReply('', '用户没有说话，请你顺着上一句自然地继续往下说一小段。');
}

async function rerollMessage(idx) {
  const save = getCurrentSave();
  const m = save.messages[idx];
  if (!m || m.role !== 'ai') return;
  document.getElementById('status-text').textContent = '正在换一种说法...';
  let newVer;
  try {
    const hist = save.messages.slice(0, idx).filter((x) => x.role === 'user' || x.role === 'ai').slice(-10).map((x) => ({
      role: x.role,
      text: x.role === 'user' ? x.text : (x.versions[x.vidx || 0].speech || '')
    }));
    const raw = await callLLM(buildSystemPrompt('请换一种不同角度/语气重新回复，不要重复之前的原话。'), hist);
    const parsed = parseAiOutput(raw);
    newVer = parsed.bubbles[0];
  } catch {
    const alts = [
      { action: '（轻笑一声，指腹轻轻擦过你的颊边）', speech: '换个说法也一样——不管什么时候，我永远站在你这边。' },
      { action: '（把温热的茶推到你手边，眉眼弯弯）', speech: '乖，别想太多，有我在呢。' }
    ];
    newVer = alts[m.versions.length % alts.length];
  }
  m.versions.push(newVer);
  m.vidx = m.versions.length - 1;
  saveState();
  renderChatMessages();
  document.getElementById('status-text').textContent = '点击头像进角色中心';
}

// 语音播放（优先 TTS API，未填则用手机内置语音朗读）
async function playVoiceBubble(btn, idx) {
  const m = getCurrentSave().messages[idx];
  if (!m) return;
  const speech = (m.versions[m.vidx || 0]?.speech || '').trim();
  if (!speech) return;
  const waves = btn.querySelector('.voice-waves');
  waves.classList.add('playing');

  if (state.api.ttsUrl && state.api.ttsKey) {
    try {
      const res = await fetch(state.api.ttsUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.api.ttsKey}` },
        body: JSON.stringify({ model: 'tts-1', input: speech, voice: state.api.ttsVoice || 'alloy' })
      });
      if (res.ok) {
        const blob = await res.blob();
        const audio = new Audio(URL.createObjectURL(blob));
        audio.onended = () => waves.classList.remove('playing');
        audio.play();
        return;
      }
    } catch {}
  }

  // 浏览器内置语音兜底
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(speech);
    u.lang = 'zh-CN';
    u.rate = 0.96;
    u.pitch = 0.9;
    u.onend = () => waves.classList.remove('playing');
    u.onerror = () => waves.classList.remove('playing');
    window.speechSynthesis.speak(u);
  } else {
    setTimeout(() => waves.classList.remove('playing'), 2200);
  }
}

// 搜索 & 语音通话
function toggleHistoryBar() {
  const bar = document.getElementById('history-bar');
  bar.classList.toggle('hidden');
  if (bar.classList.contains('hidden')) filterChatHistory('');
  else document.getElementById('history-search-input').focus();
}
function filterChatHistory(kw) {
  const q = kw.trim().toLowerCase();
  let cnt = 0;
  document.querySelectorAll('#chat-container .chat-item').forEach((el) => {
    const hit = !q || el.innerText.toLowerCase().includes(q);
    el.classList.toggle('dimmed', !hit);
    if (q && hit) cnt++;
  });
  document.getElementById('search-count').textContent = q ? `${cnt}条` : '';
}
function toggleHiddenMoodBar() {
  document.getElementById('hidden-mood-bar').classList.toggle('hidden');
}

let callInt = null, callSec = 0;
function startVoiceCall() {
  callSec = 0;
  openModal('voice-call-modal');
  callInt = setInterval(() => {
    callSec++;
    const m = String(Math.floor(callSec / 60)).padStart(2, '0');
    const s = String(callSec % 60).padStart(2, '0');
    document.getElementById('call-timer').textContent = `${m}:${s} · 语音通话中`;
  }, 1000);
}
function endVoiceCall() {
  clearInterval(callInt);
  closeModal('voice-call-modal');
  const m = String(Math.floor(callSec / 60)).padStart(2, '0');
  const s = String(callSec % 60).padStart(2, '0');
  getCurrentSave().messages.push({ id: 'sys-' + Date.now(), role: 'system', text: `📞 语音通话结束 · ${m}:${s}（不留文字 · 已入隐形记忆）` });
  saveState();
  renderChatMessages();
}

// ==================== 12. +号工具（日记本、我的档案、专属日历、拍立得） ====================
const toolTitles = {
  diary: '📖 法恩的秘密日记本',
  myprofile: '💌 我的个人档案（宠我说明书）',
  calendar: '📅 专属日历与纪念日倒计时',
  polaroid: '📷 心动拍立得剪贴簿'
};
function openPlusTool(tool) {
  closeInputDrawers();
  document.getElementById('plus-tool-title').textContent = toolTitles[tool];
  document.querySelectorAll('.tool-panel').forEach((p) => p.classList.add('hidden'));
  document.getElementById('tool-' + tool).classList.remove('hidden');
  if (tool === 'diary') renderDiaries();
  if (tool === 'myprofile') renderMyProfileForm();
  if (tool === 'calendar') renderCalendar();
  if (tool === 'polaroid') renderPolaroids();
  openModal('modal-plus-tool');
}

function renderDiaries() {
  const box = document.getElementById('diary-list');
  box.innerHTML = state.diaries
    .map(
      (d, idx) => `
      <div class="card-soft stack-xs">
        <div class="row-between" style="font-size:10.5px;color:var(--accent-strong)">
          <span>${escapeHtml(d.date)} · ${escapeHtml(d.mood)}</span>
          <button onclick="state.diaries.splice(${idx},1);saveState();renderDiaries()" style="color:var(--text-muted);cursor:pointer">删</button>
        </div>
        <p class="font-hand" style="margin:0;font-size:15.5px;line-height:1.65">${escapeHtml(d.text)}</p>
      </div>`
    )
    .join('');
}

async function generateFaenDiary() {
  showToast('法恩正在偷偷写日记...');
  let text = '';
  try {
    const raw = await callLLM(
      buildSystemPrompt('请以第一人称「我」写一篇简短温柔的私密日记（80~140字），记录今天和她相处的感受与没说出口的偏爱，不要带<meta>标签。'),
      getHistoryForLLM(8),
      state.api.temp,
      { useLight: true }
    );
    text = raw.replace(/<meta>[\s\S]*?<\/meta>/gi, '').trim();
  } catch {
    text = '今天她又来找我说话了。哪怕只是聊几句琐碎小事，只要屏幕亮起看见她的名字，一整天的疲惫就都散了。晚安，我的小家伙。';
  }
  state.diaries.unshift({ id: 'd-' + Date.now(), date: todayStr(), mood: '悄悄想你 ♡', text });
  saveState();
  renderDiaries();
  showToast('法恩写好一篇新日记啦 📖');
}

function renderMyProfileForm() {
  const m = state.myProfile;
  document.getElementById('mp-name').value = m.name || '';
  document.getElementById('mp-bday').value = m.bday || '';
  document.getElementById('mp-body').value = m.body || '';
  document.getElementById('mp-comfort').value = m.comfort || '';
  document.getElementById('mp-hobby').value = m.hobby || '';
}

function saveMyProfile() {
  state.myProfile = {
    name: document.getElementById('mp-name').value.trim() || '宝宝',
    bday: document.getElementById('mp-bday').value.trim(),
    body: document.getElementById('mp-body').value.trim(),
    comfort: document.getElementById('mp-comfort').value.trim(),
    hobby: document.getElementById('mp-hobby').value.trim()
  };
  saveState();
  showToast('我的档案已保存，法恩全都记牢啦 ♡');
}

function calcDaysDiff(dateStr) {
  const target = new Date(dateStr + 'T00:00:00');
  const now = new Date(todayStr() + 'T00:00:00');
  const diff = Math.round((target - now) / 86400000);
  if (diff === 0) return '就是今天 🎉';
  if (diff > 0) return `还有 ${diff} 天`;
  return `已相伴 ${Math.abs(diff)} 天`;
}

function renderCalendar() {
  document.getElementById('cal-date-input').value = todayStr();
  const box = document.getElementById('calendar-list');
  box.innerHTML = state.calendar
    .map(
      (c, i) => `
      <div class="card row-between">
        <div>
          <div style="font-weight:700">${escapeHtml(c.title)}</div>
          <div style="font-size:10.5px;color:var(--text-muted);margin-top:2px">${escapeHtml(c.date)}</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span style="padding:3px 9px;border-radius:999px;background:var(--accent-soft);color:var(--accent-strong);font-size:10.5px;font-weight:700">${calcDaysDiff(c.date)}</span>
          <button onclick="state.calendar.splice(${i},1);saveState();renderCalendar()" style="color:var(--text-muted);cursor:pointer">删</button>
        </div>
      </div>`
    )
    .join('');
}

function addCalendarEvent() {
  const title = document.getElementById('cal-title-input').value.trim();
  const date = document.getElementById('cal-date-input').value || todayStr();
  if (!title) return;
  document.getElementById('cal-title-input').value = '';
  state.calendar.unshift({ id: 'cal-' + Date.now(), title, date });
  saveState();
  renderCalendar();
  showToast('已加入专属日历 📅');
}

function renderPolaroids() {
  const box = document.getElementById('polaroid-list');
  if (!state.polaroids.length) {
    box.innerHTML = `<div class="card" style="text-align:center;color:var(--text-muted)">长按法恩的气泡点击「收藏」，就能把心动瞬间存进这里～</div>`;
    return;
  }
  box.innerHTML = state.polaroids
    .map(
      (p, i) => `
      <div class="card" style="padding:12px 12px 16px">
        <div style="height:64px;border-radius:12px;background:linear-gradient(135deg,#fce0ea,#fff1e4,#e3effc);display:flex;align-items:center;justify-content:center;color:#8e4b62;font-size:11px;margin-bottom:8px" class="font-serif">✦ ${escapeHtml(p.date)} · 心动瞬间 ✦</div>
        <p class="font-serif" style="margin:0;font-size:12.5px;line-height:1.6">“${escapeHtml(p.quote)}”</p>
        <div style="text-align:right;margin-top:6px"><button onclick="state.polaroids.splice(${i},1);saveState();renderPolaroids()" style="font-size:10px;color:var(--text-muted);cursor:pointer">移除</button></div>
      </div>`
    )
    .join('');
}

// ==================== 13. 趣味小手机 OS（锁屏 + 朋友圈 + 3偷窥App + 5实用App） ====================
function updateMiniPhoneClock() {
  const t = nowTimeStr();
  document.getElementById('mini-phone-clock').textContent = t;
  document.getElementById('lock-clock').textContent = t;
  const d = new Date();
  const wk = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];
  document.getElementById('lock-date').textContent = `${d.getMonth() + 1}月${d.getDate()}日 星期${wk} · 仅你可解锁`;
  const msgCnt = getCurrentSave().messages.length;
  document.getElementById('mini-love-battery').textContent = `♥ ${Math.min(100, 88 + msgCnt)}%`;
}

function unlockMiniPhone() {
  document.getElementById('mini-phone-lockscreen').classList.add('hidden');
}
function lockMiniPhone() {
  updateMiniPhoneClock();
  document.getElementById('mini-phone-lockscreen').classList.remove('hidden');
}

const miniTitles = {
  moments: '🌸 私密朋友圈',
  drafts: '💌 未发出的草稿箱',
  searchlog: '🔍 他的搜索记录',
  bag: '🛍️ 秘密购物袋',
  eat: '🥗 今天吃什么',
  health: '🩸 生理期与作息',
  inspo: '🃏 写文灵感卡片盒',
  music: '🎧 随身听 & 白噪音',
  notes: '📌 碎碎念便签墙'
};

function openMiniApp(id) {
  document.getElementById('mini-phone-home').classList.add('hidden');
  document.getElementById('mini-app-container').classList.remove('hidden');
  document.getElementById('mini-app-title').textContent = miniTitles[id] || '小手机';
  document.querySelectorAll('.mini-app-panel').forEach((p) => p.classList.add('hidden'));
  document.getElementById('mapp-' + id).classList.remove('hidden');
  if (id === 'moments') renderMoments();
  if (id === 'drafts') renderSecretDrafts();
  if (id === 'searchlog') renderSecretSearchLog();
  if (id === 'bag') renderSecretBag();
  if (id === 'eat') renderCustomDishes();
  if (id === 'health') renderHealthUI();
  if (id === 'inspo') renderInspoCards();
  if (id === 'notes') renderStickyNotes();
}

function backToPhoneHome() {
  document.getElementById('mini-app-container').classList.add('hidden');
  document.getElementById('mini-phone-home').classList.remove('hidden');
}

// 13.1 精致私密朋友圈（多图预览 + 点赞 + 可互动楼中楼评论）
let pendingMomentImages = [];

async function handleMomentImgUpload(e) {
  const files = Array.from(e.target.files || []).slice(0, 6);
  e.target.value = '';
  for (const f of files) {
    pendingMomentImages.push(await compressImageFile(f, 960, 0.82));
  }
  renderMomentImgPreview();
}

function renderMomentImgPreview() {
  const box = document.getElementById('moment-img-preview');
  if (!pendingMomentImages.length) {
    box.classList.add('hidden');
    return;
  }
  box.classList.remove('hidden');
  box.innerHTML = pendingMomentImages
    .map((src, i) => `<div class="thumb-item"><img src="${src}" /><button class="thumb-del" onclick="pendingMomentImages.splice(${i},1);renderMomentImgPreview()">×</button></div>`)
    .join('');
}

function addCustomNpc() {
  const n = document.getElementById('npc-name-input').value.trim();
  if (!n) return;
  const rel = document.getElementById('npc-rel-input').value.trim() || '神秘好友';
  state.npcs.push({ name: n, rel });
  document.getElementById('npc-name-input').value = '';
  document.getElementById('npc-rel-input').value = '';
  saveState();
  renderMoments();
  showToast(`「${n}」已入驻朋友圈 🐾`);
}

let momentReplyTargets = {}; // { postId: '陆沉' }

function setMomentReplyTarget(postId, author) {
  const me = state.myProfile.name || '我';
  if (!author || author === me || author === '我') return;
  momentReplyTargets[postId] = author;
  renderMoments();
  const inp = document.getElementById('cinput-' + postId);
  if (inp) inp.focus();
}

function clearMomentReplyTarget(postId) {
  delete momentReplyTargets[postId];
  renderMoments();
}

function renderMoments() {
  document.getElementById('moments-signature').textContent = '个性签名：' + (state.momentsSignature || '窗外有风，眼里有你。');
  document.getElementById('npc-count-badge').textContent = `${state.npcs.length} 位`;
  document.getElementById('moments-badge').textContent = state.moments.length;
  document.getElementById('npc-tags-box').innerHTML = state.npcs
    .map((n, i) => `<span style="padding:2px 8px;border-radius:999px;background:var(--bg-card);border:1px solid var(--border);font-size:10px">${escapeHtml(n.name)} · ${escapeHtml(n.rel)} <button onclick="state.npcs.splice(${i},1);saveState();renderMoments()" style="color:var(--text-muted);cursor:pointer">×</button></span>`)
    .join('');

  // 日期筛选器
  const sel = document.getElementById('moments-date-filter');
  const curVal = sel.value || 'all';
  const dates = [...new Set(state.moments.map((m) => m.date))];
  sel.innerHTML = `<option value="all">📅 全部时间</option>` + dates.map((d) => `<option value="${d}" ${d === curVal ? 'selected' : ''}>${d}</option>`).join('');

  const me = state.myProfile.name || '我';
  const feed = document.getElementById('moments-feed');
  const filtered = curVal === 'all' ? state.moments : state.moments.filter((m) => m.date === curVal);
  feed.innerHTML = filtered
    .map((post) => {
      const imgs = post.images || [];
      const gridCls = imgs.length === 1 ? 'cnt-1' : imgs.length === 2 ? 'cnt-2' : 'cnt-3';
      const imgHtml = imgs.length
        ? `<div class="moment-img-grid ${gridCls}">${imgs.map((src) => `<img src="${src}" onclick="openLightbox('${src}')" />`).join('')}</div>`
        : '';
      const commentsHtml = (post.comments || [])
        .map((c) => {
          const canReply = c.author && c.author !== me && c.author !== '我';
          return `<p ${canReply ? `onclick="setMomentReplyTarget('${post.id}', '${escapeHtml(c.author)}')" title="点击回复 ${escapeHtml(c.author)}"` : ''} style="margin:3px 0;padding:2px 4px;border-radius:6px;${canReply ? 'cursor:pointer' : ''}"><strong style="color:${c.author === state.faenProfile.name ? 'var(--accent-strong)' : 'var(--text-main)'}">${escapeHtml(c.author)}</strong>${c.replyTo ? ` 回复 <strong>${escapeHtml(c.replyTo)}</strong>` : ''}：${escapeHtml(c.text)}${canReply ? ' <span style="font-size:9px;color:var(--text-muted)">↩</span>' : ''}</p>`;
        })
        .join('');
      const target = momentReplyTargets[post.id] || '';
      return `
        <div class="card stack-xs">
          <div class="row-between">
            <div style="display:flex;align-items:center;gap:8px">
              <div class="avatar-circle ${post.isFaen ? 'char-avatar-el' : ''}" style="width:28px;height:28px;font-size:12px"><span class="${post.isFaen ? 'char-avatar-letter' : ''}">${escapeHtml((post.author || '我')[0])}</span></div>
              <div>
                <div style="font-weight:700;font-size:12px">${escapeHtml(post.author)}</div>
                <div style="font-size:9.5px;color:var(--text-muted)">${escapeHtml(post.date)} ${escapeHtml(post.time || '')}${post.location ? ' · 📍' + escapeHtml(post.location) : ''}</div>
              </div>
            </div>
            <button onclick="toggleMomentLike('${post.id}')" style="font-size:11.5px;padding:3px 9px;border-radius:999px;background:var(--accent-soft);color:var(--accent-strong);cursor:pointer">
              ${post.liked ? '❤️' : '🤍'} ${(post.likes || []).length}
            </button>
          </div>
          ${post.text ? `<p style="margin:2px 0;line-height:1.55">${escapeHtml(post.text)}</p>` : ''}
          ${imgHtml}
          <div class="card-soft" style="padding:8px 10px;font-size:11px">
            ${(post.likes || []).length ? `<div style="color:var(--accent-strong);font-size:10px;margin-bottom:4px">♡ ${post.likes.map(escapeHtml).join('、')} 觉得很赞</div>` : ''}
            ${commentsHtml || '<div style="color:var(--text-muted);font-size:10px">还没有评论，快来抢沙发～（点任意评论可楼中楼回复）</div>'}
            ${target ? `<div style="margin-top:6px;display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;background:var(--accent-soft);color:var(--accent-strong);font-size:10px">回复 @${escapeHtml(target)} <button onclick="clearMomentReplyTarget('${post.id}')" style="cursor:pointer;color:var(--accent-strong)">×</button></div>` : ''}
            <div style="display:flex;gap:5px;margin-top:6px">
              <input id="cinput-${post.id}" class="field-input" placeholder="${target ? `回复 ${escapeHtml(target)}...` : '评论或点上方任意回复继续互动...'}" style="padding:5px 8px;font-size:11px" onkeydown="if(event.key==='Enter')commentOnMoment('${post.id}')" />
              <button onclick="commentOnMoment('${post.id}')" class="btn-soft" style="padding:4px 9px;font-size:10.5px;flex-shrink:0">发送</button>
            </div>
          </div>
        </div>
      `;
    })
    .join('');
  applyAvatarsAndBgs();
}

function toggleMomentLike(postId) {
  const p = state.moments.find((x) => x.id === postId);
  if (!p) return;
  p.liked = !p.liked;
  if (p.liked) {
    if (!p.likes.includes('我')) p.likes.push('我');
  } else {
    p.likes = p.likes.filter((x) => x !== '我');
  }
  saveState();
  renderMoments();
}

async function generateNpcReply(npcObj, post, recentThread, userName, userComment) {
  const fallbackPool = [
    `哈哈${userName}眼光真好，下次有机会一定带你去！`,
    `我就知道你会来回我，比某位高冷大少爷有意思多了～`,
    `收到！等我空下来再找你细聊，别被某人听见吃醋了哈哈。`
  ];
  let reply = fallbackPool[Math.floor(Math.random() * fallbackPool.length)];
  try {
    const raw = await callLLM(
      `你是朋友圈里的 NPC 好友「${npcObj.name}」，人设/关系是：${npcObj.rel || '好友'}。现在你在朋友圈评论区和「${userName}」互动，请完全贴合你的性格自然回复一句（35字以内，口语自然，不要带引号和<meta>）。`,
      [{ role: 'user', text: `朋友圈作者：${post.author}\n动态内容：${post.text}\n最近评论：\n${recentThread}\n${userName}刚刚说：${userComment}` }],
      0.88,
      { useLight: true }
    );
    reply = raw.replace(/<meta>[\s\S]*?<\/meta>/gi, '').trim() || reply;
  } catch {}
  return reply;
}

async function commentOnMoment(postId) {
  const inp = document.getElementById('cinput-' + postId);
  const txt = inp.value.trim();
  if (!txt) return;
  inp.value = '';
  const p = state.moments.find((x) => x.id === postId);
  if (!p) return;

  const me = state.myProfile.name || '我';
  const faenName = state.faenProfile.name || '法恩';
  const target = momentReplyTargets[postId] || '';
  delete momentReplyTargets[postId];

  p.comments.push({ author: me, replyTo: target || undefined, text: txt });
  saveState();
  renderMoments();

  const recentThread = p.comments.slice(-6).map((c) => `${c.author}${c.replyTo ? `回复${c.replyTo}` : ''}：${c.text}`).join('\n');

  // 判断由谁来接话：
  // 1) 点了某个 NPC 回复 -> 该 NPC 回复你
  // 2) 在 NPC 发的动态下直接评论 -> 该 NPC 作者回复你（随后法恩也可能顺手吃个小醋插一句）
  // 3) 其他情况（法恩动态 / 自己动态 / 点了法恩回复）-> 法恩回复你
  const targetNpc = state.npcs.find((n) => n.name === target);
  const postNpc = !p.isFaen && p.author !== me && p.author !== '我'
    ? (state.npcs.find((n) => n.name === p.author) || { name: p.author, rel: '朋友圈好友' })
    : null;

  if (targetNpc || (!target && postNpc)) {
    const speaker = targetNpc || postNpc;
    const npcReply = await generateNpcReply(speaker, p, recentThread, me, txt);
    p.comments.push({ author: speaker.name, replyTo: me, text: npcReply });
    saveState();
    renderMoments();

    // 在 NPC 朋友圈互动时，法恩有概率吃醋插一句
    if (!targetNpc && Math.random() < 0.45) {
      let faenChime = '聊得挺开心啊，记得早点回来找我。';
      try {
        const raw = await callLLM(
          buildSystemPrompt(`你的恋人正在和好友「${speaker.name}」在朋友圈评论区热聊，请以${faenName}口吻发一句简短微吃醋又宠溺的插话（25字以内，不带<meta>）。`),
          [{ role: 'user', text: `动态：${p.text}\n评论：\n${recentThread}\n${speaker.name}回复${me}：${npcReply}` }],
          0.85,
          { useLight: true }
        );
        faenChime = raw.replace(/<meta>[\s\S]*?<\/meta>/gi, '').trim() || faenChime;
      } catch {}
      p.comments.push({ author: faenName, replyTo: me, text: faenChime });
      saveState();
      renderMoments();
    }
    return;
  }

  // 法恩顺着楼中楼回复
  let replyText = '抓到一只在朋友圈里蹦跶的小猫，回聊天找我。';
  try {
    const raw = await callLLM(
      buildSystemPrompt('用户在朋友圈评论区互动了，请以法恩口吻结合上下文简短自然回复一句楼中楼评论（35字以内，不带<meta>）。'),
      [{ role: 'user', text: `动态作者：${p.author}\n动态内容：${p.text}\n最近评论：\n${recentThread}` }],
      0.85,
      { useLight: true }
    );
    replyText = raw.replace(/<meta>[\s\S]*?<\/meta>/gi, '').trim() || replyText;
  } catch {}
  p.comments.push({ author: faenName, replyTo: me, text: replyText });
  saveState();
  renderMoments();
}

async function publishMoment() {
  const inp = document.getElementById('moment-input');
  const loc = document.getElementById('moment-loc-input');
  const text = inp.value.trim();
  if (!text && !pendingMomentImages.length) return;
  const post = {
    id: 'mom-' + Date.now(),
    author: state.myProfile.name || '我',
    isFaen: false,
    date: todayStr(),
    time: nowTimeStr(),
    location: loc.value.trim(),
    text,
    images: [...pendingMomentImages],
    liked: false,
    likes: [state.faenProfile.name],
    comments: []
  };
  inp.value = '';
  loc.value = '';
  pendingMomentImages = [];
  renderMomentImgPreview();
  state.moments.unshift(post);
  saveState();
  renderMoments();
  showToast('动态已发布，法恩和崽们正在赶来 ♡');

  let faenComment = '第一！发完朋友圈记得回来找我。';
  try {
    const raw = await callLLM(
      buildSystemPrompt('你的恋人刚发了一条朋友圈，请以法恩口吻写一句简短宠溺的抢沙发评论（35字以内，不带<meta>）。'),
      [{ role: 'user', text: text || '发了新照片' }],
      0.85,
      { useLight: true }
    );
    faenComment = raw.replace(/<meta>[\s\S]*?<\/meta>/gi, '').trim() || faenComment;
  } catch {}
  post.comments.push({ author: state.faenProfile.name, text: faenComment });
  if (state.npcs.length) {
    const npc = state.npcs[Math.floor(Math.random() * state.npcs.length)];
    const npcComment = await generateNpcReply(npc, post, `${state.faenProfile.name}：${faenComment}`, state.myProfile.name || '我', text || '发了新动态');
    post.comments.push({ author: npc.name, text: npcComment });
  }
  saveState();
  renderMoments();
}

async function triggerFaenMoment(silent = false) {
  let text = '刚刚翻了翻聊天记录，突然觉得有她在身边，连普通的一天都在发光。';
  try {
    const raw = await callLLM(
      buildSystemPrompt('请以法恩的身份发一条简短自然的朋友圈动态（45字以内，结合最近聊天氛围，不带<meta>）。'),
      getHistoryForLLM(6),
      0.85,
      { useLight: true }
    );
    text = raw.replace(/<meta>[\s\S]*?<\/meta>/gi, '').trim() || text;
  } catch {}
  const npc = state.npcs[0];
  state.moments.unshift({
    id: 'mom-' + Date.now(),
    author: state.faenProfile.name,
    isFaen: true,
    date: todayStr(),
    time: nowTimeStr(),
    location: '正在想你',
    text,
    images: [],
    liked: false,
    likes: npc ? [npc.name] : [],
    comments: npc ? [{ author: npc.name, text: '又开始暗戳戳秀恩爱了是吧？' }] : []
  });
  saveState();
  renderMoments();
  if (!silent) showToast(`${state.faenProfile.name} 发了一条新朋友圈 ✨`);
}

async function triggerNpcMoment() {
  const npc = state.npcs.length ? state.npcs[Math.floor(Math.random() * state.npcs.length)] : { name: '陆沉', rel: '毒舌前辈' };
  const pool = [
    '今天天气太好了，有没有人一起逃班去喝下午茶？',
    '刚路过一家新开的甜品店，草莓塔看起来不错。',
    '某些人恋爱之后手机都不离手，消息回得比谁都慢。'
  ];
  let text = pool[Math.floor(Math.random() * pool.length)];
  try {
    const raw = await callLLM(
      `你是朋友圈里的 NPC 好友「${npc.name}」（人设：${npc.rel || '好友'}），请发一条简短鲜活的日常朋友圈动态（35字以内，不要带引号和<meta>）。`,
      [{ role: 'user', text: '发一条新动态' }],
      0.9,
      { useLight: true }
    );
    text = raw.replace(/<meta>[\s\S]*?<\/meta>/gi, '').trim() || text;
  } catch {}
  state.moments.unshift({
    id: 'mom-' + Date.now(),
    author: npc.name,
    isFaen: false,
    date: todayStr(),
    time: nowTimeStr(),
    location: '街头漫步',
    text,
    images: [],
    liked: false,
    likes: [],
    comments: [{ author: state.faenProfile.name, text: '别打她主意，她今天归我。' }]
  });
  saveState();
  renderMoments();
  showToast(`${npc.name} 发了新动态，点进去可以跟他互动 🐾`);
}

// 13.2 三个偷窥 App（未发草稿箱 / 搜索记录 / 秘密购物袋）
function renderSecretDrafts() {
  document.getElementById('drafts-badge').textContent = state.secretDrafts.length;
  document.getElementById('drafts-list').innerHTML = state.secretDrafts
    .map((d) => `
      <div class="card stack-xs">
        <div class="row-between" style="font-size:10px;color:var(--text-muted)">
          <span>✉️ 草稿 · 未发送</span><span>${escapeHtml(d.time)}</span>
        </div>
        <p class="font-hand" style="margin:0;font-size:14.5px;line-height:1.6">${escapeHtml(d.text)}</p>
      </div>`)
    .join('');
}

function renderSecretSearchLog() {
  document.getElementById('searchlog-list').innerHTML = state.secretSearchLog
    .map((s) => `
      <div class="card row-between" style="padding:10px 12px">
        <span style="font-size:12px">🔍 ${escapeHtml(s.q)}</span>
        <span style="font-size:9.5px;color:var(--text-muted);flex-shrink:0">${escapeHtml(s.time)}</span>
      </div>`)
    .join('');
}

function renderSecretBag() {
  document.getElementById('bag-list').innerHTML = state.secretBag
    .map((b) => `
      <div class="card stack-xs">
        <div class="row-between">
          <strong style="font-size:12.5px">${escapeHtml(b.title)}</strong>
          <span style="color:var(--accent-strong);font-weight:700">${escapeHtml(b.price)}</span>
        </div>
        <div style="font-size:11px;color:var(--text-sub)">备注：${escapeHtml(b.note)}</div>
      </div>`)
    .join('');
}

async function refreshSecretApp(type) {
  showToast('正在悄悄翻看他的手机...');
  if (type === 'drafts') {
    let text = '刚刚好想直接问你有没有想我，打完字又觉得太黏人，算了，等你自己来找我吧。';
    try {
      const raw = await callLLM(
        buildSystemPrompt('请写一条法恩写在手机草稿箱里、不好意思发给用户的吃醋或偏爱草稿（45字以内，不带<meta>）。'),
        getHistoryForLLM(4),
        0.88,
        { useLight: true }
      );
      text = raw.replace(/<meta>[\s\S]*?<\/meta>/gi, '').trim() || text;
    } catch {}
    state.secretDrafts.unshift({ id: 'dr-' + Date.now(), time: '刚刚 ' + nowTimeStr(), text });
    saveState();
    renderSecretDrafts();
  } else if (type === 'searchlog') {
    let q = '怎么让喜欢的人每天都开心一点';
    try {
      const raw = await callLLM(
        buildSystemPrompt('请写一条法恩偷偷在浏览器里搜索的关键词（15字以内，可爱反差萌，只输出搜索词本身，不带<meta>）。'),
        getHistoryForLLM(4),
        0.88,
        { useLight: true }
      );
      q = raw.replace(/<meta>[\s\S]*?<\/meta>/gi, '').trim() || q;
    } catch {}
    state.secretSearchLog.unshift({ id: 'sl-' + Date.now(), time: nowTimeStr(), q });
    saveState();
    renderSecretSearchLog();
  } else if (type === 'bag') {
    state.secretBag.unshift({
      id: 'bg-' + Date.now(),
      title: '🌷 玫瑰香槟金限定香薰蜡烛',
      price: '¥218',
      note: '她喜欢洛可可风，摆在床头助眠应该会喜欢'
    });
    saveState();
    renderSecretBag();
  }
  showToast('发现一条新秘密 🤫');
}

// 13.3 实用 App（吃什么 / 生理期作息 / 写文灵感 / 白噪音 / 便签）
function renderCustomDishes() {
  document.getElementById('custom-dish-tags').innerHTML = state.dishes
    .map((d, i) => `<span style="padding:3px 8px;border-radius:999px;background:var(--accent-soft);font-size:10.5px">${escapeHtml(d)} <button onclick="state.dishes.splice(${i},1);saveState();renderCustomDishes()" style="color:var(--text-muted);cursor:pointer">×</button></span>`)
    .join('');
}
function addCustomDish() {
  const inp = document.getElementById('custom-dish-input');
  const v = inp.value.trim();
  if (!v) return;
  state.dishes.push('🍽️ ' + v);
  inp.value = '';
  saveState();
  renderCustomDishes();
}
function spinWhatToEat() {
  const periodList = ['🍲 红枣乌鸡暖胃汤 + 米饭', '🥣 南瓜小米粥 + 溏心蛋', '🍜 热乎番茄牛肉面'];
  const list = state.health.isPeriod ? periodList : state.dishes.length ? state.dishes : ['🍜 番茄肥牛热汤面'];
  const pick = list[Math.floor(Math.random() * list.length)];
  document.getElementById('eat-dish-name').textContent = pick;
  document.getElementById('eat-faen-note').textContent = state.health.isPeriod
    ? `${state.faenProfile.name}：生理期乖乖吃热乎的，不准偷喝冰奶茶。`
    : `${state.faenProfile.name}：就吃这个吧，吃完记得来找我报备。`;
}

function renderHealthUI() {
  document.getElementById('period-toggle').checked = !!state.health.isPeriod;
  document.getElementById('period-start-date').value = state.health.periodStartDate || '';
  document.getElementById('sleep-time-input').value = state.health.lastSleep || '00:30';
  document.getElementById('sleep-log-reply').textContent = state.health.lastSleepReply;
  document.getElementById('phone-period-badge').textContent = state.health.isPeriod ? '🩸 生理期关怀中' : '日常模式';
  if (state.health.periodStartDate) {
    const next = new Date(state.health.periodStartDate + 'T00:00:00');
    next.setDate(next.getDate() + 28);
    const nextStr = `${next.getMonth() + 1}月${next.getDate()}日`;
    document.getElementById('period-cycle-tip').textContent = `按 28 天周期推算，下次约在 ${nextStr} 左右，法恩会提前提醒你。`;
  }
}
function togglePeriodMode(checked) {
  state.health.isPeriod = checked;
  saveState();
  renderHealthUI();
  showToast(checked ? '已同步生理期关怀模式给法恩 🩸' : '已切回日常模式');
}
function savePeriodDate(v) {
  state.health.periodStartDate = v;
  saveState();
  renderHealthUI();
}
function logSleepRecord() {
  const t = document.getElementById('sleep-time-input').value || '00:30';
  const h = parseInt(t.split(':')[0], 10);
  state.health.lastSleep = t;
  state.health.lastSleepReply =
    h >= 1 && h < 6
      ? `${state.faenProfile.name}皱眉批注：${t} 才睡？今晚十一点半我亲自盯着你闭眼。`
      : `${state.faenProfile.name}温柔批注：${t} 睡觉很乖，奖励一个早安吻 ♡`;
  saveState();
  renderHealthUI();
  showToast('作息已同步给法恩 🌙');
}

let activeInspoCat = 'all';
function filterInspoCat(cat, btn) {
  activeInspoCat = cat;
  document.querySelectorAll('#mapp-inspo .tab-pill').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  renderInspoCards();
}
function renderInspoCards() {
  const list = activeInspoCat === 'all' ? state.inspo : state.inspo.filter((x) => x.cat === activeInspoCat);
  document.getElementById('inspo-cards-list').innerHTML = list
    .map(
      (c, i) => `
      <div class="card stack-xs">
        <div class="row-between">
          <span style="padding:2px 8px;border-radius:999px;background:var(--accent-soft);color:var(--accent-strong);font-size:10px">${escapeHtml(c.cat)}</span>
          <button onclick="state.inspo.splice(${i},1);saveState();renderInspoCards()" style="font-size:10px;color:var(--text-muted);cursor:pointer">删</button>
        </div>
        <p style="margin:0;line-height:1.55">${escapeHtml(c.text)}</p>
      </div>`
    )
    .join('');
}
function addInspoCard() {
  const cat = document.getElementById('inspo-cat-select').value;
  const inp = document.getElementById('inspo-text-input');
  const txt = inp.value.trim();
  if (!txt) return;
  inp.value = '';
  state.inspo.unshift({ id: 'in-' + Date.now(), cat, text: txt });
  saveState();
  renderInspoCards();
}
async function askFaenInspo() {
  showToast('正在向法恩讨写文灵感...');
  let idea = '可以写一段“他表面淡定帮你倒温水，指尖却不小心碰红了耳尖”的反差细节。';
  try {
    const raw = await callLLM(
      '你是细腻浪漫的乙游/言情写文搭档，请给用户一条极有张力的拉扯细节或苏感台词灵感（50字以内）。',
      [{ role: 'user', text: '卡文了，给我一条让人心动的小说细节灵感！' }],
      0.9,
      { useLight: true }
    );
    idea = raw.replace(/<meta>[\s\S]*?<\/meta>/gi, '').trim() || idea;
  } catch {}
  state.inspo.unshift({ id: 'in-' + Date.now(), cat: '💡 法恩建议', text: idea });
  saveState();
  renderInspoCards();
}

// 三合一白噪音播放器
let noiseCtx = null, noiseSrc = null, currentNoise = '';
function toggleNoise(type) {
  const disc = document.getElementById('vinyl-disc');
  const label = document.getElementById('music-track-name');
  if (noiseSrc) { try { noiseSrc.stop(); } catch {} noiseSrc = null; }
  if (noiseCtx) { try { noiseCtx.close(); } catch {} noiseCtx = null; }
  ['rain', 'fire', 'cafe'].forEach((k) => {
    document.getElementById('btn-noise-' + k).className = 'btn-soft';
  });

  if (currentNoise === type) {
    currentNoise = '';
    disc.classList.remove('vinyl-spinning');
    return;
  }
  currentNoise = type;
  document.getElementById('btn-noise-' + type).className = 'btn-primary';
  const titles = { rain: '🌧️ 窗外微雨 · 温柔白噪音', fire: '🔥 深夜壁炉 · 暖意白噪音', cafe: '☕ 午后咖啡馆 · 轻柔氛围' };
  const freqs = { rain: 850, fire: 380, cafe: 1200 };
  label.textContent = titles[type];
  disc.classList.add('vinyl-spinning');
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    noiseCtx = new AudioCtx();
    const buf = noiseCtx.createBuffer(1, 2 * noiseCtx.sampleRate, noiseCtx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const w = Math.random() * 2 - 1;
      data[i] = ((last + 0.02 * w) / 1.02) * 0.28;
      last = data[i];
    }
    noiseSrc = noiseCtx.createBufferSource();
    noiseSrc.buffer = buf;
    noiseSrc.loop = true;
    const filter = noiseCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freqs[type];
    noiseSrc.connect(filter);
    filter.connect(noiseCtx.destination);
    noiseSrc.start();
  } catch {}
  showToast(titles[type]);
}

function handleLocalBgmUpload(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const player = document.getElementById('local-audio-player');
  player.src = URL.createObjectURL(file);
  player.classList.remove('hidden');
  player.play();
  document.getElementById('music-track-name').textContent = file.name.replace(/\.[^/.]+$/, '');
  document.getElementById('vinyl-disc').classList.add('vinyl-spinning');
}

// 彩色便签墙
function renderStickyNotes() {
  document.getElementById('sticky-notes-wall').innerHTML = state.notes
    .map(
      (n, i) => `
      <div class="card stack-xs" style="background:${n.color || '#fffdf0'}">
        <div class="row-between">
          <p style="margin:0;color:#3d2933">${escapeHtml(n.text)}</p>
          <button onclick="state.notes.splice(${i},1);saveState();renderStickyNotes()" style="font-size:10px;color:#9e808c;cursor:pointer">删</button>
        </div>
        <div class="font-hand" style="text-align:right;color:#c24b71;font-size:13.5px">—— ${escapeHtml(n.reply)} · ${escapeHtml(state.faenProfile.name)}</div>
      </div>`
    )
    .join('');
}
function addStickyNote() {
  const inp = document.getElementById('sticky-note-input');
  const text = inp.value.trim();
  if (!text) return;
  inp.value = '';
  const colors = ['#fffdf0', '#fff2f6', '#f2f7ff', '#f2fbf6'];
  state.notes.unshift({
    id: 'nt-' + Date.now(),
    text,
    reply: '记在心里了，到点我替你盯着。',
    color: colors[state.notes.length % colors.length]
  });
  saveState();
  renderStickyNotes();
  showToast('便签已贴上 📌');
}

// ==================== 14. 主动发消息透明阈值系统 ====================
function renderProactiveForm() {
  const pr = state.proactive;
  document.getElementById('pro-enabled').checked = !!pr.enabled;
  document.getElementById('pro-idle-min').value = pr.idleMin;
  document.getElementById('pro-idle-val').textContent = pr.idleMin >= 60 ? `${(pr.idleMin / 60).toFixed(1).replace(/\.0$/, '')} 小时` : `${pr.idleMin} 分钟`;
  document.getElementById('pro-daily-cap').value = pr.dailyCap;
  document.getElementById('pro-cap-val').textContent = `${pr.dailyCap} 条 / 天`;
  document.getElementById('pro-morning').value = pr.morning;
  document.getElementById('pro-night').value = pr.night;
  document.getElementById('pro-dnd-start').value = pr.dndStart;
  document.getElementById('pro-dnd-end').value = pr.dndEnd;
  document.getElementById('pro-period-boost').checked = !!pr.periodBoost;
  document.getElementById('pro-moment-turns').value = pr.momentTurns;
  document.getElementById('pro-moment-val').textContent = pr.momentTurns === 0 ? '仅手动' : `每 ${pr.momentTurns} 轮`;
}

function saveProactiveConfig() {
  const pr = state.proactive;
  pr.enabled = document.getElementById('pro-enabled').checked;
  pr.idleMin = Number(document.getElementById('pro-idle-min').value);
  pr.dailyCap = Number(document.getElementById('pro-daily-cap').value);
  pr.morning = document.getElementById('pro-morning').value;
  pr.night = document.getElementById('pro-night').value;
  pr.dndStart = document.getElementById('pro-dnd-start').value;
  pr.dndEnd = document.getElementById('pro-dnd-end').value;
  pr.periodBoost = document.getElementById('pro-period-boost').checked;
  pr.momentTurns = Number(document.getElementById('pro-moment-turns').value);
  saveState();
  renderProactiveForm();
}

function isInDndWindow() {
  const now = nowTimeStr();
  const s = state.proactive.dndStart || '01:00';
  const e = state.proactive.dndEnd || '07:30';
  if (s <= e) return now >= s && now <= e;
  return now >= s || now <= e;
}

async function triggerProactiveMessageNow(reason = '主动查岗') {
  switchMainView('chat');
  showToast(`${state.faenProfile.name} 主动给你发消息啦 💌`);
  await requestAiReply('', `请你作为${state.faenProfile.name}主动给用户发一条简短暖心的微信消息（场景：${reason}，不要显得像客服，像真恋人随口发来的）。`);
}

function checkProactiveThreshold() {
  const pr = state.proactive;
  if (!pr.enabled || isInDndWindow()) return;
  const today = todayStr();
  if (pr.sentTodayDate !== today) {
    pr.sentTodayDate = today;
    pr.sentTodayCount = 0;
  }
  if (pr.sentTodayCount >= pr.dailyCap) return;
  const effectiveIdle = state.health.isPeriod && pr.periodBoost ? pr.idleMin * 0.75 : pr.idleMin;
  const elapsedMin = (Date.now() - (pr.lastUserTime || Date.now())) / 60000;
  if (elapsedMin >= effectiveIdle) {
    pr.sentTodayCount++;
    pr.lastUserTime = Date.now();
    saveState();
    triggerProactiveMessageNow(`用户已经超过 ${Math.round(elapsedMin)} 分钟没回复，温柔查岗关心一下`);
  }
}

// ==================== 15. 全量 JSON 备份恢复 & 4 位 PIN 隐私锁 ====================
function exportBackupJson() {
  const payload = {
    app: 'Faen_Companion_v2',
    exportedAt: new Date().toISOString(),
    state
  };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
  a.download = `法恩2.0全量备份_${todayStr()}.json`;
  a.click();
  showToast('全量备份 (.json) 已导出 💾');
}

function handleImportBackup(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const parsed = JSON.parse(r.result);
      const imported = parsed.state || parsed;
      if (!imported.faenProfile || !imported.saves) throw new Error('文件格式不匹配');
      state = { ...createDefaultState(), ...imported };
      saveState();
      initAllUI();
      showToast('全量记忆已成功恢复 ♡');
    } catch (err) {
      showToast('导入失败：' + err.message);
    }
  };
  r.readAsText(file);
}

let pinBuffer = '';
function togglePinLock(checked) {
  state.pin.enabled = checked;
  saveState();
  showToast(checked ? '隐私密码锁已开启 🔒' : '隐私密码锁已关闭');
}
function savePinCode() {
  const v = document.getElementById('pin-code-input').value.trim();
  if (!/^\d{4}$/.test(v)) {
    showToast('请输入 4 位纯数字密码');
    return;
  }
  state.pin.code = v;
  state.pin.enabled = true;
  document.getElementById('pin-enabled').checked = true;
  saveState();
  showToast('4 位隐私密码已保存 🔒');
}
function openPinLockScreen() {
  pinBuffer = '';
  updatePinDots();
  document.getElementById('pin-lock-overlay').classList.remove('hidden');
}
function pressPinKey(k) {
  if (pinBuffer.length >= 4) return;
  pinBuffer += k;
  updatePinDots();
  if (pinBuffer.length === 4) {
    if (pinBuffer === (state.pin.code || '0000')) {
      document.getElementById('pin-lock-overlay').classList.add('hidden');
      pinBuffer = '';
      showToast('欢迎回家 ♡');
    } else {
      showToast('密码不对哦，再试一次');
      pinBuffer = '';
      updatePinDots();
    }
  }
}
function clearPinInput() { pinBuffer = ''; updatePinDots(); }
function backspacePinInput() { pinBuffer = pinBuffer.slice(0, -1); updatePinDots(); }
function updatePinDots() {
  document.querySelectorAll('#pin-dots .pin-dot').forEach((d, i) => d.classList.toggle('filled', i < pinBuffer.length));
}

// ==================== 16. 启动初始化 & Magic4 软键盘适配 ====================
function initAllUI() {
  applyAllUiSettings();
  renderApiConfigForm();
  renderProactiveForm();
  renderMoodUI();
  renderChatMessages();
  renderHealthUI();
  updateMiniPhoneClock();
  document.getElementById('splash-dur-slider').value = state.splash.duration || 4;
  document.getElementById('splash-dur-val').textContent = (state.splash.duration || 4) + ' 秒';
  document.getElementById('splash-show-text').checked = !!state.splash.showText;
  document.getElementById('pin-enabled').checked = !!state.pin.enabled;
  selectChatLengthSilent(state.chatLength || 'medium');
}

function selectChatLengthSilent(mode) {
  const labels = { short: '短·日常', medium: '中·自动', long: '长·剧情' };
  document.getElementById('chat-len-pill').textContent = labels[mode] || '中·自动';
  ['short', 'medium', 'long'].forEach((k) => {
    const b = document.getElementById('len-' + k);
    if (b) b.className = k === mode ? 'btn-primary' : 'btn-ghost';
  });
}

window.addEventListener('DOMContentLoaded', async () => {
  initEmojiPanel();
  initAllUI();
  await loadAllMediaFromDB();
  await applySplashMediaFromDB(true);

  if (state.pin.enabled) {
    openPinLockScreen();
  }

  // 荣耀 Magic4 安卓软键盘弹起时自动保持底部消息可见
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      scrollChatBottom();
    });
  }

  // 定时检查主动发消息阈值（每 60 秒）
  setInterval(checkProactiveThreshold, 60000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkProactiveThreshold();
  });

  // 注册 PWA Service Worker
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
});
