-- =============================================================================
--  현장지식 퀴즈북 — Supabase / PostgreSQL 스키마 (v1, 4일 차)
--
--  지금 앱은 localStorage에 통째로 저장한다(app.js의 state 객체, data-adapter.js의 LocalAdapter).
--  이 파일은 그 state를 서버로 옮길 때 그대로 쓸 수 있는 테이블 구조다.
--
--    app.js state            →  테이블
--    ---------------------------------------------------------------------
--    problems[]              →  questions
--    solved / picks          →  attempts
--    usefulByMe / 유익함 수    →  question_votes
--    reportsByMe / reportLog →  reports            (사유 코드: wrong·spam·abuse·etc)
--    points / ledger[]       →  ledger_entries     (잔액은 point_balances 뷰로 계산)
--    paid / passes24 / shortPass / shortUses / passSpend
--                            →  purchases + chapter_unlocks
--    attend {days, freezes, passes}
--                            →  attendance_days + profiles 카운터
--    rankings[]              →  weekly_rankings 뷰 (ledger_entries 집계)
--    출제자 지분·정산          →  payouts + payout_shares
--
--  실행: Supabase SQL Editor에 그대로 붙여 넣으면 된다(idempotent 하게 작성).
--  전제: auth.users(Supabase Auth), 배포 전에는 RLS를 켠 채로 시작한다.
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1) 프로필 (앱의 사용자)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  nickname      text not null default '익명',            -- 랭킹에 보이는 이름 (앱: author / '크로옹')
  my_promo      text not null default '',               -- 한 줄 홍보 (가게명·지역·채널, 링크·전화 금지)
  points_balance integer not null default 0,            -- 비정규화 캐시. 정본은 ledger_entries 합계
  streak_days   integer not null default 0,
  freezes       smallint not null default 0 check (freezes between 0 and 2),   -- 출석 보호권
  pass_credits  smallint not null default 0 check (pass_credits >= 0),         -- 24시간 무료 열람권
  is_operator   boolean not null default false,          -- 신고 검토·포인트 회수 권한
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  constraint nickname_len check (char_length(nickname) between 1 and 24),
  constraint promo_no_link check (my_promo !~* '(https?://|www\.|\b01[016-9][-.\s]?\d{3,4}[-.\s]?\d{4}\b)')
);

comment on column public.profiles.points_balance is '1P = 1원. 최소 출금 5,000P. 정본은 ledger_entries(status=done) 합계.';

-- -----------------------------------------------------------------------------
-- 2) 분야 방 (앱 ROOMS와 같은 id를 쓴다)
-- -----------------------------------------------------------------------------
create table if not exists public.rooms (
  id          text primary key,
  name        text not null,
  emoji       text not null default '',
  description text not null default '',
  intro       text not null default '',
  deep_title  text not null default '',                 -- 유료 심화 챕터 제목
  kind        text not null default 'paid' check (kind in ('paid', 'free')),
  category    text not null default 'mfg',              -- mfg / tech / life (앱 홈 카테고리 필터)
  sort_order  smallint not null default 0,
  created_at  timestamptz not null default now()
);

insert into public.rooms (id, name, emoji, description, intro, deep_title, kind, sort_order) values
  ('robot',    '자동화로봇·PLC', '🤖', '설치·시운전·티칭 현장 감각',   '설치부터 양산 대응까지, 매뉴얼에는 순서만 있고 감각은 없는 일들.', '심화 · 인터록과 통신 트러블슈팅', 'paid', 1),
  ('kitchen',  '요리·외식업',    '🍳', '육수·불 조절·염도 실전',       '주방에서 몸으로 익힌 불과 간의 기준. 레시피에는 안 적히는 것들.', '심화 · 육수 배합과 염도 설계',     'paid', 2),
  ('electric', '전기·설비',      '⚡', '차단기·결선·측정 기본기',      '결선 한 가닥, 차단기 한 개에서 갈리는 현장 실수.',                 '심화 · 절연저항과 접지 측정',     'paid', 3),
  ('factory',  '제조현장·안전',  '🏭', '양산 대응·품질·위험작업',      '초물부터 라인 정지까지, 공정이 돌아간 뒤에 배우는 것들.',          '심화 · 양산 대응과 위험작업 절차', 'paid', 4),
  ('fun',      '상식·넌센스',    '🧠', '수도·사자성어·넌센스 워밍업',  '수도·사자성어·넌센스로 몸풀기. 여기선 점수보다 웃음이 먼저입니다.', '', 'free', 5)
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- 3) 문제
--    보기 4개·정답 미노출 같은 앱의 1차 검수를 DB에서도 강제한다.
-- -----------------------------------------------------------------------------
create table if not exists public.questions (
  id            uuid primary key default gen_random_uuid(),
  room_id       text not null references public.rooms (id),
  author_id     uuid references public.profiles (id) on delete set null,
  author_label  text not null default '',               -- 탈퇴·비로그인 출제자 표시용 (앱: '로봇 9년차')
  body          text not null,                          -- 질문
  options       jsonb not null,                         -- ["보기1","보기2","보기3","보기4"]
  answer_index  smallint not null,                      -- 0~3
  explanation   text not null,
  promo         text not null default '',
  status        text not null default 'open'
                check (status in ('open', 'revealed', 'review', 'seized')),
  solves        integer not null default 0 check (solves >= 0),
  useful_count  integer not null default 0 check (useful_count >= 0),
  defenses      integer not null default 0 check (defenses >= 0),
  report_count  smallint not null default 0 check (report_count between 0 and 99),
  created_at    timestamptz not null default now(),
  revealed_at   timestamptz,                           -- 48시간 미해결 자동 공개
  reviewed_at   timestamptz,                           -- 신고 3회 → 검토 대기
  seized_at     timestamptz,                           -- 운영자 승인 → 회수
  constraint options_is_4 check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) = 4),
  constraint answer_index_range check (answer_index between 0 and 3),
  constraint body_len check (char_length(body) between 10 and 200),
  constraint explanation_len check (char_length(explanation) between 10 and 500),
  constraint promo_len check (char_length(promo) <= 40)
);

comment on column public.questions.status is 'open: 도전 가능 · revealed: 48시간 지나 정답 공개 · review: 신고 3회로 비공개 · seized: 운영자 승인 회수';

create index if not exists questions_room_open_idx on public.questions (room_id, status, solves);
create index if not exists questions_created_idx   on public.questions (created_at desc);
create index if not exists questions_author_idx    on public.questions (author_id, created_at desc);

-- 보기 중복 금지 + 정답이 질문에 노출 금지 (앱 submitProblem과 같은 규칙)
create or replace function public.questions_validate() returns trigger
language plpgsql as $$
declare
  v_opts text[];
  v_ans  text;
begin
  select array_agg(value) into v_opts from jsonb_array_elements_text(new.options);
  if array_length(v_opts, 1) <> 4 then
    raise exception '보기는 4개여야 합니다';
  end if;
  if (select count(distinct regexp_replace(lower(o), '[\s.,·、。!?~''"()\[\]{}<>/\\:;_+*=*-]', '', 'g'))
        from unnest(v_opts) as o) <> 4 then
    raise exception '보기 4개가 서로 달라야 합니다';
  end if;
  v_ans := regexp_replace(lower(v_opts[new.answer_index + 1]), '[\s.,·、。!?~''"()\[\]{}<>/\\:;_+*=*-]', '', 'g');
  if char_length(v_ans) >= 4 and position(v_ans in regexp_replace(lower(new.body), '[\s.,·、。!?~''"()\[\]{}<>/\\:;_+*=*-]', '', 'g')) > 0 then
    raise exception '정답이 질문 문장에 그대로 들어 있습니다';
  end if;
  if new.promo ~* '(https?://|www\.|\b01[016-9][-.\s]?\d{3,4}[-.\s]?\d{4}\b)' then
    raise exception '한 줄 홍보에는 링크·전화번호를 넣을 수 없습니다';
  end if;
  return new;
