/*!
 * Al-Raqi Blue PWA - P7 Instant Library & Urdu Voice Search Engine
 * Pure Vanilla JS Module (Maktaba Section Only)
 */
(function (global) {
  'use strict';

  var DB_NAME = 'AlraqiP7LibraryDB';
  var DB_VERSION = 1;
  var STORE_META = 'meta';
  var STORE_CATEGORIES = 'categories';

  var DEFAULT_OPTIONS = {
    container: '#alraqi-p7-maktaba',
    catalogUrl: './data/catalog.json',
    baseDataPath: './data/',
    voiceLang: 'ur-PK',
    maxRenderResults: 80,
    onAssignToPatient: null,
    onPrint: null
  };

  function normalizeUrduArabic(input) {
    if (input === null || input === undefined) return '';
    var str = String(input);
    str = str.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '');
    str = str.replace(/\u0640/g, '');
    str = str.replace(/[\u0622\u0623\u0625\u0671\u0672\u0673\u0675]/g, '\u0627');
    str = str.replace(/[\u064A\u0649\u0626\u06D2\u06D0\u06CE\u06CD]/g, '\u06CC');
    str = str.replace(/[\u0643\u06AA\u06AC\u06AD\u06AE]/g, '\u06A9');
    str = str.replace(/[\u0647\u06BE\u06C3\u0629\u06C2\u06C0\u06C1]/g, '\u06C1');
    str = str.replace(/\u0624/g, '\u0648');
    str = str.replace(/\u06BA/g, '\u0646');
    str = str.replace(/[،؛؟.,!:/\\()\[\]{}"'«»\-_]+/g, ' ');
    return str.replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function formatMultilineHtml(value) {
    return escapeHtml(value).replace(/\r?\n/g, '<br>');
  }

  function createCacheLayer() {
    var dbPromise = null;
    var memoryMeta = Object.create(null);
    var memoryCategories = Object.create(null);

    function openDB() {
      if (dbPromise) return dbPromise;
      dbPromise = new Promise(function (resolve) {
        if (typeof global.indexedDB === 'undefined') { resolve(null); return; }
        try {
          var req = global.indexedDB.open(DB_NAME, DB_VERSION);
          req.onupgradeneeded = function (event) {
            var db = event.target.result;
            if (!db.objectStoreNames.contains(STORE_META)) db.createObjectStore(STORE_META, { keyPath: 'key' });
            if (!db.objectStoreNames.contains(STORE_CATEGORIES)) db.createObjectStore(STORE_CATEGORIES, { keyPath: 'id' });
          };
          req.onsuccess = function (event) { resolve(event.target.result); };
          req.onerror = function () { resolve(null); };
        } catch (err) { resolve(null); }
      });
      return dbPromise;
    }

    function idbGet(storeName, key) {
      return openDB().then(function (db) {
        if (!db) return storeName === STORE_META ? (memoryMeta[key] || null) : (memoryCategories[key] || null);
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction(storeName, 'readonly');
            var req = tx.objectStore(storeName).get(key);
            req.onsuccess = function () { resolve(req.result || null); };
            req.onerror = function () { resolve(null); };
          } catch (err) { resolve(null); }
        });
      });
    }

    function idbPut(storeName, record) {
      if (storeName === STORE_META) memoryMeta[record.key] = record;
      else memoryCategories[record.id] = record;
      return openDB().then(function (db) {
        if (!db) return true;
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction(storeName, 'readwrite');
            var req = tx.objectStore(storeName).put(record);
            req.onsuccess = function () { resolve(true); };
            req.onerror = function () { resolve(false); };
          } catch (err) { resolve(false); }
        });
      });
    }

    function idbGetAllKeys(storeName) {
      return openDB().then(function (db) {
        if (!db) return Object.keys(storeName === STORE_META ? memoryMeta : memoryCategories);
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction(storeName, 'readonly');
            var req = tx.objectStore(storeName).getAllKeys();
            req.onsuccess = function () { resolve(req.result || []); };
            req.onerror = function () { resolve([]); };
          } catch (err) { resolve([]); }
        });
      });
    }

    function idbClear(storeName) {
      if (storeName === STORE_META) memoryMeta = Object.create(null);
      else memoryCategories = Object.create(null);
      return openDB().then(function (db) {
        if (!db) return true;
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction(storeName, 'readwrite');
            var req = tx.objectStore(storeName).clear();
            req.onsuccess = function () { resolve(true); };
            req.onerror = function () { resolve(false); };
          } catch (err) { resolve(false); }
        });
      });
    }

    return {
      getCatalog: function () { return idbGet(STORE_META, 'catalog'); },
      saveCatalog: function (catalogData) { return idbPut(STORE_META, { key: 'catalog', data: catalogData, cachedAt: Date.now() }); },
      getCategory: function (catId) { return idbGet(STORE_CATEGORIES, catId); },
      saveCategory: function (catId, version, items) { return idbPut(STORE_CATEGORIES, { id: catId, version: version || '1.0', items: items, cachedAt: Date.now() }); },
      getCachedCategoryIds: function () { return idbGetAllKeys(STORE_CATEGORIES); },
      clearAll: function () { return Promise.all([idbClear(STORE_META), idbClear(STORE_CATEGORIES)]); }
    };
  }

  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById('alraqi-p7-styles')) return;
    var css = [
      '.p7-lib-wrap{direction:rtl;font-family:"Jameel Noori Nastaleeq","Noto Nastaliq Urdu",Tahoma,Arial,sans-serif;color:#102a43;background:#f4f8fc;border:1px solid #d5e3f3;border-radius:14px;padding:16px;box-sizing:border-box;margin-top:12px;}',
      '.p7-lib-wrap *{box-sizing:border-box;}',
      '.p7-header{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px;padding-bottom:10px;border-bottom:1px solid #d5e3f3;}',
      '.p7-title{margin:0;font-size:1.15rem;color:#0b4f8a;font-weight:700;}',
      '.p7-status{font-size:0.82rem;color:#335c81;background:#e6f1fb;padding:4px 10px;border-radius:999px;}',
      '.p7-search-row{display:flex;gap:8px;align-items:stretch;margin-bottom:12px;}',
      '.p7-search-input{flex:1;padding:10px 14px;font-size:1rem;border:2px solid #b8d4f0;border-radius:10px;background:#ffffff;color:#102a43;outline:none;font-family:inherit;}',
      '.p7-search-input:focus{border-color:#0b4f8a;box-shadow:0 0 0 3px rgba(11,79,138,0.12);}',
      '.p7-btn-mic{min-width:48px;padding:0 14px;border:none;border-radius:10px;background:#0b4f8a;color:#ffffff;font-size:1rem;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;font-family:inherit;}',
      '.p7-btn-mic.is-listening{background:#c62828;animation:p7Pulse 1.1s infinite;}',
      '.p7-btn-clear{padding:0 12px;border:1px solid #b8d4f0;border-radius:10px;background:#ffffff;color:#335c81;cursor:pointer;font-family:inherit;font-size:0.9rem;}',
      '.p7-voice-hint{font-size:0.84rem;color:#0b4f8a;min-height:20px;margin:-6px 0 10px 0;}',
      '.p7-voice-hint.is-error{color:#b71c1c;}',
      '.p7-tabs{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;}',
      '.p7-tab{padding:8px 12px;border:1px solid #b8d4f0;border-radius:10px;background:#ffffff;color:#102a43;cursor:pointer;font-family:inherit;font-size:0.9rem;display:inline-flex;align-items:center;gap:6px;}',
      '.p7-tab.is-active{background:#0b4f8a;color:#ffffff;border-color:#0b4f8a;}',
      '.p7-cache-dot{width:8px;height:8px;border-radius:50%;background:#b0c4d8;display:inline-block;}',
      '.p7-cache-dot.is-cached{background:#2e7d32;}',
      '.p7-tab.is-active .p7-cache-dot.is-cached{background:#81c784;}',
      '.p7-toolbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px;font-size:0.85rem;color:#486581;}',
      '.p7-toolbar-actions{display:flex;flex-wrap:wrap;align-items:center;gap:10px;}',
      '.p7-scope-toggle{display:inline-flex;align-items:center;gap:5px;cursor:pointer;user-select:none;}',
      '.p7-btn-refresh{padding:5px 10px;border:1px solid #b8d4f0;border-radius:8px;background:#ffffff;color:#0b4f8a;cursor:pointer;font-family:inherit;font-size:0.82rem;}',
      '.p7-results{display:grid;grid-template-columns:1fr;gap:12px;}',
      '.p7-card{background:#ffffff;border:1px solid #d5e3f3;border-right:4px solid #0b4f8a;border-radius:12px;padding:14px;}',
      '.p7-card-head{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:8px;}',
      '.p7-card-title{margin:0;font-size:1.05rem;color:#0b4f8a;font-weight:700;}',
      '.p7-subtype{font-size:0.8rem;background:#e6f1fb;color:#0b4f8a;padding:3px 9px;border-radius:999px;white-space:nowrap;}',
      '.p7-card-text{font-size:0.95rem;line-height:1.9;color:#1f2933;margin:8px 0 10px 0;}',
      '.p7-chaal-box{background:#f8fbff;border:1px dashed #8bb8e8;border-radius:8px;padding:8px 10px;margin:8px 0 10px 0;font-size:0.88rem;color:#102a43;line-height:1.7;}',
      '.p7-chaal-label{font-weight:700;color:#0b4f8a;margin-left:6px;}',
      '.p7-ref-badge{display:inline-flex;flex-wrap:wrap;align-items:center;gap:6px;background:#eef6ee;border:1px solid #b7dfb9;color:#1b5e20;padding:5px 10px;border-radius:8px;font-size:0.83rem;margin-bottom:10px;}',
      '.p7-card-actions{display:flex;flex-wrap:wrap;gap:8px;padding-top:10px;border-top:1px solid #eaf1f8;}',
      '.p7-action-btn{padding:7px 13px;border-radius:8px;font-family:inherit;font-size:0.88rem;cursor:pointer;border:1px solid transparent;}',
      '.p7-btn-print{background:#ffffff;border-color:#0b4f8a;color:#0b4f8a;}',
      '.p7-btn-assign{background:#0b4f8a;color:#ffffff;}',
      '.p7-btn-assign.is-done{background:#2e7d32;}',
      '.p7-empty{text-align:center;padding:24px 12px;color:#486581;background:#ffffff;border:1px dashed #b8d4f0;border-radius:10px;}',
      '@keyframes p7Pulse{0%{box-shadow:0 0 0 0 rgba(198,40,40,0.5);}70%{box-shadow:0 0 0 10px rgba(198,40,40,0);}100%{box-shadow:0 0 0 0 rgba(198,40,40,0);}}'
    ].join('\n');
    var styleEl = document.createElement('style');
    styleEl.id = 'alraqi-p7-styles';
    styleEl.textContent = css;
    document.head.appendChild(styleEl);
  }

  function printItemA4(item, categoryLabel) {
    if (typeof global.open !== 'function') return;
    var win = global.open('', '_blank', 'width=820,height=980');
    if (!win) return;
    var chaalHtml = item.chaal ? '<div class="chaal"><strong>چال / ترتیبِ کتابت:</strong><br>' + formatMultilineHtml(item.chaal) + '</div>' : '';
    var html = [
      '<!DOCTYPE html><html lang="ur" dir="rtl"><head><meta charset="utf-8"><title>' + escapeHtml(item.title || 'پرنٹ') + '</title>',
      '<style>@page{size:A4;margin:18mm;}body{direction:rtl;font-family:"Jameel Noori Nastaleeq","Noto Nastaliq Urdu",Tahoma,sans-serif;color:#111;line-height:2;margin:0;}.sheet{border:1.5px solid #0b4f8a;border-radius:8px;padding:20px 24px;}.top-meta{display:flex;justify-content:space-between;font-size:13px;color:#0b4f8a;border-bottom:1px solid #cbd5e1;padding-bottom:8px;margin-bottom:14px;}h1{font-size:22px;color:#0b4f8a;margin:0 0 12px 0;}.content{font-size:16px;margin-bottom:18px;}.chaal{background:#f8fafc;border:1px dashed #64748b;padding:12px 14px;border-radius:6px;margin-bottom:18px;font-size:15px;}.ref{background:#f0fdf4;border:1px solid #86efac;padding:10px 14px;border-radius:6px;font-size:14px;color:#14532d;}@media print{.no-print{display:none;}}</style></head>',
      '<body><div class="sheet"><div class="top-meta"><span>شعبہ: ' + escapeHtml(categoryLabel || item.category || '') + '</span><span>نوعیت: ' + escapeHtml(item.subType || '-') + '</span></div>',
      '<h1>' + escapeHtml(item.title || '') + '</h1><div class="content">' + formatMultilineHtml(item.text || '') + '</div>',
      chaalHtml,
      '<div class="ref"><strong>حوالہ و تصدیق:</strong> کتاب: ' + escapeHtml(item.book || 'نامعلوم') + ' | مصنف: ' + escapeHtml(item.author || 'نامعلوم') + ' | صفحہ: ' + escapeHtml(item.page || '-') + '</div>',
      '</div></body></html>'
    ].join('\n');
    win.document.open(); win.document.write(html); win.document.close(); win.focus();
    setTimeout(function () { try { win.print(); } catch (e) {} }, 250);
  }

  function AlraqiP7LibraryEngine(userOptions) {
    this.options = Object.assign({}, DEFAULT_OPTIONS, userOptions || {});
    this.cache = createCacheLayer();
    this.catalog = null;
    this.activeCategoryId = null;
    this.loadedCategories = Object.create(null);
    this.cachedIds = new Set();
    this.searchQuery = '';
    this.searchAllLoaded = false;
    this.recognition = null;
    this.isListening = false;
    this.rootEl = null;
    this.els = {};
  }

  AlraqiP7LibraryEngine.prototype.indexItems = function (rawItems, catId) {
    if (!Array.isArray(rawItems)) return [];
    return rawItems.map(function (item, idx) {
      var safeItem = {
        id: item.id || (catId + '_' + (idx + 1)),
        category: item.category || catId,
        subType: item.subType || '',
        title: item.title || '',
        text: item.text || '',
        book: item.book || '',
        author: item.author || '',
        page: item.page !== undefined && item.page !== null ? String(item.page) : '',
        chaal: item.chaal || ''
      };
      safeItem._norm = normalizeUrduArabic([safeItem.title, safeItem.subType, safeItem.text, safeItem.book, safeItem.author, safeItem.chaal].join(' '));
      safeItem._normTitle = normalizeUrduArabic(safeItem.title);
      return safeItem;
    });
  };

  AlraqiP7LibraryEngine.prototype.init = function () {
    var self = this;
    injectStyles();
    this.rootEl = typeof this.options.container === 'string' ? document.querySelector(this.options.container) : this.options.container;
    if (!this.rootEl) return Promise.reject(new Error('AlraqiP7Library: Container not found.'));
    this.renderShell();
    this.bindEvents();
    this.setupVoiceSearch();
    return this.cache.getCachedCategoryIds().then(function (ids) {
      ids.forEach(function (id) { self.cachedIds.add(id); });
      return self.loadCatalog(false);
    }).then(function () {
      if (self.catalog && Array.isArray(self.catalog.categories) && self.catalog.categories.length > 0) {
        return self.selectCategory(self.catalog.categories[0].id, false);
      }
      self.setStatus('کیٹلاگ خالی ہے');
      return null;
    }).catch(function () {
      self.setStatus('لوڈنگ میں مسئلہ پیش آیا');
      if (self.els.results) self.els.results.innerHTML = '<div class="p7-empty">کیٹلاگ لوڈ نہیں ہو سکا۔</div>';
    });
  };

  AlraqiP7LibraryEngine.prototype.renderShell = function () {
    this.rootEl.innerHTML = [
      '<div class="p7-lib-wrap">',
      '  <div class="p7-header"><h2 class="p7-title">مکتبہ معالج — فوری لائبریری و وائس سرچ</h2><span class="p7-status" data-p7="status">تیار ہو رہا ہے...</span></div>',
      '  <div class="p7-search-row"><input type="search" class="p7-search-input" data-p7="searchInput" placeholder="اردو یا عربی میں تلاش کریں (عنوان، کتاب، مصنف، عبارت)..." autocomplete="off"><button type="button" class="p7-btn-mic" data-p7="micBtn" title="اردو وائس سرچ">&#127908; <span>بولیں</span></button><button type="button" class="p7-btn-clear" data-p7="clearBtn">&#10005;</button></div>',
      '  <div class="p7-voice-hint" data-p7="voiceHint"></div><div class="p7-tabs" data-p7="tabs"></div>',
      '  <div class="p7-toolbar"><span data-p7="countText">نتائج: 0</span><div class="p7-toolbar-actions"><label class="p7-scope-toggle"><input type="checkbox" data-p7="scopeToggle"> تمام لوڈ شدہ کیٹگریز میں تلاش</label><button type="button" class="p7-btn-refresh" data-p7="refreshBtn">تازہ کریں</button></div></div>',
      '  <div class="p7-results" data-p7="results"></div>',
      '</div>'
    ].join('\n');
    this.els.status = this.rootEl.querySelector('[data-p7="status"]');
    this.els.searchInput = this.rootEl.querySelector('[data-p7="searchInput"]');
    this.els.micBtn = this.rootEl.querySelector('[data-p7="micBtn"]');
    this.els.clearBtn = this.rootEl.querySelector('[data-p7="clearBtn"]');
    this.els.voiceHint = this.rootEl.querySelector('[data-p7="voiceHint"]');
    this.els.tabs = this.rootEl.querySelector('[data-p7="tabs"]');
    this.els.countText = this.rootEl.querySelector('[data-p7="countText"]');
    this.els.scopeToggle = this.rootEl.querySelector('[data-p7="scopeToggle"]');
    this.els.refreshBtn = this.rootEl.querySelector('[data-p7="refreshBtn"]');
    this.els.results = this.rootEl.querySelector('[data-p7="results"]');
  };

  AlraqiP7LibraryEngine.prototype.bindEvents = function () {
    var self = this;
    this.els.searchInput.addEventListener('input', function (e) { self.searchQuery = e.target.value || ''; self.renderResults(); });
    this.els.clearBtn.addEventListener('click', function () { self.els.searchInput.value = ''; self.searchQuery = ''; self.setVoiceHint('', false); self.renderResults(); self.els.searchInput.focus(); });
    this.els.scopeToggle.addEventListener('change', function (e) { self.searchAllLoaded = Boolean(e.target.checked); self.renderResults(); });
    this.els.refreshBtn.addEventListener('click', function () { if (self.activeCategoryId) self.selectCategory(self.activeCategoryId, true); });
    this.els.tabs.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-cat-id]');
      if (btn) self.selectCategory(btn.getAttribute('data-cat-id'), false);
    });
    this.els.results.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-action]');
      if (!btn) return;
      var item = self.findItemById(btn.getAttribute('data-item-id'), btn.getAttribute('data-cat-id'));
      if (!item) return;
      if (btn.getAttribute('data-action') === 'print') {
        var catMeta = self.getCategoryMeta(item.category);
        if (typeof self.options.onPrint === 'function') self.options.onPrint(item, catMeta);
        else printItemA4(item, catMeta ? catMeta.label : item.category);
      } else if (btn.getAttribute('data-action') === 'assign') {
        self.handleAssign(item, btn);
      }
    });
  };

  AlraqiP7LibraryEngine.prototype.setupVoiceSearch = function () {
    var self = this;
    var SpeechRecognition = global.SpeechRecognition || global.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      this.els.micBtn.addEventListener('click', function () { self.setVoiceHint('اس براؤزر میں وائس سرچ دستیاب نہیں ہے۔', true); });
      return;
    }
    var recognition = new SpeechRecognition();
    recognition.lang = this.options.voiceLang || 'ur-PK';
    recognition.interimResults = true;
    recognition.continuous = false;
    this.recognition = recognition;
    recognition.onstart = function () { self.isListening = true; self.els.micBtn.classList.add('is-listening'); self.setVoiceHint('سن رہا ہے... اردو میں بولیں', false); };
    recognition.onresult = function (event) {
      var transcript = '';
      for (var i = 0; i < event.results.length; i++) transcript += event.results[i][0].transcript;
      self.els.searchInput.value = transcript.trim();
      self.searchQuery = transcript.trim();
      self.renderResults();
    };
    recognition.onerror = function () { self.setVoiceHint('آواز سمجھنے میں مسئلہ پیش آیا۔', true); };
    recognition.onend = function () { self.isListening = false; self.els.micBtn.classList.remove('is-listening'); };
    this.els.micBtn.addEventListener('click', function () {
      if (self.isListening) { recognition.stop(); return; }
      try { recognition.start(); } catch (e) {}
    });
  };

  AlraqiP7LibraryEngine.prototype.setStatus = function (t) { if (this.els.status) this.els.status.textContent = t; };
  AlraqiP7LibraryEngine.prototype.setVoiceHint = function (t, isErr) {
    if (!this.els.voiceHint) return;
    this.els.voiceHint.textContent = t || '';
    if (isErr) this.els.voiceHint.classList.add('is-error');
    else this.els.voiceHint.classList.remove('is-error');
  };

  AlraqiP7LibraryEngine.prototype.loadCatalog = function (forceNetwork) {
    var self = this;
    return this.cache.getCatalog().then(function (cached) {
      if (cached && cached.data && !forceNetwork) {
        self.catalog = cached.data;
        self.renderTabs();
        self.setStatus('آف لائن کیش سے تیار');
        if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
          self.fetchJson(self.options.catalogUrl).then(function (fresh) {
            if (fresh && Array.isArray(fresh.categories)) { self.catalog = fresh; self.cache.saveCatalog(fresh); self.renderTabs(); }
          }).catch(function () {});
        }
        return self.catalog;
      }
      return self.fetchJson(self.options.catalogUrl).then(function (fresh) {
        self.catalog = fresh; self.cache.saveCatalog(fresh); self.renderTabs(); self.setStatus('کیٹلاگ محفوظ ہو گیا'); return fresh;
      });
    });
  };

  AlraqiP7LibraryEngine.prototype.getCategoryMeta = function (catId) {
    if (!this.catalog || !Array.isArray(this.catalog.categories)) return null;
    for (var i = 0; i < this.catalog.categories.length; i++) if (this.catalog.categories[i].id === catId) return this.catalog.categories[i];
    return null;
  };

  AlraqiP7LibraryEngine.prototype.resolveCategoryUrl = function (catMeta) {
    if (!catMeta || !catMeta.file) return '';
    if (/^(https?:\/\/|\/|\.)/.test(catMeta.file)) return catMeta.file;
    var base = (this.catalog && this.catalog.basePath) || this.options.baseDataPath || './data/';
    if (base.charAt(base.length - 1) !== '/') base += '/';
    return base + catMeta.file;
  };

  AlraqiP7LibraryEngine.prototype.selectCategory = function (catId, forceRefresh) {
    var self = this, catMeta = this.getCategoryMeta(catId);
    if (!catMeta) return Promise.resolve([]);
    this.activeCategoryId = catId;
    this.renderTabs();
    if (!forceRefresh && this.loadedCategories[catId]) {
      this.setStatus(catMeta.label + ' — فوری لوڈ'); this.renderResults(); return Promise.resolve(this.loadedCategories[catId]);
    }
    this.els.results.innerHTML = '<div class="p7-empty">مواد لوڈ ہو رہا ہے...</div>';
    return this.cache.getCategory(catId).then(function (cachedRecord) {
      var expectedVersion = catMeta.version || '1.0';
      if (!forceRefresh && cachedRecord && Array.isArray(cachedRecord.items) && cachedRecord.version === expectedVersion) {
        self.loadedCategories[catId] = self.indexItems(cachedRecord.items, catId);
        self.cachedIds.add(catId); self.renderTabs(); self.setStatus(catMeta.label + ' — آف لائن کیش'); self.renderResults();
        return self.loadedCategories[catId];
      }
      return self.fetchJson(self.resolveCategoryUrl(catMeta)).then(function (data) {
        var rawItems = Array.isArray(data) ? data : (Array.isArray(data && data.items) ? data.items : []);
        self.loadedCategories[catId] = self.indexItems(rawItems, catId);
        self.cachedIds.add(catId); self.cache.saveCategory(catId, expectedVersion, rawItems);
        self.renderTabs(); self.setStatus(catMeta.label + ' — آف لائن محفوظ'); self.renderResults();
        return self.loadedCategories[catId];
      });
    });
  };

  AlraqiP7LibraryEngine.prototype.fetchJson = function (url) {
    return fetch(url, { cache: 'no-cache' }).then(function (res) { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); });
  };

  AlraqiP7LibraryEngine.prototype.renderTabs = function () {
    if (!this.catalog || !Array.isArray(this.catalog.categories)) { this.els.tabs.innerHTML = ''; return; }
    var self = this;
    this.els.tabs.innerHTML = this.catalog.categories.map(function (cat) {
      var activeClass = cat.id === self.activeCategoryId ? ' is-active' : '';
      var cachedClass = self.cachedIds.has(cat.id) ? ' is-cached' : '';
      return '<button type="button" class="p7-tab' + activeClass + '" data-cat-id="' + escapeHtml(cat.id) + '"><span class="p7-cache-dot' + cachedClass + '"></span><span>' + escapeHtml(cat.label) + '</span></button>';
    }).join('');
  };

  AlraqiP7LibraryEngine.prototype.getSearchPool = function () {
    if (!this.searchAllLoaded) return this.loadedCategories[this.activeCategoryId] || [];
    var pool = [];
    Object.keys(this.loadedCategories).forEach(function (k) { if (Array.isArray(this.loadedCategories[k])) pool = pool.concat(this.loadedCategories[k]); }, this);
    return pool;
  };

  AlraqiP7LibraryEngine.prototype.searchItems = function (queryText) {
    var items = this.getSearchPool(), normQuery = normalizeUrduArabic(queryText);
    if (!normQuery) return items;
    var tokens = normQuery.split(' ').filter(Boolean), scored = [];
    for (var i = 0; i < items.length; i++) {
      var item = items[i], ok = true, score = 0;
      for (var t = 0; t < tokens.length; t++) {
        if (item._norm.indexOf(tokens[t]) === -1) { ok = false; break; }
        score += (item._normTitle.indexOf(tokens[t]) !== -1) ? 3 : 1;
      }
      if (ok) scored.push({ item: item, score: score });
    }
    scored.sort(function (a, b) { return b.score - a.score; });
    return scored.map(function (e) { return e.item; });
  };

  AlraqiP7LibraryEngine.prototype.renderResults = function () {
    var matches = this.searchItems(this.searchQuery), total = matches.length, limit = this.options.maxRenderResults || 80;
    var visible = matches.slice(0, limit);
    this.els.countText.textContent = total > limit ? 'کل نتائج: ' + total + ' (پہلے ' + limit + ')' : 'نتائج: ' + total;
    if (visible.length === 0) { this.els.results.innerHTML = '<div class="p7-empty">اس تلاش کے مطابق کوئی مواد نہیں ملا۔</div>'; return; }
    this.els.results.innerHTML = visible.map(function (item) {
      var chaalBlock = item.chaal ? '<div class="p7-chaal-box"><span class="p7-chaal-label">چال / ترتیب:</span> ' + formatMultilineHtml(item.chaal) + '</div>' : '';
      var subTypeBadge = item.subType ? '<span class="p7-subtype">' + escapeHtml(item.subType) + '</span>' : '';
      return '<article class="p7-card"><div class="p7-card-head"><h3 class="p7-card-title">' + escapeHtml(item.title) + '</h3>' + subTypeBadge + '</div>'
        + '<div class="p7-card-text">' + formatMultilineHtml(item.text) + '</div>' + chaalBlock
        + '<div class="p7-ref-badge"><strong>&#10004; حوالہ و تصدیق:</strong> <span>کتاب: ' + escapeHtml(item.book || 'نامعلوم') + '</span> | <span>صفحہ/سطر: ' + escapeHtml(item.page || '-') + '</span></div>'
        + '<div class="p7-card-actions"><button type="button" class="p7-action-btn p7-btn-print" data-action="print" data-cat-id="' + escapeHtml(item.category) + '" data-item-id="' + escapeHtml(item.id) + '">A4 پرنٹ</button>'
        + '<button type="button" class="p7-action-btn p7-btn-assign" data-action="assign" data-cat-id="' + escapeHtml(item.category) + '" data-item-id="' + escapeHtml(item.id) + '">مریض کو تفویض کریں</button></div></article>';
    }).join('\n');
  };

  AlraqiP7LibraryEngine.prototype.findItemById = function (itemId, catId) {
    if (catId && this.loadedCategories[catId]) {
      var catItems = this.loadedCategories[catId];
      for (var i = 0; i < catItems.length; i++) if (String(catItems[i].id) === String(itemId)) return catItems[i];
    }
    return null;
  };

  AlraqiP7LibraryEngine.prototype.handleAssign = function (item, btnEl) {
    if (typeof this.options.onAssignToPatient === 'function') this.options.onAssignToPatient(item);
    if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
      global.dispatchEvent(new global.CustomEvent('alraqi:assign-library-item', { detail: item }));
    }
    if (btnEl) {
      var orig = btnEl.textContent;
      btnEl.classList.add('is-done'); btnEl.textContent = 'تفویض کر دیا گیا';
      setTimeout(function () { btnEl.classList.remove('is-done'); btnEl.textContent = orig; }, 1500);
    }
  };

  global.AlraqiP7Library = {
    create: function (opts) { return new AlraqiP7LibraryEngine(opts); },
    mount: function (opts) { var e = new AlraqiP7LibraryEngine(opts); e.init(); return e; },
    normalizeUrduArabic: normalizeUrduArabic,
    printItemA4: printItemA4
  };
})(typeof window !== 'undefined' ? window : globalThis);
