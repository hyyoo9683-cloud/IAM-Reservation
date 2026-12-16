const { onDocumentCreated, onDocumentUpdated, onDocumentWritten } = require('firebase-functions/v2/firestore');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const { renderReservationEmail } = require('./lib/templates');
const {
  summarizeReservationGroup,
  renderNewReservationEmail, renderChangeRequestEmail, renderVenueRequestEmail,
  renderNewReservationPushText, renderChangeRequestPushText, renderVenueRequestPushText,
} = require('./lib/adminNotify');
const { sendEmail } = require('./lib/resendClient');
const { claimEmailEvent, markSent, markFailed, markSkipped } = require('./lib/emailLog');
const { toPublicReservation, PUBLIC_MIRROR_VERSION } = require('./lib/publicReservation');
const { diffReservation, summarize } = require('./lib/revision');
const { savePushToken, removePushToken, countPushTokens, sendPushToAdmins, splitPushText } = require('./lib/pushClient');

initializeApp();

// index.html의 ADMIN_EMAILS와 동일 (클라이언트에도 공개된 값이라 그대로 복제해도 안전)
const ADMIN_EMAILS = ['hyyoo9683@gmail.com'];
// 새 신청 접수 알림(아래 onReservationCreated 등)을 받을 주소 — 필요하면 GitHub Secret
// ADMIN_NOTIFY_EMAIL로 다른 주소를 지정할 수 있고, 지정하지 않으면 주 관리자 이메일로 감
const ADMIN_NOTIFY_EMAIL = process.env.ADMIN_NOTIFY_EMAIL || ADMIN_EMAILS[0];

async function isAdminEmail(email) {
  if (!email) return false;
  if (ADMIN_EMAILS.includes(email)) return true;
  const doc = await getFirestore().collection('admins').doc(email).get();
  return doc.exists;
}

function isValidEmail(v) {
  return typeof v === 'string' && /\S+@\S+\.\S+/.test(v.trim());
}

async function sendReservationStatusEmail({ eventKey, type, reservation, reservationId }) {
  const to = (reservation.userEmail || '').trim().toLowerCase();

  const logRef = await claimEmailEvent(eventKey, {
    reservationId,
    emailType: type === '확정' ? 'approved' : type,
    recipient: to,
    recipientType: 'reservation_manager',
  });
  if (!logRef) return; // 동일 이벤트 재실행 — 이미 처리됨

  if (!isValidEmail(to)) {
    await markSkipped(logRef, '예약자 이메일 주소 없음');
    return;
  }

  const content = renderReservationEmail(type, reservation);
  if (!content) {
    await markSkipped(logRef, `이메일 유형 미구현: ${type}`);
    return;
  }

  try {
    const result = await sendEmail({ to, subject: content.subject, html: content.html, text: content.text });
    await markSent(logRef, result && result.id);
  } catch (err) {
    // 이메일 발송 실패가 예약 승인 자체(updateDoc)에는 전혀 영향을 주지 않음 —
    // 이 트리거는 예약 문서가 이미 저장된 "이후"에 실행되는 별도 함수이기 때문.
    console.error('reservation email send error:', err.message || err);
    await markFailed(logRef, err);
  }
}

// 관리자에게 새 신청 접수(예약·변경취소·대관)를 알리는 공통 발송 로직.
// 이메일·웹 푸시 두 채널을 서로 독립적으로 시도 — 한쪽이 실패해도 다른 쪽 발송에는 영향 없음.
// eventKey가 claimEmailEvent로 멱등 처리되어 재시도로 인한 중복 발송은 자동으로 막힘
// (채널마다 별도 키를 써서 독립적으로 멱등 처리).
async function notifyAdmin({ eventKey, emailType, content, pushText }) {
  const logRef = await claimEmailEvent(eventKey, {
    reservationId: null, emailType, recipient: ADMIN_NOTIFY_EMAIL, recipientType: 'admin',
  });
  if (logRef) {
    try {
      const result = await sendEmail({ to: ADMIN_NOTIFY_EMAIL, subject: content.subject, html: content.html, text: content.text });
      await markSent(logRef, result && result.id);
    } catch (err) {
      console.error(`${emailType} 알림 메일 발송 실패:`, err.message || err);
      await markFailed(logRef, err);
    }
  }

  // 웹 푸시 — push.html에서 알림을 켠 기기가 있을 때만 의미 있음(없으면 발송 없이 끝남)
  if (pushText && pushText.text) {
    const pushLogRef = await claimEmailEvent(`${eventKey}_push`, {
      reservationId: null, emailType: `${emailType}_push`, recipient: 'push:admin', recipientType: 'admin',
    });
    if (pushLogRef) {
      try {
        const { title, body } = splitPushText(pushText.text);
        const r = await sendPushToAdmins({ title, body, link: pushText.linkUrl });
        if (r.total === 0) await markSkipped(pushLogRef, '푸시를 켠 기기 없음');
        else await markSent(pushLogRef, null);
      } catch (err) {
        console.error(`${emailType} 푸시 알림 발송 실패:`, err.message || err);
        await markFailed(pushLogRef, err);
      }
    }
  }
}

