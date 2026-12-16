// 아이엠센터 홈페이지 렌더링 — 콘텐츠(siteContent/homepage, 홈페이지 공지 포함) + 공연·행사(programs)
import { db, doc, getDoc, getDocs, collection, query, where, addDoc, serverTimestamp, storageApi } from './fb.js';
import { DEFAULT_CONTENT, mergeContent, getPath, PAGE_IDS, normalizeLink } from './content.js';

export const state = {
  content: structuredClone(DEFAULT_CONTENT),
  programs: [],
  pastPrograms: [],   // 행사 안내 페이지의 '지난 행사'(종료일이 지난 공개 프로그램, 최근 순)
  editing: false,      // 편집 모드 여부 (editor.js가 켬)
  // 세부 페이지: 주소 ./?page=about 처럼 열면 메인 섹션 대신 그 페이지를 그림 (없거나 모르는 값이면 메인)
  page: null,         // 세부 페이지 id(없으면 메인) — 아래 applyRoute()가 주소에서 채움
  tab: '',            // 탭이 있는 세부 페이지(방문가이드·대관 안내)에서 열린 탭
  space: null,         // 공간 페이지(아론홀·샤론홀)일 때 spaces 컬렉션에서 가져온 문서
  sched: { month: '', sel: '', res: {}, blocked: null, loading: false, room: 'aaron' },   // 대관 일정 페이지 — 보고 있는 달·선택한 날·달별 예약(캐시)·차단일
  floors: [],         // 소개 페이지의 층별 안내 — 예약 시스템 관리자 '아이엠센터 소개 > 층별 안내'(siteContent/floors) 데이터
};

// 주소 → 화면: ?page=…&tab=… . 예전 '대관 일정' 페이지(?page=schedule&tab=aaron|sharon)는 2026-11-02부터
// 대관 안내(?page=rental)의 '대관 일정' 탭으로 열림(예전에 공유된 링크도 그대로 동작)
// 대관 안내 전용 주소(2026-12-16): https://iamcenter.web.app/rental — 카카오톡 채널 등에 걸 링크.
// 홈페이지가 아직 다 만들어지지 않아 대관 안내만 보이게 함: 상단 메뉴·푸터 메뉴를 숨기고, 다른 페이지로 가는 홈페이지 안 링크는 막음
export const SOLO = /^\/rental\/?$/.test(location.pathname);
if (SOLO) document.documentElement.classList.add('solo');
function applyRoute(search) {
  const q = new URLSearchParams(search), p = SOLO ? 'rental' : q.get('page'), tab = q.get('tab') || '';
  if (p === 'schedule' || (p === 'rental' && tab === 'schedule')) {   // 2026-11-03 '대관 일정' 탭은 없애고 달력을 아론홀·샤론홀 탭 안에 넣음
    if (p === 'schedule' && (tab === 'aaron' || tab === 'sharon')) state.sched.room = tab;
    state.page = 'rental'; state.tab = state.sched.room === 'sharon' ? 'sharon' : 'aaron';
  } else {
    state.page = PAGE_IDS.includes(p) ? p : null;
    state.tab = p === 'rental' && tab === 'seminar' ? 'aaron' : tab;   // 2026-11-03 '세미나실' 탭을 아론홀·샤론홀로 나눔 — 예전 주소는 아론홀 탭으로
  }
}
applyRoute(location.search);
// 예전 대관 일정 주소로 들어오면 주소창도 새 주소로 바꿔 둠(탭을 눌러도 대관 안내 기준으로 바뀌게)
if (!SOLO && (new URLSearchParams(location.search).get('page') === 'schedule' || (state.page === 'rental' && new URLSearchParams(location.search).get('tab') === 'schedule'))) {
  history.replaceState(history.state, '', `${location.pathname}?page=rental&tab=${state.tab}${location.hash}`);
}

export const PROGRAM_CATS = ['공연', '예배·집회', '세미나·교육', '가족·어린이', '전시', '기타'];

