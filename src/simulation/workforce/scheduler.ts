import { roles, workforce } from '../../config/employees'
import { recipes, requirements } from '../../config/recipes'
import type { Employee, GridPoint, Inventory, ItemId, SaveSnapshot, StationKind, Task } from '../../models'
import { add, count, remove, transfer, units } from '../inventory'
import { currentOrder, counterAction, allocate } from '../orders'
import { loadOven, outputCapacity, productionCapacity, startPrep } from '../production'
import { findRoute, same } from '../pathfinding'
import { obstacles } from '../core/movement'
import { tickMs } from '../core/clock'
import { post } from '../economy/ledger'
import { claimed, shelfClaim } from './claims'
import type { SimulationEvent } from '../../events/bus'
import { diningConfig } from '../../config/dining'
import { constructionConfig } from '../../config/construction'
import { ingredientIds, ingredients } from '../../config/ingredients'
import { manage, owned } from '../economy/management'
import { tableAction } from '../dining'

// Recovery grows only when necessary. Every transfer still validates both inventories.
function recoverBag(state: SaveSnapshot, bag: Inventory) {
  const recovery = state.workforce.recovery
  for (const slot of [...bag.slots]) {
    if (count(recovery) + slot.quantity > recovery.capacity)
      recovery.capacity = count(recovery) + slot.quantity
    const change = transfer(bag, recovery, slot.itemId, slot.quantity)
    if (!change) throw new Error('Invalid recovery inventory')
    bag.slots = change.source.slots
    recovery.slots = change.destination.slots
  }
}

export function cancelTask(state: SaveSnapshot, task: Task) {
  if (task.state === 'COMPLETED' || task.state === 'CANCELLED') return
  const worker = state.employees.find((e) => e.id === task.assigneeId)
  if (worker) {
    recoverBag(state, worker.inventory)
    worker.taskId = null
    worker.route = null
    worker.state = 'RETURNING_TO_WORK_AREA'
    worker.nextAction = state.tick + 20
  }
  if (task.type === 'produce' && task.resources.length) {
    const anotherTaskUsesPrep = state.workforce.tasks.some((other) => other !== task &&
      ['RESERVED', 'IN_PROGRESS'].includes(other.state) && other.type === 'produce' && other.prepId === task.prepId)
    if (!anotherTaskUsesPrep)
      recoverBag(state, (state.stations.find((v) => v.id === task.prepId) ?? stationFor(state, 'prep')).inventory)
    if (task.serial !== null) state.workforce.orphanSerials.push(task.serial)
  }
  task.state = 'CANCELLED'
  task.resources = []
  task.assigneeId = null
  cleanOrphans(state)
}

export function recoverWorker(state: SaveSnapshot, worker: Employee) {
  if (worker.taskId) {
    const task = state.workforce.tasks.find((t) => t.id === worker.taskId)
    if (task) cancelTask(state, task)
  }
  recoverBag(state, worker.inventory)
}

function cleanOrphans(state: SaveSnapshot) {
  let moved = false
  state.workforce.orphanSerials = state.workforce.orphanSerials.filter((serial) => {
    let processing = false
    for (const s of state.stations) {
      if (s.jobs.some((j) => j.serial === serial)) processing = true
      const slot = s.output.slots.find((v) => v.itemId.endsWith(':' + serial))
      if (slot) {
        const bag: Inventory = { capacity: 1, slots: [{ ...slot }] }
        recoverBag(state, bag)
        s.output.slots = s.output.slots.filter((v) => v !== slot)
        moved = true
      }
    }
    return processing
  })
  if (moved) allocate(state)
}

function finish(state: SaveSnapshot, task: Task, worker: Employee) {
  task.state = 'COMPLETED'
  task.resources = []
  worker.taskId = null
  worker.route = null
  worker.state = 'COMPLETING_TASK'
  worker.experience++
  worker.nextAction = state.tick + 1
}

function stationFor(state: SaveSnapshot, kind: StationKind) {
  return state.stations.find((s) => s.kind === kind && s.restaurantId === state.restaurant.id)!
}

