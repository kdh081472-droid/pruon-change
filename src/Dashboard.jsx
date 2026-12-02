import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase, isViewDept } from './supabase.js'
import { useAppData, SALES_DEPT } from './data.js'
import { Ctx, Person, ICON, useWide, useWidth, WIDE, calcWide, usePanels, useApp as useAppCtx } from './ctx.jsx'
import { dd, iso, todayMid, errText } from './util.js'
import { MineTab, NewChatBlock } from './Mine.jsx'
import TimelineTab, { Calendar, ProductCard } from './Timeline.jsx'
import Admin from './Admin.jsx'
import Summary from './Summary.jsx'
import HelpBot from './HelpBot.jsx'
import Sidebar, { DockEmpty } from './Sidebar.jsx'
import NpApp, { npBadge } from './Np.jsx'
import Sheet, { sheetGuard } from './Sheets.jsx'
import NewChange, { emptyForm } from './NewChange.jsx'
import Chat from './Chat.jsx'
import Report from './Report.jsx'
import Settings from './Settings.jsx'
import GroupView, { GroupDock } from './GroupView.jsx'
import ChatTab, { RoomList } from './Rooms.jsx'
import { popupAssign, openAssignPopup } from './popchat.js'
import { AssignSheet, GroupAssignSheet } from './Sheets.jsx'
import { popupRoom, popupList, popupJump, channel, toMain, openPopup, openListPopup, announceWindow, MAIN_NAME, goParam } from './popchat.js'

