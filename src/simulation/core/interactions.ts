import { ingredients, isIngredient } from '../../config/ingredients'
import { recipes } from '../../config/recipes'
import { movement, upgrades } from '../../config/player'
import { layout } from '../../config/equipment'
import type { GameView, SaveSnapshot, StationKind, ItemId, PizzaId } from '../../models'
import { count, transfer, units, itemLabel, pizzaInfo } from '../inventory'
import { loadOven, missing, outputCapacity, productionCapacity, startPrep, stationFor, status } from '../production'
import { fail, ok, type Outcome } from '../economy/management'
import { currentOrder, payable, counterAction, type CounterAction } from '../orders'
import { claimed, shelfClaim } from '../workforce/claims'

export type Interaction = {
  type: 'interact'
  stationId: string
  action: 'take' | 'put' | 'prepare' | 'collect' | 'bake' | CounterAction | 'inspect'
  orderId?: string
  pizza?: PizzaId
}
export function target(view: GameView) {
  let best: GameView['stations'][number] | undefined
  let distance = movement.reach
  const { x, y } = view.player.position
  for (const s of view.stations) {
    if (s.kind === 'store') continue
    if (s.restaurantId !== view.player.restaurantId) continue
    for (const { col, row } of s.access) {
      const d = Math.hypot(col - x, row - y)
      if (d < distance || (d === distance && (!best || s.id < best.id))) {
        best = s
        distance = d
      }
    }
  }
  return best
}

function carrying(view: GameView) {
  const slots = view.player.inventory.slots
  return {
    raw: slots.find((s) => isIngredient(s.itemId))?.itemId,
    prepared: slots.find((s) => s.itemId.startsWith('prepared:'))?.itemId as PizzaId | undefined,
    baked: slots.find((s) => s.itemId.startsWith('baked:'))?.itemId as PizzaId | undefined,
  }
}

export function prompt(view: GameView) {
  const s = target(view)
  if (!s) return null
  const { id, kind } = s
  const { raw, prepared, baked } = carrying(view)
  const name = kind === 'counter' ? 'Takeaway counter' : layout[kind].name
  let action: Interaction['action'] = 'inspect',
    label = 'Check station'
  let secondary: 'put' | 'take' | 'shelve' | null = null
  let pizza: PizzaId | undefined
  const output = s.output.slots[0]?.itemId
  if (s.disabled) label = 'Disabled'
  else if (kind === 'store') {
    const need = missing(view, true)
    action = 'take'
    label = need ? 'Pick up ' + ingredients[need].name.toLowerCase() : 'Go to prep'
    if (raw) secondary = 'put'
  } else if (kind === 'prep' && !output && s.jobs.length < productionCapacity(s) && count(s.output) < outputCapacity(s)) {
    action = 'prepare'
    label = s.jobs.length ? 'Prepare another pizza' : 'Prepare pizza'
  } else if (
    kind === 'oven' &&
    prepared &&
    s.jobs.length < productionCapacity(s) &&
    status(s, view.tick) !== 'OUTPUT_FULL' &&
    !output
  ) {
    action = 'bake'
    label = 'Bake pizza'
    pizza = prepared
  } else if (output) {
    action = 'collect'
    label = kind === 'oven' ? 'Collect pizza' : 'Collect base'
    pizza = output as PizzaId
  } else if (kind === 'counter') {
    const order = currentOrder(view)
    if (baked) {
      secondary = 'shelve'
      pizza = baked
    }
    if (!order) label = 'Await customer'
    else if (order.state === 'PENDING') {
      action = 'accept'
      label = 'Accept order'
    } else if (order.state === 'SERVED') {
      action = 'pay'
      label = 'Collect +' + payable(view, order)
    } else {
      action = 'serve'
      label = order.state === 'READY' || baked ? 'Serve ' + recipes[order.recipeId].name : 'Check order'
    }
    return { id, kind, name, action, label, secondary, pizza, orderId: order?.id }
  } else if (s.jobs.length) label = kind === 'oven' ? 'Baking...' : 'Preparing...'
  else if (kind === 'prep' && count(s.inventory)) {
    action = 'take'
    label = 'Take back'
  } else if (kind === 'oven') label = 'Check oven'
  if (!s.disabled && kind === 'prep' && count(s.inventory) && action !== 'take') secondary = 'take'
  return { id, kind, name, action, label, secondary, pizza, orderId: undefined }
}

export function goal(view: GameView): StationKind {
  const bag = carrying(view)
  const order = currentOrder(view)
  if (order?.state === 'PENDING' || order?.state === 'SERVED' || bag.baked) return 'counter'
  if (bag.prepared || count(stationFor(view, 'oven').output) || stationFor(view, 'oven').jobs.length) return 'oven'
  return 'prep'
}

