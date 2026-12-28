import { useCallback, useEffect, useRef, useState } from 'react'
import { useStore } from 'zustand'
import {
  BookOpen,
  Maximize,
  Minimize,
  Pause,
  Play,
  X,
  Minus,
  Plus,
  Settings,
  Hand,
  Flag,
} from 'lucide-react'
import { createSimulation } from '../simulation/core/simulation'
import { createHud } from '../store/hud'
import { renderBridge } from '../game/rendering/bridge'
import { controls } from '../game/input/controls'
import { Joystick } from './Joystick'
import { itemLabel } from '../simulation/inventory'
import { recipes } from '../config/recipes'
import { BuildEditor } from './BuildEditor'
import { KitchenMenu, Machinery, type MenuTab } from './KitchenMenu'
import { Store, ChartNoAxesCombined } from 'lucide-react'
import { localSaves } from '../persistence/repository'
import type { SaveRecord } from '../persistence/record'
import { tutorialSteps } from '../persistence/tutorial'
import { useLocalProgress } from './useLocalProgress'
import { ProgressPanel } from './ProgressPanel'

function session(record: SaveRecord | null) {
  const simulation = createSimulation(record ? () => structuredClone(record.snapshot) : undefined)
  return { simulation, hud: createHud(simulation), input: controls(simulation) }
}

function clock(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60].map((v) => String(v).padStart(2, '0')).join(':')
}

type Boot = { record: SaveRecord | null; revision: number; notice: string; epoch: number }
export function App() {
  const [boot, setBoot] = useState<Boot | null>(null)
  useEffect(() => {
    let active = true
    localSaves.load().then((r) => {
      if (active) setBoot({ record: r.record, revision: r.revision, epoch: 0,
        notice: r.recovered ? 'Recovered the backup save.' : r.invalid ? 'The local save was invalid. A fresh game is available.' : '' })
    }).catch(() => { if (active) setBoot({ record: null, revision: 0, epoch: 0, notice: 'Local storage is unavailable. You can still play.' }) })
    return () => { active = false }
  }, [])
  const replace = useCallback((record: SaveRecord, revision: number, notice: string) => {
    setBoot((b) => ({ record, revision, notice, epoch: (b?.epoch ?? 0) + 1 }))
  }, [])
  return boot ? <GameApp key={boot.epoch} boot={boot} replace={replace} /> : <main className="loading">Loading kitchen…</main>
}

