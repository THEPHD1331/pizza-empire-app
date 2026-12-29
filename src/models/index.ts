import type { Archetype } from '../config/customers'
import type { IngredientId } from '../config/ingredients'
import type { DefinitionId, Rotation } from '../config/construction/catalogue'
import type { UpgradeId } from '../config/player'
export type EntityId = string
export type Coins = number
export type GridPoint = { col: number; row: number }
export type WorldPoint = { x: number; y: number }

export interface Restaurant {
  id: EntityId
  name: string
  size: number
  coins: Coins
  plants: GridPoint[]
  entrance: GridPoint
}
interface Owned {
  id: EntityId
  restaurantId: EntityId
}
interface Located extends Owned {
  tile: GridPoint
}
export type RecipeId = 'margherita'
export type PizzaId = `${'prepared' | 'baked'}:${RecipeId}:${number}`
export type ItemId = IngredientId | PizzaId
export interface Inventory {
  capacity: number
  slots: { itemId: ItemId; quantity: number }[]
}
export interface Player extends Owned {
  levels: Record<Exclude<UpgradeId, 'oven'>, number>
  position: WorldPoint
  velocity: WorldPoint
  nextActionTick: number
  inventory: Inventory
}
export type StationKind = 'store' | 'prep' | 'oven' | 'counter'
export interface Station extends Located {
  kind: StationKind
  footprint: GridPoint[]
  access: GridPoint[]
  inventory: Inventory // input buffer, or stock for the ingredient store
  output: Inventory
  level: number
  slotLimit: number
  workerCapacity?: number
  jobs: Job[]
  disabled: boolean
}
export type StationState =
  'IDLE' | 'WAITING_FOR_INPUT' | 'PROCESSING' | 'OUTPUT_READY' | 'OUTPUT_FULL' | 'DISABLED'
export interface Job {
  recipe: RecipeId
  serial: number
  started: number
  due: number
}
export interface Recipe {
  id: RecipeId
  name: string
  ingredients: Partial<Record<IngredientId, number>>
  prepTicks: number
  bakeTicks: number
  price: Coins
  quality: number
  unlockSales: number
  asset: string
  accent: string
}
export type CustomerState =
  | 'ENTERING'
  | 'FINDING_QUEUE'
  | 'WAITING_IN_QUEUE'
  | 'PLACING_ORDER'
  | 'WAITING_FOR_FOOD'
  | 'PAYING'
  | 'LEAVING'
  | 'CANCELLED'
  | 'TO_TABLE' | 'AT_TABLE' | 'EATING' | 'DINING_PAY'
export interface Route {
  revision: number
  goal: GridPoint
  steps: GridPoint[]
}
export interface Customer extends Located {
  tableId?: string
  archetype: Archetype
  speed: number
  patience: number
  arrived: number
  position: WorldPoint
  state: CustomerState
  orderId: string | null
  target: GridPoint
  route: Route | null
  slot: number | null
  satisfaction: number | null
  retryAt: number
}
export type OrderState =
  'PENDING' | 'ACCEPTED' | 'IN_PREPARATION' | 'COOKING' | 'READY' | 'SERVED' | 'COMPLETED' | 'CANCELLED'
export interface Order extends Owned {
  tableId?: string
  customerId: string
  recipeId: RecipeId
  quantity: number
  total: number
  priority: number
  created: number
  allocation: number[]
  delivered: PizzaId[]
  state: OrderState
}
export type Role = 'chef' | 'cashier' | 'inventory' | 'waiter' | 'cleaner' | 'general'
export interface DiningTable extends Owned {
  tile: GridPoint
  access: GridPoint
  seats: number
  state: 'CLEAN' | 'RESERVED' | 'OCCUPIED' | 'DIRTY'
  customerId: string | null
  until: number
}
export type WorkerState = 'IDLE' | 'SEARCHING_FOR_TASK' | 'MOVING_TO_TARGET' | 'COLLECTING_ITEM' | 'CARRYING_ITEM' | 'WAITING_FOR_STATION' | 'PROCESSING_ITEM' | 'DELIVERING_ITEM' | 'COMPLETING_TASK' | 'RETURNING_TO_WORK_AREA'
export interface Employee extends Owned {
  role: Role
  name: string
  level: number
  experience: number
  workArea: GridPoint
  tile: GridPoint
  position: WorldPoint
  inventory: Inventory
  state: WorkerState
  taskId: string | null
  route: Route | null
  nextAction: number
  nextPay: number
  paid: boolean
  priority: number
}
export type TaskState = 'PENDING' | 'RESERVED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'
export interface Task extends Owned {
  type: 'produce' | 'accept' | 'serve' | 'pay' | 'clean' | 'restock' | 'tablePay'
  state: TaskState
  priority: number
  capability: Role
  sourceId: string
  destinationId: string
  orderId: string
  recipe: RecipeId
  quantity: number
  assigneeId: EntityId | null
  created: number
  resources: string[]
  phase: 'gather' | 'stage' | 'base' | 'load' | 'pizza' | 'deliver' | 'counter'
  serial: number | null
  prepId?: string
  ovenId?: string
  counterId?: string
  item?: IngredientId
}
export interface Transaction extends Owned {
  tick: number
  type: 'sale' | 'stock' | 'playerUpgrade' | 'equipmentUpgrade' | 'employeeUpgrade' | 'expense'
  description: string
  relatedId: EntityId
  deltaCoins: Coins
}
export interface Progression {
  fulfilledOrders: number
  unlockedRecipes: RecipeId[]
}
export type Mode = 'ready' | 'running' | 'paused' | 'building'
export interface SaveSnapshot {
  version: 8
  construction: { expanded: boolean; sequence: number; purchasedTables: string[]; automationLevel: number;
    zone: number; palette: number; floorTiles: { tile: GridPoint; palette: number }[]; objects: { id: string; definition: DefinitionId; tile: GridPoint; rotation: Rotation }[] }
  tables: DiningTable[]
  dining: { enabled: boolean; nextDecision: number; abandoned: number; completed: number }
  gridRevision: number
  customers: Customer[]
  orders: Order[]
  service: {
    seed: number
    sequence: number
    nextArrival: number
    reputation: number
    notice: string
    until: number
  }
  selectedRecipe: RecipeId
  nextPizza: number
  ledger: {
    history: Transaction[]
    earned: number
    spent: number
    sequence: number
    paid: Record<string, true>
  }
  tick: number
  mode: Mode
  restaurant: Restaurant
  player: Player
  stations: Station[]
  employees: Employee[]
  workforce: {
    employeeSequence: number
    taskSequence: number
    tasks: Task[]
    recovery: Inventory
    orphanSerials: number[]
  }
  progression: Progression
}
export interface SavePreferences {
  repeat: boolean
  tutorialStep: number
  tutorialHidden: boolean
}
export interface CloudSaveRecord {
  userId: string
  username: string
  schemaVersion: 2
  revision: number
  savedAt: number
  snapshot: SaveSnapshot
  preferences: SavePreferences
}
export interface UserProfile {
  userId: string
  username: string
  email: string
  schemaVersion: 2
  createdAt: number
  updatedAt: number
}
export type ReadonlyTree<T> = T extends object ? { readonly [K in keyof T]: ReadonlyTree<T[K]> } : T
export type GameView = ReadonlyTree<SaveSnapshot>
