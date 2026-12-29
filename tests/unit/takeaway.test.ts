import { describe, expect, it } from 'vitest'
import { service } from '../../src/config/customers'
import { initialState } from '../../src/simulation/core/initial'
import { interact, prompt, type Interaction } from '../../src/simulation/core/interactions'
import { createSimulation } from '../../src/simulation/core/simulation'
import { advanceCustomers, demand } from '../../src/simulation/customers'
import { manage, refillQuote } from '../../src/simulation/economy/management'
import { add, count, units } from '../../src/simulation/inventory'
import { allocate, cancel, createOrder, currentOrder } from '../../src/simulation/orders'
import { findRoute, routeFor } from '../../src/simulation/pathfinding'
import { advanceProduction, loadOven, startPrep } from '../../src/simulation/production'
import type { PizzaId } from '../../src/models'

function kitchen() {
  const state = initialState()
  state.mode = 'running'
  const counter = state.stations.find((s) => s.kind === 'counter')!
  const oven = state.stations.find((s) => s.kind === 'oven')!
  const prep = state.stations.find((s) => s.kind === 'prep')!
  const store = state.stations.find((s) => s.kind === 'store')!
  state.player.position = { x: 5, y: 4 }
  const ticks = (n: number) => {
    for (let i = 0; i < n; i++) {
      state.tick++
      advanceCustomers(state)
      advanceProduction(state, () => allocate(state))
    }
  }
  const use = (action: Interaction['action'], orderId = currentOrder(state)?.id) => {
    const pizza = prompt(state)?.pizza
    const result = interact(state, {
      type: 'interact',
      stationId: counter.id,
      action,
      ...(orderId ? { orderId } : {}),
      ...(pizza ? { pizza } : {}),
    })
    if (result.success) allocate(state)
    return result
  }
  const carry = (item: PizzaId) => {
    state.player.inventory = add(state.player.inventory, item)!
    allocate(state)
  }
  ticks(80)
  return {
    state,
    counter,
    oven,
    prep,
    store,
    ticks,
    use,
    carry,
    guest: state.customers[0]!,
    order: state.orders[0]!,
  }
}

describe('navigation and customer queue', () => {
  it('takes the shortest walkable detour and invalidates changed, blocked or cancelled routes', () => {
    const a = { col: 0, row: 0 },
      b = { col: 2, row: 0 }
    const grid = { size: 3, revision: 1, blocked: [{ col: 1, row: 0 }] }
    const path = findRoute(grid, a, b)!
    expect(path.steps).toHaveLength(4)
    expect(routeFor(grid, a, b, path)).toBe(path)
    expect(routeFor(grid, a, null, path)).toBeNull()
    expect(routeFor({ ...grid, revision: 2, blocked: [b] }, a, b, path)).toBeNull()
    expect(findRoute({ ...grid, blocked: [...grid.blocked, { col: 0, row: 1 }] }, a, b)).toBeNull()
    expect(findRoute(grid, a, { col: -1, row: 0 })).toBeNull()
    expect(findRoute(grid, a, a)?.steps).toEqual([])
  })
  it('limits arrivals, preserves FIFO, walks without snapping and releases slots on timeout', () => {
    const { state, ticks, guest, order } = kitchen()
    ticks(1100)
    expect(state.customers.map((c) => c.slot)).toEqual([0, 1, 2])
    expect(state.service.sequence).toBe(3)
    expect(state.customers.map((c) => c.tile)).toEqual(service.queue)
    const next = state.customers[1]!
    guest.patience = state.tick - guest.arrived + 1
    for (let i = 0; i < 65; i++) {
      const positions = state.customers.map((c) => ({ ...c.position }))
      const guests = [...state.customers]
      ticks(1)
      for (const [j, c] of guests.entries()) {
        const before = positions[j]!
        expect(Math.hypot(c.position.x - before.x, c.position.y - before.y)).toBeLessThanOrEqual(
          c.speed / 20 + 1e-6,
        )
      }
      const cells = state.customers.map((c) => c.tile.col + ',' + c.tile.row)
      expect(new Set(cells).size).toBe(cells.length)
    }
    expect(order.state).toBe('CANCELLED')
    expect(state.customers).not.toContain(guest)
    expect(currentOrder(state)?.customerId).toBe(next.id)
    expect(state.service.reputation).toBe(49)
    expect(state.ledger.history).toEqual([])
  })
  it('cancels an unreachable approach, walks out and retries after the grid opens', () => {
    const { state, ticks } = kitchen()
    state.customers = []
    state.orders = []
    state.restaurant.plants.push({ ...service.queue[0]! })
    state.gridRevision++
    state.service.nextArrival = state.tick
    ticks(100)
    expect(state.customers).toHaveLength(0)
    expect(state.orders).toHaveLength(0)
    state.restaurant.plants.pop()
    state.gridRevision++
    ticks(450)
    expect(currentOrder(state)?.state).toBe('PENDING')
  })
  it('retries an obstructed exit after a grid revision without removing the guest early', () => {
    const { state, ticks, guest } = kitchen()
    state.restaurant.plants.push({ ...state.restaurant.entrance })
    state.gridRevision++
    cancel(state, guest)
    ticks(50)
    expect(state.customers).toContain(guest)
    expect(guest.position).toEqual({ x: 6, y: 5 })
    state.restaurant.plants.pop()
    state.gridRevision++
    ticks(70)
    expect(state.customers).not.toContain(guest)
    expect(guest.position).toEqual({ x: 7, y: 7 })
  })

  it('uses seeded arrivals and freezes all timers when paused', () => {
    const run = () => {
      const sim = createSimulation()
      sim.dispatch({ type: 'start' })
      for (let i = 0; i < 230; i++) sim.frame(250)
      sim.dispatch({ type: 'pause' })
      const paused = sim.snapshot()
      for (let i = 0; i < 60; i++) sim.frame(250)
      expect(sim.snapshot()).toEqual(paused)
      expect(paused.customers.every((c) => c.archetype === 'regular')).toBe(true)
      return paused
    }
    expect(run()).toEqual(run())
  })
})