function readyCounter(state: SaveSnapshot) {
  const order = currentOrder(state)
  if (!order || order.state !== 'READY' || order.allocation.length !== order.quantity) return undefined
  return state.stations.find((s) => s.kind === 'counter' && !s.disabled && s.restaurantId === state.restaurant.id &&
    order.allocation.every((serial) => units(s.inventory, `baked:${order.recipeId}:${serial}`) > 0))
}
function shelfReady(state: SaveSnapshot) { return !!readyCounter(state) }
function needsPizza(state: SaveSnapshot) {
  const order = currentOrder(state)
  if (!order || !['ACCEPTED', 'IN_PREPARATION', 'COOKING'].includes(order.state) ||
    order.allocation.length >= order.quantity) return false
  return order.allocation.every((serial) => state.stations.some((s) => s.kind === 'counter' &&
    units(s.inventory, `baked:${order.recipeId}:${serial}`) > 0))
}

function generate(state: SaveSnapshot) {
  const order = currentOrder(state)
  if (!order) return
  const type = order.state === 'PENDING' ? 'accept'
    : order.state === 'SERVED' ? 'pay'
      : shelfReady(state) ? 'serve'
        : needsPizza(state) ? 'produce' : null
  if (!type) return
  const preferred = type === 'produce' ? 'chef' : type === 'serve' && order.tableId ? 'waiter' : 'cashier'
  const capability = preferred === 'waiter' && !state.employees.some((e) => e.role === 'waiter') ? 'general' : preferred
  if (!state.employees.some((e) => e.role === capability && e.restaurantId === state.restaurant.id)) return
  const tasks = state.workforce.tasks
  const active = tasks.filter((t) => t.orderId === order.id && t.type === type &&
    ['PENDING', 'RESERVED', 'IN_PROGRESS'].includes(t.state))
  const amount = type === 'produce' ? Math.max(0, order.quantity - order.allocation.length - active.length) : active.length ? 0 : 1
  if (!amount) return
  const store = stationFor(state, 'store'), counter = stationFor(state, 'counter')
  for (let i = 0; i < amount; i++) tasks.push({
      id: state.restaurant.id + '/task/' + ++state.workforce.taskSequence,
      restaurantId: state.restaurant.id, type, capability, state: 'PENDING',
      priority: type === 'pay' ? 4 : type === 'serve' ? 3 : type === 'accept' ? 2 : 1,
      sourceId: type === 'produce' ? store.id : counter.id,
      destinationId: counter.id, orderId: order.id, recipe: order.recipeId,
      quantity: 1, created: state.tick, assigneeId: null, resources: [],
      phase: type === 'produce' ? 'gather' : 'counter', serial: null,
    })
}

function supportValid(state: SaveSnapshot, task: Task) {
  if (task.type === 'restock')
    return !!task.item && owned(state, task.item) < diningConfig.stockThreshold
  const table = state.tables.find((t) => t.id === task.destinationId && t.restaurantId === state.restaurant.id)
  if (!table) return false
  if (task.type === 'clean') return table.state === 'DIRTY'
  if (task.type === 'tablePay')
    return table.state === 'OCCUPIED' && state.customers.some((c) => c.id === table.customerId && c.state === 'DINING_PAY')
  return false
}

function generateSupport(state: SaveSnapshot) {
  const tasks = state.workforce.tasks
  function add(type: 'clean' | 'tablePay' | 'restock', target: string, item?: Task['item']) {
    const role = type === 'clean' ? 'cleaner' : type === 'tablePay' ? 'waiter' : 'inventory'
    const capability = state.employees.some((e) => e.role === role) ? role : 'general'
    if (!state.employees.some((e) => e.role === capability)) return
    const key = target + (item ? '/' + item : '')
    if (tasks.some((t) => t.type === type && t.orderId === key &&
      ['PENDING', 'RESERVED', 'IN_PROGRESS'].includes(t.state))) return
    const store = stationFor(state, 'store')
    tasks.push({
      id: state.restaurant.id + '/task/' + ++state.workforce.taskSequence,
      restaurantId: state.restaurant.id, type, capability, state: 'PENDING',
      priority: type === 'tablePay' ? 4 : type === 'restock' ? 2 : 1,
      sourceId: type === 'restock' ? store.id : target, destinationId: target,
      orderId: key, recipe: 'margherita', quantity: 1, created: state.tick,
      assigneeId: null, resources: [], phase: 'counter', serial: null, ...(item ? { item } : {}),
    })
  }
  for (const table of state.tables) {
    if (table.state === 'DIRTY') add('clean', table.id)
    if (table.state === 'OCCUPIED' && state.customers.some((c) => c.id === table.customerId && c.state === 'DINING_PAY'))
      add('tablePay', table.id)
  }
}

