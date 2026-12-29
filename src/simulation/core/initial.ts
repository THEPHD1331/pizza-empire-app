import { service } from '../../config/customers'
import { startingCoins } from '../../config/economy'
import { layout, planters, entrance } from '../../config/equipment'
import { starter } from '../../config/progression'
import type { SaveSnapshot, StationKind, Station } from '../../models'
import { obstacles, walkable } from './movement'
import { valid } from '../inventory'

export function initialState(): SaveSnapshot {
  const restaurantId = 'little-olive'
  const size = 8
  const stations = (Object.keys(layout) as StationKind[]).map((kind): Station => {
    const { tile, footprint, access } = structuredClone(layout[kind])
    return {
      id: restaurantId + '/' + kind,
      restaurantId,
      kind,
      tile,
      footprint,
      access,
      output: { capacity: kind === 'prep' || kind === 'oven' ? 2 : 1, slots: [] },
      level: 0,
      slotLimit: 1,
      workerCapacity: 2,
      jobs: [],
      disabled: false,
      inventory: {
        capacity:
          kind === 'prep'
              ? 6
              : kind === 'counter'
                ? service.shelfSize
                : 1,
        slots: [],
      },
    }
  })
  const state: SaveSnapshot = {
    version: 8,
    construction: { expanded: false, sequence: 0, purchasedTables: [], automationLevel: 0, zone: 0, palette: 0, floorTiles: [], objects: [] },
    tables: [
      { id: restaurantId + '/table/1', restaurantId, tile: { col: 2, row: 7 }, access: { col: 3, row: 7 }, seats: 2, state: 'CLEAN', customerId: null, until: 0 },
      { id: restaurantId + '/table/2', restaurantId, tile: { col: 4, row: 7 }, access: { col: 4, row: 6 }, seats: 4, state: 'CLEAN', customerId: null, until: 0 },
    ],
    dining: { enabled: true, nextDecision: 0, abandoned: 0, completed: 0 },
    gridRevision: 0,
    customers: [],
    orders: [],
    service: {
      seed: service.seed,
      sequence: 0,
      nextArrival: service.firstArrival,
      reputation: 50,
      notice: '',
      until: 0,
    },
    selectedRecipe: starter.recipe,
    nextPizza: 1,
    ledger: { history: [], earned: 0, spent: 0, sequence: 0, paid: {} },
    mode: 'ready',
    tick: 0,
    restaurant: {
      id: restaurantId,
      name: 'Little Olive',
      size,
      coins: startingCoins,
      plants: structuredClone(planters),
      entrance: { ...entrance },
    },
    player: {
      id: 'owner',
      levels: { speed: 0, capacity: 0, interaction: 0 },
      restaurantId,
      position: { x: 4, y: 4 },
      velocity: { x: 0, y: 0 },
      nextActionTick: 0,
      inventory: { capacity: starter.capacity, slots: [] },
    },
    stations,
    employees: [],
    workforce: {
      employeeSequence: 0, taskSequence: 0, tasks: [],
      recovery: { capacity: 1000000, slots: [] }, orphanSerials: [],
    },
    progression: { fulfilledOrders: 0, unlockedRecipes: [starter.recipe] },
  }
  const blocked = obstacles(state)
  const access = [entrance, ...stations.flatMap((s) => s.access)]
  if (
    !Number.isSafeInteger(startingCoins) ||
    startingCoins < 0 ||
    !valid(state.player.inventory) ||
    !stations.every(
      (s) =>
        valid(s.inventory) &&
        s.access.length &&
        s.footprint.some((t) => t.col === s.tile.col && t.row === s.tile.row),
    ) ||
    blocked.some(({ col, row }) => [col, row].some((n) => !Number.isInteger(n) || n < 0 || n >= size)) ||
    new Set(blocked.map((t) => t.col + ',' + t.row)).size !== blocked.length ||
    !walkable(state.player.position, size, blocked) ||
    !access.every((t) => walkable({ x: t.col, y: t.row }, size, blocked))
  )
    throw new Error('Invalid starter configuration')
  return state
}