// 화면 뼈대·스타일(index.html)이 브라우저에 오래된 버전으로 남아 있으면(스크립트만 새것) 모양이 깨짐 →
// index.html의 --css-ver와 다르면 한 번만 새로 불러옴. 스타일을 바꾸면 index.html의 --css-ver와 함께 올릴 것
const CSS_VER = '2026-12-16e';
try {
  const v = getComputedStyle(document.documentElement).getPropertyValue('--css-ver').trim().replace(/["']/g, '');
  if (document.getElementById('hd') && v !== CSS_VER && sessionStorage.getItem('iamCssReload') !== CSS_VER) { sessionStorage.setItem('iamCssReload', CSS_VER); location.reload(); }
} catch (_) { /* 저장소를 못 쓰는 브라우저는 그냥 진행 */ }

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ml = s => esc(s).replace(/\n/g, '<br>');            // 여러 줄 문구
// 센터 소개 큰 문구: “ ” 따옴표로 감싼 말은 굵게 (시안 v4의 <b>“통합”</b>) — 편집 때는 글자만 저장되므로 따옴표만 지키면 유지됨
// 지도 검색어: 주소에서 도로명+번지까지만(뒤에 붙은 건물 이름은 빼야 구글이 위치를 정확히 찾음)
const mapQuery = a => { const s = String(a || '').trim(); const m = s.match(/^.*?\d+(?:-\d+)?(?=\s|$)/); return m ? m[0] : s; };
// **굵게** 표시: 방문자 화면에서는 굵은 글씨로, 편집 모드에서는 ** 표시를 그대로 보여 고칠 수 있게
// {{빨간 글씨}} 표시: 방문자 화면에서 빨간 글씨로(편집 모드 막대 '빨강' 단추)
const mlStrong = s => ml(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\{\{(.+?)\}\}/g, '<span class="tx-red">$1</span>');
// 굵기 조절이 되는 여러 줄 글 (편집 모드에서 글자 선택 → 'B 굵게' 또는 Ctrl+B)
const rich = (path, tag = 'p', cls = '') => `<${tag}${cls ? ` class="${cls}"` : ''} data-k="${path}" data-ml="1" data-rich="1">${mlStrong(c(path))}</${tag}>`;
// 공연 제목의 괄호 묶음(<부제>·(…)·[…]·《…》 등)은 한 덩어리로 — 줄 끝에 안 들어가면 괄호째 다음 줄로(괄호 안이 한 줄보다 길 때만 그 안에서 줄바꿈)
const keepBrackets = s => esc(s).replace(/(&lt;[^&]*?&gt;|\([^)]*\)|\[[^\]]*\]|[《〈「『【][^》〉」』】]*[》〉」』】])/g, '<span class="kb">$1</span>');
// 공연·행사 상태 표시 색: 마감=검정, 무료=파랑, 예매중=빨강, 그 밖(사전신청 등)은 테두리만
const stTone = s => /마감|종료|매진/.test(s) ? 'closed' : /무료/.test(s) ? 'free' : /예매/.test(s) ? 'sale' : '';
const stBadge = s => `<span class="st"${stTone(s) ? ` data-tone="${stTone(s)}"` : ''}>${esc(s)}</span>`;
const mlQuoteBold = s => ml(s).replace(/“[^”<]*”/g, '<b>$&</b>');
// 홈페이지는 iamcenter.web.app(별도 사이트)에서도 열리므로, 예전에 저장된 '../x'·'/x' 같은
// 예약 시스템 쪽 상대 주소는 예약 시스템 전체 주소로 바꿔서 연결함
const MAIN_SITE = 'https://iamreservation.web.app/';
const safeUrl = u => {
  const s = normalizeLink(u);
  if (!/^(https?:|mailto:|tel:|#|\.\.?\/|\/)/i.test(s)) return '#';
  return s.replace(/^(\.\.\/)+|^\/(?!\/)/, MAIN_SITE);
};
const c = path => getPath(state.content, path);
// CSS url('...') 안에 넣을 주소: 따옴표·괄호·공백을 인코딩해 속성/스타일 탈출을 막음
const cssUrl = u => esc(safeUrl(u).replace(/['"()\s\\]/g, ch => encodeURIComponent(ch)));

// ── 편집 가능한 요소 표시 헬퍼 ─────────────────────────────────
// t: 한 줄 문구, m: 여러 줄 문구, lnk: 링크 주소 편집 대상
const t = (path, tag = 'span', cls = '') => `<${tag}${cls ? ` class="${cls}"` : ''} data-k="${path}">${esc(c(path))}</${tag}>`;
// 여러 줄 글은 모두 굵게·빨강 가능(rich)
const m = (path, tag = 'p', cls = '') => rich(path, tag, cls);
const href = path => `href="${esc(safeUrl(c(path)))}" data-link="${path}"`;
// 배경 사진은 바로 넣지 않고 data-bg에 두었다가 화면 가까이 왔을 때 넣음(setupBehaviors의 lazyBg) — 첫 화면이 빨리 뜨게
const lazyImg = u => `data-bg="${cssUrl(u)}" data-hasimg="1"`;
const bg = (imgPath, gPath) => {
  const img = c(imgPath);
  const g = gPath ? c(gPath) : '';
  if (img) return `${g ? `style="--g:${esc(g)}" ` : ''}${lazyImg(img)}`;
  return g ? `style="--g:${esc(g)}"` : '';
};
const ARROW = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 11 11 3M5 3h6v6"/></svg>';
const CHEV_L = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 2 4 7l5 5"/></svg>';
const CHEV_R = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m5 2 5 5-5 5"/></svg>';

// (지금은 안 씀 — 2026-11-17부터 예정 행사가 없으면 예시 대신 whatson.empty 문구를 보여줌)
// 예전: 등록된 공연·행사가 없을 때 보여주던 예시 카드 (디자인 시안 v4 그대로)
const SAMPLE_TABS = ['공연', '예배·집회', '세미나·교육', '가족·어린이'];
const SAMPLE_PROGRAMS = [
  { c: '공연', k: 'CONCERT', t: '가을,<br>찬양의 밤', g: 'linear-gradient(160deg,#1d2b3a,#0a0f15)', st: '예매중', cat: '공연 · 아이엠홀', title: '가을, 찬양의 밤', date: '2026.11.07 (토) 19:30' },
  { c: '가족·어린이', k: 'FAMILY', t: '어린이<br>뮤지컬<br>‘작은 등불’', g: 'linear-gradient(160deg,#c9a24a,#6e4f1c)', st: '예매중', cat: '가족·어린이 · 아이엠홀', title: '어린이 뮤지컬 ‘작은 등불’', date: '2026.11.14 – 11.15' },
  { c: '세미나·교육', k: 'SEMINAR', t: '함께 일하는<br>공동체', g: 'linear-gradient(160deg,#d9d6cf,#9c978d)', dark: true, cat: '세미나·교육 · 아론홀', title: '통합 고용 세미나 ‘함께 일하는 공동체’', date: '2026.11.20 (금) 14:00' },
  { c: '예배·집회', k: 'GATHERING', t: '연합<br>성탄 예배', g: 'linear-gradient(160deg,#3a1e1e,#120909)', cat: '예배·집회 · 아이엠홀', title: '연합 성탄 예배', date: '2026.12.24 (목) 20:00' },
  { c: '공연', k: 'CLASSIC', t: '송년<br>클래식<br>콘서트', g: 'linear-gradient(160deg,#2c2c2c,#050505)', cat: '공연 · 아이엠홀', title: '송년 클래식 콘서트', date: '2026.12.27 (일) 17:00' },
  { c: '세미나·교육', k: 'CLASS', t: '부모<br>아카데미', g: 'linear-gradient(160deg,#47584a,#1a221c)', cat: '세미나·교육 · 샤론홀', title: '부모 아카데미 (4주 과정)', date: '2027.01 매주 화 10:00' },
];
const sampleRail = () => `
    <div class="tabs rv" role="group" aria-label="분류">
      <button aria-pressed="true" data-f="all">전체</button>
      ${SAMPLE_TABS.map(k => `<button aria-pressed="false" data-f="${k}">${k}</button>`).join('')}
    </div>
    <div class="rail rv">
      ${SAMPLE_PROGRAMS.map(p => `
      <a href="#whatson" class="card" data-c="${p.c}">
        <div class="ph" style="--g:${p.g}"><div class="poster"${p.dark ? ' style="color:#111"' : ''}><span class="k">${p.k}</span><span class="t">${p.t}</span></div></div>
        <div class="meta"><div class="cat">${p.st ? stBadge(p.st) : ''}${p.cat}</div><h3>${p.title}</h3><p>${p.date}</p></div>
      </a>`).join('')}
    </div>
    <p class="sample">※ 위 공연·행사는 레이아웃 확인용 <b>예시</b>입니다. 실제 운영 시 관리자 페이지에서 등록한 프로그램이 자동으로 표시됩니다.</p>`;

// 공연·행사 카드 한 장(메인 What's On과 행사 안내 페이지가 함께 씀)
function programCard(p, pi, past = false) {
  const inner = `
        <div class="ph poster-ph" ${p.posterUrl ? lazyImg(p.posterUrl) : `style="--g:${esc(posterGradient(pi))}"`}>
          ${p.posterUrl ? '' : `<div class="poster"><span class="k">${esc(p.category || '')}</span><span class="t">${keepBrackets(p.title)}</span></div>`}
        </div>
        <div class="meta">
          <div class="cat">${past ? '<span class="st">종료</span>' : (p.badge ? stBadge(p.badge) : '')}${esc([p.category, p.venue].filter(Boolean).join(' · '))}</div>
          <h3>${keepBrackets(p.title)}</h3>
          <p>${esc(p.dateText || fmtRange(p.startDate, p.endDate))}</p>
        </div>`;
  return p.link
    ? `<a href="${esc(safeUrl(p.link))}" target="_blank" rel="noopener" class="card${past ? ' past' : ''}" data-c="${esc(p.category)}">${inner}</a>`
    : `<div class="card${past ? ' past' : ''}" data-c="${esc(p.category)}">${inner}</div>`;
}
// 자주 묻는 질문(./?page=faq): 질문을 누르면 답이 펼쳐짐(편집 모드에서는 모두 펼쳐서 바로 고침)
function faqBody() {
  const P = 'pages.faq.items', list = c(P) || [];
  const tel = c('footer.tel'), kakao = c('footer.kakaoLink');
  return `
<section class="page-faq" data-sec="page">
  <div class="wrap narrow">
    <div class="faq rv">${list.map((f, i) => `
      <details class="faq-it"${state.editing ? ' open' : ''}>
        <summary><span class="faq-q-mark">Q</span>${t(`${P}.${i}.q`, 'span', 'faq-q')}</summary>
        <div class="faq-a"><span class="faq-a-mark">A</span>${rich(`${P}.${i}.a`, 'div', 'faq-a-t')}${arrCtl(P, i, list.length)}</div>
      </details>`).join('') || '<p class="empty">등록된 질문이 없습니다.</p>'}</div>
    ${arrAdd(P, { q: '새 질문', a: '답변을 입력하십시오.' }, '+ 질문 추가')}
    <div class="faq-more rv">
      ${m('pages.faq.moreText', 'p')}
      <div class="faq-btns">${tel ? `<a href="tel:${esc(String(tel).replace(/[^\d+]/g, ''))}" class="btn line">전화 ${esc(tel)}</a>` : ''}${kakao ? `<a href="${esc(safeUrl(kakao))}" target="_blank" rel="noopener" class="btn line">카카오톡 문의</a>` : ''}</div>
    </div>
  </div>
</section>`;
}
// 행사 안내(./?page=events, 2026-11-03): 진행 중·예정 행사 + 지난 행사 — 목록은 관리자 페이지 › 공연·행사(programs)에서 관리
function eventsBody() {
  const now = state.programs, past = state.pastPrograms || [];
  const grid = (list, isPast) => list.length
    ? `<div class="ev-grid rv">${list.map((p, i) => programCard(p, i, isPast)).join('')}</div>`
    : `<p class="empty rv">${isPast ? '지난 행사가 아직 없습니다.' : '현재 진행 중이거나 예정된 행사가 없습니다.'}</p>`;
  return `
<section class="page-events" data-sec="page">
  <div class="wrap">
    ${secHd('pages.events.nowEn', 'Now & Upcoming', 'pages.events.nowTitle')}
    ${grid(now, false)}
    ${secHd('pages.events.pastEn', 'Past Events', 'pages.events.pastTitle', '', 'ev-past-hd')}
    ${grid(past, true)}
    ${state.editing ? '<p class="edit-hint">행사 목록은 <a href="admin.html#programs">관리자 페이지 › 공연·행사</a>에서 등록·수정합니다(공개로 바꾼 것만 보이고, 종료일이 지나면 자동으로 ‘지난 행사’로 옮겨집니다).</p>' : ''}
  </div>
</section>`;
}

// ── 섹션 템플릿 ────────────────────────────────────────────────
const SECTIONS = {
  hero() {
    const slides = c('hero.slides') || [];
    return `
<section class="hero" data-sec="hero" aria-label="메인 비주얼">
  ${slides.map((s, i) => `
  <div class="slide${i === 0 ? ' on' : ''}" data-cap="${esc(s.caption)}">
    <div class="ph" data-img="hero.slides.${i}.img" ${bg(`hero.slides.${i}.img`, `hero.slides.${i}.g`)}><span class="tag">${esc(s.tag)}</span></div>
  </div>`).join('')}
  <div class="hero-copy"><div class="wrap">
    ${t('hero.eyebrow', 'p', 'eyebrow')}
    <h1>${t('hero.title1', 'span', 'h1-pre')}<br><em>${t('hero.title2')}</em> ${t('hero.title3')}</h1>
    ${m('hero.lead', 'p', 'lead')}
  </div></div>
  <div class="hero-bar"><div class="wrap">
    <span class="cur">01</span><div class="prog"><i></i></div><span>${String(slides.length).padStart(2, '0')}</span>
    <div class="nav"><button class="prev" aria-label="이전 슬라이드">${CHEV_L}</button><button class="next" aria-label="다음 슬라이드">${CHEV_R}</button></div>
    <span class="cap">${esc(slides[0]?.caption || '')}</span>
  </div></div>
  ${state.editing ? `<div class="cap-edit">${slides.map((s, i) => `<label>슬라이드 ${i + 1} 설명 ${t(`hero.slides.${i}.caption`)}</label>`).join('')}</div>` : ''}
</section>`;
  },

  whatson() {
    const today = new Date().toISOString().slice(0, 10);
    const list = state.programs.filter(p => (p.endDate || p.startDate || '') >= today);
    const cats = PROGRAM_CATS.filter(k => list.some(p => p.category === k));
    const past = list.length ? [] : (state.pastPrograms || []).slice(0, 8);   // 예정 행사가 없으면 지난 행사(최근 순)를 대신 보여줌(2026-11-17)
    return `
<section id="whatson" data-sec="whatson">
  <div class="wrap">
    <div class="sec-hd rv">
      <h2>${t('whatson.title')}<span class="h2sub" data-k="whatson.sub">${esc(c('whatson.sub'))}</span></h2>
      ${list.length || past.length ? `<div class="rail-ctl"><button class="rl" aria-label="이전">${CHEV_L}</button><button class="rr" aria-label="다음">${CHEV_R}</button></div>` : ''}
    </div>
    ${list.length ? `
    <div class="tabs rv" role="group" aria-label="분류">
      <button aria-pressed="true" data-f="all">전체</button>
      ${cats.map(k => `<button aria-pressed="false" data-f="${esc(k)}">${esc(k)}</button>`).join('')}
    </div>
    <div class="rail rv">
      ${list.map((p, pi) => programCard(p, pi)).join('')}
    </div>` : past.length ? `
    <div class="rail rv">
      ${past.map((p, pi) => programCard(p, pi, true)).join('')}
    </div>` : m('whatson.empty', 'p', 'empty wo-empty rv')}
    ${filled(c('whatson.moreText')) || state.editing ? `<div class="wo-foot rv"><a ${href('whatson.moreLink')} class="more wo-more" data-k="whatson.moreText">${esc(c('whatson.moreText'))}</a></div>` : ''}
    ${state.editing ? `<p class="edit-hint">공연·행사 목록은 <a href="admin.html#programs">관리자 페이지 › 공연·행사</a>에서 등록·수정합니다.</p>` : ''}
  </div>
</section>`;
  },

  about() {
    const stats = c('about.stats') || [];
    return `
<section class="statement" id="about" data-sec="about">
  <div class="wrap">
    ${t('about.eyebrow', 'p', 'eyebrow rv')}
    <p class="big rv" data-k="about.statement" data-ml="1">${mlQuoteBold(c('about.statement'))}</p>
    ${c('about.intro') || state.editing ? `
    <div class="st-intro rv">
      ${m('about.intro')}
      ${ctaBtns([['about.cta1', 'btn'], ['about.cta2', 'btn line']])}
    </div>` : ''}
    <div class="stats${stats.length <= 3 ? ' few' : ''}" style="--n:${Math.max(stats.length, 1)}">
      ${stats.map((s, i) => `
      <div class="stat rv">
        <div class="n">${t(`about.stats.${i}.n`)}<small data-k="about.stats.${i}.unit">${esc(s.unit)}</small></div>
        ${t(`about.stats.${i}.title`, 'h3')}
        ${t(`about.stats.${i}.desc`, 'p')}
        ${arrCtl('about.stats', i, stats.length)}
      </div>`).join('')}
    </div>
    ${arrAdd('about.stats', { n: '0', unit: '', title: '제목', desc: '설명' }, '+ 칸 추가')}
  </div>
</section>`;
  },

  spaces() {
    const items = c('spaces.items') || [];
    return `
<section id="spaces" data-sec="spaces">
  <div class="wrap">
    <div class="sec-hd rv">
      <h2>${t('spaces.title')}<span class="h2sub" data-k="spaces.sub">${esc(c('spaces.sub'))}</span></h2>
    </div>
    <div class="sp2 rv">
      <div class="sp-stage">
        ${items.map((s, i) => `<div class="ph${i === 0 ? ' on' : ''}" data-sp="${i}" data-img="spaces.items.${i}.img" ${bg(`spaces.items.${i}.img`, `spaces.items.${i}.g`)}><span class="tag">${esc(s.tag || '')}</span><div class="sp-cap"><strong>${esc(s.name || '')}${filled(s.floor) || state.editing ? t(`spaces.items.${i}.floor`, 'span', 'sp-fl') : ''}</strong>${filled(s.cap) || state.editing ? t(`spaces.items.${i}.cap`, 'p') : ''}</div></div>`).join('')}
      </div>
      <ol class="sp-list">
        ${items.map((s, i) => `
        <li class="sp-row${i === 0 ? ' on' : ''}" data-sp="${i}">
          <div class="sp-sel" role="button" tabindex="0"><span class="sp-no">${String(i + 1).padStart(2, '0')}</span>${t(`spaces.items.${i}.name`, 'h3')}${t(`spaces.items.${i}.desc`, 'p')}</div>
          <a ${href(`spaces.items.${i}.link`)} class="sp-go" aria-label="${esc(s.name || '')} 보기">${ARROW}</a>
        </li>`).join('')}
      </ol>
    </div>
    ${state.editing ? '<p class="edit-hint">오른쪽 목록에서 공간을 누르면 왼쪽 사진이 바뀝니다. 사진 왼쪽 아래 제목은 목록의 공간 이름을 그대로 쓰고, 그 아래 한 줄 설명은 바로 눌러 고칩니다(비우면 방문자에게 제목만). 사진을 바꾸려면 그 공간을 먼저 고른 뒤 왼쪽 사진의 ‘📷 사진 바꾸기’를 누르세요. 화살표(→)의 🔗로 연결 주소를 고칩니다.</p>' : ''}
  </div>
</section>`;
  },

  // 메인에는 공지 목록 없이 대관 안내 띠만(2026-11-02) — 공지는 '아이엠센터 > 공지사항' 페이지에서
  notice() {
    return `
<section id="notice" data-sec="notice">
  <div class="wrap">
    <aside class="rent rent-band rv">
      <div class="rent-row">
        ${m('notice.rentTitle', 'h3')}
        ${ctaBtns([['notice.cta1', 'btn', true], ['notice.cta2', 'btn line']])}
      </div>
    </aside>
  </div>
</section>`;
  },

  // noHead: 방문가이드 '오시는 길' 탭에서는 큰 'Visit' 제목·부제를 뺌(2026-11-03, 탭 이름이 이미 '오시는 길')
  visit(noHead = false) {
    return `
<section class="visit${noHead ? ' nohd' : ''}" id="visit" data-sec="visit">
  <div class="wrap grid">
    <div class="rv">
      ${noHead ? '' : `<div class="sec-hd"><h2>${t('visit.title')}<span class="h2sub" data-k="visit.sub">${esc(c('visit.sub'))}</span></h2></div>`}
      <dl class="info">
        <dt>주소</dt>${t('visit.address', 'dd')}
        <dt>운영 시간</dt>${t('visit.hours', 'dd')}
        <dt>주차</dt>${t('visit.parking', 'dd')}
        <dt>문의</dt>${t('visit.phone', 'dd')}
        ${kakaoRow()}
      </dl>
    </div>
    ${c('visit.mapImg') ? `
    <a ${href('visit.placeLink')} target="_blank" rel="noopener" class="ph map rv" data-img="visit.mapImg" ${bg('visit.mapImg')} aria-label="지도에서 보기"></a>` : `
    <div class="ph map gmap rv" data-img="visit.mapImg">
      <div class="kmap" data-kmap="${esc(mapQuery(c('visit.address')))}" role="img" aria-label="아이엠센터 위치 지도"></div>
      <div class="map-opens">
        <a ${href('visit.placeLink')} target="_blank" rel="noopener" class="map-open"><span data-k="visit.placeLabel">${esc(c('visit.placeLabel'))}</span> ↗</a>
        ${c('visit.kakaoPlaceLink') || state.editing ? `<a ${href('visit.kakaoPlaceLink')} target="_blank" rel="noopener" class="map-open"><span data-k="visit.kakaoPlaceLabel">${esc(c('visit.kakaoPlaceLabel'))}</span> ↗</a>` : ''}
      </div>
    </div>`}
  </div>
</section>`;
  },
};

// 버튼 묶음(글자 경로 p, 링크는 p+'Link') — 글자를 지운 버튼은 방문자에게 숨김(편집 모드에서는 흐린 점선으로 남아 다시 쓸 수 있음)
function ctaBtns(list) {
  const shown = list.filter(([p]) => filled(c(p)) || state.editing);
  if (!shown.length) return '';
  const anyEmpty = state.editing && list.some(([p]) => !filled(c(p)));
  return `<div class="btns">${shown.map(([p, cls, deco]) => {
    const e = filled(c(p)) ? '' : ' btn-empty';
    return deco
      ? `<a ${href(`${p}Link`)} class="${cls}${e}"><span class="dot"></span><span data-k="${p}">${esc(c(p))}</span> <span aria-hidden="true">→</span></a>`
      : `<a ${href(`${p}Link`)} class="${cls}${e}" data-k="${p}">${esc(c(p))}</a>`;
  }).join('')}</div>${anyEmpty ? '<p class="edit-hint">글자를 모두 지운 버튼(흐린 점선)은 방문자에게 보이지 않습니다. 다시 쓰면 나타납니다.</p>' : ''}`;
}

// ── 세부 페이지 (메뉴 > 아이엠센터·세미나실의 세부 메뉴) ─────────────
// 공통 구성: 머리(작은 제목·큰 제목·소개) → 페이지별 내용 → 본문 블록(제목+글, 편집 모드에서 추가·삭제)
function pageHead(id) {
  return `
<section class="page-hd" data-sec="page">
  <div class="wrap">
    ${t(`pages.${id}.eyebrow`, 'p', 'eyebrow')}
    ${t(`pages.${id}.title`, 'h1')}
    ${m(`pages.${id}.lead`, 'p', 'lead')}
  </div>
</section>`;
}
function pageImg(id, tag) {
  return `<div class="wrap"><div class="ph page-img" data-img="pages.${id}.img" ${bg(`pages.${id}.img`)}><span class="tag"><b>PHOTO</b> · ${esc(tag)}</span></div></div>`;
}
// ── 사진 묶음: 1장이면 한 장, 2장 이상이면 넘겨 보는 슬라이드(캐러셀) ─────────
// path = 사진 주소 배열 경로, legacyPath = 예전 한 장짜리 사진 경로(있으면 첫 장으로 취급)
// fixed: 한 장일 때도 16:9로 꽉 채움(대표 사진용), ph: 사진이 없을 때 임시 배경(그라데이션)
function photoSet(path, legacyPath, { fixed = false, ph = '', label = '', fallback = [] } = {}) {
  let urls = (c(path) || []).filter(Boolean);
  if (!urls.length && legacyPath && c(legacyPath)) urls = [c(legacyPath)];
  if (!urls.length && !state.editing && fallback.length) urls = fallback.filter(Boolean);   // 방문자 화면에서만: 따로 올린 사진이 없으면 다른 곳 사진(예: 공간 관리 사진)
  const img = (u, cls = '') => `<img${cls ? ` class="${cls}"` : ''} src="${esc(safeUrl(u))}" alt="" loading="lazy">`;
  let view = '';
  if (!urls.length) {
    if (state.editing || ph) view = `<div class="ph ps-ph"${ph ? ` style="--g:${esc(ph)}"` : ''}><span class="tag"><b>PHOTO</b> · ${esc(state.editing || !label ? '사진을 올려 주십시오' : label)}</span></div>`;
  } else if (urls.length === 1) {
    view = fixed ? `<div class="ps-fixed">${img(urls[0])}</div>` : img(urls[0], 'ps-one');
  } else {
    view = `<div class="car">
      <div class="car-track">${urls.map(u => `<div class="car-slide">${img(u)}</div>`).join('')}</div>
      <button type="button" class="car-prev" aria-label="이전 사진">${CHEV_L}</button>
      <button type="button" class="car-next" aria-label="다음 사진">${CHEV_R}</button>
      <div class="car-dots">${urls.map((_, i) => `<i${i ? '' : ' class="on"'}></i>`).join('')}</div>
    </div>`;
  }
  const edit = state.editing ? `
    <div class="ps-edit" data-ps-path="${path}" data-ps-legacy="${legacyPath || ''}">
      ${urls.map((u, i) => `<div class="ps-th">${img(u)}<span>
        <button type="button" data-ps="left" data-i="${i}" ${i === 0 ? 'disabled' : ''} title="앞으로">◀</button>
        <button type="button" data-ps="right" data-i="${i}" ${i === urls.length - 1 ? 'disabled' : ''} title="뒤로">▶</button>
        <button type="button" data-ps="del" data-i="${i}" title="이 사진 빼기">✕</button></span></div>`).join('')}
      <div class="ed-img-add"><button type="button" class="ed-chip" data-ps-add>+ 사진 추가</button></div>
      <span class="ps-note">1장은 한 장으로, 2장 이상은 넘겨 보는 슬라이드로 보입니다</span>
    </div>` : '';
  return `<div class="pset${fixed ? ' fixed' : ''}">${view}${edit}</div>`;
}

// 아이엠센터 소개: 대표 사진(항상 자리 표시) → ••• → 가운데 정렬 비전 문구
function aboutVision() {
  return `
<section class="page-vision" data-sec="page">
  <div class="wrap">
    <div class="vision-photo rv">${photoSet('pages.about.imgs', 'pages.about.img', { fixed: true, ph: 'linear-gradient(180deg,#9fb6c8 0%,#d7dde2 55%,#bdb6aa 100%)', label: '아이엠센터 전경 · 가로 16:9' })}</div>
    <div class="dots" aria-hidden="true"><i></i><i></i><i></i></div>
    ${rich('pages.about.vision', 'p', 'vision rv')}
  </div>
</section>`;
}
// 본문 블록: 텍스트 칸(type 'text': h 제목·p 글·align) / 사진 칸(type 'image': img·caption)
// 편집 모드에서 '+ 텍스트'·'+ 사진'으로 추가, 블록마다 ↑↓·정렬·삭제 (editor.js)
// 소개 페이지 층별 간략 안내: 층 · 공간 이름 · 소개 첫 문장 (내용은 예약 시스템 관리자에서 관리)
export function floorSummary(body) {
  const txt = String(body || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
  const first = (txt.split(/\n/)[0] || '').split(/(?<=[.!?])\s+/)[0].trim();
  return first.length > 90 ? first.slice(0, 88) + '…' : first;
}
// 소개 페이지 중심 가치: 밝은 배경 + 제목 + 세 개의 원(가치 이름) → 그 아래 가치별 세부 설명(여러 줄·굵게) + 굵기 조절 줄글
function valuesHtml() {
  const items = (c('pages.about.valueItems') || []).slice(0, 3);
  return `
<section class="values" data-sec="page">
  <div class="wrap">
    ${t('pages.about.valuesEyebrow', 'p', 'eyebrow rv')}
    ${t('pages.about.valuesTitle', 'h2', 'v-title rv')}
    <div class="venn rv" role="img" aria-label="${esc(items.map(v => v.t).join(', '))}">
      ${items.map((v, i) => `
      <div class="vc vc${i + 1}"><div class="vc-in">${t(`pages.about.valueItems.${i}.t`, 'strong')}</div></div>`).join('')}
      ${t('pages.about.valuesCenter', 'div', 'v-center')}
    </div>
    <div class="v-details">
      ${items.map((v, i) => `
      <div class="vd rv">${t(`pages.about.valueItems.${i}.t`, 'h3')}${state.editing || v.d ? rich(`pages.about.valueItems.${i}.d`, 'p') : ''}</div>`).join('')}
    </div>
    ${rich('pages.about.values', 'p', 'vtext rv')}
  </div>
</section>`;
}
// 층 이름 → 정렬용 숫자 (B1/B2층 → -1, 5층 → 5) — 건물처럼 위층이 위로 오게
export function floorRank(name) {
  const n = String(name || '').trim();
  const b = n.match(/^B(\d+)/i);
  if (b) return -Number(b[1]);
  const m = n.match(/\d+/);
  return m ? Number(m[0]) : 0;
}
// 층별 바로가기 버튼: 홈페이지 페이지(pages.about.floorLinks[층]) + 관리자 층별 안내에 등록된 사업장 링크(f.links)
// 손대지 않은 층의 기본 버튼: 홈페이지 페이지 버튼(floorLinks, 예: 아론홀·샤론홀) + 관리자 층별 안내의 사업장 링크
export function defaultFloorBtns(f, floorLinks) {
  const k = String(floorRank(f.name));
  const own = Array.isArray(floorLinks?.[k]) ? floorLinks[k].filter(l => l && l.label).map(l => ({ label: l.label, link: l.link || '' })) : [];
  return own.concat((f.links || []).filter(l => l && l.url).map(l => ({ label: l.label || '바로가기', link: l.url })));
}
function floorLinksHtml(f) {
  const key = String(f.rank), path = `pages.about.floorBtns.${key}`;
  const own = c(path);
  const editable = Array.isArray(own) && state.editing;
  const list = Array.isArray(own) ? own : defaultFloorBtns(f, c('pages.about.floorLinks'));
  const isIn = u => /^(\.\/|#)/.test(String(u || '').trim());
  // 화면 순서: 홈페이지 안 페이지 버튼(아론홀·샤론홀 등)은 저장 순서대로 맨 앞, 나머지 바깥 사이트는 이름 가나다순
  // — 편집 경로는 원래 순번(i) 그대로
  const btns = list.map((l, i) => [l, i]).sort((a, b) => {
    const ia = isIn(a[0].link), ib = isIn(b[0].link);
    if (ia !== ib) return ia ? -1 : 1;
    return ia ? a[1] - b[1] : String(a[0].label || '').localeCompare(String(b[0].label || ''), 'ko');
  }).map(([l, i]) => {
    const inner = isIn(l.link);
    const attrs = editable ? href(`${path}.${i}.link`) : `href="${esc(safeUrl(l.link))}"`;
    const label = editable ? t(`${path}.${i}.label`) : esc(l.label || '바로가기');
    return `<a ${attrs}${inner ? '' : ' target="_blank" rel="noopener"'} class="fl-link${inner ? ' in' : ''}">${label} <span aria-hidden="true">${inner ? '→' : '↗'}</span>${editable ? `<button type="button" class="fb-del" data-fb-del="${key}|${i}" title="이 버튼 빼기">✕</button>` : ''}</a>`;
  });
  if (editable) btns.push(`<button type="button" class="ed-chip" data-fb-add="${key}">+ 버튼</button>`);
  return btns.length ? `<div class="fl-links">${btns.join('')}</div>` : '';
}
// 층 목록 = 관리자 층별 안내(siteContent/floors) + 홈페이지에서만 추가한 층(pages.about.extraFloors, 예: B3–B5 주차장)
// — 같은 층 번호가 관리자 쪽에 이미 있으면 홈페이지 추가분은 숨김
export function allFloors(content) {
  const base = (state.floors || []).filter(f => f && (f.name || f.mainTitle));
  const ranks = new Set(base.map(f => floorRank(f.name)));
  const extra = (getPath(content, 'pages.about.extraFloors') || []).map((f, ex) => ({ ...f, ex }))
    .filter(f => f && (f.name || f.mainTitle) && !ranks.has(floorRank(f.name)));
  return base.concat(extra);
}
// 층 한 줄의 글 칸: 홈페이지에서 손본 글(floorText[층], 홈페이지에서 추가한 층은 extraFloors)이 있으면 편집 가능한 글로,
// 없으면 관리자 층별 안내 내용(층 이름·공간 이름·소개 첫 문장)을 그대로 — 마지막 칸(.fl-d)은 열어 둔 채로 돌려줌
function floorCells(f) {
  const ov = f.ex != null ? `pages.about.extraFloors.${f.ex}` : (c(`pages.about.floorText.${f.rank}`) ? `pages.about.floorText.${f.rank}` : '');
  if (ov) {
    const descKey = f.ex != null ? 'body' : 'desc';
    const desc = c(`${ov}.${descKey}`);
    return `
        <div class="fl-n">${t(`${ov}.name`)}<small>F</small></div>
        <div class="fl-t">${t(`${ov}.mainTitle`)}</div>
        <div class="fl-d">${desc || state.editing ? rich(`${ov}.${descKey}`) : ''}`;
  }
  return `
        <div class="fl-n">${esc(String(f.name || '').trim().replace(/층$/, ''))}<small>F</small></div>
        <div class="fl-t">${esc(f.mainTitle || '')}</div>
        <div class="fl-d"><p>${esc(floorSummary(f.body))}</p>`;
}
function floorsHtml() {
  const fl = allFloors(state.content).map(f => ({ ...f, rank: floorRank(f.name) })).sort((a, b) => b.rank - a.rank);
  if (!fl.length && !state.editing) return '';
  return `
<section class="page-floors" data-sec="page">
  <div class="wrap">
    <div class="sec-hd rv"><h2>${t('pages.about.floorsTitle')}<span class="h2sub" data-k="pages.about.floorsSub">${esc(c('pages.about.floorsSub'))}</span></h2></div>
    <div class="bld rv">
      ${fl.map((f, i) => `
      <div class="fl-row">
        ${floorCells(f)}${floorLinksHtml(f)}</div>
      </div>`).join('') || '<p class="empty">등록된 층별 안내가 없습니다.</p>'}
    </div>
    ${state.editing ? '<p class="edit-hint">층 이름·공간 이름·소개 글은 눌러서 바로 고칠 수 있습니다(굵게도 가능). 층마다 바로가기 버튼은 여기서 “+ 버튼”으로 추가하고, 이름·🔗링크를 고치거나 ✕로 뺄 수 있습니다. (홈페이지 안 주소 ./?page=… 는 옅은 회색 버튼, 바깥 사이트는 테두리 버튼으로 새 창)</p>' : ''}
  </div>
</section>`;
}
// 아이엠센터 소개 > 연혁 탭: 연도 + 내용 줄(층별 안내와 같은 가로 구분선 모양)
function historyHtml() {
  const P = 'pages.about.history', list = c(P) || [];
  return `
<section class="page-hist" data-sec="page">
  <div class="wrap">
    ${secHd('pages.about.historyEn', 'History', 'pages.about.historyTitle')}
    ${list.length ? `<ol class="hist rv">${list.map((h, i) => `
      <li class="hist-row">${t(`${P}.${i}.y`, 'span', 'hist-y')}${rich(`${P}.${i}.t`, 'div', 'hist-t')}${arrCtl(P, i, list.length)}</li>`).join('')}</ol>`
      : (state.editing ? '' : '<p class="empty rv">연혁을 준비하고 있습니다.</p>')}
    ${arrAdd(P, { y: '2026', t: '내용을 입력하십시오.' }, '+ 연혁 추가')}
  </div>
</section>`;
}
// 층별 안내 탭 아래 유관기관(Partners) — 2026-11-03부터 푸터 목록과 별개인 pages.about.partners[{label, link}](편집 모드에서 이름·🔗·↑↓✕·추가)
function orgsHtml() {
  const P = 'pages.about.partners', list = c(P) || [];
  if (!list.some(o => filled(o.label)) && !state.editing) return '';
  return `
<section class="page-orgs" data-sec="page">
  <div class="wrap">
    <div class="sec-hd rv"><h2>${t('pages.about.orgsTitle')}<span class="h2sub" data-k="pages.about.orgsSub">${esc(c('pages.about.orgsSub'))}</span></h2></div>
    ${filled(c('pages.about.orgsLead')) || state.editing ? rich('pages.about.orgsLead', 'div', 'orgs-lead rv') : ''}
    <ul class="org-grid rv" style="--n:${Math.min(Math.max(list.filter(o => filled(o.label) || state.editing).length, 1), 5)}">${list.map((o, i) => filled(o.label) || state.editing ? `<li>${filled(o.link) || state.editing
      ? `<a ${href(`${P}.${i}.link`)} target="_blank" rel="noopener">${t(`${P}.${i}.label`)}<span class="og-ar" aria-hidden="true">↗</span></a>`
      : `<span class="og-na">${t(`${P}.${i}.label`)}</span>`}${filled(o.desc) || state.editing ? rich(`${P}.${i}.desc`, 'p', 'og-d') : ''}${arrCtl(P, i, list.length)}</li>` : '').join('')}</ul>
    ${arrAdd(P, { label: '새 기관', link: '', desc: '' }, '+ 기관 추가')}
  </div>
</section>`;
}
function pageBlocks(id) {
  const path = `pages.${id}.blocks`;
  const blocks = c(path) || [];
  if (!blocks.length && !state.editing) return '';
  const ctl = (b, i) => state.editing ? `
        <div class="blk-ctl">
          <button type="button" data-blk="up" data-path="${path}" data-i="${i}" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" data-blk="down" data-path="${path}" data-i="${i}" ${i === blocks.length - 1 ? 'disabled' : ''}>↓</button>
          ${b.type === 'image' ? '' : `<button type="button" data-blk="align" data-path="${path}" data-i="${i}">${b.align === 'center' ? '왼쪽 정렬' : '가운데 정렬'}</button>`}
          <button type="button" data-blk="del" data-path="${path}" data-i="${i}">삭제</button>
        </div>` : '';
  return `
<section class="page-blocks" data-sec="page">
  <div class="wrap">
    <div class="blocks">
      ${blocks.map((b, i) => b.type === 'image' ? `
      <figure class="blk blk-img rv">${ctl(b, i)}
        ${photoSet(`${path}.${i}.imgs`, `${path}.${i}.img`)}
        ${b.caption || state.editing ? t(`${path}.${i}.caption`, 'figcaption') : ''}
      </figure>` : `
      <div class="blk blk-text${b.align === 'center' ? ' center' : ''} rv">${ctl(b, i)}
        ${b.h || state.editing ? t(`${path}.${i}.h`, 'h3') : ''}
        ${rich(`${path}.${i}.p`)}
      </div>`).join('')}
    </div>
    ${state.editing ? `<p class="edit-hint blk-add">
      <button type="button" class="ed-chip" data-blk-add="text" data-path="${path}">+ 텍스트</button>
      <button type="button" class="ed-chip" data-blk-add="image" data-path="${path}">+ 사진</button>
      칸을 맨 아래에 추가합니다. 글자를 선택하고 아래 막대의 <b>B 굵게</b>(또는 Ctrl+B)로 굵기를 바꿀 수 있습니다. 게시해야 방문자에게 보입니다.</p>` : ''}
  </div>
</section>`;
}
// 공간 페이지: 사진은 공간 관리(spaces)에서, 소개·시설 안내 표·이용 안내는 홈페이지 전용 내용(pages.<id>)으로 보여줌
// (정원·비품은 공간 관리 데이터 대신 홈페이지의 ‘시설 안내’ 표를 씀 — 편집 모드에서 고침)
function spaceBody(id) {
  const P = `pages.${id}`;
  const photos = (state.space?.photos || []).filter(Boolean);
  // 아이엠홀 페이지와 같은 구성(2026-12-01): 대표 사진(여러 장) → 문구 → 숫자 띠(면적·수용 인원) → 구조도(누르면 크게) — 좌석 안내는 사용자 요청으로 뺌
  return `
<section class="page-vision" data-sec="page">
  <div class="wrap">
    <div class="vision-photo rv">${photoSet(`${P}.imgs`, `${P}.img`, { fixed: true, ph: 'linear-gradient(160deg,#d9d6cf,#9c978d)', label: `${c(`${P}.title`)} 사진 · 가로 16:9`, fallback: photos.slice(0, 8) })}</div>
    ${DOTS}
    ${c(`${P}.headline`) || state.editing ? rich(`${P}.headline`, 'h2', 'hall-head rv') : ''}
    ${c(`${P}.intro`) || state.editing ? rich(`${P}.intro`, 'p', 'vision rv') : ''}
  </div>
</section>
${hallStats(`${P}.stats`)}
${factsSec(planRow(`${P}.planImg`, `${P}.planTitle`, `${P}.planEn`, 'Floor Plan', '구조도'))}
${rentLink(id)}`;
}
// 공간 소개 페이지 맨 아래 한 줄: 대관 정보는 대관 안내에서 (둘러보는 분에게는 눈에 띄지 않게)
const rentLink = tab => `<div class="wrap"><a class="rent-link rv" href="./?page=rental&amp;tab=${tab}"><span>대관을 계획하고 계신가요? 비품·대관료·일정·신청은 <b>대관 안내</b>에서 확인하실 수 있습니다.</span><span aria-hidden="true">→</span></a></div>`;
// 세미나실 대관 정보(대관 안내 > 세미나실 탭): 아론홀·샤론홀 각각의 비품 표·이용 안내 — 공간 소개 페이지에서 옮겨 옴(데이터는 그대로 pages.<id>.*)
function seminarFacts(only) {
  return (only ? [only] : ['aaron', 'sharon']).map(id => `
    ${only ? '' : `<div class="rent-room rv"><h3 class="rent-room-h">${esc(c(`pages.${id}.title`))}</h3></div>`}
    ${kvTable(`pages.${id}.factsTitle`, `pages.${id}.facts`, `pages.${id}.factsEn`, 'Facilities')}
    ${textList(`pages.${id}.usageTitle`, `pages.${id}.usage`, 'dot', `pages.${id}.usageEn`, 'Guidelines')}`).join('');
}

// ── 세부 페이지 공통 부품 ──────────────────────────────────────
// 값이 들어 있는지(공백만 있으면 빈 값)
const filled = v => String(v ?? '').trim() !== '';
// 편집 모드의 목록 조작 버튼: ↑ ↓ ✕ (editor.js의 data-arr-*가 동작 연결)
const arrCtl = (path, i, len) => state.editing ? `<span class="arr-ctl">
  <button type="button" data-arr-mv="${path}|${i}|-1" ${i === 0 ? 'disabled' : ''} title="위로">↑</button>
  <button type="button" data-arr-mv="${path}|${i}|1" ${i === len - 1 ? 'disabled' : ''} title="아래로">↓</button>
  <button type="button" data-arr-del="${path}|${i}" title="이 줄 빼기">✕</button></span>` : '';
// 편집 모드의 '+ 추가' 버튼 — tpl은 새로 넣을 기본 내용
const arrAdd = (path, tpl, label = '+ 줄 추가') => state.editing ? `<button type="button" class="ed-chip arr-add" data-arr-add="${path}" data-tpl="${esc(JSON.stringify(tpl))}">${label}</button>` : '';
// 섹션 제목: 메인 화면(What's On·Spaces·Visit)과 같은 큰 영문 제목 + 한글 부제
// enPath에 값이 없으면 fb(기본 영문)를 보여줌 — 편집 모드에서 고치면 enPath에 저장
const tf = (path, fb, tag = 'span', cls = '') => `<${tag}${cls ? ` class="${cls}"` : ''} data-k="${path}">${esc(filled(c(path)) ? c(path) : fb)}</${tag}>`;
function secHd(enPath, enFb, subPath, extra = '', cls = '') {
  return `<div class="sec-hd${cls ? ` ${cls}` : ''} rv"><h2>${tf(enPath, enFb)}<span class="h2sub" data-k="${subPath}">${esc(c(subPath))}</span></h2>${extra}</div>`;
}
// 사진 자리(아직 사진이 없을 때) — 메인 화면처럼 그라데이션 + PHOTO 표시
const phBox = (label, cls = '', g = '') => `<div class="ph ${cls}"${g ? ` style="--g:${esc(g)}"` : ''}><span class="tag"><b>PHOTO</b> · ${esc(label)}</span></div>`;
// 사진 한 장 칸: 방문자에게는 사진이 있을 때만, 편집 모드에서는 빈 자리도 보여서 '사진 바꾸기'로 올릴 수 있음
function imgSlot(path, label, cls = '', zoom = false) {
  const u = c(path);
  if (!u && !state.editing) return '';
  // 홈페이지에 있는 SVG 그림(기본 약도 map-route.svg)은 <object>로 넣어야 그림 안에서 홈페이지 글꼴(Pretendard)을 불러올 수 있음(<img>는 바깥 글꼴을 못 씀)
  const img = /^\.\/[^/]+\.svg$/i.test(u)
    ? `<object type="image/svg+xml" data="${esc(u)}" aria-label="${esc(label)}" style="display:block;width:100%;aspect-ratio:5/3;pointer-events:none"></object>`
    : `<img src="${esc(safeUrl(u))}" alt="${esc(label)}" loading="lazy">`;
  // zoom: 방문자가 누르면 원본을 새 창으로(휴대폰에서 약도 글씨 확대용)
  const isSvg = /^\.\/[^/]+\.svg$/i.test(u);
  const zoomCls = zoom && u && !isSvg ? ' zoomable' : '';
  return `<div class="img-slot${cls ? ` ${cls}` : ''}${zoomCls}${u ? '' : ' empty'}" data-img="${path}">${u ? (zoom && isSvg && !state.editing ? `<a href="${esc(safeUrl(u))}" target="_blank" rel="noopener" aria-label="${esc(label)} 크게 보기">${img}</a>` : img) : `<span class="slot-ph">${esc(label)} 사진을 올려 주십시오</span>`}</div>`;
}
// 왼쪽 제목 칸: 영문 큰 제목(있으면) + 한글 제목
const kvHead = (titlePath, enPath, enFb) => `<div class="kv-h">${enPath ? tf(enPath, enFb, 'span', 'kv-en') : ''}${t(titlePath, 'h3')}</div>`;
// 제목(왼쪽) + 이름·값 표(오른쪽) — 값이 빈 줄은 방문자 화면에서 숨김
function kvTable(titlePath, rowsPath, enPath = '', enFb = '') {
  const rows = c(rowsPath) || [];
  const show = rows.map((r, i) => [r, i]).filter(([r]) => state.editing || filled(r.v));
  if (!show.length) return '';
  // 편집 모드: 고치기 쉬운 이름·값 표 그대로
  if (state.editing) return `
    <div class="kv rv">
      ${kvHead(titlePath, enPath, enFb)}
      <div>
        <dl class="info kv-tbl">${show.map(([r, i]) => `<dt>${t(`${rowsPath}.${i}.k`)}</dt><dd>${m(`${rowsPath}.${i}.v`, 'span')}${arrCtl(rowsPath, i, rows.length)}</dd>`).join('')}</dl>
        ${arrAdd(rowsPath, { k: '항목', v: '' })}
      </div>
    </div>`;
  // 방문자 화면: 값은 굵은 제목처럼, 여러 줄 값(부속시설 등)은 항목 칸으로(이름 굵게 + 수량)
  return `
    <div class="kv rv">
      ${kvHead(titlePath, enPath, enFb)}
      <div class="facts">${show.map(([r]) => {
        const lines = String(r.v).split('\n').map(x => x.trim()).filter(Boolean);
        if (lines.length < 2) return `<div class="fact"><span class="fact-k">${esc(r.k)}</span><strong class="fact-v">${mlStrong(r.v)}</strong></div>`;
        return `<div class="fact"><span class="fact-k">${esc(r.k)}</span><ul class="fact-items">${lines.map(l => {
          // 이름과 수량 나누기: 'TV 62인치 2대 (…)' → TV 62인치 / 2대 (…), 단위(개·대·석·명 등) 앞 숫자를 우선
          const mm = l.match(/^(.+?)\s+(\d[\d,]*\s*(?:개|대|석|명|EA|ea|set|SET)(?![가-힣]).*)$/) || l.match(/^(.+?)\s+(\d.*)$/);
          return mm ? `<li><b>${mlStrong(mm[1])}</b><span>${mlStrong(mm[2])}</span></li>` : `<li><b>${mlStrong(l)}</b></li>`;
        }).join('')}</ul></div>`;
      }).join('')}</div>
    </div>`;
}
// 제목(왼쪽) + 글 목록(오른쪽, 굵게 가능) — kind 'dot'(•) / 'dash'(-) / 'num'(1. 2. …)
function textList(titlePath, listPath, kind = 'dot', enPath = '', enFb = '') {
  const list = c(listPath) || [];
  const show = list.map((v, i) => [v, i]).filter(([v]) => state.editing || filled(v));
  if (!show.length) return '';
  return `
    <div class="kv rv">
      ${kvHead(titlePath, enPath, enFb)}
      <div>
        <ul class="tlist ${kind}">${show.map(([, i]) => `<li>${rich(`${listPath}.${i}`, 'span')}${arrCtl(listPath, i, list.length)}</li>`).join('')}</ul>
        ${arrAdd(listPath, '내용을 입력하십시오.')}
      </div>
    </div>`;
}
// 탭 위의 작은 영문 이름(편집 모드에서 pages.<id>.tabsEn.<키>로 고칠 수 있음)
const TAB_EN = { apply: 'Apply Online', schedule: 'Schedule', aaron: 'Aaron Hall · 2F', sharon: 'Sharon Hall · 6F', way: 'Directions', parking: 'Parking', amenity: 'Amenities', intro: 'About', history: 'History', floors: 'Floors', wheel: 'Accessibility', hall: 'I AM Hall', seminar: 'Seminar Rooms' };
// 탭: 버튼 줄 + 탭마다 내용(선택한 탭만 보임) — 주소에 &tab=… 이 있으면 그 탭부터
function tabbed(id, panels) {
  const keys = Object.keys(panels);
  const cur = keys.includes(state.tab) ? state.tab : keys[0];
  return `
<div class="ptabs-wrap"><div class="wrap">
  <div class="ptabs" role="tablist" style="--n:${keys.length}">${keys.map(k => `<button type="button" role="tab" data-tab="${k}" aria-selected="${k === cur}">${tf(`pages.${id}.tabsEn.${k}`, TAB_EN[k] || '', 'span', 'pt-en')}${t(`pages.${id}.tabs.${k}`, 'span', 'pt-ko')}</button>`).join('')}</div>
</div></div>
${keys.map(k => `<div class="tab-panel" data-panel="${k}"${k === cur ? '' : ' hidden'}>${panels[k]()}</div>`).join('')}`;
}
const DOTS = '<div class="dots" aria-hidden="true"><i></i><i></i><i></i></div>';

// ── 방문가이드: 오시는 길 / 주차안내 / 편의시설 / 휠체어 이용안내 ──
const G = 'pages.guide';
function guideWay() {
  const tr = c(`${G}.way.transport`) || [];
  // 2026-11-03: 주소 표·카카오톡·지도(메인 Visit 섹션)는 빼고 약도 → 'Getting Here' 제목 + 주소 한 줄(주차안내 탭처럼 그림이 위)
  return `
<section class="g-sec" data-sec="page">
  <div class="wrap narrow">
    ${imgSlot(`${G}.way.mapImg`, '약도', 'rv', true)}
    ${secHd(`${G}.way.transportEn`, 'Getting Here', `${G}.way.transportTitle`, '', 'sm')}
    ${t('visit.address', 'p', 'gh-addr rv')}
    ${c(`${G}.way.qrImg`) || state.editing ? `<div class="kk-qr rv">${imgSlot(`${G}.way.qrImg`, 'QR')}${m(`${G}.way.qrNote`)}</div>` : ''}
    <div class="tboxes">
      ${tr.map((b, bi) => `
      <div class="tbox rv">
        ${t(`${G}.way.transport.${bi}.h`, 'h3')}
        <div class="t-rows">
          ${(b.rows || []).map((r, ri) => `
          <div class="t-row${filled(r.label) || state.editing ? '' : ' nolabel'}">
            ${filled(r.label) || state.editing ? t(`${G}.way.transport.${bi}.rows.${ri}.label`, 'span', `t-lab ${esc(r.tone || '')}`) : ''}
            ${rich(`${G}.way.transport.${bi}.rows.${ri}.text`, 'span', 't-txt')}
            ${arrCtl(`${G}.way.transport.${bi}.rows`, ri, (b.rows || []).length)}
          </div>`).join('')}
          ${arrAdd(`${G}.way.transport.${bi}.rows`, { label: '', tone: '', text: '내용을 입력하십시오.' })}
        </div>
        ${arrCtl(`${G}.way.transport`, bi, tr.length)}
      </div>`).join('')}
      ${arrAdd(`${G}.way.transport`, { h: '새 교통편', rows: [{ label: '', tone: '', text: '내용을 입력하십시오.' }] }, '+ 교통편 상자 추가')}
    </div>
  </div>
</section>`;
}
function guideParking() {
  const P = `${G}.parking`;
  const fees = c(`${P}.fees`) || [];
  return `
<section class="g-sec" data-sec="page">
  <div class="wrap narrow">
    ${imgSlot(`${P}.mapImg`, '주차 지도', 'rv')}
    <div class="nbox rv">${textList(`${P}.noticeTitle`, `${P}.notice`, 'dash', `${P}.noticeEn`, 'Parking')}</div>
    <div class="kv rv">${kvHead(`${P}.feeTitle`, `${P}.feeEn`, 'Fees')}<div>
    <div class="tbl-scroll">
      <table class="ptable">
        <thead><tr><th scope="col"></th><th scope="col">${t(`${P}.cols.a`)}</th><th scope="col">${t(`${P}.cols.b`)}</th></tr></thead>
        <tbody>${fees.map((f, i) => `<tr><th scope="row">${t(`${P}.fees.${i}.k`)}${arrCtl(`${P}.fees`, i, fees.length)}</th><td>${m(`${P}.fees.${i}.a`, 'span')}</td><td>${m(`${P}.fees.${i}.b`, 'span')}</td></tr>`).join('')}</tbody>
      </table>
    </div>
    ${arrAdd(`${P}.fees`, { k: '항목', a: '', b: '' })}
    </div></div>
  </div>
</section>`;
}
// Visit 표의 '카카오채널' 줄(문의 아래) — 이름·링크는 방문가이드 오시는 길 설정(pages.guide.way.kakaoLabel·kakaoLink),
// 링크가 비어 있으면 푸터의 카카오채널 링크(footer.kakaoLink)를 씀
function kakaoRow() {
  const W = 'pages.guide.way';
  const linkPath = c(`${W}.kakaoLink`) || state.editing ? `${W}.kakaoLink` : (c('footer.kakaoLink') ? 'footer.kakaoLink' : '');
  const label = t(`${W}.kakaoLabel`);
  return `<dt>카카오톡</dt><dd class="kk-dd"><span class="kk-ic" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 4C7 4 3 7.1 3 11c0 2.5 1.7 4.7 4.2 6l-1 3.6 4.1-2.7c.6.1 1.1.1 1.7.1 5 0 9-3.1 9-7s-4-7-9-7"/></svg></span>${linkPath ? `<a ${href(linkPath)} target="_blank" rel="noopener">${label}</a>` : label}</dd>`;
}
const STORE_G = ['linear-gradient(135deg,#3a332b,#15120f)', 'linear-gradient(135deg,#59616a,#1d2126)', 'linear-gradient(135deg,#6b5a47,#2a231c)', 'linear-gradient(135deg,#4a5248,#181c17)'];
function guideAmenity() {
  const A = `${G}.amenity.stores`;
  const st = c(A) || [];
  return `
<section class="g-sec" data-sec="page">
  <div class="wrap narrow">
    ${secHd(`${G}.amenity.en`, 'Amenities', `${G}.amenity.title`, '', 'sm')}
    <div class="stores">
      ${st.map((s, i) => `
      <div class="store rv">
        ${c(`${A}.${i}.img`) || state.editing ? imgSlot(`${A}.${i}.img`, s.name || '편의시설', 'store-img') : phBox(s.name || '편의시설', 'store-img store-ph', STORE_G[i % STORE_G.length])}
        <div class="store-txt">
          ${t(`${A}.${i}.name`, 'h3')}
          ${m(`${A}.${i}.desc`)}
          ${filled(s.contact) || state.editing ? `<p class="store-ct">${t(`${A}.${i}.label`)} : ${t(`${A}.${i}.contact`)}</p>` : ''}
          ${arrCtl(A, i, st.length)}
        </div>
      </div>`).join('')}
      ${arrAdd(A, { name: '새 시설', img: '', label: '문의', contact: '', desc: '설명을 입력하십시오.' }, '+ 시설 추가')}
    </div>
  </div>
</section>
`;
}
function guideWheel() {
  return `
<section class="g-sec" data-sec="page">
  <div class="wrap narrow">
    ${secHd(`${G}.wheel.en`, 'Accessibility', `${G}.wheel.title`, '', 'sm')}
    ${imgSlot(`${G}.wheel.img`, '장애인 주차구역', 'rv')}
    ${rich(`${G}.wheel.text`, 'p', 'g-txt rv')}
  </div>
</section>`;
}

// ── 아이엠홀 ─────────────────────────────────────────────────
function hallBody() {
  const H = 'pages.hall';
  return `
<section class="page-vision" data-sec="page">
  <div class="wrap">
    <div class="vision-photo rv">${photoSet(`${H}.imgs`, '', { fixed: true, ph: 'radial-gradient(ellipse 60% 70% at 50% 35%,#6a5238 0%,#2a2019 45%,#0d0d0d 100%)', label: '아이엠홀 객석·무대 · 가로 16:9' })}</div>
    ${DOTS}
    ${rich(`${H}.headline`, 'h2', 'hall-head rv')}
    ${rich(`${H}.intro`, 'p', 'vision rv')}
  </div>
</section>
${midPhotos(H, [['seatPhotos', 'seatPhotosTitle', '객석 사진'], ['ledPhotos', 'ledPhotosTitle', '프로젝터 · LED 사진']])}
${factsSec(planRow(`${H}.seatImg`, `${H}.seatTitle`, `${H}.seatEn`, 'Seating', '좌석배치도'))}
${rentLink('hall')}`;
}
// 내용이 있을 때만 회색 칸(page-facts)으로 감쌈 — 그림이 하나도 없으면 빈 회색 띠가 남지 않게
const factsSec = inner => inner.trim() ? `<section class="page-facts" data-sec="page"><div class="wrap">${inner}</div></section>` : '';
// 도면·배치도 한 줄: 왼쪽 제목 + 오른쪽 그림(방문자가 누르면 크게 보기) — 그림이 없으면 방문자에게 숨김
function planRow(imgPath, titlePath, enPath, enFb, label) {
  if (!c(imgPath) && !state.editing) return '';
  return `<div class="kv rv">${kvHead(titlePath, enPath, enFb)}<div>${imgSlot(imgPath, label, 'plan', true)}${state.editing ? '<p class="edit-hint">방문자가 그림을 누르면 화면 가득 크게 볼 수 있습니다.</p>' : ''}</div></div>`;
}
// 중간 사진 묶음: [사진 배열 키, 제목 키, 기본 제목] 여러 개를 나란히(사진이 없는 묶음은 방문자에게 숨김), 사진을 누르면 크게 보기
function midPhotos(base, sets) {
  const show = sets.filter(([k]) => state.editing || (c(`${base}.${k}`) || []).filter(Boolean).length);
  if (!show.length) return '';
  return `
<section class="mid-photos" data-sec="page">
  <div class="wrap"><div class="mp-grid" style="--n:${show.length}">
    ${show.map(([k, tk, fb]) => `<figure class="mp rv"><div class="zoomable">${photoSet(`${base}.${k}`, '', { fixed: true, label: fb })}</div>${tf(`${base}.${tk}`, fb, 'figcaption')}</figure>`).join('')}
  </div></div>
</section>`;
}
// 아이엠홀 대관 정보(대관 안내 > 아이엠홀 탭): 시설·무대 사양 표·무대 도면·안내 — 소개 페이지에서 옮겨 옴(데이터는 그대로 pages.hall.*)
function hallFacts() {
  const H = 'pages.hall', specs = c(`${H}.specs`) || [];
  return `
    ${specs.map((sp, i) => kvTable(`${H}.specs.${i}.h`, `${H}.specs.${i}.rows`, `${H}.specs.${i}.en`, ['Facilities', 'Stage'][i] || '')).join('')}
    ${(c(`${H}.stageImgs`) || []).filter(Boolean).length || c(`${H}.stageImg`) || state.editing ? `<div class="kv rv">${kvHead(`${H}.stageTitle`, `${H}.stageEn`, 'Stage Plan')}<div class="zoomable plan-set">${photoSet(`${H}.stageImgs`, `${H}.stageImg`, { label: '무대 도면' })}</div></div>` : ''}
    ${c(`${H}.note`) || state.editing ? m(`${H}.note`, 'p', 'hall-note rv') : ''}
    ${hallB1()}`;
}
// 대관 안내 > 아이엠홀: 지하 1층·지하 2층(로비) 안내(사진 여러 장·설명·첨부 파일) — 셋 다 비어 있으면 방문자에게 숨김
// 데이터: pages.rental.hall.b1Imgs/b1Text/files(지하 1층 — 처음 만든 이름 그대로), b2Imgs/b2Text/b2Files(지하 2층, 2026-12-16)
function hallB1() { return hallFloorBlock('b1', 'files', 'B1 Floor', '지하 1층') + hallFloorBlock('b2', 'b2Files', 'B2 Floor', '지하 2층 로비'); }
function hallFloorBlock(k, fileKey, enFb, label) {
  const P = `${R}.hall`, files = c(`${P}.${fileKey}`) || [];
  const imgs = (c(`${P}.${k}Imgs`) || []).filter(Boolean);
  const shownFiles = files.map((f, i) => [f, i]).filter(([f]) => state.editing || filled(f.link));
  if (!state.editing && !imgs.length && !filled(c(`${P}.${k}Text`)) && !shownFiles.length) return '';
  const F = `${P}.${fileKey}`;
  return `
    <div class="kv rv">${kvHead(`${P}.${k}Title`, `${P}.${k}En`, enFb)}<div>
      ${imgs.length || state.editing ? `<div class="zoomable plan-set">${photoSet(`${P}.${k}Imgs`, '', { label })}</div>` : ''}
      ${filled(c(`${P}.${k}Text`)) || state.editing ? rich(`${P}.${k}Text`, 'p', 'b1-text') : ''}
      ${shownFiles.length || state.editing ? `<div class="b1-files">${shownFiles.map(([f, i]) => `<span class="rc-form"><a ${href(`${F}.${i}.link`)} target="_blank" rel="noopener" class="btn line sm" data-file="${F}.${i}.link"><span data-k="${F}.${i}.label">${esc(f.label)}</span> <span aria-hidden="true">↓</span></a>${arrCtl(F, i, files.length)}</span>`).join('')}${arrAdd(F, { label: '자료 이름', link: '' }, '+ 파일 추가')}</div>` : ''}
    </div></div>`;
}

// 아이엠홀 숫자 띠: 메인 'WHY I AM CENTER'의 숫자 칸과 같은 모양(어두운 배경)
function hallStats(P = 'pages.hall.stats', max = 0) {
  let st = (c(P) || []).map((s, i) => [s, i]);
  if (max) st = st.slice(0, max);
  if (!state.editing) st = st.filter(([s]) => filled(s.n));
  if (!st.length && !state.editing) return '';
  return `
<section class="statement hall-stats" data-sec="page">
  <div class="wrap">
    <div class="stats${st.length <= 3 ? ' few' : ''}${st.length === 1 ? ' one' : ''}" style="--n:${Math.max(st.length, 1)}">
      ${st.map(([s, i]) => `
      <div class="stat rv">
        <div class="n">${t(`${P}.${i}.n`)}<small data-k="${P}.${i}.unit">${esc(s.unit)}</small></div>
        ${t(`${P}.${i}.title`, 'h3')}
        ${t(`${P}.${i}.desc`, 'p')}
        ${max ? '' : arrCtl(P, i, (c(P) || []).length)}
      </div>`).join('')}
    </div>
    ${max ? '' : arrAdd(P, { n: '', unit: '', title: '항목', desc: '' }, '+ 칸 추가')}
  </div>
</section>`;
}

// ── 대관신청: 아이엠홀 / 세미나실 ───────────────────────────────
const R = 'pages.rental';
function rentSteps(k) {
  const P = `${R}.${k}.steps`, st = c(P) || [];
  return `
    ${secHd(`${R}.stepsEn`, 'Process', `${R}.stepsTitle`, '', 'sm')}
    <ol class="steps rv" style="--n:${st.length > 4 ? 3 : Math.max(st.length, 1)}">${st.map((x, i) => `<li><span class="st-n">${String(i + 1).padStart(2, '0')}</span>${t(`${P}.${i}.t`, 'strong')}${m(`${P}.${i}.d`, 'span', 'st-d')}${arrCtl(P, i, st.length)}</li>`).join('')}</ol>
    ${arrAdd(P, { t: '단계 이름', d: '설명' }, '+ 단계 추가')}`;
}
function rentContact(k) {
  const F = `${R}.${k}.forms`, forms = c(F) || [];
  const shown = forms.map((f, i) => [f, i]).filter(([f]) => state.editing || filled(f.link));
  const tel = String(c(`${R}.tel`) || '').replace(/[^\d+]/g, '');
  return `
    <div class="r-contact rv">
      <div class="rc-hd"><h2>${tf(`${R}.contactEn`, 'Contact')}<span class="h2sub" data-k="${R}.contactTitle">${esc(c(`${R}.contactTitle`) || '대관 문의')}</span></h2></div>
      <div class="rc-l">
        <p><span class="rc-ic" aria-hidden="true">✉</span>${filled(c(`${R}.email`)) ? `<a href="mailto:${esc(c(`${R}.email`))}">${t(`${R}.email`)}</a>` : t(`${R}.email`)}</p>
        <p><span class="rc-ic" aria-hidden="true">☎</span>${tel ? `<a href="tel:${esc(tel)}">${t(`${R}.tel`)}</a>` : t(`${R}.tel`)}</p>
        ${c(`${R}.applyLink`) || state.editing ? `<a ${href(`${R}.applyLink`)}${/^https?:/i.test(safeUrl(c(`${R}.applyLink`))) ? ' target="_blank" rel="noopener"' : ''} class="btn"><span class="dot"></span><span data-k="${R}.applyText">${esc(c(`${R}.applyText`))}</span> <span aria-hidden="true">↗</span></a>` : ''}
      </div>
      ${shown.length || state.editing ? `
      <div class="rc-r">
        ${t(`${R}.formsTitle`, 'p', 'rc-cap')}
        ${shown.map(([f, i]) => `<span class="rc-form"><a ${href(`${F}.${i}.link`)} target="_blank" rel="noopener" class="btn line sm" data-k="${F}.${i}.label">${esc(f.label)}</a>${arrCtl(F, i, forms.length)}</span>`).join('')}
        ${arrAdd(F, { label: '양식 이름', link: '' }, '+ 양식 추가')}
      </div>` : ''}
    </div>`;
}
// 금액 칸: 비어 있으면 방문자에게 ‘별도 문의’
const fee = path => (filled(c(path)) || state.editing ? m(path, 'span') : '<span class="ask">별도 문의</span>');
function rentHallFees() {
  const P = `${R}.hall`, F = `${P}.fees`, rows = c(F) || [];
  // 같은 구분(g)이 이어지는 줄은 한 칸으로 합침(편집 중에는 줄마다 따로 보여 고칠 수 있게)
  const span = i => { if (state.editing) return 1; if (i > 0 && rows[i - 1].g === rows[i].g) return 0; let n = 1; while (rows[i + n] && rows[i + n].g === rows[i].g) n++; return n; };
  const rm = c(`${P}.remarks`) || [];
  const notes = c(`${P}.notes`) || [];
  return `
    ${secHd(`${P}.feeEn`, 'Fees', `${P}.feeTitle`, c(`${P}.feeUnit`) || state.editing ? t(`${P}.feeUnit`, 'span', 'unit') : '', 'sm fee-hd')}
    <div class="tbl-scroll rv">
      <table class="ptable fee">
        <thead><tr><th scope="col" colspan="2">구분</th><th scope="col">${t(`${P}.cols.r`)}</th><th scope="col">${t(`${P}.cols.p`)}</th></tr></thead>
        <tbody>${rows.map((r, i) => { const n = span(i); return `<tr>${n ? `<th scope="rowgroup" class="grp"${n > 1 ? ` rowspan="${n}"` : ''}>${t(`${F}.${i}.g`)}</th>` : ''}<th scope="row">${t(`${F}.${i}.k`)}${arrCtl(F, i, rows.length)}</th>${r.one ? `<td colspan="2">${fee(`${F}.${i}.p`)}</td>` : `<td>${fee(`${F}.${i}.r`)}</td><td>${fee(`${F}.${i}.p`)}</td>`}</tr>`; }).join('')}</tbody>
      </table>
    </div>
    ${arrAdd(F, { g: '기타 시설', k: '항목', one: true, p: '' })}
    ${notes.length || state.editing ? `<ul class="fee-notes rv">${notes.map((x, i) => `<li>${m(`${P}.notes.${i}`, 'span')}${arrCtl(`${P}.notes`, i, notes.length)}</li>`).join('')}</ul>${arrAdd(`${P}.notes`, '*안내 문구')}` : ''}
    ${rm.length || state.editing ? `
    <div class="remarks rv">
      ${t(`${P}.remarksTitle`, 'h4')}
      <ol>${rm.map((x, i) => `<li>${rich(`${P}.remarks.${i}`, 'span')}${arrCtl(`${P}.remarks`, i, rm.length)}</li>`).join('')}</ol>
      ${arrAdd(`${P}.remarks`, '내용을 입력하십시오.')}
    </div>` : ''}`;
}
// room: 'aaron'|'sharon'이면 그 홀 카드만(이름에 아론/샤론이 들어간 카드, 없으면 0·1번째) — 대관 안내 탭을 홀별로 나눔(2026-11-03)
function rentSeminarFees(room) {
  const P = `${R}.seminar`, cards = c(`${P}.cards`) || [];
  const word = { aaron: '아론', sharon: '샤론' }[room];
  let pick = word ? cards.findIndex(cd => String(cd.name || '').includes(word)) : -1;
  if (word && pick < 0) pick = room === 'aaron' ? 0 : 1;
  const notes = c(`${P}.notes`) || [];
  return `
    ${secHd(`${P}.feeEn`, 'Fees', `${P}.feeTitle`, c(`${P}.feeUnit`) || state.editing ? t(`${P}.feeUnit`, 'span', 'unit') : '', 'sm fee-hd')}
    <div class="fcards">
      ${cards.map((cd, ci) => { if (word && ci !== pick) return ''; const rows = cd.rows || []; const Q = `${P}.cards.${ci}.rows`; return `
      <div class="fcard rv">
        ${word && !state.editing ? '' : t(`${P}.cards.${ci}.name`, 'h4')}
        <table class="ptable">
          <thead><tr><th scope="col">${t(`${P}.cols.k`)}</th><th scope="col">${t(`${P}.cols.time`)}</th><th scope="col">${t(`${P}.cols.fee`)}</th></tr></thead>
          <tbody>${rows.map((r, i) => `<tr><th scope="row">${t(`${Q}.${i}.k`)}${arrCtl(Q, i, rows.length)}</th><td>${t(`${Q}.${i}.time`)}</td><td>${fee(`${Q}.${i}.fee`)}</td></tr>`).join('')}</tbody>
        </table>
        ${arrAdd(Q, { k: '구분', time: '', fee: '' })}
      </div>`; }).join('')}
    </div>
    ${notes.length || state.editing ? `<ul class="fee-notes rv">${notes.map((x, i) => `<li>${m(`${P}.notes.${i}`, 'span')}${arrCtl(`${P}.notes`, i, notes.length)}</li>`).join('')}</ul>${arrAdd(`${P}.notes`, '* 안내 문구')}` : ''}`;
}
// 대관 규약·환불 규정: 확정 전에는 숨김(rulesHidden) — 편집 모드에서는 늘 보이고 ‘보이기/숨기기’로 전환
function rentTerms(k) {
  const hidden = c(`${R}.rulesHidden`) !== false;
  if (hidden && !state.editing) return '';
  return `
<section class="page-facts terms${hidden ? ' is-hidden' : ''}" data-sec="page" id="terms-${k}">
  <div class="wrap">
    ${state.editing ? `<p class="terms-flag">대관 규약·취소 및 환불규정은 지금 <b>${hidden ? '방문자에게 숨김' : '방문자에게 보임'}</b> 상태입니다. (두 탭 공통) <button type="button" class="ed-chip" data-flag="${R}.rulesHidden">${hidden ? '방문자에게 보이기' : '다시 숨기기'}</button></p>` : ''}
    ${textList(`${R}.${k}.rulesTitle`, `${R}.${k}.rules`, 'dot', `${R}.${k}.rulesEn`, 'Terms')}
    ${textList(`${R}.${k}.refundTitle`, `${R}.${k}.refund`, 'dot', `${R}.${k}.refundEn`, 'Refund Policy')}
  </div>
</section>`;
}
// ── 온라인 대관 신청(대관신청 > 온라인 신청 탭) ──────────────────────
// 예약 시스템 venue-apply.html과 같은 필드로 venue_requests에 저장 → 인트라넷 '대관 신청 관리'(venue.html)에서 그대로 처리
const APPLY_VENUES = {
  '아론홀': { std: ['무선 마이크 2', 'TV', '스피커', '보면대', '마이크 스탠드 1'], paid: ['방송 촬영 (BMS)', '음향 지원 (BMS)', '케이터링', '다과 별도 준비'] },
  '샤론홀': { std: ['무선 마이크 2', '유선 마이크 2', 'TV 2대', '키보드'], paid: ['방송 촬영 (BMS)', '음향 지원 (BMS)', '미디어 지원 (BMS)', '케이터링', '다과 별도 준비'] },
  // 아이엠홀(2026-12-01 추가) — 예약 시스템 venue.html의 VENUES['아이엠홀']과 같게
  '아이엠홀': { std: ['음향 시스템', '조명 시스템', '무선 마이크 4', '스크린·빔프로젝터'], paid: ['방송 촬영 (BMS)', '음향 지원 (BMS)', '조명 지원 (BMS)', '케이터링', '다과 별도 준비'] },
};
// 장비·서비스 목록(2026-12-16): 아론홀·샤론홀 기본 장비는 대관 안내 시설 안내 표(pages.<id>.facts — 면적·수용 인원 줄 제외)를 그대로 따라감,
// 아이엠홀 기본 장비와 세 홀의 유료 서비스는 pages.rental.apply.std/paid(한 줄에 하나) — 편집 모드 온라인 신청 탭에서 고침. 위 APPLY_VENUES는 공간 목록·기본값용
const APPLY_KEY = { '아론홀': 'aaron', '샤론홀': 'sharon', '아이엠홀': 'hall' };
const linesOf = v => String(v || '').split('\n').map(x => x.replace(/\*\*|\{\{|\}\}/g, '').trim()).filter(Boolean);
const factsEquip = id => (c(`pages.${id}.facts`) || []).filter(r => !/면적|수용|인원/.test(r.k || '')).flatMap(r => linesOf(r.v));
// 기본 장비: 신청서에서 직접 쓴 목록(std.<홀>)이 있으면 그것, 아론홀·샤론홀은 아직 안 썼으면 시설 안내 표에서 가져옴
const applyStd = sp => { const k = APPLY_KEY[sp], own = linesOf(c(`pages.rental.apply.std.${k}`)); return own.length || k === 'hall' ? own : factsEquip(k); };
const applyPaid = sp => linesOf(c(`pages.rental.apply.paid.${APPLY_KEY[sp]}`));
const APPLY_GROUPS = [['세미나실', ['아론홀', '샤론홀']], ['공연장', ['아이엠홀']]];   // 공간 선택 묶음(2026-12-16)
const HALL_ROOMS = ['VIP 대기실', '니고데모홀'];   // 아이엠홀 신청서의 '사용할 대기실'
const applyForm = { space: '아론홀', dates: [{ date: '', start: '', end: '' }], f: {}, paid: [], rooms: [], file: null, done: false, sending: false, err: '' };
const TIME_OPTS = Array.from({ length: (22 - 9) * 2 + 1 }, (_, i) => `${String(9 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const fv = k => esc(applyForm.f[k] || '');
// 날짜를 고르면 그날 이미 확정된 예약 시간을 보여 줌(대관 일정과 같은 공개 사본)
function applyDayHint(ds) {
  if (!ds) return '';
  if (isSunday(ds)) return '<span class="ap-hint warn">주일(일요일)은 대관하지 않습니다. 다른 날짜를 골라 주십시오.</span>';
  const list = state.sched.res[ds.slice(0, 7)];
  if (list === undefined) return '<span class="ap-hint">예약 현황 확인 중…</span>';
  if (!list) return '';
  const rs = list.filter(r => r.room === applyForm.space && r.date === ds).sort((a, b) => String(a.start).localeCompare(String(b.start)));
  const bd = schedBlocked(ds);
  if (bd) return `<span class="ap-hint warn">${bd.sunday ? '주일(일요일)은 대관하지 않습니다. 다른 날짜를 골라 주십시오.' : '이 날은 이용할 수 없습니다.'}</span>`;
  return rs.length ? `<span class="ap-hint">이미 예약된 시간: ${rs.map(r => `${esc(r.start)}–${esc(r.end)}`).join(', ')}</span>` : '<span class="ap-hint ok">이 날은 예약된 시간이 없습니다.</span>';
}
function applyDates() {
  return applyForm.dates.map((d, i) => `
      <div class="ap-date">
        <input type="date" data-ad="${i}|date" value="${esc(d.date)}" min="${todayStr()}" aria-label="날짜">
        <select data-ad="${i}|start" aria-label="시작 시간"><option value="">시작</option>${TIME_OPTS.map(o => `<option${o === d.start ? ' selected' : ''}>${o}</option>`).join('')}</select>
        <span class="ap-tilde">~</span>
        <select data-ad="${i}|end" aria-label="끝나는 시간"><option value="">종료</option>${TIME_OPTS.map(o => `<option${o === d.end ? ' selected' : ''}>${o}</option>`).join('')}</select>
        ${applyForm.dates.length > 1 ? `<button type="button" class="ap-x" data-ad-del="${i}" aria-label="이 날짜 빼기">✕</button>` : ''}
        <div class="ap-hint-row" data-ad-hint="${i}">${applyDayHint(d.date)}</div>
      </div>`).join('');
}
// ── 아이엠홀 이용 신청서(2026-12-16, 'IAM홀 이용 신청서 v1.0' 양식 14항목에 맞춤) ─────────────
// 입력은 applyForm.h(평평한 키), 저장은 venue_requests 문서의 hallForm 객체 하나(규칙의 필드 수 제한 60개 때문에 한 칸에 묶음)
// 기본 칸(단체·담당자·연락처·이메일·공연명·예상 관객·1순위 날짜)은 인트라넷 '대관 신청 관리'가 그대로 쓰도록 기존 필드에도 같이 넣음
const HALL_GENRES = ['클래식', '국악', '합창', '오케스트라', '실용음악', '재즈', '무용', '댄스', '기타'];
const HALL_SCHED_COLS = [['load', '반입'], ['stage', '무대설치'], ['sound', '음향세팅'], ['light', '조명세팅'], ['reh', '리허설'], ['show', '공연/철수']];
const HALL_CAST = [['conductor', '지휘자'], ['singer', '가수/성악가'], ['mc', '사회자'], ['player', '연주자(공연자)'], ['staff', '스태프'], ['etc', '기타(코러스)']];
const HALL_LIGHT = ['기본조명(세미나)', '공연조명', '특수조명'];
const HALL_VIDEO = ['빔프로젝터 사용', 'LED 사용', '노트북 연결'];
const HALL_PROMO = ['포스터', '현수막', 'SNS', '홈페이지', '보도자료', '언론홍보', '기타'];
const HALL_DOCS = ['공연 계획서 및 세부 프로그램 일정표', '사업자등록증 사본 (개인은 주민등록등본 또는 신분증 사본)', '출연진/단체 주요 활동 실적 및 소개서', '무대/음향/조명 관련 셋업 계획서 (해당 시)', '무대배치도', '카메라 워킹 리스트 (해당 시)', '통합송폼(song form) 리스트', '포스터(초안)', '대여악기 및 장비', '기타'];
const HALL_TT = [[120, '인력 집결 및 브리핑', '하우스 인력 출근, 관람 등급·촬영·지연입장 규정 교육'], [90, '로비 및 객석 점검', '로비·화장실 청결 및 안전시설 점검'], [60, '로비 개방', '관객 로비 입장, 물품보관소·MD 부스 운영'], [30, '객석 개방 (House Open)', '객석 문 개방, 관객 입장 유도, 객석 내 음료·촬영 통제']];
const HALL_STAFF = [['desk', '총괄 관리', '하우스 데스크', '하우스 전반 총괄, 아이엠홀 운영 담당자와의 소통, 비상 대응'], ['usher', '객석 안내원', 'B1층/B2층 객석 문', '수용인원 통제, 지연입장 안내'], ['md', '물품 및 MD', '로비 수하물/MD부스', '관객 물품 보관, 프로그램 북 및 굿즈 판매'], ['parking', '주차 및 동선', '주차장 / 로비 입구', '주차 할인 등록, 입구 동선 유도 및 질서 유지']];
const hallInit = () => ({ genre: [], fac: [], light: [], video: [], promo: [], docs: [], sched: [0, 1, 2].map(() => ({ date: '' })), prog: [0, 1, 2, 3, 4].map(() => ({})), staff_desk: '1' });
applyForm.h = hallInit(); applyForm.hfiles = [];
const hv = k => esc(applyForm.h[k] ?? '');
const hInp = (k, label, a = '') => `<label class="ap-f"><span>${label}</span><input data-hf="${k}" value="${hv(k)}" ${a}></label>`;
const hNum = (k, label, unit = '명', a = '') => `<label class="ap-f"><span>${label}</span><span class="ap-unit"><input data-hf="${k}" type="number" min="0" inputmode="numeric" value="${hv(k)}" ${a}><em>${unit}</em></span></label>`;
const hArea = (k, label, rows = 3, ph = '', a = '') => `<label class="ap-f"><span>${label}</span><textarea data-hf="${k}" rows="${rows}" placeholder="${esc(ph)}" ${a}>${hv(k)}</textarea></label>`;
const hChk = (g, opts, label, etcKey) => `<div class="ap-f">${label ? `<span>${label}</span>` : ''}<div class="ap-checks ${g === 'docs' ? 'wide' : 'sm'}">${opts.map(o => `<label class="ap-chk"><input type="checkbox" data-hc="${g}" value="${esc(o)}"${applyForm.h[g].includes(o) ? ' checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div>${etcKey ? `<input class="ap-etc" data-hf="${etcKey}" value="${hv(etcKey)}" placeholder="기타 내용">` : ''}</div>`;
const hRad = (k, label, opts = ['예', '아니오']) => `<div class="ap-f"><span>${label}</span><div class="ap-checks sm ap-yn">${opts.map(o => `<label class="ap-chk"><input type="radio" name="hr-${k}" data-hf="${k}" value="${esc(o)}"${applyForm.h[k] === o ? ' checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div></div>`;
const hSub = s => `<h4 class="ap-sub">${s}</h4>`;
const hmin = (t, d) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); if (!m) return ''; let x = (+m[1] * 60 + +m[2] - d + 1440) % 1440; return `${pad2(Math.floor(x / 60))}:${pad2(x % 60)}`; };
const hallCastTotal = () => HALL_CAST.reduce((a, [k]) => a + (parseInt(applyForm.h['cast_' + k], 10) || 0), 0);
function hallTimetable() {
  const h = applyForm.h, st = h.showStart;
  const rows = [...HALL_TT.map(([d, g, w]) => [`공연 시작 ${d >= 60 ? `${Math.floor(d / 60)}시간${d % 60 ? ' ' + (d % 60) + '분' : ''}` : d + '분'} 전`, hmin(st, d), g, w]),
    ['공연 시작 ~ 종료', st ? `${st}${h.showEnd ? ' ~ ' + h.showEnd : ''}` : '', '본 공연 및 지연 입장', '공연 진행 중 객석 감시, 지연 관객 지정 타임 유도'],
    ['인터미션 (해당 시)', h.interAt || '', '중간 휴식 관리', '객석 재입장 안내, 화장실 동선 유도, 객석 내 환기'],
    ['공연 종료 예상', h.showEnd || '', '퇴장 및 마무리', '관객 퇴장 유도, 분실물 확인, 로비 정돈 및 최종 미팅']];
  return `<table class="ap-tbl"><thead><tr><th>시간대</th><th>시간</th><th>구분</th><th>주요 운영 및 점검 업무</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r[0]}</td><td class="tm">${r[1] || '—'}</td><td>${r[2]}</td><td>${r[3]}</td></tr>`).join('')}</tbody></table>`;
}
function hallRows(row) {
  const h = applyForm.h, A = 'pages.rental.apply', std = applyStd('아이엠홀'), fac = applyPaid('아이엠홀');
  const content = String(h.content || '');
  return `
      ${row('1. 신청인(단체) 정보', 'Applicant', `
        <div class="ap-grid">
          <label class="ap-f"><span>단체명 <i>*</i></span><input data-af="org" value="${fv('org')}" autocomplete="organization"></label>
          ${hInp('rep', '대표자')}
          ${hInp('bizNo', '사업자등록번호', 'placeholder="000-00-00000" inputmode="numeric"')}
          <label class="ap-f"><span>담당자 <i>*</i></span><input data-af="mgr" value="${fv('mgr')}" autocomplete="name"></label>
          <label class="ap-f"><span>이메일</span><input data-af="email" type="email" value="${fv('email')}" placeholder="example@email.com" autocomplete="email"></label>
          <label class="ap-f"><span>연락처 <i>*</i></span><input data-af="tel" value="${fv('tel')}" placeholder="010-0000-0000" inputmode="tel" autocomplete="tel"></label>
          ${hInp('homepage', '홈페이지', 'placeholder="https://"')}
          ${hInp('sns', 'SNS', 'placeholder="인스타그램·유튜브 등"')}
        </div>
        ${hInp('addr', '주소', 'autocomplete="street-address"')}`)}
      ${row('2. 공연 기본 정보', 'Performance', `
        <div class="ap-grid">
          <label class="ap-f"><span>공연명 <i>*</i></span><input data-af="name" value="${fv('name')}"></label>
          ${hInp('subtitle', '공연 부제')}
        </div>
        ${hChk('genre', HALL_GENRES, '공연 장르', 'genreEtc')}
        ${hArea('goal', '공연 목적', 2)}
        <label class="ap-f"><span>공연 내용 <em>500자 내외</em></span><textarea data-hf="content" rows="6" maxlength="1000">${hv('content')}</textarea><small class="ap-count" data-hcount>${content.length}자</small></label>
        <div class="ap-grid">
          ${hInp('target', '공연 대상', 'placeholder="예: 일반 성인, 가족"')}
          <label class="ap-f"><span>예상 관객 수</span><span class="ap-unit"><input data-af="ppl" type="number" min="0" inputmode="numeric" value="${fv('ppl')}"><em>명</em></span></label>
          ${hNum('runs', '공연 횟수', '회')}
          <div class="ap-f"><span>공연 시간</span><span class="ap-unit2"><em>총</em><input data-hf="runMin" type="number" min="0" inputmode="numeric" value="${hv('runMin')}"><em>분 (인터미션</em><input data-hf="interMin" type="number" min="0" inputmode="numeric" value="${hv('interMin')}"><em>분 포함)</em></span></div>
        </div>
        ${hRad('rating', '공연 등급', ['전체관람가', '기타'])}
        <input class="ap-etc" data-hf="ratingEtc" value="${hv('ratingEtc')}" placeholder="기타 등급 (예: 8세 이상)">`)}
      ${row('3. 희망 이용 일정', 'Schedule', `
        <p class="ap-note top">희망하시는 상세 일정을 정확히 기재해 주시기 바랍니다. 시간은 ‘09:00~10:00’처럼 적어 주십시오. 주일(일요일)은 대관하지 않습니다.</p>
        ${h.sched.map((s, i) => `
        <div class="ap-pri">
          <div class="ap-pri-h"><b>${i + 1}순위</b>${i === 0 ? ' <i>*</i>' : ''}</div>
          <label class="ap-f"><span>날짜</span><input type="date" data-hs="${i}|date" value="${esc(s.date || '')}" min="${todayStr()}"></label>
          <div class="ap-pri-g">${HALL_SCHED_COLS.map(([k, l]) => `<label class="ap-f"><span>${l}</span><input data-hs="${i}|${k}" value="${esc(s[k] || '')}" placeholder="00:00~00:00"></label>`).join('')}</div>
          <div class="ap-hint-row" data-hs-hint="${i}">${applyDayHint(s.date)}</div>
        </div>`).join('')}`)}
      ${row('4. 공연 프로그램', 'Program', `
        <div class="ap-prog">
          <div class="ap-prog-h"><span>순서</span><span>곡명 (프로그램)</span><span>연주자 (출연진)</span><span>소요 시간</span><span></span></div>
          ${h.prog.map((p, i) => `<div class="ap-prog-r"><b>${i + 1}</b><input data-hp="${i}|t" value="${esc(p.t || '')}" placeholder="곡명 (프로그램)" aria-label="${i + 1}번 곡명"><input data-hp="${i}|p" value="${esc(p.p || '')}" placeholder="연주자 (출연진)" aria-label="${i + 1}번 연주자"><input data-hp="${i}|d" value="${esc(p.d || '')}" placeholder="예: 5분" aria-label="${i + 1}번 소요 시간">${h.prog.length > 1 ? `<button type="button" class="ap-x" data-hp-del="${i}" aria-label="이 줄 빼기">✕</button>` : '<span></span>'}</div>`).join('')}
        </div>
        <button type="button" class="ap-add" data-hp-add>+ 줄 추가</button>
        <div class="ap-grid" style="margin-top:18px">${hInp('progTotal', '총 공연 시간', 'placeholder="예: 100분"')}</div>`)}
      ${row('5. 출연진', 'Cast', `
        <div class="ap-cast">${HALL_CAST.map(([k, l]) => hNum('cast_' + k, l)).join('')}
          <div class="ap-f"><span>총인원</span><b class="ap-total" data-hsum>${hallCastTotal()}명</b></div></div>`)}
      ${row('6. 시설 및 서비스 이용 신청', 'Facilities', `
        ${state.editing ? applyServicesEdit() : `${std.length ? `<div class="ap-f"><span>기본 제공 장비</span><div class="ap-tags">${std.map(e => `<span>${esc(e)}</span>`).join('')}</div></div>` : ''}
        ${hChk('fac', [...fac, '기타'], '이용할 시설·서비스', 'facEtc')}`}`)}
      ${row('7. 기술 요구사항', 'Technical', `
        ${hSub('무대')}
        <div class="ap-grid">${hRad('stagePlan', '무대배치도 첨부')}${hRad('stageBoard', '무대판 설치')}</div>
        <div class="ap-grid">${hInp('stageSpecial', '특별 무대장치')}${hInp('stageGear', '반입 장비')}</div>
        ${hSub('음향')}
        <div class="ap-cast">${hNum('micWired', '마이크 유선', '대')}${hNum('micWireless', '마이크 무선', '대')}${hNum('diBox', 'DI Box', '개')}${hNum('monitor', '모니터 스피커', '대')}${hNum('inear', '무선 인이어 모니터', '대')}</div>
        ${hInp('soundEtc', '기타 음향 요청')}
        ${hSub('조명')}
        ${hChk('light', HALL_LIGHT, '조명 구분')}
        ${hInp('lightEtc', '기타 조명 요청사항')}
        ${hSub('영상')}
        ${hChk('video', HALL_VIDEO, '영상 장비')}
        <div class="ap-grid">${hNum('cameras', '카메라 추가 (최대 8대)', '대', 'max="8"')}${hRad('recording', '녹화 서비스')}</div>
        ${hSub('사진')}
        <div class="ap-grid three">${hRad('photo', '사진 촬영')}${hRad('photoEdit', '사진 보정')}${hRad('faceEdit', '인물 보정')}</div>`)}
      ${row('8. 운영 및 홍보 계획', 'Operation', `
        <div class="ap-grid">${hNum('invited', '초청 인원')}${hRad('vip', 'VIP 여부', ['있음', '없음'])}</div>
        ${hChk('promo', HALL_PROMO, '홍보 계획', 'promoEtc')}
        <div class="ap-grid">${hNum('entryMin', '입장 시작 (공연 몇 분 전)', '분 전')}</div>`)}
      ${row('9. 당일 하우스 운영 타임테이블', 'Timetable', `
        <p class="ap-note top">공연 시작 시각을 넣으면 아래 시간이 자동으로 계산됩니다.</p>
        <div class="ap-grid three">
          <label class="ap-f"><span>공연 시작</span><input type="time" data-hf="showStart" value="${hv('showStart')}"></label>
          <label class="ap-f"><span>인터미션 (해당 시)</span><input type="time" data-hf="interAt" value="${hv('interAt')}"></label>
          <label class="ap-f"><span>공연 종료 예상</span><input type="time" data-hf="showEnd" value="${hv('showEnd')}"></label>
        </div>
        <div class="ap-tbl-wrap" data-htt>${hallTimetable()}</div>`)}
      ${row('10. 하우스 인력 배치 및 역할 분담', 'House Staff', `
        <table class="ap-tbl"><thead><tr><th>구분</th><th>배치 영역</th><th>배치 인원</th><th>주요 담당 업무</th></tr></thead><tbody>
          ${HALL_STAFF.map(([k, g, a, w]) => `<tr><td>${g}</td><td>${a}</td><td><span class="ap-unit sm"><input data-hf="staff_${k}" type="number" min="0" inputmode="numeric" value="${hv('staff_' + k)}" aria-label="${g} 인원"><em>명</em></span></td><td>${w}</td></tr>`).join('')}
        </tbody></table>`)}
      ${row('11. 안전관리 계획', 'Safety', `
        <div class="ap-grid">${hInp('safetyLead', '안전관리 책임자')}${hInp('emergencyTel', '비상 연락망', 'inputmode="tel"')}</div>
        ${hArea('emergencyPlan', '응급 상황 계획', 2)}
        ${hArea('firePlan', '화재 예방 계획', 2)}
        ${hRad('gearCheck', '반입 장비 안전 점검 여부', ['완료', '예정', '해당 없음'])}`)}
      ${row('12. 첨부 서류', 'Documents', `
        <p class="ap-note top">함께 보내실 서류에 표시하고 파일을 올려 주십시오. 파일이 크거나 준비 중이면 이메일(<a href="mailto:iamspace@suwoncca.org">iamspace@suwoncca.org</a>)로 보내 주셔도 됩니다.</p>
        ${hChk('docs', HALL_DOCS, '', '')}
        <div class="ap-grid">${hInp('docsGear', '대여악기 및 장비 (내용)')}${hInp('docsEtc', '기타 서류 (내용)')}</div>
        <label class="ap-file"><input type="file" data-hfile multiple><span class="ap-file-btn">파일 선택</span><span class="ap-file-name" data-hfile-name>${applyForm.hfiles.length ? esc(applyForm.hfiles.map(f => f.name).join(', ')) : '여러 개 선택 가능 · 파일당 20MB 이하'}</span></label>`)}
      ${row('13. 추가 요청사항', 'Requests', `
        <div class="ap-grid">${hRad('taxInvoice', '세금계산서 발행', ['발행', '미발행'])}${hNum('parkingCars', '예상 주차 수', '대')}</div>
        <label class="ap-f"><span>기타 요청사항</span><textarea data-af="etc" rows="3">${fv('etc')}</textarea></label>`)}
      ${row('14. 신청인 확인', 'Confirm', `
        <p class="ap-pledge">본 신청인은 공연장 이용 규정 및 제반 수칙을 준수할 것을 서약하며,<br>제출된 신청서 및 첨부 서류의 기재 사항이 사실과 다름없음을 확인하고 이용을 신청합니다.</p>
        <div class="ap-grid">
          <div class="ap-f"><span>신청일</span><b class="ap-total">${todayStr().replace(/-/g, '. ')}.</b></div>
          ${hInp('signer', '신청인(단체명) 서명 — 성함을 적어 주십시오 <i>*</i>')}
        </div>
        <label class="ap-chk ap-agree"><input type="checkbox" data-hf-agree${h.agree ? ' checked' : ''}><span>개인정보 수집 및 이용에 동의합니다. <i>*</i><small>아이엠홀 이용 신청 및 운영을 위하여 직접 기재하신 항목만 수집되며, 연락 등을 위해 개인정보가 이용됩니다.</small></span></label>`)}`;
}
// 저장용으로 아이엠홀 신청서 정리(빈 값은 뺌)
function hallPayload() {
  const h = applyForm.h, o = {};
  for (const [k, v] of Object.entries(h)) {
    if (Array.isArray(v)) { if (k === 'sched') o.sched = v.map(s => Object.fromEntries(Object.entries(s).filter(([, x]) => String(x || '').trim()))).filter(s => Object.keys(s).length); else if (k === 'prog') o.prog = v.filter(p => p.t || p.p || p.d); else if (v.length) o[k] = v; }
    else if (typeof v === 'boolean') o[k] = v;
    else if (String(v ?? '').trim()) o[k] = String(v).trim();
  }
  o.castTotal = hallCastTotal();
  o.timetable = HALL_TT.map(([d, g]) => ({ g, t: hmin(h.showStart, d) }));
  o.version = 'IAM홀 이용 신청서 v1.0';
  return o;
}
function applyPanel() {
  const A = 'pages.rental.apply', V = { std: applyStd(applyForm.space), paid: applyPaid(applyForm.space) };
  // 홀마다 따로 쓰는 안내 문구(아이엠홀은 예전 hallNote 그대로)
  const noteKey = applyForm.space === '아이엠홀' ? `${A}.hallNote` : `${A}.note.${APPLY_KEY[applyForm.space]}`;
  if (applyForm.done && !state.editing) return `
<section class="g-sec" data-sec="page"><div class="wrap narrow">
  <div class="ap-done rv in">
    <span class="ap-check" aria-hidden="true">✓</span>
    ${t(`${A}.doneTitle`, 'h2')}
    ${m(`${A}.doneText`)}
    <div class="btns center"><a href="./" class="btn line">홈으로</a>${applyForm.space === '아이엠홀' ? '<a href="./?page=rental&amp;tab=hall" class="btn"><span class="dot"></span>아이엠홀 대관 안내 <span aria-hidden="true">→</span></a>' : `<a href="./?page=schedule&amp;tab=${applyForm.space === '샤론홀' ? 'sharon' : 'aaron'}" class="btn"><span class="dot"></span>대관 일정 보기 <span aria-hidden="true">→</span></a>`}</div>
  </div>
</div></section>`;
  const row = (title, en, body) => `<div class="kv rv"><div class="kv-h"><span class="kv-en">${en}</span><h3>${title}</h3></div><div>${body}</div></div>`;
  return `
<section class="g-sec ap" data-sec="page">
  <div class="wrap narrow">
    ${secHd(`${A}.en`, 'Application', `${A}.title`, '', 'sm')}
    ${rich(`${A}.intro`, 'p', 'ap-intro rv')}
    <form class="ap-form" novalidate>
      ${row('공간 선택', 'Space', `
        ${APPLY_GROUPS.map(([g, list]) => `<div class="ap-sgroup"><span class="ap-sg-t">${g}</span><div class="ap-spaces">${list.map(s => `<button type="button" class="ap-space" data-ap-space="${s}" aria-pressed="${s === applyForm.space}"><b>${s}</b>${c(`${A}.sub.${APPLY_KEY[s]}`) ? `<span>${esc(c(`${A}.sub.${APPLY_KEY[s]}`))}</span>` : ''}</button>`).join('')}</div></div>`).join('')}
        ${state.editing ? `<div class="ap-ebox ap-hallsel"><p class="ap-ehint">편집할 신청서를 위 버튼으로 고르세요 — 지금은 <b>${applyForm.space}</b> 신청서입니다. 아래 내용과 장비·서비스는 홀마다 따로 저장됩니다.</p>
          <div class="ap-f"><span>버튼 아래 작은 글씨</span>${t(`${A}.sub.${APPLY_KEY[applyForm.space]}`, 'p', 'ap-elist')}</div>
          <div class="ap-f"><span>안내 문구 <em>비우면 방문자에게 안 보임</em></span>${m(noteKey, 'p', 'ap-note')}</div></div>` : c(noteKey) ? m(noteKey, 'p', 'ap-note') : ''}`)}
      ${applyForm.space === '아이엠홀' ? hallRows(row) : `
      ${row('신청 단체 정보', 'Applicant', `
        <div class="ap-grid">
          <label class="ap-f"><span>단체·기관명 <i>*</i></span><input data-af="org" value="${fv('org')}" autocomplete="organization"></label>
          <label class="ap-f"><span>담당자 이름 <i>*</i></span><input data-af="mgr" value="${fv('mgr')}" placeholder="홍길동" autocomplete="name"></label>
          <label class="ap-f"><span>연락처 <i>*</i></span><input data-af="tel" value="${fv('tel')}" placeholder="010-0000-0000" inputmode="tel" autocomplete="tel"></label>
          <label class="ap-f"><span>이메일 <i>*</i></span><input data-af="email" type="email" value="${fv('email')}" placeholder="example@email.com" autocomplete="email"></label>
        </div>`)}
      ${row('행사 정보', 'Event', `
        <div class="ap-grid">
          <label class="ap-f"><span>행사명 <i>*</i></span><input data-af="name" value="${fv('name')}" placeholder="예: 세미나"></label>
          <label class="ap-f"><span>${applyForm.space === '아이엠홀' ? '예상 관객 수' : '예상 인원'} <i>*</i></span><input data-af="ppl" type="number" min="1" value="${fv('ppl')}" placeholder="0" inputmode="numeric"></label>
        </div>
        ${applyForm.space === '아이엠홀' ? `
        <div class="ap-grid">
          <label class="ap-f"><span>행사 형태</span><input data-af="showType" value="${fv('showType')}" placeholder="예: 공연(뮤지컬), 예배·집회, 강연"></label>
          <label class="ap-f"><span>리허설 일시</span><input data-af="rehearsal" value="${fv('rehearsal')}" placeholder="예: 행사 당일 13:00~16:00"></label>
        </div>
        <div class="ap-f"><span>사용할 대기실</span><div class="ap-checks">${HALL_ROOMS.map(r => `<label class="ap-chk"><input type="checkbox" data-ap-room value="${esc(r)}"${applyForm.rooms.includes(r) ? ' checked' : ''}><span>${esc(r)}</span></label>`).join('')}</div></div>` : ''}
        <div class="ap-f"><span>날짜 / 시간 <i>*</i></span><div class="ap-dates">${applyDates()}</div>
          <button type="button" class="ap-add" data-ad-add>+ 날짜 추가</button></div>
        <label class="ap-f"><span>행사 내용 / 목적 <i>*</i></span><textarea data-af="purpose" rows="4" placeholder="행사 목적, 프로그램 등">${fv('purpose')}</textarea></label>`)}
      ${row('장비·서비스', 'Services', state.editing ? applyServicesEdit() + `
        <label class="ap-f"><span>기타 요청사항</span><textarea data-af="etc" rows="3" placeholder="추가 요청사항">${fv('etc')}</textarea></label>` : `
        <div class="ap-f"><span>기본 제공 장비</span><div class="ap-tags">${V.std.map(e => `<span>${esc(e)}</span>`).join('')}</div></div>
        <div class="ap-f"><span>추가 서비스 <em>유료 · 사전 협의 필요</em></span><div class="ap-checks">${V.paid.map(e => `<label class="ap-chk"><input type="checkbox" data-ap-paid value="${esc(e)}"${applyForm.paid.includes(e) ? ' checked' : ''}><span>${esc(e)}</span></label>`).join('')}</div></div>
        <label class="ap-f"><span>기타 요청사항</span><textarea data-af="etc" rows="3" placeholder="추가 요청사항">${fv('etc')}</textarea></label>`)}
      ${row('큐시트', 'Cue Sheet', `
        <label class="ap-file"><input type="file" data-ap-file><span class="ap-file-btn">파일 선택</span><span class="ap-file-name">${applyForm.file ? esc(applyForm.file.name) : '선택 사항 · 방송·음향·진행 순서표 등'}</span></label>`)}
`}
      <p class="ap-err" role="alert"${applyForm.err ? '' : ' hidden'}>${esc(applyForm.err)}</p>
      <div class="btns center"><button type="submit" class="btn ap-submit"${applyForm.sending ? ' disabled' : ''}><span class="dot"></span>${applyForm.sending ? '제출 중…' : '신청서 제출하기'} <span aria-hidden="true">→</span></button></div>
    </form>
  </div>
</section>`;
}
// 편집 모드: 세 홀의 장비·서비스 목록을 한꺼번에 보여 주고 고치게 함(한 줄에 하나씩)
function applyServicesEdit() {
  const P = 'pages.rental.apply', plain = p => `<p class="ap-elist" data-k="${p}" data-ml="1">${ml(c(p))}</p>`;
  return [applyForm.space].map(sp => {
    const k = APPLY_KEY[sp];
    const std = plain(`${P}.std.${k}`);
    return `<div class="ap-ebox"><b>${sp}</b>
      <div class="ap-f"><span>기본 제공 장비 <em>한 줄에 하나씩</em></span>${std}</div>
      <div class="ap-f"><span>추가 서비스 <em>유료 · 한 줄에 하나씩</em></span>${plain(`${P}.paid.${k}`)}</div></div>`;
  }).join('');
}
function redrawApply() {
  const panel = document.querySelector('.tab-panel[data-panel="apply"]');
  if (!panel) return;
  panel.innerHTML = applyPanel();
  panel.querySelectorAll('.rv').forEach(el => el.classList.add('in'));
  bindApply();
}
async function applyLoadHints() {
  const months = [...new Set(applyForm.dates.map(d => d.date && d.date.slice(0, 7)).filter(Boolean))];
  await Promise.all(months.map(loadSchedMonth));
  applyForm.dates.forEach((d, i) => { const el = document.querySelector(`[data-ad-hint="${i}"]`); if (el) el.innerHTML = applyDayHint(d.date); });
}
// 아이엠홀 신청서의 추가 항목 — 따로 저장하고, 인트라넷 '대관 신청 관리'(venue.html)에서도 보이도록 기타 요청사항 앞에도 적어 둠
function hallApplyFields(f) {
  const showType = String(f.showType || '').trim(), rehearsal = String(f.rehearsal || '').trim();
  const roomsUsed = applyForm.rooms.filter(r => HALL_ROOMS.includes(r)).join(', ');
  const lines = [showType && `행사 형태: ${showType}`, rehearsal && `리허설: ${rehearsal}`, roomsUsed && `대기실: ${roomsUsed}`].filter(Boolean);
  const etc = String(f.etc || '').trim();
  return { showType, rehearsal, roomsUsed, etcRequest: [lines.length ? `[아이엠홀] ${lines.join(' / ')}` : '', etc].filter(Boolean).join('\n') };
}
// 아이엠홀 이용 신청서 제출(양식 14항목) — 기본 칸은 기존 필드에도 넣어 인트라넷 목록·알림·예약 등록이 그대로 동작
async function submitHallApply() {
  const f = applyForm.f, h = applyForm.h;
  const fail = (msg, sel) => { applyForm.err = msg; redrawApply(); (document.querySelector(sel || '.ap-err'))?.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  const need = [['org', '단체명을'], ['mgr', '담당자를'], ['tel', '연락처를'], ['name', '공연명을']].find(([k]) => !String(f[k] || '').trim());
  if (need) return fail(`${need[1]} 입력해 주십시오.`);
  const first = h.sched[0];
  if (!first.date) return fail('3. 희망 이용 일정의 1순위 날짜를 골라 주십시오.');
  const sun = h.sched.find(x => x.date && isSunday(x.date));
  if (sun) return fail(`${sun.date}은 주일(일요일)이라 대관하지 않습니다. 다른 날짜를 골라 주십시오.`);
  if (!String(h.signer || '').trim()) return fail('14. 신청인 확인에 서명(성함)을 적어 주십시오.');
  if (!h.agree) return fail('개인정보 수집 및 이용에 동의해 주셔야 신청할 수 있습니다.');
  const big = applyForm.hfiles.find(x => x.size > 20 * 1024 * 1024);
  if (big) return fail(`${big.name} 파일이 20MB를 넘습니다. 이메일(iamspace@suwoncca.org)로 보내 주십시오.`);
  // 1순위 시간 칸들에서 가장 이른·늦은 시각을 예약 시간으로(인트라넷 '예약으로 등록'에 쓰임)
  const times = HALL_SCHED_COLS.flatMap(([k]) => String(first[k] || '').match(/\d{1,2}:\d{2}/g) || []).map(x => x.padStart(5, '0')).sort();
  const hallForm = hallPayload();
  const summary = [
    `[아이엠홀 이용 신청서] 자세한 내용은 '인쇄·PDF'로 확인`,
    h.sched.slice(1).filter(x => x.date).map((x, i) => `${i + 2}순위 ${x.date}`).join(' / '),
    hallForm.fac?.length ? `시설·서비스: ${hallForm.fac.join(', ')}${h.facEtc ? `(${h.facEtc})` : ''}` : '',
  ].filter(Boolean).join('\n');
  const data = {
    space: '아이엠홀', spaces: ['아이엠홀'],
    orgName: f.org.trim(), managerName: f.mgr.trim(), tel: f.tel.trim(), email: String(f.email || '').trim(),
    eventName: String(f.name || '').trim(),
    headcount: parseInt(f.ppl, 10) || 0,
    eventDate: first.date, eventDateEnd: '', dates: [{ date: first.date, timeStart: times[0] || '', timeEnd: times[times.length - 1] || '' }],
    timeStart: times[0] || '', timeEnd: times[times.length - 1] || '',
    dateIn: '', nights: 0, rooms: [],
    purpose: [h.goal, h.content].map(x => String(x || '').trim()).filter(Boolean).join('\n\n'),
    paidServices: hallForm.fac || [],
    etcRequest: [summary, String(f.etc || '').trim()].filter(Boolean).join('\n'),
    showType: (hallForm.genre || []).join(', '), audienceCount: parseInt(f.ppl, 10) || 0,
    hallForm,
    status: '접수', source: 'homepage', createdAt: serverTimestamp(),
  };
  applyForm.err = ''; applyForm.sending = true; redrawApply();
  try {
    if (applyForm.hfiles.length) {
      const files = [];
      try {
        const st = await storageApi();
        for (const file of applyForm.hfiles) {
          const safe = file.name.replace(/[^\w.\-가-힣 ]/g, '_');
          const r = st.ref(st.storage, `venue_requests/hall_${Date.now()}_${safe}`);
          await st.uploadBytes(r, file);
          files.push({ name: file.name, url: await st.getDownloadURL(r) });
        }
      } catch (e) { console.error('첨부 업로드 실패(신청서는 그대로 제출):', e); data.hallForm.uploadFailed = true; }
      if (files.length) { data.hallForm.files = files; data.cueSheetUrl = files[0].url; data.cueSheetName = files.length > 1 ? `${files[0].name} 외 ${files.length - 1}개` : files[0].name; }
    }
    await addDoc(collection(db, 'venue_requests'), data);
    applyForm.done = true;
  } catch (e) {
    console.error(e);
    applyForm.err = '제출하지 못했습니다. 잠시 후 다시 시도하거나 전화로 문의해 주십시오.';
  }
  applyForm.sending = false; redrawApply();
  document.querySelector('.tab-panel[data-panel="apply"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
async function submitApply() {
  if (applyForm.space === '아이엠홀') return submitHallApply();
  const f = applyForm.f, V = { paid: applyPaid(applyForm.space) };
  // 아론홀·샤론홀은 장비·서비스(유료)·기타 요청·큐시트를 빼고 모두 필수(2026-12-16)
  const fail = msg => { applyForm.err = msg; redrawApply(); document.querySelector('.ap-err')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  const need = [['org', '단체·기관명을'], ['mgr', '담당자 이름을'], ['tel', '연락처를'], ['email', '이메일을'], ['name', '행사명을'], ['ppl', '예상 인원을'], ['purpose', '행사 내용 / 목적을']].find(([k]) => !String(f[k] || '').trim());
  if (need) return fail(`${need[1]} 입력해 주십시오.`);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(f.email).trim())) return fail('이메일 주소를 다시 확인해 주십시오.');
  if (!(parseInt(f.ppl, 10) > 0)) return fail('예상 인원을 1명 이상으로 입력해 주십시오.');
  if (applyForm.dates.some(d => !d.date)) return fail('날짜를 골라 주십시오. (쓰지 않는 날짜 칸은 ✕로 빼 주십시오.)');
  if (applyForm.dates.some(d => !d.start || !d.end)) return fail('날짜마다 시작·종료 시간을 골라 주십시오.');
  const dates = applyForm.dates.filter(d => d.date).map(d => ({ date: d.date, timeStart: d.start || '', timeEnd: d.end || '' }));
  if (!dates.length) return fail('날짜를 하나 이상 골라 주십시오.');
  const sun = dates.find(d => isSunday(d.date));
  if (sun) { applyForm.err = `${sun.date}은 주일(일요일)이라 대관하지 않습니다. 다른 날짜를 골라 주십시오.`; redrawApply(); return; }
  const bad = dates.find(d => d.timeStart && d.timeEnd && d.timeEnd <= d.timeStart);
  if (bad) { applyForm.err = `${bad.date}의 끝나는 시간이 시작 시간보다 늦어야 합니다.`; redrawApply(); return; }
  const data = {
    space: applyForm.space,
    orgName: f.org.trim(), managerName: f.mgr.trim(), tel: f.tel.trim(), email: String(f.email || '').trim(),
    eventName: String(f.name || '').trim(),
    headcount: parseInt(f.ppl, 10) || 0,
    eventDate: dates[0].date, eventDateEnd: dates.length > 1 ? dates[dates.length - 1].date : '', dates,
    timeStart: dates[0].timeStart, timeEnd: dates[0].timeEnd,
    dateIn: '', nights: 0, rooms: [],
    purpose: String(f.purpose || '').trim(),
    paidServices: applyForm.paid.filter(p => V.paid.includes(p)),
    etcRequest: String(f.etc || '').trim(),
    ...(applyForm.space === '아이엠홀' ? hallApplyFields(f) : {}),
    status: '접수', source: 'homepage', createdAt: serverTimestamp(),
  };
  applyForm.err = ''; applyForm.sending = true; redrawApply();
  try {
    if (applyForm.file) {
      try {
        const st = await storageApi();
        const safe = applyForm.file.name.replace(/[^\w.\-가-힣 ]/g, '_');
        const r = st.ref(st.storage, `venue_requests/cuesheet_${Date.now()}_${safe}`);
        await st.uploadBytes(r, applyForm.file);
        data.cueSheetUrl = await st.getDownloadURL(r);
        data.cueSheetName = applyForm.file.name;
      } catch (e) { console.error('큐시트 업로드 실패(신청서는 그대로 제출):', e); }
    }
    await addDoc(collection(db, 'venue_requests'), data);
    applyForm.done = true;
  } catch (e) {
    console.error(e);
    applyForm.err = '제출하지 못했습니다. 잠시 후 다시 시도하거나 전화로 문의해 주십시오.';
  }
  applyForm.sending = false; redrawApply();
  document.querySelector('.tab-panel[data-panel="apply"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
// 신청서 입력 연결(다시 그릴 때마다 새로 붙임) — 편집 모드에서는 글자 편집과 섞이지 않게 입력만 막음
function bindApply() {
  const form = document.querySelector('.ap-form');
  if (!form) return;
  if (state.editing) {
    form.querySelectorAll('input,select,textarea,button').forEach(el => { if (!el.closest('[data-k]') && !el.hasAttribute('data-ap-space')) el.disabled = true; });
    // 편집 모드: 공간 버튼으로 홀별 신청서를 바꿔 가며 편집(다시 그리면 편집 기능도 다시 붙음)
    form.querySelectorAll('[data-ap-space]').forEach(b => b.addEventListener('click', e => { if (e.target.closest('[data-k]')) return; applyForm.space = b.dataset.apSpace; render(); }));
    return;
  }
  form.addEventListener('submit', e => { e.preventDefault(); submitApply(); });
  form.querySelectorAll('[data-af]').forEach(el => el.addEventListener('input', () => {
    if (el.dataset.af === 'tel') { const v = el.value.replace(/\D/g, '').slice(0, 11); el.value = v.length <= 3 ? v : v.length <= 7 ? `${v.slice(0, 3)}-${v.slice(3)}` : `${v.slice(0, 3)}-${v.slice(3, v.length === 10 ? 6 : 7)}-${v.slice(v.length === 10 ? 6 : 7)}`; }
    applyForm.f[el.dataset.af] = el.value;
  }));
  form.querySelectorAll('[data-ap-space]').forEach(b => b.addEventListener('click', () => { applyForm.space = b.dataset.apSpace; applyForm.paid = []; applyForm.rooms = []; redrawApply(); applyLoadHints(); }));
  form.querySelectorAll('[data-ap-room]').forEach(c => c.addEventListener('change', () => { applyForm.rooms = [...form.querySelectorAll('[data-ap-room]:checked')].map(x => x.value); }));
  form.querySelectorAll('[data-ap-paid]').forEach(c => c.addEventListener('change', () => { applyForm.paid = [...form.querySelectorAll('[data-ap-paid]:checked')].map(x => x.value); }));
  form.querySelectorAll('[data-ad]').forEach(el => el.addEventListener('change', () => {
    const [i, key] = el.dataset.ad.split('|'); applyForm.dates[i][key] = el.value;
    if (key === 'date') applyLoadHints();
  }));
  form.querySelectorAll('[data-ad-del]').forEach(b => b.addEventListener('click', () => { applyForm.dates.splice(Number(b.dataset.adDel), 1); redrawApply(); applyLoadHints(); }));
  form.querySelector('[data-ad-add]')?.addEventListener('click', () => {
    const last = applyForm.dates[applyForm.dates.length - 1];
    let next = '';
    if (last?.date) { const d = new Date(last.date + 'T00:00:00'); d.setDate(d.getDate() + 1); next = ymd(d); }
    applyForm.dates.push({ date: next, start: last?.start || '', end: last?.end || '' });
    redrawApply(); applyLoadHints();
  });
  bindHall(form);
  form.querySelector('[data-ap-file]')?.addEventListener('change', e => { applyForm.file = e.target.files[0] || null; form.querySelector('.ap-file-name').textContent = applyForm.file ? applyForm.file.name : '선택 사항 · 방송·음향·진행 순서표 등'; });
}

// 아이엠홀 이용 신청서 입력 연결 — 다시 그리지 않고 바뀐 곳(총인원·타임테이블·글자 수)만 고침(입력 중 포커스 유지)
function bindHall(form) {
  const h = applyForm.h;
  form.querySelectorAll('[data-hf]').forEach(el => el.addEventListener(el.type === 'radio' ? 'change' : 'input', () => {
    const k = el.dataset.hf;
    if (el.type === 'radio') { if (el.checked) h[k] = el.value; } else h[k] = el.value;
    if (k.startsWith('cast_')) { const t = form.querySelector('[data-hsum]'); if (t) t.textContent = hallCastTotal() + '명'; }
    if (k === 'showStart' || k === 'showEnd' || k === 'interAt') { const t = form.querySelector('[data-htt]'); if (t) t.innerHTML = hallTimetable(); }
    if (k === 'content') { const t = form.querySelector('[data-hcount]'); if (t) t.textContent = `${el.value.length}자${el.value.length > 500 ? ' · 500자 내외로 줄여 주시면 좋습니다' : ''}`; }
  }));
  form.querySelector('[data-hf-agree]')?.addEventListener('change', e => { h.agree = e.target.checked; });
  form.querySelectorAll('[data-hc]').forEach(c => c.addEventListener('change', () => { h[c.dataset.hc] = [...form.querySelectorAll(`[data-hc="${c.dataset.hc}"]:checked`)].map(x => x.value); }));
  form.querySelectorAll('[data-hs]').forEach(el => el.addEventListener(el.type === 'date' ? 'change' : 'input', async () => {
    const [i, k] = el.dataset.hs.split('|'); h.sched[i][k] = el.value;
    if (k === 'date' && el.value) { await loadSchedMonth(el.value.slice(0, 7)); const t = form.querySelector(`[data-hs-hint="${i}"]`); if (t) t.innerHTML = applyDayHint(el.value); }
  }));
  form.querySelectorAll('[data-hp]').forEach(el => el.addEventListener('input', () => { const [i, k] = el.dataset.hp.split('|'); h.prog[i][k] = el.value; }));
  form.querySelectorAll('[data-hp-del]').forEach(b => b.addEventListener('click', () => { h.prog.splice(Number(b.dataset.hpDel), 1); redrawApply(); }));
  form.querySelector('[data-hp-add]')?.addEventListener('click', () => { h.prog.push({}); redrawApply(); });
  form.querySelector('[data-hfile]')?.addEventListener('change', e => {
    applyForm.hfiles = [...e.target.files];
    const t = form.querySelector('[data-hfile-name]'); if (t) t.textContent = applyForm.hfiles.length ? applyForm.hfiles.map(f => f.name).join(', ') : '여러 개 선택 가능 · 파일당 20MB 이하';
  });
}

// 대관 안내 탭(아이엠홀·아론홀·샤론홀) 순서(2026-11-03): 사진(여러 장) → 시설 안내(Facilities)·이용 안내(Guidelines) → 대관 절차·대관료(Process & Fees) → 대관 일정 달력(아론홀·샤론홀만) → 문의(작게) → 규약
// 아이엠홀 사진은 아이엠홀 페이지와 같은 묶음(pages.hall.imgs — 어느 쪽에서 고쳐도 같이 바뀜), 아론홀·샤론홀은 pages.rental.<id>Imgs(비어 있으면 그 홀 페이지 대표 사진 → 그것도 없으면 방문자 화면에 공간 관리(spaces) 사진 최대 8장)
// 아론홀·샤론홀의 절차·문의·규약은 예전 '세미나실' 데이터(pages.rental.seminar.*)를 같이 씀, 대관료는 그 홀 카드만
function rentPhotos(k) {
  const ps = k === 'hall'
    ? photoSet('pages.hall.imgs', '', { fixed: true, ph: 'radial-gradient(ellipse 60% 70% at 50% 35%,#6a5238 0%,#2a2019 45%,#0d0d0d 100%)', label: '아이엠홀 객석·무대 · 가로 16:9' })
    : photoSet(`pages.rental.${k}Imgs`, `pages.${k}.img`, { fixed: true, fallback: [...(c(`pages.${k}.imgs`) || []), ...(pageData.spaces[c(`pages.${k}.space`)]?.photos || [])].filter(Boolean).slice(0, 8) });   // 따로 올린 사진이 없으면 그 홀 페이지 사진 → 공간 관리 사진
  return ps.includes('<img') || ps.includes('ps-ph') || state.editing ? `<section class="rent-photos" data-sec="page"><div class="wrap"><div class="vision-photo rv">${ps}</div></div></section>` : '';
}
function rentPanel(k) {
  const d = k === 'hall' ? 'hall' : 'seminar';
  return `${rentPhotos(k)}
<section class="page-facts rent-facts" data-sec="page"><div class="wrap">${k === 'hall' ? hallFacts() : seminarFacts(k)}</div></section>
<section class="g-sec rent-main" data-sec="page">
  <div class="wrap narrow">
    ${rentSteps(d)}
    ${k === 'hall' ? rentHallFees() : rentSeminarFees(k)}
    ${k === 'hall' ? '' : roomSched(k)}
    ${rentContact(d)}
  </div>
</section>${rentTerms(d)}`;
}

// ── 대관 일정(아론홀·샤론홀) ─────────────────────────────────────
const pad2 = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const todayStr = () => ymd(new Date());
const DOW_KO = ['일', '월', '화', '수', '목', '금', '토'];
const SCHED_OPEN = 9, SCHED_CLOSE = 22;   // 하루 이용 시간(타임라인 범위)
const hm = s => { const [h, m] = String(s || '0:0').split(':').map(Number); return h + (m || 0) / 60; };
// 달력 칸 범위: 그 달 1일이 있는 주의 일요일 ~ 6주
function gridDays(month) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const start = new Date(y, m - 1, 1 - first.getDay());
  return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
}
// 그 달 달력 범위의 확정 예약을 공개 사본에서 읽음(날짜 범위만으로 조회하고 공간은 화면에서 거름 — 별도 색인 없이 동작)
// 날짜 범위 조회라 5층 소그룹실까지 6주치(500건 이상)를 받아서 느림 → 아론홀·샤론홀만 골라 localStorage에 저장해 두고
// 다음에는 저장본을 먼저 보여준 뒤 서버 최신 내용으로 바꿈(2026-11-03). 차단일도 같이 저장
const SCHED_CACHE = 'iamSchedCache:v2';   // v2: 아이엠홀 예약도 함께 저장(2026-12-01, 온라인 신청 날짜 안내)
const schedRooms = () => [...['aaron', 'sharon'].map(id => c(`pages.${id}.space`)).filter(Boolean), '아이엠홀'];
function schedCacheRead() { try { return JSON.parse(localStorage.getItem(SCHED_CACHE) || '{}') || {}; } catch (_) { return {}; } }
function schedCacheWrite(fn) { try { const k = schedCacheRead(); fn(k); localStorage.setItem(SCHED_CACHE, JSON.stringify(k)); } catch (_) { /* 저장소를 못 쓰면 그냥 넘어감 */ } }
// 저장본 먼저 채움(서버 응답 전 첫 화면부터 보이게 — 아래 loadSchedMonth가 최신으로 교체)
function schedFromCache(month) {
  const S = state.sched;
  if (S.res[month] !== undefined && S.blocked) return;
  const cached = schedCacheRead();
  if (S.res[month] === undefined && cached.months?.[month]) S.res[month] = cached.months[month];
  if (!S.blocked && cached.blocked) S.blocked = cached.blocked;
}
const schedFresh = new Map();   // 이번 방문에 서버에서 받은(받는 중인) 달
function loadSchedMonth(month) {
  const S = state.sched;
  schedFromCache(month);
  if (schedFresh.has(month)) return schedFresh.get(month);
  const days = gridDays(month), rooms = schedRooms();
  const job = Promise.all([
    getDocs(query(collection(db, 'publicReservations'), where('date', '>=', ymd(days[0])), where('date', '<=', ymd(days[41]))))
      .then(qs => qs.docs.map(d => d.data()).filter(r => r.status === '확정' && (!rooms.length || rooms.includes(r.room)))
        .map(r => ({ date: r.date, start: r.start, end: r.end, room: r.room, status: r.status }))),
    schedFresh.size ? Promise.resolve(null) : getDocs(collection(db, 'blockedDates')).then(qs => qs.docs.map(d => d.data())),
  ]).then(([res, blocked]) => {
    S.res[month] = res;
    if (blocked) S.blocked = blocked;
    schedCacheWrite(k => { k.months = { ...(k.months || {}), [month]: res }; if (blocked) k.blocked = blocked; const keys = Object.keys(k.months).sort(); while (keys.length > 6) delete k.months[keys.shift()]; });
  }).catch(e => { console.warn('대관 일정 불러오기 실패', e); if (S.res[month] === undefined) S.res[month] = null; if (!S.blocked) S.blocked = []; schedFresh.delete(month); });
  schedFresh.set(month, job);
  return job;
}
// 이용 불가한 날: 관리자 차단일(blockedDates) + 일요일(주일 — 세미나실은 월~토만 대관, 홈페이지 달력에만 적용)
const isSunday = ds => new Date(ds + 'T00:00:00').getDay() === 0;
function schedBlocked(ds) {
  const bd = (state.sched.blocked || []).find(b => b.date === ds);
  if (bd) return bd;
  return isSunday(ds) ? { date: ds, reason: '주일', sunday: true } : null;
}
function schedRoom(k) { return c(`pages.${k}.space`) || (k === 'aaron' ? '아론홀' : '샤론홀'); }
function schedCal(k) {
  const S = state.sched, room = schedRoom(k);
  if (!S.sel) S.sel = todayStr();
  if (!S.month) S.month = S.sel.slice(0, 7);   // 저장본으로 먼저 그릴 때(서버 응답 전)도 이번 달로
  const month = S.month;
  schedFromCache(month);
  const list = S.res[month];
  const [y, m] = month.split('-').map(Number);
  const today = todayStr();
  const dayRes = ds => (list || []).filter(r => r.room === room && r.date === ds).sort((a, b) => String(a.start).localeCompare(String(b.start)));
  const blockedOf = ds => schedBlocked(ds);
  const cells = gridDays(month).map(d => {
    const ds = ymd(d), rs = dayRes(ds), bd = blockedOf(ds);
    const cls = ['cal-d', d.getMonth() + 1 !== m ? 'other' : '', ds < today ? 'past' : '', ds === today ? 'today' : '', ds === S.sel ? 'sel' : '', bd ? 'blk' : '', rs.length ? 'has' : '', d.getDay() === 0 ? 'sun' : d.getDay() === 6 ? 'sat' : ''].filter(Boolean).join(' ');
    const chips = bd ? `<span class="cal-blk">${bd.sunday ? '주일 · 이용 불가' : '이용 불가'}</span>`
      : rs.slice(0, 2).map(r => `<span class="cal-chip">${esc(r.start)}–${esc(r.end)}</span>`).join('') + (rs.length > 2 ? `<span class="cal-more">+${rs.length - 2}</span>` : '');
    return `<button type="button" class="${cls}" data-cal-date="${ds}" aria-label="${d.getMonth() + 1}월 ${d.getDate()}일 ${bd ? '이용 불가' : rs.length ? `예약 ${rs.length}건` : '예약 없음'}"><span class="dn">${d.getDate()}</span><span class="cal-chips">${chips}</span>${rs.length && !bd ? `<i class="cal-dot">${rs.length}</i>` : ''}</button>`;
  }).join('');
  // 선택한 날: 예약 시간 목록 + 09~22시 타임라인
  const sel = S.sel, sd = new Date(sel + 'T00:00:00'), rs = dayRes(sel), bd = blockedOf(sel);
  const span = SCHED_CLOSE - SCHED_OPEN;
  const bar = rs.map(r => { const a = Math.max(hm(r.start), SCHED_OPEN), b = Math.min(hm(r.end), SCHED_CLOSE); return b > a ? `<i style="left:${((a - SCHED_OPEN) / span * 100).toFixed(2)}%;width:${((b - a) / span * 100).toFixed(2)}%"></i>` : ''; }).join('');
  const ticks = Array.from({ length: span / 3 + 1 }, (_, i) => SCHED_OPEN + i * 3).map(h => `<span style="left:${((h - SCHED_OPEN) / span * 100).toFixed(2)}%">${pad2(h)}:00</span>`).join('');
  return `
    <div class="cal-wrap">
      <div class="cal-hd">
        <button type="button" class="cal-nav" data-cal-nav="-1" aria-label="이전 달">${CHEV_L}</button>
        <strong>${y}. ${pad2(m)}</strong>
        <button type="button" class="cal-nav" data-cal-nav="1" aria-label="다음 달">${CHEV_R}</button>
        <button type="button" class="cal-today" data-cal-today>오늘</button>
        <span class="cal-legend"><i class="lg-res"></i>예약 <i class="lg-blk"></i>이용 불가(주일 포함)</span>
      </div>
      ${list === null ? '<p class="cal-err">일정을 불러오지 못했습니다. 잠시 후 다시 시도해 주십시오.</p>' : ''}
      <div class="cal-grid${list === undefined ? ' loading' : ''}">
        ${DOW_KO.map((w, i) => `<span class="cal-w${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}">${w}</span>`).join('')}
        ${cells}
      </div>
      <div class="cal-day">
        <div class="cd-hd"><strong>${sd.getMonth() + 1}월 ${sd.getDate()}일 (${DOW_KO[sd.getDay()]})</strong><span>${esc(room)}</span></div>
        ${bd ? `<p class="cd-blk">${bd.sunday ? '주일(일요일)은 대관하지 않습니다.' : `이 날은 이용할 수 없습니다${bd.reason ? ` · ${esc(bd.reason)}` : ''}.`}</p>` : `
        <div class="cd-bar">${bar}</div>
        <div class="cd-ticks">${ticks}</div>
        ${rs.length ? `<ul class="cd-list">${rs.map(r => `<li><b>${esc(r.start)} – ${esc(r.end)}</b><span>예약됨</span></li>`).join('')}</ul>` : '<p class="cd-none">예약된 시간이 없습니다.</p>'}`}
      </div>
    </div>`;
}
function scheduleBody() {
  const P = 'pages.schedule', room = state.sched.room === 'sharon' ? 'sharon' : 'aaron';
  return `
<section class="g-sec" data-sec="page">
  <div class="wrap narrow">
    ${m(`${P}.lead`, 'p', 'sched-lead')}
    <div class="seg" role="group" aria-label="공간 선택">${['aaron', 'sharon'].map(k => `<button type="button" data-sched-room="${k}" aria-pressed="${k === room}">${t(`${P}.tabs.${k}`)}</button>`).join('')}</div>
    <div class="sched" data-sched="${room}">${schedCal(room)}</div>
  </div>
</section>
<section class="g-sec sched-foot" data-sec="page">
  <div class="wrap narrow">
    ${m(`${P}.note`, 'p', 'hall-note')}
    <div class="btns center"><a ${href(`${P}.ctaLink`)} class="btn"><span class="dot"></span><span data-k="${P}.ctaText">${esc(c(`${P}.ctaText`))}</span> <span aria-hidden="true">→</span></a></div>
  </div>
</section>`;
}
// 대관 안내 아론홀·샤론홀 탭 안의 달력(그 홀로 고정, 2026-11-03)
function roomSched(room) {
  const P = 'pages.schedule';
  return `
    ${secHd(`${P}.calEn`, 'Schedule', `${P}.calTitle`, '', 'sm')}
    ${m(`pages.${room}.schedLead`, 'p', 'sched-lead')}
    <div class="sched" data-sched="${room}" data-sched-fixed="1">${schedCal(room)}</div>
    ${c(`${P}.note`) || state.editing ? m(`${P}.note`, 'p', 'hall-note') : ''}`;
}
// 달력만 다시 그림(달 이동·날짜 선택 — 페이지 전체를 다시 그리지 않음)
function redrawSched() {
  document.querySelectorAll('[data-sched]').forEach(el => { el.innerHTML = schedCal(el.dataset.sched); });
}
async function gotoSchedMonth(month) {
  state.sched.month = month;
  const job = loadSchedMonth(month);   // 저장본이 있으면 바로 보이고, 서버 최신 내용이 오면 다시 그림
  redrawSched();
  await job;
  if (state.sched.month === month) redrawSched();
}

// ── 그림 크게 보기(라이트박스, 2026-12-01): .zoomable 안의 사진·도면을 누르면 화면 가득 → 그림을 누르면 원래 크기(넘치면 끌어서 보기), 바깥·✕·Esc로 닫기
function openZoom(src, alt = '') {
  document.querySelector('.zoom-ov')?.remove();
  const ov = document.createElement('div');
  ov.className = 'zoom-ov';
  ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', '크게 보기');
  ov.innerHTML = `<div class="zoom-sc"><img src="${esc(src)}" alt="${esc(alt)}"></div><button type="button" class="zoom-x" aria-label="닫기">✕</button><p class="zoom-tip">그림을 누르면 확대 · 바깥을 누르면 닫힘</p>`;
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); document.documentElement.classList.remove('zoom-lock'); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  ov.addEventListener('click', e => {
    if (e.target.tagName === 'IMG') { ov.classList.toggle('big'); return; }
    if (e.target.closest('.zoom-x') || e.target === ov || e.target.classList.contains('zoom-sc')) close();
  });
  document.addEventListener('keydown', onKey);
  document.documentElement.classList.add('zoom-lock');
  document.body.appendChild(ov);
}
document.addEventListener('click', e => {
  if (state.editing) return;
  const img = e.target.closest('.zoomable img');
  if (!img || e.target.closest('.car-prev,.car-next')) return;
  e.preventDefault();
  openZoom(img.currentSrc || img.src, img.alt);
});

// ── 공지사항 ─────────────────────────────────────────────
// 공지 한 줄(공지사항 페이지에서 사용 — 메인 Notice 목록은 2026-11-02 삭제)
function noticeRow(i, tag = 'a') {
  const P = `notice.items.${i}`;
  const cells = `${t(`${P}.category`, 'span', 'c')}${t(`${P}.title`, 'span', 'ti')}${t(`${P}.date`, 'time')}`;
  if (state.editing) return `<div class="row">${cells}<button type="button" class="ed-chip ghost" data-notice-del="${i}">삭제</button></div>`;
  if (tag === 'a') return `<a class="row" href="./?page=notice#n-${i}">${cells}<span class="arw" aria-hidden="true">→</span></a>`;
  return `<${tag} class="row">${cells}</${tag}>`;
}
function noticeBody() {
  const items = c('notice.items') || [];
  const list = items.map((n, i) => {
    const P = `notice.items.${i}`;
    const cat = ` data-ncat="${esc(String(n?.category || '').trim())}"`;
    if (state.editing) return `<div class="nitem" id="n-${i}">${noticeRow(i)}${rich(`${P}.body`, 'div', 'nb')}</div>`;
    if (!String(n?.body || '').trim()) return `<div class="nitem" id="n-${i}"${cat}>${noticeRow(i, 'div')}</div>`;
    return `<details class="nitem" id="n-${i}"${cat}>${noticeRow(i, 'summary')}${rich(`${P}.body`, 'div', 'nb')}</details>`;
  }).join('');
  // 분류(예: 대관 일정·행사·주차) 칩 — 분류가 2개 이상일 때만, 누르면 그 분류만 보임(2026-12-01)
  const cats = [...new Set(items.map(n => String(n?.category || '').trim()).filter(Boolean))];
  const chips = !state.editing && cats.length > 1 ? `<div class="tabs ncats rv" role="group" aria-label="공지 분류"><button type="button" aria-pressed="true" data-ncat-f="">전체</button>${cats.map(k => `<button type="button" aria-pressed="false" data-ncat-f="${esc(k)}">${esc(k)}</button>`).join('')}</div>` : '';
  return `
<section class="nlist-sec" data-sec="page">
  <div class="wrap">
    ${chips}
    <div class="list nlist">${list || '<div class="row"><span class="ti" style="grid-column:1/-1;color:var(--mute)">등록된 공지가 없습니다.</span></div>'}</div>
    ${state.editing ? '<p class="edit-hint">제목·분류·날짜를 눌러 고치고, 아래 칸에 본문을 적으면 방문자는 제목을 눌러 펼쳐 봅니다(본문이 없으면 제목만). <button type="button" class="ed-chip" data-notice-add>+ 공지 추가</button></p>' : ''}
  </div>
</section>`;
}

const PAGES = {
  notice: () => pageHead('notice') + noticeBody() + pageBlocks('notice'),
  events: () => pageHead('events') + eventsBody() + pageBlocks('events'),
  faq: () => pageHead('faq') + faqBody() + pageBlocks('faq'),
  // 아이엠센터 소개: 탭 2개 — 소개(비전·본문·중심 가치) / 층별 안내(층별 표 + 푸터와 같은 유관기관 목록) (2026-11-03)
  about: () => pageHead('about') + tabbed('about', { intro: () => aboutVision() + pageBlocks('about') + valuesHtml(), floors: () => (floorsHtml() || '') + orgsHtml() }),
  guide: () => pageHead('guide') + pageImg('guide', '건물 입구·주차장 등 · 가로 21:9')
    + tabbed('guide', { way: guideWay, parking: guideParking, amenity: guideAmenity, wheel: guideWheel }) + pageBlocks('guide'),
  aaron: () => pageHead('aaron') + spaceBody('aaron') + pageBlocks('aaron'),
  sharon: () => pageHead('sharon') + spaceBody('sharon') + pageBlocks('sharon'),
  hall: () => pageHead('hall') + hallBody() + pageBlocks('hall'),
  schedule: () => PAGES.rental(),   // 예전 주소 — applyRoute()가 rental로 바꾸므로 보통 쓰이지 않음
  rental: () => pageHead('rental') + tabbed('rental', { hall: () => rentPanel('hall'), aaron: () => rentPanel('aaron'), sharon: () => rentPanel('sharon'), apply: applyPanel }) + pageBlocks('rental'),
};

// 푸터 INFO 링크: 주소가 있으면 링크, 없으면 이름만 흐리게(편집 모드에서는 🔗로 주소 입력)
const ftLink = (path, label) => (c(path) || state.editing ? `<li><a ${href(path)}>${esc(label)}</a></li>` : `<li><span class="o-na">${esc(label)}</span></li>`);
function footerHtml() {
  return `
<footer class="ft">
  <div class="wrap">
    <div class="top">
      <div><div class="logo"><span class="logo-mark" role="img" aria-label="I AM"></span></div>${m('footer.desc')}
        <p class="ft-ct">대표 전화 ${t('footer.tel')}${c('footer.bizNo') || state.editing ? `<br>사업자등록번호 ${t('footer.bizNo')}` : ''}</p>
        ${c('footer.kakaoLink') || state.editing ? `<a ${href('footer.kakaoLink')} target="_blank" rel="noopener" class="ft-kakao" aria-label="카카오채널"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 4C7 4 3 7.1 3 11c0 2.5 1.7 4.7 4.2 6l-1 3.6 4.1-2.7c.6.1 1.1.1 1.7.1 5 0 9-3.1 9-7s-4-7-9-7"/></svg><span>카카오채널</span></a>` : ''}</div>
      <div><h4>MENU</h4><ul><li><a href="./">홈</a></li><li><a href="./?page=about">아이엠센터</a></li><li><a href="./?page=hall">공간 안내</a></li><li><a href="./?page=events">행사</a></li><li><a href="./?page=rental">대관 안내</a></li></ul></div>
      <div><h4>INFO</h4><ul><li><a href="./?page=guide">방문가이드</a></li>${ftLink('footer.faqLink', 'FAQ')}${c('pages.rental.rulesHidden') !== false && !state.editing ? '<li><span class="o-na">대관규약</span></li>' : '<li><a href="./?page=rental#terms">대관규약</a></li>'}${ftLink('footer.privacyLink', '개인정보처리방침')}</ul></div>
      <div><h4>RELATED</h4>
        <div class="orgs${state.editing ? ' open' : ''}">
          <button type="button" class="orgs-btn" aria-expanded="${state.editing}">유관기관 <span aria-hidden="true">▾</span></button>
          <ul class="orgs-list">${(c('footer.orgs') || []).map((o, i) => [o, i]).sort((a, b) => String(a[0].label || '').localeCompare(String(b[0].label || ''), 'ko')).map(([o, i]) => `<li>${o.link || state.editing
            ? `<a ${href(`footer.orgs.${i}.link`)} target="_blank" rel="noopener">${t(`footer.orgs.${i}.label`)} <span aria-hidden="true">↗</span></a>`
            : `<span class="o-na">${esc(o.label)}</span>`}${state.editing ? `<button type="button" class="org-del" data-org-del="${i}" title="이 기관 빼기">✕</button>` : ''}</li>`).join('')}${state.editing ? '<li class="org-add-li"><button type="button" class="ed-chip" data-org-add>+ 기관 추가</button></li>' : ''}</ul>
        </div>
      </div>
    </div>
    <div class="bot"><span>© ${new Date().getFullYear()} I AM CENTER. All rights reserved.</span><span>${c('footer.bottom') || state.editing ? `${t('footer.bottom')} · ` : ''}<button type="button" class="admin-link" id="admin-link">관리자</button></span></div>
  </div>
</footer>`;
}

// ── 날짜 표시 ─────────────────────────────────────────────────
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
function fmtOne(d) {
  if (!d) return '';
  const x = new Date(d + 'T00:00:00');
  return `${d.replace(/-/g, '.')} (${DOW[x.getDay()]})`;
}
function fmtRange(s, e) {
  if (!s) return '';
  if (!e || e === s) return fmtOne(s);
  return `${s.replace(/-/g, '.')} – ${e.slice(5).replace('-', '.')}`;
}
// 포스터가 없을 때 쓰는 임시 배경 (순서대로 돌아가며 색을 바꿔 카드가 구분되게)
function posterGradient(i) {
  const g = ['#1d2b3a,#0a0f15', '#c9a24a,#6e4f1c', '#47584a,#1a221c', '#3a1e1e,#120909', '#3b3552,#15121f', '#2c2c2c,#050505'];
  return `linear-gradient(160deg,${g[i % g.length]})`;
}

// ── 상단 메뉴의 세부 메뉴 (아이엠센터·세미나실) ───────────────────
function renderNav() {
  if (SOLO) document.querySelectorAll('a.logo').forEach(a => { a.href = location.pathname; a.setAttribute('aria-label', '대관 안내 처음으로'); });
  for (const key of ['center', 'seminar']) {
    const items = c(`nav.${key}`) || [];
    const links = items.map((it, i) => `<a ${href(`nav.${key}.${i}.link`)}>${t(`nav.${key}.${i}.label`)}</a>`).join('');
    const dd = document.getElementById(`dd-${key}`);
    if (dd) dd.innerHTML = items.length ? `<div class="dd-in">${links}</div>` : '';
    const m = document.getElementById(`mdd-${key}`);
    if (m) m.innerHTML = items.map((it, i) => `<a href="${esc(safeUrl(it.link))}">${esc(it.label)}</a>`).join('');
  }
  // 오른쪽 아래 퀵바: 전화·카카오 버튼을 푸터의 대표 전화·카카오채널 링크로 연결
  const tel = String(c('footer.tel') || '').replace(/[^\d+]/g, '');
  // 상단 '문의' 버튼의 펼침 목록(2026-11-03): 자주 묻는 질문 + 대관 안내
  const ask = `<a href="./?page=faq">자주 묻는 질문</a><a href="./?page=rental">대관 안내</a>`;
  const dda = document.getElementById('dd-ask');
  if (dda) dda.innerHTML = `<div class="dd-in">${ask}</div>`;
  const ma = document.getElementById('m-ask');
  if (ma) ma.innerHTML = `<a href="./?page=faq">자주 묻는 질문</a><a href="./?page=rental">대관 안내</a>`;   // 모바일 메뉴: '문의' 아래 하위 항목(행사·공간 안내와 같은 모양)
  const qt = document.querySelector('#quick [data-tip="전화 문의"]');
  if (qt && tel) qt.href = `tel:${tel}`;
  const qk = document.querySelector('#quick .kakao');
  if (qk && c('footer.kakaoLink')) { qk.href = safeUrl(c('footer.kakaoLink')); qk.target = '_blank'; qk.rel = 'noopener'; }
}

// ── 렌더링 ────────────────────────────────────────────────────
// ── 카카오맵(Visit 지도) ─────────────────────────────────────
// JavaScript 키는 카카오 개발자 콘솔에 등록한 도메인(iamcenter·iamreservation.web.app)에서만 작동하는 공개용 키
// 주소(visit.address의 도로명+번지)로 위치를 찾아 파란 표시를 띄움 — SDK·주소 찾기에 실패하면 예전처럼 구글 지도로 대신 보여줌
const KAKAO_JS_KEY = '0599841bc2d93939571eeb0678b5da5f';
let kakaoSdk = null;
function loadKakaoSdk() {
  kakaoSdk ??= new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${KAKAO_JS_KEY}&autoload=false&libraries=services`;
    s.onerror = () => fail(new Error('kakao sdk'));
    s.onload = () => (window.kakao?.maps ? kakao.maps.load(() => ok(kakao)) : fail(new Error('kakao sdk')));
    document.head.appendChild(s);
    setTimeout(() => fail(new Error('kakao timeout')), 8000);
  });
  return kakaoSdk;
}
const kakaoPos = {};   // 주소 → 좌표(다시 그릴 때 또 찾지 않게)
function googleMapInto(el, q) {
  el.outerHTML = `<iframe src="https://www.google.com/maps?q=${encodeURIComponent(q)}&hl=ko&z=16&output=embed" title="아이엠센터 위치 지도" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe>`;
}
function mountKakaoMaps() {
  document.querySelectorAll('[data-kmap]').forEach(async el => {
    const q = el.dataset.kmap;
    try {
      const kakao = await loadKakaoSdk();
      const pos = kakaoPos[q] ??= await new Promise((ok, fail) => new kakao.maps.services.Geocoder().addressSearch(q, (r, st) =>
        st === kakao.maps.services.Status.OK ? ok(new kakao.maps.LatLng(r[0].y, r[0].x)) : fail(new Error('geocode'))));
      if (!el.isConnected) return;
      const map = new kakao.maps.Map(el, { center: pos, level: 3, scrollwheel: false });
      map.addControl(new kakao.maps.ZoomControl(), kakao.maps.ControlPosition.RIGHT);
      const link = safeUrl(c('visit.kakaoPlaceLink') || c('visit.placeLink'));
      new kakao.maps.CustomOverlay({ map, position: pos, yAnchor: 1,
        content: `<a class="kpin" href="${esc(link)}" target="_blank" rel="noopener"><span>아이엠센터</span></a>` });
      window.addEventListener('resize', () => map.relayout(), { once: true });
    } catch (e) {
      if (el.isConnected) googleMapInto(el, q);
    }
  });
}

export function render() {
  const main = document.getElementById('main');
  const secs = state.content.sections || [];
  if (state.page) {
    main.innerHTML = PAGES[state.page]();
    document.title = `${c(`pages.${state.page}.title`)} — 아이엠센터`;
  } else main.innerHTML = secs.map((s, i) => {
    if (s.hidden && !state.editing) return '';
    const html = SECTIONS[s.id] ? SECTIONS[s.id]() : '';
    if (!state.editing) return html;
    // 편집 모드: 섹션마다 순서·숨기기 조작 막대를 붙임 (editor.js가 동작 연결)
    return html.replace(/(<section[^>]*?)>/, `$1 data-idx="${i}"${s.hidden ? ' data-hidden="1"' : ''}>`);
  }).join('');
  document.getElementById('footer-slot').innerHTML = footerHtml();
  renderNav();
  document.body.classList.toggle('editing', state.editing);
  setupBehaviors();
  document.dispatchEvent(new CustomEvent('home:rendered'));
  scrollToHash();
}
// 세부 페이지를 ./?page=rental#contact 처럼 열었을 때: 내용을 그린 뒤 그 위치로 한 번 이동(보이는 탭 안에서 찾음)
let hashDone = false;
function scrollToHash() {
  if (hashDone || !state.page || !location.hash) return;
  const id = decodeURIComponent(location.hash.slice(1));
  const sel = { contact: '.r-contact', terms: '.terms' }[id];
  const el = sel ? [...document.querySelectorAll(sel)].find(e => !e.closest('[hidden]')) : document.getElementById(id);
  if (!el) return;
  hashDone = true;
  if (el.tagName === 'DETAILS') el.open = true;
  requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }));
}

// ── 데이터 불러오기 ───────────────────────────────────────────
// 빠르게 보여주기: 마지막으로 받은 내용을 브라우저(localStorage)에 기억해 두고, 다음에 열 때 그것으로 먼저 그린 뒤
// 서버에서 받은 최신 내용이 다르면 한 번 더 그림. 편집 모드는 항상 서버에서 받은 최신 내용으로 시작(loadAll을 기다림)
const CACHE_KEY = 'iamHomeCache:v1';
const pageData = { spaces: {}, floors: null };   // 공간 문서(이름별)·층별 안내 — 페이지를 옮겨 다녀도 다시 받지 않게
let rawSaved = null, rawPrograms = [];
const sortPast = list => {
  const today = new Date().toISOString().slice(0, 10);
  return list.filter(p => { const d = p.endDate || p.startDate || ''; return d && d < today; })
    .sort((a, b) => String(b.startDate || b.endDate).localeCompare(String(a.startDate || a.endDate)));
};
const sortPrograms = list => {
  const today = new Date().toISOString().slice(0, 10);
  return list.filter(p => (p.endDate || p.startDate || '') >= today)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.startDate).localeCompare(String(b.startDate)));
};
function saveCache() {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ content: rawSaved, programs: rawPrograms, floors: pageData.floors, spaces: pageData.spaces })); }
  catch (_) { /* 저장 공간이 없거나 막힌 브라우저는 그냥 넘어감 */ }
}
export function applyCache() {
  try {
    const k = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (!k || !k.content) return false;
    state.content = mergeContent(k.content);
    state.programs = sortPrograms(k.programs || []);
    state.pastPrograms = sortPast(k.programs || []);
    if (k.floors) pageData.floors = k.floors;
    Object.assign(pageData.spaces, k.spaces || {});
    usePageData();
    return true;
  } catch (_) { return false; }
}
// 지금 페이지에 필요한 것(공간 문서·층별 안내)을 이미 받아 둔 것에서 꺼내 state에 넣음
function usePageData() {
  const spaceName = state.page && c(`pages.${state.page}.space`);
  state.space = spaceName ? (pageData.spaces[spaceName] ?? null) : null;
  if (state.page === 'about' && pageData.floors) state.floors = pageData.floors;
}
const viewSig = () => JSON.stringify([state.content, state.programs, state.space, state.page === 'about' ? state.floors : 0, state.page === 'rental' ? ['aaron', 'sharon'].map(id => pageData.spaces[c(`pages.${id}.space`)]?.photos || null) : 0]);
// 지금 페이지에만 필요한 데이터를 서버에서 받음 (공간 페이지·대관 일정·방문가이드 층별 안내)
const fetching = new Map();   // 같은 데이터를 두 번 받지 않게(받는 중이면 그 결과를 같이 기다림)
const once = (key, fn) => { if (!fetching.has(key)) fetching.set(key, fn().catch(e => { fetching.delete(key); console.warn(key, '불러오기 실패', e); })); return fetching.get(key); };
async function loadPageData() {
  const page = state.page;
  const spaceName = page && c(`pages.${page}.space`);
  if (spaceName) await once('space:' + spaceName, async () => {
    const sn = await getDocs(query(collection(db, 'spaces'), where('name', '==', spaceName)));
    pageData.spaces[spaceName] = sn.docs[0] ? sn.docs[0].data() : null;
  });
  if (page === 'rental') {   // 대관 안내의 '대관 일정' 탭(탭은 화면 안에서 바뀌므로 페이지를 열 때 미리 받아 둠)
    const S = state.sched;
    S.sel = S.sel || todayStr();
    S.month = S.month || S.sel.slice(0, 7);
    const mo = S.month;   // 기다리지 않음: 페이지는 바로 그리고(저장본이 있으면 달력도 바로), 서버 내용이 오면 달력만 다시 그림
    loadSchedMonth(mo).then(() => { if (state.page === 'rental' && state.sched.month === mo) redrawSched(); });
  }
  if (page === 'rental') await Promise.all(['aaron', 'sharon'].map(id => c(`pages.${id}.space`)).filter(Boolean).map(n => once('space:' + n, async () => {   // 대관 안내 아론홀·샤론홀 탭 사진
    const sn = await getDocs(query(collection(db, 'spaces'), where('name', '==', n)));
    pageData.spaces[n] = sn.docs[0] ? sn.docs[0].data() : null;
  })));
  if (page === 'about') await once('floors', async () => {
    const fs = await getDoc(doc(db, 'siteContent', 'floors'));
    pageData.floors = fs.exists() ? (fs.data().floors || []) : [];
  });
  if (state.page === page) usePageData();
}
// 처음 열 때: 홈페이지 내용·공연·행사 + 지금 페이지 데이터. 화면에 보이는 내용이 바뀌었으면 true
export async function loadAll() {
  const before = viewSig();
  const [contentSnap, progSnap] = await Promise.allSettled([
    getDoc(doc(db, 'siteContent', 'homepage')),
    getDocs(query(collection(db, 'programs'), where('published', '==', true))),
  ]);
  if (contentSnap.status === 'fulfilled' && contentSnap.value.exists()) {
    rawSaved = contentSnap.value.data();
    state.content = mergeContent(rawSaved);
  }
  if (progSnap.status === 'fulfilled') {
    rawPrograms = progSnap.value.docs.map(d => ({ id: d.id, ...d.data() }));
    state.programs = sortPrograms(rawPrograms);
    state.pastPrograms = sortPast(rawPrograms);
  }
  [contentSnap, progSnap].forEach(r => { if (r.status === 'rejected') console.warn('홈페이지 데이터 불러오기 실패', r.reason); });
  await loadPageData();
  if (rawSaved && progSnap.status === 'fulfilled') saveCache();
  return viewSig() !== before;
}