export default function Dashboard({ session }) {
  const uid = session.user.id
  const { db, err, reload, markReadLocal: markLocal } = useAppData(uid)
  const popRoom = useMemo(() => popupRoom(), [])          // 대화 작은 창으로 열린 경우 그 방
  const popList = useMemo(() => !popRoom && popupList(), [popRoom])   // 대화 목록 창
  const popAssign = useMemo(() => (!popRoom && !popList ? popupAssign() : null), [popRoom, popList])   // 할 일 배정 창
  const isPop = !!(popRoom || popList || popAssign)
  useEffect(() => (popRoom ? announceWindow(popRoom) : undefined), [popRoom])
  const isPopRef = useRef(isPop); isPopRef.current = isPop
  const [popJump, setPopJump] = useState(() => (popRoom ? popupJump() : null))
  // 읽음 표시: 내 화면에 먼저 반영 + 다른 창(대화 작은 창 ↔ 앱 창)에도 바로 알림
  const markReadLocal = useCallback((room, lastId) => {
    markLocal(room, lastId)
    const c = channel(); if (c) c.postMessage({ type: 'read', uid, room, id: lastId })
  }, [markLocal, uid])
  useEffect(() => {
    const c = channel(); if (!c) return
    const on = e => {
      const d = e.data || {}
      if (d.type === 'read' && d.uid === uid) markLocal(d.room, d.id)
      // 할 일 배정 창에서 저장 → 앱 창에 알림 띄우고 새로 불러옴 (배정 창은 저장 후 바로 닫힘)
      if (d.type === 'assigned' && d.uid === uid && !isPopRef.current) { reloadRef.current && reloadRef.current(); toastRef.current && toastRef.current(d.msg) }
    }
    c.addEventListener('message', on)
    return () => c.removeEventListener('message', on)
  }, [markLocal, uid])
  // 뒤로 가기·새로고침: 브라우저 기록에 남겨 둔 '보던 화면' (없으면 처음 화면)
  const hist0 = useMemo(() => {
    if (isPop || goParam()) return null
    try {
      const h = window.history.state
      const n = h && h.pruon ? JSON.parse(h.nav) : null
      if (!n) return null
      const w = calcWide()
      if (!w && (n.tab === 'summary' || n.tab === 'product')) return { tab: 'timeline', v: n.tab === 'summary' ? 'summary' : 'timeline' }
      return n
    } catch (_) { return null }
  }, [])
  const [tab, setTab] = useState(hist0 ? hist0.tab : null)
  const [sheet, setSheet] = useState(null)       // {kind:'task', tid} | {kind:'target'|'stop'|'resume'|'assign', cid}
  const [chatCid, setChatCid] = useState(null)   // 휴대폰 대화 창: 방(room)
  const [chatJump, setChatJump] = useState(null) // 휴대폰 대화 검색에서 고른 글 { q, mid, t }
  const [reportCid, setReportCid] = useState(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const [npOv, setNpOv] = useState(false)          // 신제품 모드: 처리 창·대화 창 열림
  const npCloseRef = useRef(null)
  const [toastMsg, setToastMsg] = useState('')
  const toastT = useRef(null)
  const t0 = todayMid()
  const [ui, setUi] = useState({
    view: (hist0 && hist0.v) || 'timeline', q: '', calMonth: iso(new Date(t0.getFullYear(), t0.getMonth(), 1)),
    calMine: true, calSel: iso(t0), open: {}, showClosed: false,
    ...(hist0 && hist0.np ? { npTab: hist0.np.split('|')[0] || undefined, npSel: hist0.np.split('|')[1] || null } : {}),
  })
  // 변경 등록에서 쓰던 내용: 이 브라우저에 임시 저장 (새로고침·앱 업데이트에도 남음, 등록하면 지움, 14일 지나면 버림)
  const draftKey = 'pruon_newdraft_' + uid
  const [nf, setNf] = useState(() => {
    if (isPop) return null
    try {
      const d = JSON.parse(localStorage.getItem(draftKey) || 'null')
      if (!d || !d.f || Date.now() - d.at > 14 * 86400000) return null
      return { ...emptyForm(), ...d.f, restored: true }
    } catch (_) { return null }
  })
  useEffect(() => {
    if (isPop) return
    const t = setTimeout(() => {
      try {
        const has = nf && (nf.title.trim() || nf.desc.trim() || nf.reason.trim() || nf.target || nf.list || nf.items.some(i => i.name.trim()))
        if (!has) return localStorage.removeItem(draftKey)
        localStorage.setItem(draftKey, JSON.stringify({ at: Date.now(), f: { ...nf, ai: null, tab: 'manual', presetMode: null, presetErr: '', err: '', addDept: null, restored: undefined } }))
      } catch (_) {}
    }, 400)
    return () => clearTimeout(t)
  }, [nf, isPop, draftKey])
  const [sel, setSel] = useState(hist0 ? hist0.sel || null : null)          // PC 넓은 화면에서 고른 제품
  const [selGroup, setSelGroup] = useState(hist0 ? hist0.g || null : null) // 고른 묶음 (품목별 관리)
  const wide = useWide()
  const [isAdmin, setIsAdmin] = useState(false)
  const [adminMode, setAdminMode] = useState(false)

  const me = db && db.people[uid]
  const viewer = !!me && (isViewDept(me.department) || !!me.left_at)
  // 관리자 여부는 본인만 확인 가능 (다른 사람 화면에는 표시 안 됨)
  useEffect(() => {
    if (!me) return
    supabase.rpc('my_is_admin').then(({ data }) => { setIsAdmin(!!data); if (!data) setAdminMode(false) })
  }, [me && me.department, me && me.left_at, db])
  // 마지막 접속 시각 기록: 앱을 열 때 + 앱 화면으로 돌아올 때 (서버에서 10분에 한 번만 저장)
  useEffect(() => {
    if (!me || me.left_at) return
    const touch = () => { if (document.visibilityState === 'visible') supabase.rpc('touch_seen').then(() => {}, () => {}) }
    touch()
    document.addEventListener('visibilitychange', touch)
    return () => document.removeEventListener('visibilitychange', touch)
  }, [me && me.id, me && me.left_at])
  // 퇴사 처리된 계정이면 로그아웃
  useEffect(() => { if (me && me.left_at) { const t = setTimeout(() => supabase.auth.signOut(), 2500); return () => clearTimeout(t) } }, [me && me.left_at])

  useEffect(() => {
    if (me && tab === null) setTab(viewer ? (wide ? 'summary' : 'timeline') : 'mine')
  }, [me, viewer, tab])
  // 부서를 임원↔다른 부서로 바꾼 경우 맞는 탭으로
  useEffect(() => {
    if (!me || tab === null) return
    if (viewer && (tab === 'mine' || tab === 'new' || tab === 'late')) setTab(wide ? 'summary' : 'timeline')
    if (!viewer && tab === 'late') setTab('mine')
    if (viewer) setUi(u => (u.calMine ? { ...u, calMine: false } : u))
  }, [viewer, me, tab, wide, sel])

  // 창 폭이 바뀌어도 보던 화면을 이어서 보여주기 (PC ↔ 휴대폰 화면)
  const prevWide = useRef(wide)
  useEffect(() => {
    if (prevWide.current === wide || !me || tab === null) { prevWide.current = wide; return }
    prevWide.current = wide
    if (!wide) {
      // PC → 좁은 화면: 제품 화면은 '제품별'에서 그 제품을 펼친 채로, PC 달력은 '달력'으로
      if (tab === 'product') {
        setTab('timeline')
        setUi(u => ({ ...u, view: 'timeline', q: '', open: sel ? { ...u.open, [sel]: true } : u.open }))
        if (sel) setTimeout(() => { const el = document.getElementById('p' + sel); el && el.scrollIntoView({ block: 'start' }) }, 80)
      } else if (tab === 'timeline') setUi(u => ({ ...u, view: 'calendar' }))
      else if (tab === 'summary') { setTab('timeline'); setUi(u => ({ ...u, view: 'summary' })) }
    } else if (tab === 'timeline' && ui.view === 'summary') {
      setTab('summary')
    } else if (tab === 'timeline' && ui.view !== 'calendar') {
      // 좁은 화면 '제품별' → PC: 펼친 제품이 있으면 그 제품 화면, 없으면 달력
      const openIds = Object.keys(ui.open).filter(k => ui.open[k] && db && db.changeMap[k])
      if (openIds.length) { setSel(openIds[openIds.length - 1]); setTab('product') }
    }
  }, [wide])

  // 브라우저 탭 제목에 안 읽은 대화 수: (3) 푸르온 변경점 관리
  const baseTitle = useRef(document.title || '푸르온 변경점 관리')
  useEffect(() => {
    if (!db || !uid) return
    if (popAssign) {
      const isG = popAssign.startsWith('g:'), x = isG ? db.groupMap[popAssign.slice(2)] : db.changeMap[popAssign]
      document.title = (isG ? '할 일 일괄 배정' : '할 일 배정') + (x ? ' · ' + x.title : '')
      return
    }
    if (popRoom) {
      const isG = popRoom.startsWith('g:'), x = isG ? db.groupMap[popRoom.slice(2)] : db.changeMap[popRoom]
      const n = db.messages.filter(m => m.room === popRoom && m.user_id !== uid && !m.deleted && m.id > (db.reads[uid + '|' + popRoom] || 0)).length
      document.title = (n > 0 ? '(' + n + ') ' : '') + (x ? x.title + (isG ? ' · 묶음 전체 대화' : '') : '대화')
      return
    }
    const rd = room => db.reads[uid + '|' + room] || 0
    const n = db.messages.filter(m => m.user_id !== uid && !m.deleted && m.id > rd(m.room)).length
    document.title = (n > 0 ? '(' + (n > 999 ? '999+' : n) + ') ' : '') + (popList ? '대화 · ' : '') + baseTitle.current
  }, [db, uid])

  const toast = useCallback(m => {
    setToastMsg(m)
    clearTimeout(toastT.current)
    toastT.current = setTimeout(() => setToastMsg(''), 2600)
  }, [])

  const app = useMemo(() => {
    if (!db || !me) return null
    const C = id => db.changeMap[id]
    const tOf = cid => (db.changeMap[cid] ? db.changeMap[cid].tasks : [])
    // 전환일이 지났는데 아직 처리 안 된 할 일 (마감일 기능은 없음)
    const isLate = t => t.status === '대기' && C(t.change_id) && C(t.change_id).status === '진행중' && dd(C(t.change_id).target_date) < 0
    const overdue = c => !!c && c.status === '진행중' && dd(c.target_date) < 0 && c.tasks.some(t => t.status === '대기')
    // 영업 할 일: 그 변경의 영업 담당자 + 함께 처리하는 사람(겸직자)이 처리 · 담당이 비어 있는 기존 건은 영업 부서
    const helping = new Set((db.salesHelpers || []).filter(h => h.helper === uid).map(h => h.owner))
    const salesOwner = c => (c && c.sales_owner) || null
    const salesMine = c => { const o = salesOwner(c); return !!o && (o === uid || helping.has(o)) }
    const canDoTask = t => {
      if (viewer || !t) return false
      if (t.department === SALES_DEPT) { const c = C(t.change_id); return salesOwner(c) ? salesMine(c) : me.department === SALES_DEPT }
      return t.department === me.department
    }
    // 내 할 일에 보이는 것: 우리 부서 할 일 + 내가 담당(함께 처리)하는 변경의 영업 할 일 (담당 미정 영업 건은 안 보임)
    const inMine = t => (t.department === SALES_DEPT ? salesMine(C(t.change_id)) : t.department === me.department)
    // 방(room): 변경 id 또는 'g:'+묶음 id
    const myRead = room => db.reads[uid + '|' + room] || 0
    const unread = room => db.messages.filter(m => m.room === room && m.id > myRead(room) && m.user_id !== uid && !m.deleted)
    const mentionsMe = m => (m.mention_users || []).includes(uid) || (m.mention_depts || []).includes(me.department)
    const unreadCnt = m => db.profiles.filter(p => p.id !== m.user_id && (db.reads[p.id + '|' + m.room] || 0) < m.id).length
    // 서버 함수 실행 → 성공하면 다시 불러오기
    const run = async (fn, args, okMsg) => {
      const { data, error } = await supabase.rpc(fn, args)
      if (error) return { error: errText(error) }
      await reload()
      if (okMsg) toast(typeof okMsg === 'function' ? okMsg(data) : okMsg)
      return { data }
    }
    const selectProduct = cid => {
      setSel(cid); setTab('product'); setSheet(null)
      setTimeout(() => { const el = document.querySelector('.wide-main'); el && el.scrollTo(0, 0) }, 0)
    }
    const goChange = cid => {
      if (wide) return selectProduct(cid)
      setTab('timeline')
      setUi(u => ({ ...u, view: 'timeline', q: '', open: { ...u.open, [cid]: true }, showClosed: u.showClosed || (C(cid) && C(cid).status === '종결') }))
      setTimeout(() => { const el = document.getElementById('p' + cid); el && el.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, 80)
    }
    return {
      // 할 일 배정을 따로 띄운 창으로 (PC). 막히면 false
      // '+ 할 일 배정' 버튼: PC는 바로 따로 띄운 창으로, 팝업이 막히면 이 화면 안의 창으로 (휴대폰은 화면 안의 창)
      startAssign: room => {
        const g = room.startsWith('g:'), sh = g ? { kind: 'gassign', gid: room.slice(2) } : { kind: 'assign', cid: room }
        if (!wide) return setSheet(sh)
        if (openAssignPopup(room)) return setSheet(null)
        setSheet(sh); toast('팝업이 막혀 있어 이 화면에서 엽니다. 주소창 오른쪽의 팝업 차단 표시를 눌러 허용하면 다음부터 따로 뜹니다.')
      },
      openAssignWin: room => { const ok = openAssignPopup(room); if (ok) setSheet(null); else toast('팝업이 막혀 있습니다. 주소창 오른쪽의 팝업 차단 표시를 눌러 허용해주세요.'); return ok },
      db, me, uid, viewer, wide, ui, setUi, C, tOf, isLate, overdue, unread, canDoTask, inMine, salesMine, helping, isAdmin, setAdminMode, mentionsMe, unreadCnt, run, reload, toast,
      sheet, setSheet,
      openTask: tid => setSheet({ kind: 'task', tid }),
      openSheet: (kind, cid) => setSheet({ kind, cid }),
      // 대화 열기: PC는 제품 화면(묶음 방은 묶음 화면), 휴대폰은 대화 창
      openChat: (room, jump) => {
        const isG = String(room).startsWith('g:')
        if (wide) { if (isG) { setSelGroup(room.slice(2)); setTab('group'); setSheet(null); return } return selectProduct(room) }
        setSheet(null); setChatJump(jump || null); setChatCid(room)
      },
      // PC 대화 탭에서 그 방 열기
      goChat: room => { setUi(u => ({ ...u, chatRoom: room })); setTab('chat'); setSheet(null) },
      selectProduct,
      openReport: cid => setReportCid(cid),
      goChange, markReadLocal,
      // 신제품 상세로 (메일 링크 등)
      goNp: id => { setSheet(null); setChatCid(null); setTab('np'); setUi(u => ({ ...u, npTab: id ? 'detail' : undefined, npSel: id || null })) },
      goSummary: () => {
        setSheet(null)
        if (wide) setTab('summary'); else { setTab('timeline'); setUi(u => ({ ...u, view: 'summary' })) }
        setTimeout(() => { const el = document.querySelector('.wide-main'); el ? el.scrollTo(0, 0) : window.scrollTo(0, 0) }, 0)
      },
      goGroup: gid => {
        setSelGroup(gid); setTab('group'); setSheet(null); setChatCid(null)
        setTimeout(() => { const el = document.querySelector('.wide-main'); el ? el.scrollTo(0, 0) : window.scrollTo(0, 0) }, 0)
      },
    }
  }, [db, me, uid, viewer, wide, ui, sheet, reload, toast, markReadLocal, isAdmin])

  // 대화 작은 창: 제품·묶음·할 일 열기는 원래 앱 창에서
  const reloadRef = useRef(null); reloadRef.current = reload
  const toastRef = useRef(null); toastRef.current = toast
  const popApp = useMemo(() => app && isPop ? {
    ...app,
    // 배정 창: 저장 알림은 앱 창으로 넘김
    run: popAssign ? (async (fn, args, okMsg) => {
      const r = await app.run(fn, args, null)
      if (!r.error && okMsg) { const m = typeof okMsg === 'function' ? okMsg(r.data) : okMsg; const c = channel(); if (c) c.postMessage({ type: 'assigned', uid, msg: m }); toast(m) }
      return r
    }) : app.run,
    goChange: id => toMain({ kind: 'change', id }),
    selectProduct: id => toMain({ kind: 'change', id }),
    goGroup: id => toMain({ kind: 'group', id }),
    openTask: id => toMain({ kind: 'task', id }),
    openChat: room => openPopup(room), goChat: room => openPopup(room),
  } : null, [app, isPop, popAssign])
  const appRef = useRef(app); appRef.current = app
  useEffect(() => {
    const on = e => {
      if (e.origin !== location.origin) return
      const d = e.data || {}
      if (d.type === 'pruon-jump' && popRoom) setPopJump({ q: d.q, mid: d.mid, t: Date.now() })
      if (d.type === 'pruon-go' && popList) { const { type, ...rest } = d; return toMain(rest) }   // (예전 방식) 목록 창 → 앱 창으로 넘김
      if (d.type === 'pruon-go' && !isPop) goTo(d)
    }
    window.addEventListener('message', on)
    // 팝업이 막혀 새 창을 못 연 경우의 알림
    const c = channel()
    const onBc = e => { const d = e.data || {}; if (d.type === 'pruon-go' && !isPop) goTo(d) }
    if (c) c.addEventListener('message', onBc)
    return () => { window.removeEventListener('message', on); if (c) c.removeEventListener('message', onBc) }
  }, [popRoom, isPop, popList])
  // 앱 창 이름: 대화 창이 '제품 열기' 할 때 이 창을 찾음
  useEffect(() => { if (!isPop) { try { window.name = MAIN_NAME } catch (_) {} } }, [isPop])
  // 대화 창에서 열어달라는 화면으로 이동
  const goTo = d => {
    const a = appRef.current; if (!a) return
    if (d.kind === 'change' && a.db.changeMap[d.id]) a.goChange(d.id)
    if (d.kind === 'group' && a.db.groupMap[d.id]) a.goGroup(d.id)
    if (d.kind === 'task') { const t = a.db.tasks.find(x => String(x.id) === String(d.id)); if (t) a.openTask(t.id) }
    // 메일의 [대화 열기]: 그 방으로 (PC는 제품·묶음 화면의 대화, 휴대폰은 대화 창)
    if (d.kind === 'np') a.goNp(d.id)
    if (d.kind === 'chat') { const r = String(d.id); if (r.startsWith('g:') ? a.db.groupMap[r.slice(2)] : a.db.changeMap[r]) a.openChat(r) }
  }
  // ?go=종류:id 로 열린 경우 (앱 창이 없을 때 대화 창이 새로 연 것) — 한 번만 이동하고 주소 정리
  const goDone = useRef(false)
  useEffect(() => {
    if (isPop || goDone.current || !app || tab === null) return
    const g = goParam(); goDone.current = true
    if (!g) return
    goTo(g)
    try { history.replaceState(null, '', location.pathname) } catch (_) {}
  }, [app, tab, isPop])

  // ---- 뒤로 가기: 화면을 옮길 때마다 브라우저 기록에 남기고, 뒤로 누르면 앞 화면으로 (열린 창이 있으면 창부터 닫음)
  const navKey = tab ? JSON.stringify({ tab, sel: tab === 'product' ? sel : null, g: tab === 'group' ? selGroup : null, v: !wide && tab === 'timeline' ? ui.view : null, np: tab === 'np' ? (ui.npTab || '') + '|' + (ui.npSel || '') : null }) : null
  const ovOpen = !!(sheet || (!wide && chatCid) || reportCid || helpOpen || adminMode || (tab === 'np' && npOv))
  const ovRef = useRef(ovOpen); ovRef.current = ovOpen
  const sheetRef = useRef(sheet); sheetRef.current = sheet
  const skipPop = useRef(false)
  useEffect(() => {
    if (isPop || !navKey) return
    const cur = { pruon: 1, nav: navKey, ov: ovOpen ? 1 : 0 }
    try {
      const hs = window.history.state
      if (!hs || !hs.pruon) { window.history.replaceState({ ...cur, ov: 0 }, ''); if (ovOpen) window.history.pushState(cur, ''); return }
      if (hs.nav === cur.nav && hs.ov === cur.ov) return
      if (hs.ov === 1 && !ovOpen) {
        if (hs.nav === cur.nav) { skipPop.current = true; window.history.back() }   // 창을 화면에서 닫음 → 기록도 한 칸 되돌림
        else window.history.replaceState(cur, '')                                    // 창을 닫으면서 다른 화면으로 감
        return
      }
      window.history.pushState(cur, '')
    } catch (_) {}
  }, [navKey, ovOpen, isPop])
  useEffect(() => {
    if (isPop) return
    const on = e => {
      const s = e.state
      if (skipPop.current) { skipPop.current = false; return }
      if (!s || !s.pruon) return
      if (s.ov === 1) { if (!ovRef.current) window.history.back(); return }        // 다시 열 수 없는 창 기록은 건너뜀
      // 쓰던 글이 있는 창: 한 번은 막고 알림
      if (sheetRef.current && sheetGuard(toast)) { try { window.history.pushState({ ...s, ov: 1 }, '') } catch (_) {} return }
      setSheet(null); setChatCid(null); setChatJump(null); setReportCid(null); setHelpOpen(false); setAdminMode(false)
      if (npCloseRef.current) npCloseRef.current()
      let n = null
      try { n = JSON.parse(s.nav) } catch (_) { return }
      setTab(n.tab)
      if (n.sel) setSel(n.sel)
      if (n.g) setSelGroup(n.g)
      if (n.v) setUi(u => ({ ...u, view: n.v }))
      if (n.np) { const [a, b] = n.np.split('|'); setUi(u => ({ ...u, npTab: a || undefined, npSel: b || null })) }
    }
    window.addEventListener('popstate', on)
    return () => window.removeEventListener('popstate', on)
  }, [isPop, toast])

  // PC 화면: 왼쪽 목록·오른쪽 대화칸 접기/펼치기 (훅이라 아래 return들보다 먼저)
  const NO_DOCK = ['timeline', 'summary', 'new', 'settings', 'chat', 'np']
  const hasDock = !!tab && !NO_DOCK.includes(tab)
  const dockDot = !!(app && hasDock && (tab === 'product' && sel ? app.unread(sel).length : tab === 'group' && selGroup ? app.unread('g:' + selGroup).length : 0))
  const panels = usePanels(hasDock, dockDot, wide && tab !== 'np' && !adminMode)

  if (err && !db) return <Fail msg={'불러오지 못했습니다: ' + err} />
  if (!db) return <div className="auth"><div className="auth-card"><p className="muted">불러오는 중…</p></div></div>
  if (!me) return <Fail msg="프로필이 없습니다. 가입이 제대로 끝나지 않았을 수 있습니다. 로그아웃 후 다시 가입하거나 관리자에게 문의해주세요." />
  if (me.left_at) return <Fail msg="퇴사 처리된 계정입니다. 잠시 후 로그아웃됩니다." />
  if (!app || !tab) return null
  if (popRoom) {
    const ok = popRoom.startsWith('g:') ? db.groupMap[popRoom.slice(2)] : db.changeMap[popRoom]
    return (
      <Ctx.Provider value={popApp}>
        <div className="pop-wrap">
          {ok ? <Chat cid={popRoom} tab popup onClose={() => window.close()} searchQ={popJump && popJump.q} jumpTo={popJump && popJump.mid ? popJump : null} onSearchClose={() => setPopJump(null)} />
            : <div className="ct-empty"><b>대화방을 찾을 수 없습니다</b><span>지워졌거나 볼 수 없는 대화입니다.</span></div>}
        </div>
        {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
        {err && <div className="netbar">연결이 불안정합니다. 잠시 후 자동으로 다시 시도합니다.</div>}
      </Ctx.Provider>
    )
  }
  if (popAssign) {
    const isG = popAssign.startsWith('g:'), id = isG ? popAssign.slice(2) : popAssign
    const x = isG ? db.groupMap[id] : db.changeMap[id]
    const live = x && (isG ? (x.kids || []).some(k => k.status === '진행중') : x.status === '진행중')
    return (
      <Ctx.Provider value={popApp}>
        <div className="pop-wrap pop-assign">
          <div className="sheet sheet-xl sheet-pop" role="main">
            {live ? (isG ? <GroupAssignSheet gid={id} close={() => window.close()} inPop /> : <AssignSheet cid={id} close={() => window.close()} inPop />)
              : <div className="ct-empty"><b>{x ? '진행 중인 변경이 아닙니다' : '변경을 찾을 수 없습니다'}</b><span>{x ? '종결된 변경에는 할 일을 배정할 수 없습니다.' : '지워졌거나 볼 수 없는 변경입니다.'}</span><button type="button" className="btn ghost" onClick={() => window.close()}>창 닫기</button></div>}
          </div>
        </div>
        {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
        {err && <div className="netbar">연결이 불안정합니다. 잠시 후 자동으로 다시 시도합니다.</div>}
      </Ctx.Provider>
    )
  }
  if (popList) {
    return (
      <Ctx.Provider value={popApp}>
        <div className="pop-wrap pop-list"><ChatTab inWindow /></div>
        {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
        {err && <div className="netbar">연결이 불안정합니다. 잠시 후 자동으로 다시 시도합니다.</div>}
      </Ctx.Provider>
    )
  }
  if (tab === 'np') {
    return (
      <Ctx.Provider value={app}>
        <NpApp onOverlay={setNpOv} closeRef={npCloseRef} onExit={() => { setTab(viewer ? (wide ? 'summary' : 'timeline') : 'mine'); window.scrollTo(0, 0) }} />
        {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
        {err && <div className="netbar">연결이 불안정합니다. 잠시 후 자동으로 다시 시도합니다.</div>}
        {helpOpen && <HelpBot full={!wide} onClose={() => setHelpOpen(false)} />}
      </Ctx.Provider>
    )
  }
  if (adminMode && isAdmin) return <Ctx.Provider value={app}><Admin onExit={() => setAdminMode(false)} />{toastMsg && <div className="toast" role="status">{toastMsg}</div>}</Ctx.Provider>

  const myOpenN = db.tasks.filter(t => app.inMine(t) && t.status === '대기' && app.C(t.change_id) && app.C(t.change_id).status === '진행중').length
  const unreadAll = db.changes.reduce((n, c) => n + app.unread(c.id).length, 0) + db.groups.reduce((n, g) => n + app.unread('g:' + g.id).length, 0)
  const npN = npBadge(db, uid, me)
  const tabs = viewer
    ? [['timeline', '전체 일정'], ['chat', '대화'], ['np', '신제품']]
    : [['mine', '내 할 일'], ['timeline', '전체 일정'], ['chat', '대화'], ['new', '변경 등록'], ['np', '신제품']]
  const title = { chat: wide ? '' : '대화', mine: '내 할 일', timeline: wide ? '달력' : '전체 일정', summary: '요약', new: '변경 등록', settings: '내 정보', product: '', group: wide ? '' : '전체 일정' }[tab]

  const content = (
    <>
      {!wide && tab === 'mine' && <NewChatBlock fold />}
      {tab === 'mine' && <MineTab />}
      {tab === 'timeline' && (wide ? <Overview /> : <TimelineTab />)}
      {tab === 'summary' && wide && <Summary />}
      {tab === 'group' && <GroupView gid={selGroup} />}
      {tab === 'product' && (sel && db.changeMap[sel] ? <ProductCard c={db.changeMap[sel]} forceOpen /> : <div className="card empty">요약에서 제품을 골라주세요.</div>)}
      {tab === 'new' && !viewer && (
        <NewChange nf={nf || emptyForm(db)} setNf={setNf} onDone={(id, isGroup) => { setNf(null); isGroup ? app.goGroup(id) : app.goChange(id) }} />
      )}
      {tab === 'chat' && (wide ? <ChatTab /> : <RoomList sel={null} onPick={room => app.openChat(room)} onSearchPick={(room, mid, q) => app.openChat(room, { q, mid, t: Date.now() })} />)}
      {tab === 'settings' && <Settings />}
    </>
  )
  const overlays = (
    <>
      {sheet && <Sheet key={sheet.kind + (sheet.tid || sheet.cid || sheet.gid || (sheet.tids || []).join(''))} />}
      {!wide && chatCid && (String(chatCid).startsWith('g:') ? db.groupMap[chatCid.slice(2)] : db.changeMap[chatCid]) && (
        <Chat cid={chatCid} onClose={() => { setChatCid(null); setChatJump(null) }} searchQ={chatJump && chatJump.q} jumpTo={chatJump && chatJump.mid ? chatJump : null} onSearchClose={() => setChatJump(null)} />
      )}
      {reportCid && db.changeMap[reportCid] && <Report cid={reportCid} onClose={() => setReportCid(null)} />}
      {helpOpen && <HelpBot full={!wide} onClose={() => setHelpOpen(false)} />}
      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
      {err && <div className="netbar">연결이 불안정합니다. 잠시 후 자동으로 다시 시도합니다.</div>}
    </>
  )

  // PC 넓은 화면: 왼쪽 메뉴 · 가운데 작업 · 오른쪽 대화 (달력·요약·등록·내 정보는 대화 칸 없이 넓게)
  const noDock = ['timeline', 'summary', 'new', 'settings', 'chat'].includes(tab)
  if (wide) {
    return (
      <Ctx.Provider value={app}>
        <div className={'wide-wrap' + (noDock ? ' no-dock' : '')} {...panels.attrs}>
          {panels.handles}
          <Sidebar tab={tab} setTab={k => {
            panels.onNav()
            if (k === 'chat') {
              // 대화: 목록을 따로 창으로 (카톡 PC처럼). 팝업이 막히면 앱 안 대화 탭으로
              if (openListPopup()) return
              toast('팝업이 막혀 있어 앱 안에서 보여드립니다. 주소창 오른쪽 팝업 차단 표시에서 허용하면 따로 창으로 뜹니다.')
            }
            setTab(k); setSheet(null)
          }} sel={sel} onSelect={app.selectProduct} myOpenN={myOpenN} chatN={unreadAll} isAdmin={isAdmin} onAdmin={() => { setSheet(null); setAdminMode(true) }} helpOpen={helpOpen} onHelp={() => setHelpOpen(v => !v)} npN={npN} />
          <div className="wide-main">
            <div className={'wide-in' + (tab === 'timeline' || tab === 'summary' || tab === 'new' ? ' full' : '') + (tab === 'chat' ? ' full chat-in' : '') + (tab === 'product' || tab === 'group' ? ' edge' : '') + (tab === 'summary' ? ' sumpg' : '')}>
              {tab !== 'product' && tab !== 'timeline' && tab !== 'group' && tab !== 'chat' && <h1 className="page-t wide-t">{title}</h1>}
              {content}
            </div>
          </div>
          {noDock ? null : tab === 'product' && sel && db.changeMap[sel] ? <Chat key={sel} cid={sel} docked onClose={() => {}} /> : tab === 'group' ? <GroupDock gid={selGroup} /> : <DockEmpty />}
        </div>
        {overlays}
      </Ctx.Provider>
    )
  }

  return (
    <Ctx.Provider value={app}>
      <div className="app">
        <div className="top">
          <div>
            <div className="brand">푸르온 변경점 관리</div>
            <h1 className="page-t">{title}</h1>
          </div>
          <div className="top-r">
            <button type="button" className="org-btn help-btn" onClick={() => setHelpOpen(true)} aria-label="사용법 물어보기">{ICON.help}</button>
            <button type="button" className="org-btn" onClick={() => setSheet({ kind: 'org' })} aria-label="조직도">{ICON.org}<span>조직도</span></button>
            <button type="button" className={'me-chip' + (tab === 'settings' ? ' on' : '')} onClick={() => setTab(tab === 'settings' ? (viewer ? 'timeline' : 'mine') : 'settings')} aria-label="내 정보">
              <Person id={uid} />
              {viewer && <small className="ro-t">보기 전용</small>}
              <span className="gear">{ICON.settings}</span>
            </button>
          </div>
        </div>
        <nav className="tabs" aria-label="화면 전환">
          <div className="tabs-in">
            {tabs.map(([k, label]) => (
              <button key={k} type="button" className={'tab' + (tab === k || (k === 'timeline' && tab === 'group') ? ' on' : '')} onClick={() => { setTab(k); setSheet(null); window.scrollTo(0, 0) }}>
                {ICON[k]}<span>{label}</span>
                {k === 'mine' && myOpenN > 0 && <span className="n">{myOpenN}</span>}
                {k === 'chat' && unreadAll > 0 && <span className="n">{unreadAll}</span>}
                {k === 'np' && npN > 0 && <span className="n">{npN}</span>}
              </button>
            ))}
          </div>
        </nav>
        <main>{content}</main>
      </div>
      {overlays}
    </Ctx.Provider>
  )
}

// 넓은 화면의 "전체 일정 › 달력": 두 달 달력 (전환일만)
function Overview() {
  const app = useAppCtx()
  return <Calendar list={app.db.changes} searching={false} title="달력" />
}

function Fail({ msg }) {
  return (
    <div className="auth">
      <div className="auth-card">
        <p className="err">{msg}</p>
        <button className="ghost" onClick={() => supabase.auth.signOut()}>로그아웃</button>
      </div>
    </div>
  )
}

