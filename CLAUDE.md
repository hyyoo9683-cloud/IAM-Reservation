# IAM Center 공간 예약 시스템

## 프로젝트 개요
수원 아이엠센터(IAM Center)의 공간 예약·관리 시스템. 단일 HTML 파일 기반 SPA + Firebase.

- **라이브 사이트**: https://iamreservation.web.app/
- **Firebase 프로젝트**: `iamreservation`
- **GitHub 레포**: `hyyoo9683-cloud/IAM-Reservation`
- **개발·배포 브랜치**: `claude/merge-bundle-commits-5fgy0e` (push하면 바로 운영에 배포됨). 예전 `claude/space-reservation-system-N6xIM`은 더 이상 사용하지 않음

## 배포
코드를 브랜치에 push하면 **GitHub Actions가 자동으로 Firebase Hosting + Firestore 규칙 + Cloud Functions에 배포**함 (30~40초 소요).
수동 배포 명령어는 더 이상 필요 없음.
Cloud Functions 런타임은 Node.js 22(`functions/package.json`의 `engines.node`) — 2026-10-30 Node.js 20 런타임이 종료되어 배포 전체가 실패했던 적이 있음(함수 배포가 실패하면 홈페이지 등 Hosting 배포도 같이 안 됨). 런타임 종료 공지가 나오면 이 값을 올릴 것

## 파일 구조
| 파일 | 역할 |
|------|------|
| `index.html` | 메인 앱 (4500줄+, 관리자+일반 사용자 SPA) |
| `cal.html` | (통합됨) `weekly-calendar.html`로 이동하는 안내 페이지 — 옛 링크 호환용 |
| `cal-public.html` | (통합됨) `weekly-calendar.html`로 이동하는 안내 페이지 — 홈페이지 등 옛 공개 링크 호환용 |
| `checkout.html` | 퇴실 체크리스트 (누구나 제출 가능) — 2026-11-04 리디자인(흰 배경·초록, 2px 구분선 섹션, 원형 체크 목록 + "N / 4 확인", 모바일 하단 고정 제출 버튼). 입력 id·`checkouts` 저장 필드는 그대로, QR 이미지는 `img/kakao-qr.png` |
| `checkouts.html` | 퇴실 체크 이력 (로그인 필요, 2026-11-04 흰 배경·초록으로 리디자인 — 로그인 화면·상단 바·목록 행·상세·버튼 모두 같은 톤) — 왼쪽 목록/오른쪽 상세 2단 레이아웃. "💬 의견 모아보기" 탭에서 특이사항·만족한 점·불편한 점이 있는 건만 제출 날짜별로 묶어서 한 번에 확인 가능 |
| `kiosk.html` | **로비 키오스크 주차 등록**(2026-11-25, 로그인 없는 공개 주소지만 기기 키가 없으면 아무것도 못 함) — 아래 "로비 키오스크 주차 등록" 참고 |
| `kiosk-admin.html` | 주차 등록 기록(첫 탭)과 키오스크 설정(둘째 탭 '설정 관리' — 주차 링크·표시 방식·시간대·실패 제한·상담실 명단·기기 키 발급). 탭은 `showTab()`, 주소 `#settings`로 설정 탭 바로 열기, 기본은 기록 (관리자 전용, `checkouts.html` 상단 '🚗 주차 등록 관리'에서 연결) |
| `jostable.html` | **조스테이블 예약 목록**(2026-12-07, 관리자 전용 내부 관리용 — 이용자 신청 없음, 관리자가 직접 추가·수정·삭제) — `jostableReservations` 컬렉션(`name`·`date`·`start`·`end`·`tel`·`menu`·`people`·`amount`·`status`(예정/완료/취소)·`memo`·`createdBy`), 규칙은 `isAdmin()` 전용. 칩 '다가오는/지난/취소 포함 전체' + 이름·내용·연락처 검색 + 기간 필터, 날짜별로 묶어 표시, 인원·금액 합계. 포털 '공간 담당자 전용'에서 연결. 견적서(`quotation.html`)와는 별개 |
| `notice.html` | 공지사항 관리 (로그인 필요) |
| `notices-public.html` | 공지사항 공개 페이지 |
| `portal.html` | 인트라넷 포털 |
| `quotation.html` | 견적서·청구서 발급 — **인쇄 양식(2026-12-07)**: 조스테이블 견적서와 같은 흑백 미니멀 모양(큰 글씨 — 본문 15px·표 14px, 조스테이블 원본은 10px라 작았음). 표는 **항목별 분류**(`홀 대관`/`5층 소그룹실`, 지혜홀은 `숙박`/`관리비·미화비`/`다과`)마다 제목 줄(`tr.sec`) + 행 + 소계(`tr.sub`)로 나뉘고(행의 `cat` 태그, `buildRows()`), 분류가 하나뿐이어도 제목을 보임. 도장(`ISSUER_STAMP_B64`)은 공급자 칸 '대표 OOO (인)' 자리에 겹침(`.seal-wrap`). 발행 이력의 재발행·수정·삭제 버튼은 그대로 — 복합 견적의 공간은 아론홀·샤론홀·**여호수아홀**(2026-11-09 추가, 3시간 20만원 — 90분 10만·추가 시간 5만으로 아론홀과 같은 요금 체계, `SPACE_ITEMS`의 `joshua`)·5층 소그룹실(502~511호). 저장은 `qCombo.joshua`(예전 견적에는 없어도 꺼진 것으로 불러옴). **공간별 할인(2026-11-09)**: 아론홀·샤론홀·여호수아홀·5층 각 방 카드에 "할인 N%" 칸(`aron-disc`·`sharon-disc`·`joshua-disc`·`sg-disc-<방>`, `roomDiscPct()`/`applyRoomDisc()`)이 있어 그 공간 요금(할증 포함)에만 적용 — 그 뒤 케이터링 할인·단체 할인은 할인된 합계에 적용됨. 각 공간 카드의 "할인 명목" 칸(`<공간>-discnote`·`sg-discnote-<방>`, 예: 선교사 할인)을 쓰면 인쇄본은 그 행 금액이 할인 후 금액이고 비고에 "할인: 명목 (정가 ○○원)"이 붙음(명목을 비워도 퍼센트는 인쇄본에 나오지 않고 "할인 적용 (정가 ○○원)"으로만 표시), 저장은 `qCombo.<공간>.disc`·`discNote`/`sgRooms[].disc`·`discNote`. 인쇄 표 공간 칸은 11% 너비·줄바꿈 허용(여호수아홀이 칸 밖으로 나가던 문제). 맨 위 "문서 종류"(견적서/청구서, `docType`: `quote`|`invoice`, 없으면 견적서) 선택에 따라 제목·"아래와 같이 견적/청구합니다"·최종 금액 라벨만 바뀌고(`INVOICE_STR`/`getStr()`) 입력·계산·저장 구조는 동일(같은 `quotations` 컬렉션, 발행 이력에 "청구서" 배지). 시간 요금은 꽉 찬 1시간 단위만 청구(`billableHours`, 내림). `?ref=venue_requests문서ID`로 열리면(venue.html에서 연결) 저장 시 그 값을 `quotations.refRequestId`로 함께 기록. `?id=견적서문서ID`로 열리면 발행 이력에서 그 견적서를 자동으로 불러와 보여줌(venue.html의 "견적서 보기" 링크가 이 방식 사용) |
| `venue.html` | 대관 신청 관리 (아론홀·샤론홀·아이엠홀·지혜홀 대상) — 공간 칩을 여러 개 함께 선택 가능(`selectedSpaces` 배열, 신청 문서에 `spaces` 필드로 저장, `space`는 대표/첫 번째 공간으로 하위 호환 유지). 지혜홀(숙박)은 날짜 모델이 달라 항상 단독 선택으로 강제됨. 신청 목록을 불러올 때 `quotations`도 함께 읽어 신청 건별 가장 최근 견적서를 매칭(`quotesByRef`). 카드에 "📄 견적 ○○○원 보기" 표시, 상세 패널 버튼도 이미 견적서가 있으면 "📄 견적서 보기"(quotation.html?id=...)로 바뀜 — 재발행이 필요하면 "+ 새 견적서"로 별도 작성(같은 신청에 여러 견적서가 쌓일 수 있고, 그중 issuedAt 기준 가장 최근 것만 카드에 연결됨). 신청 상태가 "승인"이면 상세 화면에 "📅 예약으로 등록" 버튼이 뜨며(`registerAsReservation()`), 누르면 신청서 내용을 바탕으로 실제 `reservations` 문서를 확정 상태로 생성함(공간이 여러 곳이면 공간마다 별도로 생성) — 자동 트리거가 아니라 관리자가 직접 눌러야 하는 수동 버튼(상태를 "승인"으로 바꾼다고 자동 생성되지 않음, 중복 생성 방지를 관리자가 통제하도록 의도적으로 설계). 상세 화면 "🗑 삭제"로 신청서 자체 삭제 가능(`deleteRequest()`, 이미 발행된 견적서·등록된 예약은 삭제되지 않고 남음). 아래 "대관 신청 → 예약 등록 연동" 참고 |
| `event-checklist.html` | 행사 준비 체크리스트(공통 항목, `eventChecklists` 컬렉션) 작성·관리 (로그인 필요, 아론홀·샤론홀·아이엠홀 확정 예약은 자동 생성) |
| `checklist-view.html` | `event-checklist.html`의 체크리스트 단건 보기/체크 (대시보드 "이번 주 체크리스트"에서 연결, 로그인 필요) |
| `manager-checklist.html` | 담당자별 개인 체크리스트(`managerChecklists` 컬렉션, 예약건마다 담당자 개인이 자유롭게 항목 작성) — `event-checklist.html`과는 별개 기능. 예약을 아론홀·샤론홀·아이엠홀·전체 탭으로 필터링해 선택 |
| `weekly-calendar.html` | **예약 현황 통합 페이지**(2026-11-04, 옛 cal·cal-public·앱 안 `#p-public` 대체 — 앱의 `go('public')`도 이 페이지로 이동, 상단 바·하단 탭은 index.html과 같은 메뉴를 `renderAppNav()`로 그림, 일·주·**월** 전환 — 월간은 `renderMonth()`가 날짜 칸에 확정 예약 요약, 칸을 누르면 그 날 일간 보기, 모바일은 건수 배지) 전체 예약 현황 (일간: 5층 소그룹실/아론홀/샤론홀/아이엠홀/지혜홀/로비 분류 후 시간순 / 주간: 요일 카드를 좌(5층 제외 전체 목록)·우(5층 소그룹실 목록) 2컬럼(1:1 비율)으로 분할, 각 컬럼 자체 스크롤(내용 많아도 안 잘림), 클릭 시 상세). 관리자 "콘텐츠 편집 > 주간 캘린더"에 등록한 목적 키워드(`siteContent/weeklyCalendar.mainKeywords`, 예: 수요성경공부)가 포함된 예약은 5층 소그룹실이어도 "메인 행사"로 간주되어 일간·주간 모두에서 해당 목록 맨 위 정렬 + 녹색 배경으로 강조 표시됨(단, 칸 자체는 원래 공간 기준 그대로 유지 — 5층 소그룹실이면 계속 5층 소그룹실 칸에 표시). 일간 보기 상단에는 그날 확정 예약 인원(`people`) 합계로 "예상 이용객 약 N명"을 표시하고, 클릭하면 1시간 단위로 겹치는 예약 인원을 합산한 대략적인 동시간대 이용객 추정치를 막대 그래프로 볼 수 있음(실제 집계가 아닌 러프한 추정치). 주간 보기의 각 요일 카드에도 같은 방식의 요약이 개별적으로 표시됨(요일마다 따로 펼치고 접을 수 있음). **관리자 로그인 시 일간 보기에 "📋 이 날 일정 문자 형식으로 보기" 바**가 나타나 그날 확정 예약을 예약 문자와 같은 형식(`장소: I-505`·`시간`·`청지기`, `인원`(기본 포함), 옵션으로 모임명·청지기 연락처, 공간 분류 순서→시간순)으로 모아 보여주고 복사할 수 있음(`openDayText()`/`renderDayText()`, 청지기 정보는 원본 예약에만 있어 관리자 전용) |
| `jihye-apply.html` | 지혜홀(숙박) 신청 페이지 (셀프 신청 아님, 상담 후 관리자가 링크 개별 전달) |
| `guide.html` | 아이엠센터 이용 안내(예약 책임자·청지기 제도, 예약 방법, 아론홀·샤론홀 조건 등) — "예약 신청" 진입 시 거치는 동의 게이트 페이지(하단 체크박스 동의 후 `index.html?apply=1`로 이동, 로그인 안 되어 있으면 로그인 후 자동으로 신청 폼으로 이어짐). 직접 링크로도 공유 가능. 카카오톡 인앱 브라우저로 열면 페이지 진입 즉시 전체 화면 오버레이(`#kakao-overlay`)로 안내 내용 자체를 덮어서 Chrome/Safari로 나가기 전에는 아무것도 진행할 수 없게 막음(iOS는 자동 이동+실패 대비 수동 링크, Android는 "Chrome으로 열기" 버튼). 제목 바로 아래 접이식 안내(`<details class="first-time">`, 기본 닫힘)로 "예약이 처음이신가요?"를 두어 소속 외부 이용자를 `venue-spaces.html`로 안내(내부 이용자 평소 흐름에는 영향 없음). 05번 외부 대관 섹션에도 `venue-spaces.html` 링크 버튼 있음 |
| `reservation-change.html` | 예약 변경·취소 신청 페이지 (누구나 제출 가능, `changeRequests` 컬렉션에 저장) — 공간은 5층 소그룹실(505~511호)·아론홀·샤론홀 중 select로만 선택 가능. 관리자 처리 화면은 `index.html`의 "예약 변경·취소 신청" 페이지(`renderChangeRequests()`) 참고 |
| `venue-spaces.html` | 외부 대관 가능 공간 소개 페이지 (로그인 불필요, 공개) — `spaces` 컬렉션을 실시간으로 불러와 용도별(01 세미나실: 아론홀·샤론홀 / 02 소그룹실: 5층, 정원 기준 소형 10~16인·중형 20인 이상 소제목 분리 / 그 외는 "기타 공간")로 그룹핑해 사진·정원·비품 태그를 카드로 표시(카드에는 실별 설명 없음). 아이엠홀(별도 사이트 예정)·지혜홀(숙박 전용)·이름에 "로비"·"테라스"가 들어간 공간은 목록에서 제외. 카드는 900px 이상 화면에서 가로형(사진 왼쪽 42%, 이름·정원·비품 오른쪽)으로 한 줄에 2개, 그보다 좁으면 세로형. 각 섹션(세미나실/소그룹실/아이엠홀) 제목 아래에는 실별이 아니라 구분당 하나씩만 작성하는 소개 문구가 표시됨 — 관리자 "콘텐츠 편집 > 공간 안내" 탭에서 편집(Firestore `siteContent/venueSpaces`: `seminarDesc`/`groupRoomDesc`/`imhallDesc`). 공간 자체(사진·정원·비품)는 여전히 "공간 관리" 페이지에서 편집. 마지막 "아이엠홀" 섹션은 목록에는 없지만 "아이엠센터 소개 > 층별 안내 > B1/B2층"에 등록된 사진을 캐러셀로 가져와 보여줌. 모든 공간 사진(카드·캐러셀)은 클릭하면 라이트박스로 확대 |
| `home/` | **센터 공개 홈페이지** (`/home/`) — 아래 "센터 홈페이지(home/)" 참고 |
| `firestore.rules` | Firestore 보안 규칙 |
| `functions/index.js`, `functions/lib/*.js` | Cloud Functions — 예약 승인 시 Resend로 이메일 발송 (아래 "예약 이메일 알림" 참고) |
| `.github/workflows/deploy.yml` | 자동 배포 워크플로우 (hosting + firestore rules + functions) |