end;
$$;

drop trigger if exists questions_validate_trg on public.questions;
create trigger questions_validate_trg before insert or update of body, options, answer_index, promo on public.questions
  for each row execute function public.questions_validate();

-- -----------------------------------------------------------------------------
-- 4) 도전 기록 (한 문제당 한 번)
--    picks: -1 = 시간 초과
-- -----------------------------------------------------------------------------
create table if not exists public.attempts (
  id              bigint generated by default as identity primary key,
  question_id     uuid not null references public.questions (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  picked_index    smallint check (picked_index between -1 and 3),
  correct         boolean not null default false,
  timed_out       boolean not null default false,
  elapsed_ms      integer not null default 0 check (elapsed_ms >= 0),
  points_awarded  smallint not null default 0,
  created_at      timestamptz not null default now(),
  constraint one_attempt_per_question unique (question_id, user_id)
);

create index if not exists attempts_user_idx on public.attempts (user_id, created_at desc);

-- 한 문제는 한 번만: 시도·정답 수·방어 수·포인트를 한 트랜잭션으로 반영한다.
-- (앱 recordAnswer()를 서버로 옮긴 형태. 지금은 클라이언트가 계산하고, 서버 이관 시 이 함수를 RPC로 호출)
create or replace function public.fn_record_attempt(
  p_question uuid,
  p_user     uuid,
  p_picked   smallint,
  p_timedout boolean default false,
  p_elapsed  integer default 0
) returns table (correct boolean, points smallint)
language plpgsql security definer set search_path = public as $$
declare
  q          public.questions;
  v_correct  boolean;
  v_points   smallint := 0;
  v_free     boolean;
begin
  select * into q from public.questions where id = p_question for update;
  if q.id is null then raise exception '문제를 찾을 수 없습니다'; end if;
  if q.author_id = p_user then raise exception '내가 낸 문제는 적립되지 않습니다'; end if;

  v_correct := (not p_timedout) and p_picked = q.answer_index;
  select (kind = 'free') into v_free from public.rooms where id = q.room_id;

  if v_correct then
    v_points := case when v_free then 1 else 5 end;
    update public.questions set solves = solves + 1 where id = q.id;
    insert into public.ledger_entries (user_id, kind, label, amount, status, question_id, room_id, confirmed_at)
      values (p_user, 'solve', '정답 적립', v_points, 'done', q.id, q.room_id, now());
  else
    update public.questions set defenses = defenses + 1 where id = q.id;
    if q.author_id is not null then
      insert into public.ledger_entries (user_id, kind, label, amount, status, question_id, room_id, confirmed_at)
        values (q.author_id, 'defense', '방어 보너스', 1, 'done', q.id, q.room_id, now());
    end if;
  end if;

  insert into public.attempts (question_id, user_id, picked_index, correct, timed_out, elapsed_ms, points_awarded)
    values (q.id, p_user, case when p_timedout then -1 else p_picked end, v_correct, p_timedout, p_elapsed, v_points);

  update public.profiles p set points_balance = p.points_balance + v_points where p.id = p_user;
  if not v_correct and q.author_id is not null then
    update public.profiles p set points_balance = p.points_balance + 1 where p.id = q.author_id;
  end if;

  return query select v_correct, v_points;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5) 유익함 (직접 푼 문제만, 하루 10개까지 — 앱 규칙과 동일)
-- -----------------------------------------------------------------------------
create table if not exists public.question_votes (
  question_id uuid not null references public.questions (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (question_id, user_id)
);

create or replace function public.fn_vote_useful(p_question uuid, p_user uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_today_count integer;
  v_useful      integer;
begin
  if not exists (select 1 from public.attempts where question_id = p_question and user_id = p_user) then
    raise exception '직접 푼 문제에만 유익함을 줄 수 있습니다';
  end if;
  select count(*) into v_today_count from public.question_votes
    where user_id = p_user
      and (created_at at time zone 'Asia/Seoul')::date = (now() at time zone 'Asia/Seoul')::date;
  if v_today_count >= 10 then
    raise exception '유익함은 하루 10개까지입니다';
  end if;

  insert into public.question_votes (question_id, user_id) values (p_question, p_user) on conflict do nothing;
  update public.questions set useful_count = useful_count + 1 where id = p_question
    returning useful_count into v_useful;
  return v_useful;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6) 신고 (사유 필수) — 3회 누적 시 문제만 자동 비공개, 포인트 회수는 운영자 승인 후
-- -----------------------------------------------------------------------------
create table if not exists public.reports (
  id          bigint generated by default as identity primary key,
  question_id uuid not null references public.questions (id) on delete cascade,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reason      text not null check (reason in ('wrong', 'spam', 'abuse', 'etc')),
  note        text not null default '' check (char_length(note) <= 60),
  status      text not null default 'open' check (status in ('open', 'accepted', 'dismissed')),
  created_at  timestamptz not null default now(),
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  constraint one_report_per_user unique (question_id, reporter_id)
);

create index if not exists reports_question_idx on public.reports (question_id, created_at desc);
create index if not exists reports_status_idx   on public.reports (status, created_at desc);

create or replace function public.fn_report_question(
  p_question uuid, p_reporter uuid, p_reason text, p_note text default ''
) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_count   smallint;
  v_author  uuid;
begin
  if p_reason not in ('wrong', 'spam', 'abuse', 'etc') then
    raise exception '신고 사유를 선택해 주세요';
  end if;
  select author_id into v_author from public.questions where id = p_question;
  if v_author = p_reporter then raise exception '내가 낸 문제는 신고할 수 없습니다'; end if;
  if not exists (select 1 from public.questions where id = p_question and status = 'open') then
    raise exception '이미 비공개·검토 중인 문제입니다';
  end if;
  if not exists (select 1 from public.attempts where question_id = p_question and user_id = p_reporter) then
    raise exception '직접 도전한 뒤에만 신고할 수 있습니다';
  end if;

  insert into public.reports (question_id, reporter_id, reason, note)
    values (p_question, p_reporter, p_reason, left(coalesce(p_note, ''), 60));

  update public.questions set report_count = report_count + 1 where id = p_question
    returning report_count into v_count;

  if v_count >= 3 then
    update public.questions set status = 'review', reviewed_at = now()
      where id = p_question and status = 'open';
  end if;
  return v_count;
end;
$$;

-- 운영자 승인 — 문제 회수 + 관련 포인트 회수(신고만으로는 사라지지 않는다)
create or replace function public.fn_seize_question(p_question uuid, p_operator uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_lost integer := 0;
begin
  if not exists (select 1 from public.profiles where id = p_operator and is_operator) then
    raise exception '운영자 권한이 필요합니다';
  end if;

  update public.questions set status = 'seized', seized_at = now() where id = p_question and status = 'review';

  with reverted as (
    update public.ledger_entries
       set status = 'rejected', confirmed_at = null
     where question_id = p_question and status in ('done', 'pending')
     returning user_id, amount
  )
  select coalesce(sum(amount), 0)::integer into v_lost from reverted;

  update public.profiles p
     set points_balance = greatest(0, p.points_balance - sub.sum_amount)
    from (
      select user_id, sum(amount) as sum_amount
        from public.ledger_entries
       where question_id = p_question and status = 'rejected'
       group by user_id
    ) sub
   where p.id = sub.user_id;

  update public.reports set status = 'accepted', reviewed_by = p_operator, reviewed_at = now()
   where question_id = p_question and status = 'open';

  return v_lost;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7) 구매 (긴급 열람 3회 묶음 2,700원 / 전체 소장 19,000원 / 차액 업그레이드 16,300원)
--    금액·수수료는 앱의 수익 구조와 같은 값이다: PG 12.39%, 출제자 풀 60%.
-- -----------------------------------------------------------------------------
create table if not exists public.purchases (
  id          bigint generated by default as identity primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  product     text not null check (product in ('pass_bundle', 'chapter_book', 'upgrade')),
  room_id     text references public.rooms (id),        -- 방 하나만 사는 상품이 생길 때 사용
  amount      integer not null check (amount >= 0),      -- 실제 청구 금액(원)
  net_amount  integer not null default 0,                -- PG 수수료 차감 실수령
  pool_amount integer not null default 0,                -- 출제자 풀(target: 정가의 60%)
  status      text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'refunded')),
  pg_provider text not null default '',
  pg_txn_id   text not null default '',
  created_at  timestamptz not null default now(),
  paid_at     timestamptz
);

