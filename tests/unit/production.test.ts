import { describe, expect, it } from 'vitest'
import { initialState } from '../../src/simulation/core/initial'
import { interact } from '../../src/simulation/core/interactions'
import { advanceProduction } from '../../src/simulation/production'
import { manage } from '../../src/simulation/economy/management'
import { count } from '../../src/simulation/inventory'
import { priceForExpansion } from '../../src/config/recipes'

describe('single pizza production', () => {
  it('prepares and bakes without stock purchases', () => {
    const s = initialState()
    s.mode = 'running'
    const prep = s.stations.find((x) => x.kind === 'prep')!
    const oven = s.stations.find((x) => x.kind === 'oven')!
    const use = (station: typeof prep, action: 'prepare' | 'collect' | 'bake', pizza?: `prepared:margherita:${number}` | `baked:margherita:${number}`) => {
      const tile = station.access[0]!
      s.player.position = { x: tile.col, y: tile.row }
      return interact(s, { type: 'interact', stationId: station.id, action, ...(pizza ? { pizza } : {}) })
    }
    expect(use(prep, 'prepare').success).toBe(true)
    s.tick += 8
    expect(use(prep, 'prepare').success).toBe(true)
    expect(prep.jobs).toHaveLength(2)
    s.tick += 8
    expect(use(prep, 'prepare').success).toBe(false)
    s.tick = prep.jobs[0]!.due
    advanceProduction(s, () => {})
    expect(use(prep, 'collect', 'prepared:margherita:1').success).toBe(true)
    s.tick += 10
    expect(use(oven, 'bake', 'prepared:margherita:1').success).toBe(true)
    s.tick = oven.jobs[0]!.due
    advanceProduction(s, () => {})
    s.tick += 10
    expect(use(oven, 'collect', 'baked:margherita:1').success).toBe(true)
    expect(count(s.player.inventory)).toBe(1)
    expect(s.restaurant.coins).toBe(150)
  })
  it('upgrades the oven through the ledger', () => {
    const s = initialState()
    s.mode = 'running'
    expect(manage(s, { type: 'upgrade', upgrade: 'oven' }).success).toBe(true)
    expect(s.stations.find((x) => x.kind === 'oven')!.slotLimit).toBe(2)
    expect(s.ledger.history).toHaveLength(1)
  })

  it('raises the captured menu price by 45% for each expansion', () => {
    expect(priceForExpansion('margherita', 0)).toBe(22)
    expect(priceForExpansion('margherita', 1)).toBe(32)
    expect(priceForExpansion('margherita', 2)).toBe(46)
  })
})
