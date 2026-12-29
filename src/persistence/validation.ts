import type { SaveSnapshot } from '../models'
import { catalogue, originalKinds, structure } from '../config/construction/catalogue'
import { ingredients, isIngredient } from '../config/ingredients'
import { upgrades } from '../config/player'
import { pizzaInfo, valid } from '../simulation/inventory'
import { obstacles, walkable } from '../simulation/core/movement'
import { findRoute } from '../simulation/pathfinding'

type Check = (v: unknown) => boolean
const text: Check = (v) => typeof v === 'string' && v.length > 0 && v.length <= 512
const integer: Check = (v) => Number.isSafeInteger(v) && (v as number) >= 0
const finite: Check = (v) => typeof v === 'number' && Number.isFinite(v)
const bool: Check = (v) => typeof v === 'boolean'
const literal = (...values: (string | number | boolean | null)[]): Check => (v) => values.includes(v as never)
const list = (check: Check, max = 10000): Check => (v) => Array.isArray(v) && v.length <= max && v.every(check)
const optional = (check: Check): Check => (v) => v === undefined || check(v)
const nullable = (check: Check): Check => (v) => v === null || check(v)
const object = (fields: Record<string, Check>): Check => (v) => !!v && typeof v === 'object' && !Array.isArray(v) &&
  Object.entries(fields).every(([k, check]) => check((v as Record<string, unknown>)[k]))
const record = (check: Check): Check => (v) => !!v && typeof v === 'object' && !Array.isArray(v) &&
  Object.entries(v).every(([k, value]) => k.length < 600 && check(value))
const tile = object({ col: integer, row: integer })
const point = object({ x: finite, y: finite })
const item: Check = (v) => typeof v === 'string' && (isIngredient(v) || !!pizzaInfo(v))
const inventory: Check = (v) => object({ capacity: integer, slots: list(object({ itemId: item, quantity: integer })) })(v) &&
  valid(v as SaveSnapshot['player']['inventory'])
