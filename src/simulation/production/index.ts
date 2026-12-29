import type {
  GameView,
  StationKind,
  StationState,
  SaveSnapshot,
  Station,
  ItemId,
  PizzaId,
  Player,
  RecipeId,
} from '../../models'
import { recipes, requirements } from '../../config/recipes'
import { ovenTimeFactors } from '../../config/player'
import { constructionConfig } from '../../config/construction'
import { add, remove, count, units, pizzaInfo } from '../inventory'
import type { SimulationEvent } from '../../events/bus'

type StationView = GameView['stations'][number]
export function stationFor(view: GameView, kind: StationKind) {
  return view.stations.find((s) => s.kind === kind && s.restaurantId === view.restaurant.id)!
}

export function workerCapacity(s: Pick<Station, 'workerCapacity'>) {
  return Math.max(1, s.workerCapacity ?? 2)
}

export function productionCapacity(s: Pick<Station, 'slotLimit' | 'workerCapacity'>) {
  return Math.max(s.slotLimit, workerCapacity(s))
}

export function outputCapacity(s: { readonly output: { readonly capacity: number }; readonly workerCapacity?: number }) {
  return Math.max(s.output.capacity, workerCapacity(s))
}

export function status(s: StationView, tick: number): StationState {
  if (s.disabled) return 'DISABLED'
  if (s.jobs.some((j) => j.due <= tick) && count(s.output) >= outputCapacity(s)) return 'OUTPUT_FULL'
  if (count(s.output)) return 'OUTPUT_READY'
  if (s.jobs.length) return 'PROCESSING'
  if (s.kind === 'prep' && count(s.inventory)) return 'WAITING_FOR_INPUT'
  return 'IDLE'
}
export function missing(view: GameView, includeBag: boolean) {
  const prep = stationFor(view, 'prep')
  return requirements(recipes[view.selectedRecipe]).find(
    ([id, n]) => units(prep.inventory, id) + (includeBag ? units(view.player.inventory, id) : 0) < n,
  )?.[0]
}

export function startPrep(state: SaveSnapshot, s: Station, recipeId: RecipeId = state.selectedRecipe) {
  if (
    recipeId !== 'margherita' ||
    s.kind !== 'prep' ||
    s.disabled ||
    s.jobs.length >= productionCapacity(s) ||
    count(s.output) >= outputCapacity(s) ||
    s.restaurantId !== state.restaurant.id ||
    !state.progression.unlockedRecipes.includes(recipeId)
  )
    return false
  const recipe = recipes[recipeId]
  let next = s.inventory
  for (const [item, n] of requirements(recipe)) {
    const left = remove(next, item, n)
    if (!left) return false
    next = left
  }
  // All ingredients commit together. Jobs hold the identity, never a second copy of stock.
  s.inventory = next
  s.jobs.push({
    recipe: recipe.id,
    serial: state.nextPizza++,
    started: state.tick,
    due: state.tick + Math.ceil(recipe.prepTicks / constructionConfig.automationSpeed[state.construction.automationLevel]!),
  })
  return true
}

export function loadOven(state: SaveSnapshot, s: Station, item: ItemId, actor: Pick<Player, 'inventory'> = state.player) {
  const pizza = pizzaInfo(item)
  if (
    !pizza ||
    pizza.stage !== 'prepared' ||
    s.kind !== 'oven' ||
    s.disabled ||
    s.restaurantId !== state.restaurant.id ||
    s.jobs.length >= productionCapacity(s) ||
    count(s.output) >= outputCapacity(s) ||
    status(s, state.tick) === 'OUTPUT_FULL' ||
    !state.progression.unlockedRecipes.includes(pizza.recipe.id)
  )
    return false
  const bag = remove(actor.inventory, item)
  if (!bag) return false
  const duration = Math.ceil(pizza.recipe.bakeTicks * ovenTimeFactors[s.level]!)
  actor.inventory = bag
  s.jobs.push({
    recipe: pizza.recipe.id,
    serial: pizza.serial,
    started: state.tick,
    due: state.tick + duration,
  })
  return true
}

export function advanceProduction(state: SaveSnapshot, emit: (event: SimulationEvent) => void) {
  for (const s of state.stations) {
    if (s.disabled || s.restaurantId !== state.restaurant.id || (s.kind !== 'oven' && s.kind !== 'prep'))
      continue
    for (const job of [...s.jobs]) {
      if (job.due > state.tick) continue
      const item: PizzaId = `${s.kind === 'prep' ? 'prepared' : 'baked'}:${job.recipe}:${job.serial}`
      const output = add({ ...s.output, capacity: outputCapacity(s) }, item)
      if (!output) break // Keep completed work in its slot until the next free tick.
      s.output = output
      s.jobs.splice(s.jobs.indexOf(job), 1)
      emit({ type: 'productionCompleted', stationId: s.id, item })
    }
  }
}