// 새 예약 신청('대기' 상태로 생성)이 들어오면 관리자에게 즉시 알림.
// 관리자가 "+ 예약 추가"로 직접 등록한 건(보통 바로 '확정')은 신청이 아니라 제외.
// 정기 예약처럼 한 번의 신청으로 회차마다 문서가 여러 개 생성되는 경우 회차 수만큼 알림이
// 가는 것은 onReservationUpdated의 승인 메일과 같은 알려진 범위 제한(시리즈 단위 묶음 미구현).
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 같은 recurGroup 문서가 더 늘지 않을 때까지(4초 간격으로 2번 연속 같은 개수) 기다렸다가 전부 읽음 —
// 클라이언트가 회차마다 문서를 하나씩 순서대로 만들기 때문에 첫 문서가 생긴 직후엔 아직 일부만 있음(최대 약 48초)
async function collectSettledGroup(recurGroup) {
  const col = getFirestore().collection('reservations');
  let prev = -1, stable = 0, docs = [];
  for (let i = 0; i < 12; i++) {
    const snap = await col.where('recurGroup', '==', recurGroup).get();
    docs = snap.docs.map((d) => d.data());
    if (docs.length === prev) { stable += 1; if (stable >= 2) break; } else { stable = 0; prev = docs.length; }
    await sleep(4000);
  }
  return docs;
}

exports.onReservationCreated = onDocumentCreated({ document: 'reservations/{id}', timeoutSeconds: 120 }, async (event) => {
  const data = event.data.data();
  if (data.status !== '대기') return;

  const reservationId = event.params.id;

  // 정기·비정기 예약은 신청 한 번에 회차마다 문서가 만들어지므로, 가장 먼저 잠금을 잡은 문서 하나만
  // 알림을 맡고(나머지는 그냥 종료) 전체 회차를 모아서 신청 단위로 한 번만 알림 — 이메일·푸시 공통
  if (data.recurGroup) {
    const lock = await claimEmailEvent(`reservation_group_${data.recurGroup}_lock`, {
      reservationId, emailType: 'new_reservation_group_lock', recipient: '-', recipientType: 'admin',
    });
    if (!lock) return;
    try {
      const summary = summarizeReservationGroup(await collectSettledGroup(data.recurGroup));
      await notifyAdmin({
        eventKey: `reservation_group_${data.recurGroup}_new`, emailType: 'new_reservation',
        content: renderNewReservationEmail(summary), pushText: renderNewReservationPushText(summary),
      });
      await markSent(lock, null);
    } catch (err) {
      console.error('정기 예약 묶음 알림 실패:', err.message || err);
      await markFailed(lock, err);
    }
    return;
  }
  const eventKey = `reservation_${reservationId}_new_${event.id}`;
  await notifyAdmin({
    eventKey, emailType: 'new_reservation',
    content: renderNewReservationEmail(data), pushText: renderNewReservationPushText(data),
  });
});

// 예약 변경·취소 신청(reservation-change.html)이 접수되면 관리자에게 즉시 알림.
exports.onChangeRequestCreated = onDocumentCreated('changeRequests/{id}', async (event) => {
  const data = event.data.data();
  const eventKey = `changereq_${event.params.id}_new_${event.id}`;
  await notifyAdmin({
    eventKey, emailType: 'new_change_request',
    content: renderChangeRequestEmail(data), pushText: renderChangeRequestPushText(data),
  });
});

// 대관 신청(venue-apply.html)이 접수되면 관리자에게 즉시 알림.
exports.onVenueRequestCreated = onDocumentCreated('venue_requests/{id}', async (event) => {
  const data = event.data.data();
  const eventKey = `venuereq_${event.params.id}_new_${event.id}`;
  await notifyAdmin({
    eventKey, emailType: 'new_venue_request',
    content: renderVenueRequestEmail(data), pushText: renderVenueRequestPushText(data),
  });
});

// push.html(알림 설정)의 "테스트 메일 보내기" — 실제 알림과 같은 경로(ADMIN_NOTIFY_EMAIL)로 보내 보고
// 실패하면 Resend 오류 사유를 그대로 돌려줌 (API 키 누락·테스트 모드 수신자 제한 등 원인 파악용)
exports.sendTestAdminEmail = onCall(async (request) => {
  const callerEmail = request.auth && request.auth.token && request.auth.token.email;
  if (!(await isAdminEmail(callerEmail))) {
    throw new HttpsError('permission-denied', '관리자만 사용할 수 있습니다.');
  }
  const content = renderNewReservationEmail({
    type: '테스트 기관', room: '505호', date: '2026-11-01', start: '10:00', end: '12:00',
    purpose: '알림 메일 테스트', managerName: '테스트', stewardName: '테스트', stewardTel: '010-0000-0000',
  });
  try {
    await sendEmail({ to: ADMIN_NOTIFY_EMAIL, subject: `[테스트] ${content.subject}`, html: content.html, text: content.text });
    return { ok: true, to: ADMIN_NOTIFY_EMAIL };
  } catch (err) {
    console.error('관리자 테스트 메일 발송 실패:', err.message || err);
    throw new HttpsError('internal', `${ADMIN_NOTIFY_EMAIL} 로 발송 실패: ${err.message || err}`);
  }
});