// ── 홈페이지 안 이동: 페이지를 새로 열지 않고 받아 둔 내용으로 화면만 바꿈 (주소·뒤로가기는 그대로) ─────
async function navigate(href, push = true) {
  const u = new URL(href, location.href);
  if (u.searchParams.get('page') === 'schedule' || (u.searchParams.get('page') === 'rental' && u.searchParams.get('tab') === 'schedule')) {   // 예전 대관 일정 주소 → 그 홀 탭(달력이 탭 안에 있음)
    const room = u.searchParams.get('tab');
    if (room === 'aaron' || room === 'sharon') state.sched.room = room;
    u.search = `?page=rental&tab=${state.sched.room === 'sharon' ? 'sharon' : 'aaron'}`;
  }
  if (SOLO) { const tab = u.searchParams.get('tab'); u.search = tab ? `?tab=${tab}` : ''; }
  if (push) {
    history.replaceState({ ...(history.state || {}), y: scrollY }, '');
    history.pushState({ y: 0 }, '', u.pathname + u.search + u.hash);
  }
  applyRoute(u.search);
  hashDone = false;
  usePageData();
  const page = state.page, sig = viewSig();
  render();
  const y = push ? 0 : (history.state?.y || 0);
  if (u.hash && !state.page) {
    const el = document.getElementById(decodeURIComponent(u.hash.slice(1)));
    if (el) requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }));
  } else if (!u.hash) scrollTo({ top: y, behavior: 'instant' });
  await loadPageData();
  if (state.page === page && !state.editing && viewSig() !== sig) render();
  saveCache();
}
function setupNavigation() {
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  document.addEventListener('click', e => {
    if (state.editing || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href]');
    if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    let u;
    try { u = new URL(a.href, location.href); } catch (_) { return; }
    if (SOLO && u.origin === location.origin && !/\.(pdf|png|jpe?g|svg|hwp|docx?|xlsx?)$/i.test(u.pathname)) {
      // 대관 안내 전용 주소: 대관 안내(?page=rental)로 가는 링크만 이 주소 안에서 열고, 다른 홈페이지 페이지로 가는 링크는 막음
      const pg = u.searchParams.get('page');
      if (u.pathname === location.pathname && !u.search && u.hash) return;
      e.preventDefault();
      if (pg === 'rental' || pg === 'schedule' || u.pathname === location.pathname) {
        const tab = u.searchParams.get('tab');
        navigate(`${location.pathname}${tab ? `?tab=${encodeURIComponent(tab)}` : ''}${u.hash}`);
      }
      return;
    }
    if (u.origin !== location.origin || u.pathname !== location.pathname) return;   // 다른 사이트·다른 파일(admin.html 등)은 그대로
    if (u.search === location.search && u.hash) return;   // 같은 화면 안의 #위치 이동은 브라우저 기본 동작
    e.preventDefault();
    navigate(u.href);
  });
  addEventListener('popstate', () => {
    const before = [state.page, state.tab, state.sched.room].join();
    applyRoute(location.search);
    if ([state.page, state.tab, state.sched.room].join() === before) return;   // #위치만 바뀐 뒤로가기
    if (!state.editing) navigate(location.href, false);
  });
}