export function objective(view: GameView) {
  const destination = goal(view)
  const order = currentOrder(view)
  if (destination === 'counter') {
    if (order?.state === 'PENDING') return 'Accept the order at the counter'
    if (order?.state === 'SERVED') return 'Collect payment at the counter'
    return order?.state === 'READY' ? 'Serve pizza' : 'Shelf spare pizzas with R'
  }
  if (destination === 'oven') {
    const oven = stationFor(view, 'oven')
    if (count(oven.output)) return 'Collect the baked pizza'
    return carrying(view).prepared ? 'Bake at the brick oven' : 'Wait for the oven'
  }
  const prep = stationFor(view, 'prep')
  if (count(prep.output)) return 'Collect the prepared pizza'
  return prep.jobs.length ? 'Wait for the prep table' : 'Prepare a pizza at the prep table'
}
export function interact(state: SaveSnapshot, c: Interaction): Outcome {
  const p = prompt(state)
  if (
    state.mode !== 'running' ||
    !p ||
    p.id !== c.stationId ||
    state.player.restaurantId !== state.restaurant.id
  )
    return fail('Move to a marked tile beside a station.')
  const station = state.stations.find((s) => s.id === p.id)!
  const { player } = state
  if (claimed(state, station.id) ||
    (c.action === 'shelve' && claimed(state, shelfClaim(station.id))) ||
    (c.orderId && claimed(state, c.orderId)))
    return fail('A worker is using this resource.')
  if (station.disabled) return fail('Station disabled.')
  if (state.tick < player.nextActionTick) return fail('Wait a moment before the next action.')
  if (c.action === 'inspect') {
    if (station.jobs.length) return fail('Still working. Wait for collection.')
    return fail(
      station.kind === 'oven'
        ? 'Bring a prepared base.'
        : station.kind === 'counter'
          ? 'Wait for a customer to order.'
          : 'Bring ingredients from the store.',
    )
  }
  if (c.action !== p.action && (!p.secondary || c.action !== p.secondary))
    return fail('Action unavailable.')
  if ((c.action === 'bake' || c.action === 'collect') && (!c.pizza || c.pizza !== p.pizza))
    return fail('That pizza is no longer available.')
  const cooldown = upgrades.interaction.values[player.levels.interaction]!
  if (c.action === 'prepare' && station.kind === 'prep') {
    if (!startPrep(state, station)) return fail('Prep table is busy.')
    player.nextActionTick = state.tick + cooldown
    return ok('Preparing pizza')
  }
  if (c.action === 'accept' || c.action === 'serve' || c.action === 'pay' || c.action === 'shelve') {
    if (c.action === 'shelve' && c.pizza !== p.pizza) return fail('Pizza unavailable.')
    const result = counterAction(state, station, c.action, c.orderId, c.pizza)
    if (result.success) player.nextActionTick = state.tick + cooldown
    return result
  }
  if (c.action === 'bake' && c.pizza) {
    if (!loadOven(state, station, c.pizza)) return fail('Oven is full or needs a prepared base.')
    player.nextActionTick = state.tick + cooldown
    return ok('Baking ' + pizzaInfo(c.pizza)!.recipe.name, {
      type: 'itemTransferred',
      from: player.id,
      to: station.id,
      item: c.pizza,
    })
  }
  const incoming = c.action === 'put'
  const output = c.action === 'collect'
  const stock = output ? station.output : station.inventory
  let item: ItemId | undefined
  if (incoming) item = carrying(state).raw
  else if (station.kind === 'store') item = missing(state, true)
  else item = stock.slots[0]?.itemId
  if (!incoming && count(player.inventory) >= player.inventory.capacity)
    return fail('Bag full. Drop ingredients at prep.')
  if (!item) return fail('Recipe supplies collected. Go to prep.')
  if (incoming && station.kind === 'prep') {
    const needed = isIngredient(item) ? (recipes[state.selectedRecipe].ingredients[item] ?? 0) : 0
    if (units(stock, item) >= needed) return fail('Wrong ingredient for this recipe.')
  }
  if (output && station.kind === 'prep' && count(player.inventory) === player.inventory.capacity - 1) {
    const oven = stationFor(state, 'oven')
    if (count(oven.output) || oven.jobs.length) return fail('Leave room for the pizza at the oven.')
  }
  if (station.kind === 'store' && !incoming && !units(stock, item))
    return fail('Out of ' + itemLabel(item) + '. Open Stock.')
  const change = incoming
    ? transfer(player.inventory, stock, item)
    : transfer(stock, player.inventory, item)
  if (!change) return fail('No free storage or item unavailable.')
  player.inventory = incoming ? change.source : change.destination
  if (output) station.output = change.source
  else station.inventory = incoming ? change.destination : change.source
  const started = incoming && station.kind === 'prep' && startPrep(state, station)
  player.nextActionTick = state.tick + cooldown
  return ok(
    started
      ? 'Preparing ' + recipes[state.selectedRecipe].name
      : (incoming ? 'Delivered ' : 'Collected ') + itemLabel(item),
    {
      type: 'itemTransferred',
      from: incoming ? player.id : station.id,
      to: incoming ? station.id : player.id,
      item,
    },
  )
}
