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

  /* ---------------------------------------------------------------------------
     Supabase 연동 (REST + Auth)
     ---------------------------------------------------------------------------
     - 카탈로그(rooms·questions)는 anonKey로 읽어 앱 상태에 ‘합쳐’ 쓴다.
       서버가 비어 있거나 실패해도 시드/로컬 데이터가 그대로 남아 빈 화면이 되지 않는다.
     - 쓰기(문제·신고·도전 기록)는 로그인 세션이 있을 때만 시도한다.
       세션이 없으면 { ok:false, reason:'no_session' }으로 조용히 돌려준다.
     - 익명 로그인은 프로젝트 설정이 켜져 있어야 한다(꺼져 있으면 422). 앱은 이 실패를
       화면에 드러내지 않고 로컬 모드로 계속 동작한다.

       GET  {url}/rest/v1/rooms?select=*&order=sort_order.asc
       GET  {url}/rest/v1/questions?select=...&status=eq.open&limit=500
       POST {url}/rest/v1/questions       (로그인 시, 내가 낸 문제)
       POST {url}/rest/v1/reports         (로그인 시, 신고·현장 예외 제보)
       POST {url}/auth/v1/signup          (익명 로그인 — 설정 필요)
       POST {url}/auth/v1/token?grant_type=password
     --------------------------------------------------------------------------- */
  var UNREACHABLE = 'network';

  function SupabaseClient(cfg) {
    cfg = cfg || {};
    this.url = String(cfg.url || '').replace(/\/+$/, '');
    this.key = cfg.key || '';
    this.fetchImpl = cfg.fetchImpl || (global.fetch ? global.fetch.bind(global) : null);
    this.storage = cfg.storage || usableStorage();
    this.sessionKey = cfg.sessionKey || 'fqb.sb.session';
    this.session = this.readSession();
    this.lastError = '';
  }

  SupabaseClient.prototype.readSession = function () {
    try {
      var raw = this.storage.getItem(this.sessionKey);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !s.access_token) return null;
      /* 만료된 세션도 버리지 않는다 — refresh_token으로 갱신해 같은 계정을 이어 쓴다 */
      return s;
    } catch (e) { return null; }
  };

  SupabaseClient.prototype.writeSession = function (s) {
    this.session = s;
    try {
      if (s) this.storage.setItem(this.sessionKey, JSON.stringify(s));
      else this.storage.removeItem(this.sessionKey);
    } catch (e) { /* 저장 실패해도 이번 세션은 유지 */ }
  };

  SupabaseClient.prototype.token = function () {
    return (this.session && this.session.access_token) || this.key;
  };

  SupabaseClient.prototype.headers = function (extra, auth) {
    var h = { apikey: this.key, Accept: 'application/json' };
    if (auth !== false) h.Authorization = 'Bearer ' + this.token();
    if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) h[k] = extra[k];
    return h;
  };

  SupabaseClient.prototype.request = function (url, opts) {
    var self = this;
    if (!this.fetchImpl) return Promise.reject(new Error('no_fetch'));
    return this.fetchImpl(url, opts || {}).then(function (res) {
      return res.text().then(function (text) {
        var body = null;
        if (text) { try { body = JSON.parse(text); } catch (e) { body = text; } }
        if (!res.ok) {
          var msg = (body && (body.error_code || body.message || body.msg)) || ('HTTP ' + res.status);
          var err = new Error(msg);
          err.status = res.status;
          err.body = body;
          throw err;
        }
        return body;
      });
    }).catch(function (e) {
      self.lastError = String((e && e.message) || UNREACHABLE);
      throw e;
    });
  };

  SupabaseClient.prototype.rest = function (path, opts) {
    opts = opts || {};
    return this.request(this.url + '/rest/v1/' + path, {
      method: opts.method || 'GET',
      headers: this.headers(opts.headers, opts.auth),
      body: opts.body
    });
  };

  SupabaseClient.prototype.authRequest = function (path, body) {
    return this.request(this.url + '/auth/v1/' + path, {
      method: 'POST',
      headers: { apikey: this.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    });
  };

  function sessionFromAuth(b) {
    if (!b || !b.access_token) return null;
    return {
      access_token: b.access_token,
      refresh_token: b.refresh_token || '',
      expires_at: b.expires_at || Math.floor(Date.now() / 1000) + (b.expires_in || 3600),
      user_id: (b.user && b.user.id) || ''
    };
  }

  /* 익명 로그인 — 프로젝트에서 Allow anonymous sign-ins가 켜져 있어야 한다 */
  SupabaseClient.prototype.signInAnonymously = function () {
    var self = this;
    return this.authRequest('signup', {}).then(function (b) {
      var s = sessionFromAuth(b);
      if (!s) throw new Error('no_token');
      self.writeSession(s);
      return { ok: true, user: (b && b.user) || null };
    }).catch(function (e) {
      return { ok: false, reason: String((e && e.message) || e), status: e && e.status };
    });
  };

  SupabaseClient.prototype.signInWithPassword = function (email, password) {
    var self = this;
    return this.authRequest('token?grant_type=password', { email: email, password: password })
      .then(function (b) {
        var s = sessionFromAuth(b);
        if (!s) throw new Error('no_token');
        self.writeSession(s);
        return { ok: true, user: (b && b.user) || null };
      }).catch(function (e) {
        return { ok: false, reason: String((e && e.message) || e), status: e && e.status };
      });
  };

  SupabaseClient.prototype.signOut = function () {
    this.writeSession(null);
    return { ok: true };
  };

  SupabaseClient.prototype.isSignedIn = function () { return this.isFresh(); };

  /* 만료 1분 전부터는 ‘갱신 필요’로 본다 */
  SupabaseClient.prototype.isFresh = function () {
    return !!(this.session && this.session.access_token &&
      (!this.session.expires_at || Date.now() < this.session.expires_at * 1000 - 60000));
  };

  /* 만료된 익명 세션을 refresh_token으로 이어 쓴다 (매시간 새 계정이 생기는 것을 막는다) */
  SupabaseClient.prototype.refreshSession = function () {
    var self = this;
    if (!this.session || !this.session.refresh_token) return Promise.resolve({ ok: false, reason: 'no_refresh' });
    return this.authRequest('token?grant_type=refresh_token', { refresh_token: this.session.refresh_token })
      .then(function (b) {
        var s = sessionFromAuth(b);
        if (!s) throw new Error('no_token');
        if (!s.refresh_token) s.refresh_token = self.session.refresh_token;
        self.writeSession(s);
        return { ok: true, user: (b && b.user) || null };
      }).catch(function (e) {
        self.writeSession(null);
        return { ok: false, reason: String((e && e.message) || e) };
      });
  };

  /* 쓰기 전에 세션을 보장한다: 살아 있으면 그대로, 만료면 갱신, 없으면 익명 가입 */
  SupabaseClient.prototype.ensureSession = function () {
    var self = this;
    if (this.isFresh()) return Promise.resolve({ ok: true, user: { id: this.session.user_id } });
    if (this.session && this.session.refresh_token) {
      return this.refreshSession().then(function (r) {
        if (r && r.ok) return r;
        return self.signInAnonymously();
      });
    }
    return this.signInAnonymously();
  };

  /* RPC 호출 — 실패해도 예외를 던지지 않는다(앱은 로컬 모드로 계속 동작) */
  SupabaseClient.prototype.rpc = function (fn, args) {
    var self = this;
    return this.ensureSession().then(function (s) {
      if (!s || !s.ok) return { ok: false, reason: (s && s.reason) || 'no_session' };
      return self.rest('rpc/' + fn, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(args || {})
      }).then(function (b) {
        return { ok: true, data: b };
      }).catch(function (e) {
        return { ok: false, reason: String((e && e.message) || e), status: e && e.status };
      });
    }).catch(function (e) {
      return { ok: false, reason: String((e && e.message) || e) };
    });
  };

  /* 서버 카탈로그(방·문제) 읽기 — 실패해도 예외를 던지지 않는다 */
  SupabaseClient.prototype.pullCatalog = function (limit) {
    var self = this;
    var q = 'id,room_id,author_label,body,options,answer_index,explanation,promo,status,solves,useful_count,defenses,report_count,created_at';
    return Promise.all([
      this.rest('rooms?select=*&order=sort_order.asc'),
      this.rest('questions?select=' + encodeURIComponent(q) + '&status=eq.open&limit=' + (limit || 500))
    ]).then(function (res) {
      return {
        ok: true,
        rooms: Array.isArray(res[0]) ? res[0] : [],
        questions: Array.isArray(res[1]) ? res[1] : []
      };
    }).catch(function (e) {
      return { ok: false, reason: String((e && e.message) || e), status: e && e.status };
    });
  };

  /* 내가 낸 문제를 서버에 올린다 (익명 로그인 세션 자동 보장).
     author_id는 서버 트리거가 auth.uid()로 채우고, 하루 10문제 상한도 DB가 강제한다. */
  SupabaseClient.prototype.pushQuestion = function (p, roomId) {
    var self = this;
    return this.ensureSession().then(function (s) {
      if (!s || !s.ok) return { ok: false, reason: (s && s.reason) || 'no_session' };
      var row = {
        room_id: roomId || p.roomId,
        author_id: (self.session && self.session.user_id) || null,
        author_label: String(p.author || '').slice(0, 24),
        body: p.question,
        options: p.options,
        answer_index: p.answer,
        explanation: p.explain,
        promo: p.promo || '',
        status: 'open'
      };
      return self.rest('questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify(row)
      }).then(function (b) {
        return { ok: true, row: Array.isArray(b) ? b[0] : b };
      }).catch(function (e) {
        return { ok: false, reason: String((e && e.message) || e), status: e && e.status };
      });
    });
  };

  /* 신고·현장 예외 제보 — key는 DB 문제의 uuid 또는 시드 문제의 앱 id('seed-12').
     하루 5건 상한·중복 신고는 DB(reports_before_insert)가 막는다. */
  SupabaseClient.prototype.pushReport = function (report, key) {
    return this.rpc('fn_report_question', {
      p_key: String(key || '').slice(0, 64),
      p_reason: String(report.code || 'etc').slice(0, 12),
      p_note: String(report.note || '').slice(0, 60)
    });
  };

  /* 답안 기록 — 시드 문제(seed-N)와 DB 문제(uuid) 모두. 한 문제당 한 번만 저장된다. */
  SupabaseClient.prototype.recordAttempt = function (a) {
    a = a || {};
    return this.rpc('fn_record_attempt', {
      p_key: String(a.key || '').slice(0, 64),
      p_room: String(a.room || '').slice(0, 20),
      p_picked: (a.picked == null ? -1 : a.picked),
      p_timedout: !!a.timedOut,
      p_elapsed: Math.max(0, Math.min(600000, Math.round(a.elapsed || 0))),
      p_correct: !!a.correct
    });
  };

  /* 유익함 — DB 문제만(직접 푼 문제·하루 10개 규칙은 DB가 확인) */
  SupabaseClient.prototype.voteUseful = function (questionId) {
    return this.rpc('fn_vote_useful', { p_question: questionId });
  };

  /* 내 프로필·서버 잔액 — 앱이 화면 포인트를 서버 정본으로 맞출 때 쓴다.
     잔액은 profiles.points_balance이며 앱은 이 값을 그대로 표시한다(기기 저장값 무시). */
  SupabaseClient.prototype.myProfile = function () {
    return this.rpc('fn_my_profile', {});
  };

  /* 오늘의 5문제 보너스 — 서버가 5문제·오늘 풀이(0.4초 이상)를 확인한 뒤 +2P.
     하루 1회는 daily_claims 기본키가 막는다. 반환: [{awarded, balance}] */
  SupabaseClient.prototype.claimDailyBonus = function (ids) {
    var keys = (Array.isArray(ids) ? ids : []).slice(0, 5).map(function (k) {
      return String(k == null ? '' : k).slice(0, 64);
    });
    return this.rpc('fn_claim_daily_bonus', { p_ids: keys });
  };

  /* 내 원장 최근 n건 — 포인트 화면의 적립 내역을 서버 기록으로 보여 준다 */
  SupabaseClient.prototype.pullLedger = function (limit) {
    var n = Math.max(1, Math.min(50, limit || 20));
    return this.rest('ledger_entries?select=kind,label,amount,status,created_at&order=created_at.desc&limit=' + n)
      .then(function (b) { return { ok: true, data: Array.isArray(b) ? b : [] }; })
      .catch(function (e) { return { ok: false, reason: String((e && e.message) || e) }; });
  };

  /* 경량 이벤트 — 유입원(?src=ebook) · 오늘의 5문제 시작/완주 · (시드) 유익함 · 소장 업그레이드 클릭 */
  SupabaseClient.prototype.logEvent = function (type, opts) {
    opts = opts || {};
    return this.rpc('fn_log_event', {
      p_type: String(type || '').slice(0, 24),
      p_src: String(opts.src || '').slice(0, 32),
      p_room: String(opts.room || '').slice(0, 20),
      p_key: String(opts.key || '').slice(0, 64),
      p_meta: (opts.meta && typeof opts.meta === 'object') ? opts.meta : {}
    });
  };

  function createSupabase(cfg) {
    return new SupabaseClient(cfg || {});
  }

  function createAdapter(cfg) {
    cfg = cfg || {};
    return cfg.mode === 'api' ? new ApiAdapter(cfg) : new LocalAdapter(cfg);
  }

  global.FQBData = {
    createAdapter: createAdapter,
    createSupabase: createSupabase,
    SupabaseClient: SupabaseClient,
    LocalAdapter: LocalAdapter,
    ApiAdapter: ApiAdapter,
    memoryStorage: memoryStorage
  };
})(window);