// ── 화면 동작 (슬라이더, 레일, 탭, 등장 효과) ─────────────────────
let timers = [];
function setupBehaviors() {
  timers.forEach(fn => fn()); timers = [];
  document.querySelectorAll('[data-ncat-f]').forEach(b => b.addEventListener('click', () => {
    const f = b.dataset.ncatF;
    document.querySelectorAll('[data-ncat-f]').forEach(x => x.setAttribute('aria-pressed', x === b));
    document.querySelectorAll('.nlist [data-ncat]').forEach(it => { it.hidden = !!f && it.dataset.ncat !== f; });
  }));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 히어로 슬라이더
  const hero = document.querySelector('.hero');
  if (hero) {
    const slides = [...hero.querySelectorAll('.slide')];
    const prog = hero.querySelector('.prog i'), cur = hero.querySelector('.cur'), cap = hero.querySelector('.cap');
    const DUR = 6000; let i = 0, t0 = performance.now(), raf = 0, paused = state.editing;
    const go = n => {
      if (!slides.length) return;
      slides[i].classList.remove('on'); i = (n + slides.length) % slides.length; slides[i].classList.add('on');
      cur.textContent = String(i + 1).padStart(2, '0'); cap.textContent = slides[i].dataset.cap; t0 = performance.now();
    };
    const tick = now => {
      const p = paused ? 0 : Math.min((now - t0) / DUR, 1);
      prog.style.transform = `scaleX(${p})`;
      if (p >= 1 && !reduce) go(i + 1);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    hero.querySelector('.prev').onclick = () => go(i - 1);
    hero.querySelector('.next').onclick = () => go(i + 1);
    timers.push(() => cancelAnimationFrame(raf));
  }

  // 공연·행사 레일 + 분류 탭
  const rail = document.querySelector('.rail');
  if (rail) {
    const step = () => (rail.querySelector('.card:not([hidden])')?.offsetWidth || 280) + 24;
    document.querySelector('.rl').onclick = () => rail.scrollBy({ left: -step(), behavior: 'smooth' });
    document.querySelector('.rr').onclick = () => rail.scrollBy({ left: step(), behavior: 'smooth' });
    document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => {
      document.querySelectorAll('.tabs button').forEach(x => x.setAttribute('aria-pressed', x === b));
      const f = b.dataset.f;
      rail.querySelectorAll('.card').forEach(cd => { cd.hidden = !(f === 'all' || cd.dataset.c === f); });
      rail.scrollTo({ left: 0 });
    }));
  } else {
    document.querySelector('.rail-ctl')?.remove();
  }

  // 푸터 '유관기관': 버튼을 누르면 목록이 위로 펼쳐짐, 바깥을 누르면 닫힘 (편집 중에는 항상 펼침)
  const orgs = document.querySelector('.orgs');
  if (orgs && !state.editing) {
    const btn = orgs.querySelector('.orgs-btn');
    btn.onclick = e => { e.stopPropagation(); const o = orgs.classList.toggle('open'); btn.setAttribute('aria-expanded', o); };
    const close = e => { if (!orgs.contains(e.target)) { orgs.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); } };
    document.addEventListener('click', close);
    timers.push(() => document.removeEventListener('click', close));
  }

  // 대관 일정: 아론홀·샤론홀 전환
  document.querySelectorAll('[data-sched-room]').forEach(b => b.addEventListener('click', () => {
    state.sched.room = b.dataset.schedRoom;
    document.querySelectorAll('[data-sched-room]').forEach(x => x.setAttribute('aria-pressed', x === b));
    document.querySelectorAll('[data-sched]:not([data-sched-fixed])').forEach(el => { el.dataset.sched = state.sched.room; });
    redrawSched();
  }));
  // 대관 일정 달력: 이전·다음 달, 오늘, 날짜 누르기 (달력 안의 버튼은 다시 그려지므로 바깥에서 한 번에 받음)
  document.querySelectorAll('[data-sched]').forEach(box => box.addEventListener('click', e => {
    const S = state.sched;
    const nav = e.target.closest('[data-cal-nav]');
    if (nav) { const [y, mo] = S.month.split('-').map(Number); const d = new Date(y, mo - 1 + Number(nav.dataset.calNav), 1); gotoSchedMonth(`${d.getFullYear()}-${pad2(d.getMonth() + 1)}`); return; }
    if (e.target.closest('[data-cal-today]')) { S.sel = todayStr(); gotoSchedMonth(S.sel.slice(0, 7)); return; }
    const day = e.target.closest('[data-cal-date]');
    if (day) { S.sel = day.dataset.calDate; if (S.sel.slice(0, 7) !== S.month) gotoSchedMonth(S.sel.slice(0, 7)); else redrawSched(); }
  }));

  bindApply();
  mountKakaoMaps();

  // 세부 페이지 탭(방문가이드·대관신청): 누르면 그 탭 내용만 보이고, 주소의 &tab=… 도 바꿔 둠(새로고침·공유 시 그 탭으로)
  document.querySelectorAll('.ptabs [data-tab]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.tab;
    state.tab = k;
    document.querySelectorAll('.ptabs [data-tab]').forEach(x => x.setAttribute('aria-selected', x === b));
    document.querySelectorAll('.tab-panel').forEach(p => { p.hidden = p.dataset.panel !== k; });
    document.querySelectorAll('.tab-panel:not([hidden]) .rv').forEach(el => el.classList.add('in'));
    const q = new URLSearchParams(location.search); q.set('tab', k);
    history.replaceState(null, '', `${location.pathname}?${q}`);
  }));

  // 사진 슬라이드(캐러셀): 좌우 버튼·점 표시, 손가락으로 넘기기는 스크롤 스냅
  document.querySelectorAll('.car').forEach(car => {
    const track = car.querySelector('.car-track'), dots = [...car.querySelectorAll('.car-dots i')];
    const go = d => track.scrollBy({ left: d * track.clientWidth, behavior: 'smooth' });
    car.querySelector('.car-prev').onclick = e => { e.preventDefault(); go(-1); };
    car.querySelector('.car-next').onclick = e => { e.preventDefault(); go(1); };
    track.addEventListener('scroll', () => {
      const k = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
      dots.forEach((d, i) => d.classList.toggle('on', i === k));
    }, { passive: true });
  });

  // Spaces: 오른쪽 목록에서 고르면(PC는 마우스를 올려도) 왼쪽 사진이 그 공간으로 바뀜.
  // 가만히 두면 히어로처럼 SP_DUR마다 다음 공간으로 넘어감(마우스를 올려 둔 동안·편집 중·움직임 줄이기 설정이면 멈춤)
  document.querySelectorAll('.sp2').forEach(box => {
    const rows = [...box.querySelectorAll('.sp-row')];
    const SP_DUR = 5000;
    let cur = 0, t0 = performance.now(), raf = 0, held = false;
    const auto = !state.editing && !reduce && rows.length > 1;
    const pick = i => {
      cur = Number(i);
      box.querySelectorAll('[data-sp]').forEach(el => el.classList.toggle('on', el.dataset.sp === String(cur)));
      t0 = performance.now();
      box.style.setProperty('--sp-p', 0);
    };
    const hover = matchMedia('(hover: hover)').matches;
    rows.forEach(r => {
      const i = r.dataset.sp, sel = r.querySelector('.sp-sel');
      sel.addEventListener('click', () => pick(i));
      sel.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(i); } });
      if (hover && !state.editing) r.addEventListener('mouseenter', () => pick(i));
    });
    if (!auto) return;
    box.classList.add('sp-auto');
    box.addEventListener('mouseenter', () => { held = true; });
    box.addEventListener('mouseleave', () => { held = false; t0 = performance.now(); });
    let seen = false;   // 화면에 보일 때만 시간이 흐름(내려오기 전에 넘어가 버리지 않게)
    const io3 = new IntersectionObserver(es => { seen = es.some(e => e.isIntersecting); }, { threshold: 0.35 });
    io3.observe(box);
    timers.push(() => io3.disconnect());
    const tick = now => {
      if (held || !seen || document.hidden) t0 = now - (Number(box.style.getPropertyValue('--sp-p')) || 0) * SP_DUR;
      const p = Math.min(1, (now - t0) / SP_DUR);
      box.style.setProperty('--sp-p', p.toFixed(3));
      if (p >= 1) pick((cur + 1) % rows.length);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    timers.push(() => cancelAnimationFrame(raf));
  });

  // 배경 사진: 화면 가까이(위아래 600px) 오면 넣음. 가로로 넘기는 줄(공연 레일·공간 카드·갤러리)은 줄이 보이면 한꺼번에
  const lazy = [...document.querySelectorAll('[data-bg]')];
  const show = el => { if (el.dataset.bg) { el.style.setProperty('--img', `url('${el.dataset.bg}')`); el.removeAttribute('data-bg'); } };
  if (state.editing || !('IntersectionObserver' in window)) lazy.forEach(show);
  else if (lazy.length) {
    const io2 = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return;
      const group = e.target.closest('.rail, .sp-stage, .gallery, .hero');
      (group ? group.querySelectorAll('[data-bg]') : [e.target]).forEach(el => { show(el); io2.unobserve(el); });
    }), { rootMargin: '600px 0px' });
    lazy.forEach(el => io2.observe(el));
    timers.push(() => io2.disconnect());
  }

  // 스크롤 등장 효과 (편집 중에는 바로 보이게)
  const els = document.querySelectorAll('.rv');
  if (state.editing || reduce || !('IntersectionObserver' in window)) {
    els.forEach(el => el.classList.add('in'));
  } else {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }),
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    els.forEach(el => {
      const p = el.parentElement;
      if (p && (p.classList.contains('stats') || p.classList.contains('spaces'))) el.style.transitionDelay = [...p.children].indexOf(el) * 90 + 'ms';
      io.observe(el);
    });
    timers.push(() => io.disconnect());
  }
}

// 헤더·퀵바·모바일 메뉴 (한 번만 연결)
export function setupChrome() {
  setupNavigation();
  const hd = document.getElementById('hd'), quick = document.getElementById('quick');
  const onScroll = () => {
    const y = scrollY;
    hd.classList.toggle('solid', y > innerHeight * 0.75 || !document.querySelector('.hero'));
    quick.classList.toggle('show', y > innerHeight * 0.5);
  };
  addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('home:rendered', onScroll);
  const burger = document.getElementById('burger');
  burger.addEventListener('click', () => { const o = document.body.classList.toggle('menu-open'); burger.setAttribute('aria-expanded', o); });
  // 모바일 메뉴: 세부 메뉴 링크는 나중에 그려지므로 위임 방식으로 닫기 처리
  document.querySelector('.mnav').addEventListener('click', e => { if (e.target.closest('a')) { document.body.classList.remove('menu-open'); burger.setAttribute('aria-expanded', 'false'); } });
  document.getElementById('top').onclick = () => scrollTo({ top: 0, behavior: 'smooth' });
}