// ─────────────────────────────────────────────────────────────
// 웹 푸시(FCM) 관리자 알림 — push.html에서 기기별로 켜고 끔
// ─────────────────────────────────────────────────────────────
async function requireAdminCaller(request) {
  const callerEmail = request.auth && request.auth.token && request.auth.token.email;
  if (!(await isAdminEmail(callerEmail))) {
    throw new HttpsError('permission-denied', '관리자만 사용할 수 있습니다.');
  }
  return callerEmail;
}

exports.registerAdminPushToken = onCall(async (request) => {
  const email = await requireAdminCaller(request);
  const token = request.data && request.data.token;
  if (typeof token !== 'string' || token.length < 20 || token.length > 4096) {
    throw new HttpsError('invalid-argument', '알림 토큰이 올바르지 않습니다.');
  }
  await savePushToken(token, { email, userAgent: request.data.userAgent });
  return { ok: true };
});

exports.unregisterAdminPushToken = onCall(async (request) => {
  await requireAdminCaller(request);
  const token = request.data && request.data.token;
  if (typeof token !== 'string' || !token) throw new HttpsError('invalid-argument', '알림 토큰이 없습니다.');
  await removePushToken(token);
  return { ok: true };
});

exports.sendTestPush = onCall(async (request) => {
  await requireAdminCaller(request);
  try {
    const r = await sendPushToAdmins({
      title: '[테스트] 웹 푸시 알림', body: '알림이 정상적으로 도착했습니다.', link: `${process.env.APP_BASE_URL || 'https://iamreservation.web.app'}/push.html`,
    });
    if (r.total === 0) throw new HttpsError('failed-precondition', '알림을 켠 기기가 없습니다. 먼저 이 기기에서 "알림 켜기"를 눌러 주시기 바랍니다.');
    // 실패한 기기가 있으면 사유(오류 코드)를 함께 돌려줘서 push.html에서 원인을 바로 볼 수 있게 함
    return { ok: true, ...r, devices: await countPushTokens() };
  } catch (err) {
    if (err instanceof HttpsError) throw err;
    console.error('테스트 푸시 발송 실패:', err.message || err);
    throw new HttpsError('internal', '푸시 발송에 실패했습니다: ' + (err.message || err));
  }
});

// 예약 상태가 '확정'으로 바뀔 때(관리자 승인)만 예약 책임자에게 승인 이메일 발송.
// - 상태 외 필드만 바뀐 경우, 이미 확정 상태인 문서가 다시 저장된 경우는 무시 (before.status === after.status)
// - CSV 가져오기·표 직접 입력처럼 문서가 "생성"부터 확정 상태인 경우는 대상에서 제외
//   (대량 과거 데이터 이관 시 메일이 무더기로 나가는 걸 막기 위한 의도적 범위 제한 — 필요해지면 별도 트리거로 확장)
exports.onReservationUpdated = onDocumentUpdated('reservations/{id}', async (event) => {
  const before = event.data.before.data();
  const after = event.data.after.data();
  if (before.status === after.status) return;
  if (after.status !== '확정') return; // 변경/취소 메일은 3단계 이후 구현 예정

  const reservationId = event.params.id;
  // event.id는 동일 이벤트가 재전달(Cloud Functions at-least-once)되어도 같은 값을 유지하므로
  // 이를 eventKey에 포함시키면 "함수 재실행으로 같은 이벤트가 반복되는 경우"가 자동으로 걸러진다.
  const eventKey = `reservation_${reservationId}_approved_${event.id}`;

  await sendReservationStatusEmail({ eventKey, type: '확정', reservation: after, reservationId });
});

// 관리자 전용 테스트 이메일 발송 (관리자 화면에서 호출할 콜러블 함수)
exports.sendTestEmail = onCall(async (request) => {
  const callerEmail = request.auth && request.auth.token && request.auth.token.email;
  if (!(await isAdminEmail(callerEmail))) {
    throw new HttpsError('permission-denied', '관리자만 사용할 수 있습니다.');
  }

  const to = ((request.data && request.data.to) || callerEmail || '').trim().toLowerCase();
  if (!isValidEmail(to)) throw new HttpsError('invalid-argument', '올바른 이메일 주소가 아닙니다.');

  const sample = {
    managerName: '테스트 담당자', type: '테스트 기관', room: '505호', date: '2026-08-06',
    start: '10:00', end: '12:00', purpose: '이메일 발송 테스트', recurType: null,
  };
  const content = renderReservationEmail('확정', sample);
  const eventKey = `test_${request.auth.uid}_${Date.now()}`;
  const logRef = await claimEmailEvent(eventKey, {
    reservationId: null, emailType: 'test', recipient: to, recipientType: 'admin',
  });

  try {
    const result = await sendEmail({ to, subject: `[테스트] ${content.subject}`, html: content.html, text: content.text });
    if (logRef) await markSent(logRef, result && result.id);
    return { ok: true };
  } catch (err) {
    console.error('test email send error:', err.message || err);
    if (logRef) await markFailed(logRef, err);
    throw new HttpsError('internal', '이메일 발송에 실패했습니다: ' + (err.message || err));
  }
});