## 리디자인 (2026-11-04~) — 흰 배경 + 초록 `#4C7660`, 상단/하단 메뉴
내부용 전환을 위한 리디자인(iamcenter 디자인 규칙 + 이 앱 초록). **진행 순서: ① 공통 색상·메뉴 → ② 예약 신청 → ③ 변경·취소 → ④ 캘린더 통합 → (마지막) 구글 로그인 점검.** 시안·결정 사항:
- 색: 브랜드 초록 `#4C7660`(`--blue`, `--brand`), 연한 `#E8F0EA`, 배경 흰색, 글씨 진회색 `#2B2E2C`. 기존 베이지 계열(`--bg2/--bg3/--border`)은 중립 회색으로 바꿈. 상태색(확정 초록 `#3B6D11`·대기 주황·반려 빨강)은 그대로
- **메뉴(index.html 맨 끝 `#redesign-layer` 스타일 + `#redesign-nav` 스크립트)**: 기존 사이드바(`.sidebar`)는 PC·모바일 모두 **왼쪽에서 나오는 드로어**(더보기)로만 쓰고, PC는 상단 바 `#appnav`, 모바일(≤640px)은 하단 탭 `#tabbar`(초록 바·흰 글씨, 5개). 항목은 역할별: 관리자 = 오늘(dashboard)·예약(list, 승인 대기 배지)·캘린더(public)·변경·취소(change-requests, 배지)·**키오스크**(2026-11-26, `kiosk-admin.html`로 새 탭 이동, PC 상단 바에만 — 하단 탭은 5개 유지하려고 `pc:1`, 모바일은 드로어 '관리자' 목록의 '🚗 키오스크 (주차 등록)')·더보기 / 사용자·비로그인 = 홈·현황·신청(`iamOpenApplyPopup()` → guide.html)·내 예약·(PC만 공간 안내·변경·취소)·(로그인 시 더보기). `window.go`를 감싸 활성 탭 표시, `.shell` 클래스·`#nav-admin-links`·배지 요소를 MutationObserver로 감시해 다시 그림. 새 메뉴를 추가할 땐 `items()` 한 곳만 수정. 위 구분(승인 대기를 보는 "신청" 탭)은 아직 없고 승인은 대시보드·예약 목록에서 함
- **관리자 "오늘" 화면(`#p-dashboard`, 2026-11-04 리디자인)**: 큰 제목(날짜·"오늘") + 상단 숫자 띠 4칸(오늘 확정 `#d-today`·승인 대기 `#d-wait`·변경·취소 `#d-change`·대관 신청 `#d-venue`, 누르면 해당 칸으로 스크롤 `dashJump()`, 전체 건수 `#d-total`은 제목 아래 작은 글씨). PC(>900px)는 2단 — 왼쪽 오늘 일정(시간순 한 줄 목록, 지금 진행 중 건 강조·끝난 건 연하게, 필요 시설 TV/마이크/탕비실/칠판 칩)·이번 주 예약·최근 예약, 오른쪽 처리할 일(승인 대기 카드에 승인/취소/상세 버튼, 정기 묶음은 전체 승인·펼치기, 변경·취소 신청, 준비물 3일치, 대관 신청, 퇴실 체크). 모바일은 1단으로 오늘 일정 → 승인 대기 → 변경·취소 → 준비물 → 대관 → 이번 주 → 퇴실 → 최근 순(`.o1`~`.o8` order). 스타일은 `#redesign-layer` 맨 끝 `.dh-*`, 렌더링은 `renderDashboard()`(요소 id는 예전과 같아 다른 곳에서 쓰는 id 유지). 상단 제목 막대 이름도 '오늘'.
- **예약 신청 페이지(`#p-apply`, 2단계 반영)**: 입력칸 id·검증·`submitApply()` 로직은 그대로 두고 DOM을 3구역으로 재배치 — ① 언제·어디서(공간 칩 + 일정, `.ap-step[data-step=1]`) ② 모임 정보(기관·담당자·청지기·인원·목적·필요 시설, data-step=2) ③ 확인·제출(요약 + 제출 버튼, 오른쪽 `aside.ap-side`). PC(>760px)는 ①②가 왼쪽에 함께, ③이 오른쪽 sticky. 모바일(≤760px)은 `#p-apply[data-apstep]`에 따라 한 단계씩 보이고 하단 고정 `#ap-cta`(이전/다음, `apNext()`·`apSetStep()`·`apValidate()`는 redesign-nav 스크립트에 있음)로 이동 — 다음 단계로 갈 때 날짜·시간 / 기관·담당자·청지기·인원·목적을 DOM 값으로 확인(비정기는 `#m-multi-date-list`가 비었는지). 신청 화면에서도 하단 탭은 그대로 보이고(2026-11-04, 예전엔 `body.on-apply`로 숨겼음) 이전/다음 바(`#ap-cta`)가 탭 바 위(`bottom: 62px + 안전 영역`)에 얹힘. 체크박스(복수 예약·필요 시설)는 `:has()`로 칩 토글 모양. 학교+아론홀/샤론홀 안내(`#m-room-notice`)는 모든 단계에서 보이도록 단계 밖으로 옮겼고, 기관을 나중에 고를 때 안 갱신되던 오류(`updateRoomNotice`가 window에 없던 것)도 고침
- **예약 변경·취소 페이지(`reservation-change.html`, 3단계 반영)**: 흰 배경·초록 `#4C7660`, 큰 제목 + 변경/취소 전환 칩(`#chip-change`/`#chip-cancel`, 클래스 `sel-change`/`sel-cancel`는 JS가 토글하므로 유지), 카드 대신 2px 구분선 섹션. 입력 id·`changeRequests` 저장 필드는 그대로, 모임명은 선택 입력으로 유지(관리자 처리 화면이 `purpose`를 보여줌). 모바일은 제출 버튼이 하단 고정, 제출 후 `.wrap`을 숨기고 완료 화면 표시
- **예약 현황 사용자 보기**: 관리자가 아니면 상단 탭 **5층 소그룹실 / 아론홀 / 샤론홀**(`USER_TABS`, 선택은 localStorage `iamCalTab`)만 보이고 **지혜홀·로비·아이엠홀은 숨김**(관리자는 전체 분류 그대로). 5층은 일간이 505~511호 호실별 블록(시간 칩), 주간이 호실×요일 표, 월간은 선택한 탭의 예약만 집계. 앱 시작 화면의 '예약 현황 보기'는 이 페이지(`weekly-calendar.html`)로 이동
- **예약 현황 공개 범위(2026-11-04)**: 관리자가 아니면(비로그인 포함) `weekly-calendar.html`에서 **예약된 시간과 공간만** 보임(제목은 '예약됨', 월간 칩은 시간+공간) — 모임명·기관·인원·이용객 추정·상세 팝업·메인 행사 강조는 관리자 전용(`viewerIsAdmin`). 예전 앱 안 공개 캘린더·cal-public과 같은 수준. 단 `publicReservations` 사본에는 아직 `purpose`·`type`·`people`이 들어 있어 API로는 읽을 수 있음(`event-checklist.html`이 사용) — 완전히 막으려면 `functions/lib/publicReservation.js`의 `PUBLIC_FIELDS`에서 빼고 양쪽 `PUBLIC_MIRROR_VERSION`을 올릴 것
- **다른 팀 공유 링크(2026-12-07)**: 관리자가 `weekly-calendar.html`(관리자 로그인 상태)의 '🔗 다른 팀 공유 링크 만들기·복사' 바(`#share-bar`, `openShare()`)에서 링크를 만들면 `system/teamCalendar {key, enabled}`(관리자만 읽기·쓰기 — 기존 `system/*` 규칙)에 48자리 열쇠가 저장되고 `weekly-calendar.html?k=열쇠` 링크가 나옴. **그 링크로 열면 로그인 없이 '내용 보기' 화면**(관리자 보기와 같은 분류·일·주·월, 예약명 표시·팝업)이 나오고, 데이터는 Cloud Function `teamCalendar`가 열쇠를 확인(`keyMatches`)한 뒤 **허용 필드만**(`functions/lib/teamCalendar.js`의 `TEAM_FIELDS` — 예약명(purpose)·인원·시간·기관(type·subOrg)·공간·날짜·상태·지혜홀 체크인/아웃) 내려줌 — **담당자·청지기 이름, 연락처, 이메일, 메모, 이력은 서버에서 아예 제외**. 조회 기간은 최대 400일(`validRange`). 열쇠가 틀리거나 공유가 꺼져 있으면 '이 링크는 올바르지 않거나…' 안내만 나옴. '새 링크 만들기'는 열쇠를 바꿔 이전 링크를 막고 '공유 끄기'는 `enabled:false`. 공유 화면(`teamMode`)에는 메뉴·로그인·문자 형식 바·공유 바가 없고 1분마다 새로 받아옴(바뀐 때만 다시 그림). 열쇠 없이 여는 공개 화면(시간·공간만)은 그대로 — 일반 이용자가 예약 가능 시간을 확인하는 화면이라 막지 않음. 테스트: `node tests/team-calendar.test.mjs`
- **예약 현황 핸드폰 로그인 버튼(2026-12-07)**: 핸드폰(≤640px)은 위쪽 메뉴바(`#appnav`)가 숨겨져 그 안의 '로그인'을 누를 수 없어서, 핸드폰에서는 관리자도 로그인하지 못해 계속 '시간·공간만 보이는 공개 화면'이 나왔음 → 위쪽 줄(`.topbar-strip`)에 **'관리자 로그인' 버튼**(`#strip-login`, 핸드폰·비로그인일 때만)을 둠. `toggleAdminLogin()`은 팝업 로그인이 막히면(`auth/popup-blocked`·`operation-not-supported-in-this-environment` — 홈 화면에 추가한 앱 등) `signInWithRedirect`로 다시 시도하고, 실패하면 오류 코드를 안내. 페이지 이름('전체 예약 현황')은 `weekly-calendar.html`의 `<title>`
- **예약 현황 핸드폰 월간·시간 팝업(2026-11-26)**: 핸드폰(≤640px) 월간은 날짜 칸에 건수 배지 대신 **시간 칩**(`.mc-tm`, 칸당 최대 3개 + '+N')을 보여 주고, 시간을 누르면 그 예약이 팝업(`showSlot(id)` — 관리자는 전체 상세 `showDetail`, 관리자가 아니면 **공간·일시만**(제목 '예약됨')이라 공개 범위는 그대로). 칸의 날짜·빈 곳을 누르면 예전처럼 그 날 일간 보기. 일반 사용자 일간·주간의 시간 칩(`timeChip`)도 눌러서 같은 팝업을 열 수 있음
- **예약 현황 공간 표기(2026-11-04)**: `spaces` 컬렉션(`cap`·`floor`)을 구독해 5층 호실 이름 옆에 작게 "24인실"(`roomSub()`, 주간 표는 호실 아래 줄), 아론홀·샤론홀 제목 옆에 층("2층"·"6층", `hallFloor()` — `spaces.floor`가 없으면 `FLOOR_FALLBACK`)을 표시. 사용자·관리자 일간 모두, 사용자 주간 홀 보기는 맨 위 제목
- **하단 바 위치 통일(2026-11-04)**: `weekly-calendar.html`의 viewport 메타에 `viewport-fit=cover`가 빠져 있어 iPhone에서 `env(safe-area-inset-bottom)`이 0이 되어(index.html은 적용됨) 두 화면의 하단 탭 높이·위치가 달라 '현황'을 누를 때 바가 움직였음 → index와 같게 맞춤. **새 화면에 하단 탭/상단 바를 쓸 땐 viewport 메타를 index.html과 같게 둘 것**
- **예약 현황 메뉴 힌트 순서(2026-11-06)**: `weekly-calendar.html`은 `iamAdminHint`를 읽어 `viewerIsAdmin`에 반영한 **뒤에** 메뉴를 그려야 함(예전엔 반대 순서라 관리자도 이용자 메뉴로 덮어써졌고, 로그인 확정 후에도 '바뀐 게 없다'고 보아 다시 안 그렸음). 로그인이 처음 확정될 때(`firstSettle`)는 항상 메뉴를 다시 그림
- **공간 안내(`#p-spaces`) 늦게 도착한 공간**: 공간 목록(`spaces`)이 도착하기 전에 이 화면이 열려 있으면 `loadPublicData()`·`loadData()`가 도착 후 `renderSpaces()`를 다시 호출(안 하면 '공실 희망' 카드만 보였음). '📅 예약 가능 검색' 칩·패널은 처음부터 펼쳐진 상태가 기본
- **예약 현황 속도(추가)**: 직전에 받은 예약을 localStorage `iamCalCache:v1:a|p`(표시용 필드만, 이름·연락처 제외, 3일)에 저장해 다음 방문 때 먼저 그리고 서버 최신 내용으로 교체, 구독 범위는 `지난달 1일 ~ 이번 달+3개월`(`minBound`/`maxBound`, 벗어나면 `ensureBound()`), 휴무일·설정 문서는 기다리지 않고 도착하면 다시 그림, Firebase 모듈 `modulepreload`, index는 `weekly-calendar.html`을 prefetch. 하단 바가 움직이지 않도록 문서 대신 `#page-scroll`이 스크롤(앱 쉘)하고 하단 탭을 인라인 스크립트로 즉시 그림(`__buildTabs`)
- **예약 현황 속도**: `weekly-calendar.html`은 예약 전체 이력을 받지 않고 `date >= 지난달 1일`(`minBound`)부터만 구독하며(`query(..., where('date','>=',minBound))`, 단일 필드라 색인 불필요), 더 과거로 이동하면 `ensureBound()`가 시작을 앞당겨 다시 구독. 관리자였던 기기는 localStorage `iamAdminHint`로 처음부터 원본(`reservations`)을 구독(공개 사본→원본 두 번 로딩 방지), 권한 오류가 나면 힌트를 지우고 공개 사본으로 복귀. 하단 탭의 '더보기'는 로그인 시 `index.html?page=…&menu=1`로 가서 드로어를 바로 엶
- **관리자 '캘린더' 탭 = 예전 앱 안 예약 현황(2026-11-12 복원)**: 관리자의 상단/하단 '캘린더'는 `index.html?page=public`(= `#p-public`, `renderPubCal()` — 5층(505~511호)/아론홀/샤론홀 탭의 호실×요일 주간 표, ◀ 이전/오늘/다음 ▶)으로 이동. 한 번 죽은 코드로 삭제했던 것을 되살림(`PUB_TABS`·`pubWeek`·`setPubTab`·`.cal-table`). `redesign-nav`의 `go('public')` 래퍼는 **관리자가 아니면**(`curAdmin()`, 로그인 확정 전엔 `iamAdminHint`) 계속 `weekly-calendar.html`로 보냄 — 이용자 '현황'과 관리자 드로어의 전체 예약 현황은 `weekly-calendar.html` 그대로. `weekly-calendar.html`의 관리자 메뉴 '캘린더'도 `index.html?page=public`을 가리킴(그 페이지에서는 활성 표시 없음)
- **관리자 '캘린더'(앱 안 주간표 `renderPubCal()`) 관리 기능(2026-11-18)**: 관리자에게만 ① **승인 대기 예약도 함께 표시**(점선 주황, `⏳` 표시, `pubBarCls`) ② 같은 공간·날짜에서 **시간이 겹친 확정 예약은 빨강**(`pubClashIds()`, 오늘 화면 '확인 필요'와 같은 기준) ③ 막대에 '예약완료' 대신 `시간 + 모임명`(`pubBarText`) ④ **빈 칸을 누르면 그 공간·날짜가 미리 채워진 '예약 추가' 창**(`pubCellClick` → `openEditModal(null, {room, date})`, `openEditModal`의 prefill이 `room`·`date`·`start`·`end`도 받도록 확장) ⑤ 예약 막대를 누르면 상세(동작 버튼 포함). 이용자·비로그인은 이전과 같음(확정만, 빈 칸은 빠른 예약 신청). 범례(`#pub-legend-admin`/`#pub-legend-clash`)도 관리자에게만 표시. 끌어서 옮기기는 실수 위험이 커서 넣지 않음(필요하면 별도 요청)
- **예약 현황(캘린더, 4단계 반영)**: `weekly-calendar.html` 하나로 통합(`cal.html`·`cal-public.html`은 이동 안내, 앱의 `go('public')`는 `redesign-nav` 래퍼가 이 페이지로 보냄). 앱 안 예전 공개 캘린더 코드(`#p-public`, `renderPubCal`)는 더는 쓰이지 않는 죽은 코드. index.html은 `?page=home|about|faq|spaces`(공개)와 `?page=mylist|dashboard|list|change-requests`(로그인 필요, 관리자 전용은 일반 사용자면 홈으로)를 딥링크로 받음 — 캘린더 페이지 메뉴가 이걸로 앱 화면으로 돌아옴
- 시안 모양(모바일 시작 화면·신청 3단계·변경취소·캘린더 일/주/월, PC 신청·변경취소·캘린더 주간)은 대화에서 확정 — 신청은 ①언제·어디서(칩+가용성 즉시 확인) ②모임 정보 ③확인·제출, 변경·취소는 변경/취소 전환 + 입력 간소화(모임명·담당자 칸은 뺌), 캘린더는 cal/cal-public/weekly-calendar를 weekly-calendar 기반 하나로 통합

## 홈 화면·문체·외부 링크 규칙 (2026-11-04)
- 홈에서 **외부 신청 카드·공지사항 카드·외부 신청 팝업은 삭제**(2026-11-04) — 공지는 `notice.html`(관리)·`notices-public.html`에만 남음
- **홈(`#p-home`) 디자인(2026-11-04 확정)**: 이전의 그라데이션 히어로(로고·인사 `#hm-eyebrow-text`·공간 검색 `hm-search`·아이콘 빠른 메뉴)와 아이콘 카드 구성을 유지하되 초록 `#4C7660` 톤으로 다듬음(둥근 큰 모서리·부드러운 그림자·장식 원, 탭은 알약형). 탭은 **공간 & 예약**(카드 5장, 관리자 '홈 카드' 편집이 쓰는 `hmc-*-title/desc` id 유지) / **이용 안내 · 문의**(FAQ 카드 + 문의처 4개)로 줄임 — 예전 '문의·오시는 길' 탭과 **지도(iframe)는 삭제**. 한 번 흰 배경 단순 목록형(`hm3`)으로 바꿨다가 '이전이 더 낫다'는 피드백으로 되돌림
- **아이엠센터 홈페이지(`iamcenter.web.app`)는 아직 공개 전 — 예약 시스템에서 그쪽으로 링크하거나 옛 페이지를 이동시키지 말 것.** (한 번 소개·FAQ·대관 신청 페이지를 정리하며 연결했다가 되돌림. 공개되면 그때 `about`·`faq`·`venue-apply`·`venue-spaces`를 정리)
- 이 앱의 문구는 **'-(니)다'체**로 통일 — 해요체('-요') 금지(사용자·관리자에게 보이는 안내·오류·버튼·안내 문자 템플릿 모두). 단 `home/`(아이엠센터 홈페이지)는 별도라 제외. Firestore에 저장된 FAQ·공지 본문은 관리자가 직접 고쳐야 반영됨(코드는 기본값만 바뀜)

## 작업 시 주의 — 큰 HTML 블록을 지울 때 (2026-11-04 사고)
정규식으로 홈 카드를 지우다 `</div>` 하나가 같이 지워져, 홈 아래의 모든 화면(예약 목록·대시보드 등)이 `#p-home` 안으로 들어가 홈이 숨겨지면 같이 안 보이는 사고가 있었음. index.html의 `.page`는 전부 `.main`의 직계 자식이어야 함 — HTML을 삭제·교체한 뒤에는 `div` 여닫음 균형과 "모든 `.page`의 부모가 `.main`인지"를 꼭 확인할 것(테스트 하네스에서 각 화면 높이가 0이 아닌지 확인).

## 이미지 파일 분리 (2026-11-04)
index/portal/weekly-calendar에 base64로 박혀 있던 로고·아이콘을 `img/`로 뺌 — `img/app-icon.png`(앱 아이콘), `img/app-icon-cal.png`(캘린더), `img/logo-dark.png`(진회색 로고, 사이드바·로그인·인트라넷), `img/logo-light.png`(흰색 로고, 소개·FAQ 머리). 새 이미지는 base64로 넣지 말고 `img/`에 파일로 둘 것(index.html이 835KB→약 600KB)

## 모바일 시작 화면 (index.html `#iam-splash`, 2026-11-04)
**모바일(폭 768px 이하)로 처음 들어올 때** 흰 배경에 로고(`home/logo-iam.png`를 CSS mask로 초록 `#4C7660`으로 칠함) + 작은 글씨 "IAM 공간예약", 아래에 큰 버튼 "예약 신청하기"(초록 채움+노란 점 → `guide.html` 이용 안내·동의 게이트를 거쳐 신청 폼으로 — 앱의 기존 "예약 신청" 진입과 같은 경로)·"예약 현황 보기"(테두리 버튼, 누르면 화면이 닫히고 홈), 맨 아래 작은 링크 "이미 예약하셨나요? 예약 변경·취소 →"(`reservation-change.html`). 큰 버튼은 2개만 둠 — "예약은 처음이신가요?" 링크는 신청 버튼이 이미 guide로 가서 뺌. **자동으로 넘어가지 않고 버튼을 눌러야만** 다음 화면으로 감. 세션당 1회(sessionStorage `iamSplashSeen`)라 새로고침·화면 이동·안내 페이지에서 "← 홈으로"로 돌아올 때는 안 뜸. PC, `?apply=`·`?page=` 딥링크는 건너뜀(PC에도 보이려면 맨 위 스크립트의 `mobile` 조건만 바꾸면 됨). 로고 파일이 `home/`에 있어서 이 폴더 배포가 빠지면 글씨만 보임. 브랜드 초록은 `#4C7660`(진한 `#3B5A47`과 연한 `#5E9276`의 중간, 리디자인 기준).

## Firebase SDK
CDN ES Module 방식 (v11). `index.html` 첫 번째 `<script type="module">` 에서 초기화 후 `window._fb`에 저장.
두 번째 스크립트에서 `const fb = window._fb; const { auth, db, ... } = fb;` 로 사용.

## Firestore 컬렉션
| 컬렉션 | 내용 |
|--------|------|
| `reservations` | 예약 데이터 (주요) |
| `spaces` | 공간 정보 |
| `blockedDates` | 차단일 |
| `orgs` | 기관 분류 (부모/자식 구조, `parentId` 필드) |
| `adminNotes` | 관리자 메모 |
| `notices` | 공지사항 |
| `quotations` | 견적서 |
| `venue_requests` | 대관 신청 |
| `checkouts` | 퇴실 체크 기록 |
| `allowedUsers` | 외부 허용 사용자 |
| `eventChecklists` | 행사 체크리스트 (아론홀·샤론홀·아이엠홀 확정 예약은 `event-checklist.html` 접속 시 자동 생성, 문서 id `auto_<예약id>`, `reservationId`·`autoCreated` 필드로 구분) |
| `reservationRevisions` | 예약 변경·삭제 이력(복구용, 2026-11-13). 서버(Cloud Function `recordReservationRevision`)가 `reservations` 수정·삭제 때마다 자동 기록 — 클라이언트는 관리자만 읽기, 쓰기 불가. 아래 "예약 변경·삭제 이력" 참고 |
| `loginUsers` | 로그인 이력(예약 책임자 관리). 문서 id=이메일, `name`(실제 로그인 계정 이름)·`firstLoginAt`·`lastLoginAt`·`loginCount` 등 — `trackLoginUser()`가 로그인마다 기록, 예약 목록·상세의 신청자 이메일/실명 표시에도 사용됨(아래 참고) |

## 예약 데이터 구조 (`reservations`)
```
{
  type: '기관명',           // 기관 분류
  subOrg: '세부기관',       // 세부 기관 (선택)
  managerName: '담당자',    // 예약 담당자
  stewardName: '청지기',    // 실사용자
  stewardTel: '연락처',
  room: '505호',            // 공간명
  date: '2025-01-15',       // YYYY-MM-DD
  start: '09:00',
  end: '11:00',
  people: 10,
  purpose: '소그룹 모임',   // 사용 목적 (자유 텍스트)
  status: '확정',           // '대기' | '확정' | '반려' | '취소'
  recurGroup: 'uuid',       // 정기 예약 그룹 ID (단일 예약은 없음)
  recurType: '매주',        // 정기 유형
  history: [{time, msg}],   // 처리 이력

  // room === '아이엠홀'일 때만 사용하는 공연장 전용 세부사항 (선택)
  showName: '공연명',              // 관리자 모달에서는 "사용 목적" 대신 이 필드가 purpose로 저장됨
  rehearsalStart: '13:00', rehearsalEnd: '14:00',  // 필드명은 유지되지만 UI 라벨은 "행사 시작/종료 시간" (실제 리허설이 아니라 행사 자체의 시작·종료 기록용)
  audienceCount: 200,       // 예상 관객 수 — 아이엠홀은 이 값이 people로도 저장됨 (관리자 모달에서 예상인원 입력칸 자체를 숨김)
  roomsUsed: '대기실, 분장실',
  parking: '차량 3대',
  etcNote: '기타 특이사항', // 아이엠홀은 "추가 요청사항" 대신 이 값이 memo로도 저장됨

  // room === '지혜홀'일 때만 사용 (선택) — start/end는 실제 예약 시간이 아니라 '00:00'~'23:59'
  // 전일 블록으로 고정 저장됨 (충돌 체크용). 실제 체크인/체크아웃 시간은 아래 필드에 별도 저장.
  jihyeRooms: ['Room 1 (3인실)', 'Room 2 (2인실)'],  // 신청서의 룸 선택 체크박스와 동일한 옵션
  checkinTime: '15:00', checkoutTime: '11:00',       // 선택 입력 (정보 표시용, 필수 아님)
}
```
지혜홀(숙박)은 관리자 모달에서 "박수"(nights, 체크아웃 날짜와 자동 상호 계산)를 입력하면 체크인
날짜부터 **체크아웃 당일까지** 매일 예약이 자동 생성되고 (N박이어도 체크아웃 당일도 실제 사용일로
보고 함께 차단하므로 항상 N+1일치 문서가 생성됨 — 1박이어도 체크인+체크아웃 최소 2일),
`recurType: '연박'`으로 recurGroup에 묶임 (기존 정기예약과 별개 개념, 지혜홀은 항상 recurGroup을
가짐). `recurTotal`은 이 실제 문서 수(N+1) 기준이라 "N박"을 표시할 때는 `문서 수 - 1`로 계산해야
함 (`groupOpsRows`의 "숙박(N박)" 라벨 참고). 시작/종료 시간 입력칸은 지혜홀에서는 "체크인/체크아웃
시간(선택)"으로 라벨이 바뀌며 비워둘 수 있음 — 실제 저장되는 `start`/`end`는 하루 전체를 막는
`00:00`~`23:59` 고정값이고, 입력한 시간은 `checkinTime`/`checkoutTime`에 정보용으로만 저장됨.

기존 지혜홀 예약을 **수정**할 때도 체크인 날짜·박수·체크아웃 날짜 입력칸이 그대로 노출되며
(신규 등록 때와 동일한 UI), 값을 바꾸면 `submitEdit()`이 (체크아웃 당일 포함해서 다시 계산한)
새 날짜 목록과 기존 문서들을 비교해 필요한 만큼 문서를 추가(`addDoc`)·삭제(`deleteDoc`)·유지
(해당 문서만 `updateDoc`)함 — 값이 실제로 바뀌지 않았으면(추가·삭제 대상 없음) 단순 필드 수정만
수행. 2026-08 이전에 만들어진 레거시 단건(체크아웃 당일 문서가 없는) 예약은 편집 시 자동으로
체크아웃 당일 문서가 추가되며 새 모델로 전환됨. `openEditModal()`은 열린 회차가 중간/마지막
날이어도 체크인 날짜를 항상 그 숙박의 **첫날**로 맞춰서 채움. 일반 정기예약(매주/격주/매달)의
"전체 N회 모두 수정"(`e-all-series`, 간격 기반 `generateAvailDates`)은 매일 간격인 연박에는
맞지 않아 `recurType==='연박'`인 경우 해당 UI 자체를 숨기고 위 체크인/박수/체크아웃 입력만 노출함.