create index if not exists purchases_user_idx on public.purchases (user_id, created_at desc);

comment on table public.purchases is '2,700원(3회 묶음) / 19,000원(소장) / 16,300원(묶음 구매자 차액). 누적 결제가 19,000원을 넘지 않게 서버에서 검증한다.';

-- 열람 권한 (소장 / 24시간권 / 1시간권)
create table if not exists public.chapter_unlocks (
  id         bigint generated by default as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  room_id    text not null references public.rooms (id) on delete cascade,
  kind       text not null check (kind in ('paid', 'pass24', 'pass1h')),
  expires_at timestamptz,                                -- null = 영구(소장)
  created_at timestamptz not null default now()
);

create unique index if not exists chapter_unlocks_permanent_idx
  on public.chapter_unlocks (user_id, room_id) where expires_at is null;
create index if not exists chapter_unlocks_live_idx
  on public.chapter_unlocks (user_id, room_id, expires_at);

-- -----------------------------------------------------------------------------
-- 8) 포인트 원장 (앱 ledger) — 잔액은 이 표의 합계가 정본
-- -----------------------------------------------------------------------------
create table if not exists public.ledger_entries (
  id           bigint generated by default as identity primary key,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  kind         text not null check (kind in ('solve', 'author', 'defense', 'payout', 'seize', 'withdraw')),
  label        text not null default '',
  amount       integer not null,                          -- 음수 = 회수·출금
  status       text not null default 'done' check (status in ('pending', 'done', 'rejected')),
  question_id  uuid references public.questions (id) on delete set null,
  room_id      text references public.rooms (id),
  payout_id    bigint,                                    -- 아래 payouts 참조(순환 참조를 피해 FK는 뒤에서)
  created_at   timestamptz not null default now(),
  confirmed_at timestamptz
);

create index if not exists ledger_user_idx on public.ledger_entries (user_id, created_at desc);
create index if not exists ledger_question_idx on public.ledger_entries (question_id);

create or replace view public.point_balances
with (security_invoker = true) as
select p.id as user_id,
       coalesce(sum(e.amount) filter (where e.status = 'done'), 0)::integer as balance,
       coalesce(sum(e.amount) filter (where e.status = 'pending'), 0)::integer as pending
  from public.profiles p
  left join public.ledger_entries e on e.user_id = p.id
 group by p.id;

-- 출제 포인트는 유익함 2개를 받아야 확정된다 (앱 markUseful과 동일)
create or replace function public.fn_confirm_author_points(p_question uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_useful integer;
begin
  select useful_count into v_useful from public.questions where id = p_question;
  if coalesce(v_useful, 0) < 2 then return; end if;

  with confirmed as (
    update public.ledger_entries
       set status = 'done', confirmed_at = now()
     where question_id = p_question and kind = 'author' and status = 'pending'
     returning user_id, amount
  ), total as (
    select user_id, sum(amount) as amount from confirmed group by user_id
  )
  update public.profiles p
     set points_balance = p.points_balance + t.amount
    from total t
   where p.id = t.user_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 9) 정산 (분야별 수익 풀 → 문제별·출제자별 지분)
--    앱의 contributions()/capShares()와 같은 계산을 서버에서 다시 하고, 결과만 저장한다.
-- -----------------------------------------------------------------------------
create table if not exists public.payouts (
  id            bigint generated by default as identity primary key,
  room_id       text not null references public.rooms (id),
  period_month  date not null,                            -- 그 달 1일
  gross_amount  integer not null default 0,               -- 판매 정가 합계
  net_amount    integer not null default 0,               -- PG 차감 후 실수령
  pool_amount   integer not null default 0,               -- 출제자 풀(정가의 60%)
  distributed   integer not null default 0,               -- 실제 분배액(상한 초과분 제외)
  undistributed integer not null default 0,               -- 상한 초과로 운영자 귀속
  status        text not null default 'draft' check (status in ('draft', 'confirmed', 'paid')),
  created_at    timestamptz not null default now(),
  unique (room_id, period_month)
);

create table if not exists public.payout_shares (
  id          bigint generated by default as identity primary key,
  payout_id   bigint not null references public.payouts (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  question_id uuid references public.questions (id) on delete set null,
  score       integer not null default 0,                 -- 유익함 × 6 + 정답 수
  share_pct   numeric(5, 2) not null default 0 check (share_pct between 0 and 40),  -- 문제당 상한 40%
  amount      integer not null default 0,
  created_at  timestamptz not null default now()
);

create index if not exists payout_shares_user_idx on public.payout_shares (user_id);

-- -----------------------------------------------------------------------------
-- 10) 출금 신청
-- -----------------------------------------------------------------------------
create table if not exists public.withdrawals (
  id            bigint generated by default as identity primary key,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  amount        integer not null check (amount >= 5000),  -- 최소 5,000P
  account_label text not null default '',                 -- 마스킹된 계좌 표시
  status        text not null default 'requested'
                check (status in ('requested', 'approved', 'paid', 'rejected')),
  requested_at  timestamptz not null default now(),
  paid_at       timestamptz
);

-- 출금 1건 = 원장 1건. 잔액보다 큰 출금은 막는다.
create or replace function public.fn_request_withdrawal(p_user uuid, p_amount integer) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_balance integer;
  v_id      bigint;
begin
  if p_amount < 5000 then raise exception '최소 5,000P부터 출금할 수 있습니다'; end if;
  select coalesce(sum(amount), 0) into v_balance
    from public.ledger_entries where user_id = p_user and status = 'done';
  if v_balance < p_amount then raise exception '출금 가능한 포인트가 부족합니다'; end if;

  insert into public.withdrawals (user_id, amount) values (p_user, p_amount) returning id into v_id;
  insert into public.ledger_entries (user_id, kind, label, amount, status, confirmed_at)
    values (p_user, 'withdraw', '출금 신청', -p_amount, 'done', now());
  update public.profiles set points_balance = points_balance - p_amount where id = p_user;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 11) 출석 (연속 출석·보호권·7일마다 열람권 1장)
-- -----------------------------------------------------------------------------
create table if not exists public.attendance_days (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  day        date not null,
  streak     integer not null default 1 check (streak >= 0),
  freeze_used boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);

-- -----------------------------------------------------------------------------
-- 12) 주간 랭킹 (앱 rankFor()와 같은 집계: 최근 7일 정답/방어)
-- -----------------------------------------------------------------------------
create or replace view public.weekly_rankings
with (security_invoker = true) as
select e.room_id,
       e.kind,
       e.user_id,
       p.nickname,
       p.my_promo,
       count(*)::integer as score
  from public.ledger_entries e
  join public.profiles p on p.id = e.user_id
 where e.status = 'done'
   and e.kind in ('solve', 'defense')
   and e.created_at >= now() - interval '7 days'
 group by e.room_id, e.kind, e.user_id, p.nickname, p.my_promo;

