// 내 예약 확인(my-reservation.html, 로그인 없음) 판정 로직 — Firestore 없이 테스트할 수 있게 순수 함수로 분리
// 쓰는 곳: functions/index.js의 lookupMyReservations, tests/my-lookup.test.mjs
// 원칙: 연락처·이메일·메모·처리 이력은 응답에 절대 넣지 않음(허용 목록 필드만). 이름+연락처 뒤 4자리, 또는 @suwoncca.org 이메일이 맞을 때만 내려감
const crypto = require('crypto');
const { last4Digits } = require('./kiosk');

const ALLOWED_DOMAIN = 'suwoncca.org';
// 내려주는 필드(허용 목록) — 예약 날짜·시간·공간·모임명·상태·정기 묶음 표시만
const LOOKUP_FIELDS = ['room', 'date', 'start', 'end', 'status', 'recurType'];
const PAST_DAYS = 30;      // 지난 예약은 최근 30일까지만
const MAX_ITEMS = 300;
const NAME_LOCK = { fails: 5, lockMin: 10 };   // 같은 이름으로 5번 틀리면 10분 잠금
const IP_LOCK = { fails: 12, lockMin: 15 };    // 같은 접속지에서 12번 못 찾으면 15분 잠금

function cleanName(v) {
  const s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  return /^[가-힣A-Za-z·. ]{2,20}$/.test(s) ? s : '';
}
function cleanLast4(v) { const s = String(v == null ? '' : v).trim(); return /^\d{4}$/.test(s) ? s : ''; }
// @suwoncca.org 이메일만 허용(소문자로 맞춤) — 예약 문서의 userEmail도 소문자로 저장됨
function cleanEmail(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (s.length > 120) return '';
  const m = /^[a-z0-9._%+\-]+@([a-z0-9.\-]+)$/.exec(s);
  return m && m[1] === ALLOWED_DOMAIN ? s : '';
}

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 40);
// 시도 횟수 문서 id — 이름·이메일·접속지를 그대로 저장하지 않고 해시만 씀
const nameKey = (name) => 'n_' + sha('name:' + name);
const emailKey = (email) => 'e_' + sha('email:' + email);
const ipKey = (ip) => 'ip_' + sha('ip:' + (ip || 'unknown'));

// 이름 + 연락처 뒤 4자리: 그 이름이 예약 책임자(managerName) 또는 청지기(stewardName)이고, 그 예약에 적힌 청지기 연락처 뒤 4자리가 같은 예약만
function matchesNameAndTel(r, name, last4) {
  if (!r) return false;
  if (r.managerName !== name && r.stewardName !== name) return false;
  const exp = last4Digits(r.stewardTel);
  return !!exp && exp === last4;
}

function sameEmail(r, email) { return !!r && !!email && String(r.userEmail || '').trim().toLowerCase() === email; }

// 응답용 한 건 — 모임명은 showName(아이엠홀 공연명) → purpose
function toLookupItem(id, r, groupOf) {
  const o = { id };
  LOOKUP_FIELDS.forEach((k) => { if (r[k] != null && r[k] !== '') o[k] = r[k]; });
  o.title = String(r.showName || r.purpose || r.type || '모임').slice(0, 60);
  if (r.recurGroup) o.group = groupOf(String(r.recurGroup));
  return o;
}

// 날짜 문자열에서 N일 뺀 날짜(YYYY-MM-DD)
function daysBefore(dateStr, n) {
  const t = Date.parse(dateStr + 'T00:00:00Z') - n * 86400000;
  const d = new Date(t);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

// 최근 30일 이전의 예약은 빼고, 날짜·시간순으로 정렬해 최대 MAX_ITEMS건
function pickRecent(items, today) {
  const from = daysBefore(today, PAST_DAYS);
  return items.filter((x) => x.date && x.date >= from)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.start || '').localeCompare(String(b.start || '')))
    .slice(0, MAX_ITEMS);
}

module.exports = {
  ALLOWED_DOMAIN, LOOKUP_FIELDS, PAST_DAYS, MAX_ITEMS, NAME_LOCK, IP_LOCK,
  cleanName, cleanLast4, cleanEmail, nameKey, emailKey, ipKey,
  matchesNameAndTel, sameEmail, toLookupItem, daysBefore, pickRecent,
};