## 필요 시설 (TV/마이크/탕비실/야외테라스/칠판)
**`needBoard`(칠판)는 관리자 "+ 예약 추가/수정" 모달에만 있는 체크박스**(`#e-need-board`, 관리자에게만 보임 — 사용자 신청 폼에는 없고, 일반 사용자가 자기 예약을 수정해도 `submitEdit()`이 이 값을 건드리지 않아 관리자가 체크한 값이 지워지지 않음) — 대시보드 준비물 확인 카드에 "🖍 칠판 필요" 줄로 표시됨. `needTV`, `needMic`, `needPantry`, `needTerrace` 필드 — 원래 사용자 신청 폼에만 있던 체크박스였는데,
관리자 "+ 예약 추가/수정" 모달에도 동일한 체크박스가 있어 관리자가 직접 등록·수정할 때도 설정
가능함. 대시보드 최상단 "준비물 확인(TV·마이크·탕비실·칠판, 3일치)" 카드에서 오늘~모레(3일치) 확정 예약 중
TV·마이크 필요, 탕비실 이용, 칠판 체크된 것만 모아서 날짜와 함께 보여줌(야외테라스는 이 카드에는 없음). "이번주 예약" 카드는
일주일 캘린더처럼 오늘~이번 주 일요일까지 요일별 칸(흰 배경+테두리)으로 나눠 행사 제목만 칩으로
보여주고(아이엠홀 → 아론홀 → 샤론홀 → 그 외 순 정렬, 아이엠홀만 보라색), 그 칸의 날짜가 실제
일요일이고 그날 예약이 여러 건이면 "주일예배 (N건)" 칩 하나로 축약함. `reservations`를 직접
필터링해서 만듦(과거엔 `eventChecklists` 자동생성 문서를 기준으로 만들었는데, 예약이 삭제돼도
연결된 체크리스트 문서가 안 지워져 목록에 남거나, 체크리스트가 아직 생성 안 된 새 예약이 누락되는
문제가 있어서 폐기함). 클릭하면 항상 연결된 예약 상세(`openDetail(r.id)`)가 바로 열림.

## 주요 함수 위치 (index.html)
- `noConflict(room, date, start, end, skipId, confirmedOnly)` — 충돌 체크
- `classifyPurpose(purpose, room, org)` — 사용 목적 자동 분류
- `renderPubCal()` — 공개 캘린더 렌더링
- `renderReport()` — 리포트 페이지 렌더링
- `openEditModal(id)` — 예약 수정 모달 열기
- `openDetail(id)` — 예약 상세 팝업
- `submitEdit()` — 예약 수정 저장 (allSeries 모드 포함)
- `go(page)` — SPA 페이지 이동
- `renderMemo()` — 관리자 메모 페이지 렌더링

## 내 예약(mylist) 매칭 기준
`renderMyList()`는 `reservations.userEmail`이 로그인 계정과 같은 경우 외에, **로그인 계정의
실명(`curUser.displayName`)이 해당 예약의 `managerName` 또는 `stewardName`과 정확히 일치하는
경우도 내 예약으로 포함**함 (이메일이 비어있는 CSV 가져오기·수기 등록 예약, 또는 본인이
상급자 이름을 예약 책임자로 쓰고 자신은 청지기로 등록한 경우 대응). 이름 일치는 정확한
문자열 비교라 동명이인 오탐 가능성이 있어, "예약 책임자 관리"(`login-users`) 페이지에
계정별로 "이메일로는 확인 안 되고 이름만으로 매칭된 예약" 건수와 검증 모달
(`reviewNameMatches`/`reassignReservationName`)을 두어 관리자가 확인 후 필요하면
해당 예약의 이름을 바로잡을 수 있게 함. 이 검증 모달과 `renderMyList()` 둘 다 `recurGroup`이
같은 예약은 회차별로 나열하지 않고 하나로 묶어서 보여주며(날짜 범위 + "N건"), 이름 수정도
시리즈 전체에 한 번에 적용됨.

**예약 신청 폼 단계 ①의 순서(2026-12-08)**: ① `예약 방식`(라디오 칩 1회·정기·비정기 — 예전 '복수 예약(정기/비정기)' 이름은 헷갈려서 없앰) → ② `날짜 · 시간`(방식에 따라 날짜 칸·정기 달력·비정기 달력) → ③ `공간`(라디오 칩 한 곳 선택·여러 실 선택(5층 소그룹실, 1회 예약만 — 정기·비정기면 비활성)·공실 희망(관리자 배정, 예전 칩에서 라디오로 이동) + 아래 공간 칩). 입력 id·검증은 그대로이고 상태는 숨겨진 체크박스(`m-is-recur`·`m-is-multi`·`m-multi-room`)와 `applyRoom`이 갖고, 라디오는 `setApMode()`·`setApRoomMode()`로 바꾸고 `syncApMode()`가 보기를 맞춤(관련 함수 `toggleRecur`·`toggleMulti`·`toggleApplyMultiRoom`·`selApplyRoom`·`checkAvail`·`updateApplySummary`·`resetApply`가 끝날 때 호출). **날짜·시간을 먼저 고르면 `updateRoomDim()`이 이미 예약된 공간 칩을 흐리게(`.rc-off`, 선택 불가) 표시**하고, 정기·비정기에서 일부 날짜만 겹치면 점선 테두리(`.rc-part`, 선택 가능 — 기존 가용성 안내가 날짜별로 알려 줌), 여러 실 선택 중에는 5층 소그룹실이 아닌 칩을 흐리게. 정기 예약 중 공간을 한 곳 고른 뒤 방식을 바꿔도 고른 공간은 유지(여러 실 선택 중일 때만 초기화). 카드 안은 `.ap-sec`(구분선)·`.ap-sec-t`(작은 제목)로 묶음
- **정기 예약 시작·종료 달력(2026-12-08)**: 정기 체크 시 날짜 입력칸 아래에 `makeRangeCal()` 달력(`m-range-cal`·관리자 `e-range-cal`)이 나와 한 번 누르면 시작, 이어서 누르면 종료(또는 시작에서 종료까지 끌기). 값은 기존 `m-date`·`m-end-date`(관리자 `e-date`·`e-end-date`) 입력칸에 넣고 `change`를 보내 기존 가용성·미리보기 로직을 그대로 씀. 신청 폼은 지난 날짜·당일 비활성, 시작에서 20주(`RECUR_MAX_SPAN_DAYS`)를 넘는 날짜는 종료로 선택 불가. **비정기 달력 크기**: 달력을 크게(칸 46px), 날짜별 시간 목록은 작은 글씨로 오른쪽, '새로 고르는 날짜의 이용 시간' select는 달력 아래
**비정기(복수 예약) 날짜 선택 달력(2026-12-08)**: 신청 폼(`m-multi-cal`)과 관리자 "+ 예약 추가"(`e-multi-cal`) 모두 날짜 입력칸+"+ 추가" 버튼 대신 **달력**(`makeMultiCal()`, `.mdc-*` 스타일은 index.html 모듈 스크립트가 주입)에서 날짜를 누르면 선택·해제, **누른 채 끌면 기간이 한꺼번에 선택**(선택된 칸에서 끌면 한꺼번에 해제 — 터치도 동작, 달력 위에서는 스크롤 안 됨). 새로 고른 날짜는 위 "이용 시간" select 값으로 들어가고, **달력 오른쪽**(`.mdc-wrap`, 좁으면 아래로 내려감) 목록(`renderMultiList()`, 한 줄에 날짜·시간·×)에서 **날짜별로 시간을 따로 바꿀 수** 있으며 "선택한 날짜 전체에 적용"(`applyTimeToAll`)도 있음. 데이터 구조(`multiDates`·`editMultiDates` = `[{date,start,end}]`)와 저장·검증은 그대로. 신청 폼 달력은 지난 날짜·당일(`isLastMinuteDate`)·차단일을 비활성, 관리자 달력은 제한 없음(차단일은 빨간 글씨). 목록이 비었는지는 `#m-multi-date-list[data-count]`로 판단(`apValidate`)

관리자 전용 "+ 예약 추가" 모달(`submitEdit()`)은 정기 예약(반복)뿐 아니라 비정기 예약(날짜별로
시간이 다른 여러 날짜를 한 번에 등록, `e-is-multi`/`editMultiDates`)도 지원함 — 사용자 신청 폼의
"복수 예약(비정기)"와 같은 개념이며, 신규 등록(`!editId`)에서만 노출됨.

신규 정기 예약 등록 시 `checkEditAvail()`이 종료 날짜·반복 유형까지 입력되면 시작일 하나만이
아니라 생성될 전체 회차의 가용성을 확인함. 충돌하는 회차가 있으면 그 날짜에 한해 다른 실로
개별 재지정할 수 있는 드롭다운을 보여주며, 선택한 내용은 `editRecurRoomOverrides`(날짜→실 이름)에
저장되어 `submitEdit()`에서 회차별로 다른 실을 적용함(회차마다 실이 달라야 하는 경우 대응, 현재는
신규 등록에서만 지원 — 기존 시리즈 수정은 기존 "전체 회차 수정" 방식 그대로).

**1회성 예약 → 정기 예약 전환 (관리자 전용)**: `recurGroup`이 없는 기존 예약(지혜홀 제외)을 수정 모달로
열면 "정기 예약 (반복)" 체크박스가 보임(`openEditModal()`의 `canConvertRecur`, 비정기 체크박스는 수정 모달에서
항상 숨김). 체크하면 신규 등록과 같은 반복 유형·종료 날짜 입력과 회차 미리보기·실 재지정
(`checkEditAvail()`의 `isNewRecur` 경로 — 지금 예약 자신은 충돌에서 제외하려고 `editId`를 skipId로 넘김)이
나오고, 저장(`submitEdit()`의 `_isConvert` 분기) 시 **지금 예약이 첫 회차**가 되어 `recurGroup`·`recurType`·
`recurTotal`이 붙고 나머지 회차는 새 문서(`addDoc`)로 추가됨. 저장 직전 모든 회차의 확정 예약 충돌을 다시
확인해 하나라도 걸리면 아무것도 바꾸지 않고 중단. 시작일을 앞당기는 전환은 지원하지 않음. 추가되는 회차는
`확정` 상태로 바로 생성되므로 승인 메일 트리거(상태 변경 시에만 발송)는 타지 않음 — 의도된 동작.

**신청자 계정 이메일(`#e-user-email`, 관리자에게만 보임, 2026-11-04)**: 관리자가 "+ 예약 추가/수정"으로 대신 등록할 때 사용자의 계정 이메일을 넣으면 `userEmail`로 저장되어 그 사용자의 "내 예약"에 표시되고(이름 매칭이 아니라 이메일 기준), 그 사용자가 자기 예약으로 수정·취소할 수 있으며, 상태가 `대기`→`확정`으로 바뀔 때 승인 메일도 그 주소로 감(처음부터 확정으로 만든 예약은 메일 없음). `loginUsers`(예약 책임자 관리) 이름·이메일이 자동완성 목록으로 나오고, 예약 담당자 이름이 로그인 이력에 한 명만 있으면 이메일이 자동으로 채워짐(`autoFillUserEmail()`). 이메일은 소문자로 저장(규칙이 정확히 비교). 비워 두면 예전처럼 `userEmail`은 빈 문자열이고 담당자·청지기 **이름 매칭**으로만 "내 예약"에 잡힘(관리자 본인 이메일은 절대 기본값으로 넣지 않음 — 예전에 관리자 "내 예약"에 전부 뜨고 잘못된 승인 메일이 갔던 사고). 수정 시에는 관리자가 값을 **바꿨을 때만** 반영(시리즈 전체 수정이면 전 회차), 시리즈 연장으로 추가되는 회차도 같은 값을 따름.

## 예약 목록·상세의 신청자 이메일/실제 로그인 계정 표시
담당자·청지기 이름은 신청자가 자유롭게 입력하는 텍스트라 실제 신청 계정과 다를 수 있음(대필
신청 등) — 관리자가 이를 확인할 수 있도록 예약 목록(`renderList()`)의 담당자 칸 아래에 작은
글씨로 신청자 이메일(`r.userEmail`)을 함께 표시하고(`managerCellHtml()`), 예약 상세
(`openDetail()`)에는 "신청자 계정" 항목으로 이메일을 보여줌(`applicantAccountHtml()`, isAdmin
전용). `loginUsers` 컬렉션(문서 id=이메일, `trackLoginUser()`가 로그인마다 기록)에서 해당
이메일의 실제 로그인 계정 이름을 찾아(`findLoginUser()`) 담당자·청지기 이름과 다르면 주황색
"⚠ 실제 로그인 계정 이름: OOO"로 강조 표시. `loginUsers`는 `loadData()`에서 관리자 로그인 시
`loginUsersCache`로 실시간 구독됨(예약 목록 페이지에서만 재렌더링 트리거). `userEmail`이 빈
예약(관리자 수기 등록·CSV 가져오기)은 "(로그인 계정 없음 — 관리자 등록/CSV)"로 표시.

## 예약 변경·취소 신청 관리 (index.html)
"예약 변경·취소 신청" 페이지(`renderChangeRequests()`)는 왼쪽 목록(`#cr-list`, `.cr-row` — 공간·날짜·
신청자·처리 상태만 간단히)과 오른쪽 상세(`#cr-detail`, `renderChangeReqDetail()` — 모임명·요청 내용·
변경 장소 입력·처리 메모·신청자 연락처·문자/카카오 발송 등 전체 정보) 2단 레이아웃(`.cr-split`)으로
구성됨. 목록 행 클릭 시 `selectChangeReq(id)` → `selectedChangeReqId` 갱신 → 목록·상세 함께 재렌더링.
신청 후 24시간 이내(`isRecentChangeReq()`)인 건은 목록에서 다른 배경색 + "NEW" 표시로 강조됨. 처리
메모 textarea에 포커스가 가 있는 동안은 Firestore 실시간 갱신에 의한 재렌더링을 스킵함(입력 중인
내용 유실 방지) — 이 textarea가 `#cr-detail` 안으로 옮겨졌으므로 가드 조건도 `#cr-detail` 기준으로
확인함.

## 예약 변경·삭제 이력 (복구, 2026-11-13)
잘못 수정·삭제한 예약을 되돌리기 위한 기능. **서버가 기록**하므로 어느 화면·경로(관리자 수정, 일괄 변경, CSV, 사용자 수정, 삭제)에서 바꿨든 동일하게 남음.
- `functions/index.js`의 `recordReservationRevision`(`reservations/{id}` onDocumentWritten) → `reservationRevisions/{eventId}`. 수정: `changes[{k, from, to, fromMissing, toMissing}]`(바뀐 필드만, `history`·`processedAt`·`updatedAt`만 바뀐 건 기록 안 함 — `functions/lib/revision.js`의 `diffReservation`), 삭제: `before`(문서 전체). 공통: `reservationId`·`kind`('수정'|'삭제')·`changedAt`·`summary`(공간·날짜·시간·목적 등)·`recurGroup`. 새로 만든 예약은 기록 안 함. 이력은 지우지 않음
- 규칙: `reservationRevisions`는 관리자만 읽기, 쓰기 불가(`write: if false`, Admin SDK만). 테스트는 `tests/`에 추가
- 화면: 드로어 '기타 관리 > 🕘 변경·삭제 이력 (복구)'(`go('revisions')`, `renderRevisions()`) — 최근 300건, 전체/삭제만/수정만 칩. 예약 상세의 '🕘 변경 이력' 버튼(`openRevisions(id)`)은 그 예약 1건의 이력만 보여줌. 같은 `recurGroup`·같은 종류·2분 이내의 이력은 한 묶음(정기 예약 일괄 변경 → 한 번에 복구)
- 복구(`restoreRevGroup`): **수정**은 그때 바꾼 필드만 변경 전 값으로 되돌림(그 뒤 다른 필드를 고친 건 유지), **삭제**는 같은 문서 id로 `setDoc` 재생성. 복구 후의 모습을 가상으로 만들어(같은 묶음끼리 자리 바꾸는 경우 포함) 공간·날짜·시간·상태를 건드리는 건은 다른 예약과 겹치는지 먼저 확인하고, 겹치면 전체를 복구하지 않음. 복구 자체도 새 이력으로 남으므로 되돌릴 수 있음. 복구 시 `history`에 "변경·삭제 이력에서 복구 (관리자)" 추가. 이미 변경 전 상태(수정)·이미 존재(삭제)이면 "이미 복구됨"으로 표시
- 주의: 상태가 '확정'으로 돌아가는 복구는 승인 메일 트리거(`onReservationUpdated`)가 다시 발송할 수 있음(확인 창에 안내). 삭제된 '대기' 예약을 복구하면 관리자 신규 신청 알림(`onReservationCreated`)이 다시 올 수 있음. 기록은 이 기능을 배포한 시점 이후 변경분부터

## 예약 수정·취소·승인 검증 규칙 (2026-11-18 점검)
- **수정 화면에서 상태를 '취소'로 저장**(관리자)하면 `submitEdit()` 맨 앞에서 `cancelFromEditModal()`로 빠져 **입력 검증·시간 충돌 검사 없이 상태만 '취소'로** 바꿈(history 기록). 예전엔 담당자·청지기 연락처·인원·목적이 비어 있는 예약(CSV·수기 등록)이나 이미 시간이 겹쳐 쌓인 예약은 "필수 항목을 입력해 주시기 바랍니다"/"이미 확정된 예약이 있습니다"로 취소가 안 됐음. 취소할 때는 수정 화면의 다른 입력 내용은 저장하지 않음
- **정기·비정기·연박 예약 취소 범위 묻기(2026-11-18)**: 같은 `recurGroup`에 이 회차 이후로 남은 회차가 있으면 취소 때마다 `#modal-cancel-scope`(`askCancelScope()`)가 "이 예약만 취소 / ○/○부터 이후 전체 취소(N건)"를 물음 — **"전체"는 취소를 신청한 날짜부터 이후 회차뿐**이고 이미 지난 앞 회차는 건드리지 않음(`cancelScopeCandidates()`). 수정 화면의 '전체 N회 모두 수정' 체크박스를 켜지 않아도 됨. 적용 경로: 수정 화면 상태 취소(`cancelFromEditModal`)·대시보드/상세 '취소'(`rejectR`, 범위 → 사유 순)·사용자 '예약 취소'(`cancelR`). 마지막 회차이거나 정기가 아니면 묻지 않고 기존 확인만. 일괄 취소(`rejectGroup`)·선택 취소는 그대로. 공통 처리는 `applyCancel()`
- 저장 후 상태가 취소·반려인 예약은 자리를 차지하지 않으므로 수정 저장(`submitEdit` 단건)·일정수정(`saveQuickEdit`/`checkQuickEditAvail`)에서 시간 충돌 검사를 하지 않음
- 정기 예약 "전체 N회 모두 수정"에서 회차를 함께 옮길 때(예: 전체를 한 주 뒤로) 충돌 검사는 `noConflictEx(…, skipIds)`로 **같이 옮겨지는 같은 시리즈 회차를 제외**하고 함(예전엔 옮기기 전 자리의 다음 회차와 겹쳐 충돌로 오판)
- **승인(`approve`·`approveGroup`)은 같은 공간·시간에 이미 확정된 예약이 있으면 막음**(예전엔 검사가 없어 대기 예약 둘을 모두 승인하면 중복 확정이 가능했음). 일괄 승인은 겹치는 회차만 제외하고 나머지를 승인, 안내에 제외 건수 표시

## 예약 상세의 동작 버튼·일정/공간 변경·"확인 필요" 카드 (2026-11-18)
- **예약 상세(`openDetail`) 관리자 버튼을 동작 중심으로 재배치**: 윗줄 `승인`(대기)·`📅 일정 변경`·`🏛 공간 변경`·`취소`(대기·확정, `rejectR` → 범위 → 사유)·`📨 문자`·`💬 카카오`(확정), 아랫줄 작은 버튼 `✏️ 전체 수정`(예전 수정 모달)·`이 정보로 추가 예약`·`🕘 변경 이력`·`삭제`
- **일정 변경(`openQuickEdit`/`saveQuickEdit`)**: 날짜·시간만 바꾸는 빠른 창. 정기·비정기·연박이면 적용 범위 라디오 `이 예약만 / ○/○부터 이후 전체 변경(N건)`이 나오고(`#qe-scope`), 이후 전체는 날짜를 **같은 일수만큼 이동**+시간 일괄 변경. 계산·충돌 판정은 `quickEditPlan()`(미리보기 `checkQuickEditAvail()`와 저장 공유) — 같이 옮겨지는 같은 묶음 회차는 충돌에서 제외(`noConflictEx`), 하나라도 확정 예약과 겹치면 전체 저장을 막음. 이미 취소·반려된 회차는 충돌 대상 아님. 저장 후 확정 예약이면 `#modal-reschedule-msg`(변경 안내 문자 작성 팝업, 제목 '예약이 변경됐습니다')을 바로 띄움(`lastRescheduleIds`)
- **공간 변경(`openRoomChange`/`saveRoomChange`, `#modal-room-change`)**: 공간 select + 적용 범위(이 예약만/이 날짜부터 이후 전체) + 가용성 미리보기(`roomChangePlan()`/`checkRoomChange()`). 이후 전체에서 일부 회차가 새 공간의 확정 예약과 겹치면 **가능한 회차만 변경하고 충돌 회차는 현재 공간 유지**(공실 배정 `assignRoom`과 같은 방식, 안내 표시). history에 "공간 변경: A → B" 기록, 확정 건은 변경 안내 문자 팝업
- **오늘 화면 "확인 필요" 카드(`#ds-issues`, `renderDashIssues(today)`)**: 오늘 이후 대기·확정 예약만 검사해 ①같은 공간·시간에 겹친 **중복 확정**(빨강) ②**공간 미배정**('공실 희망', 빨강) ③**정보 누락**(담당자·청지기·청지기 연락처, 아이엠홀·지혜홀 제외하고 인원·목적) ④**대기 지연**(이용일 3일 이내이거나 접수 후 3일 넘게 대기)을 모아 8건까지 표시(정기 예약은 묶음으로 한 줄), 누르면 해당 예약 상세. 승인 대기 카드 바로 아래(모바일 순서도 같음). 기준을 바꿀 땐 `renderDashIssues()` 한 곳만 수정

