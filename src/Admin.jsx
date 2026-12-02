import { useCallback, useEffect, useState, useRef } from 'react'
import { supabase, ORDER, SIGNUP_DEPTS } from './supabase.js'
import { useApp, ICON, useWide, useWidth, WIDE } from './ctx.jsx'
import { errText, md, stampFull, iso, add, parse, todayMid, hasAll } from './util.js'
import Report from './Report.jsx'
import AiAdmin from './AiAdmin.jsx'
import MailAdmin from './MailAdmin.jsx'
import { NpAdmin } from './Np.jsx'
import SalesAdmin from './SalesAdmin.jsx'

// 마지막 접속 = 앱을 쓴 시각 (없으면 마지막 로그인 시각)
const seenOf = u => u.last_seen_at || u.last_sign_in_at || null

// 관리자 모드: 관리 기능만 (업무 화면은 모두 꺼짐). 관리자 여부는 서버가 매번 다시 검사함
const TABS = [['users', '가입자', 'users'], ['dept', '부서', 'org'], ['sales', '영업 담당 설정', 'users'], ['tpl', '기본 목록·배정 목록', 'list'], ['del', '변경 삭제', 'trash'], ['stat', '사용 현황', 'stat'], ['help', '도우미 설정', 'help'], ['ai', 'AI 초안 설정', 'spark'], ['mail', '메일 알림', 'mail'], ['np', '신제품 설정', 'np']]

export default function Admin({ onExit }) {
  const app = useApp()
  const { db, me } = app
  const wide = useWide()
  const [tab, setTab] = useState('users')
  const [users, setUsers] = useState(null)
  const [uErr, setUErr] = useState('')
  const [reportCid, setReportCid] = useState(null)

  const loadUsers = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_users')
    if (error) return setUErr(errText(error))
    setUErr(''); setUsers(data || [])
  }, [])
  useEffect(() => { loadUsers() }, [loadUsers])

  // 서버 함수 실행 → 성공하면 앱 데이터 + 가입자 목록 다시 불러오기
  const act = async (fn, args, ok) => {
    const r = await app.run(fn, args, ok)
    if (!r.error) await loadUsers()
    return r
  }
  const counts = { users: users ? users.filter(u => !u.left_at).length : '', dept: db.depts.length, del: db.changes.length }
  const body = {
    users: <UsersTab users={users} err={uErr} act={act} />,
    dept: <DeptTab users={users} act={act} />,
    tpl: <TplTab />,
    del: <DeleteTab act={act} openReport={setReportCid} />,
    help: <HelpTab />,
    ai: <AiAdmin />,
    mail: <MailAdmin />,
    np: <NpAdmin />,
    sales: <SalesAdmin />,
    stat: <StatTab users={users} onGoUsers={() => { setTab('users'); window.scrollTo(0, 0) }} />,
  }[tab]

  return (
    <div className={'adm' + (wide ? ' wide' : '')}>
      <aside className="adm-side">
        <div className="brand">푸르온 변경점 관리 · 관리자</div>
        <div className="adm-me"><b>{me.name}</b><span className="pn-e">{me.email.split('@')[0]}</span></div>
        <nav className="adm-nav">
          {TABS.map(([k, l, ic]) => (
            <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => { setTab(k); window.scrollTo(0, 0) }}>
              {ICON[ic]}<span>{l}</span>{counts[k] !== undefined && counts[k] !== '' && <em>{counts[k]}</em>}
            </button>
          ))}
        </nav>
        <button type="button" className="adm-exit" onClick={onExit}>{ICON.back}업무 모드로 돌아가기</button>
      </aside>
      <main className="adm-main">
        <div className="adm-band"><b>관리자 모드</b><span>업무 기능(할 일 처리·등록·대화)은 꺼져 있습니다</span><button type="button" onClick={onExit}>업무 모드로</button></div>
        {body}
      </main>
      {reportCid && db.changeMap[reportCid] && <Report cid={reportCid} onClose={() => setReportCid(null)} />}
    </div>
  )
}

function Head({ title, sub, children }) {
  return (
    <div className="adm-h">
      <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      {children}
    </div>
  )
}

function useBusyAct(act) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const go = async (fn, args, ok) => {
    if (busy) return { error: 'busy' }
    setBusy(true); setErr('')
    const r = await act(fn, args, ok)
    setBusy(false)
    if (r.error) setErr(r.error)
    return r
  }
  return { busy, err, setErr, go }
}

