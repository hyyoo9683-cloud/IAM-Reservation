// 다른 팀 공유용 예약 현황(weekly-calendar.html?k=열쇠) — 서버가 열쇠를 확인한 뒤 '허용 목록' 필드만 내려줌
// 쓰는 곳: functions/index.js의 teamCalendar, tests/team-calendar.test.mjs
// 내려주는 것: 예약명(purpose)·인원·시간·기관·공간·날짜. 담당자·청지기 이름, 연락처, 이메일, 메모, 처리 이력은 절대 포함하지 않음
const TEAM_FIELDS = ['room', 'date', 'start', 'end', 'status', 'purpose', 'people', 'type', 'subOrg', 'checkinTime', 'checkoutTime'];
const MAX_RANGE_DAYS = 400;

// 5층 탕비실·로비는 관리자만 보는 공간 — 공유 링크에는 내려주지 않음(이름에 '탕비실'·'로비'가 들어가면 모두)
const isAdminOnlyRoom = (room) => /탕비실|로비/.test(room || '');

function toTeamReservation(id, r) {
  const o = { id };
  TEAM_FIELDS.forEach((k) => { if (r && r[k] != null && r[k] !== '') o[k] = r[k]; });
  return o;
}

const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));

// 조회 기간 검사 — 둘 다 YYYY-MM-DD, from <= to, 길이 제한(전체를 한꺼번에 긁어 가는 것 방지)
function validRange(from, to) {
  if (!isDate(from) || !isDate(to) || from > to) return false;
  const days = (Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000;
  return days <= MAX_RANGE_DAYS;
}

module.exports = { TEAM_FIELDS, MAX_RANGE_DAYS, isAdminOnlyRoom, toTeamReservation, validRange };
