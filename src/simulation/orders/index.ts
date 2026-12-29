import type { Customer, GameView, Order, PizzaId, RecipeId, SaveSnapshot, Station } from '../../models'
import { archetypes, service } from '../../config/customers'
import { priceForExpansion, recipes } from '../../config/recipes'
import { isIngredient } from '../../config/ingredients'
import { remove, pizzaInfo, transfer, count } from '../inventory'
import { post } from '../economy/ledger'
import { fail, ok } from '../economy/management'
import { same } from '../pathfinding'
import { diningConfig } from '../../config/dining'

export function createOrder(state: SaveSnapshot, c: Customer, recipeId: RecipeId, quantity = 1) {
  const total = quantity * priceForExpansion(recipeId, state.construction.zone)
  if (
    c.orderId ||
    !Number.isSafeInteger(quantity) ||
    quantity < 1 ||
    !Number.isSafeInteger(total) ||
    c.restaurantId !== state.restaurant.id ||
    !state.progression.unlockedRecipes.includes(recipeId)
  )
    return
  const order: Order = {
    id: c.id + '/order',
    customerId: c.id,
    restaurantId: c.restaurantId,
    recipeId,
    quantity,
    total,
    priority: state.tick,
    created: state.tick,
    allocation: [],
    delivered: [],
    state: 'PENDING',
  }
  c.orderId = order.id
  state.orders.push(order)
  return order
}

export function currentOrder(view: GameView) {
  const c = view.customers.find(
    (c) =>
      c.restaurantId === view.restaurant.id &&
      c.slot === 0 &&
      ['PLACING_ORDER', 'WAITING_FOR_FOOD', 'PAYING'].includes(c.state) &&
      same(c.tile, service.queue[0]!),
  )
  return (
    c &&
    view.orders.find(
      (o) => o.id === c.orderId && o.customerId === c.id && o.restaurantId === c.restaurantId,
    )
  )
}

// Reservations are serial references only. Cancellation frees the claim, never copies the food.
export function allocate(state: SaveSnapshot) {
  const active = currentOrder(state)
  if (!active || ['PENDING', 'SERVED', 'COMPLETED', 'CANCELLED'].includes(active.state)) return
  const order = state.orders.find((o) => o.id === active.id)!
  const candidates = new Map<number, number>()
  const inspect = (bag: Station['inventory'], rank: number) => {
    for (const slot of bag.slots) {
      const pizza = pizzaInfo(slot.itemId)
      if (pizza?.recipe.id === order.recipeId)
        candidates.set(pizza.serial, pizza.stage === 'baked' ? rank : 1)
    }
  }
  inspect(state.player.inventory, 4)
  for (const worker of state.employees)
    if (worker.restaurantId === order.restaurantId) inspect(worker.inventory, 3)
  for (const s of state.stations) {
    if (s.restaurantId !== order.restaurantId) continue
    if (s.kind === 'counter') inspect(s.inventory, 4)
    if (s.kind === 'oven' || s.kind === 'prep') {
      inspect(s.output, 3)
      for (const j of s.jobs)
        if (j.recipe === order.recipeId) candidates.set(j.serial, s.kind === 'oven' ? 2 : 1)
    }
  }
  const picks = [...candidates].sort(([a, x], [b, y]) => y - x || a - b).slice(0, order.quantity)
  order.allocation = picks.map(([serial]) => serial)
  order.state = !picks.length
    ? 'ACCEPTED'
    : picks.length === order.quantity && picks.every(([, rank]) => rank >= 3)
      ? 'READY'
      : picks.some(([, rank]) => rank === 2)
        ? 'COOKING'
        : 'IN_PREPARATION'
}

export function notice(state: SaveSnapshot, message: string) {
  state.service.notice = message
  state.service.until = state.tick + 80
}

export function cancel(state: SaveSnapshot, c: Customer) {
  if (c.slot === null || c.state === 'PAYING' || c.restaurantId !== state.restaurant.id) return
  const order = state.orders.find(
    (o) => o.id === c.orderId && o.customerId === c.id && o.restaurantId === c.restaurantId,
  )
  if (order) {
    order.state = 'CANCELLED'
    order.allocation = []
  }
  if (c.tableId) {
    const table = state.tables.find((t) => t.id === c.tableId && t.customerId === c.id)
    if (table) { table.state = 'CLEAN'; table.customerId = null; table.until = 0 }
    delete c.tableId
  }
  state.dining.abandoned++
  c.slot = null
  c.state = 'CANCELLED'
  c.satisfaction = 0
  state.service.reputation = Math.max(0, state.service.reputation - 1)
  notice(state, archetypes[c.archetype].name + ' left unhappy')
}
export function payable(view: GameView, order: GameView['orders'][number]) {
  const c = view.customers.find((c) => c.id === order.customerId)!
  return order.total + ((c.satisfaction ?? 0) >= service.tipScore ? archetypes[c.archetype].tip : 0)
}
export type CounterAction = 'accept' | 'serve' | 'pay' | 'shelve'