## 변경·취소 신청 ↔ 실제 예약 연결 (2026-11-18)
신청서에 적힌 공간·날짜가 실제 예약과 다를 수 있어(예: 신청서 '505' vs 예약 '506호') **검색으로 후보를 찾아 관리자가 골라 연결**함. 자동 확정은 하지 않음(엉뚱한 예약 취소 방지).
- 변경·취소 신청 상세(`renderChangeReqDetail`)에 "연결된 예약" 블록(`crLinkedBlock()`): 연결 전에는 비슷한 예약 최대 3건을 추천으로 보여주고(점수 40 이상) 누르면 연결, "🔍 예약 찾기"는 `#modal-cr-link`(`openCrLink`/`crlSearch`) — 입력이 없으면 신청 날짜 앞뒤 60일 안의 대기·확정 예약을 비슷한 순으로, 입력하면 이름·기관·모임명·호수·날짜(띄어쓰기로 여러 단어, 모두 포함)로 검색. 정기·비정기 묶음은 신청 날짜에 가장 가까운 회차 하나만 보여주고 회차 수 표시
- 점수(`crScore`): 날짜 일치 50/±1일 30/±3일 15, 공간 일치 30(비슷 25), 이름(신청자·담당자 ↔ 예약 담당자·청지기) 일치 40(비슷 20), 모임명 일치 25(비슷 10), 시작 시간 일치 10. 90점 이상은 '추천' 표시
- 연결하면 `changeRequests.linkedReservationId`(+`linkedAt`·`linkedBy`)에 저장 → 같은 블록에서 `상세`·`📅 일정 변경`·`🏛 공간 변경`·`예약 취소`·`다른 예약으로 변경`·`연결 해제`. 처리(`crAct`)하면 신청이 자동으로 '처리완료'가 됨: 취소는 범위(`askCancelScope`)→사유→취소 후 안내 문자 작성 여부 확인(`openChangeSmsModal`), 일정·공간 변경은 저장될 때 `crMarkDoneIfLinked()`(창을 열고 10분 안에 같은 예약을 저장했을 때만). 규칙은 변경 없음(관리자는 `changeRequests` 수정 가능)

## 예약 목록 검색 (시간대 필터)
`renderList()`의 검색바에는 이름·공간·기관·기간(날짜 범위) 외에 **시간대 필터**(`#ftime-s`/`#ftime-e`,
전역 `SLOTS` 배열로 채워진 select, 07:00~22:00 30분 단위)가 있음 — 선택한 시간대와 겹치는 예약만
표시(`r.end > fts`, `r.start < fte`로 각각 필터링, `noConflict`의 겹침 판정과 동일한 방식). 하나만
선택해도 동작(그 이후/이전 전체로 열린 범위 취급). `resetListFilter()`도 함께 초기화함.

## 선택한 예약들의 연락처 일괄 복사
예약 목록에서 여러 건을 체크박스로 선택 후 "📨 선택 문자"/"💬 선택 카카오"(`openBulkSmsModal`)를
열면, 청지기 연락처(`stewardTel`)가 2명 이상이면 문자 작성 모달의 연락처 바에 "📋 번호 전체 복사"
버튼이 노출됨 — `smsBulkContacts`(중복 tel 제거된 `[tel, name]` 배열)를 쉼표로 이어붙여
클립보드에 복사(`copyAllSmsContacts()`), 문자 앱 수신자란에 붙여넣어 여러 명에게 한 번에 발송하기
위함. 단건 문자(`openSmsModal`)·변경요청 문자(`openChangeSmsModal`)에서는 이 버튼이 숨겨짐.

**공간별 추가 안내 자동 첨부**: 확정·변경 안내 문자/카카오(`renderSmsBody()`, `renderBulkSmsBody()`,
`openChangeSmsModal()`) 맨 끝(푸터 뒤)에 예약 공간에 따라 안내가 붙음(`MSG_ROOM_NOTICES`/`roomNoticesFor(rooms)`):
5층 소그룹실(`/^5\d{2}호$/` — 505~511호)이면 "예약 이용 시 5층 탕비실도 이용 가능합니다." + 탕비실 이용 링크
(`PANTRY_NOTICE`, https://m.site.naver.com/2jvWE), 샤론홀이면 "샤론홀 내 장비 이용 방법을 안내드립니다" + 링크(`SHARON_NOTICE`,
https://m.site.naver.com/2jCxh). 정기 시리즈·일괄 선택은 포함된 공간에 해당하는 안내를 모두 붙이고(공간이 섞이면 여러 개),
**취소 안내에는 붙이지 않음**. 예약 상세의 "📨 문자"/"💬 카카오" 버튼은 정기 예약이면 "전체 시리즈 일정 포함"이 **기본으로 체크된 상태**로 열림(`openSmsModal(id, type)`의 `seriesDefault` 기본 true — 예전엔 상세 버튼이 false를 넘겨 매번 직접 체크해야 했음, 이번 회차만 안내하려면 체크 해제). 안내를 바꾸거나 다른 공간을 추가할 땐 `MSG_ROOM_NOTICES` 한 곳만 수정.

## 정기 예약 날짜 생성 규칙 (`generateAvailDates`)
매주/격주/매달 회차 날짜는 **시작 날짜를 기준점으로 간격만큼(매주 7일·격주 14일) 앞으로
진행**하며 생성됨(`generateAvailDatesCore()`) — 입력한 종료 날짜에 맞춰 간격을 조정하거나
역산하지 않음. 종료 날짜가 그 간격에 정확히 맞아떨어지지 않아도(예: 격주 시작일 기준으로
종료 날짜가 짝이 안 맞는 날) **종료 날짜 자체는 항상 예외적인 마지막 회차로 포함됨** —
`generateAvailDates()`가 core 결과 끝에 종료 날짜가 없으면 그대로 덧붙임(마지막 회차만
직전 회차와의 간격이 14일이 아닐 수 있음, 반복 규칙에 억지로 맞추기 위해 사용자가 지정한
종료 날짜를 빼지 않음). 이 로직 하나로 신규 등록·시리즈 종료일 연장·CSV 가져오기·가용성
검색 등 정기예약 날짜를 만드는 모든 경로에 동일하게 적용됨. 신청 폼(`checkAvail()`)과 관리자
"+ 예약 추가" 모달(`checkEditAvail()`)의 정기 예약 미리보기에는 마지막 회차가 이런 예외
회차인지 참고용으로 안내하는 문구(`recurMismatchNote`, `generateAvailDatesCore()`로 판별)를
표시함.

## 정기 예약 (allSeries) 처리
- `recurGroup` 필드로 같은 시리즈 예약들이 연결됨
- 수정 모달에서 "전체 N회 모두 수정" 체크박스(`e-all-series`) 선택 시 allSeries 모드
- "적용 시작일"(`e-series-from-date`, 기본값 현재 수정 중인 회차의 날짜)을 지정하면 그 이전 회차는 그대로 두고 이후 회차만 수정됨 (예: 6/6~10/17 시리즈에서 7/25부터만 공간·시간 변경)
- "시작 날짜 변경"(`e-series-start-date`)·"종료 날짜 변경"(`e-series-end-date`)으로 시리즈 자체의 기간을 앞/뒤로 늘리거나 줄일 수 있음 — 앞당기면/늘리면 회차 추가, 미루면/줄이면 회차 삭제. 시작일 앞당김은 `generatePriorAvailDates(anchorDate, targetStart, recur, weekdays)`로 계산하는데, 이때 반드시 시리즈의 **실제 첫 회차 날짜**를 기준점(anchor)으로 삼아 과거 방향으로 역산함 (사용자가 입력한 날짜를 기준점으로 앞으로 계산하면 매주/매달 패턴의 요일이 어긋날 수 있음) — 종료일 연장은 기존처럼 `generateAvailDates(lastDate, newEndDate, ...)`로 실제 마지막 회차 날짜를 기준점 삼아 정방향 계산
- `dateDeltaMs`로 날짜 이동 delta 계산, `getEffDate(x)`로 각 건의 이동된 날짜 반환
- 공간(`room`)은 수정 폼의 공간이 지금 열린 회차의 원래 공간과 같으면(`roomChanged = room !== r.room`이 false) 회차별 기존 공간을 그대로 유지(`getEffRoom(x)`) — 회차마다 공간이 다른 시리즈(예: 대부분 508호, 일부만 507호)에서 목적·담당자 등 다른 필드만 일괄 수정해도 공간이 한 곳으로 뭉개지지 않음. 공간을 실제로 다른 걸로 선택했다면 의도적인 일괄 변경으로 보고 전체 회차에 그 새 공간을 적용함
- 충돌되는 건은 제외하고 가능한 건만 업데이트, 충돌 건은 모달로 안내
- 대안 공간 추천 기능 포함

### 선택 회차만 일괄 일정 변경 (개별 회차 예외)
"전체 N회 모두 수정"(시리즈 전체)과 별개로, 예약 목록에서 체크박스로 고른 **개별 회차들만** 요일·
시간·공간을 한꺼번에 바꾸는 기능(`openBulkRescheduleModal()`/`submitBulkReschedule()`, 일괄 선택
바의 "📅 선택 일정 변경")도 있음 — recurGroup 여부와 무관하게 선택된 문서들에 직접 적용됨. "요일
변경"은 각 건을 그 건이 속한 주(일~토) 안에서 지정한 요일로 옮기는 방식(`target - d.getDay()`만큼
날짜 이동)이라, 서로 다른 요일의 회차를 한 번에 선택해도 각자 자기 주 기준으로 이동함(예: 매주
화·목 시리즈에서 화요일 회차만 선택해 수요일로 변경). 시간·공간은 선택 시에만 해당 값으로
일괄 교체되고 비워두면 기존 값 유지. 저장 전 선택 항목 밖의 기존 확정 예약과의 충돌, 그리고
선택 항목끼리 이동 후 서로 겹치는지까지 모두 확인 후 하나라도 걸리면 전체 저장을 막음. 요일·
시간·공간 select를 바꿀 때마다 `checkBulkReschedule()`이 건별로 "날짜(요일) 시간 · 공간 — ✓ 가능/
✗ 충돌" 미리보기(`#br-preview`)를 바로 보여줘서 저장 전에 확인 가능 — 미리보기와 실제 저장
(`submitBulkReschedule()`) 모두 `computeBulkRescheduleTargets()`/`findBulkRescheduleConflicts()`를
공유해 같은 기준으로 판정함. 저장 성공 시 예약 승인 때와 같은 방식으로 "변경 안내 메시지를 바로
작성하시겠습니까?" 팝업(`#modal-reschedule-msg`)이 뜨고, 문자/카카오 선택 시 방금 변경된 건들
기준으로 `openBulkSmsModal(type, 'change', lastRescheduleIds)`가 열림 — `smsBulkMode`
(`'confirm'`|`'change'`)에 따라 `renderBulkSmsBody()`가 "[예약확정 알림]"/"[예약변경 알림]" 중
맞는 문구를 사용함.

## 예약 목록 체크박스 선택 (`getSelectedIds()`)
정기 예약 그룹은 헤더 체크박스(`.group-sel-btn`, 접힌 상태에서도 시리즈 전체를 한 번에 선택)와,
펼쳤을 때 회차별 체크박스(`.row-chk[data-group]`) 두 단계로 선택 가능. **그룹이 펼쳐져 있으면
개별 체크박스 상태가 항상 우선**함 — 헤더로 전체 선택 후 일부 회차만 체크 해제하면 그 회차는
선택에서 제외됨(`getSelectedIds()`가 `expandedGroups`를 확인해, 펼쳐진 그룹은 DOM의 개별 체크
상태 기준으로 다시 필터링). 그룹이 접혀 있으면 개별 체크박스가 없으므로 헤더 체크 = 시리즈
전체 선택으로 취급. `onRowCheck()`이 개별 체크박스를 누를 때마다 그 그룹의 헤더 체크박스를
전체/일부(indeterminate)/없음 상태로 동기화하고 `_selectedGroupIds`도 함께 갱신함 — 반대로
`toggleGroupSel()`은 헤더를 누르면 펼쳐진 개별 체크박스들도 그 상태로 맞춰줌.

**그룹이 접힌 상태에서 "시리즈 전체 선택"은 `reservations`를 recurGroup으로 다시 조회하는 게
아니라, 그룹 헤더 체크박스의 `data-ids`(현재 검색·날짜 필터에 걸려 실제 화면에 렌더링된 회차
id만 담김, `renderList()`의 `groupRows()`가 필터링된 `data` 기준으로 채움) 값을 그대로 사용함.**
recurGroup으로 다시 조회하면 날짜 필터 범위 밖(예: 시작 날짜를 10월로 좁혔는데 9월 회차까지)의
회차까지 선택에 딸려 들어가는 문제가 있었음 — 화면에 보이는 회차만 정확히 선택되도록 이 방식을
씀.

## 예약 목록의 "일정수정"(빠른 수정) 모달
정기 예약 그룹을 펼쳤을 때 각 회차 행의 "일정수정" 버튼(`openQuickEdit(id)` → `#modal-quick-edit`)은
그 회차 하나만 날짜·시간을 빠르게 바꾸는 용도 — 관리자 "+ 예약 추가/수정" 모달과는 별개의 경로임.
과거엔 이 경로가 다른 확정 예약과의 충돌 여부를 전혀 확인하지 않고 바로 저장돼서, 같은 실에 시간이
겹치는 확정 예약이 두 건 이상 쌓이는 실제 사고가 있었음(508호 등에서 발견) — 지금은 날짜·시간을
바꿀 때마다 `checkQuickEditAvail()`이 같은 실의 확정 예약과 겹치는지 미리 보여주고, `saveQuickEdit()`
저장 시에도 `noConflict(r.room, date, start, end, _quickEditId, true)`로 재확인해 충돌하면 막음.

### 정기 예약 복수 요일 (예: 매주 화·목)
- 신청 폼에서 반복 유형이 "매 주"일 때만 요일 체크박스(`m-recur-weekday-list`, 시작 날짜의 요일은 항상 포함되어 해제 불가)로 요일을 추가 선택 가능 — `recurSelectedWeekdays` 전역 Set으로 관리
- 2개 이상 선택 시에만 `generateAvailDates(sd, ed, recur, weekdays)`의 4번째 인자(`weekdays` 배열)를 사용해 선택된 요일 전체를 매주 반복 생성 — 1개(기존 단일 요일)면 `weekdays`를 넘기지 않아 기존 "시작일로부터 7일 간격" 로직 그대로 동작(하위 호환)
- 예약 문서에 `recurWeekdays: [2,4]`(0=일~6=토)와 `recurType: '매 주(화·목)'`처럼 사람이 읽을 수 있는 라벨을 저장 — `recurType` 문자열에 "격"/"달"이 없으므로 기존 `recurType?.includes('격')` 같은 판별 로직과 호환됨
- 관리자 수정 모달의 "전체 N회 모두 수정" 중 시리즈 **연장** 시에도 `r.recurWeekdays`를 `generateAvailDates`에 그대로 전달해 화·목 등 복수 요일 패턴이 깨지지 않게 함 (시리즈 단축은 단순 삭제라 영향 없음)
- 신청 폼의 "제외할 날짜" 기능(`renderRecurExcludeList`)과 함께 동작 — 복수 요일로 생성된 날짜 목록에서도 개별 회차를 체크 해제해 제외 가능

## 접근 제어
- `ADMIN_EMAILS = ["hyyoo9683@gmail.com"]` — 관리자
- `ALLOWED_DOMAIN = "suwoncca.org"` — 허용 도메인
- `allowedUsers` 컬렉션 — 외부 허용 계정
- `curUser` (로그인 객체), `isAdmin` (관리자 여부) — 전역 변수

### 서버 측 권한 (firestore.rules)
화면의 권한 확인과 별개로 Firestore 규칙에서 동일하게 강제함. 새 기능 추가 시 규칙도 함께 수정할 것.
- `isAdmin()` = 주 관리자 이메일 또는 `admins/{email}` 문서 존재
- `isMember()` = 관리자 또는 `@suwoncca.org` 계정 또는 `allowedUsers/{email}` 문서 존재 (예약 신청·내 예약)
- **인트라넷은 관리자 전용**: `portal.html`과 인트라넷 페이지(notice·venue·quotation·checkouts·event-checklist·manager-checklist·checklist-view)는 `isAdminAccount()`(주 관리자 또는 `admins` 문서)로 입장을 막고, 규칙도 공지 쓰기·대관 신청·퇴실 기록·견적서·체크리스트·변경 신청을 `isAdmin()`으로 제한. 일반 `@suwoncca.org` 직원은 예약 시스템(index.html)만 사용
- 예약: 사용자는 본인 이메일(`userEmail`)로 '대기' 상태 신청, 본인 예약만 수정·취소·삭제(상태는 유지 또는 '취소'만). 승인·반려·타인 예약은 관리자만
- `admins`, `allowedUsers`는 본인 문서만 `getDoc`으로 확인 가능 (목록 조회는 관리자) → 로그인 시 `getDocs` 대신 `getDoc` 사용
- `siteContent`(홈페이지·FAQ 등) 쓰기는 관리자만
- 규칙 테스트: `tests/` (`cd tests && npm install && npm test`, Java 필요). GitHub Actions `rules-test.yml`이 배포 브랜치 외 push·PR에서 자동 실행
- 배포 시 공개 제외: `firebase.json`의 hosting.ignore (숨김 파일, CLAUDE.md, firestore.rules, tests 등)

## 셀프 예약 불가 공간 (아이엠홀·지혜홀)
- `index.html`의 `SELF_SERVICE_EXCLUDED_ROOMS = ['아이엠홀', '지혜홀']` — 일반 사용자 예약 신청 칩(`buildRoomChips()`)에서 제외됨(이름에 "로비"·"탕비실"이 들어간 공간 — 5층 탕비실 등 — 도 `isSelfServiceExcluded()`의 정규식으로 항상 제외, 2026-11-10 탕비실 추가. 신청 칩뿐 아니라 공간 안내·가용성 검색·홈 검색·`venue-spaces.html`에서도 숨김, 관리자 "+ 예약 추가" 모달과 공간 관리에서만 보임. 관리자용 예약 현황(`weekly-calendar.html`)에는 `CATS`의 '5층 탕비실' 분류(5층 소그룹실 바로 아래, 2026-11-10)로 나오고 주간 보기는 왼쪽 목록에 섞여 나옴 — 사용자 보기에는 안 나옴. 단 firestore.rules는 방 이름을 검사하지 않아 화면만 막는 것임)
- 관리자 전용 예약 등록·수정 모달(`editChipsHtml()`)에는 모든 공간이 그대로 노출되므로, 관리자가 대관 신청·상담 이후 받은 예약을 수동으로 등록 가능
- 아이엠홀: venue.html 대관 신청 대상에 포함됨(다른 시간제 공간과 함께 선택 가능) — "예약으로 등록"으로 실제 예약 생성 가능. quotation.html 견적 계산에는 아직 아이엠홀 항목이 없어, 견적서는 여전히 관리자가 별도로 작성
- 지혜홀(숙박): `jihye-apply.html`에서 신청서 접수 → `venue_requests` 컬렉션에 저장 (venue.html 숙박 항목과 동일한 필드 구조: `dateIn`, `nights`, `rooms`, `eventDate`, `eventName`)
- 두 공간 모두 `spaces` 컬렉션에 문서로 등록되어 있어야 예약 등록이 가능 — **공간 관리(관리자) 페이지에서 관리자가 직접 추가해야 함**
- 예약 목록 페이지의 **"📥 CSV 가져오기"**로 구글 시트 붙여넣기 일괄 등록 가능 (`detectCols()`가 헤더 텍스트로 컬럼 자동 인식). 아이엠홀 세부사항(공연명/행사명, 리허설 시작·종료, 관객 수, 사용하는 실, 주차, 기타) 컬럼도 헤더에 해당 단어가 포함되면 자동 인식되어 함께 저장됨

## 대관 신청 (venue.html) 공간 복수 선택
`selectSpace(space)`가 `selectedSpaces`(모듈 전역 배열)를 토글함 — 아론홀·샤론홀·아이엠홀(모두
hourly)은 몇 개든 함께 선택 가능하고, 선택된 공간들의 `stdEquip`/`paidServices`를 합쳐서
(`mergedVenueInfo()`, 중복 제거) 폼에 보여줌. 지혜홀(lodging)은 날짜 모델(`dateIn`/`nights`)이
hourly의 `dates[]`와 전혀 달라 **항상 단독 선택으로 강제**됨(지혜홀 선택 시 다른 선택 초기화,
반대로 hourly 공간 선택 시 지혜홀 선택 해제). 저장 시 `data.spaces`(선택된 전체 배열)와
`data.space`(spaces[0], 하위 호환용 대표 공간) 둘 다 기록. 목록 카드에는 `spaces`를 쉼표로
나열해서 표시.

