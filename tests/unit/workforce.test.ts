import { describe, expect, it } from 'vitest'
import { initialState } from '../../src/simulation/core/initial'
import { advanceCustomers } from '../../src/simulation/customers'
import { advanceProduction } from '../../src/simulation/production'
import { advanceWorkforce } from '../../src/simulation/workforce/scheduler'
import { manageWorkforce } from '../../src/simulation/workforce/management'
import { allocate, createOrder, currentOrder } from '../../src/simulation/orders'
import { count, units } from '../../src/simulation/inventory'
import { interact } from '../../src/simulation/core/interactions'
import { workforce } from '../../src/config/employees'
import { createSimulation } from '../../src/simulation/core/simulation'
import type { SaveSnapshot } from '../../src/models'

function kitchen() {
  const state = initialState()
  state.mode = 'running'
  const step = () => {
    state.tick++
    advanceCustomers(state)
    advanceProduction(state, () => allocate(state))
    advanceWorkforce(state)
  }
  for (let i = 0; i < 80; i++) step()
  return { state, step }
}
function hire(state: SaveSnapshot, role: 'chef' | 'cashier') {
  return manageWorkforce(state, { type: 'hire', role, sequence: state.workforce.employeeSequence })
}

describe('workforce', () => {
  it('validates unlocks, funds, duplicate hire requests, limits and upgrades', () => {
    const { state } = kitchen()
    expect(hire(state, 'chef').success).toBe(false)
    state.progression.fulfilledOrders = 6
    expect(hire(state, 'cashier').success).toBe(false)
    const request = { type: 'hire', role: 'chef', sequence: 0 } as const
    expect(manageWorkforce(state, request).success).toBe(true)
    expect(manageWorkforce(state, request).success).toBe(false)
    expect(state.restaurant.coins).toBe(85)
    expect(hire(state, 'cashier').success).toBe(true)
    const worker = state.employees[0]!
    expect(manageWorkforce(state, { type: 'train', employeeId: worker.id }).success).toBe(false)
    worker.experience = workforce.experiencePerLevel
    expect(manageWorkforce(state, { type: 'train', employeeId: worker.id }).success).toBe(true)
    expect(worker.level).toBe(2)
    expect(worker.inventory.capacity).toBe(4)
    expect(state.restaurant.coins).toBe(10)
    expect(hire(state, 'chef').success).toBe(false)
    expect(manageWorkforce(state, { type: 'assign', employeeId: worker.id, area: 99 }).success).toBe(false)
    expect(manageWorkforce(state, { type: 'assign', employeeId: worker.id, area: 2 }).success).toBe(true)
    expect(manageWorkforce(state, { type: 'priority', employeeId: worker.id, priority: 2 }).success).toBe(true)
  })

  it('serves and pays a real order with a stationary player and conserves ingredients', () => {
    const { state, step } = kitchen()
    state.progression.fulfilledOrders = 6
    expect(hire(state, 'chef').success).toBe(true)
    expect(hire(state, 'cashier').success).toBe(true)
    const order = currentOrder(state)!
    const initialPosition = { ...state.player.position }
    const chef = state.employees[0]!
    const start = { ...chef.position }
    let moved = false
    for (let i = 0; i < 2200 && order.state !== 'COMPLETED'; i++) {
      step()
      if (chef.position.x !== start.x || chef.position.y !== start.y) moved = true
    }
    expect(moved).toBe(true)
    expect(order.state).toBe('COMPLETED')
    expect(state.player.position).toEqual(initialPosition)
    expect(state.ledger.history.filter((t) => t.type === 'sale' && t.relatedId === order.id)).toHaveLength(1)
    expect(state.workforce.tasks.filter((t) => t.state === 'COMPLETED').map((t) => t.type))
      .toEqual(['accept', 'produce', 'serve', 'pay'])
    expect(state.workforce.recovery.slots).toEqual([])
  })

  it('reserves shared stations and order for one worker and recovers carried stock on dismissal', () => {
    const { state, step } = kitchen()
    state.progression.fulfilledOrders = 6
    state.restaurant.coins = 300
    hire(state, 'chef')
    hire(state, 'chef')
    hire(state, 'cashier')
    for (let i = 0; i < 1000 && !state.employees.some((e) => count(e.inventory)); i++) step()
    const active = state.workforce.tasks.filter((t) => t.state === 'IN_PROGRESS' && t.type === 'produce')
    expect(active).toHaveLength(1)
    const worker = state.employees.find((e) => e.id === active[0]!.assigneeId)!
    const carried = count(worker.inventory)
    expect(carried).toBeGreaterThan(0)
    const store = state.stations.find((s) => s.kind === 'store')!
    state.player.position = { x: store.access[0]!.col, y: store.access[0]!.row }
    expect(interact(state, { type: 'interact', stationId: store.id, action: 'take' }).success).toBe(false)
    expect(manageWorkforce(state, { type: 'dismiss', employeeId: worker.id }).success).toBe(true)
    expect(count(state.workforce.recovery)).toBe(carried)
    expect(active[0]!.state).toBe('CANCELLED')
    const item = state.workforce.recovery.slots[0]!.itemId
    expect(manageWorkforce(state, { type: 'recoverItem', item }).success).toBe(true)
    expect(count(state.player.inventory)).toBe(1)
    expect(count(state.workforce.recovery)).toBe(carried - 1)
  })

  it('lets multiple chefs share prep, oven and reception lanes for one quantity order', () => {
    const { state, step } = kitchen()
    state.progression.fulfilledOrders = 6
    state.restaurant.coins = 500
    const guest = state.customers[0]!
    state.orders = []
    guest.orderId = null
    const order = createOrder(state, guest, 'margherita', 2)!
    expect(hire(state, 'chef').success).toBe(true)
    expect(hire(state, 'chef').success).toBe(true)
    expect(hire(state, 'cashier').success).toBe(true)

    for (let i = 0; i < 800 && state.workforce.tasks.filter((t) => t.type === 'produce' &&
      ['RESERVED', 'IN_PROGRESS'].includes(t.state)).length < 2; i++) step()
    const active = state.workforce.tasks.filter((t) => t.type === 'produce' &&
      ['RESERVED', 'IN_PROGRESS'].includes(t.state))
    expect(active).toHaveLength(2)
    expect(new Set(active.map((t) => t.prepId))).toEqual(new Set([state.stations.find((s) => s.kind === 'prep')!.id]))
    expect(new Set(active.map((t) => t.ovenId))).toEqual(new Set([state.stations.find((s) => s.kind === 'oven')!.id]))
    expect(new Set(active.map((t) => t.counterId))).toEqual(new Set([state.stations.find((s) => s.kind === 'counter')!.id]))

    for (let i = 0; i < 3000 && order.state !== 'COMPLETED'; i++) step()
    expect(order.state).toBe('COMPLETED')
    expect(order.delivered).toHaveLength(2)
  })

  it('lets the player accept, then serve and pay for a chef-produced pizza', () => {
    const { state, step } = kitchen()
    state.progression.fulfilledOrders = 6
    const counter = state.stations.find((s) => s.kind === 'counter')!
    const order = currentOrder(state)!
    state.player.position = { x: 5, y: 4 }
    const use = (action: 'accept' | 'serve' | 'pay') =>
      interact(state, { type: 'interact', stationId: counter.id, action, orderId: order.id })
    expect(use('accept').success).toBe(true)
    hire(state, 'chef')
    for (let i = 0; i < 1800 && !count(counter.inventory); i++) step()
    expect(count(counter.inventory)).toBe(1)
    expect(use('serve').success).toBe(true)
    for (let i = 0; i < 10; i++) step()
    expect(use('pay').success).toBe(true)
    expect(order.state).toBe('COMPLETED')
  })

  it('supplies multiple pizzas one at a time for a quantity order', () => {
    const { state, step } = kitchen()
    state.progression.fulfilledOrders = 6
    const guest = state.customers[0]!
    state.orders = []
    guest.orderId = null
    const order = createOrder(state, guest, 'margherita', 2)!
    hire(state, 'chef')
    hire(state, 'cashier')
    for (let i = 0; i < 2200 && order.state !== 'COMPLETED'; i++) step()
    expect(order.state).toBe('COMPLETED')
    expect(order.delivered).toHaveLength(2)
    expect(new Set(order.delivered).size).toBe(2)
    expect(state.ledger.history.filter((t) => t.relatedId === order.id && t.type === 'sale')).toHaveLength(1)
  })

  it('cancels expired orders without destroying carried items', () => {
    const { state, step } = kitchen()
    state.progression.fulfilledOrders = 6
    hire(state, 'chef')
    hire(state, 'cashier')
    for (let i = 0; i < 1000 && !state.employees.some((e) => e.role === 'chef' && count(e.inventory)); i++) step()
    const order = currentOrder(state)!
    const task = state.workforce.tasks.find((t) => t.type === 'produce' && t.state === 'IN_PROGRESS')!
    expect(task).toBeDefined()
    const guest = state.customers.find((c) => c.id === order.customerId)!
    guest.patience = state.tick - guest.arrived + 1
    step()
    expect(order.state).toBe('CANCELLED')
    expect(task.state).toBe('CANCELLED')
    expect(count(state.workforce.recovery)).toBeGreaterThan(0)
    expect(state.ledger.history.filter((t) => t.type === 'sale')).toHaveLength(0)
  })

  it('releases claims when a route becomes unreachable', () => {
    const { state, step } = kitchen()
    state.progression.fulfilledOrders = 6
    hire(state, 'chef')
    hire(state, 'cashier')
    for (let i = 0; i < 1000 && !state.workforce.tasks.some((t) => t.type === 'produce' && t.state === 'IN_PROGRESS'); i++) step()
    const task = state.workforce.tasks.find((t) => t.type === 'produce' && t.state === 'IN_PROGRESS')!
    expect(task).toBeDefined()
    const store = state.stations.find((s) => s.kind === 'store')!
    state.restaurant.plants.push(...state.stations.find((s) => s.kind === 'prep')!.access.map((t) => ({ ...t })))
    state.gridRevision++
    for (let i = 0; i < 200 && task.state !== 'CANCELLED'; i++) step()
    expect(task.state).toBe('CANCELLED')
    expect(task.resources).toEqual([])
    expect(state.employees.find((e) => e.role === 'chef')!.taskId).toBeNull()
  })

  it('finishes interrupted timed jobs into recovery after dismissal', () => {
    const { state, step } = kitchen()
    state.progression.fulfilledOrders = 6
    hire(state, 'chef')
    hire(state, 'cashier')
    const prep = state.stations.find((s) => s.kind === 'prep')!
    for (let i = 0; i < 1000 && !prep.jobs.length; i++) step()
    expect(prep.jobs).toHaveLength(1)
    const serial = prep.jobs[0]!.serial
    const chef = state.employees.find((e) => e.role === 'chef')!
    expect(manageWorkforce(state, { type: 'dismiss', employeeId: chef.id }).success).toBe(true)
    expect(prep.jobs).toHaveLength(1)
    expect(count(state.workforce.recovery)).toBe(0)
    for (let i = 0; i < 100; i++) step()
    expect(units(state.workforce.recovery, `prepared:margherita:${serial}`)).toBe(1)
    expect(count(prep.output)).toBe(0)
    expect(state.workforce.orphanSerials).toEqual([])
  })

  it('charges salaries on simulation time and suspends unpaid workers until a successful retry', () => {
    const { state, step } = kitchen()
    state.progression.fulfilledOrders = 6
    hire(state, 'chef')
    const worker = state.employees[0]!
    state.restaurant.coins = 0
    worker.nextPay = state.tick + 1
    step()
    expect(worker.paid).toBe(false)
    state.restaurant.coins = 20
    for (let i = 0; i < workforce.salaryRetry; i++) step()
    expect(worker.paid).toBe(true)
    expect(state.restaurant.coins).toBe(15)
    expect(worker.nextPay).toBe(state.tick + workforce.salaryInterval)
    expect(state.ledger.history.filter((t) => t.description.includes('salary'))).toHaveLength(1)
  })

  it('freezes workforce and salary clocks while paused', () => {
    const sim = createSimulation()
    sim.dispatch({ type: 'start' })
    sim.dispatch({ type: 'pause' })
    const before = sim.snapshot()
    for (let i = 0; i < 100; i++) sim.frame(250)
    expect(sim.snapshot()).toEqual(before)
  })
})