export function counterAction(
  state: SaveSnapshot,
  counter: Station,
  action: CounterAction,
  orderId?: string,
  pizza?: PizzaId,
  selectRecipe = true,
  actor: Pick<import('../../models').Player, 'inventory' | 'id'> = state.player,
) {
  if (counter.kind !== 'counter' || counter.restaurantId !== state.restaurant.id || counter.disabled)
    return fail('Counter unavailable.')
  const { player } = state
  if (action === 'shelve') {
    if (!pizza || pizzaInfo(pizza)?.stage !== 'baked') return fail('Choose a baked pizza.')
    const change = transfer(player.inventory, counter.inventory, pizza)
    if (!change) return fail('Shelf full or pizza unavailable.')
    player.inventory = change.source
    counter.inventory = change.destination
    return ok('Saved for a matching order', {
      type: 'itemTransferred',
      from: player.id,
      to: counter.id,
      item: pizza,
    })
  }
  const front = currentOrder(state)
  if (!front || front.id !== orderId) return fail('This order is no longer at the counter.')
  const order = state.orders.find((o) => o.id === front.id)!
  const c = state.customers.find((c) => c.id === front.customerId)!
  const recipe = recipes[order.recipeId]
  if (!Number.isSafeInteger(order.quantity) || order.quantity < 1) return fail('Invalid quantity.')
  if (action === 'accept' && order.state === 'PENDING' && c.state === 'PLACING_ORDER') {
    if (state.dining.enabled && state.progression.fulfilledOrders >= diningConfig.unlockOrders &&
      state.service.sequence % diningConfig.dineEvery === 0) {
      const table = state.tables.find((t) => t.state === 'CLEAN' && t.seats >= (c.archetype === 'family' ? 4 : 2))
      if (table) {
        table.state = 'RESERVED'
        table.customerId = c.id
        table.until = state.tick + diningConfig.reservationTicks
        c.tableId = table.id
        order.tableId = table.id
      }
    }
    order.state = 'ACCEPTED'
    c.state = 'WAITING_FOR_FOOD'
    if (selectRecipe &&
      !player.inventory.slots.some((s) => isIngredient(s.itemId)) &&
      !state.stations.some((s) => s.kind === 'prep' && count(s.inventory))
    )
      state.selectedRecipe = recipe.id
    allocate(state)
    return ok('Accepted · ' + recipe.name)
  }
  if (action === 'serve' && c.state === 'WAITING_FOR_FOOD') {
    if (order.state !== 'READY' || order.allocation.length !== order.quantity)
      return fail(
        'Need ' + order.quantity + ' × ' + recipe.name + '. Keep other pizzas on the shelf with R.',
      )
    let bag = actor.inventory,
      shelf = counter.inventory
    const delivered: PizzaId[] = []
    const transfers = []
    for (const serial of order.allocation) {
      const item: PizzaId = `baked:${recipe.id}:${serial}`
      const fromBag = remove(bag, item)
      if (fromBag) bag = fromBag
      else {
        const remaining = remove(shelf, item)
        if (!remaining) return fail('Collect the matching pizza from the oven.')
        shelf = remaining
      }
      delivered.push(item)
      transfers.push({
        type: 'itemTransferred' as const,
        from: fromBag ? actor.id : counter.id,
        to: c.id,
        item,
      })
    }
    actor.inventory = bag
    counter.inventory = shelf
    order.delivered = delivered
    order.allocation = []
    order.state = 'SERVED'
    c.state = c.tableId ? 'TO_TABLE' : 'PAYING'
    if (c.tableId) {
      c.slot = null
      const table = state.tables.find((t) => t.id === c.tableId)
      if (table) c.target = { ...table.access }
    }
    const accuracy = delivered.length === order.quantity ? 1 : 0
    const waited = (state.tick - c.arrived) / c.patience
    c.satisfaction = Math.round(40 * accuracy + (15 * recipe.quality) / 3 + 55 * Math.max(0, 1 - waited))
    return ok('Served · Collect payment', ...transfers)
  }
  if (
    action !== 'pay' ||
    c.state !== 'PAYING' ||
    order.state !== 'SERVED' ||
    order.delivered.length !== order.quantity ||
    order.delivered.some((id) => pizzaInfo(id)?.recipe.id !== recipe.id || !id.startsWith('baked:')) ||
    new Set(order.delivered).size !== order.quantity
  )
    return fail('Complete the order first.')
  const amount = payable(state, order)
  const transaction = post(state, {
    type: 'sale',
    relatedId: order.id,
    deltaCoins: amount,
    description:
      recipe.name + ' takeaway' + (amount > order.total ? ' · tip +' + (amount - order.total) : ''),
  })
  if (!transaction) return fail('Payment rejected.')
  order.state = 'COMPLETED'
  c.state = 'LEAVING'
  c.slot = null
  const score = c.satisfaction!
  state.service.reputation = Math.min(
    100,
    Math.max(0, state.service.reputation + (score >= 80 ? 2 : score >= 60 ? 1 : -1)),
  )
  const progress = state.progression
  progress.fulfilledOrders++
  const unlocked = Object.values(recipes).filter(
    (r) => r.unlockSales <= progress.fulfilledOrders && !progress.unlockedRecipes.includes(r.id),
  )
  progress.unlockedRecipes.push(...unlocked.map((r) => r.id))
  notice(state, (score >= 60 ? 'Happy guest' : 'Long wait') + ' · ' + score + '/100')
  return ok(
    'Paid +' +
      amount +
      (unlocked.length ? ' · Unlocked ' + unlocked.map((r) => r.name).join(', ') : ' coins'),
    { type: 'sale', pizza: order.delivered[0]!, transaction: { ...transaction } },
  )
}