const route = nullable(object({ revision: integer, goal: tile, steps: list(tile) }))
const role = literal('chef','cashier','inventory','waiter','cleaner','general')
const kind = literal('store','prep','oven','counter')
const recipe = literal('margherita')
const owned = { id: text, restaurantId: text }
const definition: Check = (v) => typeof v === 'string' && (Object.hasOwn(catalogue, v) || Object.hasOwn(originalKinds, v))
const shape = object({
  version: literal(8), mode: literal('ready','running','paused','building'), tick: integer, gridRevision: integer,
  restaurant: object({ id: text, name: text, size: literal(8,10,12), coins: integer, plants: list(tile), entrance: tile }),
  player: object({ ...owned, levels: object({ speed: integer, capacity: integer, interaction: integer }),
    position: point, velocity: point, nextActionTick: integer, inventory }),
  construction: object({ expanded: bool, sequence: integer, purchasedTables: list(text), automationLevel: integer,
    zone: integer, palette: integer, floorTiles: list(object({ tile, palette: integer })),
    objects: list(object({ id: text, definition, tile, rotation: literal(0,1,2,3) }), 100) }),
  stations: list(object({ ...owned, tile, kind, footprint: list(tile, 100), access: list(tile, 100),
    inventory, output: inventory, level: integer, slotLimit: integer, workerCapacity: optional(integer), disabled: bool,
    jobs: list(object({ recipe, serial: integer, started: integer, due: integer })) }), 100),
  tables: list(object({ ...owned, tile, access: tile, seats: integer,
    state: literal('CLEAN','RESERVED','OCCUPIED','DIRTY'), customerId: nullable(text), until: integer }), 100),
  customers: list(object({ ...owned, tile, tableId: optional(text), archetype: literal('regular','office','family','premium','critic'),
    speed: finite, patience: integer, arrived: integer, position: point, target: tile, route, slot: nullable(integer),
    satisfaction: nullable(finite), retryAt: integer, orderId: nullable(text),
    state: literal('ENTERING','FINDING_QUEUE','WAITING_IN_QUEUE','PLACING_ORDER','WAITING_FOR_FOOD','PAYING',
      'LEAVING','CANCELLED','TO_TABLE','AT_TABLE','EATING','DINING_PAY') })),
  orders: list(object({ ...owned, tableId: optional(text), customerId: text, recipeId: recipe, quantity: integer,
    total: integer, priority: integer, created: integer, allocation: list(integer), delivered: list(item),
    state: literal('PENDING','ACCEPTED','IN_PREPARATION','COOKING','READY','SERVED','COMPLETED','CANCELLED') })),
  employees: list(object({ ...owned, role, name: text, level: integer, experience: integer, workArea: tile, tile,
    position: point, inventory, state: literal('IDLE','SEARCHING_FOR_TASK','MOVING_TO_TARGET','COLLECTING_ITEM',
      'CARRYING_ITEM','WAITING_FOR_STATION','PROCESSING_ITEM','DELIVERING_ITEM','COMPLETING_TASK','RETURNING_TO_WORK_AREA'),
    taskId: nullable(text), route, nextAction: integer, nextPay: integer, paid: bool, priority: integer }), 20),
  workforce: object({ employeeSequence: integer, taskSequence: integer, recovery: inventory, orphanSerials: list(integer),
    tasks: list(object({ ...owned, type: literal('produce','accept','serve','pay','clean','restock','tablePay'),
      state: literal('PENDING','RESERVED','IN_PROGRESS','COMPLETED','CANCELLED'), priority: integer, capability: role,
      sourceId: text, destinationId: text, orderId: text, recipe, quantity: integer, created: integer,
      assigneeId: nullable(text), resources: list(text), phase: literal('gather','stage','base','load','pizza','deliver','counter'),
      serial: nullable(integer), prepId: optional(text), ovenId: optional(text), counterId: optional(text),
      item: optional((v) => typeof v === 'string' && Object.hasOwn(ingredients, v)) })) }),
  dining: object({ enabled: bool, nextDecision: integer, abandoned: integer, completed: integer }),
  service: object({ seed: integer, sequence: integer, nextArrival: integer, reputation: integer,
    notice: (v) => typeof v === 'string' && v.length <= 512, until: integer }),
  selectedRecipe: recipe, nextPizza: integer,
  ledger: object({ history: list(object({ ...owned, tick: integer, type: literal('sale','stock','playerUpgrade','equipmentUpgrade','employeeUpgrade','expense'),
    description: text, relatedId: text, deltaCoins: (v) => Number.isSafeInteger(v) }), 100),
    earned: integer, spent: integer, sequence: integer, paid: record(literal(true)) }),
  progression: object({ fulfilledOrders: integer, unlockedRecipes: list(recipe) }),
})

