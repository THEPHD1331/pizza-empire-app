import type { SaveSnapshot } from '../models'
import { validateSnapshot } from './validation'

export interface Preferences { repeat: boolean; tutorialStep: number; tutorialHidden: boolean }
export const defaultPreferences: Preferences = { repeat: true, tutorialStep: 0, tutorialHidden: false }
export interface SaveRecord {
  schemaVersion: 2
  revision: number
  savedAt: number
  snapshot: SaveSnapshot
  preferences: Preferences
}
function preferences(value: unknown): value is Preferences {
  if (!value || typeof value !== 'object') return false
  const p = value as Preferences
  return typeof p.repeat === 'boolean' && typeof p.tutorialHidden === 'boolean' &&
    Number.isInteger(p.tutorialStep) && p.tutorialStep >= 0 && p.tutorialStep <= 9
}
export function migrateRecord(raw: unknown): SaveRecord | null {
  if (!raw || typeof raw !== 'object') return null
  try {
    const r = structuredClone(raw) as SaveRecord & { schemaVersion: number }
    if (!Number.isSafeInteger(r.revision) || r.revision < 1 || !Number.isSafeInteger(r.savedAt) || r.savedAt < 0) return null
    if ((raw as { schemaVersion?: number }).schemaVersion === 1) {
      const old = r.snapshot as unknown as {
        version: number; construction: SaveSnapshot['construction']
      }
      if (!old || old.version !== 7 || !old.construction) return null
      const c = old.construction
      old.version = 8
      c.zone = c.expanded ? 1 : 0; c.palette = 0; c.floorTiles = []; c.objects = []
      r.schemaVersion = 2
      r.preferences = preferences(r.preferences) ? r.preferences : { ...defaultPreferences }
    }
    if (r.schemaVersion !== 2 || !preferences(r.preferences) || !validateSnapshot(r.snapshot)) return null
    r.snapshot.mode = r.snapshot.mode === 'ready' ? 'ready' : 'paused'
    r.snapshot.player.velocity = { x: 0, y: 0 }
    return r
  } catch { return null }
}
export function capture(snapshot: SaveSnapshot, prefs: Preferences, revision: number, now = Date.now()): SaveRecord {
  const copy = structuredClone(snapshot)
  // Restore paused. Retain payment keys for live orders and the visible ledger.
  copy.mode = copy.mode === 'ready' ? 'ready' : 'paused'
  copy.player.velocity = { x: 0, y: 0 }
  const keep = new Set([...copy.orders.map((o) => o.id), ...copy.ledger.history.filter((t) => t.type === 'sale').map((t) => t.relatedId)])
  copy.ledger.paid = Object.fromEntries(Object.entries(copy.ledger.paid).filter(([key]) => keep.has(key.slice('payment/'.length))))
  return { schemaVersion: 2, revision, savedAt: now, snapshot: copy, preferences: { ...prefs } }
}