## 대관 신청 → 예약 등록 연동 (venue.html)
`venue_requests` 문서의 상태가 "승인"이면 상세 화면에 "📅 예약으로 등록" 버튼이 뜨고, 누르면
`registerAsReservation(id)`가 신청서 내용으로 `reservations` 문서를 **확정** 상태로 직접 생성함:
- 아론홀·샤론홀·아이엠홀(hourly): `dates`(복수 날짜·시간 배열, 없으면 `eventDate`/`timeStart`/`timeEnd`)의
  각 항목마다 문서 하나씩 생성. 2건 이상이면 `recurGroup: venue_<timestamp>_<공간명>`, `recurType: '비정기'`로 묶음
- 지혜홀(lodging): `dateIn`부터 `nights`박 **+ 체크아웃 당일**까지 매일 문서를 생성(index.html
  지혜홀 규칙과 동일하게 항상 N+1일치), `start`/`end`는 `00:00`~`23:59` 고정, `recurType: '연박'`,
  `jihyeRooms`/`checkinTime`/`checkoutTime`도 함께 채움
- **공간이 여러 곳 선택된 신청**은 `spaces` 배열의 공간마다 위 로직을 반복해 공간별로 별도
  문서(공간별 별도 recurGroup)를 생성 — 예: 아론홀+아이엠홀 2곳 선택 시 같은 날짜·시간으로 두
  공간 각각에 예약이 생성됨
- 공통 매핑: `type: r.orgName`(내부 기관 분류 체계와 무관하게 외부 기관명을 그대로 씀),
  `managerName`/`stewardName` 모두 `r.managerName`, `stewardTel: r.tel`, `people: r.headcount`,
  `purpose: r.eventName`, `userEmail: ''`(관리자 대신 등록이라 신청자 이메일 없음 — index.html의
  "+ 예약 추가"와 같은 이유)
- 저장 전 `checkRoomConflicts()`로 **공간마다 각각** 기존 **확정** 예약과 겹치는지 확인, 하나라도
  겹치면 전체 등록을 막음(index.html의 `noConflict` 겹침 판정과 동일한 기준)
- 생성된 문서 id들을 `venue_requests.reservationIds` 배열에 기록해 이미 등록된 신청은 카드·상세에
  "✓ 예약 N건 등록됨"으로 표시됨. **자동으로 실행되지 않음** — 상태를 "승인"으로 바꾸는 것만으로는
  예약이 생성되지 않고, 관리자가 이 버튼을 직접 눌러야만 생성됨(중복 생성 여부를 관리자가 판단하고
  통제하도록 의도적으로 수동 트리거로 설계). 이미 등록된 신청도 "다시 등록"으로 추가 생성 가능(기존
  예약은 삭제되지 않고 그대로 남음)
- 신청서 자체는 상세 화면 "🗑 삭제"(`deleteRequest()`)로 삭제 가능 — `venue_requests` 문서만
  지워지고, 이미 발행된 `quotations`나 이미 생성된 `reservations`는 그대로 남음(연동만 끊어짐)

## 예약 이메일 알림 (Cloud Functions)
현재는 **1단계(기반 구조) + 2단계(예약 승인 이메일)**까지만 구현됨. 변경·취소 메일, 관리자용/내부기관용 주간 리포트는 아직 미구현 (구조만 고려, 아래 "다음 단계" 참고).

- `functions/index.js` — Firestore `reservations` 컬렉션 트리거 (Cloud Functions 2세대)
  - `onReservationUpdated`: `status`가 (확정이 아니었다가) **`확정`으로 바뀔 때만** 예약 책임자에게 승인 이메일 발송. 상태 외 필드만 바뀐 경우, 이미 확정 상태가 재저장된 경우는 무시
  - CSV 가져오기·표 직접 입력처럼 문서가 **생성 시점부터** `확정` 상태인 경우는 대상에서 제외 (대량 과거 데이터 이관 시 메일이 무더기로 나가는 걸 막기 위한 의도적 범위 제한)
  - `sendTestEmail`: 관리자 전용 콜러블 함수, 테스트 메일 발송용 (서버 측에서 `ADMIN_EMAILS` + Firestore `admins` 컬렉션으로 관리자 여부 재검증)
  - 발송 대상은 예약 데이터의 `userEmail` 필드 (셀프 예약은 로그인 계정 이메일이 자동 저장됨). 관리자가 표 직접 입력으로 등록할 때는 `이메일` 칸(선택 입력)에 채워야 발송 대상에 포함됨
- `functions/lib/templates.js` — 승인·변경·취소 이메일이 공유하는 공통 템플릿(`renderReservationEmail(type, reservation)`, HTML+텍스트 동시 생성). 현재는 `type === '확정'`만 실제 내용 반환, 그 외는 `null`
- `functions/lib/resendClient.js` — Resend 발송 래퍼. 발신 주소는 `RESEND_FROM_EMAIL` 환경변수(기본값: Resend 테스트 주소 `onboarding@resend.dev`, 본인 계정으로만 발송 가능)
- `functions/lib/emailLog.js` — **`emailLogs` 컬렉션**으로 중복 발송 방지 + 발송 이력 관리
  - 문서 ID = `eventKey` (예: `reservation_<id>_approved_<Cloud Functions event.id>`) — `event.id`는 동일 이벤트가 재전달돼도 값이 유지되므로, `ref.create()`가 두 번째 시도에서 실패하며 자연스럽게 중복 발송이 막힘
  - 필드: `eventKey, reservationId, emailType, recipient, recipientType, status(pending/sent/skipped/failed), createdAt, sentAt, failedAt, errorMessage, retryCount, providerMessageId`
  - Firestore 보안 규칙에 `emailLogs`가 없어 클라이언트는 읽기/쓰기 모두 기본 차단(default-deny) — Admin SDK(Cloud Functions)만 접근
  - 이메일 발송 실패는 `markFailed`로 로그만 남기고 예외를 던지지 않음 — 예약 승인(`updateDoc`) 자체는 이미 끝난 후에 실행되는 별도 트리거라 이메일 실패가 예약 처리에 영향을 주지 않음
- 환경변수(`functions/.env`, 로컬 전용 — `.env.example` 참고): `RESEND_API_KEY`, `RESEND_FROM_EMAIL`(선택), `APP_BASE_URL`(선택, 기본값 `https://iamreservation.web.app`), `ADMIN_NOTIFY_EMAIL`(선택, 아래 관리자 알림 수신 주소)
  - GitHub Secret `RESEND_API_KEY`(필수) / `RESEND_FROM_EMAIL`(선택)에 저장 → 배포 워크플로우가 매 배포 시 `functions/.env`로 기록 후 배포
  - 발신 주소는 `suwoncca.org` 서브도메인(예: `mail.suwoncca.org`) 인증 완료 후 `RESEND_FROM_EMAIL`로 교체
- 아직 구현하지 않은 것: 예약 변경/취소 메일(사용자 대상, 3단계), 관리자·내부기관 주간 리포트(4·5단계), 관리자 화면(발송 로그 조회·재발송·수신자 관리), 정기예약 전체승인(`approveGroup`) 시 회차별로 개별 메일이 나가는 부분(시리즈 단위 묶음 발송 미구현), "+ 예약 추가"로 관리자가 직접 확정 상태 예약을 생성하는 경우(현재는 대상 아님)

### 관리자 신규 신청 알림 (새 예약·변경취소·대관 신청)
사용자가 예약·변경취소·대관을 신청하는 즉시 관리자에게 이메일로 알림. 위 승인 메일(사용자 대상)과
반대 방향(관리자 대상) — 수신자·템플릿이 달라 `functions/lib/adminNotify.js`로 분리.
- `onReservationCreated`(`reservations` onCreate): `status === '대기'`로 생성된 문서만 대상(셀프 예약 신청) —
  관리자가 "+ 예약 추가"로 직접 등록한 건(보통 바로 `확정`)은 신청이 아니므로 제외
- `onChangeRequestCreated`(`changeRequests` onCreate): `reservation-change.html` 제출 시
- `onVenueRequestCreated`(`venue_requests` onCreate): `venue-apply.html` 제출 시
- 수신 주소: `ADMIN_NOTIFY_EMAIL` 환경변수, 없으면 주 관리자 이메일(`ADMIN_EMAILS[0]`)로 감
- `emailLogs`로 멱등 처리되는 것은 승인 메일과 동일(`eventKey` 접두사만 `reservation_..._new_`/`changereq_..._new_`/`venuereq_..._new_`로 구분)
- **정기·비정기 예약은 신청 단위로 알림 한 번**(2026-11-04): 신청 한 번에 회차(·공간)마다 문서가 생기므로 `onReservationCreated`는 `recurGroup`이 있으면 `reservation_group_<그룹>_lock`(emailLogs)을 먼저 잡은 문서 하나만 알림을 맡고 나머지는 종료 — 잡은 문서가 `collectSettledGroup()`으로 문서 수가 4초 간격 2회 연속 같을 때까지(최대 약 48초, 트리거 `timeoutSeconds: 120`) 기다려 전부 읽은 뒤 `summarizeReservationGroup()`으로 합쳐 "정기 N회, 첫날~마지막날" 형태로 이메일·푸시 모두 보냄. 복수 실 예약은 recurGroup이 없으면 실마다 따로 알림(범위 제한). 승인 메일(`onReservationUpdated`)은 여전히 회차별(시리즈 단위 묶음 미구현)
- **알림 채널은 2개(이메일·웹 푸시)가 서로 독립**(`notifyAdmin()`): 이메일(Resend)과 웹 푸시(FCM). 카카오톡 "나에게 보내기"·문자(알리고)는 서비스 중단으로 **2026-11-04 코드·화면·함수를 삭제**함(`kakao-auth*.html`·`lib/kakaoClient.js`·`lib/smsClient.js`·관련 callable). 채널마다 `emailLogs`에 `<eventKey>`(메일)/`<eventKey>_push` 키로 따로 멱등 처리. (배포 워크플로우에는 `KAKAO_*`·`ALIGO_*`·`ADMIN_NOTIFY_PHONE` 시크릿을 `.env`로 쓰는 줄이 남아 있으나 값이 없으면 건너뛰므로 무해 — 워크플로 파일은 토큰 권한상 이번에 안 건드림)
- **알림 설정 페이지**: `push.html`(관리자 전용, 드로어 '기타 관리 > 알림 설정') 하나 — 기기별 웹 푸시 켜기·테스트 알림·테스트 메일(`sendTestAdminEmail`)
- **웹 푸시(FCM)**: `push.html`(아이폰은 홈 화면에 추가한 아이콘으로 열어야 함 — `push.webmanifest`·`push-icon.png`)에서 기기별로 "알림 켜기" → 기기 토큰이 `adminPushTokens`에 저장됨(`registerAdminPushToken`/`unregisterAdminPushToken` 콜러블, Admin SDK 전용이라 rules 없음). `notifyAdmin()`이 신청 알림 문구(`pushText`)를 제목+본문으로 나눠 `sendPushToAdmins()`(`functions/lib/pushClient.js`)로 발송, 켠 기기가 없으면 `skipped`로 기록. 서비스 워커는 사이트 루트 `firebase-messaging-sw.js`(위치 고정). `push.html`의 `FCM_VAPID_KEY`는 비워 두면 Firebase 기본 키를 씀