// ─────────────────────────────────────────────────────────────
// 공개용 예약 사본 (publicReservations)
// 원본 reservations에는 이름·연락처·이메일이 들어 있어 관리자·본인만 읽을 수 있게 하고,
// 공개 캘린더·주간 현황 등은 개인정보를 뺀 이 사본을 읽는다. 문서 id는 원본과 동일.
// ─────────────────────────────────────────────────────────────
exports.mirrorPublicReservation = onDocumentWritten('reservations/{id}', async (event) => {
  const db = getFirestore();
  const ref = db.collection('publicReservations').doc(event.params.id);
  // 이벤트에 실린 변경 후 값이 아니라 '지금' 원본을 다시 읽어 복사함 — 짧은 시간에 여러 번 바뀌었을 때
  // 이벤트가 순서가 뒤바뀌어 도착해도 사본이 예전 값(예: 바꾸기 전 공간)으로 남지 않게 함(2026-12-10)
  const cur = await db.collection('reservations').doc(event.params.id).get();
  if (!cur.exists) {
    await ref.delete();
    return;
  }
  await ref.set(toPublicReservation(cur.data()));
});

// ─────────────────────────────────────────────────────────────
// 예약 변경 이력 (reservationRevisions) — 잘못 수정·삭제했을 때 되돌리기 위한 기록
// 예약이 수정되거나 삭제될 때마다 "변경 전 값"을 남긴다(어느 화면·경로에서 바꿨든 서버가 기록).
//  · 수정: 바뀐 필드만 changes[]에 {k, from, to, fromMissing, toMissing}로 기록 (history·processedAt만 바뀐 건 제외)
//  · 삭제: 문서 전체(before)를 기록 → 화면에서 같은 id로 다시 만들 수 있음
// 클라이언트는 관리자만 읽을 수 있고 쓸 수 없다(firestore.rules). 이력은 지우지 않는다.
// ─────────────────────────────────────────────────────────────
exports.recordReservationRevision = onDocumentWritten('reservations/{id}', async (event) => {
  const before = event.data && event.data.before;
  if (!before || !before.exists) return; // 새로 만든 예약은 기록하지 않음
  const after = event.data.after;
  const isDelete = !after || !after.exists;
  const b = before.data();
  const changes = isDelete ? [] : diffReservation(b, after.data());
  if (!isDelete && !changes.length) return;
  await getFirestore().collection('reservationRevisions').doc(event.id).set({
    reservationId: event.params.id,
    kind: isDelete ? '삭제' : '수정',
    changedAt: FieldValue.serverTimestamp(),
    summary: summarize(b),
    recurGroup: b.recurGroup || '',
    ...(isDelete ? { before: b } : { changes }),
  });
});

// 전체 재생성: 관리자가 system/publicMirrorRequest 문서를 쓰면 실행됨
// (index.html이 관리자 로그인 시 system/publicMirror 버전을 확인해 필요할 때만 자동 요청)
exports.rebuildPublicReservations = onDocumentWritten(
  { document: 'system/publicMirrorRequest', timeoutSeconds: 540, memory: '512MiB' },
  async (event) => {
    const after = event.data && event.data.after;
    if (!after || !after.exists) return;
    const db = getFirestore();
    const statusRef = db.collection('system').doc('publicMirror');
    await statusRef.set({ state: 'running', startedAt: FieldValue.serverTimestamp() }, { merge: true });

    const [src, pub] = await Promise.all([
      db.collection('reservations').get(),
      db.collection('publicReservations').select().get(),
    ]);
    const writer = db.bulkWriter();
    const ids = new Set();
    src.forEach((d) => {
      ids.add(d.id);
      writer.set(db.collection('publicReservations').doc(d.id), toPublicReservation(d.data()));
    });
    let removed = 0;
    pub.forEach((d) => {
      if (!ids.has(d.id)) { writer.delete(d.ref); removed++; }
    });
    await writer.close();

    await statusRef.set({
      state: 'done',
      version: PUBLIC_MIRROR_VERSION,
      count: ids.size,
      removed,
      finishedAt: FieldValue.serverTimestamp(),
      requestedBy: (after.data() || {}).by || '',
    }, { merge: true });
  }
);