-- -----------------------------------------------------------------------------
-- 13) 공개용 문제 뷰 — 미해결(아무도 못 푼) 남의 문제는 본문을 내보내지 않는다
--     (앱의 블라인드 게이트를 서버에서도 지킨다: 10초 예산은 fn_record_attempt의 elapsed_ms로 검증)
-- -----------------------------------------------------------------------------
create or replace view public.questions_public
with (security_invoker = true) as
select q.id,
       q.room_id,
       case
         when q.status = 'open' and q.solves = 0 and q.author_id is distinct from auth.uid() then null
         else q.body
       end as body,
       case
         when q.status = 'open' and q.solves = 0 and q.author_id is distinct from auth.uid() then null
         else q.options
       end as options,
       q.answer_index,
       case
         when q.status = 'open' and q.solves = 0 and q.author_id is distinct from auth.uid() then null
         else q.explanation
       end as explanation,
       q.author_id,
       q.author_label,
       q.promo,
       q.status,
       q.solves,
       q.useful_count,
       q.defenses,
       q.report_count,
       q.created_at,
       q.revealed_at
  from public.questions q
 where q.status in ('open', 'revealed');

-- 정답이 공개돼도 되는지(내가 낸 문제·48시간 경과)를 한 번에 판단하는 도우미
create or replace function public.can_see_answer(p_question uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.questions q
     where q.id = p_question
       and (q.author_id = p_user
            or q.status in ('revealed', 'review', 'seized')
            or q.solves > 0
            or q.created_at <= now() - interval '48 hours'
            or exists (select 1 from public.attempts a where a.question_id = q.id and a.user_id = p_user))
  );
$$;

-- -----------------------------------------------------------------------------
-- 14) RLS — 기본은 전부 잠그고, 자기 것만 연다
-- -----------------------------------------------------------------------------
alter table public.profiles        enable row level security;
alter table public.rooms           enable row level security;
alter table public.questions       enable row level security;
alter table public.attempts        enable row level security;
alter table public.question_votes  enable row level security;
alter table public.reports         enable row level security;
alter table public.purchases       enable row level security;
alter table public.chapter_unlocks enable row level security;
alter table public.ledger_entries  enable row level security;
alter table public.payouts         enable row level security;
alter table public.payout_shares   enable row level security;
alter table public.withdrawals     enable row level security;
alter table public.attendance_days enable row level security;

drop policy if exists profiles_self_read on public.profiles;
create policy profiles_self_read on public.profiles for select to authenticated using (id = auth.uid());
drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists rooms_read on public.rooms;
create policy rooms_read on public.rooms for select to anon, authenticated using (true);

drop policy if exists questions_read on public.questions;
create policy questions_read on public.questions for select to anon, authenticated
  using (status in ('open', 'revealed') or author_id = auth.uid());
drop policy if exists questions_insert_own on public.questions;
create policy questions_insert_own on public.questions for insert to authenticated
  with check (author_id = auth.uid() and status = 'open');

drop policy if exists attempts_own on public.attempts;
create policy attempts_own on public.attempts for select to authenticated using (user_id = auth.uid());
drop policy if exists votes_own on public.question_votes;
create policy votes_own on public.question_votes for select to authenticated using (user_id = auth.uid());
drop policy if exists reports_own_read on public.reports;
create policy reports_own_read on public.reports for select to authenticated using (reporter_id = auth.uid());
drop policy if exists ledger_own on public.ledger_entries;
create policy ledger_own on public.ledger_entries for select to authenticated using (user_id = auth.uid());
drop policy if exists purchases_own on public.purchases;
create policy purchases_own on public.purchases for select to authenticated using (user_id = auth.uid());
drop policy if exists unlocks_own on public.chapter_unlocks;
create policy unlocks_own on public.chapter_unlocks for select to authenticated using (user_id = auth.uid());
drop policy if exists shares_own on public.payout_shares;
create policy shares_own on public.payout_shares for select to authenticated using (user_id = auth.uid());
drop policy if exists withdrawals_own on public.withdrawals;
create policy withdrawals_own on public.withdrawals for select to authenticated using (user_id = auth.uid());
drop policy if exists attendance_own on public.attendance_days;
create policy attendance_own on public.attendance_days for select to authenticated using (user_id = auth.uid());

-- 쓰기(insert/update)는 위 fn_* (security definer)와 서버(Edge Function, service_role)만 한다.
-- 클라이언트가 포인트를 직접 고치지 못하게 하는 것이 이 설계의 핵심이다.

-- -----------------------------------------------------------------------------
-- 15) 통계용 뷰 — 운영자 대시보드
-- -----------------------------------------------------------------------------
create or replace view public.room_stats
with (security_invoker = true) as
select r.id as room_id,
       r.name,
       count(q.id) filter (where q.status <> 'seized')                    as question_count,
       count(q.id) filter (where q.status = 'open' and q.solves = 0)      as unsolved_count,
       count(q.id) filter (where q.useful_count >= 2 and q.solves > 0
                           and r.kind = 'paid')                          as book_count,
       coalesce(sum(q.solves), 0)                                         as total_solves,
       count(q.id) filter (where q.status = 'review')                     as review_count
  from public.rooms r
  left join public.questions q on q.room_id = r.id
 group by r.id, r.name;


-- =============================================================================
-- 16) 2026-12-03 서버 쓰기 완결 마이그레이션 (적용 완료)
--     위 1~15절의 함수 중 p_user를 인자로 받던 fn_record_attempt / fn_vote_useful /
--     fn_report_question / fn_request_withdrawal은 이 절에서 drop-and-create로 교체된다.
--     (새 함수는 auth.uid()만 쓰므로 익명 사용자가 남의 id로 적립·신고·출금할 수 없다.)
--     새로 실행할 때는 이 파일 전체를 그대로 SQL Editor에 붙여 넣으면 된다.
-- =============================================================================

-- =============================================================================
--  현장지식 퀴즈북 — 서버 쓰기 완결 마이그레이션 (2026-12-03, PWA v3.8)
--
--  목적: 익명 로그인 사용자가 앱에서 실제로 하는 모든 쓰기가 RLS/RPC 아래에서
--        막히지 않고 저장되게 한다. (프로필 자동 생성 → 출제 → 답안 → 유익함 →
--        신고 → 유입원(?src) → 오늘의 5문제 시작/완주)
--  원칙:
--    - 쓰기는 security definer 함수(RPC)만. 함수는 p_user를 받지 않고 auth.uid()를 쓴다
--      (익명 사용자가 남의 id로 적립·신고하는 구멍을 막는다).
--    - 일일 상한은 DB에서 강제한다: 출제 10 · 신고 5 · 유익함 10 · 이벤트 200.
--    - 기존 schema.sql 위에 그대로 실행할 수 있게(idempotent) 썼다.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0) 프로필 자동 생성 — auth.users INSERT 시 public.profiles 행을 만든다
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, nickname) values (new.id, '익명')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 기존 계정 백필 (프로필이 없던 익명 계정)
insert into public.profiles (id)
select u.id from auth.users u
 where not exists (select 1 from public.profiles p where p.id = u.id)
on conflict (id) do nothing;

-- 본인 프로필 열람·수정 — 포인트·권한 열은 앱이 직접 못 바꾼다.
-- (표(table) 권한을 회수한 뒤 열(column) 권한만 주는 방식 — PostgreSQL은 표 권한이 있으면
--  열 권한 회수를 무시하므로 두 단계가 모두 필요하다. security definer RPC는 소유자(postgres)로 실행돼 통과한다.)
drop policy if exists profiles_self_insert on public.profiles;
revoke insert on public.profiles from anon, authenticated;
revoke update on public.profiles from anon, authenticated;
grant update (nickname, my_promo, last_seen_at) on public.profiles to authenticated;

-- -----------------------------------------------------------------------------
-- 1) 신고 — 사유 '현장마다 다름(context)' 추가, DB 문제가 아닌 시드 문제도 키로 신고
--    + INSERT RLS 정책 + 하루 5건 상한 + 3회 누적 자동 비공개
-- -----------------------------------------------------------------------------
alter table public.reports add column if not exists question_key text not null default '';
alter table public.reports alter column question_id drop not null;

