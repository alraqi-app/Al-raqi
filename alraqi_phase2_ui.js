/* Al-Raqi Phase 2 Stage 3 Modular Engine (Zero-Hang Shards + IndexedDB + Hybrid UI + Quran/Asma + Khali-ul-Batn + SVG Special Naqsh + Mobile Fullscreen) */
(function () {
  'use strict';

  const URDU_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  function toUrduDigits(v) {
    return String(v).replace(/[0-9]/g, d => URDU_DIGITS[Number(d)]);
  }

  const ABJAD_QAMARI = {
    'ا':1,'أ':1,'إ':1,'آ':1,'ى':10,'ئ':10,'ؤ':6,'ب':2,'پ':2,'ج':3,'چ':3,'د':4,'ہ':5,'ھ':5,'ه':5,'ة':5,
    'و':6,'ز':7,'ژ':7,'ح':8,'ط':9,'ی':10,'ي':10,'ک':20,'ك':20,'گ':20,'ل':30,'م':40,'ن':50,'ں':50,
    'س':60,'ع':70,'ف':80,'ص':90,'ق':100,'ر':200,'ش':300,'ت':400,'ث':500,'خ':600,'ذ':700,'ض':800,'ظ':900,'غ':1000,'ء':1,
    'ٹ':400,'ڈ':4,'ڑ':200
  };

  function stripDiacritics(s) {
    return String(s || '').replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '');
  }

  function calcAbjadPure(str) {
    const clean = stripDiacritics(str).replace(/\s+/g, '');
    let total = 0;
    for (const ch of clean) total += ABJAD_QAMARI[ch] || 0;
    return total;
  }

  const CHAALS_3 = {
    atishi: [[8,1,6],[3,5,7],[4,9,2]],
    badi:   [[2,7,6],[9,5,1],[4,3,8]],
    aabi:   [[6,7,2],[1,5,9],[8,3,4]],
    khaki:  [[4,9,2],[3,5,7],[8,1,6]]
  };
  const CHAALS_4 = {
    atishi: [[1,14,11,8],[12,7,2,13],[6,9,16,3],[15,4,5,10]],
    badi:   [[14,1,8,11],[7,12,13,2],[9,6,3,16],[4,15,10,5]],
    aabi:   [[11,8,1,14],[2,13,12,7],[16,3,6,9],[5,10,15,4]],
    khaki:  [[8,11,14,1],[13,2,7,12],[3,16,9,6],[10,5,4,15]]
  };
  const BASE_5 = [[14,10,1,22,18],[20,11,7,3,24],[21,17,13,9,5],[2,23,19,15,6],[8,4,25,16,12]];
  const TARH_MAP = {3:12, 4:30, 5:60, 6:105, 7:168, 8:252, 9:360, 10:495};

  function rotate90(m) {
    const n = m.length;
    return Array.from({length:n}, (_,r) => Array.from({length:n}, (_,c) => m[n-1-c][r]));
  }
  function applyRotation(m, chaal) {
    let r = m.map(row => row.slice());
    if (chaal === 'badi' || chaal === 'baadi') r = rotate90(r);
    else if (chaal === 'aabi') r = rotate90(rotate90(r));
    else if (chaal === 'khaki' || chaal === 'khaaki') r = rotate90(rotate90(rotate90(r)));
    return r;
  }
  function baseOdd(n) {
    const m = Array.from({length:n}, () => Array(n).fill(0));
    let r = 0, c = Math.floor(n/2);
    for (let k=1; k<=n*n; k++) {
      m[r][c] = k;
      const nr = (r - 1 + n) % n, nc = (c + 1) % n;
      if (m[nr][nc]) r = (r + 1) % n;
      else { r = nr; c = nc; }
    }
    return m;
  }
  function baseDoublyEven(n) {
    const m = Array.from({length:n}, (_,r) => Array.from({length:n}, (_,c) => r*n + c + 1));
    for (let r=0; r<n; r++) for (let c=0; c<n; c++) {
      if ((r%4 === c%4) || ((r%4) + (c%4) === 3)) m[r][c] = n*n + 1 - m[r][c];
    }
    return m;
  }
  function baseSinglyEven(n) {
    const half = n/2, sub = baseOdd(half), subSize = half*half;
    const m = Array.from({length:n}, () => Array(n).fill(0));
    const add = [[0, 2*subSize],[3*subSize, subSize]];
    for (let r=0; r<half; r++) for (let c=0; c<half; c++) {
      for (let br=0; br<2; br++) for (let bc=0; bc<2; bc++) {
        m[r+br*half][c+bc*half] = sub[r][c] + add[br][bc];
      }
    }
    const k = (n - 2)/4;
    for (let r=0; r<half; r++) {
      for (let c=0; c<k; c++) {
        const tc = (r === Math.floor(half/2)) ? c + 1 : c;
        [m[r][tc], m[r+half][tc]] = [m[r+half][tc], m[r][tc]];
      }
      for (let c=n-k+1; c<n; c++) {
        [m[r][c], m[r+half][c]] = [m[r+half][c], m[r][c]];
      }
    }
    return m;
  }
  function normalizeChaalKey(c) {
    if (c === 'baadi' || c === 'badi') return 'badi';
    if (c === 'aabi') return 'aabi';
    if (c === 'khaaki' || c === 'khaki') return 'khaki';
    return 'atishi';
  }
  function getBaseGrid(n, chaal) {
    const ck = normalizeChaalKey(chaal);
    if (n === 3) return CHAALS_3[ck] || CHAALS_3.atishi;
    if (n === 4) return CHAALS_4[ck] || CHAALS_4.atishi;
    if (n === 5) return applyRotation(BASE_5, ck);
    const raw = (n % 2 === 1) ? baseOdd(n) : (n % 4 === 0 ? baseDoublyEven(n) : baseSinglyEven(n));
    return applyRotation(raw, ck);
  }
  function getKasrMask(n) {
    if (n === 4) return [[0,1,2,3],[3,2,1,0],[1,0,3,2],[2,3,0,1]];
    if (n === 6) return [[2,0,3,1,4,5],[5,4,1,3,0,2],[0,1,5,2,3,4],[3,5,4,0,2,1],[4,3,2,5,1,0],[1,2,0,4,5,3]];
    if (n === 8) return [[0,2,1,4,3,7,5,6],[3,1,5,0,7,6,4,2],[1,0,2,6,5,3,7,4],[4,6,7,3,1,0,2,5],[7,3,6,5,4,2,1,0],[6,4,0,7,2,5,3,1],[5,7,4,2,0,1,6,3],[2,5,3,1,6,4,0,7]];
    if (n === 9) return [[0,2,1,4,5,8,7,6,3],[3,1,0,5,8,7,4,2,6],[1,3,2,0,6,4,8,5,7],[2,4,7,3,0,6,1,8,5],[5,6,8,7,4,1,0,3,2],[6,8,3,1,7,5,2,0,4],[4,7,5,8,3,2,6,1,0],[8,0,4,6,2,3,5,7,1],[7,5,6,2,1,0,3,4,8]];
    if (n === 10) return [[0,4,1,5,3,7,8,6,9,2],[2,1,3,4,5,8,7,9,0,6],[1,0,2,6,8,9,5,4,7,3],[4,2,0,3,6,1,9,8,5,7],[3,5,7,9,4,6,1,0,2,8],[6,8,9,0,7,5,3,2,1,4],[7,9,8,1,0,2,6,3,4,5],[9,6,5,8,2,0,4,7,3,1],[5,3,6,7,9,4,2,1,8,0],[8,7,4,2,1,3,0,5,6,9]];
    return Array.from({length:n}, (_,r) => Array.from({length:n}, (_,c) => (r*2 + c) % n));
  }

  // === Crisp Vector SVG Special-Shape Mujarrab Naqsh (No Jagged Scans) ===
  const SPECIAL_VECTOR_NAQSH = [
    {
      id: 'vec_nazar_bad',
      tp: 'nazar',
      t: 'مجرب نقشِ دفعِ نظرِ بد (دائرہ و خاتمِ حروف)',
      c: 'نظرِ بد، ٹوک اور بچوں کے رونے کے لیے خالص ویکٹر شکل۔ موم جامہ کر کے گلے میں ڈالیں یا پانی پر دم کر کے پلائیں۔',
      s: [{ b: 'مجرباتِ عملیات و تعویذات (ویکٹر ایڈیشن)', p: 'خاتمِ نظرِ بد' }],
      svg: `<svg viewBox="0 0 220 220" width="210" height="210" xmlns="http://www.w3.org/2000/svg" style="background:#fff;">
        <rect x="8" y="8" width="204" height="204" fill="none" stroke="#0f172a" stroke-width="3"/>
        <circle cx="110" cy="110" r="82" fill="none" stroke="#0f172a" stroke-width="2.2"/>
        <circle cx="110" cy="110" r="56" fill="none" stroke="#0f172a" stroke-width="1.6" stroke-dasharray="4 3"/>
        <polygon points="110,36 174,146 46,146" fill="none" stroke="#0f172a" stroke-width="1.8"/>
        <polygon points="110,184 174,74 46,74" fill="none" stroke="#0f172a" stroke-width="1.8"/>
        <text x="110" y="114" text-anchor="middle" font-size="16" font-weight="bold" fill="#0f172a">يَا حَفِيظُ</text>
        <text x="110" y="25" text-anchor="middle" font-size="12" font-weight="bold" fill="#0f172a">وَإِن يَكَادُ</text>
        <text x="110" y="204" text-anchor="middle" font-size="12" font-weight="bold" fill="#0f172a">فَسَيَكْفِيكَهُمُ اللَّهُ</text>
      </svg>`
    },
    {
      id: 'vec_sardard',
      tp: 'sardard',
      t: 'مجرب نقشِ دردِ سر و شقیقہ (مثلثی خاتمِ شفاء)',
      c: 'آدھے سر کے درد (شقیقہ) اور دائمی سر درد کے لیے صاف ویکٹر شکل۔ پیشانی پر باندھیں یا کاغذ پر لکھ کر پاس رکھیں۔',
      s: [{ b: 'تحفۃ العاملین / مجرباتِ شفاء (ویکٹر ایڈیشن)', p: 'دردِ سر' }],
      svg: `<svg viewBox="0 0 220 220" width="210" height="210" xmlns="http://www.w3.org/2000/svg" style="background:#fff;">
        <rect x="10" y="10" width="200" height="200" fill="none" stroke="#0f172a" stroke-width="2.8"/>
        <line x1="10" y1="110" x2="210" y2="110" stroke="#0f172a" stroke-width="1.8"/>
        <line x1="110" y1="10" x2="110" y2="210" stroke="#0f172a" stroke-width="1.8"/>
        <circle cx="110" cy="110" r="40" fill="#fff" stroke="#0f172a" stroke-width="2.2"/>
        <text x="110" y="115" text-anchor="middle" font-size="15" font-weight="bold" fill="#0f172a">يَا شَافِي</text>
        <text x="60" y="65" text-anchor="middle" font-size="16" font-weight="bold" fill="#0f172a">ح م</text>
        <text x="160" y="65" text-anchor="middle" font-size="16" font-weight="bold" fill="#0f172a">ع س ق</text>
        <text x="60" y="165" text-anchor="middle" font-size="16" font-weight="bold" fill="#0f172a">ك هـ ي ع ص</text>
        <text x="160" y="165" text-anchor="middle" font-size="16" font-weight="bold" fill="#0f172a">لَا يُصَدَّعُونَ</text>
      </svg>`
    },
    {
      id: 'vec_jinnat_hisar',
      tp: 'jinnat',
      t: 'مجرب نقشِ حصارِ جنات و آسیب (ہشت پہلو دائرہ)',
      c: 'جنات، آسیب اور رات کے ڈر سے حفاظت کے لیے ہشت پہلو حصارِ قرآنی۔ گلے میں پہنیں یا کمرے میں آویزاں کریں۔',
      s: [{ b: 'مجموعۂ اعمالِ رحمانی / مجربات (ویکٹر ایڈیشن)', p: 'حصارِ آسیب' }],
      svg: `<svg viewBox="0 0 220 220" width="210" height="210" xmlns="http://www.w3.org/2000/svg" style="background:#fff;">
        <rect x="26" y="26" width="168" height="168" fill="none" stroke="#0f172a" stroke-width="2.2"/>
        <rect x="26" y="26" width="168" height="168" transform="rotate(45 110 110)" fill="none" stroke="#0f172a" stroke-width="2.2"/>
        <circle cx="110" cy="110" r="52" fill="#fff" stroke="#0f172a" stroke-width="2"/>
        <text x="110" y="106" text-anchor="middle" font-size="14" font-weight="bold" fill="#0f172a">يَا قَهَّارُ</text>
        <text x="110" y="126" text-anchor="middle" font-size="13" font-weight="bold" fill="#0f172a">يَا حَفِيظُ</text>
      </svg>`
    }
  ];

  // === IndexedDB Shard Cache ===
  const DB_NAME = 'AlRaqiPhase2ShardsDB';
  const STORE_NAME = 'shards';
  function openShardDB() {
    return new Promise(resolve => {
      if (!window.indexedDB) { resolve(null); return; }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) req.result.createObjectStore(STORE_NAME);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  }
  async function getCachedShard(key) {
    try {
      const db = await openShardDB();
      if (!db) return null;
      return await new Promise(res => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const g = tx.objectStore(STORE_NAME).get(key);
        g.onsuccess = () => res(g.result || null);
        g.onerror = () => res(null);
      });
    } catch (e) { return null; }
  }
  async function setCachedShard(key, val) {
    try {
      const db = await openShardDB();
      if (!db) return;
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(val, key);
    } catch (e) {}
  }
  async function fetchShardJson(path) {
    const cached = await getCachedShard(path);
    if (cached) return cached;
    const res = await fetch(path);
    if (!res.ok) throw new Error('Shard fetch failed: ' + path);
    const data = await res.json();
    setCachedShard(path, data);
    return data;
  }

  function injectPhase2Styles() {
    if (document.getElementById('arPhase2Css')) return;
    const st = document.createElement('style');
    st.id = 'arPhase2Css';
    st.textContent = `
      .ar-p2-box { display:inline-block; background:#fff; border:2px solid #0f172a; border-radius:10px; padding:10px; margin:6px auto; max-width:100%; overflow-x:auto; text-align:center; }
      .ar-p2-786 { font-weight:800; font-size:1.05rem; margin-bottom:5px; letter-spacing:2px; color:#0f172a; }
      table.ar-p2-wafq { border-collapse:collapse; margin:0 auto; direction:ltr; width:auto; max-width:100%; }
      table.ar-p2-wafq td { border:1.5px solid #0f172a; padding:clamp(3px,0.8vw,6px) clamp(3px,0.9vw,8px); min-width:25px; text-align:center; font-weight:700; font-size:clamp(0.68rem,2.2vw,0.94rem); background:#fff; color:#0f172a; }
      table.ar-p2-wafq.lg td { padding:3px 2px; min-width:20px; font-size:clamp(0.55rem,1.8vw,0.84rem); }
      table.ar-p2-wafq td.sum { background:#f0fdf4; color:#065f46; border:1px dashed #86efac; font-size:clamp(0.6rem,1.7vw,0.8rem); }
      table.ar-p2-wafq td.maqsad-cell { background:#fffbeb; color:#92400e; font-size:0.84rem; padding:6px; }
      .ar-p2-meta { display:flex; justify-content:space-between; align-items:center; max-width:620px; margin:4px auto 0; font-size:0.82rem; color:#475569; padding:0 4px; }
      .ar-p2-refbtn { cursor:pointer; color:#1e3a8a; font-weight:700; }
      .ar-p2-refbox { display:none; max-width:620px; margin:6px auto 0; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:8px 11px; text-align:right; font-size:0.82rem; line-height:1.7; }
      .ar-p2-refbox.open { display:block; }
      .ar-p2-fs { position:fixed; inset:0; background:#fff; z-index:99999; display:none; flex-direction:column; align-items:center; justify-content:center; padding:10px; overflow:auto; }
      .ar-p2-fs.open { display:flex; }
      .ar-p2-fs-bar { position:fixed; top:8px; left:8px; right:8px; background:rgba(248,250,252,0.97); border:1px solid #cbd5e1; border-radius:10px; padding:7px 10px; display:flex; flex-wrap:wrap; gap:6px; align-items:center; justify-content:center; z-index:100001; box-shadow:0 2px 10px rgba(0,0,0,0.08); }
      .ar-p2-fs-restore { display:none; position:fixed; bottom:10px; left:10px; background:rgba(15,23,42,0.16); color:#0f172a; border:none; border-radius:999px; padding:5px 11px; font-size:0.76rem; cursor:pointer; z-index:100002; }
      .ar-p2-fs.clean-shot .ar-p2-fs-bar, .ar-p2-fs.clean-shot .ar-p2-fs-meta { display:none !important; }
      .ar-p2-fs.clean-shot .ar-p2-fs-restore { display:block; }
      .ar-p2-fs-stage { width:100%; max-width:760px; margin-top:48px; text-align:center; }
      .ar-p2-fs.clean-shot .ar-p2-fs-stage { margin-top:0; }
      .ar-p2-fs-stage .ar-p2-box { width:100%; max-width:96vw; padding:10px 6px; overflow-x:visible; }
      .ar-p2-fs-stage table.ar-p2-wafq { width:100%; table-layout:fixed; }
      .ar-p2-fs-stage table.ar-p2-wafq td { padding:clamp(4px,1.2vw,9px) 1px; min-width:0; font-size:clamp(0.56rem,2.75vw,1.02rem); }
      .ar-p2-fs-stage table.ar-p2-wafq.lg td { padding:clamp(3px,0.9vw,7px) 1px; font-size:clamp(0.50rem,2.35vw,0.90rem); }
      .ar-p2-tiles { display:grid; grid-template-columns:repeat(auto-fit, minmax(148px, 1fr)); gap:8px; margin-top:8px; }
      .ar-p2-tile { background:#fff; border:1.5px solid #cbd5e1; border-right:4px solid #0b4f3a; border-radius:10px; padding:9px 10px; cursor:pointer; text-align:right; }
      .ar-p2-tile:hover { background:#f0fdf4; }
      .ar-p2-card { background:#fff; border:1px solid #cbd5e1; border-radius:10px; padding:10px 12px; margin-bottom:8px; text-align:right; }
      .ar-p2-badge-app { display:inline-block; background:#fef3c7; color:#92400e; border:1px solid #fcd34d; border-radius:999px; padding:1px 7px; font-size:0.72rem; font-weight:700; margin-left:4px; }
    `;
    document.head.appendChild(st);
  }

  function ensureFullscreenOverlay() {
    if (document.getElementById('arP2FsOverlay')) return;
    const div = document.createElement('div');
    div.id = 'arP2FsOverlay';
    div.className = 'ar-p2-fs';
    div.innerHTML = `
      <div class="ar-p2-fs-bar">
        <select id="arP2FsChaal" style="padding:5px 8px; border-radius:7px; border:1px solid #cbd5e1;">
          <option value="atishi">آتشی چال (شرقی)</option>
          <option value="badi">بادی چال (غربی)</option>
          <option value="aabi">آبی چال (شمالی)</option>
          <option value="khaki">خاکی چال (جنوبی)</option>
        </select>
        <label style="font-size:0.82rem; cursor:pointer;"><input type="checkbox" id="arP2Fs786" checked> ۷۸۶ لگائیں</label>
        <label style="font-size:0.82rem; cursor:pointer;"><input type="checkbox" id="arP2FsMizan"> میزانِ ضلع</label>
        <button type="button" id="arP2FsHideBtn" style="background:#0b4f3a; color:#fff; border:none; border-radius:7px; padding:5px 10px; font-size:0.8rem; cursor:pointer;">📷 اسکرین شاٹ موڈ</button>
        <button type="button" id="arP2FsCloseBtn" style="background:#334155; color:#fff; border:none; border-radius:7px; padding:5px 10px; font-size:0.8rem; cursor:pointer;">✕ بند</button>
      </div>
      <button type="button" id="arP2FsRestoreBtn" class="ar-p2-fs-restore">👁️ کنٹرولز دکھائیں</button>
      <div id="arP2FsStage" class="ar-p2-fs-stage"></div>
    `;
    document.body.appendChild(div);
    document.getElementById('arP2FsCloseBtn').onclick = () => div.classList.remove('open', 'clean-shot');
    document.getElementById('arP2FsHideBtn').onclick = () => div.classList.add('clean-shot');
    document.getElementById('arP2FsRestoreBtn').onclick = () => div.classList.remove('clean-shot');
  }

  function renderNaqshHtml(num, orderVal, chaal, show786, showMizan, sourceRef, textForZul, refId, khaliOpts) {
    const strVal = String(orderVal);
    const isZul = strVal.startsWith('zul');
    const isKhali = strVal.startsWith('khali');
    const n = isZul ? Number(strVal.replace('zul', '')) : (isKhali ? Number(strVal.replace('khali', '')) : Number(strVal));
    const tarh = TARH_MAP[n] || 12;
    let rem = num - tarh;
    if (rem < n) rem = n;
    const q = Math.floor(rem / n);
    const kasr = rem % n;
    const base = getBaseGrid(n, chaal);
    let grid;
    if (n === 3) {
      const ks = kasr > 0 ? (n * n - kasr * n + 1) : 999;
      grid = base.map(row => row.map(idx => q + (idx - 1) + (idx >= ks ? 1 : 0)));
    } else {
      const mask = getKasrMask(n);
      grid = base.map((row, r) => row.map((idx, c) => q + (idx - 1) + (mask[r][c] < kasr ? 1 : 0)));
    }
    let letters = stripDiacritics(textForZul || '').replace(/\s+/g, '').split('');
    if (!letters.length) letters = ['ا','ل','ل','ہ'];

    const center = Math.floor(n / 2);
    const maqsadTxt = (khaliOpts && khaliOpts.maqsad) ? khaliOpts.maqsad : 'مقصد';
    const extraVals = (khaliOpts && Array.isArray(khaliOpts.extraNums)) ? khaliOpts.extraNums.filter(v => v > 0) : [];

    // Multi-Ayah / Multi-Number Khali-ul-Batn: if extraNums provided, place them in corner/outer houses around center!
    const corners = [[0,0],[0,n-1],[n-1,0],[n-1,n-1]];
    const cornerMap = {};
    if (isKhali && extraVals.length) {
      extraVals.slice(0, 4).forEach((v, i) => {
        cornerMap[corners[i][0] + ',' + corners[i][1]] = v;
      });
    }

    const rowSums = grid.map(r => r.reduce((a,b)=>a+b,0));
    const colSums = Array.from({length:n}, (_,c)=> grid.reduce((a,r)=>a+r[c],0));
    const d1 = grid.reduce((a,r,i)=>a+r[i],0);
    const d2 = grid.reduce((a,r,i)=>a+r[n-1-i],0);

    let rowsHtml = grid.map((row, r) => {
      let tds = row.map((v, c) => {
        if (isKhali && r === center && c === center) {
          return `<td class="maqsad-cell">${maqsadTxt}</td>`;
        }
        if (isKhali && cornerMap[r + ',' + c] !== undefined) {
          return `<td style="background:#eff6ff;">${toUrduDigits(cornerMap[r + ',' + c])}</td>`;
        }
        if (!isZul) return `<td>${toUrduDigits(v)}</td>`;
        const pos = base[r][c];
        const ch = letters[(pos - 1) % letters.length];
        return `<td style="background:#fffbeb;"><div>${ch}</div><div style="font-size:0.7em;color:#475569;">${toUrduDigits(v)}</div></td>`;
      }).join('');
      if (showMizan && !isKhali) tds += `<td class="sum no-print">= ${toUrduDigits(rowSums[r])}</td>`;
      return `<tr>${tds}</tr>`;
    }).join('');
    if (showMizan && !isKhali) {
      rowsHtml += `<tr class="no-print">` + colSums.map(cs => `<td class="sum">${toUrduDigits(cs)}</td>`).join('') + `<td class="sum">↘${toUrduDigits(d1)} ↙${toUrduDigits(d2)}</td></tr>`;
    }

    const chaalLabel = {atishi:'آتشی چال (شرقی)', badi:'بادی چال (غربی)', aabi:'آبی چال (شمالی)', khaki:'خاکی چال (جنوبی)'}[normalizeChaalKey(chaal)];
    let ruleBook = (n === 3)
      ? 'چالِ مثلث: جفر الجامع (ص ۲۱) | طرح و کسر: مکاشفاتِ اسرار (ص ۳۲۹)'
      : (n <= 5 ? 'چالِ مربع و مخمس: عاملِ کامل (ص ۵۱) | طرح و کسر: مکاشفاتِ اسرار (ص ۳۲۹)'
                : 'اوفاقی طرح و کسر: مکاشفاتِ اسرار (ص ۳۲۹) و عاملِ کامل (حصہ دوم، ص ۱۳۶–۱۵۹)');
    if (isZul) ruleBook += ' | قاعدۂ ذوالکتابت: عاملِ کامل (ص ۱۲۷–۱۵۹)';
    if (isKhali) ruleBook += ' | قاعدۂ خالی البطن: تحفۃ العاملین (ص ۱۱۰–۱۲۶)';

    return `
      <div class="ar-p2-box">
        ${show786 ? '<div class="ar-p2-786">۷۸۶</div>' : ''}
        <table class="ar-p2-wafq ${n >= 8 ? 'lg' : ''}">${rowsHtml}</table>
      </div>
      <div class="ar-p2-meta ar-p2-fs-meta no-print">
        <div>چال: <strong>${chaalLabel}</strong></div>
        <div class="ar-p2-refbtn" onclick="document.getElementById('${refId}').classList.toggle('open')">📖 حوالہ ▼</div>
      </div>
      <div id="${refId}" class="ar-p2-refbox ar-p2-fs-meta no-print">
        <div><strong>ماخذ:</strong> ${sourceRef}</div>
        <div><strong>کتابی قاعدہ:</strong> ${ruleBook}</div>
      </div>
    `;
  }

  let loadedSurahAyahs = [];
  function initBlueAppPhase2Integration() {
    injectPhase2Styles();
    ensureFullscreenOverlay();

    const typeSel = document.getElementById('naqshTypeSel');
    if (typeSel && !typeSel.dataset.p2Upgraded) {
      typeSel.dataset.p2Upgraded = '1';
      typeSel.innerHTML = `
        <option value="3">مثلث (۳×۳ — طرح ۱۲)</option>
        <option value="4">مربع (۴×۴ — طرح ۳۰)</option>
        <option value="5">مخمس (۵×۵ — طرح ۶۰)</option>
        <option value="6">مسدس (۶×۶ — طرح ۱۰۵)</option>
        <option value="7">مسبع (۷×۷ — طرح ۱۶۸)</option>
        <option value="8">مثمن (۸×۸ — طرح ۲۵۲)</option>
        <option value="9">متسع (۹×۹ — طرح ۳۶۰)</option>
        <option value="10">معشر (۱۰×۱۰ — طرح ۴۹۵)</option>
        <option value="khali3">مثلث خالی البطن (۳×۳)</option>
        <option value="khali5">مخمس خالی البطن (۵×۵)</option>
        <option value="khali7">مسبع خالی البطن (۷×۷)</option>
        <option value="zul3">ذوالکتابت مثلث (۳×۳)</option>
        <option value="zul4">ذوالکتابت مربع (۴×۴)</option>
        <option value="zul5">ذوالکتابت مخمس (۵×۵)</option>
        <option value="zul6">ذوالکتابت مسدس (۶×۶)</option>
        <option value="zul7">ذوالکتابت مسبع (۷×۷)</option>
        <option value="zul8">ذوالکتابت مثمن (۸×۸)</option>
      `;
    }

    const softDiv = document.getElementById('nSub_soft');
    if (softDiv && !document.getElementById('arP2ControlsBar')) {
      const bar = document.createElement('div');
      bar.id = 'arP2ControlsBar';
      bar.style.cssText = 'background:#f0fdf4; border:1px solid #a7f3d0; border-radius:10px; padding:9px; margin-bottom:9px;';
      bar.innerHTML = `
        <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center; margin-bottom:6px;">
          <label style="font-size:0.84rem; cursor:pointer;"><input type="checkbox" id="arP2Chk786" checked> ۷۸۶ لگائیں</label>
          <label style="font-size:0.84rem; cursor:pointer;"><input type="checkbox" id="arP2ChkMizan"> میزانِ ضلع</label>
          <button type="button" id="arP2OpenFsBtn" class="ar-unibtn active" style="padding:5px 10px; font-size:0.82rem;">⛶ فل سکرین / اسکرین شاٹ</button>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
          <select id="arP2SurahSel" style="flex:1; min-width:140px; padding:5px; font-size:0.82rem;"><option value="">-- سورت منتخب کریں (۱۱۴) --</option></select>
          <button type="button" id="arP2FullSurahBtn" style="background:#0b4f3a; color:#fff; border:none; border-radius:7px; padding:5px 9px; font-size:0.78rem; cursor:pointer;">پوری سورت</button>
          <select id="arP2AyahSel" style="flex:1; min-width:140px; padding:5px; font-size:0.82rem;"><option value="">-- آیت منتخب کریں --</option></select>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
          <select id="arP2AsmaHusnaSel" style="flex:1; min-width:140px; padding:5px; font-size:0.82rem;"><option value="">-- اسمائے حسنیٰ (۹۹) --</option></select>
          <select id="arP2AsmaNabiSel" style="flex:1; min-width:140px; padding:5px; font-size:0.82rem;"><option value="">-- اسمائے نبی ﷺ (۹۹) --</option></select>
        </div>
        <div id="arP2KhaliBox" style="display:none; background:#fffbeb; border:1px solid #fcd34d; border-radius:8px; padding:7px; margin-top:4px;">
          <div style="font-size:0.78rem; font-weight:700; color:#92400e; margin-bottom:4px;">خالی البطن ترتیبات (درمیان میں مقصد + اطراف کے الگ اعداد/آیات اختیاری):</div>
          <div style="display:flex; flex-wrap:wrap; gap:5px;">
            <input type="text" id="arP2KhaliMaqsad" placeholder="درمیانی خانہ: مقصد لکھیں..." value="مقصد" style="flex:1; min-width:140px; padding:4px 7px; font-size:0.82rem;">
            <input type="text" id="arP2KhaliExtras" placeholder="اضافی اعداد/آیات (کوما سے الگ: مثلاً 786, 66, 298)" style="flex:1; min-width:160px; padding:4px 7px; font-size:0.82rem;">
          </div>
        </div>
      `;
      softDiv.insertBefore(bar, softDiv.firstChild);

      // Quran 114 Surahs + Ayahs
      if (typeof QURAN_114_SURAHS !== 'undefined') {
        const ss = document.getElementById('arP2SurahSel');
        ss.innerHTML += QURAN_114_SURAHS.map(s => `<option value="${s.num}">${toUrduDigits(s.num)}. ${s.urdu} (${toUrduDigits(s.totalAbjad)})</option>`).join('');
        ss.onchange = () => {
          const num = Number(ss.value);
          const as = document.getElementById('arP2AyahSel');
          if (!num) { as.innerHTML = '<option value="">-- آیت منتخب کریں --</option>'; return; }
          if (typeof window.getSurahAyahsList === 'function') {
            as.innerHTML = '<option value="">لوڈ ہو رہی ہیں...</option>';
            window.getSurahAyahsList(num, arr => {
              loadedSurahAyahs = arr || [];
              as.innerHTML = '<option value="">-- آیت منتخب کریں --</option>' +
                loadedSurahAyahs.map(a => `<option value="${a.n}">آیت ${toUrduDigits(a.n)}: ${a.t.slice(0,32)}...</option>`).join('');
            });
          }
        };
        document.getElementById('arP2FullSurahBtn').onclick = () => {
          const num = Number(ss.value);
          const s = QURAN_114_SURAHS.find(x => x.num === num);
          if (!s) return;
          const inp = document.getElementById('naqshSoftInput');
          if (inp) inp.value = s.totalAbjad;
          window._arP2LastRef = `قرآنِ کریم: ${s.urdu} (مکمل سورت — کل عدد ${toUrduDigits(s.totalAbjad)})`;
          window._arP2LastText = s.urdu;
          renderP2BlueNaqsh();
        };
        document.getElementById('arP2AyahSel').onchange = () => {
          const num = Number(ss.value);
          const aNum = Number(document.getElementById('arP2AyahSel').value);
          const s = QURAN_114_SURAHS.find(x => x.num === num);
          const ay = loadedSurahAyahs.find(x => x.n === aNum);
          if (!s || !ay) return;
          const abj = calcAbjadPure(ay.t);
          const inp = document.getElementById('naqshSoftInput');
          if (inp) inp.value = abj;
          window._arP2LastRef = `قرآنِ کریم: ${s.urdu} (آیت ${toUrduDigits(aNum)}) — «${ay.t}» (ابجد: ${toUrduDigits(abj)})`;
          window._arP2LastText = ay.t;
          renderP2BlueNaqsh();
        };
      }

      if (typeof FULL_ASMA_LIST !== 'undefined') {
        const hs = document.getElementById('arP2AsmaHusnaSel');
        hs.innerHTML += FULL_ASMA_LIST.map(a => `<option value="${a.abjad}|${a.name}">${toUrduDigits(a.id)}. ${a.name} (${toUrduDigits(a.abjad)})</option>`).join('');
        hs.onchange = () => {
          if (!hs.value) return;
          const [abj, nm] = hs.value.split('|');
          const inp = document.getElementById('naqshSoftInput');
          if (inp) inp.value = abj;
          window._arP2LastRef = `اسمائے حسنیٰ: ${nm} (${toUrduDigits(abj)})`;
          window._arP2LastText = nm;
          renderP2BlueNaqsh();
        };
      }
      if (typeof window.FULL_99_ASMA_UN_NABI_V45 !== 'undefined') {
        const ns = document.getElementById('arP2AsmaNabiSel');
        ns.innerHTML += window.FULL_99_ASMA_UN_NABI_V45.map(a => `<option value="${a.abjad}|${a.name}">${toUrduDigits(a.id)}. ${a.name} (${toUrduDigits(a.abjad)})</option>`).join('');
        ns.onchange = () => {
          if (!ns.value) return;
          const [abj, nm] = ns.value.split('|');
          const inp = document.getElementById('naqshSoftInput');
          if (inp) inp.value = abj;
          window._arP2LastRef = `اسمائے نبی ﷺ: ${nm} (${toUrduDigits(abj)})`;
          window._arP2LastText = nm;
          renderP2BlueNaqsh();
        };
      }

      document.getElementById('arP2Chk786').onchange = renderP2BlueNaqsh;
      document.getElementById('arP2ChkMizan').onchange = renderP2BlueNaqsh;
      document.getElementById('arP2OpenFsBtn').onclick = openBlueFullscreen;
      document.getElementById('arP2KhaliMaqsad').oninput = renderP2BlueNaqsh;
      document.getElementById('arP2KhaliExtras').oninput = renderP2BlueNaqsh;
    }

    window.renderClassicGridNaqshPreview = renderP2BlueNaqsh;

    const upDiv = document.getElementById('nSub_uploaded');
    if (upDiv && !document.getElementById('arP2TopicExplorerHost')) {
      const host = document.createElement('div');
      host.id = 'arP2TopicExplorerHost';
      host.style.cssText = 'margin-top:10px; border-top:1px dashed #cbd5e1; padding-top:10px;';
      host.innerHTML = `
        <div style="font-weight:800; color:#0b4f3a; margin-bottom:6px;">📚 فیز ۲ مکمل کتابی خزانہ (علاج و مقاصد وار)</div>
        <div id="arP2TilesArea" class="ar-p2-tiles"></div>
        <div id="arP2TopicDetailArea" style="display:none;"></div>
      `;
      upDiv.appendChild(host);
      loadShardsManifest();
    }
  }

  function getBlueInputs() {
    const raw = (document.getElementById('naqshSoftInput')?.value || '786').trim();
    const num = /^\d+$/.test(raw) ? parseInt(raw, 10) : (calcAbjadPure(raw) || 786);
    const orderVal = document.getElementById('naqshTypeSel')?.value || '3';
    const kb = document.getElementById('arP2KhaliBox');
    if (kb) kb.style.display = String(orderVal).startsWith('khali') ? 'block' : 'none';
    const chaal = document.getElementById('naqshChaalSel')?.value || 'atishi';
    const show786 = document.getElementById('arP2Chk786')?.checked ?? true;
    const showMizan = document.getElementById('arP2ChkMizan')?.checked ?? false;
    const ref = window._arP2LastRef || `منتخب عبارت/عدد: «${raw}» (ابجد: ${toUrduDigits(num)})`;
    const txt = window._arP2LastText || raw;
    const maqsad = (document.getElementById('arP2KhaliMaqsad')?.value || 'مقصد').trim();
    const extrasRaw = (document.getElementById('arP2KhaliExtras')?.value || '').split(/[,،]+/).map(x => x.trim()).filter(Boolean);
    const extraNums = extrasRaw.map(x => /^\d+$/.test(x) ? Number(x) : calcAbjadPure(x)).filter(v => v > 0);
    return { num, orderVal, chaal, show786, showMizan, ref, txt, khaliOpts: { maqsad, extraNums } };
  }

  function renderP2BlueNaqsh() {
    const out = document.getElementById('classicNaqshGridOut');
    if (!out) return;
    const { num, orderVal, chaal, show786, showMizan, ref, txt, khaliOpts } = getBlueInputs();
    out.innerHTML = renderNaqshHtml(num, orderVal, chaal, show786, showMizan, ref, txt, 'arP2BlueRefBox', khaliOpts);
  }

  function openBlueFullscreen() {
    const ov = document.getElementById('arP2FsOverlay');
    if (!ov) return;
    const { num, orderVal, chaal, show786, showMizan, ref, txt, khaliOpts } = getBlueInputs();
    const fsChaal = document.getElementById('arP2FsChaal');
    const fs786 = document.getElementById('arP2Fs786');
    const fsMizan = document.getElementById('arP2FsMizan');
    fsChaal.value = normalizeChaalKey(chaal);
    fs786.checked = show786;
    fsMizan.checked = showMizan;

    const redraw = () => {
      document.getElementById('arP2FsStage').innerHTML = renderNaqshHtml(
        num, orderVal, fsChaal.value, fs786.checked, fsMizan.checked, ref, txt, 'arP2FsRefBox', khaliOpts
      );
    };
    fsChaal.onchange = redraw;
    fs786.onchange = redraw;
    fsMizan.onchange = redraw;
    redraw();
    ov.classList.add('open');
    ov.classList.remove('clean-shot');
  }

  function getMergedAppItemsForTopic(topicKey, kind) {
    const list = [];
    if (kind === 'naqsh') {
      // Crisp SVG vector special-shape Mujarrab Naqsh
      SPECIAL_VECTOR_NAQSH.filter(v => v.tp === topicKey).forEach(v => list.push({ ...v, fromApp: true }));
      // Existing Blue App SPECIAL_VAULT_NAQSH_ITEMS
      if (typeof SPECIAL_VAULT_NAQSH_ITEMS !== 'undefined') {
        Object.values(SPECIAL_VAULT_NAQSH_ITEMS).forEach(item => {
          const hay = (item.title || '') + ' ' + (item.practitionerNote || '');
          const match = (topicKey === 'jadu' && /جادو|بندش|علی/.test(hay)) ||
                        (topicKey === 'rizq' && /رزق|کاروبار/.test(hay)) ||
                        (topicKey === 'mohabbat' && /محبت|رشتہ/.test(hay)) ||
                        (topicKey === 'shifa' && /شفاء|بیماری/.test(hay)) ||
                        (topicKey === 'hisar' && /حفاظت|حصار/.test(hay));
          if (match) {
            list.push({
              id: item.id,
              t: item.title,
              c: item.practitionerNote || item.patientTariqa || '',
              s: [{ b: 'ایپ کا محفوظ شدہ مجرب نقش', p: 'خاص' }],
              fromApp: true,
              renderHtml: typeof item.renderCleanSlip === 'function' ? item.renderCleanSlip() : ''
            });
          }
        });
      }
    } else if (kind === 'wazaif' && typeof SIX_CATEGORY_QURANIC_WAZAIF !== 'undefined') {
      Object.entries(SIX_CATEGORY_QURANIC_WAZAIF).forEach(([k, w]) => {
        const hay = k + ' ' + (w.title || '') + ' ' + (w.text || '');
        const match = (topicKey === 'rizq' && /رزق|قرض|rizq/.test(hay)) ||
                      (topicKey === 'mohabbat' && /شادی|محبت|shadi/.test(hay)) ||
                      (topicKey === 'jadu' && /جادو|سحر|jadu/.test(hay)) ||
                      (topicKey === 'shifa' && /شفاء|بیماری|shifa/.test(hay)) ||
                      (topicKey === 'hisar' && /حفاظت|حصار|hifazat/.test(hay));
        if (match) {
          list.push({ id: k, t: w.title, c: w.text, b: 'ایپ کا محفوظ شدہ قرآنی وظیفہ', p: 'مجرب', fromApp: true });
        }
      });
    }
    return list;
  }

  let manifestData = null;
  async function loadShardsManifest() {
    const area = document.getElementById('arP2TilesArea');
    if (!area) return;
    try {
      manifestData = await fetchShardJson('shards/shards_manifest.json');
      area.innerHTML = manifestData.topics.map(t => `
        <div class="ar-p2-tile" onclick="window._arP2OpenTopic('${t.k}')">
          <div style="font-weight:800; color:#0b4f3a; font-size:0.9rem;">${t.l}</div>
          <div style="font-size:0.76rem; color:#475569;">نقوش: ${toUrduDigits(t.naqsh_count)} | وظائف: ${toUrduDigits(t.wazaif_count)}</div>
        </div>
      `).join('');
    } catch (e) {
      area.innerHTML = '<div style="font-size:0.82rem; color:#64748b;">شارڈز لوڈ کرنے کے لیے HTTP سرور درکار ہے۔</div>';
    }
  }

  window._arP2OpenTopic = async function (topicKey) {
    if (!manifestData) return;
    const topic = manifestData.topics.find(t => t.k === topicKey);
    if (!topic) return;
    document.getElementById('arP2TilesArea').style.display = 'none';
    const det = document.getElementById('arP2TopicDetailArea');
    det.style.display = 'block';
    det.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <strong style="color:#0b4f3a;">${topic.l}</strong>
        <button type="button" onclick="document.getElementById('arP2TopicDetailArea').style.display='none'; document.getElementById('arP2TilesArea').style.display='grid';" style="padding:4px 10px; border-radius:7px; border:1px solid #cbd5e1; background:#fff; cursor:pointer;">⬅️ تمام عنوانات</button>
      </div>
      <div style="display:flex; gap:6px; margin-bottom:8px;">
        <button type="button" id="arP2TabN" class="ar-unibtn active" style="flex:1;">نقوش (${toUrduDigits(topic.naqsh_count)})</button>
        <button type="button" id="arP2TabW" class="ar-unibtn" style="flex:1;">وظائف و اذکار (${toUrduDigits(topic.wazaif_count)})</button>
      </div>
      <input type="text" id="arP2TopicSearch" placeholder="اس عنوان میں تلاش کریں..." style="width:100%; margin-bottom:8px;">
      <div id="arP2TopicList"></div>
    `;

    let activeKind = 'naqsh';
    let items = [];
    let limit = 20;

    async function loadKind(kind) {
      activeKind = kind;
      limit = 20;
      document.getElementById('arP2TabN').classList.toggle('active', kind === 'naqsh');
      document.getElementById('arP2TabW').classList.toggle('active', kind === 'wazaif');
      const listEl = document.getElementById('arP2TopicList');
      listEl.innerHTML = '<div style="text-align:center; padding:12px;">لوڈ ہو رہا ہے...</div>';
      const mergedTop = getMergedAppItemsForTopic(topicKey, kind);
      const shards = kind === 'naqsh' ? topic.naqsh_shards : topic.wazaif_shards;
      const shardItems = shards.length ? await fetchShardJson('shards/' + shards[0].f) : [];
      items = [...mergedTop, ...shardItems];
      drawList();
    }

    function drawList() {
      const q = (document.getElementById('arP2TopicSearch').value || '').trim();
      const filtered = q ? items.filter(x => (x.t + ' ' + x.c).includes(q)) : items;
      const slice = filtered.slice(0, limit);
      const listEl = document.getElementById('arP2TopicList');
      listEl.innerHTML = slice.map((it, idx) => {
        const refId = `arP2ItemRef_${idx}`;
        const srcHtml = activeKind === 'naqsh'
          ? (it.s || []).map(s => `<div>• ${s.b} ${s.p ? `(ص ${s.p})` : ''}</div>`).join('')
          : `<div>• ${it.b || ''} ${it.p ? `(ص ${it.p})` : ''}</div>`;
        const hasVisual = Boolean(it.g || it.svg || it.renderHtml);
        return `<div class="ar-p2-card">
          <div style="font-weight:700; color:#0b4f3a; font-size:0.9rem;">
            ${it.fromApp ? '<span class="ar-p2-badge-app">مجربِ خاص (ایپ)</span>' : ''}
            ${it.t || it.nt || it.cat}
          </div>
          <div style="font-size:0.82rem; color:#334155; margin:4px 0;">${(it.c || '').slice(0, 220)}${(it.c || '').length > 220 ? '...' : ''}</div>
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.78rem;">
            <span class="ar-p2-refbtn" onclick="document.getElementById('${refId}').classList.toggle('open')">📖 حوالہ ▼</span>
            ${hasVisual ? `<button type="button" onclick="window._arP2OpenShardGrid(${idx})" style="background:#1e3a8a; color:#fff; border:none; border-radius:6px; padding:3px 9px; font-size:0.76rem; cursor:pointer;">⛶ لائیو / فل سکرین</button>` : ''}
          </div>
          <div id="${refId}" class="ar-p2-refbox">${srcHtml || 'کتابی حوالہ موجود ہے'}</div>
        </div>`;
      }).join('') + (filtered.length > limit ? `<button type="button" id="arP2MoreBtn" class="ar-unibtn" style="width:100%;">مزید ۲۰ دیکھیں</button>` : '');
      const mb = document.getElementById('arP2MoreBtn');
      if (mb) mb.onclick = () => { limit += 20; drawList(); };

      window._arP2OpenShardGrid = (idx) => {
        const it = slice[idx];
        if (!it) return;
        const ov = document.getElementById('arP2FsOverlay');
        const fsChaal = document.getElementById('arP2FsChaal');
        const fs786 = document.getElementById('arP2Fs786');
        const fsMizan = document.getElementById('arP2FsMizan');
        const redraw = () => {
          const srcHtml = (it.s || []).map(s => `${s.b} ${s.p ? `(ص ${s.p})` : ''}`).join(' | ');
          if (it.svg || it.renderHtml) {
            document.getElementById('arP2FsStage').innerHTML = `
              <div class="ar-p2-box">${fs786.checked ? '<div class="ar-p2-786">۷۸۶</div>' : ''}${it.svg || it.renderHtml}</div>
              <div class="ar-p2-meta ar-p2-fs-meta"><div>${it.t}</div><div class="ar-p2-refbtn" onclick="document.getElementById('arP2FsRefBox').classList.toggle('open')">📖 حوالہ ▼</div></div>
              <div id="arP2FsRefBox" class="ar-p2-refbox ar-p2-fs-meta">${srcHtml}</div>
            `;
            return;
          }
          let m = it.g.map(r => r.slice());
          if (m.length === m[0].length) m = applyRotation(m, fsChaal.value);
          const rows = m.map(r => `<tr>${r.map(v => `<td>${toUrduDigits(v)}</td>`).join('')}</tr>`).join('');
          document.getElementById('arP2FsStage').innerHTML = `
            <div class="ar-p2-box">${fs786.checked ? '<div class="ar-p2-786">۷۸۶</div>' : ''}<table class="ar-p2-wafq ${m.length >= 8 ? 'lg' : ''}">${rows}</table></div>
            <div class="ar-p2-meta ar-p2-fs-meta"><div>${it.t}</div><div class="ar-p2-refbtn" onclick="document.getElementById('arP2FsRefBox').classList.toggle('open')">📖 حوالہ ▼</div></div>
            <div id="arP2FsRefBox" class="ar-p2-refbox ar-p2-fs-meta">${srcHtml}</div>
          `;
        };
        fsChaal.onchange = redraw;
        fs786.onchange = redraw;
        fsMizan.onchange = redraw;
        redraw();
        ov.classList.add('open');
        ov.classList.remove('clean-shot');
      };
    }

    document.getElementById('arP2TabN').onclick = () => loadKind('naqsh');
    document.getElementById('arP2TabW').onclick = () => loadKind('wazaif');
    document.getElementById('arP2TopicSearch').oninput = drawList;
    loadKind('naqsh');
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBlueAppPhase2Integration);
  } else {
    initBlueAppPhase2Integration();
  }
})();