// ─────────────────────────────────────────────────────────────
// 로비 키오스크(주차 등록) — kiosk.html이 호출. 설정·키·주차 링크는 system/kioskConfig(관리자 전용)에만 있고
// 이 함수들만 Admin SDK로 읽음. 주차 링크는 "확정 모임 선택 + 청지기 연락처 뒤 4자리"를 통과한 요청에만 돌려줌.
// ─────────────────────────────────────────────────────────────
const kiosk = require('./lib/kiosk');

// 설정 문서는 인스턴스 메모리에 잠깐(기본 60초) 보관 — 호출마다 Firestore를 한 번 더 읽는 시간을 줄임.
// 그래서 설정·기기 키를 바꾸거나 키오스크를 끄면 최대 1분 뒤에 반영됨(KIOSK_CONFIG_TTL_MS로 조정, 0이면 캐시 안 씀)
let kioskCfgCache = { t: 0, data: null };
async function readKioskConfigDoc() {
  const ttl = process.env.KIOSK_CONFIG_TTL_MS == null ? 60000 : Number(process.env.KIOSK_CONFIG_TTL_MS);
  if (ttl > 0 && kioskCfgCache.data && Date.now() - kioskCfgCache.t < ttl) return kioskCfgCache.data;
  const snap = await getFirestore().collection('system').doc('kioskConfig').get();
  const data = snap.exists ? snap.data() : {};
  kioskCfgCache = { t: Date.now(), data };
  return data;
}

async function loadKioskConfig(key) {
  const cfg = kiosk.normalizeConfig(await readKioskConfigDoc());
  if (!kiosk.keyMatches(key, cfg.key)) {
    throw new HttpsError('permission-denied', '이 기기는 키오스크로 설정되어 있지 않습니다.');
  }
  if (!cfg.enabled) {
    throw new HttpsError('failed-precondition', '지금은 주차 등록 키오스크를 사용할 수 없습니다. 사무실로 문의해 주시기 바랍니다.');
  }
  return cfg;
}

// 호실 선택 화면용 호실 이름 목록 — 어느 호실에 지금 모임이 있는지는 알려주지 않음(공간 관리에 등록된 이름만, 없으면 기본 목록)
exports.kioskRooms = onCall(async (request) => {
  const cfg = await loadKioskConfig(request.data && request.data.key);
  if (request.data && request.data.warm) return { warm: true };   // 함수·DB 연결을 미리 깨워 두기 위한 호출(키오스크 화면이 몇 분마다 보냄)
  const db = getFirestore();
  const now = kiosk.kstNow();
  // 호실 이름(공간 관리)과 오늘 확정 예약을 동시에 읽음. 예약은 '어느 호실에 지금 모임이 있는지' 여부(activeRooms)만 만들고 모임명·청지기는 내려보내지 않음
  const [spacesSnap, resSnap] = await Promise.all([
    db.collection('spaces').get().catch((e) => { console.error('kioskRooms: spaces 읽기 실패', e.message || e); return null; }),
    db.collection('reservations').where('date', '==', now.date).where('status', '==', '확정').get().catch((e) => { console.error('kioskRooms: 예약 읽기 실패', e.message || e); return null; }),
  ]);
  const names = [];
  if (spacesSnap) spacesSnap.forEach((d) => { names.push((d.data() || {}).name); });
  const reservations = [];
  if (resSnap) resSnap.forEach((d) => { const r = d.data(); reservations.push({ room: r.room, date: r.date, start: r.start, end: r.end, status: r.status }); });
  return {
    rooms: kiosk.roomChoices(names),
    activeRooms: resSnap ? kiosk.activeRoomNames(reservations, now, cfg) : null,
    counselRooms: kiosk.COUNSEL_ROOMS.slice(), counselEnabled: cfg.counselEnabled, afterMin: cfg.afterMin,
  };
});

// 고른 호실에서 지금 이용 가능한 확정 모임 목록 (시작 N분 전 ~ 종료 N분 후) — 청지기 이름은 `김**`처럼 가려서만, 다른 호실의 모임은 내려가지 않음
exports.kioskMeetings = onCall(async (request) => {
  const data = request.data || {};
  if (data.warm) { await loadKioskConfig(data.key); return { warm: true }; }
  const room = typeof data.room === 'string' ? data.room.trim() : '';
  if (!room || room.length > 60) { await loadKioskConfig(data.key); throw new HttpsError('invalid-argument', '호실을 먼저 선택해 주시기 바랍니다.'); }
  const now = kiosk.kstNow();
  // 설정 확인과 오늘 예약 조회를 동시에 시작 — 순서대로 읽는 것보다 한 번 오가는 시간만큼 빠름(키가 틀리면 결과는 버려지고 응답에 쓰이지 않음)
  const [cfg, snap] = await Promise.all([
    loadKioskConfig(data.key),
    kiosk.isKioskRoom(room)
      ? getFirestore().collection('reservations').where('date', '==', now.date).where('status', '==', '확정').get()
      : Promise.resolve(null),
  ]);
  const meetings = [];
  if (snap) {
    snap.forEach((d) => {
      const r = d.data();
      if (r.room !== room || !kiosk.isUsableNow(r, now, cfg)) return;
      meetings.push({ id: d.id, room: r.room || '', name: kiosk.meetingTitle(r), start: r.start, end: r.end, steward: kiosk.maskName(r.stewardName) });
    });
  }
  meetings.sort(kiosk.compareMeetings);
  return { meetings: meetings.slice(0, 20), room, afterMin: cfg.afterMin, now: `${String(Math.floor(now.minutes / 60)).padStart(2, '0')}:${String(now.minutes % 60).padStart(2, '0')}` };
});