function support(task: Task) {
  return task.type === 'clean' || task.type === 'tablePay' || task.type === 'restock'
}

function reserve(state: SaveSnapshot, task: Task, worker: Employee) {
  if (task.state !== 'PENDING' || worker.taskId || !worker.paid ||
    worker.role !== task.capability || worker.restaurantId !== task.restaurantId) return false
  if (support(task)) {
    if (!supportValid(state, task) || claimed(state, task.destinationId)) return false
    task.resources = [task.destinationId]
    task.assigneeId = worker.id; task.state = 'RESERVED'
    worker.taskId = task.id; worker.route = null
    return true
  }
  const order = currentOrder(state)
  if (!order || order.id !== task.orderId) return false
  const resources = task.type === 'produce' ? [] : [order.id]
  if (task.type === 'produce') {
    if (!needsPizza(state)) return false
    const available = (kind: StationKind) => state.stations.filter((s) => s.kind === kind &&
      s.restaurantId === task.restaurantId && !s.disabled && !claimed(state, s.id) &&
      s.jobs.length < productionCapacity(s) && count(s.output) < outputCapacity(s))
    const prep = available('prep').find((s) => !count(s.inventory))
    const oven = available('oven')[0]
    const counter = available('counter').find((s) => count(s.inventory) < s.inventory.capacity &&
      !claimed(state, shelfClaim(s.id)))
    if (!prep || !oven || !counter) return false
    task.prepId = prep.id; task.ovenId = oven.id; task.counterId = counter.id
    resources.push(prep.id, oven.id, counter.id, shelfClaim(counter.id))

  } else {
    const valid = task.type === 'accept' ? order.state === 'PENDING'
      : task.type === 'pay' ? order.state === 'SERVED' : shelfReady(state)
    if (!valid) return false
    const counter = task.type === 'serve' ? readyCounter(state) :
      state.stations.find((s) => s.kind === 'counter' && !s.disabled && !claimed(state, s.id))
    if (!counter) return false
    task.counterId = counter.id
    resources.push(counter.id)
  }
  if (resources.some((r) => claimed(state, r))) return false
  task.resources = resources
  task.assigneeId = worker.id
  task.state = 'RESERVED'
  worker.taskId = task.id
  worker.route = null
  worker.state = 'SEARCHING_FOR_TASK'
  return true
}

// Agents do not block each other in transit. Exclusive work resources are reserved separately.
function travel(state: SaveSnapshot, worker: Employee, goals: readonly GridPoint[]) {
  const grid = { size: state.restaurant.size, revision: state.gridRevision, blocked: obstacles(state) }
  const p = worker.position, tile = worker.tile
  const centered = p.x === tile.col && p.y === tile.row
  if (centered && goals.some((g) => same(g, tile))) {
    worker.route = null
    return 'arrived'
  }
  if (centered && (!worker.route || worker.route.revision !== grid.revision ||
    !goals.some((g) => same(g, worker.route!.goal)))) {
    const routes = goals.map((g) => findRoute(grid, tile, g)).filter((r) => r !== null)
    routes.sort((a, b) => a.steps.length - b.steps.length || a.goal.col - b.goal.col || a.goal.row - b.goal.row)
    worker.route = routes[0] ?? null
    if (!worker.route) return 'blocked'
  }
  // If a goal changed mid-edge, return to the last tile before replanning.
  const next = worker.route?.steps[0] ?? tile
  if (grid.blocked.some((b) => same(b, next))) return 'blocked'
  const dx = next.col - p.x, dy = next.row - p.y
  const distance = Math.hypot(dx, dy)
  const speed = roles[worker.role].speed * (1 + (worker.level - 1) * 0.15) *
    constructionConfig.automationSpeed[state.construction.automationLevel]! * tickMs / 1000
  if (distance <= speed) {
    p.x = next.col
    p.y = next.row
    if (worker.route?.steps.length) {
      worker.tile = { ...next }
      worker.route.steps.shift()
    }
  } else {
    p.x += dx * speed / distance
    p.y += dy * speed / distance
  }
  return 'moving'
}