export function validateSnapshot(raw: unknown): raw is SaveSnapshot {
  try {
    if (!shape(raw)) return false
    const s = raw as SaveSnapshot, n = s.restaurant.size, id = s.restaurant.id
    const inside = (p: { col: number; row: number }) => p.col < n && p.row < n
    const all = [...s.stations, ...s.tables, ...s.customers, ...s.orders, ...s.employees, ...s.workforce.tasks]
    if (s.player.restaurantId !== id || all.some((v) => v.restaurantId !== id) ||
      new Set(all.map((v) => v.id)).size !== all.length ||
      s.construction.palette >= structure.palettes.length || s.construction.zone > structure.zones.length ||
      n !== (s.construction.zone === 0 ? 8 : structure.zones[s.construction.zone - 1]?.size) ||
      s.construction.expanded !== (s.construction.zone > 0) ||
      new Set(s.construction.objects.map((v) => v.id)).size !== s.construction.objects.length ||
      s.construction.automationLevel > 3 || s.service.reputation > 100 || s.nextPizza < 1 ||
      s.player.levels.speed >= upgrades.speed.values.length || s.player.levels.capacity >= upgrades.capacity.values.length ||
      s.player.levels.interaction >= upgrades.interaction.values.length) return false
    const tiles = [s.restaurant.entrance, ...s.restaurant.plants, ...s.construction.floorTiles.map((v) => v.tile),
      ...s.construction.objects.map((v) => v.tile), ...s.stations.flatMap((v) => [v.tile,...v.footprint,...v.access]),
      ...s.tables.flatMap((v) => [v.tile,v.access]), ...s.employees.flatMap((v) => [v.tile,v.workArea]),
      ...s.customers.flatMap((v) => [v.tile,v.target])]
    if (tiles.some((p) => !inside(p)) || s.construction.floorTiles.some((v) => v.palette >= structure.palettes.length) ||
      s.stations.some((v) => !v.access.length || !v.footprint.length || v.level >= upgrades.oven.values.length ||
        v.slotLimit < 1 || v.jobs.some((j) => j.serial < 1 || j.due < j.started))) return false
    const blocked = obstacles(s)
    if (new Set(blocked.map((p) => p.col + ',' + p.row)).size !== blocked.length ||
      Object.keys(s.ledger.paid).some((key) => !key.startsWith('payment/'))) return false
    for (const agent of [...s.employees, ...s.customers]) {
      if (!agent.route) continue
      if (!inside(agent.route.goal) || agent.route.revision > s.gridRevision) return false
      let previous = agent.tile
      for (const step of agent.route.steps) {
        if (!inside(step) || Math.abs(step.col - previous.col) + Math.abs(step.row - previous.row) !== 1) return false
        previous = step
      }
    }
    const serials = new Set<number>()
    const addSerial = (serial: number) => {
      if (serial < 1 || serial >= s.nextPizza || serials.has(serial)) return false
      serials.add(serial); return true
    }
    const bags = [s.player.inventory, s.workforce.recovery, ...s.employees.map((v) => v.inventory),
      ...s.stations.flatMap((v) => [v.inventory, v.output])]
    for (const bag of bags) for (const slot of bag.slots) {
      const pizza = pizzaInfo(slot.itemId)
      if (pizza && !addSerial(pizza.serial)) return false
    }
    for (const station of s.stations) for (const job of station.jobs)
      if (!addSerial(job.serial)) return false
    if (s.orders.some((o) => o.allocation.some((serial) => !serials.has(serial)) ||
      o.delivered.some((item) => !pizzaInfo(item) || pizzaInfo(item)!.serial >= s.nextPizza))) return false
    const positions = [s.player.position, ...s.employees.map((v) => v.position), ...s.customers.map((v) => v.position)]
    if (positions.some((p) => !walkable(p, n, blocked))) return false
    const grid = { size: n, revision: s.gridRevision, blocked }
    if ([...s.stations.flatMap((v) => v.access), ...s.tables.map((v) => v.access)]
      .some((p) => !findRoute(grid, s.restaurant.entrance, p))) return false
    const customers = new Set(s.customers.map((v) => v.id)), orders = new Set(s.orders.map((v) => v.id))
    const workers = new Map(s.employees.map((v) => [v.id,v]))
    const tasks = new Map(s.workforce.tasks.map((v) => [v.id,v]))
    const tables = new Set(s.tables.map((v) => v.id)), stations = new Set(s.stations.map((v) => v.id))
    if (s.orders.some((v) => !customers.has(v.customerId) || (v.tableId && !tables.has(v.tableId))) ||
      s.customers.some((v) => (v.orderId && !orders.has(v.orderId)) || (v.tableId && !tables.has(v.tableId))) ||
      s.tables.some((v) => v.customerId && !customers.has(v.customerId)) ||
      s.employees.some((v) => v.level < 1 || (v.taskId && !tasks.has(v.taskId))) ||
      s.construction.objects.some((v) => !stations.has(v.id) && !tables.has(v.id) &&
        !(v.definition in catalogue && catalogue[v.definition as keyof typeof catalogue].factory === 'decor'))) return false
    for (const t of s.workforce.tasks) {
      if (t.state !== 'RESERVED' && t.state !== 'IN_PROGRESS') continue
      if (!t.assigneeId || workers.get(t.assigneeId)?.taskId !== t.id ||
        (t.prepId && !stations.has(t.prepId)) || (t.ovenId && !stations.has(t.ovenId)) ||
        (t.counterId && !stations.has(t.counterId))) return false
    }
    return true
  } catch { return false }
}