// 상담실(502~504호) — 예약을 확인하지 않고 '모임을 예약한 담당 목회자 성함'만 받아 기록한 뒤 주차 링크를 돌려줌.
// 대신 모든 시도를 parkingLogs에 남겨 나중에 상담 시스템과 대조할 수 있게 함(하루 등록 상한은 2026-11-26 사용자 요청으로 삭제)
exports.kioskCounseling = onCall(async (request) => {
  const data = request.data || {};
  const cfg = await loadKioskConfig(data.key);
  if (data.warm) return { warm: true };
  if (!cfg.counselEnabled) throw new HttpsError('failed-precondition', '지금은 상담실 주차 등록을 사용할 수 없습니다. 사무실로 문의해 주시기 바랍니다.');
  const room = typeof data.room === 'string' ? data.room.trim() : '';
  if (!kiosk.isCounselRoom(room)) throw new HttpsError('invalid-argument', '상담실을 먼저 선택해 주시기 바랍니다.');
  const pastor = kiosk.cleanPastorName(data.pastor);
  if (!pastor) throw new HttpsError('invalid-argument', '담당 목회자 성함을 한글 또는 영문 2~20자로 입력해 주시기 바랍니다.');
  if (!kiosk.isSafeParkingUrl(cfg.parkingUrl)) {
    throw new HttpsError('failed-precondition', '주차 등록 링크가 설정되지 않았습니다. 사무실로 문의해 주시기 바랍니다.');
  }
  const db = getFirestore();
  const now = kiosk.kstNow();
  // 관리자가 담당 목회자 명단(목회자 counselPastors·사모님 counselSpouses)을 등록해 두었으면 사용자가 직접 입력한 성함이 명단과 정확히 같을 때만 통과(명단은 키오스크로 내려가지 않음) — 비어 있으면 어떤 성함이든 통과
  const roleCheck = kiosk.counselRoleOf(cfg, pastor);
  if (!roleCheck.ok) {
    await db.collection('parkingLogs').add({
      category: '상담실', reservationId: '', room, meeting: '상담실 (자유 등록)', date: now.date,
      start: '', end: '', steward: pastor, pastor, openedAt: FieldValue.serverTimestamp(), result: '명단에 없음',
    });
    throw new HttpsError('permission-denied', '입력하신 성함이 등록된 담당 목회자와 다릅니다. 성함을 다시 확인해 주시기 바랍니다.');
  }
  const logBase = {
    category: '상담실', reservationId: '', room, meeting: '상담실 (자유 등록)', date: now.date,
    start: '', end: '', steward: pastor, pastor, role: roleCheck.role, openedAt: FieldValue.serverTimestamp(),
  };
  await db.collection('parkingLogs').add({ ...logBase, result: '열림' });
  return { ok: true, url: cfg.parkingUrl, mode: cfg.mode, room, meeting: logBase.meeting };
});

// ───────── 다른 팀 공유용 예약 현황 ─────────
// 관리자가 weekly-calendar.html 화면에서 발급한 열쇠(system/teamCalendar.key)가 맞을 때만 '예약명·인원·시간·기관·공간'을 내려줌.
// 담당자·청지기 이름, 연락처 등은 함수에서 아예 빼므로 링크가 퍼져도 개인정보는 나가지 않음. 열쇠를 새로 발급하면 이전 링크는 막힘.
const teamCal = require('./lib/teamCalendar');
exports.teamCalendar = onCall(async (request) => {
  const data = request.data || {};
  const snap = await getFirestore().collection('system').doc('teamCalendar').get();
  const cfg = snap.exists ? snap.data() : {};
  if (cfg.enabled === false || !kiosk.keyMatches(data.key, typeof cfg.key === 'string' ? cfg.key : '')) {
    throw new HttpsError('permission-denied', '공유 링크가 올바르지 않거나 더 이상 사용할 수 없습니다.');
  }
  if (!teamCal.validRange(data.from, data.to)) {
    throw new HttpsError('invalid-argument', '조회 기간이 올바르지 않습니다.');
  }
  const q = await getFirestore().collection('reservations').where('date', '>=', data.from).where('date', '<=', data.to).get();
  const reservations = [];
  q.forEach((d) => { const r = d.data(); if (r.status === '확정' && !teamCal.isAdminOnlyRoom(r.room)) reservations.push(teamCal.toTeamReservation(d.id, r)); });
  return { reservations };
});

