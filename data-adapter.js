/* 현장지식 퀴즈북 — 데이터 어댑터 (DB 전환 준비 레이어)
 *
 * app.js는 이 파일이 제공하는 인터페이스만 쓴다. 지금은 localStorage 어댑터가 기본이고,
 * 서버(PostgreSQL/Supabase)가 준비되면 createAdapter({ mode: 'api', apiBase: '…' })로
 * 바꿔 끼우면 화면·로직 코드는 손대지 않는다.
 *
 *   var store = FQBData.createAdapter({ key, normalize, seed });   // 기본: local
 *   store.load()   → { state, source: 'storage' | 'seed' }
 *   store.save(s)  → 즉시 로컬 캐시 저장 (오프라인에서도 화면이 유지된다)
 *   store.reset()  → 캐시 삭제
 *   store.status() → { mode, pending, lastError, pushedAt, pulledAt }
 *   store.sync()   → (api 모드) 서버 스냅숏 당겨오기
 *
 * api 모드 엔드포인트 규약 (schema.sql 참고):
 *   GET  {base}/state       200 { state: {...} } | 404 (신규 사용자)
 *   PUT  {base}/state       200 { ok: true }            ← 지금은 스냅숏 통짜 저장
 *   이후 증분 API로 옮길 때: POST /questions, POST /attempts, POST /reports, POST /purchases
 *   (schema.sql의 questions / attempts / reports / purchases 테이블과 1:1)
 *
 * 주의: index.html의 CSP는 connect-src 'self'다. 실제 서버에 붙일 때는
 *       connect-src에 해당 오리진(예: https://*.supabase.co)을 추가해야 요청이 나간다.
 */
(function (global) {
  'use strict';

  function memoryStorage() {
    var mem = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
      setItem: function (k, v) { mem[k] = String(v); },
      removeItem: function (k) { delete mem[k]; }
    };
  }

  function usableStorage() {
    try {
      var s = global.localStorage;
      var probe = '__fqb_probe__';
      s.setItem(probe, '1');
      s.removeItem(probe);
      return s;
    } catch (e) {
      return memoryStorage();
    }
  }

  function LocalAdapter(cfg) {
    this.mode = 'local';
    this.key = cfg.key;
    this.normalize = cfg.normalize;
    this.seed = cfg.seed;
    this.storage = cfg.storage || usableStorage();
    this.pushedAt = 0;
    this.pulledAt = 0;
    this.lastError = '';
    this.pending = false;
  }

  LocalAdapter.prototype.load = function () {
    var raw = null;
    try { raw = this.storage.getItem(this.key); } catch (e) { raw = null; }
    if (raw) {
      try {
        var s = this.normalize(JSON.parse(raw));
        if (s) return { state: s, source: 'storage' };
      } catch (e) { /* 깨진 저장값은 버리고 새로 시작한다 */ }
    }
    return { state: this.seed(), source: 'seed' };
  };

  LocalAdapter.prototype.save = function (state) {
    try {
      this.storage.setItem(this.key, JSON.stringify(state));
      this.pushedAt = Date.now();
      this.lastError = '';
      return true;
    } catch (e) {
      this.lastError = String((e && e.message) || e);
      return false;
    }
  };

  LocalAdapter.prototype.reset = function () {
    try { this.storage.removeItem(this.key); } catch (e) { /* 무시 */ }
  };

  LocalAdapter.prototype.status = function () {
    return {
      mode: this.mode, pending: false, lastError: this.lastError,
      pushedAt: this.pushedAt, pulledAt: this.pulledAt, persist: !!this.storage
    };
  };

  LocalAdapter.prototype.sync = function () {
    return Promise.resolve({ ok: false, reason: 'local_mode' });
  };

  /* 서버 어댑터 — 로컬 캐시에 먼저 쓰고(오프라인 유지) 서버에 밀어 넣는다.
     1,000문항·수천 건의 시도 기록이 쌓이면 스냅숏 통짜 저장 대신 증분 API로 바꾼다. */
  function ApiAdapter(cfg) {
    LocalAdapter.call(this, cfg);
    this.mode = 'api';
    this.base = String(cfg.apiBase || '').replace(/\/+$/, '');
    this.fetchImpl = cfg.fetchImpl || (global.fetch ? global.fetch.bind(global) : null);
    this.debounceMs = cfg.debounceMs || 900;
    this._timer = null;
  }
  ApiAdapter.prototype = Object.create(LocalAdapter.prototype);
  ApiAdapter.prototype.constructor = ApiAdapter;

  ApiAdapter.prototype.save = function (state) {
    var ok = LocalAdapter.prototype.save.call(this, state);
    this.pending = true;
    this._queue();
    return ok;
  };

  ApiAdapter.prototype._queue = function () {
    var self = this;
    if (this._timer) clearTimeout(this._timer);
    this._timer = setTimeout(function () { self.flush(); }, this.debounceMs);
  };

  ApiAdapter.prototype.flush = function () {
    var self = this;
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    if (!this.base || !this.fetchImpl) {
      this.lastError = 'no_api_base';
      return Promise.resolve({ ok: false, reason: 'no_api_base' });
    }
    var raw = null;
    try { raw = this.storage.getItem(this.key); } catch (e) { raw = null; }
    if (!raw) { this.pending = false; return Promise.resolve({ ok: true, empty: true }); }
    return this.fetchImpl(this.base + '/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: raw,
      credentials: 'same-origin'
    }).then(function (res) {
      if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : '?'));
      self.pending = false;
      self.pushedAt = Date.now();
      self.lastError = '';
      return { ok: true };
    }).catch(function (e) {
      self.lastError = String((e && e.message) || e);
      return { ok: false, reason: self.lastError };
    });
  };

  ApiAdapter.prototype.sync = function () {
    var self = this;
    if (!this.base || !this.fetchImpl) return Promise.resolve({ ok: false, reason: 'no_api_base' });
    return this.fetchImpl(this.base + '/state', {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      credentials: 'same-origin'
    }).then(function (res) {
      if (res && res.status === 404) return { ok: true, empty: true };
      if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : '?'));
      return res.json().then(function (body) {
        var s = body && body.state ? self.normalize(body.state) : null;
        if (!s) return { ok: true, empty: true };
        self.pulledAt = Date.now();
        return { ok: true, state: s };
      });
    }).catch(function (e) {
      self.lastError = String((e && e.message) || e);
      return { ok: false, reason: self.lastError };
    });
  };

  ApiAdapter.prototype.status = function () {
    var s = LocalAdapter.prototype.status.call(this);
    s.mode = 'api';
    s.pending = !!this.pending;
    s.apiBase = this.base;
    return s;
  };

  function createAdapter(cfg) {
    cfg = cfg || {};
    return cfg.mode === 'api' ? new ApiAdapter(cfg) : new LocalAdapter(cfg);
  }

  global.FQBData = {
    createAdapter: createAdapter,
    LocalAdapter: LocalAdapter,
    ApiAdapter: ApiAdapter,
    memoryStorage: memoryStorage
  };
})(window);
