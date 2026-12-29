import { useEffect, useRef, useState } from 'react'
import type { Hud } from '../store/hud'
import { tutorialSteps } from '../persistence/tutorial'
import type { LocalProgress } from './useLocalProgress'
import { priceForExpansion, starterRecipe } from '../config/recipes'

export function ProgressPanel({ hud, local, close }: { hud: Hud; local: LocalProgress; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [confirm, setConfirm] = useState<'load' | 'new' | null>(null)
  const [tab, setTab] = useState<'Progress' | 'Saves' | 'Settings'>('Progress')
  useEffect(() => { const el = ref.current!; el.showModal(); return () => el.close() }, [])
  const step = local.preferences.tutorialStep
  return <dialog ref={ref} className="management progress-panel" aria-label="Progress and saves"
    onCancel={(e) => { e.preventDefault(); close() }}>
    <div className="menu-heading"><h2>Restaurant progress</h2><button onClick={close}>Close</button></div>
    <nav>{(['Progress','Saves','Settings'] as const).map((t) => <button key={t} aria-pressed={tab === t}
      onClick={() => { setTab(t); setConfirm(null) }}>{t}</button>)}</nav>
    {tab === 'Progress' && <div className="menu-body">
      <p>Paid orders · {hud.sales} / Reputation · {hud.reputation}</p>
      <div className="staff-card">
        <b>Tutorial · {Math.min(step, tutorialSteps.length)} / {tutorialSteps.length}</b>
        <p>{step >= tutorialSteps.length ? 'Tutorial complete.' : tutorialSteps[step]}</p>
        <button onClick={() => local.setPreferences((p) => ({ ...p, tutorialHidden: !p.tutorialHidden }))}>
          {local.preferences.tutorialHidden ? 'Show tutorial' : 'Hide tutorial'}</button>
        <button onClick={() => local.setPreferences((p) => ({ ...p, tutorialStep: tutorialSteps.length, tutorialHidden: true }))}>Skip tutorial</button>
        <button onClick={() => local.setPreferences((p) => ({ ...p, tutorialStep: 0, tutorialHidden: false }))}>Revisit tutorial</button>
      </div>
      <h3>Milestones</h3>
      {hud.performance.milestones.map((m) => <div className="entry" key={m.name}><b>{m.name}</b><span>{m.done ? 'Complete' : 'In progress'}</span></div>)}
      <div className="entry"><b>Restaurant expansion</b><span>{hud.construction.expanded ? 'Complete' : 'In progress'}</span></div>
      <div className="entry"><b>Automation</b><span>Level {hud.construction.automationLevel + 1}</span></div>
      <h3>Restaurant statistics</h3>
      <div className="entry"><b>Revenue</b><span>{hud.performance.revenue} coins</span></div>
      <div className="entry"><b>Costs</b><span>{hud.performance.costs} coins</span></div>
      <div className="entry"><b>Profit</b><span>{hud.performance.profit} coins</span></div>
      <div className="entry"><b>Seats</b><span>{hud.performance.seats}</span></div>
      <h3>Pizza menu</h3>
      <div className="entry"><b>{starterRecipe.name}</b><span>{priceForExpansion(starterRecipe.id, hud.construction.zone)} coins</span></div>
      <h3>Active orders</h3>
      {hud.activeOrders.length ? hud.activeOrders.map((o) => <div className="entry" key={o.id}>
        <b>{o.quantity} × {o.dish}</b><span>{o.dining ? 'Dine-in' : 'Takeaway'} · {o.status.toLowerCase().replaceAll('_', ' ')}</span>
      </div>) : <p>No active orders.</p>}
    </div>}
    {tab === 'Saves' && <div className="menu-body">
      <p>Saved on this device. Autosave runs about every 20 seconds during play.</p>
      <p>Last saved · {local.savedAt ? new Date(local.savedAt).toLocaleString() : 'No save yet'}</p>
      <div className="panel-actions">
        <button disabled={local.busy} onClick={() => { void local.save() }}>Save now</button>
        <button disabled={local.busy} onClick={() => setConfirm('load')}>Load save</button>
        <button disabled={local.busy} onClick={() => setConfirm('new')}>New game</button>
      </div>
      {confirm && <div className="staff-card">
        <p>{confirm === 'load' ? 'Replace the current session with the local save?' : 'Start over and replace the local save? The previous save becomes the backup.'}</p>
        <div className="panel-actions"><button disabled={local.busy} onClick={() => {
          setConfirm(null); void (confirm === 'load' ? local.load() : local.newGame())
        }}>Confirm {confirm === 'load' ? 'load' : 'new game'}</button><button onClick={() => setConfirm(null)}>Cancel</button></div>
      </div>}
      <p role="status">{local.busy ? 'Working…' : local.status || 'Local saves are ready.'}</p>
    </div>}
    {tab === 'Settings' && <div className="menu-body">
      <label className="setting-row"><input type="checkbox" checked={local.preferences.repeat}
        onChange={(e) => local.setPreferences((p) => ({ ...p, repeat: e.target.checked }))} />
        Repeat interactions while holding</label>
      <label className="setting-row"><input type="checkbox" checked={!local.preferences.tutorialHidden}
        onChange={(e) => local.setPreferences((p) => ({ ...p, tutorialHidden: !e.target.checked }))} />
        Show tutorial hints</label>
      <p>Settings are stored with your local save.</p>
    </div>}
  </dialog>
}