function moveItem(from: Inventory, to: Inventory, id: ItemId) {
  const change = transfer(from, to, id)
  if (!change) return false
  from.slots = change.source.slots
  to.slots = change.destination.slots
  return true
}

function doProduce(state: SaveSnapshot, task: Task, worker: Employee, emit: (event: SimulationEvent) => void) {
  const store = stationFor(state, 'store')
  const prep = state.stations.find((s) => s.id === task.prepId)
  const oven = state.stations.find((s) => s.id === task.ovenId)
  const counter = state.stations.find((s) => s.id === task.counterId)
  if (!prep || !oven || !counter) { cancelTask(state, task); return }

  const needs = requirements(recipes[task.recipe])
  const missing = needs.find(([id, n]) => units(prep.inventory, id) + units(worker.inventory, id) < n)
  const bagItem = worker.inventory.slots[0]?.itemId
  if (task.phase === 'gather' && (!missing || count(worker.inventory) >= worker.inventory.capacity))
    task.phase = 'stage'
  if (task.phase === 'stage' && !count(worker.inventory) && missing) task.phase = 'gather'
  const dest = task.phase === 'gather' ? store : task.phase === 'stage' || task.phase === 'base'
    ? prep : task.phase === 'load' || task.phase === 'pizza' ? oven : counter
  const motion = travel(state, worker, dest.access)
  if (motion === 'blocked') { cancelTask(state, task); return }
  if (motion === 'moving') {
    worker.state = count(worker.inventory) ? 'CARRYING_ITEM' : 'MOVING_TO_TARGET'
    return
  }
  if (state.tick < worker.nextAction) return
  let success = false
  let transferEvent: Extract<SimulationEvent, { type: 'itemTransferred' }> | undefined
  if (task.phase === 'stage' && !missing && !count(worker.inventory)) {
    const serial = state.nextPizza
    success = startPrep(state, prep, task.recipe)
    if (success) { task.serial = serial; task.phase = 'base'; worker.state = 'PROCESSING_ITEM' }
  } else if (task.phase === 'gather' && missing) {
    worker.state = 'COLLECTING_ITEM'
    success = moveItem(store.inventory, worker.inventory, missing[0])
    transferEvent = { type: 'itemTransferred', from: store.id, to: worker.id, item: missing[0] }
  } else if (task.phase === 'stage' && bagItem) {
    worker.state = 'DELIVERING_ITEM'
    success = moveItem(worker.inventory, prep.inventory, bagItem)
    transferEvent = { type: 'itemTransferred', from: worker.id, to: prep.id, item: bagItem }
    if (success && needs.every(([id, n]) => units(prep.inventory, id) >= n)) {
      const serial = state.nextPizza
      if (!startPrep(state, prep, task.recipe)) { cancelTask(state, task); return }
      task.serial = serial
      task.phase = 'base'
    }
  } else if (task.phase === 'base' && task.serial !== null) {
    const id: ItemId = `prepared:${task.recipe}:${task.serial}`
    if (!units(prep.output, id)) { worker.state = 'WAITING_FOR_STATION'; return }
    worker.state = 'COLLECTING_ITEM'
    success = moveItem(prep.output, worker.inventory, id)
    transferEvent = { type: 'itemTransferred', from: prep.id, to: worker.id, item: id }
    if (success) task.phase = 'load'
  } else if (task.phase === 'load' && bagItem) {
    worker.state = 'PROCESSING_ITEM'
    success = loadOven(state, oven, bagItem, worker)
    transferEvent = { type: 'itemTransferred', from: worker.id, to: oven.id, item: bagItem }
    if (success) task.phase = 'pizza'
  } else if (task.phase === 'pizza' && task.serial !== null) {
    const id: ItemId = `baked:${task.recipe}:${task.serial}`
    if (!units(oven.output, id)) { worker.state = 'WAITING_FOR_STATION'; return }
    worker.state = 'COLLECTING_ITEM'
    success = moveItem(oven.output, worker.inventory, id)
    transferEvent = { type: 'itemTransferred', from: oven.id, to: worker.id, item: id }
    if (success) task.phase = 'deliver'
  } else if (task.phase === 'deliver' && bagItem) {
    worker.state = 'DELIVERING_ITEM'
    success = moveItem(worker.inventory, counter.inventory, bagItem)
    transferEvent = { type: 'itemTransferred', from: worker.id, to: counter.id, item: bagItem }
    if (success) { allocate(state); finish(state, task, worker) }
  }
  if (!success) { cancelTask(state, task); return }
  worker.nextAction = state.tick + Math.max(1, Math.ceil(roles[worker.role].actionTicks / (1 + (worker.level - 1) * 0.15)))
  allocate(state)
  if (transferEvent) emit(transferEvent)
}