/* ---------- 가입자 ---------- */
function UsersTab({ users, err, act }) {
  const { me } = useApp()
  const [f, setF] = useState('all')
  const [ask, setAsk] = useState(null)       // 퇴사 확인 대상
  const [dq, setDq] = useState([])          // 부서 거르기 (빈 배열 = 전체)
  const [pop, setPop] = useState(null)       // 부서 헤더 창 위치 (null = 닫힘)
  const [dAsk, setDAsk] = useState(null)     // 부서 바꾸기 확인 { id, to }
  const [sort, setSort] = useState({ k: null, dir: 1 })   // 헤더 눌러 정렬: 오름차순 → 내림차순 → 원래대로
  const { busy, err: aErr, setErr, go } = useBusyAct(act)
  if (err) return <><Head title="가입자" /><div className="card empty">{err}</div></>
  if (!users) return <><Head title="가입자" /><div className="card empty">불러오는 중…</div></>
  const active = users.filter(u => !u.left_at)
  const admins = active.filter(u => u.is_admin)
  const byState = users.filter(u => (f === 'all' ? !u.left_at : f === 'left' ? u.left_at : u.is_admin && !u.left_at))
  const deptList = [...ORDER.filter(d => byState.some(u => u.department === d)), ...[...new Set(byState.map(u => u.department))].filter(d => d && !ORDER.includes(d))]
  const base = dq.length ? byState.filter(u => dq.includes(u.department)) : byState
  const deptNo = d => { const i = ORDER.indexOf(d); return i < 0 ? 999 : i }
  const KEY = {
    name: u => u.name || '',
    email: u => u.email || '',
    dept: u => deptNo(u.department),
    created: u => u.created_at || '',
    seen: u => seenOf(u) || '',
    state: u => (u.left_at ? 2 : u.is_admin ? 0 : 1),
  }
  const cmp = (a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'ko'))
  const list = sort.k ? [...base].sort((a, b) => {
    const x = KEY[sort.k](a), y = KEY[sort.k](b)
    if (sort.k === 'seen' && (!x || !y)) return !x && !y ? 0 : !x ? 1 : -1   // 접속 기록 없는 사람은 항상 아래
    return cmp(x, y) * sort.dir || cmp(a.name, b.name)
  }) : base
  const clickSort = k => setSort(sort.k !== k ? { k, dir: 1 } : sort.dir === 1 ? { k, dir: -1 } : { k: null, dir: 1 })
  const Th = ({ k, children }) => (
    <th aria-sort={sort.k === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className={'th-sort' + (sort.k === k ? ' on' : '')} onClick={() => clickSort(k)} title="눌러서 정렬 (오름차순 → 내림차순 → 원래대로)">
        {children}<span className="th-ar">{sort.k === k ? (sort.dir === 1 ? '▲' : '▼') : '↕'}</span>
      </button>
    </th>
  )
  const target = ask && users.find(u => u.id === ask)
  return (
    <>
      <Head title="가입자" sub="부서 배치, 관리자 지정, 퇴사 처리">
        <div className="seg sm">
          {[['all', '재직 ' + active.length], ['admin', '관리자 ' + admins.length], ['left', '퇴사 ' + (users.length - active.length)]].map(([k, l]) => (
            <button key={k} type="button" className={f === k ? 'on' : ''} onClick={() => { setF(k); setAsk(null) }}>{l}</button>
          ))}
        </div>
      </Head>
      {target && (
        <div className="adm-confirm">
          <h3>{target.name} ({target.email})을 퇴사 처리할까요?</h3>
          <p>로그인이 막히고 열려 있는 화면에서도 로그아웃됩니다. 조직도·@부르기·안 읽은 사람 수에서 빠지고, 지난 확인 메모와 대화는 "{target.name} (퇴사)"로 그대로 남습니다. 복직 처리로 되돌릴 수 있습니다.</p>
          {aErr && <p className="err">{aErr}</p>}
          <div className="row">
            <button type="button" className="btn sm warn" disabled={busy} onClick={async () => { const r = await go('admin_set_left', { p_user: target.id, p_left: true }, target.name + '님을 퇴사 처리했습니다'); if (!r.error) setAsk(null) }}>퇴사 처리</button>
            <button type="button" className="btn sm ghost" onClick={() => { setAsk(null); setErr('') }}>취소</button>
          </div>
        </div>
      )}
      {!target && aErr && <p className="err">{aErr}</p>}
      <div className="card adm-card">
        <div className="tw">
          <table className="adm-t">
            <thead><tr><Th k="name">이름</Th><Th k="email">이메일</Th><th className="th-pop-w" aria-sort={sort.k === 'dept' ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                <button type="button" className={'th-sort' + (sort.k === 'dept' || dq.length ? ' on' : '')} aria-expanded={!!pop} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setPop(pop ? null : { top: r.bottom + 4, left: Math.min(r.left, window.innerWidth - 252) }) }} title="정렬·부서 고르기">
                  부서<span className="th-ar">{sort.k === 'dept' ? (sort.dir === 1 ? '▲' : '▼') : '▾'}</span>{dq.length > 0 && <span className="th-fl">{dq.length}개 선택</span>}
                </button>
                {pop && (
                  <>
                    <div className="th-scrim" onClick={() => setPop(null)} onWheel={() => setPop(null)} />
                    <div className="th-pop" role="dialog" aria-label="부서 정렬·거르기" style={{ top: pop.top, left: pop.left }}>
                      <button type="button" className={'th-pr' + (sort.k === 'dept' && sort.dir === 1 ? ' on' : '')} onClick={() => setSort(sort.k === 'dept' && sort.dir === 1 ? { k: null, dir: 1 } : { k: 'dept', dir: 1 })}>▲ 오름차순 (부서 순서)</button>
                      <button type="button" className={'th-pr' + (sort.k === 'dept' && sort.dir === -1 ? ' on' : '')} onClick={() => setSort(sort.k === 'dept' && sort.dir === -1 ? { k: null, dir: 1 } : { k: 'dept', dir: -1 })}>▼ 내림차순</button>
                      <hr />
                      <div className="th-cap">부서 고르기</div>
                      <label className="th-pr"><input type="checkbox" checked={!dq.length} onChange={() => setDq([])} />모두<span>{byState.length}</span></label>
                      {deptList.map(d => (
                        <label key={d} className="th-pr"><input type="checkbox" checked={dq.includes(d)} onChange={e => setDq(e.target.checked ? [...dq, d] : dq.filter(x => x !== d))} />{d}<span>{byState.filter(u => u.department === d).length}</span></label>
                      ))}
                      <div className="th-pb"><button type="button" className="btn sm ghost" onClick={() => { setDq([]); setSort(sort.k === 'dept' ? { k: null, dir: 1 } : sort) }}>거르기 풀기</button><button type="button" className="btn sm" onClick={() => setPop(null)}>닫기</button></div>
                    </div>
                  </>
                )}
              </th><Th k="created">가입일</Th><Th k="seen">마지막 접속</Th><Th k="state">상태</Th><th className="ra">관리</th></tr></thead>
            <tbody>
              {list.map(u => (
                <tr key={u.id} className={u.left_at ? 'left' : ''}>
                  <td><b className="nm">{u.name}</b>{u.id === me.id && <span className="chip-me">나</span>}</td>
                  <td className="mono">{u.email}</td>
                  <td>
                    {u.left_at ? u.department : dAsk && dAsk.id === u.id ? (
                      <span className="dept-ask">
                        <b>{u.department} → {dAsk.to}</b>
                        <button type="button" className="btn sm" disabled={busy} onClick={async () => { await go('admin_set_dept', { p_user: u.id, p_dept: dAsk.to }, `${u.name}: ${u.department} → ${dAsk.to}`); setDAsk(null) }}>바꾸기</button>
                        <button type="button" className="btn sm ghost" disabled={busy} onClick={() => setDAsk(null)}>취소</button>
                      </span>
                    ) : (
                      <select value={u.department} aria-label={u.name + ' 부서'} disabled={busy}
                        onChange={e => { if (e.target.value !== u.department) setDAsk({ id: u.id, to: e.target.value }) }}>
                        {!SIGNUP_DEPTS.includes(u.department) && <option>{u.department}</option>}
                        {SIGNUP_DEPTS.map(d => <option key={d}>{d}</option>)}
                      </select>
                    )}
                  </td>
                  <td className="mono">{stampFull(u.created_at).slice(2, 10)}</td>
                  <td className="mono" style={{ whiteSpace: 'nowrap' }}>{seenOf(u) ? stampFull(seenOf(u)).slice(2) : '-'}</td>
                  <td>{u.left_at ? <span className="st off">퇴사</span> : <><span className="st on">재직</span>{u.is_admin && <span className="st adm">관리자</span>}</>}</td>
                  <td>
                    <div className="acts">
                      {u.left_at
                        ? <button type="button" className="btn sm ghost" disabled={busy} onClick={() => go('admin_set_left', { p_user: u.id, p_left: false }, u.name + '님을 복직 처리했습니다')}>복직 처리</button>
                        : <>
                            <button type="button" className="btn sm ghost" disabled={busy}
                              onClick={() => go('admin_set_admin', { p_user: u.id, p_on: !u.is_admin }, u.is_admin ? u.name + '님의 관리자를 해제했습니다' : u.name + '님을 관리자로 지정했습니다')}>
                              {u.is_admin ? '관리자 해제' : '관리자로 지정'}
                            </button>
                            <button type="button" className="btn sm ghost warn-t" disabled={busy || u.id === me.id} title={u.id === me.id ? '본인은 퇴사 처리할 수 없습니다' : ''}
                              onClick={() => { setAsk(u.id); setErr(''); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>퇴사 처리</button>
                          </>}
                    </div>
                  </td>
                </tr>
              ))}
              {!list.length && <tr><td colSpan={7} className="muted">해당하는 사람이 없습니다.{dq.length > 0 && <> <button type="button" className="linkish" onClick={() => setDq([])}>부서 거르기 풀기</button></>}</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="note">'관리자' 표시는 관리자 모드에서만 보입니다. 마지막 남은 관리자는 해제할 수 없고, 본인은 퇴사 처리할 수 없습니다.</p>
      </div>
    </>
  )
}

/* ---------- 부서 ---------- */
function DeptTab({ users, act }) {
  const { db } = useApp()
  const depts = [...db.depts].sort((a, b) => a.sort_order - b.sort_order)
  const [open, setOpen] = useState(null)       // { kind: 'rename' | 'del', name }
  const [rn, setRn] = useState({ name: '', short: '' })
  const [moveTo, setMoveTo] = useState('')
  const [nd, setNd] = useState({ name: '', short: '', kind: '업무' })
  const { busy, err, setErr, go } = useBusyAct(act)
  const active = (users || []).filter(u => !u.left_at)
  const pending = d => db.tasks.filter(t => t.department === d && t.status === '대기' && db.changeMap[t.change_id] && db.changeMap[t.change_id].status === '진행중').length
  const move = (i, k) => {
    const j = i + k
    if (j < 0 || j >= depts.length) return
    const names = depts.map(d => d.name);
    [names[i], names[j]] = [names[j], names[i]]
    go('admin_dept_order', { p_names: names })
  }
  return (
    <>
      <Head title="부서" sub="업무 부서는 할 일을 받고, 보기 전용 부서는 보기와 대화만 합니다" />
      {err && !open && <p className="err">{err}</p>}
      <div className="card adm-card">
        <div className="dl2">
          {depts.map((d, i) => {
            const n = active.filter(u => u.department === d.name).length
            const lt = d.kind === '업무' ? pending(d.name) : 0
            const isOpen = open && open.name === d.name
            return (
              <div key={d.name}>
                <div className="dr2">
                  <div className="ord">
                    <button type="button" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={d.name + ' 위로'}>▲</button>
                    <button type="button" disabled={busy || i === depts.length - 1} onClick={() => move(i, 1)} aria-label={d.name + ' 아래로'}>▼</button>
                  </div>
                  <div className="dn"><b>{d.name}</b><span>{n}명{d.kind === '업무' ? ` · 진행 중 할 일 ${lt}건 · 기본 할 일 ${db.templatesAll.filter(t => t.department === d.name).length}건` : ''}</span></div>
                  <span className="sh mono">{d.short}</span>
                  <select value={d.kind} disabled={busy} aria-label={d.name + ' 종류'}
                    onChange={e => go('admin_dept_save', { p_old: d.name, p_name: d.name, p_short: d.short, p_kind: e.target.value }, `${d.name} → ${e.target.value === '업무' ? '업무 부서' : '보기 전용'}`)}>
                    <option value="업무">업무 부서</option><option value="보기">보기 전용</option>
                  </select>
                  <div className="acts">
                    <button type="button" className="btn sm ghost" onClick={() => { setOpen({ kind: 'rename', name: d.name }); setRn({ name: d.name, short: d.short }); setErr('') }}>이름 변경</button>
                    <button type="button" className="btn sm ghost warn-t" onClick={() => { setOpen({ kind: 'del', name: d.name }); setMoveTo(ORDER.find(x => x !== d.name) || ''); setErr('') }}>삭제</button>
                  </div>
                </div>
                {isOpen && open.kind === 'rename' && (
                  <div className="adm-confirm soft">
                    <h3>{d.name} 이름 변경</h3>
                    <div className="row">
                      <input value={rn.name} onChange={e => setRn({ ...rn, name: e.target.value })} aria-label="새 부서 이름" />
                      <input className="short" value={rn.short} maxLength={4} onChange={e => setRn({ ...rn, short: e.target.value })} aria-label="짧은 이름" />
                    </div>
                    <p>진행 중인 할 일과 지난 기록도 새 이름으로 바뀝니다. 짧은 이름은 목록·대화에 붙는 2~4글자입니다.</p>
                    {err && <p className="err">{err}</p>}
                    <div className="row">
                      <button type="button" className="btn sm" disabled={busy} onClick={async () => { const r = await go('admin_dept_save', { p_old: d.name, p_name: rn.name.trim(), p_short: rn.short.trim(), p_kind: d.kind }, '부서 이름을 바꿨습니다'); if (!r.error) setOpen(null) }}>저장</button>
                      <button type="button" className="btn sm ghost" onClick={() => setOpen(null)}>취소</button>
                    </div>
                  </div>
                )}
                {isOpen && open.kind === 'del' && (n > 0 ? (
                  <div className="adm-confirm soft">
                    <h3>{d.name}에 {n}명이 있어 삭제할 수 없습니다</h3>
                    <p>가입자 탭에서 먼저 다른 부서로 옮겨주세요.</p>
                    <div className="row"><button type="button" className="btn sm ghost" onClick={() => setOpen(null)}>닫기</button></div>
                  </div>
                ) : (
                  <div className="adm-confirm">
                    <h3>{d.name} 부서를 삭제할까요?</h3>
                    {lt > 0 ? (
                      <div className="row">
                        <span>진행 중 할 일 {lt}건을 넘겨받을 부서</span>
                        <select value={moveTo} onChange={e => setMoveTo(e.target.value)} aria-label="넘겨받을 부서">
                          {ORDER.filter(x => x !== d.name).map(x => <option key={x}>{x}</option>)}
                        </select>
                      </div>
                    ) : <p>진행 중인 할 일이 없습니다.</p>}
                    <p>종결된 기록에는 옛 부서 이름이 그대로 남습니다. 이 부서의 기본 할 일도 함께 빠집니다.</p>
                    {err && <p className="err">{err}</p>}
                    <div className="row">
                      <button type="button" className="btn sm warn" disabled={busy} onClick={async () => { const r = await go('admin_dept_delete', { p_name: d.name, p_move_to: lt ? moveTo : null }, d.name + ' 부서를 삭제했습니다'); if (!r.error) setOpen(null) }}>삭제</button>
                      <button type="button" className="btn sm ghost" onClick={() => setOpen(null)}>취소</button>
                    </div>
                  </div>
                ))}
              </div>
            )
          })}
        </div>
        <form className="adm-add" onSubmit={async e => {
          e.preventDefault()
          const r = await go('admin_dept_save', { p_old: null, p_name: nd.name.trim(), p_short: nd.short.trim(), p_kind: nd.kind }, nd.name.trim() + ' 부서를 추가했습니다' + (nd.kind === '업무' ? ' · 기본 할 일을 채워주세요' : ''))
          if (!r.error) setNd({ name: '', short: '', kind: '업무' })
        }}>
          <label className="w1">새 부서 이름<input value={nd.name} onChange={e => setNd({ ...nd, name: e.target.value })} placeholder="예: 경영지원팀" required /></label>
          <label className="w2">짧은 이름<input value={nd.short} maxLength={4} onChange={e => setNd({ ...nd, short: e.target.value })} placeholder="경영" required /></label>
          <label className="w3">종류<select value={nd.kind} onChange={e => setNd({ ...nd, kind: e.target.value })}><option value="업무">업무 부서</option><option value="보기">보기 전용</option></select></label>
          <button type="submit" className="btn sm" disabled={busy}>부서 추가</button>
        </form>
        <p className="note">순서는 변경 등록 화면, 제품 카드의 부서별 목록, 보고서, 조직도에 그대로 쓰입니다. 진행 중 할 일이 남은 부서는 보기 전용으로 바꿀 수 없습니다.</p>
      </div>
    </>
  )
}

/* ---------- 기본 할 일 · 배정 목록 (한 화면: 위쪽에서 '기본 할 일' 또는 배정 목록을 고름) ---------- */
function TplTab() {
  return (
    <>
      <Head title="기본 목록 · 배정 목록" sub="변경을 등록할 때 쓰는 할 일 묶음 · 기본 목록은 변경 종류별로 여러 개 · 왼쪽 부서별 할 일에서 골라 오른쪽에 담기" />
      <PresetEdit />
    </>
  )
}

/* ---------- 배정 목록 만들기·고치기 (왼쪽 부서별 할 일에서 골라 담기) ---------- */
const nrm2 = x => (x || '').replace(/\s+/g, ' ').trim()
const k2 = (d, t) => d + '|' + nrm2(t)
// 기본 목록의 할 일 (부서 순서 → 부서 안 순서)
const tplRowsOf = (db, lid) => db.tplOf(lid || db.tplDefault).filter(t => ORDER.includes(t.department) && t.active !== false)
  .map((t, i) => ({ t, i })).sort((a, b) => ORDER.indexOf(a.t.department) - ORDER.indexOf(b.t.department) || (a.t.sort_order ?? 0) - (b.t.sort_order ?? 0) || a.i - b.i).map(x => x.t)
const tplItemsOf = (db, lid) => tplRowsOf(db, lid).map(t => ({ d: t.department, t: nrm2(t.title), id: t.id }))

function PresetEdit() {
  const { db, uid, reload, toast } = useApp()
  const [sel, setSel] = useState('tpl:' + db.tplDefault)   // 'tpl:목록id' 기본 목록 · 'tplnew' 새 기본 목록 · 'new' 새 배정 목록 · 배정 목록 id
  const [name, setName] = useState(() => (db.tplLists.find(l => l.id === db.tplDefault) || {}).name || '기본 목록')
  const [items, setItems] = useState(() => tplItemsOf(db, db.tplDefault))      // [{ d, t, id? }] id = 기본 할 일 id (이름 고쳐도 이어짐)
  const [ed, setEd] = useState(null)            // 담은 칸에서 이름 고치는 중 { i, v }
  const [nw, setNw] = useState({ d: ORDER[0] || '', t: '' })   // 새 할 일 직접 쓰기
  const tplPending = useRef(false)
  const [q, setQ] = useState('')
  const [showAuto, setShowAuto] = useState(false)
  const [over, setOver] = useState(false)
  const [drag, setDrag] = useState(null)       // 담은 칸 안에서 옮기는 줄 번호
  const [askDel, setAskDel] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const saved = db.presets.filter(p => !p.source_change_id)
  const when = p => p.closed_at || p.updated_at || p.created_at || ''
  const auto = db.presets.filter(p => p.source_change_id).sort((x, y) => String(when(y)).localeCompare(String(when(x))))
  const isTN = sel === 'tplnew'
  const tlId = String(sel).startsWith('tpl:') ? sel.slice(4) : null
  const TL = tlId ? db.tplLists.find(l => l.id === tlId) : null
  const isT = !!TL || isTN                       // 기본 목록 편집 중
  const tlReady = !db.tplLists.some(l => l.id === 'base')   // upgrade29 실행 여부
  const P = sel === 'new' || isT ? null : db.presets.find(p => p.id === sel)
  const tplRows = TL ? tplRowsOf(db, TL.id) : []
  const load = p => {
    setErr(''); setAskDel(false); setEd(null)
    if (p === 'tplnew') { setSel('tplnew'); setName(''); setItems([]); return }
    if (p && p.tl) { setSel('tpl:' + p.tl.id); setName(p.tl.name); setItems(tplItemsOf(db, p.tl.id)); return }
    setSel(p ? p.id : 'new'); setName(p ? p.name : '')
    setItems(p ? (p.items || []).filter(x => x && x.department && x.title).map(x => ({ d: x.department, t: nrm2(x.title) })) : [])
  }
  useEffect(() => {
    if (String(sel).startsWith('tpl:')) { if (!TL) load({ tl: db.tplLists.find(l => l.id === db.tplDefault) || db.tplLists[0] }); return }
    if (sel !== 'new' && sel !== 'tplnew' && !db.presets.some(p => p.id === sel)) load(null)
  }, [db.presets, db.tplLists])   // eslint-disable-line react-hooks/exhaustive-deps
  // 기본 목록 저장 뒤: 새로 받은 기본 할 일(새 id 포함)로 다시 채움
  const tplSig = JSON.stringify(tplRows.map(t => [t.id, t.department, t.title]))
  useEffect(() => { if (tplPending.current && TL) { tplPending.current = false; setItems(tplItemsOf(db, TL.id)); setName(TL.name) } }, [tplSig, TL && TL.name])   // eslint-disable-line react-hooks/exhaustive-deps

  // 왼쪽: 부서별 할 일 = 기본 할 일 + 지금까지 실제로 배정된 할 일 (많이 쓴 순)
  const pool = {}
  ORDER.forEach(d => { pool[d] = new Map() })
  ;(TL ? tplRows : db.templatesAll).filter(t => t.active !== false && pool[t.department]).forEach(t => { const k = k2(t.department, t.title); pool[t.department].set(k, { d: t.department, t: nrm2(t.title), n: 0, tpl: t.id }) })
  db.tasks.forEach(t => {
    if (!pool[t.department] || !nrm2(t.title)) return
    const k = k2(t.department, t.title), m = pool[t.department]
    const x = m.get(k) || { d: t.department, t: nrm2(t.title), n: 0, tpl: null }
    x.n++; m.set(k, x)
  })
  const inBag = new Set(items.map(x => k2(x.d, x.t)))
  const add = list => { const s2 = new Set(inBag), nx = [...items]; list.forEach(x => { const k = k2(x.d, x.t); if (nrm2(x.t) && !s2.has(k)) { s2.add(k); nx.push({ d: x.d, t: nrm2(x.t) }) } }); setItems(nx); setErr('') }
  const ordered = ORDER.flatMap(d => items.map((x, i) => ({ ...x, i })).filter(x => x.d === d))
  const tplId = x => { const t = db.templates.find(y => y.department === x.d && nrm2(y.title) === x.t); return t ? t.id : null }

  const save = async () => {
    if (isT) {
      const nm = nrm2(name)
      if (!tlReady) {     // upgrade29 전: 예전 방식(기본 목록 하나)
        if (!items.length) return setErr('기본 할 일을 하나 이상 담아주세요.')
        setBusy(true); setErr('')
        const { data, error } = await supabase.rpc('admin_tpl_set', { p_items: ordered.map(x => ({ id: x.id || null, department: x.d, title: x.t })) })
        setBusy(false)
        if (error) return setErr(errText(error))
        tplPending.current = true; await reload()
        return toast(`기본 할 일 ${data ?? ordered.length}건을 저장했습니다 · 기본 목록을 여러 개 쓰려면 upgrade29.sql을 실행해야 합니다`)
      }
      if (!nm) return setErr('기본 목록 이름을 입력해주세요.')
      if (db.tplLists.some(l => l.name === nm && l.id !== tlId)) return setErr('같은 이름의 기본 목록이 이미 있습니다.')
      if (TL && TL.is_default && !items.length) return setErr('처음 선택 목록에는 할 일을 하나 이상 담아주세요.')
      setBusy(true); setErr('')
      let lid = tlId
      if (isTN || nm !== TL.name) {
        const r = await supabase.rpc('admin_tpl_list_save', { p_id: tlId, p_name: nm })
        if (r.error) { setBusy(false); return setErr(errText(r.error) + (/admin_tpl_list|function/i.test(r.error.message || '') ? ' (upgrade29.sql을 실행했는지 확인해주세요)' : '')) }
        lid = r.data
      }
      const { data, error } = await supabase.rpc('admin_tpl_set2', { p_list: lid, p_items: ordered.map(x => ({ id: x.id || null, department: x.d, title: x.t })) })
      setBusy(false)
      if (error) return setErr(errText(error))
      tplPending.current = true
      await reload()
      setSel('tpl:' + lid)
      toast(`「${nm}」 ${isTN ? '기본 목록을 만들었습니다' : '저장했습니다'} · 할 일 ${data ?? ordered.length}건 · 앞으로 등록하는 변경부터 적용됩니다`)
      return
    }
    const nm = name.trim()
    if (!nm) return setErr('목록 이름을 입력해주세요.')
    if (db.presets.some(p => p.name === nm && p.id !== sel)) return setErr('같은 이름의 목록이 이미 있습니다.')
    if (!items.length) return setErr('할 일을 하나 이상 담아주세요.')
    const out = ordered.map(x => { const id = tplId(x); return id ? { department: x.d, title: x.t, tpl: id } : { department: x.d, title: x.t } })
    setBusy(true); setErr('')
    const now = new Date().toISOString()
    const res = P
      ? await supabase.from('assign_presets').update({ name: nm, items: out, updated_at: now, ...(nm !== P.name ? { renamed: true } : {}) }).eq('id', P.id).select('id')
      : await supabase.from('assign_presets').insert({ name: nm, items: out, created_by: uid }).select('id')
    setBusy(false)
    if (res.error || !res.data || !res.data.length) return setErr(res.error ? errText(res.error) : '저장할 권한이 없습니다.')
    await reload()
    setSel(res.data[0].id)
    toast(`"${nm.length > 24 ? nm.slice(0, 24) + '…' : nm}" 배정 목록을 ${P ? '저장했습니다' : '만들었습니다'}`)
  }
  // 기본 목록: 처음 선택 지정 · 순서 · 삭제
  const tlAct = async (fn, args, ok, after) => {
    if (busy) return
    setBusy(true); setErr('')
    const { error } = await supabase.rpc(fn, args)
    setBusy(false)
    if (error) return setErr(errText(error) + (/admin_tpl_list|function/i.test(error.message || '') ? ' (upgrade29.sql을 실행했는지 확인해주세요)' : ''))
    await reload(); if (after) after(); toast(ok)
  }
  const tlMove = dir => {
    const ids = db.tplLists.map(l => l.id), i = ids.indexOf(tlId), j = i + dir
    if (i < 0 || j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    tlAct('admin_tpl_list_order', { p_ids: ids }, '기본 목록 순서를 바꿨습니다')
  }
  const del = async () => {
    if (TL) { const nm = TL.name; setAskDel(false); return tlAct('admin_tpl_list_delete', { p_id: TL.id }, `「${nm}」 기본 목록을 삭제했습니다`) }
    if (!P) return
    setBusy(true)
    const res = await supabase.from('assign_presets').delete().eq('id', P.id).select('id')
    setBusy(false)
    if (res.error || !res.data || !res.data.length) return setErr(res.error ? errText(res.error) : '삭제할 권한이 없습니다.')
    await reload(); load(null); toast('배정 목록을 삭제했습니다')
  }
  const dirty = isTN ? !!(nrm2(name) || items.length)
    : TL ? (nrm2(name) !== TL.name || JSON.stringify(ordered.map(x => k2(x.d, x.t))) !== JSON.stringify(tplRows.map(t => k2(t.department, t.title))))
    : P ? (name.trim() !== P.name || JSON.stringify(ordered.map(x => k2(x.d, x.t))) !== JSON.stringify((P.items || []).map(x => k2(x.department, x.title)))) : (name.trim() || items.length)

  // 담은 칸에서 이름 고치기 (기본 할 일은 id가 이어져 '기본' 표시가 끊기지 않음)
  const commitEd = () => {
    if (!ed) return
    const v = nrm2(ed.v), x = items[ed.i]
    if (!x || !v || v === x.t) return setEd(null)
    if (items.some((y, j) => j !== ed.i && k2(y.d, y.t) === k2(x.d, v))) return setErr(`${x.d}에 같은 할 일이 이미 있습니다.`)
    setItems(items.map((y, j) => (j === ed.i ? { ...y, t: v } : y))); setEd(null); setErr('')
  }
  // 왼쪽에 없는 새 할 일 직접 쓰기
  const addNew = e => {
    e.preventDefault()
    const v = nrm2(nw.t)
    if (!v || !nw.d) return
    if (inBag.has(k2(nw.d, v))) return setErr(`${nw.d}에 같은 할 일이 이미 담겨 있습니다.`)
    add([{ d: nw.d, t: v }]); setNw({ ...nw, t: '' })
  }

  const onDropBag = e => {
    e.preventDefault(); setOver(false)
    const mv = e.dataTransfer.getData('application/x-pmove')
    if (mv) return
    try { add(JSON.parse(e.dataTransfer.getData('text/plain'))) } catch (_) { /* 무시 */ }
  }
  const moveTo = (from, to) => {
    if (from == null || from === to || items[from].d !== items[to].d) return
    const nx = [...items]; const [x] = nx.splice(from, 1); nx.splice(to, 0, x); setItems(nx)
  }

  return (
    <div className="pe">
      <div className="pe-list">
        {db.tplLists.map(l => <button type="button" key={l.id} className={'pe-chip tp' + (tlId === l.id ? ' on' : '')} onClick={() => load({ tl: l })}>{l.is_default && <span className="tl-star" title="처음 선택">★</span>}{l.name} · {db.tplOf(l.id).length}건</button>)}
        {tlReady && <button type="button" className={'pe-chip tp nw' + (isTN ? ' on' : '')} onClick={() => load('tplnew')}>＋ 새 기본 목록</button>}
        <span className="pe-sep" aria-hidden />
        <button type="button" className={'pe-chip nw' + (sel === 'new' ? ' on' : '')} onClick={() => load(null)}>＋ 새 목록</button>
        {saved.map(p => <button type="button" key={p.id} className={'pe-chip' + (sel === p.id ? ' on' : '')} onClick={() => load(p)}>{p.name} · {(p.items || []).length}건</button>)}
        {auto.length > 0 && <button type="button" className="pe-chip mu" onClick={() => setShowAuto(!showAuto)}>종결 자동 추가 {auto.length}개 {showAuto ? '▾' : '▸'}</button>}
        {showAuto && auto.map(p => <button type="button" key={p.id} className={'pe-chip au' + (sel === p.id ? ' on' : '')} onClick={() => load(p)}>{p.name} · {(p.items || []).length}건</button>)}
      </div>
      <div className="pe-two">
        <section className="card pe-l">
          <input className="ga-q" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="할 일 찾기" aria-label="할 일 찾기" />
          <form className="pe-new" onSubmit={addNew}>
            <select value={nw.d} onChange={e => setNw({ ...nw, d: e.target.value })} aria-label="새 할 일 부서">{ORDER.map(d => <option key={d} value={d}>{d}</option>)}</select>
            <input value={nw.t} onChange={e => setNw({ ...nw, t: e.target.value })} placeholder="목록에 없는 새 할 일 직접 쓰기" aria-label="새 할 일" maxLength={100} />
            <button type="submit" className="btn sm" disabled={!nrm2(nw.t)}>담기</button>
          </form>
          <p className="pe-cap">부서별 할 일 · 기본 할 일 + 지금까지 배정된 할 일 (많이 쓴 순){isT ? ' · 기본 = 지금 저장된 기본 할 일' : ''}</p>
          <div className="pe-pool">
            {ORDER.map(d => {
              const list = [...pool[d].values()].filter(x => hasAll(d + ' ' + x.t, q)).sort((x, y) => y.n - x.n || (y.tpl ? 1 : 0) - (x.tpl ? 1 : 0) || x.t.localeCompare(y.t, 'ko'))
              if (!list.length) return null
              return (
                <div key={d}>
                  <div className="ga-sub"><span className="dchip">{d}</span><button type="button" className="ga-all sm" onClick={() => add(isT || !list.filter(x => x.tpl).length ? list : list.filter(x => x.tpl))} title="이 부서의 기본 할 일을 모두 담기">기본 전부 담기</button></div>
                  {list.map(x => {
                    const on = inBag.has(k2(x.d, x.t))
                    return (
                      <div key={x.t} className={'ga-it' + (on ? ' has' : '')} draggable={!on} onDragStart={e => { e.dataTransfer.setData('text/plain', JSON.stringify([{ d: x.d, t: x.t }])); e.dataTransfer.effectAllowed = 'copy' }}>
                        <span className="ga-h" aria-hidden>⋮⋮</span><span className="ga-n">{x.t}</span>
                        {x.tpl && <span className="gt-tag">기본</span>}{x.n > 0 && <span className="pe-n">{x.n}회</span>}
                        {on ? <span className="gt-tag">담음</span> : <button type="button" className="ga-add" onClick={() => add([x])} aria-label="담기">＋</button>}
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </section>
        <section className="card pe-r form">
          {isT ? (
            <>
              <label htmlFor="pe-tname">기본 목록 이름{TL && TL.is_default && <small className="tl-def"> · ★ 처음 선택 (변경 등록 화면을 열면 이 목록이 미리 체크됨)</small>}</label>
              <input id="pe-tname" className="pe-name" value={name} onChange={e => { setName(e.target.value); setErr('') }} placeholder="예: 원료 변경" maxLength={40} disabled={!tlReady} />
              {TL && tlReady && (
                <div className="tl-tools">
                  {!TL.is_default && <button type="button" className="btn sm ghost" disabled={busy} onClick={() => tlAct('admin_tpl_list_default', { p_id: TL.id }, `「${TL.name}」을 처음 선택으로 지정했습니다`)}>★ 처음 선택으로 지정</button>}
                  {db.tplLists.length > 1 && <>
                    <button type="button" className="btn sm ghost" disabled={busy || db.tplLists[0].id === TL.id} onClick={() => tlMove(-1)} aria-label="앞으로">◀ 앞으로</button>
                    <button type="button" className="btn sm ghost" disabled={busy || db.tplLists[db.tplLists.length - 1].id === TL.id} onClick={() => tlMove(1)} aria-label="뒤로">뒤로 ▶</button>
                  </>}
                </div>
              )}
              <div className="pe-th"><b>할 일</b><small>변경 등록 때 이 목록을 고르면 미리 체크되어 나오는 부서별 할 일 · {items.length}건</small></div>
            </>
          ) : (<>
            <label htmlFor="pe-name">목록 이름{P && P.source_change_id && <small> · 종결된 변경에서 자동 추가된 목록</small>}</label>
            <input id="pe-name" className="pe-name" value={name} onChange={e => { setName(e.target.value); setErr('') }} placeholder="예: 원료 변경용" maxLength={60} />
          </>)}
          <div className={'ga-bag pe-bag' + (over ? ' over' : '')} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={onDropBag}>
            {ORDER.map(d => {
              const rows = ordered.filter(x => x.d === d)
              if (!rows.length) return null
              return (
                <div key={d} className="pe-g">
                  <div className="pe-gh"><span className="dchip">{d}</span>{rows.length}건</div>
                  {rows.map(x => (
                    <div key={x.i} className={'ga-bk' + (drag === x.i ? ' dragging' : '')} draggable
                      onDragStart={e => { setDrag(x.i); e.dataTransfer.setData('application/x-pmove', String(x.i)); e.dataTransfer.effectAllowed = 'move' }}
                      onDragEnd={() => setDrag(null)}
                      onDragOver={e => { if (drag != null && items[drag] && items[drag].d === d) { e.preventDefault(); e.stopPropagation() } }}
                      onDrop={e => { if (drag != null) { e.preventDefault(); e.stopPropagation(); moveTo(drag, x.i); setDrag(null) } }}>
                      <span className="ga-h" title="끌어서 순서 바꾸기">⋮⋮</span>
                      {ed && ed.i === x.i ? (
                        <input className="pe-ed" autoFocus value={ed.v} maxLength={100} aria-label="할 일 이름 고치기" onChange={e => setEd({ ...ed, v: e.target.value })}
                          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commitEd() } if (e.key === 'Escape') { e.stopPropagation(); setEd(null) } }} onBlur={commitEd} />
                      ) : <span className="ga-n" onDoubleClick={() => setEd({ i: x.i, v: x.t })}>{x.t}</span>}
                      {!(ed && ed.i === x.i) && <button type="button" className="pe-pen" aria-label="이름 고치기" title="이름 고치기" onClick={() => setEd({ i: x.i, v: x.t })}>✎</button>}
                      <button type="button" className="ga-del" aria-label="빼기" onClick={() => { setItems(items.filter((_, j) => j !== x.i)); setEd(null) }}>✕</button>
                    </div>
                  ))}
                </div>
              )
            })}
            <div className="pe-drop">{items.length ? '여기에 끌어다 놓기 · 또는 ＋ (부서 순서대로 자동 정리, 부서 안 순서는 ⋮⋮로 끌어서)' : '왼쪽 할 일을 ＋로 담거나 여기에 끌어다 놓으세요'}</div>
          </div>
          {err && <p className="err">{err}</p>}
          {askDel && (TL || P) ? (
            <div className="adm-confirm">
              <h3>「{TL ? TL.name : P.name}」 {TL ? '기본 ' : ''}목록을 삭제할까요?</h3>
              <p>{TL ? '변경 등록 화면의 기본 목록에서 사라집니다.' : '업무 모드의 배정 목록에서도 사라집니다.'} 이미 등록된 변경의 할 일은 그대로입니다.</p>
              <div className="row"><button type="button" className="btn sm warn" disabled={busy} onClick={del}>삭제</button><button type="button" className="btn sm ghost" onClick={() => setAskDel(false)}>취소</button></div>
            </div>
          ) : (
            <div className="s-acts">
              <button type="button" className="btn" disabled={busy || !dirty} onClick={save}>{busy ? '저장 중…' : isTN ? '기본 목록 만들기' : TL ? '기본 목록 저장' : `${name.trim() ? '「' + (name.trim().length > 18 ? name.trim().slice(0, 18) + '…' : name.trim()) + '」 ' : ''}${P ? '저장' : '목록 만들기'}`}</button>
              {P && <button type="button" className="btn ghost warn-t" onClick={() => setAskDel(true)}>이 목록 삭제</button>}
              {TL && tlReady && db.tplLists.length > 1 && !TL.is_default && <button type="button" className="btn ghost warn-t" onClick={() => setAskDel(true)}>이 기본 목록 삭제</button>}
            </div>
          )}
          {isT
            ? <p className="note">목록 이름·담기·빼기·순서 바꾸기(⋮⋮ 끌기)·할 일 이름 고치기(✎) 뒤 [{isTN ? '기본 목록 만들기' : '기본 목록 저장'}]을 눌러야 반영됩니다. 앞으로 등록하는 변경부터 적용되고, 이미 등록된 변경의 할 일은 그대로입니다. ★ 처음 선택 목록은 지울 수 없습니다.</p>
            : <p className="note">이름 고치기·할 일 빼고 넣기·순서 바꾸기 모두 여기서 합니다. 저장하면 업무 모드 변경 등록·묶음 할 일 배정의 '배정 목록'에 바로 보입니다.</p>}
        </section>
      </div>
    </div>
  )
}

/* ---------- 변경 삭제 ---------- */
function DeleteTab({ act, openReport }) {
  const { db, tOf } = useApp()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState({})          // 펼친 묶음 { group_id: true }
  const [sel, setSel] = useState([])            // 고른 변경 id
  const [ask, setAsk] = useState(false)         // 삭제 확인 열림
  const [typed, setTyped] = useState('')
  const { busy, err, setErr, go } = useBusyAct(act)
  useEffect(() => { setSel(x => x.filter(id => db.changeMap[id])) }, [db.changes])   // eslint-disable-line react-hooks/exhaustive-deps

  const qq = q.trim()
  const hit = c => !qq || hasAll(c.title + ' ' + (c.group ? c.group.title : ''), qq)
  const live = c => c.status === '진행중'
  const byNew = (x, y) => String(y.created_at).localeCompare(String(x.created_at))
  // 묶음은 한 줄로 · 일반 변경은 한 줄씩 (진행 중 먼저, 최근 등록 먼저)
  const rows = []
  const seen = new Set()
  db.changes.forEach(c => {
    if (c.group) {
      if (seen.has(c.group.id)) return
      seen.add(c.group.id)
      const kids = c.group.kids.filter(hit)
      if (kids.length) rows.push({ g: c.group, kids, live: c.group.kids.some(live), at: c.group.created_at })
    } else if (hit(c)) rows.push({ c, live: live(c), at: c.created_at })
  })
  rows.sort((x, y) => (x.live === y.live ? 0 : x.live ? -1 : 1) || String(y.at).localeCompare(String(x.at)))
  const visibleIds = rows.flatMap(r => (r.g ? r.kids.map(k => k.id) : [r.c.id]))
  const S = new Set(sel)
  const toggle = (ids, on) => { const n = new Set(sel); ids.forEach(id => (on ? n.add(id) : n.delete(id))); setSel([...n]); setAsk(false); setErr('') }
  const allVis = visibleIds.length > 0 && visibleIds.every(id => S.has(id))
  const msgN = cid => db.messages.filter(m => m.change_id === cid).length
  const info = (c) => { const ts = tOf(c.id); return `전환 ${md(c.target_date)} · 할 일 ${ts.filter(t => t.status !== '대기').length}/${ts.length} 처리 · 대화 ${msgN(c.id)}개` }

  // 고른 것 요약
  const picked = sel.map(id => db.changeMap[id]).filter(Boolean)
  const gSum = {}
  picked.forEach(c => { if (c.group) (gSum[c.group.id] = gSum[c.group.id] || { g: c.group, n: 0 }).n++ })
  const gList = Object.values(gSum)
  const singles = picked.filter(c => !c.group)
  const summary = [
    ...gList.map(x => `「${x.g.title.length > 18 ? x.g.title.slice(0, 18) + '…' : x.g.title}」 ${x.n === x.g.kids.length ? `전체(${x.n})` : `중 ${x.n}개`}`),
    ...(singles.length ? [`일반 변경 ${singles.length}건`] : []),
  ].join(' + ')
  const taskN = picked.reduce((n, c) => n + tOf(c.id).length, 0)
  const msgTotal = picked.reduce((n, c) => n + msgN(c.id), 0) + gList.filter(x => x.n === x.g.kids.length).reduce((n, x) => n + db.messages.filter(m => m.group_id === x.g.id && !m.change_id).length, 0)
  const liveN = picked.filter(live).length
  const closed = picked.filter(c => c.status === '종결')

  const startDel = ids => { setSel(ids); setAsk(true); setTyped(''); setErr(''); }
  const doDel = async () => {
    const r = await go('admin_delete_changes', { p_ids: sel, p_confirm: typed.trim() }, n => `${n}건을 완전히 삭제했습니다`)
    if (!r.error) { setSel([]); setAsk(false); setTyped('') }
  }

  return (
    <>
      <Head title="변경 삭제" sub="진행 중·종결 모두 완전히 지웁니다. 삭제 기록도 남지 않습니다">
        <label className="search adm-search">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="제목·묶음 이름 검색" aria-label="변경 검색" />
        </label>
      </Head>
      <div className="dl-tools">
        <label className="dl-ck"><input type="checkbox" checked={allVis} onChange={e => toggle(visibleIds, e.target.checked)} />보이는 것 모두 선택</label>
        <button type="button" className="btn sm ghost" onClick={() => { const any = rows.some(r => r.g && open[r.g.id]); setOpen(any ? {} : Object.fromEntries(rows.filter(r => r.g).map(r => [r.g.id, true]))) }}>{rows.some(r => r.g && open[r.g.id]) ? '모두 접기' : '모두 펼치기'}</button>
        <span className="muted">변경 {visibleIds.length}건 · 묶음 {rows.filter(r => r.g).length}개</span>
      </div>
      <div className="card adm-card dl">
        {rows.map(r => {
          if (!r.g) {
            const c = r.c, on = S.has(c.id)
            return (
              <div key={c.id} className={'dl-r' + (on ? ' sel' : '')}>
                <input type="checkbox" checked={on} onChange={e => toggle([c.id], e.target.checked)} aria-label={c.title + ' 선택'} />
                <span className="dl-ar" />
                <div className="dl-t"><b>{c.title}</b><span>{info(c)} · 등록 {stampFull(c.created_at).slice(0, 10)}</span></div>
                <span className={'ps2 ' + (live(c) ? 'live' : 'fin')}>{live(c) ? '진행 중' : c.close_type === '중단' ? '중단 종결' : '종결'}</span>
                <button type="button" className="btn sm ghost warn-t" onClick={() => startDel([c.id])}>완전 삭제</button>
              </div>
            )
          }
          const g = r.g, ids = r.kids.map(k => k.id), n = ids.filter(id => S.has(id)).length
          const isOpen = !!open[g.id] || (!!qq && r.kids.length < g.kids.length)
          const ts = g.kids.flatMap(k => tOf(k.id)), dates = g.kids.map(k => k.target_date).filter(Boolean).sort()
          return (
            <div key={g.id} className="dl-gw">
              <div className={'dl-r g' + (n ? ' sel' : '')}>
                <input type="checkbox" checked={n === ids.length} ref={el => { if (el) el.indeterminate = n > 0 && n < ids.length }} onChange={e => toggle(ids, e.target.checked)} aria-label={g.title + ' 묶음 선택'} />
                <button type="button" className="dl-ar" onClick={() => setOpen({ ...open, [g.id]: !open[g.id] })} aria-expanded={isOpen} aria-label="품목 펼치기">{isOpen ? '▾' : '▸'}</button>
                <div className="dl-t">
                  <b><span className="g-chip g-in">묶음 · 품목 {g.kids.length}</span>{g.title}</b>
                  <span>전환 {dates.length ? md(dates[0]) + (dates[0] !== dates[dates.length - 1] ? '~' + md(dates[dates.length - 1]) : '') : '-'} · 할 일 {ts.filter(t => t.status !== '대기').length}/{ts.length} 처리 · 대화 {db.messages.filter(m => m.room === 'g:' + g.id || g.kids.some(k => k.id === m.change_id)).length}개 · 등록 {stampFull(g.created_at).slice(0, 10)}{n > 0 && <em className="dl-n"> · {n === g.kids.length ? `${n}개 모두 선택` : `${g.kids.length}개 중 ${n}개 선택`}</em>}{qq && r.kids.length < g.kids.length && ` · 검색 맞는 품목 ${r.kids.length}개`}</span>
                </div>
                <span className={'ps2 ' + (r.live ? 'live' : 'fin')}>{r.live ? '진행 중' : '종결'}</span>
                <button type="button" className="btn sm ghost warn-t" onClick={() => startDel(g.kids.map(k => k.id))}>묶음 전체 삭제</button>
              </div>
              {isOpen && (
                <div className="dl-kids">
                  {r.kids.map(k => {
                    const on = S.has(k.id)
                    return (
                      <label key={k.id} className={'dl-k' + (on ? ' sel' : '')}>
                        <input type="checkbox" checked={on} onChange={e => toggle([k.id], e.target.checked)} />
                        <b>{k.title}</b><span>{info(k)}</span>
                        <span className={'ps2 ' + (live(k) ? 'live' : 'fin')}>{live(k) ? '진행 중' : k.close_type === '중단' ? '중단 종결' : '종결'}</span>
                      </label>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
        {!rows.length && <p className="muted">맞는 변경이 없습니다.</p>}
      </div>
      {sel.length > 0 && (
        <div className={'dl-bar' + (ask ? ' ask' : '')}>
          {!ask ? (
            <div className="dl-bar-in">
              <div className="dl-sum"><b>{sel.length}건 선택</b> · {summary}</div>
              <button type="button" className="btn sm ghost" onClick={() => setSel([])}>선택 풀기</button>
              <button type="button" className="btn sm warn" onClick={() => { setAsk(true); setTyped(''); setErr('') }}>선택한 {sel.length}건 완전 삭제</button>
            </div>
          ) : (
            <div className="dl-conf">
              <h3>{sel.length}건을 완전히 삭제합니다 · 되살릴 수 없습니다</h3>
              {gList.map(x => (
                <p key={x.g.id}>묶음 「{x.g.title}」 {x.n === x.g.kids.length ? <>품목 {x.n}개 — <b>묶음 전체가 지워집니다</b> (묶음 대화·묶음 이력 포함)</> : <>중 {picked.filter(c => c.group_id === x.g.id).map(c => c.title).slice(0, 4).join(', ')}{x.n > 4 ? ` 외 ${x.n - 4}개` : ''} — 나머지 {x.g.kids.length - x.n}개 품목은 남습니다</>}</p>
              ))}
              {singles.length > 0 && <p>일반 변경: {singles.slice(0, 4).map(c => c.title).join(', ')}{singles.length > 4 ? ` 외 ${singles.length - 4}건` : ''}</p>}
              <ul>
                <li>할 일 {taskN}건, 처리 이력, 전환일 변경 이력</li>
                <li>대화 {msgTotal}개와 읽음 기록</li>
                <li>이 건들로 만든 배정 목록</li>
                {liveN > 0 && <li>진행 중인 {liveN}건은 각 부서 "내 할 일"에서도 바로 빠집니다</li>}
              </ul>
              {closed.length > 0 && (
                <div className="row wrap">
                  <span className="muted">종결된 건 결과 보고서 PDF 먼저 받기:</span>
                  {closed.slice(0, 6).map(c => <button type="button" key={c.id} className="btn sm ghost" onClick={() => openReport(c.id)}>{c.title.length > 16 ? c.title.slice(0, 16) + '…' : c.title}</button>)}
                  {closed.length > 6 && <span className="muted">외 {closed.length - 6}건</span>}
                </div>
              )}
              <p>확인을 위해 <b>삭제</b>라고 입력해주세요</p>
              <div className="row">
                <input value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" aria-label="삭제 확인 입력" placeholder="삭제" />
                <button type="button" className="btn sm warn" disabled={busy || typed.trim() !== '삭제'} onClick={doDel}>{busy ? '삭제 중…' : `${sel.length}건 완전 삭제`}</button>
                <button type="button" className="btn sm ghost" onClick={() => setAsk(false)}>취소</button>
              </div>
              {err && <p className="err">{err}</p>}
            </div>
          )}
        </div>
      )}
    </>
  )
}

/* ---------- 사용 현황 + 엑셀 내려받기 ---------- */
/* ---------- 사용 현황 (효과 보고용: 이름 없이 부서·전체 숫자 중심) ---------- */
const d2n = s => { const [y, m, d] = s.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000) }
const n2d = n => new Date(n * 86400000).toISOString().slice(0, 10)
const sday = ts => (ts ? stampFull(ts).slice(0, 10) : '')
const pctOf = (a, b) => (b ? Math.round((a / b) * 100) : null)

function buckets(from, to) {
  const a = d2n(from), b = d2n(to), len = b - a + 1
  const out = []
  if (len <= 14) {
    for (let n = a; n <= b; n++) out.push({ s: n, e: n, label: n2d(n).slice(5).replace('-', '/') })
  } else if (len <= 122) {
    // 월요일 시작 주 단위 (기간 밖은 잘라냄)
    let n = a
    while (n <= b) {
      const dow = (new Date(n * 86400000).getUTCDay() + 6) % 7          // 월=0
      const e = Math.min(b, n + (6 - dow))
      const days = e - n + 1
      out.push({ s: n, e, label: n2d(n).slice(5).replace('-', '/') + '~', part: days < 7 ? days : 0 })
      n = e + 1
    }
  } else {
    let n = a
    while (n <= b) {
      const d = new Date(n * 86400000)
      const last = Math.round(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0) / 86400000)
      const e = Math.min(b, last)
      out.push({ s: n, e, label: (d.getUTCMonth() + 1) + '월', part: (n !== Math.round(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 86400000) || e !== last) ? e - n + 1 : 0 })
      n = e + 1
    }
  }
  return out
}

function StatTab({ users, onGoUsers }) {
  const { db, toast } = useApp()
  const [size, setSize] = useState(null)
  const [busy, setBusy] = useState(false)
  const today = sday(new Date().toISOString())
  const [preset, setPreset] = useState('4w')
  const [cf, setCf] = useState(n2d(d2n(today) - 27))
  const [ct, setCt] = useState(today)
  const range = preset === 'month' ? [today.slice(0, 8) + '01', today]
    : preset === '4w' ? [n2d(d2n(today) - 27), today]
    : preset === '3m' ? [n2d(d2n(today) - 89), today]
    : [cf <= ct ? cf : ct, cf <= ct ? ct : cf]
  const [from, to] = range
  const len = d2n(to) - d2n(from) + 1
  const pFrom = n2d(d2n(from) - len), pTo = n2d(d2n(from) - 1)
  const [acts, setActs] = useState(null)
  const [aErr, setAErr] = useState('')
  useEffect(() => { supabase.rpc('admin_db_size').then(({ data }) => setSize(typeof data === 'number' ? data : Number(data) || null)) }, [])
  useEffect(() => {
    let on = true
    setActs(null)
    supabase.rpc('admin_activity', { p_from: pFrom, p_to: to }).then(({ data, error }) => {
      if (!on) return
      if (error) { setAErr(errText(error)); setActs([]) } else { setAErr(''); setActs(data || []) }
    })
    return () => { on = false }
  }, [pFrom, to])

  const act = (users || []).filter(u => !u.left_at)
  const live = db.changes.filter(c => c.status === '진행중').length
  const mb = size ? size / 1048576 : null
  const depts = [...db.depts].sort((a, b) => a.sort_order - b.sort_order)
  const inR = (d, a, b) => d && d >= a && d <= b
  const deptOf = uid => (db.people[uid] ? db.people[uid].department : '')

  // 기간별 숫자 계산 (이번 기간 / 바로 앞 같은 길이 기간)
  const calc = (a, b) => {
    const reg = db.changes.filter(c => inR(sday(c.created_at), a, b)).length
    const closedC = db.changes.filter(c => c.status === '종결' && inR(sday(c.closed_at), a, b))
    const doneC = closedC.filter(c => c.close_type !== '중단')
    const onTimeC = doneC.filter(c => sday(c.closed_at) <= c.target_date).length
    const doneT = db.tasks.filter(t => t.status !== '대기' && inR(sday(t.done_at), a, b) && db.changeMap[t.change_id])
    const onTimeT = doneT.filter(t => sday(t.done_at) <= db.changeMap[t.change_id].target_date).length
    const usersSet = new Set((acts || []).filter(x => inR(x.d, a, b)).map(x => x.u))
    const msgs = db.messages.filter(m => !m.deleted && inR(sday(m.created_at), a, b))
    return { reg, closed: closedC.length, doneC: doneC.length, onTimeC, doneT: doneT.length, onTimeT, users: usersSet, msgs, doneTasks: doneT }
  }
  const cur = calc(from, to)
  const prev = calc(pFrom, pTo)
  const firstDay = acts && acts.length ? acts.reduce((m, x) => (x.d < m ? x.d : m), acts[0].d) : null

  // 막대그래프: 기간 길이에 따라 하루/주/달 단위
  const bks = buckets(from, to).map(k => {
    const a = n2d(k.s), b = n2d(k.e)
    return { ...k, v: new Set((acts || []).filter(x => inR(x.d, a, b)).map(x => x.u)).size }
  })
  const vmax = Math.max(1, ...bks.map(k => k.v))

  // 얼마나 자주 쓰나: 사람별 접속일 → 주당 평균 (이름은 보여주지 않음)
  const dayCnt = {}
  ;(acts || []).filter(x => inR(x.d, from, to)).forEach(x => { dayCnt[x.u] = (dayCnt[x.u] || 0) + 1 })
  const weeks = Math.max(1, len / 7)
  const freq = { hi: 0, mid: 0, none: 0 }
  act.forEach(u => { const w = (dayCnt[u.id] || 0) / weeks; if (w >= 3) freq.hi++; else if (w > 0) freq.mid++; else freq.none++ })
  const fTot = Math.max(1, act.length)

  // 부서별 (순서 고정)
  const rowsD = depts.map(d => {
    const people = act.filter(u => u.department === d.name)
    const used = people.filter(u => cur.users.has(u.id)).length
    const assigned = db.tasks.filter(t => t.department === d.name && inR(sday(t.created_at), from, to)).length
    const done = cur.doneTasks.filter(t => t.department === d.name)
    const onT = done.filter(t => sday(t.done_at) <= db.changeMap[t.change_id].target_date).length
    const chats = cur.msgs.filter(m => deptOf(m.user_id) === d.name).length
    return { d, n: people.length, used, assigned, done: done.length, onT: pctOf(onT, done.length), chats, view: d.kind === '보기' }
  })

  // 계정 점검: 4주 넘게 열지 않은 계정 수 (이름은 가입자 탭에서)
  const now = Date.now()
  const idleN = act.filter(u => { const s = seenOf(u); return !s || (now - new Date(s)) / 86400000 >= 28 }).length

  const cmp = (c, p, unit = '') => (p == null ? '' : c === p ? '지난 기간과 같음' : `지난 기간 ${p}${unit}`)
  const onC = pctOf(cur.onTimeC, cur.doneC), onCp = pctOf(prev.onTimeC, prev.doneC)
  const onT = pctOf(cur.onTimeT, cur.doneT), onTp = pctOf(prev.onTimeT, prev.doneT)
  const kpis = [
    { k: '변경 등록 / 종결', v: `${cur.reg} / ${cur.closed}`, u: '건', s: `지금 진행 중 ${live}건` },
    { k: '전환일 전에 끝난 변경', v: cur.doneC ? `${cur.onTimeC} / ${cur.doneC}` : '-', u: cur.doneC ? '건' : '', s: onC == null ? '이 기간 종결 없음' : [onC + '%', cmp(onC, onCp, '%')].filter(Boolean).join(' · ') },
    { k: '전환일 전 처리된 할 일', v: onT == null ? '-' : String(onT), u: onT == null ? '' : '%', s: cur.doneT ? [`${cur.doneT}건 중 ${cur.onTimeT}건`, cmp(onT, onTp, '%')].filter(Boolean).join(' · ') : '이 기간 처리 없음' },
    { k: '한 번 이상 쓴 사람', v: acts ? `${cur.users.size} / ${act.length}` : '…', u: acts ? '명' : '', s: acts ? [(pctOf(cur.users.size, act.length) ?? 0) + '%', cmp(cur.users.size, prev.users.size, '명')].filter(Boolean).join(' · ') : '' },
    { k: '앱에서 나눈 대화', v: String(cur.msgs.length), u: '개', s: cmp(cur.msgs.length, prev.msgs.length, '개') },
  ]

  async function downloadReport() {
    if (busy) return
    setBusy(true)
    try {
      const XLSX = await import('xlsx')
      const wb = XLSX.utils.book_new()
      const sum = [
        { 항목: '기간', 이번기간: `${from} ~ ${to}`, 지난기간: `${pFrom} ~ ${pTo}` },
        { 항목: '변경 등록 (건)', 이번기간: cur.reg, 지난기간: prev.reg },
        { 항목: '변경 종결 (건)', 이번기간: cur.closed, 지난기간: prev.closed },
        { 항목: '전환일 전에 끝난 변경 (건)', 이번기간: `${cur.onTimeC} / ${cur.doneC}`, 지난기간: `${prev.onTimeC} / ${prev.doneC}` },
        { 항목: '전환일 전에 끝난 변경 (%)', 이번기간: onC ?? '-', 지난기간: onCp ?? '-' },
        { 항목: '처리된 할 일 (건)', 이번기간: cur.doneT, 지난기간: prev.doneT },
        { 항목: '전환일 전 처리 (%)', 이번기간: onT ?? '-', 지난기간: onTp ?? '-' },
        { 항목: '한 번 이상 쓴 사람 (명)', 이번기간: cur.users.size, 지난기간: prev.users.size },
        { 항목: '재직 가입자 (명)', 이번기간: act.length, 지난기간: '' },
        { 항목: '앱에서 나눈 대화 (개)', 이번기간: cur.msgs.length, 지난기간: prev.msgs.length },
        { 항목: '주 3일 이상 쓴 사람 (명)', 이번기간: freq.hi, 지난기간: '' },
        { 항목: '주 1~2일 쓴 사람 (명)', 이번기간: freq.mid, 지난기간: '' },
        { 항목: '이 기간 안 쓴 사람 (명)', 이번기간: freq.none, 지난기간: '' },
      ]
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sum), '요약')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bks.map(k => ({ 구간: k.label + (k.part ? ` (${k.part}일)` : ''), 시작: n2d(k.s), 끝: n2d(k.e), 쓴사람: k.v }))), '기간별 사용자')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rowsD.map(r => ({ 부서: r.d.name, 인원: r.n, 쓴사람: r.used, 배정된할일: r.view ? '' : r.assigned, 처리: r.view ? '' : r.done, 전환일전처리_퍼센트: r.view || r.onT == null ? '' : r.onT, 대화: r.chats }))), '부서별')
      XLSX.writeFile(wb, `푸르온_변경점_사용현황_${from}_${to}.xlsx`)
      toast('보고용 엑셀을 내려받았습니다')
    } catch (e) {
      toast('내려받기에 실패했습니다: ' + errText(e))
    }
    setBusy(false)
  }

  async function download() {
    if (busy) return
    setBusy(true)
    try {
      const XLSX = await import('xlsx')
      const P = id => (id && db.people[id] ? db.people[id].name + ' (' + db.people[id].email.split('@')[0] + ')' : '')
      const T = c => (db.changeMap[c] ? db.changeMap[c].title : '')
      const S = ts => (ts ? stampFull(ts) : '')
      const sheets = {
        가입자: (users || []).map(u => ({ 이름: u.name, 이메일: u.email, 부서: u.department, 상태: u.left_at ? '퇴사' : '재직', 관리자: u.is_admin ? 'O' : '', 가입일: S(u.created_at), 마지막접속: S(seenOf(u)), 퇴사일: S(u.left_at) })),
        부서: depts.map(d => ({ 순서: d.sort_order, 부서: d.name, 짧은이름: d.short, 종류: d.kind === '업무' ? '업무 부서' : '보기 전용' })),
        변경: db.changes.map(c => ({ 제목: c.title, 상태: c.status, 종결구분: c.close_type || '', 전환일: c.target_date, 처음전환일: c.first_target_date || '', 변경내용: c.description || '', 변경사유: c.reason || '', 대상품목: c.itemsText, 등록자: P(c.created_by), 등록부서: c.created_by_dept, 등록일: S(c.created_at), 종결일: S(c.closed_at), 중단사유: c.close_reason || '', AI초안: c.ai_turns ? '대화 ' + c.ai_turns + '회' : '' })),
        할일: db.tasks.map(t => ({ 변경: T(t.change_id), 부서: t.department, 할일: t.title, 상태: t.status, 메모: t.memo || '', 처리자: P(t.done_by), 처리일시: S(t.done_at), 추가배정: t.is_extra ? 'O' : '', 배정사유: t.assign_reason || '' })),
        처리이력: [
          ...db.taskLogs.map(x => ({ 일시: S(x.created_at), 변경: T(x.change_id), 할일: (db.tasks.find(t => t.id === x.task_id) || {}).title || '', 내용: x.action, 메모: x.memo || '', 처리자: P(x.user_id) })),
          ...db.changeLogs.map(x => ({ 일시: S(x.created_at), 변경: T(x.change_id), 할일: '', 내용: x.action + (x.old_date ? ` ${x.old_date} → ${x.new_date}` : '') + (x.detail ? ' · ' + x.detail : ''), 메모: x.memo || '', 처리자: P(x.user_id) })),
        ].sort((a, b) => a.일시.localeCompare(b.일시)),
        대화: db.messages.map(m => ({ 일시: S(m.created_at), 변경: m.change_id ? T(m.change_id) : (db.groupMap[m.group_id] ? db.groupMap[m.group_id].title + ' (묶음 전체 대화)' : ''), 작성자: P(m.user_id), 내용: m.deleted ? '(삭제된 메시지)' : m.body, 수정됨: m.edited ? 'O' : '', AI메모: m.ai === 'ai' ? 'AI' : m.ai === 'ai_edit' ? 'AI·수정' : '' })),
      }
      const wb = XLSX.utils.book_new()
      Object.entries(sheets).forEach(([name, rows]) => {
        const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 내용: '자료 없음' }])
        XLSX.utils.book_append_sheet(wb, ws, name)
      })
      const d = new Date()
      const ymd = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0')
      XLSX.writeFile(wb, `푸르온_변경점_${ymd}.xlsx`)
      toast('엑셀 파일을 내려받았습니다')
    } catch (e) {
      toast('내려받기에 실패했습니다: ' + errText(e))
    }
    setBusy(false)
  }

  return (
    <>
      <Head title="사용 현황" sub="이름 없이 부서·전체 숫자로 봅니다 · 임원 보고용">
        <button type="button" className="btn" disabled={busy || !acts} onClick={downloadReport}>{busy ? '만드는 중…' : '보고용 엑셀 받기'}</button>
      </Head>
      <div className="us-period">
        <div className="seg" role="tablist" aria-label="기간">
          {[['month', '이번 달'], ['4w', '최근 4주'], ['3m', '최근 3개월'], ['custom', '직접 선택']].map(([k, l]) => (
            <button key={k} type="button" role="tab" className={preset === k ? 'on' : ''} onClick={() => setPreset(k)}>{l}</button>
          ))}
        </div>
        {preset === 'custom' ? (
          <span className="us-dates">
            <input type="date" aria-label="시작일" value={cf} max={today} onChange={e => e.target.value && setCf(e.target.value)} />
            <span>~</span>
            <input type="date" aria-label="종료일" value={ct} max={today} onChange={e => e.target.value && setCt(e.target.value)} />
          </span>
        ) : <span className="us-r mono">{from} ~ {to}</span>}
        <span className="us-cmp">비교: 바로 앞 {len}일 ({pFrom.slice(5)} ~ {pTo.slice(5)})</span>
      </div>
      {aErr && <p className="err">접속 기록을 불러오지 못했습니다: {aErr} (upgrade5.sql을 실행했는지 확인해주세요)</p>}
      {firstDay && firstDay > from && <p className="note us-note">접속 기록은 {firstDay}부터 쌓였습니다. 그 전 기간의 '쓴 사람' 숫자는 실제보다 적게 나옵니다. (처리·대화 숫자는 처음부터 정확합니다)</p>}

      <div className="us-kpis">
        {kpis.map(x => (
          <div key={x.k} className="stat us-k">
            <div className="k">{x.k}</div>
            <div className="v">{x.v}<small> {x.u}</small></div>
            <div className="s">{x.s}</div>
          </div>
        ))}
      </div>

      <div className="adm-two us-two">
        <div className="card adm-card">
          <h2>{bks.length && bks[0].s === bks[0].e ? '날마다' : len <= 122 ? '주마다' : '달마다'} 쓴 사람 수</h2>
          <div className="us-bars" role="img" aria-label={bks.map(k => k.label + ' ' + k.v + '명').join(', ')}>
            {bks.map((k, i) => (
              <div key={k.s} className={'us-b' + (i === bks.length - 1 ? ' last' : '')}>
                <span className="n">{acts ? k.v : ''}</span>
                <i style={{ height: (acts ? Math.max(2, (k.v / vmax) * 100) : 2) + '%' }} />
                <span className="l">{k.label}{k.part ? <small> ({k.part}일)</small> : null}</span>
              </div>
            ))}
          </div>
          <h3 className="us-h3">얼마나 자주 쓰나 <small>(이름 없이 인원만 · 재직 {act.length}명)</small></h3>
          <div className="us-freq" role="img" aria-label={`주 3일 이상 ${freq.hi}명, 주 1~2일 ${freq.mid}명, 안 씀 ${freq.none}명`}>
            <i className="hi" style={{ width: (freq.hi / fTot) * 100 + '%' }} /><i className="mid" style={{ width: (freq.mid / fTot) * 100 + '%' }} /><i className="no" style={{ width: (freq.none / fTot) * 100 + '%' }} />
          </div>
          <div className="us-lg"><span><i className="hi" />주 3일 이상 {freq.hi}명</span><span><i className="mid" />주 1~2일 {freq.mid}명</span><span><i className="no" />이 기간 안 씀 {freq.none}명</span></div>
        </div>
        <div className="card adm-card">
          <h2>부서별 <small className="us-sm">순서 고정 (순위 아님)</small></h2>
          <div className="us-tw">
            <table className="us-t">
              <thead><tr><th>부서</th><th>쓴 사람</th><th>배정된 할 일</th><th>처리</th><th>전환일 전 처리</th><th>대화</th></tr></thead>
              <tbody>
                {rowsD.map(r => (
                  <tr key={r.d.name}>
                    <td>{r.d.name}</td>
                    <td>{acts ? `${r.used} / ${r.n}` : '…'}</td>
                    <td>{r.view ? '–' : r.assigned}</td>
                    <td>{r.view ? '–' : r.done}</td>
                    <td>{r.view || r.onT == null ? '–' : r.onT + '%'}</td>
                    <td>{r.chats}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="note">'쓴 사람'은 기간 중 한 번이라도 연 인원입니다. 접속 횟수·시간은 보여주지 않습니다. 배정·처리는 그 기간에 생기거나 처리된 할 일입니다.</p>
        </div>
      </div>

      <div className="card adm-card us-idle">
        <div><b>계정 점검</b> · 4주 넘게 열지 않은 계정 <b className="mono">{users ? idleN : '…'}</b>개 — 퇴사·부서 이동·로그인 문제일 수 있어요</div>
        <button type="button" className="btn sm ghost" onClick={onGoUsers}>가입자 탭에서 보기 ›</button>
      </div>

      <div className="adm-two">
        <div className="card adm-card">
          <h2>저장 공간</h2>
          <div className="v us-mb">{mb ? mb.toFixed(1) : '…'}<small> MB</small></div>
          <div className="meter"><i style={{ width: (mb ? Math.max(1.5, (mb / 500) * 100) : 0) + '%' }} /></div>
          <p className="note">무료 한도 500MB{mb ? ' 중 ' + ((mb / 500) * 100).toFixed(1) + '%' : ''} · 가입자 재직 {act.length}명 · 퇴사 {users ? users.length - act.length : '…'}명</p>
        </div>
        <div className="card adm-card dl3">
          <div className="tx">
            <h2>전체 데이터 내려받기</h2>
            <p>엑셀 파일 1개로 받습니다. 한 달에 한 번, 또는 큰 변경이 종결될 때마다 받아 회사 공유 폴더에 날짜별로 보관하세요.</p>
            <div className="sheets">{['가입자', '부서', '변경', '할 일', '처리 이력', '대화'].map(x => <span key={x}>{x}</span>)}</div>
          </div>
          <button type="button" className="btn" disabled={busy} onClick={download}>{busy ? '만드는 중…' : '엑셀로 받기'}</button>
        </div>
      </div>
    </>
  )
}

/* ---------- 도우미 설정: 사용 설명서 · 하루 질문 한도 ---------- */
function HelpTab() {
  const { db, toast } = useApp()
  const [cfg, setCfg] = useState(null)
  const [manual, setManual] = useState('')
  const [total, setTotal] = useState('100')
  const [per, setPer] = useState('30')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_help_get')
    if (error) return setErr(errText(error) + ' (upgrade6.sql을 실행했는지 확인해주세요)')
    setErr(''); setCfg(data); setManual(data.manual || ''); setTotal(String(data.daily_total)); setPer(String(data.per_user))
  }, [])
  useEffect(() => { load() }, [load])
  const dirty = cfg && (manual !== cfg.manual || String(cfg.daily_total) !== total || String(cfg.per_user) !== per)
  async function save() {
    if (busy) return
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('admin_help_save', { p_manual: manual, p_total: parseInt(total, 10), p_per_user: parseInt(per, 10) })
    setBusy(false)
    if (error) return setErr(errText(error))
    toast('도우미 설정을 저장했습니다 · 바로 답변에 반영됩니다')
    load()
  }
  const who = cfg && cfg.updated_by && db.people[cfg.updated_by] ? db.people[cfg.updated_by].name : ''
  return (
    <>
      <Head title="도우미 설정" sub="사용법 도우미(AI)가 참고하는 설명서와 하루 질문 한도">
        <button type="button" className="btn" disabled={!dirty || busy} onClick={save}>{busy ? '저장 중…' : '저장'}</button>
      </Head>
      {err && <p className="err">{err}</p>}
      {!cfg ? (!err && <p className="muted">불러오는 중…</p>) : (
        <>
          <div className="stats four">
            <div className="stat"><div className="k">오늘 질문</div><div className="v">{cfg.today}<small> / {cfg.daily_total}</small></div><div className="s">물어본 사람 {cfg.today_people}명</div></div>
            <div className="stat"><div className="k">최근 30일 질문</div><div className="v">{cfg.last30}</div><div className="s">설명서에서 못 찾음 {cfg.miss30 ?? 0}건</div></div>
            <div className="stat"><div className="k">하루 회사 전체 한도</div><div className="v"><input className="hb-num" type="number" min="0" max="10000" value={total} onChange={e => setTotal(e.target.value)} aria-label="하루 회사 전체 질문 수" /></div><div className="s">0이면 도우미 끄기</div></div>
            <div className="stat"><div className="k">1인 하루 한도</div><div className="v"><input className="hb-num" type="number" min="0" max="1000" value={per} onChange={e => setPer(e.target.value)} aria-label="1인 하루 질문 수" /></div><div className="s">한 사람이 다 쓰지 않도록</div></div>
          </div>
          <HelpDigest cfg={cfg} />
          <HelpLog />
          <div className="card adm-card">
            <h2>사용 설명서 <small className="us-sm">{manual.length.toLocaleString()}자 · 마지막 수정 {cfg.updated_at ? stampFull(cfg.updated_at) : '-'}{who ? ' · ' + who : ''}</small></h2>
            <p className="note">도우미는 이 설명서에 있는 내용만 근거로 답하고, 없는 내용은 "캡처해서 관리자에게 문의"로 안내합니다. 앱 기능이 바뀌면 여기를 같이 고쳐주세요. ## 제목, - 목록, **굵게** 형식을 쓰면 도우미가 더 잘 이해합니다.</p>
            <textarea className="hb-manual" value={manual} onChange={e => setManual(e.target.value)} spellCheck={false} aria-label="사용 설명서" />
          </div>
        </>
      )}
    </>
  )
}

/* 질문 요약 (AI) — 관리자가 누를 때만 실행, 마지막 결과는 저장됨 */
function MiniMd({ text }) {
  const inline = (line, k) => line.split(/(\*\*[^*]+\*\*)/g).map((p, j) =>
    p.startsWith('**') && p.endsWith('**') ? <b key={k + '-' + j}>{p.slice(2, -2)}</b> : p)
  return String(text).split('\n').map((line, i) => {
    const h2 = line.match(/^##\s+(.*)/), h3 = line.match(/^###\s+(.*)/)
    if (h3) return <h4 key={i} className="dg-h3">{inline(h3[1], i)}</h4>
    if (h2) return <h3 key={i} className="dg-h2">{inline(h2[1], i)}</h3>
    if (!line.trim()) return <div key={i} className="dg-gap" />
    const bul = line.match(/^(\s*)[-•·*]\s+(.*)/)
    if (bul) return <div key={i} className={'dg-li' + (bul[1].length >= 2 ? ' sub' : '')}><span className="dg-dot" aria-hidden="true">•</span>{inline(bul[2], i)}</div>
    const num = /^\s*\d+\.\s/.test(line)
    return <div key={i} className={num ? 'dg-li num' : ''}>{inline(line, i)}</div>
  })
}
const DG_PRE = [['7', '최근 7일'], ['30', '최근 30일'], ['90', '최근 90일'], ['custom', '직접 선택']]
function HelpDigest({ cfg }) {
  const { toast } = useApp()
  const today = iso(todayMid())
  const back = n => iso(add(todayMid(), -(n - 1)))
  const [pre, setPre] = useState('30')
  const [cf, setCf] = useState(cfg.digest_from || back(30))
  const [ct, setCt] = useState(cfg.digest_to || today)
  const from = pre === 'custom' ? cf : back(+pre)
  const to = pre === 'custom' ? ct : today
  const bad = !from || !to ? '기간을 선택해주세요' : from > to ? '시작일이 종료일보다 늦습니다' : (parse(to) - parse(from)) / 864e5 > 366 ? '기간은 1년 이내로 선택해주세요' : ''
  const [dg, setDg] = useState(cfg.digest ? { text: cfg.digest, at: cfg.digest_at, n: cfg.digest_n, from: cfg.digest_from, to: cfg.digest_to, days: cfg.digest_days } : null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function run() {
    if (busy || bad) return
    setBusy(true); setErr('')
    try {
      const { data, error } = await supabase.functions.invoke('help-bot', { body: { mode: 'digest', from, to } })
      if (error) {
        let msg = ''
        try { msg = (await error.context.json()).error } catch (_) {}
        throw new Error(msg || '요약을 만들지 못했습니다. 잠시 후 다시 시도해주세요.')
      }
      setDg({ text: data.digest, at: new Date().toISOString(), n: data.n, from: data.from, to: data.to })
    } catch (e) { setErr(String((e && e.message) || e)) }
    setBusy(false)
  }
  async function copy() {
    try { await navigator.clipboard.writeText(dg.text); toast('요약을 복사했습니다') } catch (_) { toast('복사하지 못했습니다') }
  }
  return (
    <div className="card adm-card">
      <h2>질문 요약 <small className="us-sm">AI가 질문 기록을 주제별로 정리 · 누를 때만 실행 (약 1~3원)</small></h2>
      <div className="hl-f" role="group" aria-label="요약 기간">
        {DG_PRE.map(([k, t]) => <button key={k} type="button" className={'sum-chip' + (pre === k ? ' on' : '')} aria-pressed={pre === k} disabled={busy} onClick={() => { if (k === 'custom') { setCf(from); setCt(to) } setPre(k) }}>{t}</button>)}
        {pre === 'custom' ? (
          <span className="us-dates">
            <input type="date" aria-label="요약 시작일" value={cf} max={today} disabled={busy} onChange={e => e.target.value && setCf(e.target.value)} />
            <span>~</span>
            <input type="date" aria-label="요약 종료일" value={ct} max={today} disabled={busy} onChange={e => e.target.value && setCt(e.target.value)} />
          </span>
        ) : <span className="us-r mono">{from} ~ {to}</span>}
        <button type="button" className="btn sm dg-run" disabled={busy || !!bad} onClick={run}>{busy ? '요약하는 중… (10~30초)' : '요약하기'}</button>
      </div>
      {bad && <p className="err">{bad}</p>}
      {err && <p className="err">{err}</p>}
      {!dg ? <p className="muted">아직 요약한 적이 없습니다. 기간을 고르고 <b>요약하기</b>를 누르세요.</p> : (
        <div className={'dg-box' + (busy ? ' dim' : '')}>
          <div className="dg-meta">
            <span>{dg.at ? stampFull(dg.at) : ''}에 요약 · 기간 {dg.from && dg.to ? dg.from + ' ~ ' + dg.to : dg.days ? '최근 ' + dg.days + '일' : '-'} · 질문 {dg.n ?? '-'}개 기준</span>
            <button type="button" className="btn ghost sm" onClick={copy}>복사</button>
          </div>
          <div className="dg-body"><MiniMd text={dg.text} /></div>
          <p className="dg-note">AI 요약이라 건수나 묶음이 조금 다를 수 있습니다. '설명서에 추가할 문장 초안'은 내용이 맞는지 확인한 뒤 고쳐서 설명서에 넣어주세요. [확인 필요] 표시는 실제 앱에서 확인할 부분입니다.</p>
        </div>
      )}
    </div>
  )
}

/* 질문 기록 (이름 없이 저장됨) — 글자가 같은 질문은 한 줄로 묶음 */
const LOG_F = [['전체', '전체'], ['못찾음', '설명서에서 못 찾음'], ['관계없음', '앱과 관계없는 질문']]
const normQ = q => String(q).toLowerCase().replace(/[\s?？!.~]+/g, ' ').trim()
function HelpLog() {
  const { toast } = useApp()
  const [f, setF] = useState('전체')
  const [rows, setRows] = useState(null)
  const [open, setOpen] = useState({})
  const [group, setGroup] = useState(true)
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_help_log', { p_filter: f, p_limit: 300 })
    if (error) { setErr(errText(error)); setRows([]); return }
    setErr(''); setRows(data || [])
  }, [f])
  useEffect(() => { setRows(null); load() }, [load])
  async function del(ids) {
    for (const id of ids) {
      const { error } = await supabase.rpc('admin_help_log_del', { p_id: id })
      if (error) return toast(errText(error))
    }
    setRows(r => r.filter(x => !ids.includes(x.id)))
  }
  // 묶기: 최신 질문이 대표, 개수·id 목록
  const items = !rows ? null : !group ? rows.map(r => ({ ...r, ids: [r.id], n: 1 })) : (() => {
    const m = new Map()
    for (const r of rows) {
      const k = normQ(r.q)
      const g = m.get(k)
      if (g) { g.n++; g.ids.push(r.id); if (r.r === '못찾음') g.r = '못찾음' } else m.set(k, { ...r, ids: [r.id], n: 1 })
    }
    return [...m.values()].sort((a, b) => b.n - a.n || (a.at < b.at ? 1 : -1))
  })()
  return (
    <div className="card adm-card">
      <h2>최근 질문 기록 <small className="us-sm">이름·부서 없이 저장 · 180일 지나면 자동 삭제</small></h2>
      <p className="note">사람들이 어디서 막히는지 보고 설명서나 화면을 고치는 데 쓰세요. <b>설명서에서 못 찾음</b>에 자주 나오는 질문은 위 설명서에 답을 추가하면 다음부터 도우미가 답합니다.</p>
      <div className="hl-f" role="group" aria-label="질문 기록 보기">
        {LOG_F.map(([k, t]) => <button key={k} type="button" className={'sum-chip' + (f === k ? ' on' : '')} aria-pressed={f === k} onClick={() => setF(k)}>{t}</button>)}
        <label className="hl-grp"><input type="checkbox" checked={group} onChange={e => setGroup(e.target.checked)} /> 같은 질문 묶기 (많은 순)</label>
        <button type="button" className="btn ghost sm" onClick={load}>새로고침</button>
      </div>
      {err && <p className="err">{err}</p>}
      {!items ? <p className="muted">불러오는 중…</p> : !items.length ? <p className="muted">기록이 없습니다.</p> : (
        <ul className="hl-list">
          {items.map(r => (
            <li key={r.id} className={'hl-row r-' + r.r}>
              <div className="hl-top">
                <span className="hl-at">{group && r.n > 1 ? '최근 ' : ''}{stampFull(r.at)}</span>
                {r.n > 1 && <span className="hl-n">×{r.n}</span>}
                {r.r !== '답변' && <span className="hl-tag">{r.r === '못찾음' ? '설명서에서 못 찾음' : '앱과 관계없음'}</span>}
                <button type="button" className="hl-x" onClick={() => del(r.ids)} aria-label={r.n > 1 ? `이 질문 기록 ${r.n}건 지우기` : '이 기록 지우기'} title={r.n > 1 ? `${r.n}건 모두 지우기` : '이 기록 지우기'}>✕</button>
              </div>
              <button type="button" className="hl-q" aria-expanded={!!open[r.id]} onClick={() => setOpen(o => ({ ...o, [r.id]: !o[r.id] }))}>
                <span>{r.q}</span><span className="hl-more">{open[r.id] ? '답변 접기' : r.n > 1 ? '최근 답변 보기' : '답변 보기'}</span>
              </button>
              {open[r.id] && <div className="hl-a"><MiniMd text={r.a || ''} /></div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
