/* 현장지식 퀴즈북 — Supabase 공개 설정
 *
 * 여기 들어가는 anonKey는 ‘공개(publishable)’ 키다. 브라우저에 내려가도 되는 값이며,
 * 실제 데이터 보호는 Supabase의 RLS(Row Level Security) 정책이 담당한다.
 * service_role 키는 절대 이 파일이나 앱에 넣지 않는다.
 *
 *  - url / anonKey: Supabase 프로젝트 REST·Auth 엔드포인트
 *  - enabled: false로 두면 서버 연동을 끄고 완전 로컬(시드+localStorage)로만 동작
 *  - 로컬 개발(127.0.0.1·file)에서는 자동으로 호출하지 않는다. 필요하면 ?cloud=1을 붙인다.
 */
window.FQB_SUPABASE = {
  url: 'https://fjwmfhaebfjtekrtavdj.supabase.co',
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZqd21maGFlYmZqdGVrcnRhdmRqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxNDk0MjAsImV4cCI6MjExMTcyNTQyMH0.w3Q1xbKKxeYFAWrevEvkUkxGUFSJW8AYq_bgTcs2Yxo',
  publishableKey: 'sb_publishable_ZyqYWYL4P7pnMgyr3ZuGHw_OOl7Wj0n',
  enabled: true
};