function doCashier(state: SaveSnapshot, task: Task, worker: Employee, emit: (event: SimulationEvent) => void) {
  const assigned = task.counterId ? state.stations.find((s) => s.id === task.counterId) : undefined
  const counter = (task.type === 'serve' ? assigned ?? readyCounter(state) : assigned) ?? stationFor(state, 'counter')
  const order = currentOrder(state)
  const table = order?.tableId && task.type === 'serve'
    ? state.tables.find((t) => t.id === order.tableId) : undefined
  const motion = travel(state, worker, table && task.phase === 'deliver' ? [table.access] : counter.access)
  if (motion === 'blocked') { cancelTask(state, task); return }
  if (motion === 'moving') { worker.state = 'MOVING_TO_TARGET'; return }
  if (state.tick < worker.nextAction) return
  if (counter.disabled || (task.type === 'serve' && !shelfReady(state))) {
    if (!table || task.phase !== 'deliver') { cancelTask(state, task); return }
  }
  if (table && order && task.phase !== 'deliver') {
    let shelf = counter.inventory, bag = worker.inventory
    for (const serial of order.allocation) {
      const id: ItemId = `baked:${order.recipeId}:${serial}`
      const nextShelf = remove(shelf, id), nextBag = add(bag, id)
      if (!nextShelf || !nextBag) { cancelTask(state, task); return }
      shelf = nextShelf; bag = nextBag
    }
    counter.inventory = shelf; worker.inventory = bag
    task.phase = 'deliver'; worker.route = null; worker.state = 'CARRYING_ITEM'
    worker.nextAction = state.tick + roles[worker.role].actionTicks
    allocate(state)
    return
  }
  worker.state = 'PROCESSING_ITEM'
  const action = task.type === 'accept' || task.type === 'serve' || task.type === 'pay' ? task.type : null
  if (!action) { cancelTask(state, task); return }
  const result = counterAction(state, counter, action, task.orderId, undefined, false, worker)
  if (!result.success) { cancelTask(state, task); return }
  finish(state, task, worker)
  allocate(state)
  result.events?.forEach(emit)
}

