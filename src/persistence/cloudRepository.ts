import { doc, getDoc, runTransaction, setDoc } from 'firebase/firestore'
import { db } from '../../firebase'
import type { CloudSaveRecord, UserProfile } from '../models'
import { defaultPreferences, migrateRecord, type SaveRecord } from './record'

const userCollection = 'users'

function safeRevision(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0
}

function profileFrom(raw: Record<string, unknown>, userId: string): UserProfile | null {
  if (raw.userId !== userId || typeof raw.username !== 'string' || !raw.username.trim()) return null
  const now = Date.now()
  return {
    userId,
    username: raw.username,
    email: typeof raw.email === 'string' ? raw.email : '',
    schemaVersion: 2,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : now,
  }
}

function cloudRecord(userId: string, username: string, record: SaveRecord): CloudSaveRecord {
  return {
    userId,
    username,
    schemaVersion: 2,
    revision: record.revision,
    savedAt: record.savedAt,
    snapshot: record.snapshot,
    preferences: record.preferences,
  }
}

export const cloudSaves = {
  get available() {
    return db !== null
  },

  async load(userId: string): Promise<{
    record: SaveRecord | null
    revision: number
    profile: UserProfile | null
  }> {
    if (!db) return { record: null, revision: 0, profile: null }
    const result = await getDoc(doc(db, userCollection, userId))
    if (!result.exists()) return { record: null, revision: 0, profile: null }
    const raw = result.data() as Record<string, unknown>
    const record = raw.userId === userId ? migrateRecord(raw) : null
    return { record, revision: safeRevision(raw.revision), profile: profileFrom(raw, userId) }
  },

  async save(userId: string, username: string, email: string, record: SaveRecord, expectedRevision: number) {
    if (!db) throw new Error('Cloud saves are unavailable.')
    if (!migrateRecord(record)) throw new Error('The game state could not be validated for cloud saving.')
    const reference = doc(db, userCollection, userId)
    return runTransaction(db, async (transaction) => {
      const current = await transaction.get(reference)
      const currentRevision = current.exists() ? safeRevision(current.data().revision) : 0
      if (currentRevision !== expectedRevision)
        throw new Error('Cloud progress changed in another session. Load it before saving.')
      const nextRevision = expectedRevision + 1
      if (!Number.isSafeInteger(nextRevision)) throw new Error('Cloud save revision limit reached.')
      transaction.set(reference, {
        ...cloudRecord(userId, username, { ...record, revision: nextRevision }),
        email,
        updatedAt: Date.now(),
      }, { merge: true })
      return nextRevision
    })
  },

  async saveProfile(userId: string, username: string, email: string, initial?: SaveRecord) {
    if (!db) throw new Error('Cloud saves are unavailable. Check the Firebase configuration.')
    const reference = doc(db, userCollection, userId)
    const current = await getDoc(reference)
    const now = Date.now()
    if (!current.exists()) {
      const profile = {
        userId,
        username,
        email,
        schemaVersion: 2,
        revision: initial ? 1 : 0,
        savedAt: initial?.savedAt ?? 0,
        ...(initial ? {
          snapshot: initial.snapshot,
          preferences: initial.preferences,
        } : { preferences: { ...defaultPreferences } }),
        createdAt: now,
        updatedAt: now,
      }
      await setDoc(reference, profile)
      return
    }
    await setDoc(reference, { userId, username, email, updatedAt: now }, { merge: true })
  },
}