alter table public.reports drop constraint if exists reports_reason_check;
alter table public.reports add constraint reports_reason_check
  check (reason in ('wrong', 'context', 'spam', 'abuse', 'etc'));

alter table public.reports drop constraint if exists reports_target_check;
alter table public.reports add constraint reports_target_check
  check (question_id is not null or char_length(question_key) between 1 and 64);

create unique index if not exists reports_key_user_uq
  on public.reports (question_key, reporter_id) where question_key <> '';

create or replace function public.reports_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_author uuid;
  v_today  integer;
begin
  if new.reporter_id is distinct from auth.uid() and coalesce(auth.role(), '') <> 'service_role' then
    raise exception '본인 신고만 남길 수 있습니다';
  end if;

  -- 키가 실제 DB 문제의 uuid면 그 문제로 연결한다(앱은 시드 문제도 신고할 수 있다)
  if new.question_id is null and new.question_key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select q.id into new.question_id from public.questions q where q.id = new.question_key::uuid;
  end if;

  if new.question_id is not null then
    select author_id into v_author from public.questions where id = new.question_id;
    if v_author = new.reporter_id then raise exception '내가 낸 문제는 신고할 수 없습니다'; end if;
  end if;

  select count(*) into v_today from public.reports
   where reporter_id = new.reporter_id
     and (created_at at time zone 'Asia/Seoul')::date = (now() at time zone 'Asia/Seoul')::date;
  if v_today >= 5 then raise exception '신고는 하루 5건까지입니다'; end if;

  return new;
end;
$$;

drop trigger if exists reports_before_insert_trg on public.reports;
create trigger reports_before_insert_trg before insert on public.reports
  for each row execute function public.reports_before_insert();

create or replace function public.reports_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_count  smallint;
  v_status text;
begin
  if new.question_id is null then return new; end if;
  update public.questions
     set report_count = least(99, report_count + 1)
   where id = new.question_id
  returning report_count, status into v_count, v_status;
  if coalesce(v_count, 0) >= 3 and v_status = 'open' then
    update public.questions set status = 'review', reviewed_at = now()
     where id = new.question_id and status = 'open';
  end if;
  return new;
end;
$$;

drop trigger if exists reports_after_insert_trg on public.reports;
create trigger reports_after_insert_trg after insert on public.reports
  for each row execute function public.reports_after_insert();

drop policy if exists reports_insert_own on public.reports;
create policy reports_insert_own on public.reports for insert to authenticated
  with check (reporter_id = auth.uid());

-- 신고 RPC — 신고자 id를 인자로 받지 않는다(위조 차단). 누적 신고 수를 돌려준다.
drop function if exists public.fn_report_question(uuid, uuid, text, text);
create or replace function public.fn_report_question(p_key text, p_reason text, p_note text default '')
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_key   text;
  v_qid   uuid;
  v_count integer;
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  if p_reason not in ('wrong', 'context', 'spam', 'abuse', 'etc') then
    raise exception '신고 사유를 선택해 주세요';
  end if;
  v_key := left(coalesce(p_key, ''), 64);
  if char_length(v_key) < 1 then raise exception '문제 키가 필요합니다'; end if;

  if v_key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select q.id into v_qid from public.questions q where q.id = v_key::uuid;
  end if;

  insert into public.reports (question_id, question_key, reporter_id, reason, note)
  values (v_qid, v_key, v_uid, p_reason, left(coalesce(p_note, ''), 60));

  select count(*) into v_count from public.reports
   where (v_qid is not null and question_id = v_qid)
      or (question_key = v_key and question_key <> '');
  return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2) 답안 기록 — 시드 문제(앱 id seed-N)와 DB 문제(uuid)를 모두 기록
--    한 문제당 한 번(중복 방지). 포인트는 이 함수에서 지급하지 않는다(서버 채점은 별도 과제).
-- -----------------------------------------------------------------------------
alter table public.attempts add column if not exists question_key text not null default '';
alter table public.attempts alter column question_id drop not null;
create unique index if not exists attempts_key_user_uq
  on public.attempts (question_key, user_id) where question_key <> '';

alter table public.attempts drop constraint if exists attempts_elapsed_ms_check;
alter table public.attempts add constraint attempts_elapsed_ms_check
  check (elapsed_ms between 0 and 600000);
alter table public.attempts drop constraint if exists attempts_owner_check;
alter table public.attempts add constraint attempts_owner_check
  check (question_id is not null or char_length(question_key) between 1 and 64);

drop function if exists public.fn_record_attempt(uuid, uuid, smallint, boolean, integer);
create or replace function public.fn_record_attempt(
  p_key      text,
  p_room     text default '',
  p_picked   smallint default -1,
  p_timedout boolean default false,
  p_elapsed  integer default 0,
  p_correct  boolean default false
) returns table (saved boolean, correct boolean)
language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_key     text;
  v_qid     uuid;
  v_answer  smallint;
  v_correct boolean := coalesce(p_correct, false);
  v_rows    integer := 0;
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  v_key := left(coalesce(p_key, ''), 64);
  if char_length(v_key) < 1 then raise exception '문제 키가 필요합니다'; end if;
  if coalesce(p_room, '') <> '' and not exists (select 1 from public.rooms r where r.id = p_room) then
    raise exception '없는 분야입니다';
  end if;
  if coalesce(p_timedout, false) then v_correct := false; end if;

  if v_key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select q.id, q.answer_index into v_qid, v_answer from public.questions q where q.id = v_key::uuid;
    if v_qid is not null then
      v_correct := (not coalesce(p_timedout, false)) and coalesce(p_picked, -1) = v_answer;
      if exists (select 1 from public.attempts a where a.question_id = v_qid and a.user_id = v_uid) then
        return query select false, v_correct;
        return;
      end if;
    end if;
  end if;

  insert into public.attempts (question_id, question_key, user_id, picked_index, correct, timed_out, elapsed_ms)
  values (v_qid, v_key, v_uid,
          case when coalesce(p_timedout, false) then -1 else greatest(-1, least(3, coalesce(p_picked, -1))) end,
          v_correct,
          coalesce(p_timedout, false),
          greatest(0, least(600000, coalesce(p_elapsed, 0))))
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  return query select (v_rows > 0), v_correct;
end;
$$;

drop policy if exists attempts_insert_own on public.attempts;
create policy attempts_insert_own on public.attempts for insert to authenticated
  with check (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 3) 유익함 — 직접 푼 DB 문제만, 하루 10개. (시드 문제의 유익함은 events로 남긴다)
-- -----------------------------------------------------------------------------
drop function if exists public.fn_vote_useful(uuid, uuid);
create or replace function public.fn_vote_useful(p_question uuid)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_today  integer;
  v_useful integer;
  v_rows   integer := 0;
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  if not exists (select 1 from public.attempts a where a.question_id = p_question and a.user_id = v_uid) then
    raise exception '직접 푼 문제에만 유익함을 줄 수 있습니다';
  end if;
  select count(*) into v_today from public.question_votes
   where user_id = v_uid
     and (created_at at time zone 'Asia/Seoul')::date = (now() at time zone 'Asia/Seoul')::date;
  if v_today >= 10 then raise exception '유익함은 하루 10개까지입니다'; end if;

  insert into public.question_votes (question_id, user_id) values (p_question, v_uid)
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    select useful_count into v_useful from public.questions where id = p_question;
    return coalesce(v_useful, 0);
  end if;

  update public.questions set useful_count = useful_count + 1 where id = p_question
  returning useful_count into v_useful;
  if coalesce(v_useful, 0) >= 2 then
    perform public.fn_confirm_author_points(p_question);
  end if;
  return coalesce(v_useful, 0);
end;
$$;

