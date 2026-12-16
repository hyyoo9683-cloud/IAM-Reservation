// 내 예약 확인 단위 테스트 — `node tests/my-lookup.test.mjs` (에뮬레이터 불필요)
import { createRequire } from 'module';
import assert from 'assert';
const require = createRequire(import.meta.url);
const m = require('../functions/lib/myReservations.js');
let pass = 0;
const it = (name, fn) => { try { fn(); pass++; console.log('✅', name); } catch (e) { console.log('❌', name, e.message); process.exitCode = 1; } };

const r = { managerName: '김담당', stewardName: '이청지기', stewardTel: '010-1234-5678', userEmail: 'Kim@SuwonCCA.org', room: '505호', date: '2026-12-20', start: '10:00', end: '12:00', status: '확정', purpose: '청년부 모임', memo: '비밀', history: [{ msg: 'x' }], recurGroup: 'recur_1_505호', recurType: '매주' };

it('이름·연락처 정리', () => {
  assert.equal(m.cleanName('  김  담당 '), '김 담당');
  assert.equal(m.cleanName('<b>김</b>'), '');
  assert.equal(m.cleanName('김'), '');
  assert.equal(m.cleanLast4(' 5678 '), '5678');
  assert.equal(m.cleanLast4('56789'), '');
  assert.equal(m.cleanLast4('abcd'), '');
});
it('이메일은 @suwoncca.org만, 소문자로', () => {
  assert.equal(m.cleanEmail(' Kim@SuwonCCA.org '), 'kim@suwoncca.org');
  assert.equal(m.cleanEmail('a@gmail.com'), '');
  assert.equal(m.cleanEmail('a@evil.suwoncca.org'), '');
  assert.equal(m.cleanEmail('a@suwoncca.org.evil.com'), '');
  assert.equal(m.cleanEmail('suwoncca.org'), '');
});
it('이름+뒤 4자리: 청지기만 되고(책임자 이름으로는 안 됨) 번호가 맞아야 함', () => {
  assert.ok(m.matchesNameAndTel(r, '이청지기', '5678'));
  assert.ok(!m.matchesNameAndTel(r, '김담당', '5678'));
  assert.ok(!m.matchesNameAndTel(r, '이청지기', '0000'));
  assert.ok(!m.matchesNameAndTel(r, '박다른', '5678'));
  assert.ok(!m.matchesNameAndTel({ ...r, stewardTel: '' }, '이청지기', ''));
  assert.ok(!m.matchesNameAndTel({ ...r, stewardTel: '12' }, '이청지기', '0012'));
});
it('이메일은 대소문자 무시하고 같아야 함', () => {
  assert.ok(m.sameEmail(r, 'kim@suwoncca.org'));
  assert.ok(!m.sameEmail(r, 'lee@suwoncca.org'));
  assert.ok(!m.sameEmail({ ...r, userEmail: '' }, ''));
});
it('응답에는 연락처·이메일·메모·이력·담당자 이름이 빠짐', () => {
  const o = m.toLookupItem('id1', r, () => 'g1');
  const s = JSON.stringify(o);
  ['010', '1234', '5678', 'suwoncca', '비밀', 'history', '김담당', '이청지기', 'recur_1'].forEach((x) => assert.ok(!s.toLowerCase().includes(x.toLowerCase()), x));
  assert.equal(o.title, '청년부 모임'); assert.equal(o.group, 'g1'); assert.equal(o.room, '505호');
});
it('아이엠홀 공연명이 모임명보다 먼저', () => {
  assert.equal(m.toLookupItem('x', { ...r, showName: '봄 음악회' }, () => 'g').title, '봄 음악회');
});
it('날짜 계산·최근 30일 필터·정렬', () => {
  assert.equal(m.daysBefore('2026-12-16', 30), '2026-11-16');
  assert.equal(m.daysBefore('2026-01-10', 30), '2025-12-11');
  const items = [{ date: '2026-12-30', start: '10:00' }, { date: '2026-10-01' }, { date: '2026-11-16', start: '09:00' }, { date: '2026-11-15' }, { date: '2026-12-20', start: '14:00' }, { date: '2026-12-20', start: '09:00' }];
  assert.deepEqual(m.pickRecent(items, '2026-12-16').map((x) => x.date + (x.start || '')), ['2026-11-1609:00', '2026-12-2009:00', '2026-12-2014:00', '2026-12-3010:00']);
});
it('시도 횟수 문서 id는 이름·이메일·접속지를 그대로 담지 않음', () => {
  [m.nameKey('김담당'), m.emailKey('kim@suwoncca.org'), m.ipKey('1.2.3.4')].forEach((k) => { assert.ok(/^(n|e|ip)_[0-9a-f]{40}$/.test(k), k); });
  assert.notEqual(m.nameKey('김담당'), m.nameKey('이청지기'));
  assert.notEqual(m.nameKey('abc'), m.emailKey('abc'));
});
console.log(`\n${pass}개 통과`);
