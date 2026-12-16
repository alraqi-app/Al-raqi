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
      c: 'نظرِ بد، ٹوک اور بچوں کے رونے کے لیے موم جامہ کر کے گلے میں ڈالیں یا پانی پر دم کر کے پلائیں۔',
      s: [{ b: 'مجرباتِ عملیات و تعویذات', p: 'خاتمِ نظرِ بد' }],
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
      c: 'آدھے سر کے درد (شقیقہ) اور دائمی سر درد کے لیے پیشانی پر باندھیں یا کاغذ پر لکھ کر پاس رکھیں۔',
      s: [{ b: 'تحفۃ العاملین / مجرباتِ شفاء', p: 'دردِ سر' }],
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
      s: [{ b: 'مجموعۂ اعمالِ رحمانی / مجربات', p: 'حصارِ آسیب' }],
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
  const DB_NAME = 'AlRaqiPhase2ShardsDB_v2214';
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
    if (cached && (!Array.isArray(cached) || cached.length > 0)) return cached;
    let res = await fetch(path + (path.includes('?') ? '&' : '?') + 'v=2214').catch(() => null);
    if ((!res || !res.ok) && /shards\/b[123]\//.test(path)) {
      const flatPath = path.replace(/shards\/b[123]\//, 'shards/');
      res = await fetch(flatPath + (flatPath.includes('?') ? '&' : '?') + 'v=2214').catch(() => null);
    }
    if (!res || !res.ok) throw new Error('Shard fetch failed: ' + path);
    const data = await res.json();
    if (!Array.isArray(data) || data.length > 0) setCachedShard(path, data);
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

      /* Unified Library UI (Zero-Scroll + Pinned Chips + Pagination + Detail Modal) */
      .ar-lib-wrap { margin-top:4px; }
      .ar-lib-hdr { font-weight:800; color:#0b4f3a; font-size:1rem; margin-bottom:8px; display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; }
      .ar-lib-search-row { display:flex; gap:6px; margin-bottom:8px; align-items:center; }
      .ar-lib-search-row input { flex:1; padding:9px 11px; border:1.5px solid #cbd5e1; border-radius:9px; font-family:inherit; font-size:16px !important; background:#fff; }
      .ar-lib-chips { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:6px; margin-bottom:10px; }
      .ar-lib-chip { width:100%; padding:6px 5px; min-height:38px; border-radius:10px; border:1.5px solid #cbd5e1; background:#ffffff; color:#0b1936; font-family:inherit; font-size:0.80rem; font-weight:700; cursor:pointer; text-align:center; display:flex; align-items:center; justify-content:center; line-height:1.25; }
      .ar-lib-chip.active { background:#0b4f3a; color:#fff; border-color:#0b4f3a; }
      .ar-lib-chip.hot { border-color:#f59e0b; background:#fffbeb; color:#92400e; }
      .ar-lib-chip.hot.active { background:#b45309; color:#fff; border-color:#b45309; }
      .ar-p2-tiles { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:7px; margin-top:6px; margin-bottom:10px; }
      .ar-p2-tile { background:#fff; border:1.5px solid #cbd5e1; border-right:4px solid #0b4f3a; border-radius:10px; padding:8px 10px; cursor:pointer; text-align:right; }
      .ar-p2-tile:hover { background:#f0fdf4; border-color:#0b4f3a; }
      .ar-p2-card { background:#fff; border:1px solid #cbd5e1; border-right:3px solid #1e3a8a; border-radius:10px; padding:9px 12px; margin-bottom:7px; text-align:right; cursor:pointer; transition:background 0.15s; }
      .ar-p2-card:hover { background:#f8fafc; }
      .ar-p2-badge-app { display:inline-block; background:#fef3c7; color:#92400e; border:1px solid #fcd34d; border-radius:999px; padding:1px 7px; font-size:0.7rem; font-weight:700; margin-left:4px; }
      .ar-lib-pager { display:grid; grid-template-columns:1fr auto 1fr; align-items:center; gap:8px; margin-top:10px; padding:8px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; }
      .ar-lib-pager button { width:100%; min-height:38px; padding:6px 10px; border-radius:8px; border:1.5px solid #cbd5e1; background:#fff; color:#0f172a; font-family:inherit; font-size:0.84rem; font-weight:700; cursor:pointer; display:flex; align-items:center; justify-content:center; }
      .ar-lib-pager button:disabled { opacity:0.4; cursor:not-allowed; }
      .ar-lib-modal { position:fixed; inset:0; background:rgba(2,6,23,0.68); z-index:99990; display:none; align-items:center; justify-content:center; padding:10px; }
      .ar-lib-modal.open { display:flex; }
      .ar-lib-modal-box { background:#fff; border:2px solid #d4af37; border-radius:14px; width:100%; max-width:680px; max-height:92vh; overflow-y:auto; padding:16px; text-align:right; box-shadow:0 20px 50px rgba(0,0,0,0.35); position:relative; }
      .ar-lib-modal-hdr { display:flex; justify-content:space-between; align-items:flex-start; gap:8px; border-bottom:1.5px solid #e2e8f0; padding-bottom:10px; margin-bottom:12px; }
      .ar-lib-modal-body { font-size:1rem; line-height:2.05; color:#0f172a; white-space:pre-wrap; margin-bottom:12px; }
      .ar-lib-modal-ref { background:#f8fafc; border:1px solid #cbd5e1; border-radius:9px; padding:8px 11px; font-size:0.84rem; line-height:1.8; color:#334155; margin-bottom:12px; }
      .ar-lib-modal-acts { display:grid; grid-template-columns:repeat(2, 1fr); gap:8px; margin-top:10px; }
      .ar-lib-modal-acts button { padding:9px 10px; border-radius:9px; border:none; font-family:inherit; font-size:0.86rem; font-weight:700; cursor:pointer; color:#fff; }
      .ar-lib-modal.clean-shot { background:#fff; padding:12px; }
      .ar-lib-modal.clean-shot .ar-lib-modal-box { border:2px solid #0f172a; box-shadow:none; max-height:none; }
      .ar-lib-modal.clean-shot .ar-lib-modal-acts, .ar-lib-modal.clean-shot .ar-lib-modal-close { display:none !important; }
      .ar-lib-shot-exit { display:none; position:fixed; bottom:12px; left:12px; background:rgba(15,23,42,0.18); color:#0f172a; border:none; border-radius:999px; padding:6px 13px; font-size:0.78rem; cursor:pointer; z-index:99995; }
      .ar-lib-modal.clean-shot .ar-lib-shot-exit { display:block; }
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
        <label style="font-size:0.82rem; cursor:pointer;"><input type="checkbox" id="arP2Fs786" checked> 786 لگائیں</label>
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

  function ensureDetailModal() {
    if (document.getElementById('arUnifiedItemModal')) return;
    const m = document.createElement('div');
    m.id = 'arUnifiedItemModal';
    m.className = 'ar-lib-modal';
    m.innerHTML = `
      <div class="ar-lib-modal-box">
        <div class="ar-lib-modal-hdr">
          <div>
            <div id="arModBadge" style="font-size:0.76rem; color:#0b4f3a; font-weight:700; margin-bottom:2px;"></div>
            <div id="arModTitle" style="font-size:1.08rem; font-weight:800; color:#1e3a8a;"></div>
          </div>
          <button type="button" class="ar-lib-modal-close" id="arModCloseBtn" style="background:#e2e8f0; color:#0f172a; border:none; border-radius:8px; padding:5px 11px; font-weight:700; cursor:pointer;">✕</button>
        </div>
        <div id="arModVisual" style="text-align:center; margin-bottom:10px;"></div>
        <div id="arModBody" class="ar-lib-modal-body"></div>
        <div id="arModRef" class="ar-lib-modal-ref"></div>
        <div class="ar-lib-modal-acts">
          <button type="button" id="arModReportBtn" style="background:#065f46;">📋 رپورٹ کارڈ میں بھیجیں</button>
          <button type="button" id="arModWaBtn" style="background:#16a34a;">💬 واٹس ایپ / کاپی</button>
          <button type="button" id="arModShotBtn" style="background:#1e3a8a;">📸 صاف اسکرین شاٹ</button>
          <button type="button" id="arModPrintBtn" style="background:#475569;">🖨️ پرنٹ</button>
        </div>
        <button type="button" id="arModFsGridBtn" style="display:none; width:100%; margin-top:8px; padding:9px; border-radius:9px; border:none; background:#b45309; color:#fff; font-family:inherit; font-weight:700; cursor:pointer;">⛶ فل سکرین لائیو نقش (چال / 786)</button>
      </div>
      <button type="button" id="arModExitShotBtn" class="ar-lib-shot-exit">👁️ واپس</button>
    `;
    document.body.appendChild(m);
    document.getElementById('arModCloseBtn').onclick = () => m.classList.remove('open', 'clean-shot');
    document.getElementById('arModExitShotBtn').onclick = () => m.classList.remove('clean-shot');
    document.getElementById('arModShotBtn').onclick = () => m.classList.add('clean-shot');
    m.onclick = (e) => { if (e.target === m && !m.classList.contains('clean-shot')) m.classList.remove('open'); };
  }

  function renderNaqshHtml(num, orderVal, chaal, show786, showMizan, sourceRef, textForZul, refId, khaliOpts) {
    const strVal = String(orderVal);
    const isZul = strVal.startsWith('zul');
    const isKhali = strVal.startsWith('khali');
    const order = parseInt(strVal.replace(/\D/g, ''), 10) || 3;
    const normChaal = normalizeChaalKey(chaal);
    let mat;
    if (isKhali) {
      mat = generateKhaliUlBatn(order, num, normChaal, khaliOpts || {});
    } else if (isZul) {
      const tk = splitTextForGrid(textForZul || '', order * order);
      mat = rotateMatrix(tk, normChaal);
    } else {
      mat = generateAwfaq(order, num, normChaal);
    }
    const n = mat.length;
    const isLg = n >= 8;
    const rowsHtml = mat.map(row => {
      const cells = row.map(val => {
        if (val && typeof val === 'object' && val.__maqsad) {
          return `<td class="maqsad-cell">${val.text}</td>`;
        }
        return `<td>${typeof val === 'number' ? toUrduDigits(val) : val}</td>`;
      }).join('');
      const rSum = showMizan && !isZul && !isKhali ? `<td class="sum">${toUrduDigits(row.reduce((a, b) => a + (Number(b) || 0), 0))}</td>` : '';
      return `<tr>${cells}${rSum}</tr>`;
    }).join('');
    let colRow = '';
    if (showMizan && !isZul && !isKhali) {
      const cols = Array.from({ length: n }, (_, c) => `<td class="sum">${toUrduDigits(mat.reduce((s, r) => s + (Number(r[c]) || 0), 0))}</td>`).join('');
      colRow = `<tr>${cols}<td class="sum">✓</td></tr>`;
    }
    const chaalLabel = { atishi: 'آتشی', badi: 'بادی', aabi: 'آبی', khaki: 'خاکی' }[normChaal] || 'آتشی';
    const typeLabel = isKhali ? `خالی البطن (${toUrduDigits(n)}×${toUrduDigits(n)})` : (isZul ? `ذوالکتابت (${toUrduDigits(n)}×${toUrduDigits(n)})` : `${toUrduDigits(n)}×${toUrduDigits(n)}`);
    const rid = refId || 'arP2RefBox_' + Math.random().toString(36).slice(2, 7);
    return `
      <div class="ar-p2-box">
        ${show786 ? '<div class="ar-p2-786">۷۸۶</div>' : ''}
        <table class="ar-p2-wafq ${isLg ? 'lg' : ''}">${rowsHtml}${colRow}</table>
      </div>
      <div class="ar-p2-meta">
        <span>نقش: ${typeLabel} | چال: ${chaalLabel}</span>
        <span class="ar-p2-refbtn" onclick="document.getElementById('${rid}').classList.toggle('open')">📖 حوالہ و تفصیل ▼</span>
      </div>
      <div id="${rid}" class="ar-p2-refbox">${sourceRef || 'مستند قواعدِ اوفاق کے مطابق مرتب'}</div>
    `;
  }

  // Point 7 & 10: Interactive Chaal Switcher + Inline Raw-Number Naqsh Grid Parser
  const THEMATIC_AYAH_SETS_V2219 = {
    shifa: {
      label: 'آیاتِ شفاء (۶ آیات)',
      ayahs: [
        { ref: 'التوبة: ۱۴', ar: 'وَيَشْفِ صُدُورَ قَوْمٍ مُّؤْمِنِينَ' },
        { ref: 'يونس: ۵۷', ar: 'وَشِفَاءٌ لِّمَا فِي الصُّدُورِ وَهُدًى وَرَحْمَةٌ لِّلْمُؤْمِنِينَ' },
        { ref: 'النحل: ۶۹', ar: 'فِيهِ شِفَاءٌ لِّلنَّاسِ إِنَّ فِي ذَٰلِكَ لَآيَةً لِّقَوْمٍ يَتَفَكَّرُونَ' },
        { ref: 'الإسراء: ۸۲', ar: 'وَنُنَزِّلُ مِنَ الْقُرْآنِ مَا هُوَ شِفَاءٌ وَرَحْمَةٌ لِّلْمُؤْمِنِينَ' },
        { ref: 'الشعراء: ۸۰', ar: 'وَإِذَا مَرِضْتُ فَهُوَ يَشْفِينِ' },
        { ref: 'فصلت: ۴۴', ar: 'قُلْ هُوَ لِلَّذِينَ آمَنُوا هُدًى وَشِفَاءٌ' }
      ]
    },
    sihr: {
      label: 'آیاتِ سحر / جادو توڑ',
      ayahs: [
        { ref: 'الأعراف: ۱۱۷-۱۱۸', ar: 'فَوَقَعَ الْحَقُّ وَبَطَلَ مَا كَانُوا يَعْمَلُونَ' },
        { ref: 'يونس: ۸۱', ar: 'مَا جِئْتُم بِهِ السِّحْرُ إِنَّ اللَّهَ سَيُبْطِلُهُ إِنَّ اللَّهَ لَا يُصْلِحُ عَمَلَ الْمُفْسِدِينَ' },
        { ref: 'يونس: ۸۲', ar: 'وَيُحِقُّ اللَّهُ الْحَقَّ بِكَلِمَاتِهِ وَلَوْ كَرِهَ الْمُجْرِمُونَ' },
        { ref: 'طٰہٰ: ۶۹', ar: 'إِنَّمَا صَنَعُوا كَيْدُ سَاحِرٍ وَلَا يُفْلِحُ السَّاحِرُ حَيْثُ أَتَىٰ' }
      ]
    },
    nazar: {
      label: 'آیاتِ نظرِ بد',
      ayahs: [
        { ref: 'القلم: ۵۱', ar: 'وَإِن يَكَادُ الَّذِينَ كَفَرُوا لَيُزْلِقُونَكَ بِأَبْصَارِهِمْ لَمَّا سَمِعُوا الذِّكْرَ' },
        { ref: 'الملك: ۳-۴', ar: 'فَارْجِعِ الْبَصَرَ هَلْ تَرَىٰ مِن فُطُورٍ ثُمَّ ارْجِعِ الْبَصَرَ كَرَّتَيْنِ يَنقَلِبْ إِلَيْكَ الْبَصَرُ خَاسِئًا وَهُوَ حَسِيرٌ' },
        { ref: 'الفلق: ۱-۵', ar: 'قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ مِن شَرِّ مَا خَلَقَ وَمِن شَرِّ غَاسِقٍ إِذَا وَقَبَ وَمِن شَرِّ النَّفَّاثَاتِ فِي الْعُقَدِ وَمِن شَرِّ حَاسِدٍ إِذَا حَسَدَ' }
      ]
    },
    hifazat: {
      label: 'آیاتِ حفاظت و حرس',
      ayahs: [
        { ref: 'آیت الکرسی (البقرة: ۲۵۵)', ar: 'اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ وَلَا يَؤُودُهُ حِفْظُهُمَا وَهُوَ الْعَلِيُّ الْعَظِيمُ' },
        { ref: 'الحجر: ۹', ar: 'إِنَّا نَحْنُ نَزَّلْنَا الذِّكْرَ وَإِنَّا لَهُ لَحَافِظُونَ' },
        { ref: 'يوسف: ۶۴', ar: 'فَاللَّهُ خَيْرٌ حَافِظًا وَهُوَ أَرْحَمُ الرَّاحِمِينَ' },
        { ref: 'التوبة: ۱۲۹', ar: 'حَسْبِيَ اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ عَلَيْهِ تَوَكَّلْتُ وَهُوَ رَبُّ الْعَرْشِ الْعَظِيمِ' }
      ]
    },
    rizq: {
      label: 'آیاتِ رزق و برکت',
      ayahs: [
        { ref: 'الطلاق: ۲-۳', ar: 'وَمَن يَتَّقِ اللَّهَ يَجْعَل لَّهُ مَخْرَجًا وَيَرْزُقْهُ مِنْ حَيْثُ لَا يَحْتَسِبُ' },
        { ref: 'الذاريات: ۵۸', ar: 'إِنَّ اللَّهَ هُوَ الرَّزَّاقُ ذُو الْقُوَّةِ الْمَتِينُ' },
        { ref: 'آل عمران: ۲۶-۲۷', ar: 'تُؤْتِي الْمُلْكَ مَن تَشَاءُ وَتَرْزُقُ مَن تَشَاءُ بِغَيْرِ حِسَابٍ' }
      ]
    }
  };

  function parseInlineNaqshV2219(rawText, existingGrid) {
    let txt = String(rawText || '');
    let sar = '786';
    let ibarat = '';
    let grid = Array.isArray(existingGrid) && existingGrid.length ? existingGrid : null;

    const sarM = txt.match(/سرِ\s*نقش\s*[:\s]*([^\)\n،*]+)/);
    if (sarM && sarM[1]) sar = sarM[1].replace(/[()]/g, '').trim();

    const ibM = txt.match(/نیچے\s*عبارت\s*[:：]\s*([^\n*]+)/);
    if (ibM && ibM[1]) ibarat = ibM[1].trim();

    const naqshBlockRe = /\*?\s*نقش\s*\(([^)]+)\)\s*[:：]?\s*([0-9۰-۹\s()*]+)/g;
    let m;
    while ((m = naqshBlockRe.exec(txt)) !== null) {
      const meta = m[1] || '';
      const numsRaw = (m[2] || '').replace(/[()]/g, ' ').replace(/\*/g, ' ');
      const nums = numsRaw.match(/\d+/g) || [];
      let order = 0;
      const ordM = meta.match(/(\d+)\s*[×xX]\s*(\d+)/);
      if (ordM) order = parseInt(ordM[1], 10);
      else if (/مثلث/.test(meta)) order = 3;
      else if (/مربع/.test(meta)) order = 4;
      else if (/مخمس/.test(meta)) order = 5;
      else if (/مسدس/.test(meta)) order = 6;
      else if (/مسبع/.test(meta)) order = 7;

      if (order >= 3 && nums.length >= order * order) {
        const sliced = nums.slice(0, order * order);
        const built = [];
        for (let r = 0; r < order; r++) built.push(sliced.slice(r * order, (r + 1) * order));
        if (!grid) grid = built;
      }
    }
    const cleanText = txt
      .replace(/\*?\s*نقش\s*\([^)]+\)\s*[:：]?\s*[0-9۰-۹\s()*]+(?:\([^)]*\))?/g, '')
      .replace(/نیچے\s*عبارت\s*[:：]\s*[^\n*]+/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    return { grid, sar, ibarat, cleanText };
  }

  function renderBoxedGridWithChaalV2219(grid, sar, ibarat, chaalKey, uid) {
    if (!Array.isArray(grid) || !grid.length) return '';
    const norm = normalizeChaalKey(chaalKey || 'atishi');
    const rotated = applyRotation(grid.map(r => r.slice()), norm);
    const chaalLbl = { atishi: 'آتشی', badi: 'بادی', aabi: 'آبی', khaki: 'خاکی' }[norm] || 'آتشی';
    const gRows = rotated.map(r =>
      `<tr>${r.map(v => `<td style="border:1.5px solid #0f172a; padding:5px 9px; text-align:center; font-weight:800; font-size:0.92rem; font-family:system-ui,sans-serif; min-width:36px;">${String(v)}</td>`).join('')}</tr>`
    ).join('');
    const gid = uid || ('arNg_' + Math.random().toString(36).slice(2, 8));
    window._arGridStoreV2219 = window._arGridStoreV2219 || {};
    window._arGridStoreV2219[gid] = { grid, sar, ibarat };

    return `
      <div id="${gid}_wrap" style="text-align:center; margin:8px 0;" onclick="event.stopPropagation();">
        <div style="display:inline-block; background:#fffdf5; border:2px solid #0f172a; border-radius:10px; padding:8px 12px; max-width:100%; overflow-x:auto;">
          <div style="font-size:0.82rem; font-weight:800; color:#0f172a; margin-bottom:4px;">${String(sar || '786').replace(/</g,'&lt;')}</div>
          <table style="border-collapse:collapse; margin:0 auto; direction:ltr;">${gRows}</table>
          ${ibarat ? `<div style="font-size:0.84rem; font-weight:700; color:#065f46; margin-top:6px; border-top:1px dashed #cbd5e1; padding-top:4px;">${String(ibarat).replace(/</g,'&lt;')}</div>` : ''}
        </div>
        <div style="margin-top:6px; display:flex; justify-content:center; gap:4px; flex-wrap:wrap; align-items:center;">
          <span style="font-size:0.74rem; font-weight:800; color:#1e3a8a;">چال (${chaalLbl}):</span>
          ${['atishi','badi','aabi','khaki'].map(ck => {
            const lbl = { atishi:'آتشی', badi:'بادی', aabi:'آبی', khaki:'خاکی' }[ck];
            const act = ck === norm;
            return `<button type="button" onclick="window.switchCardGridChaalV2219('${gid}','${ck}')" style="padding:2px 8px; border-radius:6px; border:1px solid ${act ? '#1e3a8a' : '#cbd5e1'}; background:${act ? '#1e3a8a' : '#fff'}; color:${act ? '#fff' : '#0f172a'}; font-size:0.72rem; font-weight:800; cursor:pointer; font-family:inherit;">${lbl}</button>`;
          }).join('')}
        </div>
      </div>
    `;
  }

  window.switchCardGridChaalV2219 = function(gid, ck) {
    const st = window._arGridStoreV2219 && window._arGridStoreV2219[gid];
    const el = document.getElementById(gid + '_wrap');
    if (!st || !el) return;
    const html = renderBoxedGridWithChaalV2219(st.grid, st.sar, st.ibarat, ck, gid);
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    if (tmp.firstElementChild) el.replaceWith(tmp.firstElementChild);
  };

  function initBlueAppPhase2Integration() {
    injectPhase2Styles();
    ensureFullscreenOverlay();
    ensureDetailModal();

    const typeSel = document.getElementById('naqshTypeSel');
    const chaalSel = document.getElementById('naqshChaalSel');
    if (typeSel && !document.getElementById('arP2SoftToolbar')) {
      typeSel.innerHTML = `
        <optgroup label="اوفاقِ عددی (مکمل چال و کسر)">
          <option value="3">مثلث (3×3)</option>
          <option value="4">مربع (4×4)</option>
          <option value="5">مخمس (5×5)</option>
          <option value="6">مسدس (6×6)</option>
          <option value="7">مسبع (7×7)</option>
          <option value="8">مثمن (8×8)</option>
          <option value="9">متسع (9×9)</option>
          <option value="10">معشر (10×10)</option>
        </optgroup>
        <optgroup label="نقشِ ذوالکتابت (آیات / اسماء)">
          <option value="zul_3">ذوالکتابت مثلث (3×3)</option>
          <option value="zul_4">ذوالکتابت مربع (4×4)</option>
          <option value="zul_5">ذوالکتابت مخمس (5×5)</option>
          <option value="zul_6">ذوالکتابت مسدس (6×6)</option>
          <option value="zul_7">ذوالکتابت مسبع (7×7)</option>
          <option value="zul_8">ذوالکتابت مثمن (8×8)</option>
          <option value="zul_9">ذوالکتابت متسع (9×9)</option>
          <option value="zul_10">ذوالکتابت معشر (10×10)</option>
        </optgroup>
        <optgroup label="خالی البطن (مرکز برائے مقصد)">
          <option value="khali_3">مثلث خالی البطن (3×3)</option>
          <option value="khali_5">مخمس خالی البطن (5×5)</option>
          <option value="khali_7">مسبع خالی البطن (7×7)</option>
        </optgroup>
      `;

      const bar = document.createElement('div');
      bar.id = 'arP2SoftToolbar';
      bar.style.cssText = 'margin:8px 0; display:flex; flex-direction:column; gap:7px;';
      bar.innerHTML = `
        <div id="arP2KhaliBox" style="display:none; background:#fffbeb; border:1px solid #fcd34d; border-radius:8px; padding:8px;">
          <div style="font-size:0.8rem; font-weight:700; color:#92400e; margin-bottom:4px;">خالی البطن — مرکزی خانہ برائے مقصد و اضافی اعداد:</div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">
            <input type="text" id="arP2KhaliMaqsad" placeholder="مرکزی مقصد (مثلاً شفاء / رزق)" value="مقصد">
            <input type="text" id="arP2KhaliExtras" placeholder="اضافی آیات/اعداد (کوما سے الگ)">
          </div>
        </div>
        <div style="background:#eff6ff; border:1.5px solid #93c5fd; border-radius:9px; padding:8px;">
          <div style="font-size:0.8rem; font-weight:800; color:#1e3a8a; margin-bottom:5px;">📖 موضوعاتی قرآنی آیات کے مجموعے (مجموعی یا سنگل آیت کا نقش):</div>
          <div style="display:grid; grid-template-columns:1fr auto; gap:6px; margin-bottom:6px;">
            <select id="arP2ThemeSetSel">
              <option value="">-- موضوعاتی آیات منتخب کریں --</option>
              ${Object.keys(THEMATIC_AYAH_SETS_V2219).map(k => `<option value="${k}">${THEMATIC_AYAH_SETS_V2219[k].label}</option>`).join('')}
            </select>
            <button type="button" id="arP2ThemeWholeBtn" style="background:#1e3a8a; color:#fff; border:none; border-radius:8px; padding:6px 10px; font-weight:800; cursor:pointer; white-space:nowrap;">مجموعی نقش</button>
          </div>
          <select id="arP2ThemeAyahSel" style="width:100%;"><option value="">-- یا اس مجموعے سے کوئی ایک آیت منتخب کریں --</option></select>
        </div>
        <div style="display:grid; grid-template-columns:1fr auto; gap:6px; align-items:center;">
          <select id="arP2SurahSel"><option value="">📖 سورت منتخب کریں (114)...</option></select>
          <button type="button" id="arP2WholeSurahBtn" style="background:#065f46; color:#fff; border:none; border-radius:8px; padding:7px 11px; font-weight:800; cursor:pointer; white-space:nowrap;">پوری سورت</button>
        </div>
        <div>
          <select id="arP2AyahSel" style="width:100%;"><option value="">آیت منتخب کریں...</option></select>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">
          <select id="arP2AsmaHusnaSel"><option value="">✨ اسمائے حسنیٰ (99)...</option></select>
          <select id="arP2AsmaNabiSel"><option value="">🌙 اسمائے نبی ﷺ (99)...</option></select>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:10px; align-items:center; justify-content:space-between;">
          <div style="display:flex; gap:10px;">
            <label style="font-size:0.84rem; cursor:pointer;"><input type="checkbox" id="arP2Chk786" checked> 786</label>
            <label style="font-size:0.84rem; cursor:pointer;"><input type="checkbox" id="arP2ChkMizan"> میزانِ ضلع</label>
          </div>
          <button type="button" id="arP2OpenFsBtn" style="background:#0b4f3a; color:#fff; border:none; border-radius:8px; padding:6px 12px; font-weight:700; cursor:pointer;">⛶ فل سکرین + اسکرین شاٹ</button>
        </div>
      `;
      chaalSel.parentElement.insertAdjacentElement('afterend', bar);

      const tSetSel = document.getElementById('arP2ThemeSetSel');
      const tAyahSel = document.getElementById('arP2ThemeAyahSel');
      const tWholeBtn = document.getElementById('arP2ThemeWholeBtn');
      if (tSetSel && tAyahSel) {
        tSetSel.onchange = () => {
          const k = tSetSel.value;
          const obj = THEMATIC_AYAH_SETS_V2219[k];
          if (!obj) {
            tAyahSel.innerHTML = '<option value="">-- یا اس مجموعے سے کوئی ایک آیت منتخب کریں --</option>';
            return;
          }
          tAyahSel.innerHTML = '<option value="">-- اس مجموعے کی کوئی ایک آیت منتخب کریں --</option>' +
            obj.ayahs.map((a, i) => `<option value="${i}">${a.ref} — ${a.ar.slice(0, 32)}...</option>`).join('');
          const combinedAr = obj.ayahs.map(a => a.ar).join(' ');
          const abj = calcAbjadPure(combinedAr);
          const inp = document.getElementById('naqshSoftInput');
          if (inp) inp.value = String(abj);
          window._arP2LastRef = obj.label + ' — مجموعی نقش (کل ابجد: ' + abj + ')';
          window._arP2LastText = combinedAr;
          renderP2BlueNaqsh();
        };
        tAyahSel.onchange = () => {
          const k = tSetSel.value;
          const obj = THEMATIC_AYAH_SETS_V2219[k];
          const idx = parseInt(tAyahSel.value, 10);
          if (!obj || isNaN(idx) || !obj.ayahs[idx]) return;
          const a = obj.ayahs[idx];
          const abj = calcAbjadPure(a.ar);
          const inp = document.getElementById('naqshSoftInput');
          const curType = document.getElementById('naqshTypeSel')?.value || '3';
          if (inp) inp.value = String(curType).startsWith('zul') ? a.ar : String(abj);
          window._arP2LastRef = obj.label + ' — ' + a.ref + ' (ابجد: ' + abj + ')';
          window._arP2LastText = a.ar;
          renderP2BlueNaqsh();
        };
        if (tWholeBtn) {
          tWholeBtn.onclick = () => {
            if (!tSetSel.value) { if (window.showToast) window.showToast('پہلے اوپر سے موضوع منتخب کریں'); return; }
            tSetSel.onchange();
          };
        }
      }

      let loadedSurahAyahs = [];
      const applyValueToSoftInput = (abjVal, textVal, refText) => {
        const inp = document.getElementById('naqshSoftInput');
        const curType = document.getElementById('naqshTypeSel')?.value || '3';
        const isZulMode = String(curType).startsWith('zul');
        const cleanZulText = String(textVal || '').replace(/ﷺ/g, '').trim();
        if (inp) inp.value = (isZulMode && cleanZulText) ? cleanZulText : String(abjVal || cleanZulText || '786');
        window._arP2LastRef = refText || '';
        window._arP2LastText = textVal || String(abjVal || '');
        renderP2BlueNaqsh();
      };

      const applyWholeSurahAbjad = (num) => {
        if (!num || typeof QURAN_114_SURAHS === 'undefined') return false;
        const s = QURAN_114_SURAHS.find(x => Number(x.num) === Number(num));
        if (!s) return false;
        const abj = s.totalAbjad || s.abjad || calcAbjadPure(s.name || s.urdu || '');
        if (!abj) return false;
        applyValueToSoftInput(abj, s.name || s.urdu, `قرآنِ کریم: ${s.urdu} — پوری سورت (مجموعی ابجد: ${String(abj)})`);
        if (typeof window.showToast === 'function') window.showToast(`✅ ${s.urdu} کا مجموعی عدد (${String(abj)}) منتقل ہو گیا`);
        return true;
      };

      const populateP2SoftPickers = () => {
        const sSel = document.getElementById('arP2SurahSel');
        if (sSel && sSel.options.length <= 1 && typeof QURAN_114_SURAHS !== 'undefined' && Array.isArray(QURAN_114_SURAHS)) {
          sSel.innerHTML = '<option value="">📖 سورت منتخب کریں (114)...</option>' +
            QURAN_114_SURAHS.map(s => `<option value="${s.num}">${String(s.num)}. ${s.urdu} (${String(s.ayahs)})</option>`).join('');
        }
        const hs = document.getElementById('arP2AsmaHusnaSel');
        if (hs && hs.options.length <= 1 && typeof FULL_ASMA_LIST !== 'undefined' && Array.isArray(FULL_ASMA_LIST)) {
          hs.innerHTML = '<option value="">✨ اسمائے حسنیٰ (99)...</option>' +
            FULL_ASMA_LIST.map(a => `<option value="${a.abjad}|${a.name}">${String(a.id)}. ${a.name} (${String(a.abjad)})</option>`).join('');
        }
        const ns = document.getElementById('arP2AsmaNabiSel');
        if (ns && ns.options.length <= 1 && typeof window.FULL_99_ASMA_UN_NABI_V45 !== 'undefined' && Array.isArray(window.FULL_99_ASMA_UN_NABI_V45)) {
          ns.innerHTML = '<option value="">🌙 اسمائے نبی ﷺ (99)...</option>' +
            window.FULL_99_ASMA_UN_NABI_V45.map(a => `<option value="${a.abjad}|${a.name}">${String(a.id)}. ${a.name} (${String(a.abjad)})</option>`).join('');
        }
      };
      window.populateP2SoftPickers = populateP2SoftPickers;
      if (typeof window.ensurePackLoaded === 'function' && (typeof window.FULL_99_ASMA_UN_NABI_V45 === 'undefined' || typeof FULL_ASMA_LIST === 'undefined')) {
        try { window.ensurePackLoaded('maktaba').then(() => populateP2SoftPickers()); } catch (e) {}
      }
      populateP2SoftPickers();

      // Retry until lazy-loaded alraqi_pack_maktaba.js populates all 3 pickers
      const _p2PickerTimer = setInterval(() => {
        populateP2SoftPickers();
        const sSel = document.getElementById('arP2SurahSel');
        const hs = document.getElementById('arP2AsmaHusnaSel');
        const ns = document.getElementById('arP2AsmaNabiSel');
        if (sSel && sSel.options.length > 10 && hs && hs.options.length > 10 && ns && ns.options.length > 10) {
          clearInterval(_p2PickerTimer);
        }
      }, 600);

      const sSel = document.getElementById('arP2SurahSel');
      const aSel = document.getElementById('arP2AyahSel');
      const wholeBtn = document.getElementById('arP2WholeSurahBtn');

      if (wholeBtn) {
        wholeBtn.onclick = () => {
          const num = parseInt(sSel?.value || '0', 10);
          if (!num) {
            if (typeof window.showToast === 'function') window.showToast('پہلے سورت منتخب کریں');
            return;
          }
          if (aSel) aSel.value = 'all';
          applyWholeSurahAbjad(num);
        };
      }

      if (sSel && aSel) {
        sSel.onchange = () => {
          const num = parseInt(sSel.value, 10);
          loadedSurahAyahs = [];
          if (!num) {
            aSel.innerHTML = '<option value="">آیت منتخب کریں...</option>';
            return;
          }
          const s = (typeof QURAN_114_SURAHS !== 'undefined') ? QURAN_114_SURAHS.find(x => Number(x.num) === num) : null;
          const totalAbj = s ? (s.totalAbjad || s.abjad || 0) : 0;
          aSel.innerHTML = `<option value="">-- آیات لوڈ ہو رہی ہیں... --</option>`;
          // Immediately apply whole-surah abjad so user gets instant result even offline
          applyWholeSurahAbjad(num);
          if (typeof window.getSurahAyahsList === 'function') {
            window.getSurahAyahsList(num, (ayahs) => {
              loadedSurahAyahs = Array.isArray(ayahs) ? ayahs : [];
              aSel.innerHTML = `<option value="">-- آیت منتخب کریں (کل ${loadedSurahAyahs.length}) --</option>` +
                loadedSurahAyahs.map(x => `<option value="${x.n}">آیت ${String(x.n)} — ${String(x.t || '').slice(0, 34)}...</option>`).join('');
            });
          }
        };

        aSel.onchange = () => {
          const num = parseInt(sSel.value, 10);
          if (!num) return;
          if (aSel.value === 'all' || !aSel.value) {
            applyWholeSurahAbjad(num);
            return;
          }
          const aNum = parseInt(aSel.value, 10);
          const s = (typeof QURAN_114_SURAHS !== 'undefined') ? QURAN_114_SURAHS.find(x => Number(x.num) === num) : null;
          const ay = loadedSurahAyahs.find(x => Number(x.n) === aNum);
          if (!ay) return;
          const abj = calcAbjadPure(ay.t);
          applyValueToSoftInput(abj, ay.t, `قرآنِ کریم: ${s ? s.urdu : ('سورت ' + num)} (آیت ${String(aNum)}) — «${ay.t}» (ابجد: ${String(abj)})`);
          if (typeof window.showToast === 'function') window.showToast(`✅ آیت ${String(aNum)} منتقل ہو گئی (ابجد: ${String(abj)})`);
        };
      }

      const hs = document.getElementById('arP2AsmaHusnaSel');
      if (hs) {
        hs.onchange = () => {
          if (!hs.value) return;
          const [abj, nm] = hs.value.split('|');
          applyValueToSoftInput(abj, nm, `اسمائے حسنیٰ: ${nm} (${String(abj)})`);
          if (typeof window.showToast === 'function') window.showToast(`✅ ${nm} (${String(abj)}) منتقل ہو گیا`);
        };
      }

      const ns = document.getElementById('arP2AsmaNabiSel');
      if (ns) {
        ns.onchange = () => {
          if (!ns.value) return;
          const [abj, nm] = ns.value.split('|');
          applyValueToSoftInput(abj, nm, `اسمائے نبی ﷺ: ${nm} (${String(abj)})`);
          if (typeof window.showToast === 'function') window.showToast(`✅ ${nm} (${String(abj)}) منتقل ہو گیا`);
        };
      }

      document.getElementById('arP2Chk786').onchange = renderP2BlueNaqsh;
      document.getElementById('arP2ChkMizan').onchange = renderP2BlueNaqsh;
      document.getElementById('arP2OpenFsBtn').onclick = openBlueFullscreen;
      document.getElementById('arP2KhaliMaqsad').oninput = renderP2BlueNaqsh;
      document.getElementById('arP2KhaliExtras').oninput = renderP2BlueNaqsh;
    }

    window.renderClassicGridNaqshPreview = renderP2BlueNaqsh;

    // Cleanly separate Wazaif (#fpane_wazaif) and Naqsh (#nSub_uploaded) into Unified Paginated Libraries
    const wPane = document.getElementById('fpane_wazaif');
    if (wPane && !document.getElementById('arUnifiedWazaifHost')) {
      ['wazaifUnifiedSearch', 'wazaifFolderList'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
      });
      const wHost = document.createElement('div');
      wHost.id = 'arUnifiedWazaifHost';
      wHost.className = 'ar-lib-wrap';
      wPane.appendChild(wHost);
      mountUnifiedLibrary('wazaif', wHost);
    }

    /* [v2.2.07] #nSub_uploaded stays pure for camera/gallery uploaded Naqsh; 16,216 book Naqsh live inside ✨ مجربات */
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
    const ref = window._arP2LastRef || `منتخب عبارت/عدد: «${raw}» (ابجد: ${String(num)})`;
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

  function classifyTopicKey(hay) {
    if (/سحر مسلسل|سحرِ مسلسل|تجدید سحر|جادو|سحر|jadu/.test(hay)) return 'jadu';
    if (/نظر|حسد|nazar/.test(hay)) return 'nazar';
    if (/جنات|آسیب|همزاد|شیاطین|jinn/.test(hay)) return 'jinn';
    if (/بندش|رکاوٹ|عقد|bandish/.test(hay)) return 'bandish';
    if (/بخار|تپ|bukhar/.test(hay)) return 'bukhar';
    if (/سر درد|درد سر|شقیقہ/.test(hay)) return 'sardard';
    if (/کمر|درد کمر|پشت/.test(hay)) return 'kamardard';
    if (/رزق|کاروبار|قرض|دولت|rizq/.test(hay)) return 'rizq';
    if (/شادی|محبت|نکاح|حب|رشتہ|shadi|mohabbat/.test(hay)) return 'mohabbat';
    if (/حفاظت|حصار|امن|hifazat/.test(hay)) return 'hisar';
    if (/شفاء|بیماری|مرض|درد|shifa/.test(hay)) return 'shifa';
    return 'general';
  }

  function getAllMergedLegacyItems(kind) {
    const list = [];
    const seen = new Set();
    const pushItem = (it) => {
      const key = (it.t || '') + '|' + (it.c || '').slice(0, 40);
      if (!it.t || seen.has(key)) return;
      seen.add(key);
      list.push(it);
    };
    if (kind === 'naqsh') {
      SPECIAL_VECTOR_NAQSH.forEach(v => pushItem({ ...v, tp: v.tp || classifyTopicKey(v.t + ' ' + v.c) }));
      if (typeof SPECIAL_VAULT_NAQSH_ITEMS !== 'undefined') {
        Object.values(SPECIAL_VAULT_NAQSH_ITEMS).forEach(item => {
          const hay = (item.title || '') + ' ' + (item.practitionerNote || '') + ' ' + (item.patientTariqa || '');
          pushItem({
            id: item.id,
            t: item.title,
            c: [item.practitionerNote, item.patientTariqa].filter(Boolean).join('\n'),
            s: [{ b: item.sourceRef || 'مستند کتابی حوالہ (مکتبۂ الراقی)', p: '' }],
            tp: classifyTopicKey(hay),
            renderHtml: typeof item.renderCleanSlip === 'function' ? item.renderCleanSlip() : ''
          });
        });
      }
      if (Array.isArray(window.NAQSH_DATA)) {
        window.NAQSH_DATA.forEach((n, idx) => {
          const hay = (n.title || n.name || '') + ' ' + (n.topic || '') + ' ' + (n.note || n.desc || '');
          pushItem({
            id: n.id || 'leg_n_' + idx,
            t: n.title || n.name,
            c: n.note || n.desc || n.tariqa || '',
            s: [{ b: n.source || n.ref || 'مکتبۂ الراقی', p: n.page || '' }],
            tp: classifyTopicKey(hay),
            g: n.grid || n.g || null
          });
        });
      }
    } else {
      if (typeof SIX_CATEGORY_QURANIC_WAZAIF !== 'undefined') {
        Object.entries(SIX_CATEGORY_QURANIC_WAZAIF).forEach(([k, w]) => {
          const hay = k + ' ' + (w.title || '') + ' ' + (w.text || '');
          pushItem({
            id: k,
            t: w.title,
            c: w.text || '',
            b: w.source || 'قرآنی و مسنون وظائف (مکتبۂ الراقی)',
            p: '',
            tp: classifyTopicKey(hay)
          });
        });
      }
      ['MASTER_WAZAIF_CATALOG_V25', 'SPECIAL_DISEASE_WAZAIF', 'AL_RAQI_WAZAIF_DB', 'AHZAB_WAZAIF_LIST', 'WAZAIF_DATA'].forEach(varName => {
        const raw = window[varName];
        if (!raw) return;
        const arr = Array.isArray(raw) ? raw : Object.values(raw);
        arr.forEach((w, idx) => {
          if (!w || typeof w !== 'object') return;
          const title = w.title || w.name || w.t || '';
          const body = w.text || w.wazifa || w.arabic || w.urdu || w.desc || w.c || '';
          if (!title && !body) return;
          pushItem({
            id: w.id || `${varName}_${idx}`,
            t: title || body.slice(0, 48),
            c: body,
            b: w.source || w.book || w.ref || 'مستند کتابی حوالہ (مکتبۂ الراقی)',
            p: w.page || w.p || '',
            tp: classifyTopicKey(title + ' ' + body + ' ' + (w.cat || w.purpose || ''))
          });
        });
      });
    }
    return list;
  }

  let manifestPromise = null;
  function getManifestOnce() {
    if (!manifestPromise) manifestPromise = fetchShardJson('shards/shards_manifest.json');
    return manifestPromise;
  }

  const PINNED_CHIPS = [
    { k: 'all', l: 'سب', q: '' },
    { k: 'sihr_musalsal', l: '🔥 سحرِ مسلسل', q: 'سحر مسلسل|سحرِ مسلسل|مسلسل|تجدید|جادو', hot: true },
    { k: 'jadu', l: 'جادو و سحر', q: 'جادو|سحر' },
    { k: 'nazar', l: 'نظرِ بد', q: 'نظر بد|نظرِ بد|حسد' },
    { k: 'jinn', l: 'جنات و آسیب', q: 'جنات|آسیب|همزاد' },
    { k: 'bandish', l: 'بندش', q: 'بندش|رکاوٹ' },
    { k: 'bukhar', l: 'بخار', q: 'بخار|تپ' },
    { k: 'sardard', l: 'سر درد', q: 'سر درد|شقیقہ' },
    { k: 'kamardard', l: 'کمر درد', q: 'کمر' },
    { k: 'rizq', l: 'رزق و برکت', q: 'رزق|قرض|کاروبار|برکت' },
    { k: 'mohabbat', l: 'شادی و محبت', q: 'شادی|محبت|نکاح|رشتہ' },
    { k: 'shifa', l: 'شفاء و امراض', q: 'شفاء|بیماری|درد|مرض' },
    { k: 'hisar', l: 'حفاظت و حصار', q: 'حفاظت|حصار|امن' }
  ];

  async function mountUnifiedLibrary(kind, host) {
    const isNaqsh = kind === 'naqsh';
    host.innerHTML = `
      <div class="ar-lib-hdr" style="justify-content:flex-end;">
        <span id="arLibCount_${kind}" style="font-size:0.80rem; color:#0b4f3a; font-weight:700;"></span>
      </div>
      <div class="ar-lib-search-row">
        <input type="text" id="arLibSearch_${kind}" placeholder="${isNaqsh ? 'نقش، مرض یا سورت تلاش کریں...' : 'وظیفہ، مرض، آیت یا سورت تلاش کریں...'}">
        <button type="button" id="arLibGo_${kind}" style="padding:8px 11px; min-height:38px; border-radius:9px; border:1.5px solid #0b4f3a; background:#0b4f3a; color:#fff; cursor:pointer; font-family:inherit; font-weight:700;">تلاش</button>
        <button type="button" id="arLibClear_${kind}" style="padding:8px 11px; min-height:38px; border-radius:9px; border:1.5px solid #cbd5e1; background:#fff; cursor:pointer; font-family:inherit; font-weight:700;">صاف</button>
      </div>
      <div id="arLibTiles_${kind}" class="ar-p2-tiles"></div>
      <div id="arLibListArea_${kind}"></div>
    `;

    let manifest = null;
    try {
      manifest = await getManifestOnce();
    } catch (e) {
      document.getElementById(`arLibTiles_${kind}`).innerHTML = '<div style="font-size:0.82rem; color:#64748b;">شارڈز لوڈ کرنے کے لیے لائیو سرور درکار ہے۔</div>';
      return;
    }

    const legacyItems = getAllMergedLegacyItems(kind);
    const topicCache = {};
    let activeTopic = null;
    let activeChip = 'all';
    let currentPage = 1;
    const PAGE_SIZE = 10;

    async function loadTopicItems(topicKey) {
      if (topicCache[topicKey]) return topicCache[topicKey];
      const topic = manifest.topics.find(t => t.k === topicKey);
      if (!topic) return [];
      const shards = isNaqsh ? topic.naqsh_shards : topic.wazaif_shards;
      let arr = [];
      let hadFailure = false;
      if (shards.length) {
        const chunks = await Promise.all(
          shards.map(s => fetchShardJson('shards/' + s.f).catch(() => { hadFailure = true; return []; }))
        );
        chunks.forEach(c => { if (Array.isArray(c)) arr = arr.concat(c); });
      }
      const leg = legacyItems.filter(x => x.tp === topicKey);
      const merged = [...leg, ...arr];
      if (!hadFailure || merged.length > 0) topicCache[topicKey] = merged;
      return merged;
    }

    async function loadAllPrimaryShards() {
      await Promise.all(manifest.topics.map(t => loadTopicItems(t.k)));
      const all = [];
      manifest.topics.forEach(t => {
        (topicCache[t.k] || []).forEach(it => all.push({ ...it, _topicLabel: t.l }));
      });
      return all;
    }

    function renderTiles() {
      const tilesEl = document.getElementById(`arLibTiles_${kind}`);
      if (!tilesEl) return;
      const hotTile = `<div class="ar-p2-tile" data-chip-tile="sihr_musalsal" style="grid-column:1 / -1; background:#fffbeb; border-color:#f59e0b; border-right:4px solid #b45309; text-align:center;">
        <div style="font-weight:900; color:#92400e; font-size:0.92rem;">🔥 سحرِ مسلسل و تجدیدِ سحر کے خصوصی اعمال</div>
      </div>`;
      tilesEl.innerHTML = hotTile + manifest.topics.map(t => {
        const legCount = legacyItems.filter(x => x.tp === t.k).length;
        const cnt = (isNaqsh ? t.naqsh_count : t.wazaif_count) + legCount;
        return `<div class="ar-p2-tile" data-topic="${t.k}">
          <div style="font-weight:800; color:#0b4f3a; font-size:0.88rem;">${t.l}</div>
          <div style="font-size:0.82rem; color:#0f172a; font-weight:800; font-family:system-ui,-apple-system,sans-serif; margin-top:2px;">کل: <span dir="ltr">${cnt.toLocaleString('en-US')}</span></div>
        </div>`;
      }).join('');
      tilesEl.querySelectorAll('.ar-p2-tile').forEach(el => {
        el.onclick = () => {
          const ct = el.getAttribute('data-chip-tile');
          if (ct) {
            activeChip = ct;
            activeTopic = null;
          } else {
            activeTopic = el.getAttribute('data-topic');
            activeChip = 'all';
          }
          currentPage = 1;
          updateChipUi();
          refreshResults();
        };
      });
    }

    function updateChipUi() {
      document.querySelectorAll(`#arLibChips_${kind} .ar-lib-chip`).forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-chip') === activeChip);
      });
    }

    async function refreshResults() {
      const q = (document.getElementById(`arLibSearch_${kind}`).value || '').trim();
      const tilesEl = document.getElementById(`arLibTiles_${kind}`);
      const listArea = document.getElementById(`arLibListArea_${kind}`);
      const countEl = document.getElementById(`arLibCount_${kind}`);

      // Show topic tiles only on default home state (no search, no chip, no activeTopic)
      if (!q && activeChip === 'all' && !activeTopic) {
        tilesEl.style.display = 'grid';
        listArea.innerHTML = '';
        if (countEl) countEl.textContent = '';
        return;
      }

      tilesEl.style.display = 'none';
      listArea.innerHTML = '<div style="text-align:center; padding:14px; color:#475569;">تلاش جاری ہے...</div>';

      let pool = [];
      let headerTitle = '';
      if (activeTopic && !q && activeChip === 'all') {
        const tObj = manifest.topics.find(t => t.k === activeTopic);
        headerTitle = tObj ? tObj.l : '';
        pool = (await loadTopicItems(activeTopic)).map(it => ({ ...it, _topicLabel: headerTitle }));
      } else {
        if (activeChip === 'sihr_musalsal' && !q) {
          pool = (await loadTopicItems('jadu')).map(it => ({ ...it, _topicLabel: '🔥 سحرِ مسلسل' }));
        } else {
          pool = await loadAllPrimaryShards();
        }
        if (activeChip !== 'all') {
          const chObj = PINNED_CHIPS.find(c => c.k === activeChip);
          headerTitle = chObj ? chObj.l : '';
          if (chObj && chObj.q) {
            const rx = new RegExp(chObj.q);
            pool = pool.filter(it => rx.test((it.t || '') + ' ' + (it.c || '') + ' ' + (it._topicLabel || '')));
          }
        }
        if (q) {
          const qLow = q.toLowerCase();
          pool = pool.filter(it => {
            const srcText = isNaqsh
              ? (it.s || []).map(s => s.b).join(' ')
              : (it.b || '');
            return ((it.t || '') + ' ' + (it.c || '') + ' ' + srcText).toLowerCase().includes(qLow);
          });
        }
      }

      const total = pool.length;
      const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      if (currentPage > totalPages) currentPage = totalPages;
      const start = (currentPage - 1) * PAGE_SIZE;
      const slice = pool.slice(start, start + PAGE_SIZE);
      if (countEl) countEl.innerHTML = `کل نتائج: <b dir="ltr" style="font-family:system-ui,sans-serif;">${total.toLocaleString("en-US")}</b>`;

      const backBar = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; gap:8px;">
          <strong style="color:#0b4f3a; font-size:0.9rem;">${headerTitle || 'تلاش کے نتائج'} (<span dir="ltr" style="font-family:system-ui,sans-serif;font-weight:900;">${total.toLocaleString("en-US")}</span>)</strong>
          <button type="button" id="arLibBackTiles_${kind}" style="padding:5px 10px; border-radius:8px; border:1.5px solid #cbd5e1; background:#fff; cursor:pointer; font-family:inherit; font-size:0.8rem; font-weight:700;">تمام 12 موضوعات ▶</button>
        </div>
      `;

      if (!slice.length) {
        listArea.innerHTML = backBar + '<div style="text-align:center; padding:18px; color:#64748b; background:#f8fafc; border-radius:10px;">کوئی نتیجہ نہیں ملا۔ کوئی اور لفظ لکھ کر تلاش کریں۔</div>';
      } else {
        const escU = (s) => String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
        const cardsHtml = slice.map((it, idx) => {
          const refText = isNaqsh
            ? ((it.s || [])[0]?.b ? `${it.s[0].b}${it.s[0].p ? ` (ص ${it.s[0].p})` : ''}` : 'مکتبۂ الراقی')
            : (`${it.b || 'مکتبۂ الراقی'}${it.p ? ` (ص ${it.p})` : ''}`);
          const titleTxt = (it.t && it.t !== 'عمل') ? it.t : (it.nt || it.cat || 'مقصد و عمل');
          let actionTxt = (it.w || '').trim();
          if (!actionTxt && isNaqsh) actionTxt = (it.nt || 'نقشِ مبارک').trim();
          let methodTxt = (it.m || it.c || '').trim();
          if (actionTxt && actionTxt.length >= 12 && methodTxt.includes(actionTxt)) {
            methodTxt = methodTxt.replace(actionTxt, '').replace(/^[\s،؛۔:\-]+|[\s،؛۔:\-]+$/g, '').trim();
          }
          const actionLbl = isNaqsh ? '🧿 نقش / عمل:' : '📿 عمل / وظیفہ:';
          const parsedAct = parseInlineNaqshV2219(actionTxt, Array.isArray(it.g) && it.g.length ? it.g : null);
          const parsedMeth = parseInlineNaqshV2219(methodTxt, parsedAct.grid);
          if (parsedAct.grid) actionTxt = parsedAct.cleanText;
          if (parsedMeth.grid) methodTxt = parsedMeth.cleanText;
          const activeGrid = parsedMeth.grid || parsedAct.grid;
          const activeSar = (parsedMeth.sar && parsedMeth.sar !== '786') ? parsedMeth.sar : parsedAct.sar;
          const activeIbarat = parsedMeth.ibarat || parsedAct.ibarat;
          let gridHtml = '';
          if (activeGrid && activeGrid.length) {
            gridHtml = renderBoxedGridWithChaalV2219(activeGrid, activeSar, activeIbarat, 'atishi', `arCrd_${kind}_${idx}`);
          }
          return `<div class="ar-p2-card" data-idx="${idx}" style="padding:11px 13px; border-right:4px solid #0b4f3a;">
            <div style="font-weight:800; color:#0b1936; font-size:0.95rem; margin-bottom:6px;"><span style="color:#0b4f3a;">🎯 مقصدِ عمل:</span> ${escU(titleTxt)}</div>
            ${actionTxt ? `<div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:6px 9px; margin-bottom:6px; font-size:0.92rem; font-weight:700; color:#065f46; line-height:1.85;"><b>${actionLbl}</b> ${escU(actionTxt)}</div>` : ''}
            ${gridHtml}
            ${methodTxt ? `<div style="font-size:0.84rem; color:#1e293b; line-height:1.8; margin-bottom:6px;"><b>🛠️ طریقہ:</b> ${escU(methodTxt)}</div>` : ''}
            <div>
              <button type="button" style="background:#eff6ff; border:1px solid #bfdbfe; color:#1e3a8a; border-radius:7px; padding:3px 10px; font-family:inherit; font-size:0.75rem; font-weight:700; cursor:pointer;" onclick="event.stopPropagation(); var nx=this.nextElementSibling; if(nx) nx.style.display=(nx.style.display==='none'?'block':'none');">📖 حوالہ</button>
              <div style="display:none; font-size:0.76rem; color:#1e3a8a; margin-top:4px; background:#f8fafc; padding:5px 9px; border-radius:6px; border:1px solid #e2e8f0;">${escU(refText)}</div>
            </div>
          </div>`;
        }).join('');

        const pagerHtml = totalPages > 1 ? `
          <div class="ar-lib-pager">
            <button type="button" id="arLibPrev_${kind}" ${currentPage <= 1 ? 'disabled' : ''}>پچھلا صفحہ ▶</button>
            <span style="font-size:0.84rem; font-weight:800; color:#0f172a; font-family:system-ui,sans-serif;">صفحہ <span dir="ltr">${currentPage} / ${totalPages}</span></span>
            <button type="button" id="arLibNext_${kind}" ${currentPage >= totalPages ? 'disabled' : ''}>◀ اگلا صفحہ</button>
          </div>
        ` : '';

        listArea.innerHTML = backBar + cardsHtml + pagerHtml;

        listArea.querySelectorAll('.ar-p2-card').forEach(card => {
          card.onclick = () => {
            const it = slice[parseInt(card.getAttribute('data-idx'), 10)];
            if (it) openItemDetailModal(it, kind);
          };
        });
        const prevBtn = document.getElementById(`arLibPrev_${kind}`);
        const nextBtn = document.getElementById(`arLibNext_${kind}`);
        if (prevBtn) prevBtn.onclick = () => { if (currentPage > 1) { currentPage--; refreshResults(); listArea.scrollIntoView({ behavior: 'smooth', block: 'start' }); } };
        if (nextBtn) nextBtn.onclick = () => { if (currentPage < totalPages) { currentPage++; refreshResults(); listArea.scrollIntoView({ behavior: 'smooth', block: 'start' }); } };
      }

      const backBtn = document.getElementById(`arLibBackTiles_${kind}`);
      if (backBtn) backBtn.onclick = () => {
        activeTopic = null;
        activeChip = 'all';
        document.getElementById(`arLibSearch_${kind}`).value = '';
        updateChipUi();
        refreshResults();
      };
    }

    document.querySelectorAll(`#arLibChips_${kind} .ar-lib-chip`).forEach(btn => {
      btn.onclick = () => {
        activeChip = btn.getAttribute('data-chip');
        activeTopic = null;
        currentPage = 1;
        updateChipUi();
        refreshResults();
      };
    });

    let searchTimer = null;
    const sInp = document.getElementById(`arLibSearch_${kind}`);
    const runSearchNow = () => { clearTimeout(searchTimer); currentPage = 1; activeTopic = null; refreshResults(); };
    sInp.oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(runSearchNow, 180); };
    sInp.onpaste = () => { setTimeout(runSearchNow, 60); };
    sInp.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); runSearchNow(); } };
    const sGoBtn = document.getElementById(`arLibGo_${kind}`);
    if (sGoBtn) sGoBtn.onclick = runSearchNow;
    document.getElementById(`arLibClear_${kind}`).onclick = () => {
      document.getElementById(`arLibSearch_${kind}`).value = '';
      activeTopic = null;
      activeChip = 'all';
      currentPage = 1;
      updateChipUi();
      refreshResults();
    };

    renderTiles();
  }

  function openItemDetailModal(it, kind) {
    ensureDetailModal();
    const m = document.getElementById('arUnifiedItemModal');
    const isNaqsh = kind === 'naqsh';
    const title = it.t || it.nt || it.cat || 'عمل';
    const body = it.c || '';
    const refLines = isNaqsh
      ? (it.s || []).map(s => `• ${s.b}${s.p ? ` (صفحہ ${s.p})` : ''}`).join('<br>')
      : `• ${it.b || 'مکتبۂ الراقی'}${it.p ? ` (صفحہ ${it.p})` : ''}`;

    const escM = (s) => String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const modAction = (it.w || (isNaqsh ? (it.nt || '') : '') || '').trim();
    const modMethod = (it.m || body || '').trim();
    document.getElementById('arModBadge').textContent = (it._topicLabel ? it._topicLabel + ' • ' : '') + (isNaqsh ? 'نقش و تعویذ' : 'وظیفہ و عمل');
    document.getElementById('arModTitle').textContent = '🎯 مقصدِ عمل: ' + title;
    document.getElementById('arModBody').innerHTML =
      (modAction ? `<div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:8px 10px; margin-bottom:8px; color:#065f46; font-weight:700;"><b>${isNaqsh ? '🧿 نقش / عمل:' : '📿 عمل / وظیفہ:'}</b> ${escM(modAction)}</div>` : '') +
      (modMethod ? `<div><b>🛠️ طریقہ:</b> ${escM(modMethod)}</div>` : '');
    document.getElementById('arModRef').innerHTML = `<b>📖 مستند حوالہ:</b><br>${refLines || 'کتابی حوالہ موجود ہے'}`;

    const visEl = document.getElementById('arModVisual');
    const fsBtn = document.getElementById('arModFsGridBtn');
    visEl.innerHTML = '';
    fsBtn.style.display = 'none';

    const pModAct = parseInlineNaqshV2219(modAction, Array.isArray(it.g) && it.g.length ? it.g : null);
    const pModMeth = parseInlineNaqshV2219(modMethod, pModAct.grid);
    const modGrid = pModMeth.grid || pModAct.grid;
    const modSar = (pModMeth.sar && pModMeth.sar !== '786') ? pModMeth.sar : pModAct.sar;
    const modIbarat = pModMeth.ibarat || pModAct.ibarat;
    if (modGrid) {
      document.getElementById('arModBody').innerHTML =
        (pModAct.cleanText ? `<div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:8px 10px; margin-bottom:8px; color:#065f46; font-weight:700;"><b>${isNaqsh ? '🧿 نقش / عمل:' : '📿 عمل / وظیفہ:'}</b> ${escM(pModAct.cleanText)}</div>` : '') +
        (pModMeth.cleanText ? `<div><b>🛠️ طریقہ:</b> ${escM(pModMeth.cleanText)}</div>` : '');
    }
    if (it.svg || it.renderHtml) {
      visEl.innerHTML = `<div class="ar-p2-box"><div class="ar-p2-786">۷۸۶</div>${it.svg || it.renderHtml}</div>`;
      fsBtn.style.display = 'block';
    } else if (modGrid && modGrid.length) {
      visEl.innerHTML = renderBoxedGridWithChaalV2219(modGrid, modSar, modIbarat, 'atishi', 'arModGridV2219');
      fsBtn.style.display = 'block';
    }

    const plainShare = `📌 *${title}*\n\n${body}\n\n📖 حوالہ: ${refLines.replace(/<br>/g, ' | ').replace(/• /g, '')}`;

    document.getElementById('arModReportBtn').onclick = () => {
      if (typeof window.sendPractitionerSelectionToReportV31 === 'function') {
        window.sendPractitionerSelectionToReportV31(`${title}\n${body}`);
      } else if (typeof window.attachWazifaToReport === 'function') {
        window.attachWazifaToReport(title);
      }
      if (typeof window.showToast === 'function') window.showToast('✅ رپورٹ کارڈ میں شامل ہو گیا');
      m.classList.remove('open');
    };

    document.getElementById('arModWaBtn').onclick = () => {
      try { navigator.clipboard.writeText(plainShare); } catch (e) {}
      if (typeof window.showToast === 'function') window.showToast('📋 کاپی ہو گیا — واٹس ایپ کھل رہا ہے');
      window.open('https://wa.me/?text=' + encodeURIComponent(plainShare), '_blank');
    };

    document.getElementById('arModPrintBtn').onclick = () => {
      const w = window.open('', '_blank', 'width=760,height=900');
      if (!w) { window.print(); return; }
      w.document.write(`<html dir="rtl" lang="ur"><head><meta charset="UTF-8"><title>${title}</title><style>body{font-family:'Jameel Noori Nastaleeq','Noto Nastaliq Urdu',serif;padding:24px;line-height:2;color:#0f172a;} h2{color:#0b4f3a;border-bottom:2px solid #d4af37;padding-bottom:6px;} .vis{text-align:center;margin:14px 0;} table{border-collapse:collapse;margin:0 auto;direction:ltr;} td{border:1.5px solid #0f172a;padding:6px 10px;text-align:center;font-weight:700;} .ref{background:#f8fafc;border:1px solid #cbd5e1;padding:10px;border-radius:8px;margin-top:16px;font-size:0.9rem;}</style></head><body><h2>${title}</h2><div class="vis">${visEl.innerHTML}</div><div style="white-space:pre-wrap;font-size:1.1rem;">${body}</div><div class="ref"><b>📖 مستند حوالہ:</b><br>${refLines}</div><script>setTimeout(function(){window.print();},300);<\/script></body></html>`);
      w.document.close();
    };

    fsBtn.onclick = () => {
      const ov = document.getElementById('arP2FsOverlay');
      const fsChaal = document.getElementById('arP2FsChaal');
      const fs786 = document.getElementById('arP2Fs786');
      const fsMizan = document.getElementById('arP2FsMizan');
      const redraw = () => {
        if (it.svg || it.renderHtml) {
          document.getElementById('arP2FsStage').innerHTML = `
            <div class="ar-p2-box">${fs786.checked ? '<div class="ar-p2-786">۷۸۶</div>' : ''}${it.svg || it.renderHtml}</div>
            <div class="ar-p2-meta ar-p2-fs-meta"><div>${title}</div><div class="ar-p2-refbtn" onclick="document.getElementById('arP2FsRefBox').classList.toggle('open')">📖 حوالہ ▼</div></div>
            <div id="arP2FsRefBox" class="ar-p2-refbox ar-p2-fs-meta">${refLines}</div>
          `;
          return;
        }
        let mat = it.g.map(r => r.slice());
        if (mat.length === mat[0].length) mat = applyRotation(mat, fsChaal.value);
        const rows = mat.map(r => `<tr>${r.map(v => `<td>${toUrduDigits(v)}</td>`).join('')}</tr>`).join('');
        document.getElementById('arP2FsStage').innerHTML = `
          <div class="ar-p2-box">${fs786.checked ? '<div class="ar-p2-786">۷۸۶</div>' : ''}<table class="ar-p2-wafq ${mat.length >= 8 ? 'lg' : ''}">${rows}</table></div>
          <div class="ar-p2-meta ar-p2-fs-meta"><div>${title}</div><div class="ar-p2-refbtn" onclick="document.getElementById('arP2FsRefBox').classList.toggle('open')">📖 حوالہ ▼</div></div>
          <div id="arP2FsRefBox" class="ar-p2-refbox ar-p2-fs-meta">${refLines}</div>
        `;
      };
      fsChaal.onchange = redraw;
      fs786.onchange = redraw;
      fsMizan.onchange = redraw;
      redraw();
      ov.classList.add('open');
      ov.classList.remove('clean-shot');
    };

    m.classList.remove('clean-shot');
    m.classList.add('open');
  }



  // === v2.2.02: مجربات (خصوصی ہیئت و مجرب نقوش) + قواعدِ عملیات، ہدایات و شرائط ===
  function mountMujarrabatAndQawaidV2202() {
    // 1. Mount ✨ مجربات tab inside #fpane_naqsh
    const naqshPane = document.getElementById('fpane_naqsh');
    const upBtn = document.getElementById('nModeUpBtn');
    if (naqshPane && upBtn && !document.getElementById('nModeMujarrabatBtn')) {
      const bar = upBtn.parentElement;
      if (bar) {
        bar.style.gridTemplateColumns = 'repeat(2, minmax(0, 1fr))';
        bar.style.gap = '6px';
        const mBtn = document.createElement('button');
        mBtn.type = 'button';
        mBtn.id = 'nModeMujarrabatBtn';
        mBtn.className = 'btn-outline';
        mBtn.textContent = '✨ مجربات';
        mBtn.onclick = () => window.switchNaqshSubMode && window.switchNaqshSubMode('mujarrabat');
        bar.appendChild(mBtn);
      }

      const mPane = document.createElement('div');
      mPane.id = 'nSub_mujarrabat';
      mPane.style.display = 'none';
      naqshPane.appendChild(mPane);

      // Wrap switchNaqshSubMode cleanly for all 4 tabs
      const prevSwitch = window.switchNaqshSubMode;
      window.switchNaqshSubMode = function(mode) {
        const pM = document.getElementById('nSub_mujarrabat');
        const bM = document.getElementById('nModeMujarrabatBtn');
        if (mode === 'mujarrabat') {
          ['nSub_uploaded', 'nSub_soft', 'nSub_zul'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
          });
          ['nModeUpBtn', 'nModeSoftBtn', 'nModeZulBtn'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.className = 'btn-outline';
          });
          if (pM) pM.style.display = 'block';
          if (bM) bM.className = 'btn-sm';
          renderMujarrabatPaneV2202();
        } else {
          if (pM) pM.style.display = 'none';
          if (bM) bM.className = 'btn-outline';
          if (typeof prevSwitch === 'function') prevSwitch(mode);
        }
      };
    }

    // 2. Mount 📖 قواعد، طریقہِ کار، ہدایات و شرائط inside #fpane_kutub
    const kutubPane = document.getElementById('fpane_kutub');
    if (kutubPane && !document.getElementById('arQawaidHidayatHostV2202')) {
      const host = document.createElement('div');
      host.id = 'arQawaidHidayatHostV2202';
      host.style.cssText = 'margin-bottom:12px;';
      kutubPane.insertBefore(host, kutubPane.firstChild);
      renderQawaidHidayatV2202();
    }
  }


  window.openNumericAwfaqFromCardV2210 = function(seedStr, orderType, methodHint) {
    const mNum = String(methodHint || '').match(/\b(\d{2,6})\b/);
    const numVal = mNum ? mNum[1] : (/^\d+$/.test(String(seedStr || '').trim()) ? String(seedStr).trim() : String(calcAbjadPure(seedStr || '786') || 786));
    if (typeof window.openFolder4 === 'function') window.openFolder4('naqsh');
    if (typeof window.switchNaqshSubMode === 'function') window.switchNaqshSubMode('soft');
    setTimeout(() => {
      const inp = document.getElementById('naqshSoftInput');
      const tSel = document.getElementById('naqshTypeSel');
      if (inp) inp.value = numVal;
      if (tSel && orderType) tSel.value = String(orderType);
      if (typeof window.renderClassicGridNaqshPreview === 'function') window.renderClassicGridNaqshPreview();
      if (typeof window.showToast === 'function') window.showToast('✅ سادہ عددی نقش (' + numVal + ') تیار ہے');
    }, 90);
  };

  function renderMujarrabatPaneV2202() {
    const pane = document.getElementById('nSub_mujarrabat');
    if (!pane) return;

    const practical = (window.AL_RAQI_AAMIL_PRACTICAL_V23 && Array.isArray(window.AL_RAQI_AAMIL_PRACTICAL_V23.taweez))
      ? window.AL_RAQI_AAMIL_PRACTICAL_V23.taweez : [];
    const specialVault = (typeof SPECIAL_VAULT_NAQSH_ITEMS !== 'undefined')
      ? Object.values(SPECIAL_VAULT_NAQSH_ITEMS) : [];

    const cards = [];

    // Special shape / vector Naqsh
    SPECIAL_VECTOR_NAQSH.forEach((v, idx) => {
      cards.push({
        id: 'vec_' + idx,
        cat: 'مجرب نقوش',
        title: v.t,
        amal: 'مخصوص ہندسہ و قرآنی نقش (ذیل میں ملاحظہ کریں)',
        ref: (v.s && v.s[0]) ? `${v.s[0].b}${v.s[0].p ? ' — ص ' + v.s[0].p : ''}` : 'مستند کتابی حوالہ (مکتبۂ الراقی)',
        method: v.c || 'موافق ساعت و طہارت کے ساتھ تحریر کریں۔',
        cond: 'باوضو، حصارِ حفاظت اور استادِ محترم کی اجازت سے استعمال کریں۔',
        svg: v.svg || '',
        seed: '',
        type: '3'
      });
    });

    // Practical book Taweez items
    practical.forEach((p, idx) => {
      cards.push({
        id: 'prac_' + idx,
        cat: p.cat || 'مجربات',
        title: p.title,
        amal: `${p.naqsh || ''}${p.seed ? ' (' + p.seed + ')' : ''}`.trim() || 'مستند قرآنی و عددی نقش',
        ref: 'عاملِ کامل / قواعدِ عملیات (کاش البرنیؒ)',
        method: p.note || 'باوضو، موافق ساعت میں زعفران یا پاک سیاہی سے تحریر کر کے استعمال کریں۔',
        cond: 'باوضو، قبل از عمل حصار (الحمد، آیت الکرسی، چاروں قل 3-3 بار) اور استاد کی اجازت لازم ہے۔',
        svg: '',
        seed: p.seed || '',
        type: p.type || '3'
      });
    });

    // Special vault items
    specialVault.forEach((sv, idx) => {
      cards.push({
        id: 'sv_' + idx,
        cat: 'مجرب نقش',
        title: sv.title,
        amal: sv.practitionerNote || 'مخصوص مجرب نقش (ذیل میں ملاحظہ کریں)',
        ref: sv.sourceRef || 'مستند کتابی حوالہ',
        method: sv.patientTariqa || sv.practitionerNote || 'طہارت و موافق ساعت کے ساتھ استعمال کریں۔',
        cond: sv.practitionerNote || 'طہارت، اکلِ حلال اور استاد کی اجازت کے ساتھ عمل کریں۔',
        renderHtml: typeof sv.renderCleanSlip === 'function' ? sv.renderCleanSlip() : '',
        seed: '',
        type: '3'
      });
    });

    if (!cards.length) {
      pane.innerHTML = '<div style="text-align:center; padding:16px; color:#64748b;">مجربات لوڈ ہو رہے ہیں...</div>';
      return;
    }

    const toEnDig = (s) => String(s || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
    cards.forEach(c => {
      if (c.cat === 'مجرب نقوش') c.cat = 'مجرب نقش';
      c.title = toEnDig(c.title);
      c.method = toEnDig(c.method);
      c.ref = toEnDig(c.ref);
    });
    const cats = ['سب', ...Array.from(new Set(cards.map(c => c.cat)))];
    const activeCat = pane.dataset.activeCat || 'سب';
    const q = (pane.dataset.query || '').trim();

    const filtered = cards.filter(c => {
      if (activeCat !== 'سب' && c.cat !== activeCat) return false;
      if (q && !(c.title + ' ' + c.cat + ' ' + c.method + ' ' + c.ref).includes(q)) return false;
      return true;
    });

    pane.innerHTML = `
      <div style="background:#f8fafc; border:1.5px solid #cbd5e1; border-radius:12px; padding:10px; margin-bottom:10px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:7px;">
          <div style="font-size:0.92rem; font-weight:800; color:#0b1936;">✨ مجربات (مجرب نقوش اور مستند کتابی خزانہ)</div>
          <button type="button" id="arToggleBookNaqshBtnV2207" class="ar-lib-chip hot" style="width:auto; padding:5px 10px; font-size:0.78rem;">📚 کتابی نقوش</button>
        </div>
        <div id="arBookNaqshDrawerV2207" style="display:none; background:#fff; border:1.5px solid #d4af37; border-radius:11px; padding:10px; margin-bottom:9px;">
          <div id="arUnifiedNaqshHost" class="ar-lib-wrap"></div>
        </div>
        <input type="text" id="arMujarrabSearchV2202" value="${q.replace(/"/g, '&quot;')}" placeholder="مجرب نقش، مرض یا مقصد تلاش کریں..." style="width:100%; margin-bottom:7px;">
        <div style="display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:5px;">
          ${cats.map(c => `<button type="button" class="ar-lib-chip ${c === activeCat ? 'active' : ''}" data-mcat="${c}">${c}</button>`).join('')}
        </div>
      </div>
      <div style="display:flex; flex-direction:column; gap:9px;">
        ${filtered.map(c => `
          <div style="background:#ffffff; border:1.5px solid #cbd5e1; border-right:4px solid #b45309; border-radius:11px; padding:10px 12px;">
            <div style="margin-bottom:6px; text-align:right;">
              <b style="color:#0b1936; font-size:0.96rem;"><span style="color:#0b4f3a;">🎯 مقصدِ عمل:</span> ${c.title}</b>
            </div>
            <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:6px 9px; margin-bottom:6px; font-size:0.88rem; font-weight:700; color:#065f46; line-height:1.75;">🧿 <b>نقش / عمل:</b> ${toEnDig(c.amal || '')}</div>
            ${c.svg || c.renderHtml ? `<div style="text-align:center; margin:8px 0; overflow-x:auto;">${c.svg || c.renderHtml}</div>` : ''}
            <div style="font-size:0.84rem; color:#1e293b; line-height:1.75; margin-bottom:7px;">🛠️ <b>طریقہ:</b> ${c.method}</div>
            <div style="margin-bottom:7px;">
              <button type="button" style="background:#eff6ff; border:1px solid #bfdbfe; color:#1e3a8a; border-radius:7px; padding:3px 9px; font-family:inherit; font-size:0.76rem; font-weight:700; cursor:pointer;" onclick="var nx=this.nextElementSibling; if(nx) nx.style.display=(nx.style.display==='none'?'block':'none');">📖 حوالہ</button>
              <div style="display:none; font-size:0.78rem; color:#065f46; font-weight:700; margin-top:4px; background:#f8fafc; padding:5px 8px; border-radius:7px; border:1px solid #e2e8f0;">${c.ref}</div>
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              <button type="button" class="ar-unibtn active" style="flex:1; min-width:110px; min-height:36px !important; font-size:0.78rem !important;" onclick="window.openNumericAwfaqFromCardV2210('${(c.seed || c.title).replace(/'/g, '')}', '${c.type || '3'}', '${c.method.replace(/'/g, '').slice(0, 80)}')">🔢 عددی نقش بنائیں</button>
              ${c.seed ? `<button type="button" class="ar-unibtn active" style="flex:1; min-width:110px; min-height:36px !important; font-size:0.78rem !important; background:#065f46 !important;" onclick="window.sendToZulKitabatV34 && window.sendToZulKitabatV34('${c.seed.replace(/'/g, '')}', '${c.title.replace(/'/g, '')}')">✍️ ذوالکتابت بنائیں</button>` : ''}
              <button type="button" class="ar-unibtn" style="flex:1; min-width:100px; min-height:36px !important; font-size:0.78rem !important;" onclick="if(window.attachWazifaToReport){ window.attachWazifaToReport('${c.title.replace(/'/g, '')}: ${c.method.replace(/'/g, '').slice(0, 120)}'); if(window.showToast) window.showToast('✅ رپورٹ کارڈ میں شامل ہو گیا'); }">📋 رپورٹ کارڈ</button>
            </div>
          </div>
        `).join('') || '<div style="text-align:center; padding:14px; color:#64748b;">کوئی متعلقہ مجرب نقش نہیں ملا۔</div>'}
      </div>
    `;
    const bkBtn = document.getElementById('arToggleBookNaqshBtnV2207');
    const bkDrw = document.getElementById('arBookNaqshDrawerV2207');
    const bkHost = document.getElementById('arUnifiedNaqshHost');
    if (bkBtn && bkDrw && bkHost) {
      bkBtn.onclick = () => {
        const open = bkDrw.style.display === 'none';
        bkDrw.style.display = open ? 'block' : 'none';
        if (open && !bkHost.dataset.mounted) {
          bkHost.dataset.mounted = '1';
          mountUnifiedLibrary('naqsh', bkHost);
        }
      };
    }

    const sInp = document.getElementById('arMujarrabSearchV2202');
    if (sInp) {
      sInp.oninput = () => {
        pane.dataset.query = sInp.value;
        renderMujarrabatPaneV2202();
      };
    }
    pane.querySelectorAll('[data-mcat]').forEach(btn => {
      btn.onclick = () => {
        pane.dataset.activeCat = btn.getAttribute('data-mcat');
        renderMujarrabatPaneV2202();
      };
    });
  }

  function renderQawaidHidayatV2202() {
    const host = document.getElementById('arQawaidHidayatHostV2202');
    if (!host) return;
    const prac = window.AL_RAQI_AAMIL_PRACTICAL_V23 || {};
    const precautions = Array.isArray(prac.precautions) ? prac.precautions : [];
    const chaals = Array.isArray(prac.chaals) ? prac.chaals : [];
    const orders = Array.isArray(prac.orders) ? prac.orders : [];

    host.innerHTML = `
      <div style="background:#f8fafc; border:1.5px solid #93c5fd; border-radius:12px; padding:10px 12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; cursor:pointer;" onclick="var b=document.getElementById('arQawaidBodyV2202'); if(b){ b.style.display = (b.style.display==='none'?'block':'none'); }">
          <b style="color:#0b1936; font-size:0.96rem;">📜 اکابرینِ عملیات کی ہدایات</b>
          <span style="font-size:0.82rem; font-weight:800; color:#1e3a8a;">کھولیں / بند کریں ▼</span>
        </div>
        <div id="arQawaidBodyV2202" style="display:none; margin-top:9px;">
          <div style="display:flex; flex-direction:column; gap:7px;">
            ${precautions.map(p => `
              <div style="background:#ffffff; border:1px solid #cbd5e1; border-right:3px solid #1e3a8a; border-radius:9px; padding:8px 10px;">
                <div style="font-size:0.86rem; font-weight:800; color:#1e3a8a; margin-bottom:3px;">• ${p.t}</div>
                <div style="font-size:0.82rem; color:#1e293b; line-height:1.75;">${p.d}</div>
              </div>
            `).join('')}
          </div>
          ${chaals.length ? `
            <div style="margin-top:9px; font-size:0.86rem; font-weight:800; color:#065f46; margin-bottom:5px;">🧭 چاروں عناصر اور چالوں کا استعمال (قواعدِ عملیات ص ۴۵–۶۰):</div>
            <div style="display:grid; grid-template-columns:1fr; gap:6px;">
              ${chaals.map(c => `<div style="background:#ecfdf5; border:1px solid #86efac; border-radius:8px; padding:7px 9px; font-size:0.81rem; color:#064e3b;"><b>${c.name}:</b> ${c.use}</div>`).join('')}
            </div>
          ` : ''}
          ${orders.length ? `
            <div style="margin-top:9px; font-size:0.86rem; font-weight:800; color:#78350f; margin-bottom:5px;">🔢 مراتبِ نقوش، طرح اور زکوٰۃِ اصغر (عاملِ کامل ج ۲):</div>
            <div style="display:grid; grid-template-columns:1fr; gap:5px;">
              ${orders.map(o => `<div style="background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:6px 9px; font-size:0.80rem; color:#78350f;"><b>${o.order}:</b> ${o.use}</div>`).join('')}
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  // Run v2.2.02 mounts once DOM + lazy maktaba are ready
  const _origInitP2 = initBlueAppPhase2Integration;
  initBlueAppPhase2Integration = function() {
    _origInitP2();
    mountMujarrabatAndQawaidV2202();
  };
  setTimeout(mountMujarrabatAndQawaidV2202, 700);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBlueAppPhase2Integration);
  } else {
    initBlueAppPhase2Integration();
  }
})();