-- -----------------------------------------------------------------------------
-- 4) 출제 — author_id는 서버가 채우고(BEFORE INSERT), 하루 10문제 상한
-- -----------------------------------------------------------------------------
create or replace function public.questions_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_today integer;
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') then
    if new.author_id is null then new.author_id := v_uid; end if;
    if v_uid is null or new.author_id <> v_uid then
      raise exception '본인 이름으로만 문제를 낼 수 있습니다';
    end if;
    select count(*) into v_today from public.questions
     where author_id = v_uid
       and (created_at at time zone 'Asia/Seoul')::date = (now() at time zone 'Asia/Seoul')::date;
    if v_today >= 10 then raise exception '문제는 하루 10개까지 낼 수 있습니다'; end if;
  end if;
  return new;
end;
$$;

drop trigger if exists questions_before_insert_trg on public.questions;
create trigger questions_before_insert_trg before insert on public.questions
  for each row execute function public.questions_before_insert();

-- -----------------------------------------------------------------------------
-- 5) 이벤트 — 유입원(?src) · 오늘의 5문제 시작/완주 · (시드) 유익함 · 소장 업그레이드 클릭
-- -----------------------------------------------------------------------------
create table if not exists public.events (
  id           bigint generated by default as identity primary key,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  type         text not null check (type in ('visit', 'daily_start', 'daily_complete', 'useful', 'upgrade_click', 'reader_open', 'reader_done')),
  src          text not null default '' check (char_length(src) <= 32),
  room_id      text references public.rooms (id),
  question_key text not null default '' check (char_length(question_key) <= 64),
  meta         jsonb not null default '{}'::jsonb,
  day          date not null default (now() at time zone 'Asia/Seoul')::date,
  created_at   timestamptz not null default now()
);

create index if not exists events_type_day_idx on public.events (type, day, src);
create index if not exists events_user_day_idx on public.events (user_id, day);
create unique index if not exists events_visit_uq     on public.events (user_id, day, src) where type = 'visit';
create unique index if not exists events_daily_start_uq on public.events (user_id, day) where type = 'daily_start';
create unique index if not exists events_daily_done_uq  on public.events (user_id, day) where type = 'daily_complete';

-- 28일 차(2026-12-12): 📖 독서 퍼널(reader_open·reader_done) 허용.
-- 이미 만들어진 DB에는 이 두 줄만 따로 실행하면 된다(새로 만드는 DB는 위 create table에 포함).
-- 실행 후 앱의 READER_EVENTS_READY를 true로 바꾸면 계측이 시작된다.
alter table public.events drop constraint if exists events_type_check;
alter table public.events add constraint events_type_check
  check (type in ('visit', 'daily_start', 'daily_complete', 'useful', 'upgrade_click', 'reader_open', 'reader_done'));

alter table public.events enable row level security;
drop policy if exists events_own_read on public.events;
create policy events_own_read on public.events for select to authenticated using (user_id = auth.uid());

create or replace function public.fn_log_event(
  p_type text,
  p_src  text default '',
  p_room text default '',
  p_key  text default '',
  p_meta jsonb default '{}'::jsonb
) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_day   date := (now() at time zone 'Asia/Seoul')::date;
  v_src   text;
  v_meta  jsonb;
  v_id    bigint;
  v_today integer;
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  if p_type not in ('visit', 'daily_start', 'daily_complete', 'useful', 'upgrade_click', 'reader_open', 'reader_done') then
    raise exception '알 수 없는 이벤트입니다';
  end if;

  v_src := left(coalesce(p_src, ''), 32);
  if v_src <> '' and v_src !~* '^[a-z0-9_-]{1,32}$' then v_src := ''; end if;

  v_meta := coalesce(p_meta, '{}'::jsonb);
  if jsonb_typeof(v_meta) <> 'object' then v_meta := '{}'::jsonb; end if;

  select count(*) into v_today from public.events where user_id = v_uid and day = v_day;
  if v_today >= 200 then raise exception '오늘 기록할 수 있는 이벤트 수를 넘었습니다'; end if;
  if p_type = 'useful' then
    select count(*) into v_today from public.events
     where user_id = v_uid and day = v_day and type = 'useful';
    if v_today >= 20 then raise exception '유익함 이벤트가 너무 많습니다'; end if;
  end if;

  insert into public.events (user_id, type, src, room_id, question_key, meta, day)
  values (v_uid, p_type, v_src,
          case when exists (select 1 from public.rooms r where r.id = p_room) then p_room else null end,
          left(coalesce(p_key, ''), 64), v_meta, v_day)
  on conflict do nothing
  returning id into v_id;
  return v_id;
end;
$$;

-- 운영자 대시보드용 집계 뷰 (일별 유입원·세트 퍼널)
create or replace view public.event_daily
with (security_invoker = true) as
select day,
       type,
       src,
       count(*)::integer as events,
       count(distinct user_id)::integer as users
  from public.events
 group by day, type, src;

-- -----------------------------------------------------------------------------
-- 6) 출금 — 금액만 받고 사용자는 auth.uid()로 고정 (남의 포인트 출금 차단)
-- -----------------------------------------------------------------------------
drop function if exists public.fn_request_withdrawal(uuid, integer);
create or replace function public.fn_request_withdrawal(p_amount integer)
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_balance integer;
  v_id      bigint;
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  if p_amount < 5000 then raise exception '최소 5,000P부터 출금할 수 있습니다'; end if;
  select coalesce(sum(amount), 0) into v_balance
    from public.ledger_entries where user_id = v_uid and status = 'done';
  if v_balance < p_amount then raise exception '출금 가능한 포인트가 부족합니다'; end if;

  insert into public.withdrawals (user_id, amount) values (v_uid, p_amount) returning id into v_id;
  insert into public.ledger_entries (user_id, kind, label, amount, status, confirmed_at)
    values (v_uid, 'withdraw', '출금 신청', -p_amount, 'done', now());
  update public.profiles set points_balance = points_balance - p_amount where id = v_uid;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7) 실행 권한 — 익명(anon)은 어떤 쓰기 함수도 직접 못 부른다
-- -----------------------------------------------------------------------------
revoke all on function public.handle_new_user()          from public, anon, authenticated;
revoke all on function public.reports_before_insert()    from public, anon, authenticated;
revoke all on function public.reports_after_insert()     from public, anon, authenticated;
revoke all on function public.questions_before_insert()  from public, anon, authenticated;
revoke all on function public.can_see_answer(uuid, uuid) from public, anon;
revoke all on function public.fn_confirm_author_points(uuid) from public, anon;
revoke all on function public.fn_seize_question(uuid, uuid)  from public, anon;
revoke all on function public.fn_report_question(text, text, text) from public, anon;
revoke all on function public.fn_record_attempt(text, text, smallint, boolean, integer, boolean) from public, anon;
revoke all on function public.fn_vote_useful(uuid) from public, anon;
revoke all on function public.fn_request_withdrawal(integer) from public, anon;
revoke all on function public.fn_log_event(text, text, text, text, jsonb) from public, anon;

grant execute on function public.can_see_answer(uuid, uuid) to authenticated;
grant execute on function public.fn_confirm_author_points(uuid) to authenticated;
grant execute on function public.fn_seize_question(uuid, uuid) to authenticated;
grant execute on function public.fn_report_question(text, text, text) to authenticated;
grant execute on function public.fn_record_attempt(text, text, smallint, boolean, integer, boolean) to authenticated;
grant execute on function public.fn_vote_useful(uuid) to authenticated;
grant execute on function public.fn_request_withdrawal(integer) to authenticated;
grant execute on function public.fn_log_event(text, text, text, text, jsonb) to authenticated;

commit;


-- =============================================================================
-- 17) 보안·포인트 정본화 (2026-12-03, PWA v3.9)
--     원문: work/supabase-hardening.sql (적용 완료). 이 절은 같은 내용이며, 위 스키마를
--     이미 적용한 프로젝트에 그대로 다시 실행해도 안전하다(idempotent).
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 0) 원장 확장 — '오늘의 보너스(daily)'·'복습(review)' 종류 허용 + 문제 키 보관
-- -----------------------------------------------------------------------------
alter table public.ledger_entries drop constraint if exists ledger_entries_kind_check;
alter table public.ledger_entries add constraint ledger_entries_kind_check
  check (kind in ('solve', 'author', 'defense', 'payout', 'seize', 'withdraw', 'review', 'daily'));