// ───────── 내 예약 확인 (my-reservation.html, 로그인 없음) ─────────
// ① 성함(예약 책임자 또는 청지기) + 예약 때 적은 청지기 연락처 뒤 4자리, ② @suwoncca.org 이메일(예약 신청 때 로그인한 계정)로 찾음.
// 연락처·이메일·메모·이력은 응답에 넣지 않고(허용 목록 필드만), 실패는 이름별·접속지별로 세어 잠금(시도 횟수 문서는 해시 id로만 저장).
const myRes = require('./lib/myReservations');
function requestIp(request) {
  const raw = request.rawRequest || {};
  const fwd = raw.headers && raw.headers['x-forwarded-for'];
  return (typeof fwd === 'string' && fwd.split(',')[0].trim()) || raw.ip || '';
}
// 잠겨 있으면 남은 분을 돌려줌(0이면 통과)
async function lockedMinutes(db, keys) {
  const snaps = await Promise.all(keys.map((k) => db.collection('lookupAttempts').doc(k).get()));
  const t = Date.now();
  let wait = 0;
  snaps.forEach((s) => { const a = s.exists ? s.data() : {}; if (a.lockUntil && a.lockUntil > t) wait = Math.max(wait, Math.ceil((a.lockUntil - t) / 60000)); });
  return wait;
}
async function recordFail(db, key, limit) {
  const ref = db.collection('lookupAttempts').doc(key);
  await db.runTransaction(async (tx) => {
    const a = (await tx.get(ref)).data() || {};
    const t = Date.now();
    const base = a.lockUntil && a.lockUntil <= t ? 0 : (a.fails || 0);
    const fails = base + 1;
    if (fails >= limit.fails) tx.set(ref, { fails: 0, lockUntil: t + limit.lockMin * 60000, updatedAt: t });
    else tx.set(ref, { fails, lockUntil: 0, updatedAt: t });
  });
}
exports.lookupMyReservations = onCall(async (request) => {
  const data = request.data || {};
  const db = getFirestore();
  const mode = data.mode === 'email' ? 'email' : 'name';
  let name = '', last4 = '', email = '', subjectKey = '';
  if (mode === 'name') {
    name = myRes.cleanName(data.name); last4 = myRes.cleanLast4(data.last4);
    if (!name || !last4) throw new HttpsError('invalid-argument', '성함(한글 2자 이상)과 휴대전화 뒤 4자리를 확인해 주시기 바랍니다.');
    subjectKey = myRes.nameKey(name);
  } else {
    email = myRes.cleanEmail(data.email);
    if (!email) throw new HttpsError('invalid-argument', `이메일은 @${myRes.ALLOWED_DOMAIN} 주소만 검색할 수 있습니다.`);
    subjectKey = myRes.emailKey(email);
  }
  const ipk = myRes.ipKey(requestIp(request));
  const wait = await lockedMinutes(db, [subjectKey, ipk]);
  if (wait) throw new HttpsError('resource-exhausted', `확인이 여러 번 맞지 않아 잠시 막혀 있습니다. 약 ${wait}분 뒤에 다시 시도하시거나 사무실로 문의해 주시기 바랍니다.`);

  // 같은 이름·이메일 한 칸만 조회(단일 필드 동등 조건이라 별도 색인 불필요) → 연락처·기간은 서버에서 거름
  const col = db.collection('reservations');
  const docs = new Map();
  if (mode === 'name') {
    const [a, b] = await Promise.all([col.where('managerName', '==', name).limit(1000).get(), col.where('stewardName', '==', name).limit(1000).get()]);
    [a, b].forEach((q) => q.forEach((d) => { if (!docs.has(d.id) && myRes.matchesNameAndTel(d.data(), name, last4)) docs.set(d.id, d.data()); }));
  } else {
    const q = await col.where('userEmail', '==', email).limit(1000).get();
    q.forEach((d) => { if (myRes.sameEmail(d.data(), email)) docs.set(d.id, d.data()); });
  }
  if (!docs.size) {
    await Promise.all([recordFail(db, ipk, myRes.IP_LOCK), mode === 'name' ? recordFail(db, subjectKey, myRes.NAME_LOCK) : Promise.resolve()]);
    throw new HttpsError('not-found', mode === 'name'
      ? '일치하는 예약을 찾지 못했습니다. 성함과 연락처 뒤 4자리를 확인하시거나, 아래 “검색이 안 되시나요?”를 눌러 이메일로 검색해 주시기 바랍니다.'
      : '해당 이메일로 신청한 예약을 찾지 못했습니다. 성함과 연락처 뒤 4자리로 검색해 보시기 바랍니다.');
  }
  // 정기 묶음 id는 그대로 내보내지 않고 묶음끼리만 구분되는 번호로 바꿈
  const groups = new Map();
  const groupOf = (g) => { if (!groups.has(g)) groups.set(g, 'g' + (groups.size + 1)); return groups.get(g); };
  const all = [];
  docs.forEach((r, id) => all.push(myRes.toLookupItem(id, r, groupOf)));
  const items = myRes.pickRecent(all, kiosk.kstNow().date).map((x) => { const o = { ...x }; delete o.id; return o; });
  // 맞게 찾으면 이 이름의 실패 횟수를 지움
  if (mode === 'name') await db.collection('lookupAttempts').doc(subjectKey).set({ fails: 0, lockUntil: 0, updatedAt: Date.now() });
  return { items, today: kiosk.kstNow().date };
});

