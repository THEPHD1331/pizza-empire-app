import { useCallback, useEffect, useRef, useState } from 'react'
import type { Simulation } from '../simulation/core/simulation'
import { initialState } from '../simulation/core/initial'
import { capture, defaultPreferences, type Preferences, type SaveRecord } from '../persistence/record'
import { localSaves } from '../persistence/repository'
import { advanceTutorial } from '../persistence/tutorial'

export type ReplaceGame = (record: SaveRecord, revision: number, notice: string) => void
export interface CloudProgress {
  username: string
  email: string
  revision: number
  save: (record: SaveRecord, expectedRevision: number) => Promise<number>
}
const errorText = (e: unknown) => e instanceof Error ? e.message : 'Local storage is unavailable.'

export function useLocalProgress(sim: Simulation, initial: SaveRecord | null, revision: number, replace: ReplaceGame,
  initialNotice: string, cloud?: CloudProgress) {
  const [preferences, setPreferences] = useState<Preferences>(initial?.preferences ?? { ...defaultPreferences })
  const prefs = useRef(preferences); prefs.current = preferences
  const rev = useRef(revision)
  const cloudRev = useRef(cloud?.revision ?? 0)
  const pending = useRef<Promise<boolean> | null>(null)
  const replacing = useRef(false)
  const fingerprint = useRef('')
  const [status, setStatus] = useState(initialNotice)
  const [savedAt, setSavedAt] = useState<number | null>(initial?.savedAt ?? null)
  const [busy, setBusy] = useState(false)
  const save = useCallback(async (force = true): Promise<boolean> => {
    if (pending.current) return pending.current
    if (replacing.current) return false
    const record = capture(sim.snapshot(), prefs.current, rev.current + 1)
    const signature = JSON.stringify([record.snapshot, record.preferences])
    if (!force && (sim.select((s) => s.mode === 'ready') || signature === fingerprint.current)) return false
    setBusy(true)
    const work = (async () => {
      try {
        rev.current = await localSaves.save(record, rev.current)
        let cloudFailed = false
        if (cloud) {
          try { cloudRev.current = await cloud.save(record, cloudRev.current) }
          catch { cloudFailed = true }
        }
        fingerprint.current = signature
        setSavedAt(record.savedAt)
        setStatus(cloudFailed ? 'Saved on this device. Cloud sync will retry.' : cloud ? 'Saved on this device and cloud.' : 'Saved on this device.')
        return true
      } catch (e) { setStatus(errorText(e)); return false }
      finally { setBusy(false) }
    })()
    pending.current = work
    try { return await work } finally { pending.current = null }
  }, [cloud, sim])

  useEffect(() => {
    const tutorial = window.setInterval(() => {
      setPreferences((p) => {
        const step = sim.select((s) => advanceTutorial(p.tutorialStep, s))
        return step === p.tutorialStep ? p : { ...p, tutorialStep: step }
      })
    }, 350)
    const auto = window.setInterval(() => { void save(false) }, 20000)
    const visibility = () => { if (document.hidden) void save(false) }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.clearInterval(tutorial); window.clearInterval(auto)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [sim, save])

  async function load() {
    replacing.current = true; setBusy(true)
    try {
      if (pending.current) await pending.current
      const result = await localSaves.load()
      if (!result.record) { setStatus(result.invalid ? 'The save is invalid.' : 'No local save found.'); return }
      replace(result.record, result.revision, result.recovered ? 'Recovered the backup save.' : 'Local save loaded.')
    } catch (e) { setStatus(errorText(e)) }
    finally { replacing.current = false; setBusy(false) }
  }
  async function newGame() {
    replacing.current = true; setBusy(true)
    try {
      if (pending.current) await pending.current
      const record = capture(initialState(), { ...defaultPreferences }, rev.current + 1)
      record.snapshot.mode = 'ready'
      const next = await localSaves.save(record, rev.current)
      record.revision = next
      let cloudFailed = false
      if (cloud) {
        try { cloudRev.current = await cloud.save(record, cloudRev.current) }
        catch { cloudFailed = true }
      }
      replace(record, next, cloudFailed
        ? 'New game started locally. Cloud sync will retry.'
        : cloud ? 'New game started and synced. The previous save is kept as a backup.'
          : 'New game started. The previous save is kept as a backup.')
    } catch (e) { setStatus(errorText(e)) }
    finally { replacing.current = false; setBusy(false) }
  }
  return { preferences, setPreferences, save, load, newGame, status, savedAt, busy }
}
export type LocalProgress = ReturnType<typeof useLocalProgress>
