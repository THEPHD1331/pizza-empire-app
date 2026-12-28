import { describe, expect, it } from 'vitest'
import { initialState } from '../../src/simulation/core/initial'
import { capture, defaultPreferences, migrateRecord } from '../../src/persistence/record'
import { validateSnapshot } from '../../src/persistence/validation'
import { advanceCustomers } from '../../src/simulation/customers'
import { advanceProduction } from '../../src/simulation/production'
import { advanceWorkforce } from '../../src/simulation/workforce/scheduler'
import { manageWorkforce } from '../../src/simulation/workforce/management'
import { allocate } from '../../src/simulation/orders'
import { construct } from '../../src/simulation/construction'
import { advanceTutorial } from '../../src/persistence/tutorial'

describe('local save records', () => {
  it('validates and restores plain data paused, preserving active state without mutating the game', () => {
    const s = initialState()
    expect(validateSnapshot(s)).toBe(true)
    s.mode = 'running'; s.progression.fulfilledOrders = 6; s.restaurant.coins = 500
    for (const role of ['chef','cashier'] as const)
      expect(manageWorkforce(s, { type: 'hire', role, sequence: s.workforce.employeeSequence }).success).toBe(true)
    let active = false
    for (let i = 0; i < 1200; i++) {
      s.tick++; advanceCustomers(s); advanceProduction(s, () => allocate(s)); advanceWorkforce(s)
      if (s.workforce.tasks.some((t) => t.type === 'produce' && t.state === 'IN_PROGRESS')) {
        active = true
        expect(validateSnapshot(s)).toBe(true)
        const record = capture(s, defaultPreferences, 1, 123)
        expect(migrateRecord(record)?.snapshot.mode).toBe('paused')
        expect(record.snapshot.workforce).toEqual(s.workforce)
        expect(s.mode).toBe('running')
        const restored = migrateRecord(record)!.snapshot
        restored.mode = 'running'
        for (let j = 0; j < 2200; j++) for (const state of [s, restored]) {
          state.tick++; advanceCustomers(state); advanceProduction(state, () => allocate(state)); advanceWorkforce(state)
        }
        expect(restored.restaurant.coins).toBe(s.restaurant.coins)
        expect(restored.progression).toEqual(s.progression)
        expect(restored.ledger.history).toEqual(s.ledger.history)
        break
      }
    }
    expect(active).toBe(true)
  })
  it('migrates version seven construction and rejects corrupt or incompatible records', () => {
    const record = capture(initialState(), defaultPreferences, 4, 123)
    const old = structuredClone(record) as unknown as { schemaVersion: number; snapshot: { version: number; construction: Record<string, unknown> } }
    old.schemaVersion = 1; old.snapshot.version = 7
    for (const k of ['zone','palette','floorTiles','objects']) delete old.snapshot.construction[k]
    expect(migrateRecord(old)?.snapshot.version).toBe(8)
    expect(migrateRecord({ ...record, schemaVersion: 99 })).toBeNull()
    const broken = structuredClone(record); broken.snapshot.restaurant.coins = -1
    expect(migrateRecord(broken)).toBeNull()
    broken.snapshot.restaurant.coins = 5; broken.snapshot.player.position.x = 900
    expect(migrateRecord(broken)).toBeNull()
    broken.snapshot.player.position.x = 4; broken.snapshot.player.inventory.slots = [{ itemId: 'baked:margherita:1', quantity: 9 }]
    expect(migrateRecord(broken)).toBeNull()
  })
  it('preserves layout and tutorial preferences and prunes old payment keys', () => {
    const s = initialState(); s.mode = 'building'; s.progression.fulfilledOrders = 3; s.restaurant.coins = 500
    construct(s, { type: 'expandZone', revision: 0 })
    construct(s, { type: 'customize', name: 'Olive Corner', palette: 1, revision: s.gridRevision })
    s.ledger.paid['payment/old'] = true
    const record = capture(s, { repeat: false, tutorialStep: 6, tutorialHidden: true }, 2, 200)
    expect(migrateRecord(record)?.snapshot.restaurant.name).toBe('Olive Corner')
    expect(record.snapshot.ledger.paid['payment/old']).toBeUndefined()
    expect(record.preferences.repeat).toBe(false)
    expect(advanceTutorial(0, s)).toBe(6)
    expect(advanceTutorial(5, s)).toBe(6)
  })
  it('validates snapshots throughout automated dining and service', () => {
    const s = initialState(); s.mode = 'running'; s.progression.fulfilledOrders = 12; s.restaurant.coins = 5000
    for (const role of ['chef','cashier','waiter','cleaner','general'] as const)
      expect(manageWorkforce(s, { type: 'hire', role, sequence: s.workforce.employeeSequence }).success).toBe(true)
    for (let i = 0; i < 6000; i++) {
      s.tick++; advanceCustomers(s); advanceProduction(s, () => allocate(s)); advanceWorkforce(s)
      if (i % 40 === 0) expect(validateSnapshot(s), 'tick ' + s.tick).toBe(true)
    }
    expect(s.progression.fulfilledOrders).toBeGreaterThan(12)
  })
})