function GameApp({ boot, replace }: { boot: Boot; replace: (record: SaveRecord, revision: number, notice: string) => void }) {
  const [{ simulation, hud, input }] = useState(() => session(boot.record))
  const local = useLocalProgress(simulation, boot.record, boot.revision, replace, boot.notice)
  const [progressOpen, setProgressOpen] = useState(false)
  const resumeAfterPanel = useRef(false)
  const view = useStore(hud.read)
  const { coins, carried, capacity, mode, seconds, action, objective, feedback, items } = view
  const [menu, setMenu] = useState<MenuTab | null>(null)
  const [diningGuideDismissed, setDiningGuideDismissed] = useState(false)
  const recipe = recipes[view.recipe]
  useEffect(() => { input.setAuto(local.preferences.repeat) }, [input, local.preferences.repeat])
  function openProgress() {
    input.stop()
    resumeAfterPanel.current = simulation.select((s) => s.mode === 'running')
    if (resumeAfterPanel.current) simulation.dispatch({ type: 'pause' })
    setProgressOpen(true)
  }
  function closeProgress() {
    setProgressOpen(false)
    if (resumeAfterPanel.current) simulation.dispatch({ type: 'resume' })
  }
  function open(tab: MenuTab) {
    input.stop()
    setMenu(tab)
  }
  useEffect(() => {
    if (mode !== 'running') setMenu(null)
  }, [mode])
  const host = useRef<HTMLDivElement>(null)
  const guide = useRef<HTMLDialogElement>(null)
  const [ready, setReady] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [error, setError] = useState('')
  const running = mode === 'running'

  useEffect(() => {
    const disconnect = hud.connect()
    const detach = input.connect()
    let cancelled = false
    let dispose: (() => void) | undefined
    Promise.all([import('../game/mount'), document.fonts.load('700 28px Fredoka').catch(() => [])])
      .then(([{ mount }]) => {
        if (cancelled || !host.current) return
        dispose = mount(
          host.current,
          renderBridge(
            simulation,
            () => {
              input.tick()
              hud.afterFrame()
            },
            input.getZoom,
          ),
        )
        setReady(true)
      })
      .catch(() => {
        if (!cancelled) setError('The kitchen could not load. Refresh to retry.')
      })
    const visibility = () => {
      if (document.hidden) simulation.dispatch({ type: 'pause' })
    }
    const screenChanged = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('visibilitychange', visibility)
    document.addEventListener('fullscreenchange', screenChanged)
    return () => {
      cancelled = true
      disconnect()
      detach()
      dispose?.()
      document.removeEventListener('visibilitychange', visibility)
      document.removeEventListener('fullscreenchange', screenChanged)
    }
  }, [hud, simulation, input])

  function toggle() {
    simulation.dispatch({ type: running ? 'pause' : mode === 'ready' ? 'start' : 'resume' })
  }

  async function switchScreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      setError('Full screen is unavailable in this browser.')
    }
  }

  return (
    <main className="relative h-dvh w-full overflow-hidden" data-mode={mode}>
      <div
        ref={host}
        className="absolute inset-0"
        role="img"
        aria-label={view.restaurantName + ' pizzeria with a chef, prep table, pizza oven and serving counter'}
      />
      <header className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between">
        <div className="brand flex items-center">
          <img src="/slice.svg" alt="" />
          <div>
            <h1>
              Pizza <span>Empire</span>
            </h1>
            <p>From Dough to Dynasty</p>
          </div>
        </div>
        <div className="stats flex items-center">
          <div className="chip flex items-center" aria-label={coins + ' coins'} title="Coins">
            <span className="coin" aria-hidden="true">
              &#9733;
            </span>
            {coins}
          </div>
          <div
            className="chip flex items-center"
            aria-label={carried + ' of ' + capacity + ' slots used'}
            title="Carrying capacity"
          >
            <svg viewBox="0 0 42 42" aria-hidden="true" className="bag">
              <g stroke="#663223" strokeWidth="2.8" strokeLinejoin="round">
                <rect x="15" y="3" width="12" height="12" rx="5" fill="#fba843" />
                <rect x="4" y="15" width="34" height="22" rx="5" fill="#b25a2f" />
                <rect x="8" y="8" width="26" height="31" rx="8" fill="#ed8736" />
                <rect x="11" y="22" width="20" height="14" rx="4" fill="#ffbd58" />
                <path d="M12 27h18M16 14h10" strokeLinecap="round" />
              </g>
            </svg>
            {carried}
            <span className="capacity">/{capacity}</span>
          </div>
          {running && (
            <button
              className="paper kitchen-button"
              aria-label="Kitchen menu"
              onClick={() => open('Build')}
            >
              <Store />
              <span>Kitchen</span>
            </button>
          )}
          {running && (
            <button className="paper round" aria-label="Pause" title="Pause (Esc)" onClick={toggle}>
              <Pause fill="currentColor" />
            </button>
          )}
        </div>
      </header>
      {error && (
        <button role="alert" className="notice" onClick={() => setError('')}>
          {error}
        </button>
      )}
      {mode === 'ready' && (
        <section className="welcome-card" aria-labelledby="welcome-title">
          <div className="welcome-art" aria-hidden="true">
            <span className="welcome-sparkle">✦</span>
            <img src="/slice.svg" alt="" />
            <span className="welcome-sparkle second">✧</span>
          </div>
          <div className="welcome-content">
            <span className="welcome-eyebrow">Pizza Empire</span>
            <h2 id="welcome-title">Your pizzeria awaits</h2>
            <p>Make your first sale, build your team and grow a pizza empire.</p>
            <button className="welcome-play" disabled={!ready} onClick={toggle}>
              <Play size={19} fill="currentColor" />
              {!ready ? 'Loading kitchen…' : 'Start tutorial'}
            </button>
            <small>Play as guest · Progress saves on this device</small>
          </div>
        </section>
      )}
      {running && (
        <>
          <section className="task" aria-live="polite">
            <strong>
              <Flag size={18} fill="currentColor" />
              {action?.name ?? 'Takeaway'}
            </strong>
            <span>{objective}</span>
            <span className="recipe-link">
              {recipe.name} &middot; {recipe.price} coins
            </span>
            <div className="task-actions">
              <button className="stock-link" onClick={() => open('Build')}>Build &amp; expand</button>
              <button className="stock-link" onClick={() => { input.stop(); simulation.dispatch({ type: 'enterBuild' }) }}>Edit layout</button>
            </div>
            <small className="next-milestone">Next · {view.performance.milestones.find((m) => !m.done)?.name ?? 'Restaurant expansion'}</small>
            {!local.preferences.tutorialHidden && local.preferences.tutorialStep < tutorialSteps.length &&
              <div className="tutorial-hint">
                <small>Tutorial · {local.preferences.tutorialStep + 1}/{tutorialSteps.length}</small>
                <span>{tutorialSteps[local.preferences.tutorialStep]}</span>
                <button onClick={() => local.setPreferences((p) => ({ ...p, tutorialHidden: true }))}>Hide tip</button>
              </div>}
            <Machinery hud={view} />
            {view.performance.unlocked && <small>
              Dining · {view.tables.filter((t) => t.state === 'CLEAN').length} clean tables
              {' '}· {view.tables.filter((t) => t.state === 'DIRTY').length} dirty
            </small>}
            {view.performance.unlocked && !diningGuideDismissed && <small>
              Diners need food at the table. Collect payment after they eat and clean dirty tables.
              {' '}<button className="stock-link" onClick={() => setDiningGuideDismissed(true)}>Dismiss tip</button>
            </small>}
            {view.tables.filter((t) => t.near && (t.state === 'DIRTY' || t.payable)).map((t) => (
              <button className="stock-link" key={t.id} onClick={() => simulation.dispatch({
                type: 'table', tableId: t.id, action: t.payable ? 'pay' : 'clean',
              })}>{t.payable ? 'Collect table payment' : 'Clean table'}</button>
            ))}
            {carried > 0 && (
              <small>{items.map((i) => itemLabel(i.itemId) + ' x ' + i.quantity).join(' / ')}</small>
            )}
          </section>
          <aside className="tickets" aria-label="Takeaway orders">
            <div className="ticket-head">
              <b>
                Queue {view.queue.length}/{view.maxQueue}
              </b>
              <span title="Reputation out of 100" aria-label={'Reputation ' + view.reputation}>
                ★ {view.reputation}
              </span>
            </div>
            {view.queue.length === 0 && <div className="waiting">Waiting for guests</div>}
            {view.queue.map((guest, i) => (
              <div className="ticket" key={guest.id}>
                <div>
                  <b>{guest.dish || guest.name}</b>
                  {guest.price && <span>+{guest.price}</span>}
                </div>
                <small>
                  {guest.dish && <span>{guest.name} · </span>}
                  {(
                    {
                      PENDING: 'Accept at counter',
                      ACCEPTED: 'Accepted',
                      IN_PREPARATION: 'In prep',
                      COOKING: 'Baking',
                      READY: 'Ready',
                      SERVED: 'Collect payment',
                    } as Record<string, string>
                  )[guest.status] ?? guest.status}
                </small>
                {guest.status !== 'SERVED' && (
                  <progress
                    aria-label={'Patience ' + (i + 1)}
                    max={100}
                    value={guest.patience}
                    className={guest.patience < 25 ? 'urgent' : ''}
                  />
                )}
              </div>
            ))}
            {view.shelf.length > 0 && <div>Shelf · {view.shelf.join(', ')}</div>}
            {view.notice && <div className="rating">{view.notice}</div>}
          </aside>
          <div className="zoom">
            <button aria-label="Zoom in" className="paper round" onClick={() => input.adjust(0.15)}>
              <Plus />
            </button>
            <button aria-label="Zoom out" className="paper round" onClick={() => input.adjust(-0.15)}>
              <Minus />
            </button>
          </div>
          <Joystick input={input} />
          {feedback && (
            <div role="status" className={'feedback ' + (feedback.success ? 'ok' : '')}>
              {feedback.message}
            </div>
          )}
        </>
      )}
      <footer className="absolute inset-x-0 bottom-0 flex items-center justify-between">
        <div className="footer-tools">
        <button
          aria-label={running ? 'Settings and kitchen guide' : 'Kitchen guide'}
          className="paper guide"
          onClick={() => {
            simulation.dispatch({ type: 'pause' })
            guide.current?.showModal()
          }}
        >
          {running ? <Settings /> : <BookOpen />}
          <span className="hidden sm:inline">{running ? 'Settings' : 'Kitchen guide'}</span>
        </button>
        <button className="paper progress-button" aria-label="Progress and saves" onClick={openProgress}>
          <ChartNoAxesCombined /><span>Progress &amp; saves</span>
        </button>
        </div>
        {running ? (
          <div className="commands">
            {action?.secondary && (
              <button className="paper return" onClick={() => input.use(true)}>
                <kbd>R</kbd>{' '}
                {action.secondary === 'take'
                  ? 'Take back'
                  : action.secondary === 'shelve'
                    ? 'Shelve'
                    : 'Return'}
              </button>
            )}
            {!action && (
              <span className="keys">
                <kbd>W A S D</kbd> Move
              </span>
            )}
            <button
              className={'start interact ' + (action ? '' : 'away')}
              aria-label={action?.label ?? 'Interact'}
              onPointerDown={(e) => {
                if (e.button === 0) {
                  e.currentTarget.setPointerCapture(e.pointerId)
                  input.use(false, true)
                }
              }}
              onPointerCancel={input.release}
              onLostPointerCapture={input.release}
              onPointerUp={input.release}
              onClick={(e) => {
                if (e.detail === 0) input.use()
              }}
            >
              <Hand />
              <kbd>E</kbd>
              <span>{action?.label ?? 'Interact'}</span>
            </button>
          </div>
        ) : mode === 'ready' ? null : mode === 'building' ? (
          <span className="keys">Construction mode</span>
        ) : (
          <button className="start" disabled={!ready} onClick={toggle}>
            <Play fill="currentColor" />
            {!ready ? 'Loading...' : 'Resume'}
          </button>
        )}
        <div className="flex gap-3 items-center">
          {mode !== 'ready' && <time>{clock(seconds)}</time>}
          {document.fullscreenEnabled && (
            <button
              className="paper round fullscreen"
              aria-label={fullscreen ? 'Exit full screen' : 'Full screen'}
              onClick={switchScreen}
            >
              {fullscreen ? <Minimize /> : <Maximize />}
            </button>
          )}
        </div>
      </footer>
      {progressOpen && <ProgressPanel hud={view} local={local} close={closeProgress} />}
      {mode === 'building' && <BuildEditor simulation={simulation} hud={view}
        close={() => simulation.dispatch({ type: 'exitBuild' })} />}
      {running && menu && (
        <KitchenMenu
          hud={view}
          initial={menu}
          onClose={() => setMenu(null)}
          dispatch={simulation.dispatch}
        />
      )}
      <dialog ref={guide} aria-labelledby="guide-title">
        <div className="flex items-center justify-between">
          <h2 id="guide-title">{view.restaurantName}</h2>
          <button aria-label="Close guide" onClick={() => guide.current?.close()}>
            <X />
          </button>
        </div>
        <p>
          Use WASD, arrows or the joystick. Accept orders at the counter. Prepare pizza at the
          prep table, collect the base, bake it and collect the finished pizza. Serve and collect
          payment at the counter.
        </p>
        <p>
          Open Edit layout to customize the restaurant. Build &amp; expand offers automation upgrades. Hire staff
          in Kitchen → Staff to automate service. Clean tables and collect dining payments nearby.
        </p>
        <p>Use + and - to zoom. Escape pauses or closes a menu.</p>
        <label className="flex gap-3 mt-4 items-center">
          <input type="checkbox" checked={local.preferences.repeat} onChange={(e) =>
            local.setPreferences((p) => ({ ...p, repeat: e.target.checked }))} />
          Repeat while holding E or the hand button
        </label>
      </dialog>
    </main>
  )
}