alter table public.ledger_entries add column if not exists question_key text not null default '';

-- 같은 문제를 두 번 적립하지 못하게 원장 자체에 한 줄만 남긴다.
create unique index if not exists ledger_solve_key_uq
  on public.ledger_entries (user_id, question_key) where kind = 'solve' and question_key <> '';

-- -----------------------------------------------------------------------------
-- 1) 하루 보너스 청구 기록 — (사용자, 한국 날짜) 하나만. 재접속·기기 변경에도 1회
-- -----------------------------------------------------------------------------
create table if not exists public.daily_claims (
  user_id      uuid not null references public.profiles (id) on delete cascade,
  day          date not null,
  question_keys text[] not null default '{}',
  amount       integer not null default 2,
  created_at   timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.daily_claims enable row level security;
drop policy if exists daily_claims_own on public.daily_claims;
create policy daily_claims_own on public.daily_claims for select to authenticated
  using (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 2) 답안 — 서버 채점·서버 포인트 발급·속도 제한
--    반환: (saved, correct, awarded, balance)
--    - saved=false: 이미 기록된 문제(중복 제출)
--    - awarded: 이번 제출로 실제 적립된 포인트(0~5)
--    - balance: 지급 후 서버 잔액(앱이 이 값으로 화면을 맞춘다)
-- -----------------------------------------------------------------------------
drop function if exists public.fn_record_attempt(text, text, smallint, boolean, integer, boolean);

create or replace function public.fn_record_attempt(
  p_key      text,
  p_room     text default '',
  p_picked   smallint default -1,
  p_timedout boolean default false,
  p_elapsed  integer default 0,
  p_correct  boolean default false
) returns table (saved boolean, correct boolean, awarded integer, balance integer)
language plpgsql security definer set search_path = public as $$
declare
  v_uid        uuid := auth.uid();
  v_key        text;
  v_qid        uuid;
  v_answer     smallint;
  v_author     uuid;
  v_room       text;
  v_free       boolean := false;
  v_correct    boolean := coalesce(p_correct, false);
  v_elapsed    integer := greatest(0, least(600000, coalesce(p_elapsed, 0)));
  v_points     integer := 0;
  v_rows       integer := 0;
  v_recent     integer := 0;
  v_today_pts  integer := 0;
  v_balance    integer := 0;
  v_min_ms     constant integer := 400;    -- 사람이 읽고 누르기엔 너무 빠른 제출은 적립 제외
  v_rate_max   constant integer := 20;     -- 60초에 20건(자연 플레이 최대 6건/분)
  v_daily_max  constant integer := 50;     -- 하루 적립 상한(포인트 파밍 완화)
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;

  v_key := left(coalesce(p_key, ''), 64);
  if char_length(v_key) < 1 then raise exception '문제 키가 필요합니다'; end if;
  if coalesce(p_room, '') <> '' and not exists (select 1 from public.rooms r where r.id = p_room) then
    raise exception '없는 분야입니다';
  end if;

  -- 비정상 초고속 연속 제출 차단 (매크로·스피드핵)
  select count(*) into v_recent from public.attempts a
   where a.user_id = v_uid and a.created_at > now() - interval '60 seconds';
  if v_recent >= v_rate_max then
    raise exception '제출이 너무 빠릅니다. 잠시 후 다시 시도해 주세요';
  end if;

  if coalesce(p_timedout, false) then v_correct := false; end if;

  -- DB 문제(uuid)는 서버가 정답을 다시 채점한다. 시드 문제는 서버에 원문이 없어 클라이언트 정답을 쓴다.
  if v_key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select q.id, q.answer_index, q.author_id, q.room_id
      into v_qid, v_answer, v_author, v_room
      from public.questions q where q.id = v_key::uuid;
    if v_qid is not null then
      v_correct := (not coalesce(p_timedout, false)) and coalesce(p_picked, -1) = v_answer;
      v_room := coalesce(nullif(v_room, ''), nullif(p_room, ''));
      if exists (select 1 from public.attempts a where a.question_id = v_qid and a.user_id = v_uid) then
        select points_balance into v_balance from public.profiles where id = v_uid;
        return query select false, v_correct, 0, coalesce(v_balance, 0);
        return;
      end if;
    end if;
  end if;

  if v_qid is null then v_room := nullif(coalesce(p_room, ''), ''); end if;
  select (r.kind = 'free') into v_free from public.rooms r where r.id = v_room;
  v_free := coalesce(v_free, false);

  -- 적립 조건: 정답 · 내 문제 아님 · 0.4초 이상 · 오늘 상한 이내 · 같은 문제 첫 적립
  if v_correct
     and (v_author is null or v_author <> v_uid)
     and v_elapsed >= v_min_ms then
    select coalesce(sum(e.amount), 0) into v_today_pts
      from public.ledger_entries e
     where e.user_id = v_uid and e.status = 'done' and e.amount > 0
       and e.kind in ('solve', 'review', 'daily')
       and (e.created_at at time zone 'Asia/Seoul')::date = (now() at time zone 'Asia/Seoul')::date;
    if v_today_pts < v_daily_max then
      v_points := case when v_free then 1 else 5 end;
    end if;
  end if;

  insert into public.attempts (question_id, question_key, user_id, picked_index, correct, timed_out, elapsed_ms, points_awarded)
  values (v_qid, v_key, v_uid,
          case when coalesce(p_timedout, false) then -1 else greatest(-1, least(3, coalesce(p_picked, -1))) end,
          v_correct,
          coalesce(p_timedout, false),
          v_elapsed,
          v_points)
  on conflict do nothing;
  get diagnostics v_rows = row_count;

  if v_rows = 0 then
    select points_balance into v_balance from public.profiles where id = v_uid;
    return query select false, v_correct, 0, coalesce(v_balance, 0);
    return;
  end if;

  if v_points > 0 then
    insert into public.ledger_entries (user_id, kind, label, amount, status, question_id, question_key, room_id, confirmed_at)
    values (v_uid, 'solve', '정답 적립', v_points, 'done', v_qid, v_key, v_room, now())
    on conflict do nothing;
    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      v_points := 0;
      if v_qid is not null then
        update public.attempts a set points_awarded = 0
         where a.user_id = v_uid and a.question_id = v_qid;
      else
        update public.attempts a set points_awarded = 0
         where a.user_id = v_uid and a.question_key = v_key;
      end if;
    end if;
  end if;

  if v_qid is not null then
    if v_correct then
      update public.questions q set solves = q.solves + 1 where q.id = v_qid;
    else
      update public.questions q set defenses = q.defenses + 1 where q.id = v_qid;
    end if;
  end if;

  if v_points > 0 then
    update public.profiles p set points_balance = p.points_balance + v_points where p.id = v_uid;
  end if;

  select points_balance into v_balance from public.profiles where id = v_uid;
  return query select true, v_correct, v_points, coalesce(v_balance, 0);
end;
$$;

-- -----------------------------------------------------------------------------
-- 3) 오늘의 5문제 보너스 — 서버가 5문제·오늘 풀이를 확인한 뒤 +2P (하루 1회)
--    반환: (awarded, balance)
-- -----------------------------------------------------------------------------
drop function if exists public.fn_claim_daily_bonus(text[]);

