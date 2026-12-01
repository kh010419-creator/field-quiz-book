/* 개발 확인용 오류 수집 — CSP(script-src 'self')에서 인라인 스크립트를 쓰지 않기 위해 분리 */
window.__errs = [];
addEventListener('error', function (e) { window.__errs.push(String(e.message)); });
addEventListener('unhandledrejection', function (e) { window.__errs.push('promise:' + String(e.reason)); });