function doSupport(state: SaveSnapshot, task: Task, worker: Employee, emit: (event: SimulationEvent) => void) {
  const table = state.tables.find((t) => t.id === task.destinationId)
  const store = stationFor(state, 'store')
  const goals = task.type === 'restock' ? store.access : table ? [table.access] : []
  const motion = travel(state, worker, goals)
  if (motion === 'blocked') { cancelTask(state, task); return }
  if (motion === 'moving') { worker.state = 'MOVING_TO_TARGET'; return }
  if (state.tick < worker.nextAction) return
  let result
  if (task.type === 'restock' && task.item) {
    const item = task.item, def = ingredients[item]
    const quantity = Math.min(diningConfig.purchaseQuantity, def.limit - owned(state, item),
      Math.floor((state.restaurant.coins - diningConfig.minimumBalance) / def.cost))
    if (quantity < 1 || store.disabled) { cancelTask(state, task); return }
    result = manage(state, { type: 'buy', item, quantity })
  } else if (task.type === 'clean' || task.type === 'tablePay') {
    result = tableAction(state, task.destinationId, task.type === 'clean' ? 'clean' : 'pay', task.id)
  }
  if (!result?.success) { cancelTask(state, task); return }
  finish(state, task, worker)
  result.events?.forEach(emit)
}

function salaries(state: SaveSnapshot) {
  for (const worker of state.employees) {
    if (worker.restaurantId !== state.restaurant.id || state.tick < worker.nextPay) continue
    const salary = roles[worker.role].salary * worker.level
    const paid = post(state, {
      type: 'expense', relatedId: worker.id, deltaCoins: -salary,
      description: worker.name + ' salary',
    })
    worker.paid = !!paid
    worker.nextPay = state.tick + (paid ? workforce.salaryInterval : workforce.salaryRetry)
    if (!paid && worker.taskId) {
      const task = state.workforce.tasks.find((t) => t.id === worker.taskId)
      if (task) cancelTask(state, task)
    }
  }
}

export function advanceWorkforce(state: SaveSnapshot, emit: (event: SimulationEvent) => void = () => {}) {
  cleanOrphans(state)
  salaries(state)
  const order = currentOrder(state)
  for (const task of state.workforce.tasks) {
    if (!['PENDING', 'RESERVED', 'IN_PROGRESS'].includes(task.state)) continue
    const valid = support(task) ? supportValid(state, task) : order?.id === task.orderId && (task.type === 'produce'
      ? !['PENDING', 'SERVED', 'COMPLETED', 'CANCELLED'].includes(order.state)
      : task.type === 'accept' ? order.state === 'PENDING'
        : task.type === 'pay' ? order.state === 'SERVED' : order.state === 'READY')
    if (!valid) cancelTask(state, task)
  }
  if (state.tick % workforce.decisionInterval === 0) {
    generate(state)
    generateSupport(state)
    const pending = state.workforce.tasks.filter((t) => t.state === 'PENDING')
      .sort((a, b) => (b.priority + (state.tick - b.created) / 200) -
        (a.priority + (state.tick - a.created) / 200) || a.created - b.created || a.id.localeCompare(b.id))
    const workers = [...state.employees].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))
    for (const task of pending)
      for (const worker of workers)
        if (state.tick >= worker.nextAction && reserve(state, task, worker)) break
  }
  for (const worker of state.employees) {
    if (worker.restaurantId !== state.restaurant.id) continue
    const task = state.workforce.tasks.find((t) => t.id === worker.taskId &&
      t.assigneeId === worker.id && ['RESERVED', 'IN_PROGRESS'].includes(t.state))
    if (task && worker.paid) {
      task.state = 'IN_PROGRESS'
      if (support(task)) doSupport(state, task, worker, emit)
      else if (task.type === 'produce') doProduce(state, task, worker, emit)
      else doCashier(state, task, worker, emit)
    } else if (worker.taskId) {
      worker.taskId = null
      worker.route = null
      recoverBag(state, worker.inventory)
    } else if (worker.paid && state.tick >= worker.nextAction) {
      const motion = travel(state, worker, [worker.workArea])
      worker.state = motion === 'moving' ? 'RETURNING_TO_WORK_AREA' : 'IDLE'
    }
  }
  // Keep active tasks and a short history.
  const tasks = state.workforce.tasks
  const done = tasks.filter((t) => t.state === 'COMPLETED' || t.state === 'CANCELLED')
  if (done.length > 40) {
    const removeIds = new Set(done.slice(0, done.length - 40).map((t) => t.id))
    state.workforce.tasks = tasks.filter((t) => !removeIds.has(t.id))
  }
}