create or replace function public.fn_claim_daily_bonus(p_ids text[])
returns table (awarded integer, balance integer, reason text)
language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_day     date := (now() at time zone 'Asia/Seoul')::date;
  v_distinct integer := 0;
  v_done    integer := 0;
  v_rows    integer := 0;
  v_bal     integer := 0;
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  if p_ids is null or array_length(p_ids, 1) is distinct from 5 then
    raise exception '오늘의 5문제가 아닙니다';
  end if;

  select count(distinct k) into v_distinct from unnest(p_ids) as k;
  if v_distinct <> 5 then raise exception '문제가 중복되었습니다'; end if;

  select points_balance into v_bal from public.profiles where id = v_uid;

  -- 5문제를 오늘 실제로(0.4초 이상) 풀었는지 확인. 아직이면 오류 대신 이유를 돌려준다(앱이 조용히 기다린다).
  select count(*) into v_done
    from public.attempts a
   where a.user_id = v_uid
     and a.question_key = any (p_ids)
     and a.elapsed_ms >= 400
     and (a.created_at at time zone 'Asia/Seoul')::date = v_day;
  if v_done < 5 then
    return query select 0, coalesce(v_bal, 0), 'incomplete'::text;
    return;
  end if;

  insert into public.daily_claims (user_id, day, question_keys, amount)
  values (v_uid, v_day, p_ids, 2)
  on conflict do nothing;
  get diagnostics v_rows = row_count;

  if v_rows = 1 then
    insert into public.ledger_entries (user_id, kind, label, amount, status, confirmed_at)
    values (v_uid, 'daily', '오늘의 5문제 완료', 2, 'done', now());
    update public.profiles p set points_balance = p.points_balance + 2 where p.id = v_uid;
  end if;

  select points_balance into v_bal from public.profiles where id = v_uid;
  return query select (case when v_rows = 1 then 2 else 0 end), coalesce(v_bal, 0),
                    (case when v_rows = 1 then 'awarded' else 'already' end)::text;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4) 내 프로필·잔액 — 앱이 화면 포인트를 서버 값으로 맞출 때 쓴다
-- -----------------------------------------------------------------------------
drop function if exists public.fn_my_profile();

create or replace function public.fn_my_profile()
returns table (nickname text, balance integer, pending integer, streak_days integer,
               today_points integer, daily_claimed boolean)
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_day date := (now() at time zone 'Asia/Seoul')::date;
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  return query
    select p.nickname,
           p.points_balance,
           coalesce((select sum(e.amount) from public.ledger_entries e
                      where e.user_id = v_uid and e.status = 'pending'), 0)::integer,
           p.streak_days,
           coalesce((select sum(e.amount) from public.ledger_entries e
                      where e.user_id = v_uid and e.status = 'done' and e.amount > 0
                        and e.kind in ('solve', 'review', 'daily')
                        and (e.created_at at time zone 'Asia/Seoul')::date = v_day), 0)::integer,
           exists (select 1 from public.daily_claims c where c.user_id = v_uid and c.day = v_day)
      from public.profiles p
     where p.id = v_uid;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5) 닉네임·한 줄 홍보 서버 검증 (앱 입력 검증의 두 번째 겹)
-- -----------------------------------------------------------------------------
create or replace function public.profiles_validate() returns trigger
language plpgsql as $$
declare
  v_nick text;
  v_promo text;
begin
  v_nick := left(btrim(coalesce(new.nickname, '')), 24);
  if char_length(v_nick) < 1 then v_nick := '익명'; end if;
  if v_nick ~ '[\x00-\x1f\x7f]' then
    raise exception '닉네임에 쓸 수 없는 문자가 있습니다';
  end if;
  if v_nick ~* '(https?://|www\.|\.(com|net|kr|co|io|me)\b)' then
    raise exception '닉네임에는 링크를 넣을 수 없습니다';
  end if;
  if v_nick ~ '(.)\1{7,}' then
    raise exception '같은 문자를 너무 많이 반복했습니다';
  end if;
  new.nickname := v_nick;

  v_promo := left(btrim(coalesce(new.my_promo, '')), 40);
  if v_promo ~* '(https?://|www\.|\b01[016-9][-.\s]?\d{3,4}[-.\s]?\d{4}\b|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})' then
    raise exception '한 줄 홍보에는 링크·전화번호·메일을 넣을 수 없습니다';
  end if;
  if v_promo ~ '[\x00-\x1f\x7f]' then
    raise exception '한 줄 홍보에 쓸 수 없는 문자가 있습니다';
  end if;
  new.my_promo := v_promo;
  return new;
end;
$$;

drop trigger if exists profiles_validate_trg on public.profiles;
create trigger profiles_validate_trg before insert or update of nickname, my_promo on public.profiles
  for each row execute function public.profiles_validate();

-- -----------------------------------------------------------------------------
-- 6) 문제 본문·보기·해설 검증 보강 — 링크·메일·제어문자·도배 금지
--    (기존 questions_validate의 보기 중복·정답 노출·홍보 검증은 그대로 둔다)
-- -----------------------------------------------------------------------------
create or replace function public.questions_validate() returns trigger
language plpgsql as $$
declare
  v_opts text[];
  v_ans  text;
begin
  select array_agg(value) into v_opts from jsonb_array_elements_text(new.options);
  if array_length(v_opts, 1) <> 4 then
    raise exception '보기는 4개여야 합니다';
  end if;

  /* 2026-12-03 보강: 링크·메일·제어문자·도배 차단 (앱 submitProblem과 같은 규칙) */
  if new.body ~* '(https?://|www\.)' or new.explanation ~* '(https?://|www\.)'
     or exists (select 1 from unnest(v_opts) as o where o ~* '(https?://|www\.)') then
    raise exception '문제·보기·해설에는 링크를 넣을 수 없습니다';
  end if;
  if new.body ~* '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
     or new.explanation ~* '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
     or new.promo ~* '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}' then
    raise exception '메일 주소는 넣을 수 없습니다';
  end if;
  if new.body ~ '[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]' or new.explanation ~ '[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]'
     or exists (select 1 from unnest(v_opts) as o where o ~ '[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]') then
    raise exception '쓸 수 없는 제어문자가 들어 있습니다';
  end if;
  if new.body ~ '(.)\1{9,}' or new.explanation ~ '(.)\1{9,}'
     or exists (select 1 from unnest(v_opts) as o where o ~ '(.)\1{9,}') then
    raise exception '같은 문자를 너무 많이 반복했습니다';
  end if;

  if (select count(distinct regexp_replace(lower(o), '[\s.,·、。!?~''"()\[\]{}<>/\\:;_+*=*-]', '', 'g'))
        from unnest(v_opts) as o) <> 4 then
    raise exception '보기 4개가 서로 달라야 합니다';
  end if;
  v_ans := regexp_replace(lower(v_opts[new.answer_index + 1]), '[\s.,·、。!?~''"()\[\]{}<>/\\:;_+*=*-]', '', 'g');
  if char_length(v_ans) >= 4 and position(v_ans in regexp_replace(lower(new.body), '[\s.,·、。!?~''"()\[\]{}<>/\\:;_+*=*-]', '', 'g')) > 0 then
    raise exception '정답이 질문 문장에 그대로 들어 있습니다';
  end if;
  if new.promo ~* '(https?://|www\.|\b01[016-9][-.\s]?\d{3,4}[-.\s]?\d{4}\b)' then
    raise exception '한 줄 홍보에는 링크·전화번호를 넣을 수 없습니다';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7) 실행 권한 — anon은 직접 못 부른다
-- -----------------------------------------------------------------------------
revoke all on function public.fn_record_attempt(text, text, smallint, boolean, integer, boolean) from public, anon;
revoke all on function public.fn_claim_daily_bonus(text[]) from public, anon;
revoke all on function public.fn_my_profile() from public, anon;
revoke all on function public.profiles_validate() from public, anon, authenticated;

grant execute on function public.fn_record_attempt(text, text, smallint, boolean, integer, boolean) to authenticated;
grant execute on function public.fn_claim_daily_bonus(text[]) to authenticated;
grant execute on function public.fn_my_profile() to authenticated;

commit;
