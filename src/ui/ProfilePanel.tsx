import { useEffect, useRef, useState } from 'react'
import type { User } from 'firebase/auth'
import { X } from 'lucide-react'
import type { Hud } from '../store/hud'

function clock(seconds: number) {
  const days = Math.floor(seconds / 86400)
  const remainder = seconds % 86400
  const hours = Math.floor(remainder / 3600)
  const minutes = Math.floor((remainder % 3600) / 60)
  const result = [hours, minutes, remainder % 60].map((value) => String(value).padStart(2, '0')).join(':')
  return days ? `${days}d ${result}` : result
}

export function ProfilePanel({ hud, user, cloudAvailable, isNewUser, close, onLaunch, onSignOut }: {
  hud: Hud
  user: User
  cloudAvailable: boolean
  isNewUser: boolean
  close: () => void
  onLaunch: (choice: 'tutorial' | 'game') => void
  onSignOut: () => Promise<void>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const timer = useRef<number | null>(null)
  const [closing, setClosing] = useState(false)
  useEffect(() => {
    const element = ref.current!
    element.showModal()
    return () => { if (timer.current) window.clearTimeout(timer.current); element.close() }
  }, [])
  function dismiss() {
    if (closing) return
    setClosing(true)
    timer.current = window.setTimeout(close, 220)
  }
  function launch(choice: 'tutorial' | 'game') {
    onLaunch(choice)
    dismiss()
  }
  function signOut() {
    if (closing) return
    setClosing(true)
    timer.current = window.setTimeout(() => { void onSignOut() }, 220)
  }
  const empireLevel = Math.max(1, ...hud.upgrades.map((upgrade) => upgrade.level + 1))
  const username = user.displayName?.trim() || user.email?.split('@')[0] || 'Pizza chef'
  return <dialog ref={ref} className={'management profile-panel' + (closing ? ' is-closing' : '')} aria-label="Player profile"
    onCancel={(event) => { event.preventDefault(); dismiss() }}>
    <div className="menu-heading">
      <div>
        <span className="welcome-eyebrow">Pizza Empire profile</span>
        <h2>{username}</h2>
      </div>
      <button className="profile-close" aria-label="Close profile" title="Close profile" onClick={dismiss}><X size={20} /></button>
    </div>
    <div className="menu-body">
      <p className="profile-email">{user.email}</p>
      {isNewUser && <section className="profile-launch" aria-labelledby="profile-launch-title">
        <h3 id="profile-launch-title">How would you like to begin?</h3>
        <p>Choose a guided opening or jump straight into your first restaurant.</p>
        <div className="profile-launch-actions">
          <button className="profile-launch-tutorial" onClick={() => launch('tutorial')}>Play tutorial</button>
          <button className="profile-launch-game" onClick={() => launch('game')}>Start game</button>
        </div>
      </section>}
      <div className="profile-stats">
        <div className="profile-stat"><span>Empire level</span><strong>{empireLevel}</strong></div>
        <div className="profile-stat"><span>Total time played</span><strong>{clock(hud.seconds)}</strong></div>
        <div className="profile-stat"><span>Paid orders</span><strong>{hud.sales}</strong></div>
        <div className="profile-stat"><span>Current balance</span><strong>{hud.coins} coins</strong></div>
        <div className="profile-stat"><span>Ledger revenue</span><strong>{hud.earned} coins</strong></div>
        <div className="profile-stat"><span>Ledger costs</span><strong>{hud.spent} coins</strong></div>
        <div className="profile-stat"><span>Net profit</span><strong>{hud.earned - hud.spent} coins</strong></div>
        <div className="profile-stat"><span>Ledger entries</span><strong>{hud.receipts.length}</strong></div>
      </div>
      <div className="staff-card profile-sync" role="status">
        <b>{cloudAvailable ? 'Cloud saves active' : 'Local saves active'}</b>
        <span>{cloudAvailable ? 'Your restaurant is synced to this account.' : 'Firebase cloud storage is unavailable; this device remains playable.'}</span>
      </div>
      <div className="panel-actions">
        <button onClick={signOut}><span>Sign out</span></button>
      </div>
    </div>
  </dialog>
}