// 모임 선택 + 청지기 연락처 뒤 4자리 확인 → 통과하면 기록 후 주차 링크 반환
exports.kioskVerify = onCall(async (request) => {
  const data = request.data || {};
  const cfg = await loadKioskConfig(data.key);
  if (data.warm) return { warm: true };   // 미리 깨워 두기용 호출 — 기록·검사 없음
  const resId = typeof data.reservationId === 'string' ? data.reservationId : '';
  const last4 = typeof data.last4 === 'string' ? data.last4 : '';
  if (!resId || resId.length > 200 || resId.includes('/') || !/^\d{4}$/.test(last4)) {
    throw new HttpsError('invalid-argument', '모임과 연락처 뒤 4자리를 확인해 주시기 바랍니다.');
  }
  const db = getFirestore();
  const rSnap = await db.collection('reservations').doc(resId).get();
  const now = kiosk.kstNow();
  const r = rSnap.exists ? rSnap.data() : null;
  if (!r || !kiosk.isUsableNow(r, now, cfg)) {
    throw new HttpsError('failed-precondition', '지금 이용할 수 있는 모임이 아닙니다. 처음 화면에서 다시 선택해 주시기 바랍니다.');
  }
  const logBase = {
    reservationId: resId, room: r.room || '', meeting: kiosk.meetingTitle(r),
    date: r.date, start: r.start, end: r.end, steward: r.stewardName || '',
    openedAt: FieldValue.serverTimestamp(),
  };

  // 연속 실패 잠금 — 모임(예약)별로 계산
  const attRef = db.collection('kioskAttempts').doc(resId);
  const expected = kiosk.last4Digits(r.stewardTel);
  const verdict = await db.runTransaction(async (tx) => {
    const a = (await tx.get(attRef)).data() || {};
    const t = Date.now();
    if (a.lockUntil && a.lockUntil > t) return { code: 'locked', waitMin: Math.ceil((a.lockUntil - t) / 60000) };
    if (!expected) return { code: 'notel' };
    if (last4 === expected) { tx.set(attRef, { fails: 0, lockUntil: 0 }); return { code: 'ok' }; }
    const fails = (a.lockUntil && a.lockUntil <= t ? 0 : (a.fails || 0)) + 1;
    if (fails >= cfg.failLimit) {
      tx.set(attRef, { fails: 0, lockUntil: t + cfg.lockMin * 60000 });
      return { code: 'lock', waitMin: cfg.lockMin };
    }
    tx.set(attRef, { fails, lockUntil: 0 });
    return { code: 'bad', fails, left: cfg.failLimit - fails };
  });

  if (verdict.code === 'ok') {
    if (!kiosk.isSafeParkingUrl(cfg.parkingUrl)) {
      throw new HttpsError('failed-precondition', '주차 등록 링크가 설정되지 않았습니다. 사무실로 문의해 주시기 바랍니다.');
    }
    await db.collection('parkingLogs').add({ ...logBase, result: '열림' });
    return { ok: true, url: cfg.parkingUrl, mode: cfg.mode, meeting: logBase.meeting, room: logBase.room };
  }
  if (verdict.code === 'locked') {
    throw new HttpsError('resource-exhausted', `입력이 여러 번 틀려 잠겨 있습니다. 약 ${verdict.waitMin}분 뒤에 다시 시도하시거나 사무실로 문의해 주시기 바랍니다.`);
  }
  if (verdict.code === 'notel') {
    await db.collection('parkingLogs').add({ ...logBase, result: '연락처 없음' });
    throw new HttpsError('failed-precondition', '이 예약에 청지기 연락처가 등록되어 있지 않습니다. 사무실로 문의해 주시기 바랍니다.');
  }
  await db.collection('parkingLogs').add({ ...logBase, result: verdict.code === 'lock' ? '잠김' : `불일치(${verdict.fails}회)` });
  if (verdict.code === 'lock') {
    throw new HttpsError('resource-exhausted', `입력이 ${cfg.failLimit}회 틀려 ${verdict.waitMin}분간 잠겼습니다. 청지기 연락처를 확인하신 뒤 다시 시도하시거나 사무실로 문의해 주시기 바랍니다.`);
  }
  throw new HttpsError('permission-denied', `연락처 뒤 4자리가 예약 정보와 다릅니다. (${verdict.fails}/${cfg.failLimit})`);
});