### 보안 강화 (2026-11-04)
- **저장형 XSS 방어**: 공개 폼(`checkouts`·`changeRequests`·`venue_requests`)과 구성원이 쓰는 예약 필드는 관리자 화면에서 템플릿 문자열로 그려지므로, 값을 HTML에 넣을 때는 반드시 `esc()`(& < > " ' 이스케이프, 모든 HTML 페이지 상단에 `window.esc` 정의), inline 이벤트 핸들러 `'...'` 안에 넣을 때는 `jsq()`를 씀. 예약 문서를 읽어 들일 때는 `resDoc()`이 `recurGroup`의 특수문자를 `_`로 바꿈. **새 화면을 만들 때 사용자 입력값을 `${...}`로 바로 넣지 말 것**
- **firestore.rules**: 일반 사용자는 '대기' 예약만 내용 수정 가능, '확정' 예약은 `status→취소`(+`history`·`processedAt`)만 가능하고 삭제 불가. `loginUsers` 본인 문서는 허용 필드만. 공개 제출 폼은 로그인 없이 제출 가능(의도)하되 초기 상태 고정(`접수`/`대기`)·필드 수 제한. 테스트는 `tests/`
- **firebase.json 헤더**: `nosniff`·`Referrer-Policy`·`Permissions-Policy` 전체, 관리·로그인 화면은 `X-Frame-Options: SAMEORIGIN`(공개 달력 cal-public 등은 외부 삽입 가능성 때문에 제외). CSP·App Check는 미적용(인라인 스크립트 다수, 콘솔 키 필요)
- 콘솔에서 해야 할 것: Storage 규칙에서 `venue_requests/` 업로드 차단(큐시트 안 쓰는 중)

### 구글 로그인 점검 (2026-11-04)
간헐적 "로그인이 어렵다" 문의 대응으로 점검·보강한 내용(index.html `googleLogin()`·`friendlyAuthError()`·맨 위 앱 내 브라우저 배너):
- **앱 내 브라우저**: 구글은 WebView 로그인을 403(`disallowed_useragent`)으로 막음. 카카오톡만 처리하던 것을 네이버·다음·밴드·페이스북·인스타그램·라인·카카오스토리까지 감지(`window.__inApp`/`__inAppStrict`)하고, 맨 위 배너 + 로그인 버튼에서 "크롬·사파리로 열어 달라"고 안내(안드로이드는 Chrome intent로 자동 이동, 주소 복사). WebView 추정(`; wv)`·iOS에서 Safari 토큰 없음)은 오탐 가능성이 있어 배너만 보이고 로그인은 막지 않음
- **리다이렉트 로그인 오류 표시**: 안드로이드(크롬 등 비-Safari)는 `signInWithRedirect`를 쓰는데, 돌아와서 실패하면 예전엔 오류를 숨겨 "아무 일도 안 일어남"처럼 보였음 → `getRedirectResult` 오류를 `friendlyAuthError()` 문구로 로그인 화면에 표시
- **허용되지 않은 계정**: 개인 Gmail 등을 고르면 예전엔 "접근 권한이 없습니다"만 나왔음 → 어떤 계정(이메일)이 안 되는지와 `@suwoncca.org`로 로그인하라는 안내를 표시
- **남은 위험(콘솔 확인 필요, 코드로 못 고침)**: 모든 페이지의 Firebase `authDomain`이 `iamreservation.firebaseapp.com`이고 사이트는 `iamreservation.web.app`이라 서로 다른 도메인임. 크롬(115+)·사파리(16.1+)·파이어폭스가 제3자 저장소를 분리하면서 **리다이렉트 로그인이 "missing initial state"로 실패**할 수 있음(안드로이드 크롬이 이 경로). 근본 해결은 `authDomain`을 `iamreservation.web.app`으로 바꾸는 것이지만, 그 전에 Google Cloud 콘솔 → API 및 서비스 → 사용자 인증 정보 → 'Web client (auto created by Google Service)'의 **승인된 리디렉션 URI에 `https://iamreservation.web.app/__/auth/handler`가 있는지** 확인해야 함(없으면 바꾸는 순간 전원 로그인이 `redirect_uri_mismatch`로 막힘). Firebase Authentication → 설정 → 승인된 도메인에 `iamreservation.web.app`·`iamcenter.web.app`도 있어야 함. 확인되면 index.html과 위성 페이지·home/fb.js의 `authDomain`을 한 번에 교체

## 공개 페이지 개인정보 정책 (예약 원본/공개 사본 분리)
- 원본 `reservations`(이름·연락처·이메일·메모 포함)는 **관리자와 본인만 읽기 가능** (firestore.rules)
  - 본인 = `userEmail`이 로그인 이메일과 같거나, `managerName`/`stewardName`이 로그인 계정 실명(`token.name`)과 같은 구성원 — `renderMyList()` 기준과 동일
- 공개 화면은 **`publicReservations`**(같은 문서 id, 개인정보 없는 허용 필드만)를 읽음
  - Cloud Function `mirrorPublicReservation`이 예약이 바뀔 때마다 자동 갱신. 복사 필드는 `functions/lib/publicReservation.js`의 `PUBLIC_FIELDS` (허용 목록 방식 — 새 필드를 공개 화면에 보여줄 때만 추가)
  - 전체 재생성: 관리자 로그인 시 `ensurePublicMirror()`가 `system/publicMirror` 버전을 확인해 필요하면 `system/publicMirrorRequest`를 기록 → `rebuildPublicReservations` 실행. 사본 구조를 바꾸면 양쪽 `PUBLIC_MIRROR_VERSION`을 함께 올릴 것
- 읽는 곳: `index.html` 비로그인(`loadPublicData`)·일반 사용자(`listenReservationsForUser` — 공개 사본 + 본인 예약 원본 병합), `cal.html`, `cal-public.html`, `weekly-calendar.html`(관리자 로그인 시 원본으로 전환해 담당자·연락처 표시), `event-checklist.html`. `portal.html`·`manager-checklist.html`은 원본을 먼저 시도하고 권한이 없으면 공개 사본 사용
- 클라이언트는 `publicReservations`에 쓸 수 없음 (서버 함수 전용)
- `changeRequests`(변경·취소 신청, 신청자 연락처 포함) 열람·처리는 관리자만

## 센터 홈페이지 (home/)
예약 시스템과 같은 Firebase 프로젝트·로그인·데이터를 쓰는 공개 홈페이지. 주소 `https://iamcenter.web.app/` (같은 Firebase 프로젝트의 별도 Hosting 사이트, `home/` 폴더만 배포) — 기존 `https://iamreservation.web.app/home/`에서도 그대로 열림.
- Hosting 구성: `firebase.json`의 hosting 배열 — `main`(저장소 루트 → iamreservation 사이트), `home`(`home/` → iamcenter 사이트), 대상 연결은 `.firebaserc`의 `targets`. 배포 워크플로우가 예약 시스템을 먼저 배포한 뒤 iamcenter 사이트를 확인(없으면 `hosting:sites:create`로 생성)하고 `hosting:home`을 따로 배포함
- 링크 주소는 `content.js`의 `normalizeLink()`로 다듬음 — `www.example.org`·`naver.me/…`처럼 https:// 없이 적은 주소에 https://를 붙임(편집 모드 🔗 입력 시 저장 전에, 이미 저장된 값은 `safeUrl()`에서 화면에 그릴 때). 그 밖에 http(s)·mailto·tel·#·./·../·/ 로 시작하지 않는 값(javascript: 등)은 `#`으로 막힘. 홈페이지 안 주소로 쓴 `/`·`/?page=…`·`/#…`·`?page=…`와 예약 시스템 주소에 `?page=…`·`/home/`을 붙인 링크는 `./…`(홈페이지 안)로 바꿈(2026-11-02 — 예전엔 `/?page=about`이 예약 시스템으로 연결됐음)
- 홈페이지에서 예약 시스템 페이지로 가는 링크는 `https://iamreservation.web.app/...` 전체 주소로 씀(별도 사이트에서는 `../index.html` 같은 상대 주소가 깨짐). 예전에 저장된 `../x`·`/x` 링크는 `home.js`의 `safeUrl()`이 자동으로 전체 주소로 바꿈
- 디자인 기준은 메인 시안 v4(`iamcenter-main-v4.html`, 저장소에는 없음) — 메뉴·푸터·여백을 시안과 동일하게 유지. 차이점은 Notice 목록 줄이 공지사항 페이지로 연결된다는 것('공지 더보기' 버튼은 없음). 예정된 공연·행사가 없으면 What's On에 **지난 행사**(최근 순 8개, 컬러 그대로·'종료' 표시만, 안내 문구 없이 — 2026-11-17 사용자 요청으로 문구는 뺌)를 대신 보여주고, 지난 행사도 없으면 안내 문구 `whatson.empty`(편집 모드에서 수정 가능)만 보이며 좌우 화살표도 숨김(2026-11-17 — 예전엔 시안의 예시 카드 6개 `SAMPLE_PROGRAMS`가 보였음, 코드는 남아 있으나 안 씀). 센터 소개 큰 문구는 “ ”로 감싼 말이 굵게 표시됨(`mlQuoteBold`). Spaces 카드에 실제 사진을 넣으면 CSS로 가장자리 비네팅이 자동 적용됨(`.sp .ph[data-hasimg]::after`, 원본 파일은 그대로). Visit 지도는 지도 사진(`visit.mapImg`)이 없으면 **카카오맵**(2026-10-26, `mountKakaoMaps()` — JavaScript 키 `KAKAO_JS_KEY`(home.js, 카카오 개발자 콘솔 'JavaScript SDK 도메인'에 iamcenter·iamreservation.web.app 등록, 카카오맵 사용 설정 ON 필요), 주소(`visit.address`, 건물 이름은 빼고 도로명+번지만 — `mapQuery()`)를 Geocoder로 찾아 파란 표시(`.kpin`, 누르면 카카오 장소 페이지)를 띄움)을, SDK·주소 찾기에 실패하면 예전처럼 구글 지도 iframe(키 불필요)을 보여주고 지도 버튼("네이버 지도로 보기", `visit.placeLabel`)과 지도 사진 클릭은 네이버 스마트플레이스 링크(`visit.placeLink`, 기본 https://naver.me/x9VaOiSS)로 연결 — 그 옆에 '카카오맵으로 보기' 버튼(`visit.kakaoPlaceLink`, 기본 https://place.map.kakao.com/840019399 · `visit.kakaoPlaceLabel`, 비우면 숨김, 2026-10-26) — 예전 `visit.mapLink`(카카오 검색 링크가 게시본에 저장돼 있음)는 더 이상 쓰지 않음 — 추후 카카오맵 API(JavaScript 키 + 도메인 등록)로 교체 예정
- 푸터 4번째 칸은 SNS(FOLLOW) 대신 '유관기관 ▾' 버튼 — 누르면 목록이 위로 펼쳐지고 바깥을 누르면 닫힘(편집 중에는 항상 펼침). 목록은 `footer.orgs[{label, link}]`(마더와이즈·원천침례교회·브솔복지재단·중앙기독학교), 링크가 비어 있으면 이름만 흐리게 보임, 화면에는 항상 이름 가나다순으로 정렬(저장 순서와 무관) — 편집 모드에서 이름·🔗링크 수정, "+ 기관 추가"(이름·주소 입력)·기관별 ✕로 추가·삭제
- 로고: `home/logo-iam.png`("I AM •••", 투명 배경, 흰색 모양 틀) — CSS mask로 글자색을 칠해 히어로 위 흰색·스크롤 후 검정·푸터 흰색으로 자동 전환(`.logo-mark`). 로고를 바꿀 땐 같은 이름의 투명 PNG로 교체하고 `aspect-ratio`(가로/세로)만 맞추면 됨
- 상단 메뉴(2026-11-03): **아이엠센터 · 공간 안내 · 행사 + [문의] 버튼**(오른쪽 버튼은 2026-11-03 '대관 안내'→'문의'로 바꾸고 누르거나 마우스를 올리면 **반투명 검정 배경(rgba .78 + 흐림)** 펼침 목록 `#dd-ask`(`.cta-dd`, 다른 드롭다운은 흰 배경, 설명 글 없이 이름만, 다른 메뉴처럼 버튼 가운데 아래로 정렬): 자주 묻는 질문(`./?page=faq`) · 대관 안내(`./?page=rental`) — `renderNav()`가 채움, 모바일(햄버거) 메뉴에서는 행사처럼 굵은 '문의' 항목(→ FAQ) 아래 하위 항목 자주 묻는 질문·대관 안내(`#m-ask`, `.msub`). **자주 묻는 질문 페이지** `./?page=faq`(`faqBody()`): `pages.faq.items[{q, a}]`를 Q/A 펼침 목록(`<details class="faq-it">`, 편집 모드에선 모두 펼침·'+ 질문 추가'·↑↓✕, 답은 굵게 가능) + 아래 회색 상자에 `pages.faq.moreText`와 전화(`footer.tel`)·카카오톡(`footer.kakaoLink`) 버튼. 기본 질문 4개(운영 시간·주차·대관 방법·주일 대관)는 홈페이지에 이미 있던 내용으로 만든 초안. 푸터 INFO의 FAQ(`footer.faqLink`)도 이 페이지로(예전 빈 값은 `LEGACY_DEFAULTS`))('공간'→'공간 소개'→'공간 안내'로 사용자 요청에 따라 변경)(순서는 사용자 요청으로 공간을 행사 앞에, 모바일·푸터 MENU도 같은 순서) — 메뉴가 많아 보여 '홈'은 뺌(로고가 홈 링크, 모바일 메뉴에서도 뺌, 푸터 MENU에는 남김)·'행사 안내'→'행사'·'공간 소개'→'공간'으로 줄임. 자세히: 아이엠센터(▾: 아이엠센터 소개·방문가이드·공지사항) / **행사 안내**(`./?page=events` — `eventsBody()`: 공연·행사(programs) 중 진행 중·예정(`state.programs`) + 지난 행사(`state.pastPrograms`, `sortPast()` 종료일이 지난 공개 프로그램 최근 순, 카드는 컬러 그대로·'종료' 표시 — 2026-11-17 흑백 처리 뺌), 카드 모양은 메인 What's On과 같은 `programCard()`, 4열 격자 `.ev-grid`, 제목 문구 `pages.events.*`) / **공간 소개**(▾: 아이엠홀·아론홀·샤론홀 — 예전 '아이엠홀' 단독 메뉴 + '세미나실' 드롭다운을 묶음, 데이터 키는 그대로 `nav.seminar`, 예전 2개짜리 기본값은 `LEGACY_DEFAULTS`로 3개, 메뉴 글자 자체를 누르면 아이엠홀 페이지). 푸터 MENU도 같게. (예전: 홈 / 아이엠센터 / 아이엠홀 / 세미나실(▾: 아론홀·샤론홀)) + 오른쪽 "대관 안내" 버튼(모바일 메뉴 아래·푸터 MENU에도). 모바일 메뉴(`.mnav`)는 닫혀 있을 때 화면 위로 올려 두는데, 메뉴가 화면보다 길면 넘친 맨 아래 '대관 안내'(`.mcta`)가 화면 맨 위에 삐져나와 보였음 → `overflow-y:auto`(넘치면 메뉴 안에서 스크롤) + 닫힌 동안 `visibility:hidden`(2026-11-03). **둘러보는 분과 대관하실 분 분리(2026-11-02)**: 공간 소개 페이지(아이엠홀·아론홀·샤론홀)는 사진·소개(아이엠홀은 숫자 띠·좌석배치도까지)만 보여 주고 맨 아래 `rentLink()` 한 줄로 대관 안내에 연결. 대관 정보는 모두 `./?page=rental`(대관 안내, 예전 '대관신청')에 모음 — 탭 아이엠홀(절차·문의·대관료·`hallFacts()` 시설·무대 사양 표·무대 도면·안내·규약) / 세미나실(절차·문의·대관료·`seminarFacts()` 아론홀·샤론홀 비품 표·이용 안내·규약) / 대관 일정(`scheduleBody()`, 아론홀·샤론홀은 탭 대신 `.seg` 전환 버튼, `state.sched.room`) / 온라인 신청. 데이터 경로는 그대로(`pages.hall.specs`·`pages.<id>.facts/usage` 등) — 화면 위치만 옮김. 예전 대관 일정 주소 `?page=schedule&tab=aaron|sharon`은 `applyRoute()`가 대관 안내 '대관 일정' 탭으로 바꿔 열고 주소창도 새 주소로 바꿈(세미나실 드롭다운의 '대관 일정'·`EDIT_PAGES`의 대관 일정은 뺌, 예전 nav 기본값은 `LEGACY_DEFAULTS`). 푸터 MENU도 '홈'(INFO의 중복 '홈페이지'는 뺌) ("대관 안내"는 대관 문의와 겹쳐서, "오시는 길"은 방문가이드 페이지에 들어가므로 2026-10 제거 — 푸터에는 남아 있음, 푸터 '오시는 길'은 방문가이드로 연결). 메인 섹션 링크는 `./#섹션`(세부 페이지에서도 메인으로 돌아가게). "아이엠센터"·"세미나실"의 세부 메뉴(드롭다운, PC는 마우스를 올리면 펼침, 모바일 메뉴에서는 하위 항목)는 `siteContent/homepage`의 `nav.center`·`nav.seminar` 배열(`{label, link}`)을 `renderNav()`가 그림 — 편집 모드에서 이름은 바로, 링크는 🔗로 수정
- **세부 페이지**: `./?page=about|guide|schedule|aaron|sharon|hall|rental`(아이엠센터 소개·방문가이드·대관 일정·아론홀·샤론홀·아이엠홀·대관신청 — 조직도(`org`)는 2026-10 삭제: `?page=org`는 메인으로, 예전 게시본 메뉴의 조직도 링크는 `mergeContent()`가 빼고 보여줌, 저장된 `pages.org` 데이터는 그대로 둠) — 별도 파일 없이 `home/index.html`이 `state.page`를 보고 메인 섹션 대신 `PAGES[id]()`를 그림(`content.js`의 `PAGE_IDS`, 내용은 `siteContent/homepage`의 `pages.<id>`: eyebrow·title·lead·img·blocks). 공통: 머리(작은 제목·큰 제목·소개) + 본문 블록 — 블록은 텍스트 칸(`{type:'text', h, p, align:'left'|'center'}`, type이 없는 예전 `{h,p}`도 텍스트로 처리)과 사진 칸(`{type:'image', imgs[], caption}` — 아래 '사진 묶음')이 위에서 아래로 쌓이고, 편집 모드에서 '+ 텍스트'·'+ 사진' 추가, 칸마다 ↑↓·정렬·삭제. 아이엠센터 소개는 머리 → 대표 사진 칸(`pages.about.img`, 비어 있으면 임시 배경) → ••• → 가운데 정렬 비전 문구(`pages.about.vision`) → 본문 블록 → 중심 가치(`valuesHtml()`, 밝은 배경 `--soft`에 제목 + 세 개의 원이 겹치는 다이어그램 `.venn`(원에는 가치 이름 `pages.about.valueItems[i].t`만 — 아래 설명 칸이 있어서 원 안 글자는 크게(`.vc strong` 최대 38px) 각 원의 한가운데에, 세리프(명조) 글꼴 Noto Serif KR(Google Fonts, index.html head에서 불러옴)·굵기 600·자간 기본(-.03em, 넓혔다가 되돌림)·진한 회갈색 #4a4540으로(2026-11-03), 가운데 `valuesCenter`) → 그 아래 가치별 세부 설명 3칸(`.v-details`, 위 구분선은 1px 옅은 회색 #cfcac3(2026-11-03, 예전 2px 검정), 제목은 같은 `t` — 편집 시 원과 함께 바뀜, 설명 `valueItems[i].d`는 엔터로 줄바꿈·굵게 가능, 모바일은 1칸) + 굵기 조절 줄글 `pages.about.values`, 숫자 통계 대신) 순서. 층별 간략 안내(`floorsHtml()`, 데이터는 그대로 `pages.about.floor*`)는 2026-10-26 소개 페이지에서 빼고 **방문가이드 '편의시설/층별안내' 탭**으로 옮겨 그곳에서 편집(`seedFloorBtns()`도 guide 페이지에서 실행). 층별 안내는 예약 시스템 관리자 '아이엠센터 소개 > 층별 안내'의 `siteContent/floors`(floors[]: name·mainTitle·body)를 그대로 읽어 층·공간 이름·소개 첫 문장(`floorSummary()`, HTML 태그 제거·90자 제한)만 건물 단면도 같은 표(`.bld`/`.fl-row`, 칸 사이 세로선, 위층이 위로 오게 `floorRank()`로 정렬, 지하층도 다른 층과 같은 모양)로 보여줌. 층마다 바로가기 버튼(`floorLinksHtml()`, 옅은 색의 작은 버튼 — 홈페이지 안 주소(./·#)는 옅은 회색 채움·→, 바깥 사이트는 테두리·↗·새 창, 화면 순서는 홈페이지 안 페이지 버튼(아론홀·샤론홀)이 저장 순서대로 맨 앞 + 나머지 이름 가나다순): `pages.about.floorBtns[층번호]`(지하는 '-1')가 있으면 그것만, 없으면 기본값 `defaultFloorBtns()` = `pages.about.floorLinks[층번호]`(6층 샤론홀·2층 아론홀) + 관리자 층별 안내의 `links`. 방문가이드 편집 모드를 열면 `seedFloorBtns()`가 손대지 않은 층의 기본값을 floorBtns로 복사(기준본에도 같이 넣어 '변경 없음' 유지) → '+ 버튼'(이름·주소 입력)·이름 수정·🔗·✕로 층별 버튼 관리. 한 번 floorBtns가 생긴 층은 관리자 층별 안내의 links를 바꿔도 홈페이지에는 반영 안 됨(홈페이지 편집 모드에서 관리) — 내용 수정은 그쪽에서. Spaces 섹션은 소개 페이지에서 뺌.
- **아이엠센터 소개 탭 2개(2026-11-03)**: `./?page=about`은 `tabbed('about', …)`로 **소개**(`intro` — 비전·본문 블록·중심 가치) / **층별 안내**(연혁 탭 `historyHtml()`·`pages.about.history[{y, t}]`도 만들었다가 쓸 내용이 없어 같은 날 화면에서 뺌 — 코드·데이터 칸은 남겨 둠, 다시 쓰려면 `PAGES.about`의 tabbed에 `history: historyHtml`·`tabs.history` 추가)(`floors` — `floorsHtml()` 층별 표 + `orgsHtml()` 유관기관 목록, 주소 `./?page=about&tab=floors`). 층별 안내는 방문가이드 '편의시설/층별안내' 탭에서 다시 이리로 옮김(방문가이드 탭 이름은 '편의시설'로, 예전 값은 `LEGACY_DEFAULTS`), 층별 데이터(`siteContent/floors`)는 about 페이지에서 받고(`loadPageData`) 편집 시 `seedFloorBtns()`도 about 페이지에서 실행. 유관기관(Partners)은 처음엔 푸터 목록을 그대로 썼다가 2026-11-03 사용자 요청으로 **별도 목록** `pages.about.partners[{label, link}]`(기본: 가온솔로이스츠·마더와이즈·브솔복지재단)로 바꿈 — 기관 수만큼 한 줄에 칸을 나눔(`--n`, 최대 5칸, 900px 이하 2칸·640px 이하 1칸)(`.org-grid`, 제목 `pages.about.orgsTitle/orgsSub` = Partners/유관기관), 편집 모드에서 이름·🔗·↑↓✕·'+ 기관 추가'. Partners 제목 아래 짧은 소개 `pages.about.orgsLead`(굵게 가능, 비우면 숨김)와 기관별 한두 줄 설명 `partners[i].desc`(비우면 숨김)도 편집 가능(2026-11-03). 푸터 `footer.orgs`는 그대로 따로 관리. 같은 날 층별 안내(`.bld`/`.fl-row`)는 표 테두리·세로선·층 칸 배경을 없애고 가로 구분선만 남김, 층 표시는 숫자와 F를 같은 크기·굵게·연한 회갈색(#6f6a64)으로(104px/190px 열)
- **아이엠홀·대관신청·방문가이드 탭(2026-10 대관 안내 PDF 반영)**: 아이엠홀 `./?page=hall`(`pages.hall`: 사진 묶음 `imgs` → 큰 문구 `headline`·소개 `intro` → 좌석배치도 `seatImg` → 시설·무대 안내 표 `specs[{h, rows[{k,v}]}]` → 무대 도면 `stageImg` → 안내 `note` → 대관하기 버튼). 대관신청 `./?page=rental`(`pages.rental`, 탭 hall/seminar — `tabbed()`, 주소 `&tab=`로 시작 탭 지정): 대관 절차 `steps[{t,d}]` → 연락 상자(이메일·전화·온라인 신청 `applyLink`=venue-apply.html, 양식 버튼 `forms[{label,link}]` — 링크 없으면 숨김) → 대관료(아이엠홀은 표 `fees[{g,k,r,p,one}]` — 같은 구분 g는 합쳐 보이고 빈 금액은 ‘별도 문의’, 비고 `remarks[]`·안내 `notes[]` / 세미나실은 카드 `cards[{name, rows[{k,time,fee}]}]`) → 대관 규약 `rules[]`·취소 및 환불규정 `refund[]`(확정 전이라 `rulesHidden: true`면 방문자에게 숨김, 편집 모드에서 ‘방문자에게 보이기’). `./?page=rental#contact`·`#terms`는 보이는 탭 안의 해당 위치로 스크롤(`scrollToHash()`). 방문가이드는 탭 4개(`pages.guide.tabs`): 오시는 길(기존 Visit 섹션 + 약도 `way.mapImg` — 기본값은 홈페이지 디자인(옅은 바탕·파란색 아이엠센터·점선 경로 2개·버스 정류장, 그림 안에서 Pretendard를 @import — 그래서 홈페이지 안의 `./*.svg`는 `imgSlot()`이 `<img>` 대신 `<object>`로 넣음)으로 그린 `home/map-route.svg`(2026-10-26, 편집 모드에서 다른 사진으로 교체 가능, 방문자가 누르면 원본을 새 창으로 열어 휴대폰에서 확대 — `imgSlot()`의 `zoom`) + 카카오채널·QR + 교통 안내 상자 `way.transport[{h, rows[{label,tone,text}]}]`) / 주차안내(`parking`: 지도·안내 목록·요금 표) / 편의시설/층별안내(탭 이름 2026-10-26 변경, 예전 기본값 '편의시설'은 `LEGACY_DEFAULTS`로 교체 — `amenity.stores[]` 사진·글 좌우 번갈아 + 층별 안내(여기서 편집)) / 휠체어 이용안내(`wheel`). 아론홀·샤론홀은 사진만 공간 관리(spaces)에서 가져오고 소개 `headline`·`intro`, 시설 안내 표 `facts[{k,v}]`, 이용 안내 `usage[]`는 홈페이지 전용. 공통 부품: `kvTable()`(왼쪽 제목 + 이름·값 표, 빈 값 줄 숨김), `textList()`(글 목록, 굵게 가능), `imgSlot()`(사진 한 장 칸 — 사진이 없으면 방문자에게 숨김). 편집 모드 목록 조작은 `data-arr-add`(data-tpl = 새 줄 기본값 JSON)·`data-arr-mv`·`data-arr-del`, 켜고 끄기는 `data-flag`. 사진 칸은 모두 비어 있는 상태로 시작 — 편집 모드에서 올림
- **세부 페이지 디자인 규칙은 `.claude-project/DESIGN_RULES.md`**(메인 시안 v4 기준 — 색·글자·여백·부품·하지 말 것). 2026-10-26 아이엠홀·대관신청·방문가이드·아론홀·샤론홀을 메인과 같은 모양으로 맞춤: 섹션 제목은 큰 영문 + 한글 부제(`secHd()`/`kvHead()`/`tf()` — 영문은 `…En`/`en` 필드, 값이 없으면 기본 영문), 아이엠홀 대표 사진 자리(그라데이션, `photoSet`의 `label`이 방문자용 표시)·숫자 띠 `pages.hall.stats`(`hallStats()`, 메인 WHY와 같은 `.statement .stats`), 대관 절차는 가로 단계 카드(5단계 이상 3칸씩), 문의는 어두운 띠(`.r-contact`), 표는 세로줄 없이, 편의시설은 사진이 없으면 사진 자리(`phBox()`), 방문가이드 맨 위 사진 자리도 방문자에게 표시. 도면·약도·QR 같은 정보 그림(`imgSlot()`)만 비어 있으면 숨김. 페이지 탭(`.ptabs`)은 박스 없이 작은 영문(`TAB_EN`, 편집 시 `pages.<id>.tabsEn.<키>`) + 한글 글자만 가운데 정렬하고, 고른 탭은 진한 글자 + 아래 2px 밑줄 바, 탭 줄 아래는 옅은 1px 선(2026-11-03 — 예전 검정 테두리 칸·검정 채움이 너무 강해서 바꿈, 휴대폰은 왼쪽 정렬·넘치면 옆으로 스크롤). 시설 안내 표(`kvTable()`)는 방문자 화면에서 값을 굵은 제목처럼, 여러 줄 값은 2열 목록(이름 굵게 · 수량 오른쪽 회색 — 개·대·석·명 단위 앞 숫자부터를 수량으로, `.facts`/`.fact-items`)으로 보여주고 편집 모드에서는 일반 표. 아론홀·샤론홀 비품은 한 칸(부속시설) 대신 `테이블·의자`/`음향·영상`/`악기`(샤론홀만) 줄로 나눔 — 예전 기본값 그대로 게시된 경우 `LEGACY_DEFAULTS`가 새 묶음으로 바꿔 보여줌
- **대관 안내 탭 구성(2026-11-03)**: 탭이 **아이엠홀 · 아론홀 · 샤론홀 · 온라인 신청**(같은 날 '대관 일정' 탭은 없애고 달력을 아론홀·샤론홀 탭 안에 그 홀로 고정해 넣음 — `roomSched(room)`, `data-sched-fixed`, 제목 `pages.schedule.calEn/calTitle`; 예전 주소 `?page=schedule&tab=…`·`?page=rental&tab=schedule`은 `applyRoute()`/`navigate()`가 그 홀 탭으로. 홀 탭 순서: 사진 → Facilities·Guidelines(`.rent-facts`로 여백·글자 촘촘하게) → Process·Fees → Schedule 달력(아론홀·샤론홀만) → 작은 Contact(`.rent-main .r-contact`) → 규약)(그전: 아이엠홀 · 아론홀 · 샤론홀 · 대관 일정 · 온라인 신청(예전 '세미나실' 한 탭을 홀별로 나눔 — 예전 주소 `&tab=seminar`는 `applyRoute()`가 아론홀 탭으로, 아론홀·샤론홀 페이지 '대관하기'는 각 탭으로, 예전 값은 `LEGACY_DEFAULTS`). 홀 탭 순서는 `rentPanel(k)`: 사진 묶음(`rentPhotos()` — 아이엠홀은 `pages.hall.imgs`를 아이엠홀 페이지와 같이 씀, 아론홀·샤론홀은 `pages.rental.<id>Imgs` → 없으면 `pages.<id>.img` → 그것도 없으면 방문자 화면에 공간 관리(spaces) 사진 최대 8장(`photoSet`의 `fallback`, 대관 안내 페이지를 열 때 두 홀의 spaces 문서를 받아 둠)) → 시설 안내(Facilities, `hallFacts()`/`seminarFacts(id)`) → 대관 절차 → 대관료(Fees, 아론홀·샤론홀은 `rentSeminarFees(id)`가 그 홀 카드만) → 문의 → 규약. 아론홀·샤론홀의 절차·문의·규약·안내 문구는 예전 세미나실 데이터 `pages.rental.seminar.*`를 같이 씀
- **대관 일정 `./?page=schedule`(2026-10-26)**: 아론홀·샤론홀 탭(`&tab=aaron|sharon`) + 월간 달력(일요일 시작 6주, 이전·다음 달·오늘) + 선택한 날의 09~22시 타임라인·시간 목록. 데이터는 예약 시스템 공개 사본 `publicReservations`를 **날짜 범위로만** 조회(별도 색인 불필요, 공간은 화면에서 `pages.<id>.space` 이름으로 거름)하고 `status==='확정'`만, 차단일은 `blockedDates`. **개인정보 보호로 시간만 표시**(행사명·단체명 안 보임 — 예약 시스템 `cal-public.html`과 같은 기준). 달 이동·날짜 선택은 달력만 다시 그림(`redrawSched()`, `state.sched` 캐시). **빠르게 보이기(2026-11-03)**: 날짜 범위 조회라 5층 소그룹실까지 6주치(약 560건)를 받아서 느렸음 → 받은 뒤 아론홀·샤론홀 예약만 골라 localStorage `iamSchedCache:v1`(최근 6개월치·차단일)에 저장하고, 다음 방문 때는 `schedFromCache()`로 저장본을 먼저 그린 뒤 서버 최신 내용으로 바꿈. 대관 안내 페이지는 달력 데이터를 기다리지 않고 먼저 그림(`loadPageData()`가 `loadSchedMonth()`를 await하지 않음). 달력 위 안내 문구는 홀마다 따로 `pages.aaron.schedLead`/`pages.sharon.schedLead`(예전 공용 `pages.schedule.lead`는 대관 안내 탭에서는 안 씀). 예약 표시 색은 진한 검정 대신 옅은 회베이지(칩·타임라인 막대·모바일 숫자 점·범례) 아론홀·샤론홀 페이지의 '대관 일정 보기' 버튼은 그 홀 탭으로, 메인 '대관 일정 보기'(`notice.cta2Link`)·세미나실 드롭다운 '대관 일정'도 이 페이지로 연결(예전 기본값 cal-public 링크·드롭다운은 `LEGACY_DEFAULTS`로 새 값 적용)
- **온라인 대관 신청 탭 `./?page=rental&tab=apply`(2026-10-26)**: 예약 시스템 `venue-apply.html`(외부 대관 신청서)을 홈페이지 디자인으로 옮긴 것 — 세미나실(아론홀·샤론홀)만, 저장 필드는 venue-apply.html과 **같은 구조**로 `venue_requests`에 `addDoc`(`status:'접수'`, `source:'homepage'` — 원래 페이지는 `'public'`)해 인트라넷 '대관 신청 관리'(venue.html)·관리자 알림(`onVenueRequestCreated`)이 그대로 동작. 큐시트는 Storage `venue_requests/cuesheet_…`(실패해도 신청서는 제출). 날짜를 고르면 그날 이미 확정된 예약 시간을 공개 사본으로 바로 보여주고(`applyDayHint()`), 주일(일요일)은 제출을 막음. 폼 상태는 `applyForm`에 두고 폼만 다시 그림(`redrawApply()`/`bindApply()`), 편집 모드에서는 입력칸을 막고 문구(`pages.rental.apply`: 제목·소개·아이엠홀 안내·완료 문구)만 편집. 기본 장비·유료 서비스 목록은 `APPLY_VENUES`(venue-apply.html의 `VENUES`와 같게 유지). 문의 띠의 '온라인 신청하기'(`pages.rental.applyLink`)도 이 탭으로(예전 기본값은 `LEGACY_DEFAULTS`로 교체, 바깥 주소일 때만 새 창). venue-apply.html 자체는 그대로 둠
- **주일 이용 불가(홈페이지만)**: 대관 일정 달력과 온라인 신청에서 일요일은 `schedBlocked()`가 '주일 · 이용 불가'로 처리(일요일 예약 시간은 보여주지 않음) — 예약 시스템(cal-public 등)에는 적용 안 함
- **모바일 정리(2026-11-03)**: `home/index.html` 맨 끝 '모바일 정리' 블록(600px 이하) — 페이지 탭은 영문 작은 글자를 숨기고 화면 너비에 나눠 담음(탭 4개도 안 잘림), 대관료 제목 왼쪽 정렬, 대관 일정 아래 안내 왼쪽 정렬, 방문가이드 주차 요금 표는 화면 안에 맞춤(`.kv>*{min-width:0}` — 예전엔 표 때문에 페이지 전체가 540px로 밀렸음), 층별 안내 층 칸 78px(B1-B2F가 글과 겹치던 것), 아이엠홀 숫자 띠 2칸씩 정렬, 메인 '공간이 필요하신가요?' 띠는 제목 아래 버튼 2개를 한 줄로. 대관 안내 아론홀·샤론홀 탭의 대관료 카드에는 홀 이름(카드 제목)을 방문자에게 안 보임(이미 그 홀 탭이라서, 편집 모드에서는 보임)
- **공간 안내·대관 안내 보강(2026-12-01)**: ① 아이엠홀 공간 페이지의 검은 숫자 띠는 **같은 날 사용자 요청으로 아예 뺌**(데이터 `pages.hall.stats`는 남겨 둠 — 다시 쓰려면 `hallBody()`에 `hallStats('pages.hall.stats', 1)` 한 줄을 넣으면 좌석 수 1칸만 나옴, 면적·무대 등은 대관 안내 Facilities/Stage 표에), 가운데 사진 묶음 `midPhotos()` — `pages.hall.seatPhotos`(객석)·`ledPhotos`(프로젝터·LED), 제목 `seatPhotosTitle`·`ledPhotosTitle`, 사진이 없는 묶음은 숨김. ② 아론홀·샤론홀 공간 페이지(`spaceBody()`)를 아이엠홀과 같은 구성으로: 대표 사진 묶음 `pages.<id>.imgs`(예전 `img`, 없으면 공간 관리 사진) → 문구 → 숫자 띠 `pages.<id>.stats`(면적·최대 수용 인원, 숫자가 빈 칸은 숨김 — 샤론홀 면적은 아직 빈칸) → 구조도 `planImg`(`planRow()`, 좌석 안내는 사용자 요청으로 뺌, 비면 숨김, 회색 칸 자체도 `factsSec()`로 숨김). ③ **그림 크게 보기**: `.zoomable` 안의 그림(좌석배치도·구조도·무대 도면·중간 사진·지하 1층 사진)을 누르면 라이트박스(`openZoom()`, 그림을 누르면 원래 크기로 확대해 끌어 보기, 바깥·✕·Esc 닫기). `imgSlot(…, zoom=true)`도 이제 라이트박스(홈페이지 안 SVG 약도만 예전처럼 새 창). ④ 대관 안내 아이엠홀: 무대 도면 여러 장 `pages.hall.stageImgs`(예전 `stageImg`는 첫 장), **지하 1층 안내** `hallB1()` — 사진 `pages.rental.hall.b1Imgs`·설명 `b1Text`·첨부 파일 `files[{label, link}]`(편집 모드 '📎 파일 올리기' = `data-file`, `fb.js`의 `uploadFile()`이 줄이지 않고 Storage `site/files/`에 저장). ⑤ 온라인 신청에 **아이엠홀** 추가(`APPLY_VENUES['아이엠홀']`은 venue.html과 같게, 고르면 행사 형태·리허설 일시·사용할 대기실(VIP 대기실·니고데모홀) 칸이 생기고 `showType`·`rehearsal`·`roomsUsed`로 저장 + 인트라넷에서 보이게 `etcRequest` 앞에 `[아이엠홀] …` 한 줄), 날짜 안내용 예약 캐시에 아이엠홀 포함(`iamSchedCache:v2`). ⑥ 공지사항 페이지: 분류가 2개 이상이면 위에 분류 칩(전체·대관·주차…)으로 거르기
- **WHY I AM CENTER 숫자 칸(2026-11-02)**: '2곳 편리한 주차'를 빼고 3칸(785석·함께·전 층) — 예전 4칸 기본값은 `LEGACY_DEFAULTS`로 3칸으로 보여줌. 칸 수에 맞춰 열 수가 바뀜(`--n`, 3칸 이하면 `.few`로 태블릿에서도 한 줄), 편집 모드에서 칸별 ↑↓✕·'+ 칸 추가'
- **Visit 배치(2026-11-02)**: 오른쪽 지도는 왼쪽 '오시는 길 · 이용 시간' 부제 줄부터 표 마지막 줄까지 같은 높이(2단 화면만 — `.visit .grid` stretch + 지도 위 여백 = 큰 제목 높이+14px, 1100px 이하 1단은 예전처럼 4:3). 방문가이드 '오시는 길' 탭에서는 Visit 섹션(주소 표·카카오톡·지도) 자체를 빼고(2026-11-03) 약도 → 'Getting Here' 제목 → 주소 한 줄(`visit.address`, `.gh-addr`) → QR → 교통 안내 상자 순(주차안내 탭처럼 그림이 위). 버스 상자 맨 위에 '정류장' 줄(국토지리정보원·중앙기독초교·경기혁신원 / 광교호반베르디움·더샵광교레이크시티 / 남부경찰서·성일아파트, 2026-11-03 — 예전 3줄 그대로 게시된 경우 `LEGACY_DEFAULTS`로 4줄) — 메인 Visit 섹션은 그대로(`SECTIONS.visit(noHead)`의 noHead/`.visit.nohd`는 지금은 안 씀)
- **Visit 표의 카카오톡 줄**: 문의 아래 `kakaoRow()` — 이름·링크는 `pages.guide.way.kakaoLabel`/`kakaoLink`(비어 있으면 `footer.kakaoLink`). 방문가이드 오시는 길 탭에 따로 있던 카카오채널 줄은 없애고 QR(올렸을 때)만 남김
- **빠른 이동(2026-11-02)**: ① 홈페이지 안 링크(같은 사이트·같은 경로의 `./?page=…`·`./`·다른 화면의 `./#섹션`)는 `setupNavigation()`이 가로채 페이지를 새로 열지 않고 `navigate()`로 화면만 바꿈(`history.pushState`, 뒤로가기는 `popstate`로 다시 그림·스크롤 위치 복원, 같은 화면 안 `#위치`와 새 창·바깥 사이트·admin.html은 브라우저 기본 동작, **편집 모드에서는 가로채지 않음**). 페이지별 데이터(공간 문서·층별 안내·대관 일정)는 `loadPageData()`가 한 번만 받아 `pageData`에 보관(`once()`). ② 마지막으로 받은 내용(`siteContent/homepage` 원본·공연 목록·층별 안내·공간 문서)을 localStorage `iamHomeCache:v1`에 저장해 다음 방문 때 `applyCache()`로 바로 그리고, `loadAll()`이 서버 최신 내용과 비교해 다르면(`viewSig()`) 한 번 더 그림 — 편집 모드는 항상 `loaded`(서버 최신)를 기다린 뒤 시작
- **캐시 주의(2026-10-26)**: 예전엔 no-cache 헤더가 `**/*.html`에만 걸려 있어 `/`·`/?page=…`로 열면 index.html(스타일 포함)이 브라우저에 최대 1시간 남고 home.js만 새것이 되어 화면이 깨졌음(탭·시설 표가 맨 글자로 보임) → `firebase.json` 두 사이트 모두 `"source": "**"` no-cache 추가. 그래도 남아 있는 옛 화면 대비로 `home.js`의 `CSS_VER`와 `index.html` `:root`의 `--css-ver`가 다르면 한 번만 새로고침(sessionStorage `iamCssReload`로 반복 방지). **`home/index.html` 스타일을 바꿀 때는 두 값을 함께 올릴 것**
- 푸터: 대표 전화 `footer.tel`(퀵바 전화 버튼도 이 번호로), 사업자등록번호 `footer.bizNo`·카카오채널 `footer.kakaoLink`(비어 있으면 숨김, 퀵바 카카오 버튼도 이 링크로), INFO의 FAQ `footer.faqLink`·개인정보처리방침 `footer.privacyLink`(비어 있으면 이름만 흐리게), 대관규약은 `rulesHidden`이면 흐리게
- 예전 기본값 자동 갱신: 게시하면 저장본 전체가 기록되므로, `content.js`의 `LEGACY_DEFAULTS`에 적힌 예전 기본 문구(760석·‘대표 전화 안내 예정’·방문가이드 임시 블록 등)와 **완전히 같은 값**만 `mergeContent()`에서 새 기본값으로 바꿔 보여줌 — 직접 고친 글은 그대로. 기본값을 바꿀 땐 예전 값을 이 목록에 추가
- 층별 안내의 글(층 이름·공간 이름·소개 글)도 홈페이지 편집 모드에서 바로 수정 가능: `pages.about.floorText[층번호]`(`{name, mainTitle, desc}`, desc는 굵게 가능) — 방문가이드 편집 모드를 열면 `seedFloorBtns()`가 관리자 층별 안내 값(소개는 `floorSummary()` 첫 문장)으로 채워 둠(기준본에도 같이). floorText가 생긴 층은 관리자 층별 안내 글을 바꿔도 홈페이지에 반영 안 됨(`floorCells()`가 floorText 우선)
- 층별 안내에는 관리자 층별 안내에 없는 층을 홈페이지에서만 더할 수 있음: `pages.about.extraFloors[{name, mainTitle, body}]`(기본 B3–B5 주차장) — `allFloors()`가 관리자 층 목록과 합쳐 층 번호순으로 정렬(같은 층 번호가 관리자 쪽에 있으면 숨김), 편집 모드에서 층 이름·공간 이름·설명 수정
- **사진 묶음(`photoSet(path, legacyPath, {fixed, ph})`)**: 사진 주소 배열 — 1장이면 한 장(본문 사진 칸은 원본 비율, `fixed`면 16:9로 꽉 채움), 2장 이상이면 넘겨 보는 슬라이드(`.car`, 스크롤 스냅 + 좌우 버튼 + 점). 편집 모드에서 썸네일 줄(`.ps-edit`)로 '+ 사진 추가'(업로드)·◀▶ 순서·✕ 빼기. 예전 한 장짜리 값(`img`)은 첫 장으로 보여주고, 편집하면 배열로 옮겨 담음. 쓰는 곳: 소개 대표 사진(`pages.about.imgs`, 예전 `pages.about.img`), 본문 사진 칸(`blocks[i].imgs`, 예전 `blocks[i].img`)
- **굵기 조절 글(rich)**: 텍스트 칸 본문·소개 비전 문구는 `**글자**` 표시로 저장되고 화면에서는 굵게(`mlStrong()`/`rich()`, `data-rich`). 편집 모드에서 글자를 선택하고 하단 막대 'B 굵게'(또는 Ctrl+B)로 굵게/풀기 — `editor.js`의 `richToText()`가 화면의 굵은 글씨를 다시 `**` 표시로 바꿔 저장(그 밖의 글자 칸에서는 Ctrl+B 막음). 방문가이드는 Visit 섹션(같은 데이터)을 함께 보여줌. 아론홀·샤론홀은 `pages.<id>.space` 이름으로 `spaces` 컬렉션을 조회해 층·정원·비품·사진을 공간 관리 데이터 그대로 보여줌(대표 사진은 `pages.<id>.img`로 따로 지정 가능)
- `venue-spaces.html`의 공간 카드는 `id="space-공간이름"` — `venue-spaces.html#space-아론홀`로 열면 목록을 그린 뒤 그 카드로 스크롤 + 잠깐 강조(`focusHashCard()`)
- 편집 모드 로그인: `?edit=1`로 열면 클릭 없이 팝업을 띄우게 되어 브라우저가 막을 수 있음 → `auth/popup-blocked`면 하단에 'Google로 로그인' 버튼(`askLoginClick()`)을 보여주고 그 클릭으로 팝업을 띄움
- 새 주소에서 관리자 로그인(편집 모드)을 하려면 Firebase Authentication → 승인된 도메인에 `iamcenter.web.app`이 등록되어 있어야 함
- `home/index.html` 뼈대·스타일, `home/home.js` 렌더링(섹션 템플릿·슬라이더 등), `home/content.js` 기본 문구·구성(`DEFAULT_CONTENT`)과 병합(`mergeContent`), `home/fb.js` Firebase 초기화·관리자 확인·이미지 업로드(긴 변 1920px·품질 0.82 JPEG로 줄여 Storage `site/...`에 저장, `cacheControl: LONG_CACHE`(1년·immutable) — 2026-11-02 전엔 2400px·캐시 없음(`private, max-age=0`)이라 방문할 때마다 사진을 다시 받았음. 예전 사진은 관리자가 편집 모드·admin.html을 열 때 `fixImageCache()`가 메타데이터만 1년 캐시로 바꿈(파일은 그대로, 처리한 주소는 localStorage `iamImgCacheFixed`, 권한 없는 경로는 건너뜀)). 배경 사진은 `bg()`/`lazyImg()`가 `data-bg`로만 두고 `setupBehaviors()`가 화면 600px 안에 오면 `--img`로 넣음(가로 줄 `.rail/.spaces/.gallery/.hero`는 한꺼번에, 편집 모드는 즉시). index.html에 Storage·Firestore preconnect
- 데이터: `siteContent/homepage`(문구·사진 URL·섹션 순서/숨김 `sections:[{id,hidden}]`) — 문서가 없거나 항목이 빠지면 `DEFAULT_CONTENT`로 채움. `programs`(공연·행사, `published==true`만 공개). 공지는 인트라넷 `notices`와 별개인 홈페이지 전용 공지(`siteContent/homepage`의 `notice.items: [{category,title,date,body}]`) — 편집 모드에서 글자 바로 수정, '+ 공지 추가'(맨 위에 오늘 날짜로 추가)·줄별 '삭제'로 관리. 2026-10-26 **공지사항 페이지 `./?page=notice`** 추가(아이엠센터 메뉴, `nav.center` 예전 기본값은 `LEGACY_DEFAULTS`로 새 메뉴 적용): 같은 `notice.items`를 모두 보여주고 본문 `body`(선택, 굵게 가능)가 있으면 제목을 눌러 펼침(`<details id="n-번호">`). 메인 Notice는 앞의 `NOTICE_MAIN`(5)개만, 줄을 누르면 `./?page=notice#n-번호`로 가서 그 글이 펼쳐짐(`scrollToHash()`)
- **편집 모드**(`home/editor.js`, `home/editor.css`): 푸터 '관리자' 또는 `?edit=1` → 관리자(주 관리자·`admins`) 로그인 시 하단 막대 표시. 막대의 페이지 선택(`.ed-page`, `EDIT_PAGES`)으로 메인·세부 페이지를 오가며 편집(`?page=…&edit=1`로 이동, 게시 전 수정 내용은 sessionStorage `iamHomeDraft`에 담아 새 페이지에서 이어받음 — 그 사이 게시본이 바뀌었으면 버림). 편집은 저장된 내용을 다 불러온 뒤에 시작함(`openEditor()`가 `loaded`를 기다림 — 기본 문구로 편집·게시되는 사고 방지). 글자는 `data-k="경로"` 요소를 바로 수정, 사진은 `data-img`, 링크는 `data-link`, 섹션은 ↑↓·숨기기. '게시하기' 전에는 방문자에게 반영 안 됨
- 게시·되돌리기 때마다 직전 게시본을 `siteContentHistory`(doc:'homepage')에 보관 → `home/admin.html` '버전 기록'에서 복원
- `home/admin.html`: 공연·행사 등록·수정·공개 전환·포스터 업로드(`site/programs/`), 버전 기록
- **메인 Notice 섹션(2026-11-02)**: 공지 목록은 메인에서 빼고(공지는 '아이엠센터 > 공지사항' 페이지에서만), 같은 섹션(`id=notice`, 편집 막대 이름 '대관 안내')에는 '공간이 필요하신가요?' 한 줄 제목(작은 영문 RENTAL은 뺌, 굵지 않은 흐린 글자·버튼도 흐리게(opacity .45) → 마우스를 올리면 글자·테두리·버튼이 진해짐 — 꼭 필요한 사람만 보게 눈에 덜 띄도록) 바로 옆에 버튼 2개(대관 문의하기·대관 일정 보기)를 같은 높이로 붙인 작은 띠(제목·버튼·여백을 다른 섹션보다 작게, 배경 없이 옅은 테두리·둥근 모서리 — 아론홀 페이지 `.rent-link`와 같은 투명 상자)(`.rent-band`/`.rent-row`, 기본 제목도 한 줄 — 예전 두 줄 기본값은 `LEGACY_DEFAULTS`)만 남김 — 설명·절차(`notice.rentDesc`/`steps`)는 데이터만 남고 안 보임
- 메인 About·Notice의 버튼 2개는 `ctaBtns()`로 그림 — 버튼 글자(`about.cta1/cta2`, `notice.cta1/cta2`)를 모두 지우면 방문자에게 숨김, 편집 모드에서는 흐린 점선(`.btn-empty`)으로 남아 다시 쓸 수 있음(2026-10-26). 편집기는 글자 칸을 `richToText(el, false)`로 읽음 — 예전엔 `innerText`가 칸 안의 숨은 '🔗 링크' 단추 글자까지 읽어 저장했음(2026-10-30 수정, 이미 저장된 '… 🔗 링크'·'📷 사진 바꾸기' 글자는 `mergeContent()`의 `stripJunk()`가 걷어내고 보여줌). 버튼(`.btn`)의 링크 단추는 버튼 안이 아니라 버튼 옆에 '🔗 링크 주소'(`.ed-link.side`)로 둠 — 버튼 글자를 지울 때 단추가 같이 지워졌다가 되살아나 글자처럼 보이던 문제
- Spaces 섹션 모양(2026-11-02): 5칸 사진 격자 대신 왼쪽 큰 사진(`.sp-stage`, 공간마다 사진을 겹쳐 두고 고른 것만 보임) + 오른쪽 선으로 나눈 목록(`.sp-list`/`.sp-row` — 번호·공간 이름·설명·→ 링크). 목록을 누르면(PC는 마우스를 올려도) 왼쪽 사진이 바뀌고, →를 눌러야 그 페이지로 이동. 목록은 히어로처럼 5초마다 다음 공간으로 자동으로 넘어가고(`SP_DUR` — 고른 줄 아래 진행 선은 2026-11-02 사용자 요청으로 뺌, `--sp-p` 값만 계산), 섹션이 화면에 보일 때만 돌며 마우스를 올리면 멈춤(편집 모드·동작 줄이기 설정에서는 안 넘어감). 왼쪽 큰 사진 왼쪽 아래에는 제목(목록의 공간 이름 `spaces.items[i].name`을 그대로 표시)과 한 줄 설명 `spaces.items[i].cap`(편집 모드에서 바로 수정, 비우면 방문자에게 제목만)이 겹쳐 보임(`.sp-cap`). 제목 바로 옆에는 작고 흐린 층수 칸 `spaces.items[i].floor`(예: '2F', `.sp-fl`, 비우면 숨김, 2026-11-03). 섹션 제목은 게시본에서 'Info'로 바뀌어 있음 편집 모드에서는 공간을 고른 뒤 왼쪽 사진에서 사진 바꾸기. 아이엠센터·아론홀·샤론홀 줄의 링크 기본값은 홈페이지 안 페이지(`./?page=about|aaron|sharon`, 예전 `#`·venue-spaces.html은 `LEGACY_DEFAULTS`로 교체)
- **Spaces 목록 4개(2026-11-02 최종)**: 섹션 제목은 'Explore' / '아이엠센터 둘러보기 — 공연장·세미나실·입점기관'(공간+입점기관을 함께 담으려고, 예전 'Spaces'·'Info'와 그 부제들은 `LEGACY_DEFAULTS`로 새 제목으로 보여줌, 편집 막대 이름 '둘러보기(Explore)' — 섹션 id·데이터 경로는 그대로 `spaces`). 제목 오른쪽 '공간 전체 보기' 링크(`spaces.moreText`/`moreLink`)는 뺌(데이터만 남음). 아이엠홀·아론홀·샤론홀·입점기관(`./?page=guide&tab=amenity`) — 아이엠센터·방문 가이드 줄은 뺐고, 목록 아래 입점 시설 바(`.amen`, `spaces.amenities`)도 화면에서 없앰(데이터만 남음). 예전 5개짜리 게시본은 `content.js`의 `migrateSpaces()`가 합치기 **전에** 세 홀의 내용(사진·설명)은 그대로 두고 입점기관을 기본값으로 붙여 보여줌(배열은 칸 번호대로 기본값과 합쳐지므로)
- (예전) Spaces 섹션(2026-11-02): 다섯째 카드는 '방문 가이드'(`./?page=guide&tab=way`, 예전 '조스테이블' 카드 값은 `LEGACY_DEFAULTS`로 교체 — 올려 둔 사진은 그대로), 카드 아래 줄의 넷째 항목은 '조스테이블 · 입점 시설'(`./?page=guide&tab=amenity`, 예전 '주차 안내' 대신)
- What's On 포스터 줄 아래 왼쪽에 작은 회색 '행사 더보기' 링크(`.wo-foot`, 처음엔 제목 오른쪽에 뒀다가 같은 날 옮김)(`whatson.moreText/moreLink` → `./?page=events`, 글자를 지우면 숨김, 2026-11-03). 카드 렌더링은 `programCard()`로 행사 안내 페이지와 공유
- What's On 카드(2026-11-02): 제목의 괄호 묶음(<…>·(…)·[…]·《…》 등)은 `keepBrackets()`가 `.kb`(inline-block)로 감싸 한 덩어리로 줄바꿈. 상태 표시(`programs.badge`)는 `stBadge()`가 글자로 색을 정함 — 마감·종료·매진=검정, 무료=파랑, 예매…=빨강 채움, 그 밖(사전신청 등)은 테두리만
- 새 편집 항목을 추가할 때: `content.js`의 `DEFAULT_CONTENT`에 기본값 → `home.js` 템플릿에서 `t()/m()/href()/bg()`로 출력하면 편집 모드가 자동으로 붙음
- 규칙: `siteContent` 쓰기·`siteContentHistory`·`programs` 쓰기는 관리자만. Storage `site/` 경로에 관리자 쓰기가 허용되어 있어야 사진 업로드 가능(Storage 규칙은 콘솔에서 관리 중 — 저장소에 없음). 2026-10-13 확인: 비로그인 상태로 bucket 전체 목록 조회가 가능함(읽기는 공개), `site/`에는 아직 업로드된 파일이 없음 — 쓰기 허용 여부는 콘솔 규칙에서 직접 확인 필요

## 로비 키오스크 주차 등록 (2026-11-25)
모임 사용자가 로비 크롬북(키오스크)에서 **확정된 모임 선택 + 청지기 연락처 뒤 4자리**를 통과해야만 주차 업체(Amano 계열 "무료 2시간 등록" 사이트) 페이지가 열리게 하는 기능. 주차 사이트 주소는 고정된 열쇠(bearer key)라 노출을 막는 게 목적 — **주소를 이 저장소·CLAUDE.md·화면·로그에 쓰지 말 것**(관리자 화면에서 입력해 서버에만 저장).
- 흐름: `kiosk.html` — ① **장소 선택**(화면 문구는 '장소'로 통일 — 단계 표시 '장소·모임 선택', 제목 '예약 장소 선택', 뒤로 버튼 '← 장소 다시 선택'. 코드·문서의 '호실'은 내부 용어) (`kioskRooms`: 공간 관리 `spaces`에 등록된 이름을 호수 순(505~511호 → 그 밖 가나다순)으로, 이름이 하나도 없으면 기본 8곳(505~511호·샤론홀). **지혜홀·아이엠홀·아론홀**(`EXCLUDED_ROOMS`)과 로비·탕비실·테라스는 제외 — 세미나실은 샤론홀만. 화면은 **'5층 소그룹실'(505~511호)과 '세미나실'(샤론홀) 두 묶음**으로 나눠 보여줌(`roomGroupsHtml()`). **맨 아래 '상담실'(502~504호, 연한 보라 `.g3`) 묶음**이 따로 있음(아래 상담실 항목). 호실 버튼은 **테두리 없이 색 채움만**(소그룹실 연한 초록 `.g1`, 세미나실 연한 베이지 `.g2`), 글자 20px로 작게(2026-11-26 — 처음엔 30px 큰 테두리 버튼이라 한눈에 안 보였음). **5층 소그룹실은 505~507호 한 줄, 508~511호 한 줄**로 나눠 4칸 격자에 맞춰 보여줌(`.roomrow`, `roomGroupsHtml()`의 `rowsOf`). 모임 선택 상자도 테두리 없이 옅은 회색 채움. **지금 예약이 없는 호실은 연하게(`.dim`, 누를 수는 있음)** — 서버가 `activeRooms`(지금 이용 시간대의 확정 예약이 있는 호실 이름만, 모임명·청지기 없음)를 함께 내려주고 호실 목록은 1분만 재사용. 상담실은 예약 정보가 없어 연하게 하지 않음. 2026-11-26 사용자 요청으로 '어느 호실이 사용 중인지' 노출을 허용함) → 호실을 누르면 ② **모임 선택**(`kioskMeetings`는 `room`이 필수 — 고른 호실의 모임만 내려감: 한국 시간 기준 오늘 `확정` 예약 중 시작 N분 전~종료 N분 후. 다른 호실의 모임은 응답에 없고, **청지기는 `김**`처럼 앞 글자만 보이게**(`maskName`) 목록에 함께 표시(2026-11-26 사용자 요청), 연락처는 없음. 화면은 그 호실 상자 안에 예약을 **목록**(`모임명 ··· 10:00 – 12:30`, 시작 시간순)으로 보여줌 — 같은 호실에 예약이 여럿일 수 있어서. `.ritem`) → ② 연락처 뒤 4자리(`kioskVerify`, 번호 자판은 **테두리 없는 원형 버튼**·연한 초록 채움, '지움'은 연한 회베이지, '확인'은 진한 초록 — 2026-11-26) → ③ 통과 시 주차 링크를 받아 **iframe으로 열기**(기본, 120초 제한·'처음으로'·'등록을 마쳤습니다') 또는 **같은 창 이동**(`mode: 'redirect'`) → ④ 완료(제목 '감사합니다'와 '처음으로' 버튼만 — 호실·모임명·퇴실 체크 안내 문구는 2026-11-26 사용자 요청으로 삭제, 10초 후 처음으로). 처음 화면(`renderStart()`, 큰 '주차 등록하기' 버튼)에서 시작하고, 호실·모임 선택·연락처 입력 화면은 **2분 동안 아무 조작이 없으면 처음 화면으로**(`IDLE_MS`). **둥근 버튼·상단 글자색(2026-11-26)**: 호실 선택 버튼(`.roombtn`)을 뺀 일반 버튼(`.btn` — 처음으로·장소/모임 다시 선택·주차 등록하기·등록 완료 등)은 알약 모양(`border-radius:999px`), 상단 글자 '아이엠센터 주차 할인 등록'은 진회색 `#4B4F4D`(로고와 같은 색). **로고(2026-11-26)**: 1페이지의 '모임 이용자 주차 할인' 배지를 **아이엠 로고**(`.logo.big`)로 바꿈. 상단 바는 로고로 바꿨다가 같은 날 사용자 요청으로 **글자 '아이엠센터 주차 할인 등록'**(처음엔 'I AM 주차 할인 등록')으로 되돌림(`.kbar .t`). 로고 구현은 — 앱 다른 화면과 같은 `home/logo-iam.png`(투명 PNG)를 CSS mask로 진회색 `#4B4F4D`로 칠함(`.logo`·`.logo.big`, 처음엔 초록 → 검정(`#111`)이 너무 진하다고 해서 2026-11-26 진회색으로). 새 로고로 바꿀 땐 같은 이름의 투명 PNG로 교체하고 `aspect-ratio`(가로/세로, 지금 720/167)만 맞추면 됨. **화면 문구(2026-11-26 사용자 지정)**: 1페이지 = 위에서부터 (아이엠 로고) → 로고 바로 아래 작은 제목 '5·6층 예약 모임 주차 할인'(`.st` 20px, 진회색, 로고는 높이 60px, 제목과 버튼은 90px 띄움, 2026-11-26 — '전용' 대신 '예약'을 넣어 예약한 모임만 대상임을 드러냄) → 둥근 알약 모양 [주차 할인 등록 →] 버튼 (버튼 아래 안내 문장 '5층(혹은 6층) 모임 예약 사용자분들은…'은 위 제목과 겹쳐서 2026-11-26 삭제), 2페이지 '예약 장소 선택 / 모임 이용자만 주차 할인이 가능합니다.'(예전 '적용 시간: 종료 후 2시간까지' 괄호 문구는 뺌 — 서버는 여전히 `afterMin`(기본 120분)까지만 통과시킴) · 예약이 없는 장소를 누르면 '○○호(홀)에는 현재 예약 모임이 없습니다. 주차 등록은 모임 시간 후 2시간 이내에만 가능합니다. 문의: 070-7018-1439(아이엠센터 공간예약) / 카카오톡채널 ‘아이엠센터’'(2시간은 서버 `afterMin`을 그대로 씀) · 연락처 화면 '청지기(대표 사용자) 연락처 뒤 4자리를 입력해주세요 / 이용에 어려움이 있을 경우 문의 바랍니다. (070-7018-1439 / 카카오톡채널 ‘아이엠센터’)', 3페이지 '아래 화면에서 차량을 조회한 뒤 ‘무료 2시간 할인’을 등록해주세요. 모임 인원의 주차 등록이 모두 끝나면 아래 ‘등록 완료’를 눌러주세요.' + 버튼 [등록 완료](예전 '등록을 마쳤습니다'). 이 문구들은 사용자가 정한 말투(해요체 섞임)를 그대로 쓴 것이라 '-(니)다'체 규칙의 예외. **주차 화면(iframe)은 '움직임이 없어진 뒤' 2분(`PARK_IDLE_SEC`)이 지나면 처음으로** — 움직임이 있으면 시간을 처음부터 다시 잼. 움직임으로 보는 것: ① 이 화면을 누르거나·움직이거나(마우스·터치·키·휠) ② 창 포커스가 바뀔 때(blur/focus — 업체 화면 안을 처음 누르면 발생) ③ 업체 페이지가 새로 열릴 때(iframe `load` — 차량 조회·선택·등록 단계 이동). **한계: 업체(다른 도메인) 화면 안에서 계속 누르거나 입력하기만 하면 이 화면은 알 수 없음** → 남은 시간이 30초 이하가 되면 '계속 이용하기' 안내(`#warn`)를 띄워 누르면 시간을 다시 잼. 모임 목록은 60초마다 갱신
- 서버(`functions/index.js`의 `kioskMeetings`·`kioskVerify`, 판정 로직은 `functions/lib/kiosk.js`): 기기 키(`system/kioskConfig.key`)가 맞아야만 응답(없으면 permission-denied) → 키 없는 폰·외부에서는 모임 목록도 링크도 못 받음. 연락처는 비공개 데이터라 서버에서만 비교, 연속 실패는 **모임(예약)별** `kioskAttempts/{예약id}`로 세어 N회 틀리면 M분 잠금(맞는 번호도 잠긴 동안 거부). 연락처가 없는 예약은 링크를 주지 않음. 링크는 https만 허용. 성공·실패(불일치·잠김·연락처 없음)는 `parkingLogs`에 기록(모임명·호실·청지기·결과, 링크·연락처는 저장 안 함)
- **상담실 담당 목회자 명단(2026-11-26)**: 관리자가 `kiosk-admin.html` '상담실 자유 등록'의 '목회자 명단'·'사모님 명단'(각각 한 줄에 한 명, 2026-11-26 구역 분리)에 이름을 넣으면 `system/kioskConfig.counselPastors`·`counselSpouses`(배열, `cleanPastorList()`로 한글·영문 2~20자·중복 제거·최대 100명)에 저장됨. **키오스크에서는 이용자가 성함을 직접 입력**(선택 버튼 없음 — 명단이 화면에 노출되지 않게)하고, 서버(`kioskCounseling`)가 입력값을 명단과 대조해 두 명단 어디에도 없으면 `permission-denied`로 거부(`parkingLogs`에 결과 '명단에 없음'), 통과한 기록에는 `role`('목회자'|'사모님', `counselRoleOf()`)이 남고 관리자 기록 표의 이름 옆에 표시됨. 키오스크 입력칸 문구는 아직 '담당 목회자 성함'. 명단은 `kioskRooms` 응답에 포함되지 않음. **두 명단이 모두 비어 있으면 어떤 성함이든 통과**(예전 방식). 설정 변경은 서버 설정 캐시(60초) 때문에 최대 1분 뒤 반영. 이름은 추측 가능하고 등록 횟수 제한이 없으므로(상한 삭제됨) 남용 여부는 등록 기록으로만 확인
- **상담실 자유 등록(2026-11-26)**: 502·503·504호(`COUNSEL_ROOMS`)는 별도 시스템("원천교회 묵상 및 상담실 예약 시스템", Firebase 직접 연결 + 구글 로그인 필요 — 로그인 없이 읽을 공개 주소가 없어 **연동하지 못함**, 예약자 성함만 있고 연락처·사유 없음)에서 예약받아 우리 예약 데이터에 없음. 그래서 호실 선택 맨 아래 '상담실' 묶음을 누르면 **'모임을 예약한 담당 목회자 성함'만 입력**(한글·영문 2~20자, `cleanPastorName`, 예약 확인 없음) → `kioskCounseling` 호출(상담실 화면 안내 문구는 다른 장소와 같은 '모임 이용자만 주차 할인이 가능합니다.'(`discountNote()`), 2026-11-26 — 처음엔 '사전 예약 이용자만…'이었다가 통일) → 주차 링크. 안전장치: 켜고 끄기(`counselEnabled`)·(하루 등록 상한은 2026-11-26 사용자 요청으로 삭제 — 예전 `counselDailyCap` 값은 설정 문서에 남아 있어도 무시됨)·모든 시도를 `parkingLogs`에 기록(`category:'상담실'`, 모임명 `상담실 (자유 등록)`, `pastor`·`steward`=입력한 성함, 결과 `열림`/`명단에 없음`). **이 경로는 예약을 확인하지 않아 월 1회쯤 직원이 상담 시스템 예약과 대조해야 함**. 502~504호가 `spaces`에 등록돼 있어도 일반 호실 목록·모임 목록에는 안 나옴(`isKioskRoom`이 제외). 나중에 상담 시스템 관리자가 '시간·호실만 내보내는 주소'(또는 읽기 전용 접근)를 열어 주면, 호실을 누른 뒤 '지금 예약이 있는 시간대인지' 확인만 추가할 수 있음(이름은 가져오지 않는 방향)
- 설정 문서 `system/kioskConfig`(관리자 전용): `enabled`·`mode`('iframe'|'redirect')·`beforeMin`(기본 30)·`afterMin`(기본 120, 종료 후 몇 분까지 할인 등록 가능)·`failLimit`·`lockMin`·`counselEnabled`·`counselPastors`·`counselSpouses`·`key`·`parkingUrl`. `kiosk-admin.html`이 읽고 씀(주차 링크는 한 번 저장하면 화면에 다시 안 보임, 비워 두고 저장하면 기존 값 유지). **기기 연결**: '새 키 발급'이 보여 주는 설정 주소(`kiosk.html?setup=키`)를 키오스크 기기에서 한 번 열면 localStorage `iamKioskKey`에 저장되고 주소창에서 키가 지워짐. 새 키를 발급하면 이전 기기는 막힘
- **속도(2026-11-26)**: 서버 함수가 한동안 안 쓰이면 꺼졌다가 첫 호출 때 느려지는 문제를 줄이려고 ① 키오스크 화면이 열려 있는 동안 4분마다, 그리고 화면을 처음 만질 때(1분 간격 제한) `kioskRooms`·`kioskMeetings`·`kioskVerify`·`kioskCounseling`에 `warm: true` 호출을 미리 보냄(키 확인만 하고 기록·검사는 없음) ② 호실 목록·모임 목록은 각각 1분 동안 화면이 기억(처음 화면으로 돌아가면 모임 목록 기억은 지움)하고 호실 버튼을 누르는 순간(pointerdown) 요청을 먼저 보냄 ③ 서버는 `system/kioskConfig`를 인스턴스 메모리에 60초 보관(`KIOSK_CONFIG_TTL_MS`, 0이면 끔) — **그래서 설정·기기 키 변경, 키오스크 끄기는 최대 1분 뒤 반영** ④ `kioskMeetings`는 설정 확인과 오늘 예약 조회를 동시에 시작. 그래도 느리면 함수 최소 인스턴스 1(월 소액 비용)이나 서울 리전 이전(Firestore 위치 확인 필요)을 검토
- 규칙: `parkingLogs`는 관리자만 읽기·쓰기 불가(서버 전용), `kioskAttempts`는 규칙 없음(클라이언트 전면 차단). 테스트: `node tests/kiosk-logic.test.mjs`(에뮬레이터 불필요), `cd tests && npm test`(규칙)·`npm run test:kiosk`(함수 통합, 에뮬레이터)
- **미확인·주의**: ① iframe으로 주차 사이트가 정상 동작하는지는 실제 기기에서 아직 시험 못 함(업체 세션 쿠키에 SameSite가 없어 크롬에서 막힐 수 있음) — 안 되면 설정에서 '같은 창으로 이동'으로 바꾸고, (예전에 있던 '화면이 비어 있다면 여기를 눌러 주세요' 버튼은 2026-11-26 사용자 요청으로 뺌 — 안 열리면 관리자 설정에서 방식을 바꾸는 수밖에 없음). 이동 방식은 끝난 뒤 처음 화면으로 자동 복귀하지 않으므로 기기 쪽(크롬북 관리 콘솔 키오스크 앱·유휴 시 재시작) 설정 필요 ② 실제 주차 등록(차량 수)은 업체 사이트라 우리가 알 수 없음 — '열림' 횟수만 기록, 한 달에 한 번 업체 기록과 대조 ③ 크롬북을 구글 관리 콘솔에서 키오스크 앱(시작 주소 `kiosk.html`, 허용 주소 우리 사이트+주차 사이트)으로 지정해야 주소창이 안 보임 ④ 호실 QR(퇴실 체크 연동)·차량 수 입력은 아직 안 만듦

## 저장공간 정리 (관리자 전용 페이지, index.html `go('storage-cleanup')`)
- **오래된 사진·첨부파일 압축**: `spaces`(공간 사진)·`venue_requests`(큐시트) Storage 파일 중 6개월
  지난 이미지를 화질 낮춰 같은 경로에 재업로드(원본 URL 유지, 파일 자체는 삭제 안 함).
  `system/storageCleanup` 문서에 마지막 실행 기록
- **오래된 예약 처리 이력 축약**: `reservations`는 삭제·핵심 필드 변경이 금지된 대상이라, 예약
  날짜가 6개월 지난 문서의 `history`(처리 이력) 배열만 "N건 처리 이력 (6개월 경과, 축약됨)" 한
  줄로 요약(`runHistoryCleanup()`) — 공간·날짜·시간·담당자·상태 등 다른 필드는 전혀 안 건드림.
  이미 축약한 문서는 `historyCompacted: true`로 표시해 재실행 시 건너뜀. `system/historyCleanup`
  문서에 마지막 실행 기록

## 주의사항
- **데이터 절대 삭제 금지** — Firestore 실제 운영 데이터 (예약(`reservations`) 등 핵심 운영 데이터 대상)
  - 예외: `checkouts`(퇴실 체크 기록)는 청소 체크리스트 성격이라 장기 보관 필요 없음 — checkouts.html에
    관리자가 직접 확인/삭제할 수 있는 버튼이 있음 (사용자 명시적 요청으로 추가된 예외)
  - `reservations`의 `history` 필드만은 "저장공간 정리" 페이지에서 6개월 지난 문서에 한해 요약
    축약이 허용됨(위 참고) — 그 외 필드·문서 자체는 여전히 삭제·덮어쓰기 금지
- index.html 수정 시 문법 오류 주의 (4500줄+ 단일 파일)
- Firebase CI 토큰은 GitHub Secret `FIREBASE_TOKEN`에 저장됨 (채팅/코드에 노출 금지)
