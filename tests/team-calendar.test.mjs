// 공유용 예약 현황 단위 테스트 — `node tests/team-calendar.test.mjs` (에뮬레이터 불필요)
import { createRequire } from 'module';
import assert from 'assert';
const require = createRequire(import.meta.url);
const t = require('../functions/lib/teamCalendar.js');
let pass = 0;
const it = (name, fn) => { try { fn(); pass++; console.log('✅', name); } catch (e) { console.log('❌', name, e.message); process.exitCode = 1; } };

const full = {
  room: '505호', date: '2026-12-08', start: '10:00', end: '12:00', status: '확정', purpose: '청년부 모임', people: 12, type: '청년부', subOrg: '1팀',
  managerName: '김담당', stewardName: '이청지기', stewardTel: '010-1234-5678', userEmail: 'a@b.c', memo: '비밀 메모', history: [{ msg: 'x' }], etcNote: '기타', showName: '공연명', parking: '3대',
};
it('예약명·인원·시간·기관·공간은 내려감', () => {
  const o = t.toTeamReservation('r1', full);
  assert.deepEqual(o, { id: 'r1', room: '505호', date: '2026-12-08', start: '10:00', end: '12:00', status: '확정', purpose: '청년부 모임', people: 12, type: '청년부', subOrg: '1팀' });
});
it('담당자·청지기·연락처·이메일·메모·이력은 어떤 경우에도 빠짐', () => {
  const s = JSON.stringify(t.toTeamReservation('r1', full));
  ['김담당', '이청지기', '010-1234-5678', 'a@b.c', '비밀 메모', 'history', '기타', '공연명', '3대'].forEach((x) => assert.ok(!s.includes(x), x));
});
it('빈 값은 생략, 없는 문서도 안전', () => {
  assert.deepEqual(t.toTeamReservation('r2', { room: '샤론홀', purpose: '', subOrg: null }), { id: 'r2', room: '샤론홀' });
  assert.deepEqual(t.toTeamReservation('r3', null), { id: 'r3' });
});
it('탕비실·로비는 관리자 전용 공간으로 판정', () => {
  ['5층 탕비실', '탕비실', '1층 로비', 'B1 로비'].forEach((n) => assert.ok(t.isAdminOnlyRoom(n), n));
  ['505호', '아론홀', '샤론홀', '아이엠홀', '지혜홀', '', null, undefined].forEach((n) => assert.ok(!t.isAdminOnlyRoom(n), String(n)));
});
it('조회 기간 검사', () => {
  assert.equal(t.validRange('2026-11-01', '2027-03-31'), true);
  assert.equal(t.validRange('2026-11-01', '2026-10-01'), false);
  assert.equal(t.validRange('2026-11-01', '2028-11-01'), false);
  assert.equal(t.validRange('2026-1-1', '2026-12-31'), false);
  assert.equal(t.validRange(undefined, '2026-12-31'), false);
  assert.equal(t.validRange('2026-13-40', '2026-12-31'), false);
});
console.log(`\n${pass}개 통과`);