describe('takeaway orders', () => {
  it('captures the expanded menu price on new orders', () => {
    const { state, guest } = kitchen()
    state.orders = []
    guest.orderId = null
    expect(createOrder(state, guest, 'margherita')!.total).toBe(22)
    state.orders = []
    guest.orderId = null
    state.construction.zone = 1
    expect(createOrder(state, guest, 'margherita')!.total).toBe(32)
    state.orders = []
    guest.orderId = null
    state.construction.zone = 2
    expect(createOrder(state, guest, 'margherita')!.total).toBe(46)
  })

  it('links an accepted ticket to prep, cooking and pickup, then pays the captured price just once', () => {
    const { state, order, guest, ticks, prep, oven, use, carry } = kitchen()
    expect(order.state).toBe('PENDING')
    expect(use('pay').success).toBe(false)
    expect(use('accept', 'other').success).toBe(false)
    expect(use('accept').success).toBe(true)
    expect(order.state).toBe('ACCEPTED')
    prep.inventory.slots = state.stations
      .find((s) => s.kind === 'store')!
      .inventory.slots.map((s) => ({ ...s, quantity: 1 }))
    expect(startPrep(state, prep)).toBe(true)
    allocate(state)
    expect(order.state).toBe('IN_PREPARATION')
    expect(order.allocation).toEqual([1])
    ticks(40)
    prep.output.slots = []
    carry('prepared:margherita:1')
    expect(loadOven(state, oven, 'prepared:margherita:1')).toBe(true)
    allocate(state)
    expect(order.state).toBe('COOKING')
    ticks(80)
    expect(order.state).toBe('READY')
    expect(use('serve').success).toBe(false)
    oven.output.slots = []
    carry('baked:margherita:1')
    expect(use('serve').success).toBe(true)
    expect(order.state).toBe('SERVED')
    expect(guest.state).toBe('PAYING')
    expect(state.restaurant.coins).toBe(150)
    ticks(8)
    const before = demand(state)
    expect(use('pay').success).toBe(true)
    expect(order.state).toBe('COMPLETED')
    expect(guest.slot).toBeNull()
    expect(state.ledger.history[0]).toMatchObject({ relatedId: order.id, deltaCoins: order.total })
    expect(demand(state)).toBeGreaterThan(before)
    ticks(8)
    expect(use('pay', order.id).success).toBe(false)
    expect(state.restaurant.coins).toBe(172)
    ticks(50)
    expect(state.customers).not.toContain(guest)
  })
  it('rejects stale orders and shelves spare pizza', () => {
    const { state, ticks, use, carry, counter } = kitchen()
    carry('baked:margherita:3')
    expect(use('accept', 'stale').success).toBe(false)
    expect(use('shelve').success).toBe(true)
    expect(units(counter.inventory, 'baked:margherita:3')).toBe(1)
    expect(count(state.player.inventory)).toBe(0)
    ticks(8)
    expect(state.restaurant.coins).toBe(150)
  })
  it('releases a cancelled pizza in place and serves it once to the next guest', () => {
    const { state, guest, order, use, ticks, carry } = kitchen()
    ticks(450)
    carry('baked:margherita:4')
    use('accept')
    expect(order.allocation).toEqual([4])
    guest.patience = state.tick - guest.arrived + 1
    ticks(1)
    expect(order.state).toBe('CANCELLED')
    expect(order.allocation).toEqual([])
    cancel(state, guest)
    expect(state.service.reputation).toBe(49)
    ticks(45)
    expect(use('accept', order.id).success).toBe(false)
    expect(use('accept').success).toBe(true)
    ticks(8)
    expect(count(state.player.inventory)).toBe(1)
    expect(use('serve').success).toBe(true)
    ticks(8)
    expect(use('pay').success).toBe(true)
    expect(count(state.player.inventory)).toBe(0)
    expect(state.ledger.history).toHaveLength(1)
  })
  it('gives later guests configured tips for fast, accurate service and honors restaurant ownership', () => {
    const { state, guest, use, ticks, carry } = kitchen()
    guest.archetype = 'office'
    carry('baked:margherita:4')
    const owner = guest.restaurantId
    guest.restaurantId = 'foreign'
    expect(use('accept').success).toBe(false)
    guest.restaurantId = owner
    expect(use('accept').success).toBe(true)
    ticks(8)
    expect(use('serve').success).toBe(true)
    ticks(8)
    expect(use('pay').success).toBe(true)
    expect(state.restaurant.coins).toBe(174)
    expect(state.ledger.history).toHaveLength(1)
  })
  it('requires all units before serving a quantity order and charges once across shelf and bag', () => {
    const { state, guest, carry, use, ticks } = kitchen()
    state.orders = []
    guest.orderId = null
    const order = createOrder(state, guest, 'margherita', 2)!
    expect(order.total).toBe(44)
    carry('baked:margherita:1')
    use('accept')
    ticks(8)
    expect(use('serve').success).toBe(false)
    expect(use('shelve').success).toBe(true)
    carry('baked:margherita:2')
    ticks(8)
    expect(use('serve').success).toBe(true)
    ticks(8)
    expect(use('pay').success).toBe(true)
    expect(state.restaurant.coins).toBe(194)
  })
})
