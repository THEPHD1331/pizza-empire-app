import { catalogue, geometry, originalKinds, rotatePoint, structure, type DefinitionId, type Rotation } from '../../config/construction/catalogue'
import { layout } from '../../config/equipment'
import { service } from '../../config/customers'
import type { GridPoint, SaveSnapshot, StationKind } from '../../models'
import { obstacles, walkable } from '../core/movement'
import { findRoute, same } from '../pathfinding'
import { post } from '../economy/ledger'
import { fail, ok } from '../economy/management'
import { claimed } from '../workforce/claims'

export type EditorCommand =
  | { type: 'placeObject'; definition: keyof typeof catalogue; tile: GridPoint; rotation: Rotation; revision: number }
  | { type: 'editObject'; id: string; tile: GridPoint; rotation: Rotation; revision: number }
  | { type: 'removeObject'; id: string; revision: number }
  | { type: 'paintFloor'; tile: GridPoint; palette: number; revision: number }
  | { type: 'expandZone'; revision: number }
  | { type: 'customize'; name: string; palette: number; revision: number }

type RecordObject = SaveSnapshot['construction']['objects'][number]
const originalByKind = { store: 'originalStore', prep: 'originalPrep', oven: 'originalOven', counter: 'originalCounter' } as const
function definitionFor(s: SaveSnapshot, id: string): RecordObject | undefined {
  const record = s.construction.objects.find((o) => o.id === id)
  if (record) return record
  const station = s.stations.find((v) => v.id === id && v.restaurantId === s.restaurant.id)
  if (station) return { id, definition: originalByKind[station.kind], tile: station.tile, rotation: 0 }
  const table = s.tables.find((v) => v.id === id && v.restaurantId === s.restaurant.id)
  if (table) return { id, definition: 'table', tile: table.tile, rotation: 0 }
}
function shape(definition: DefinitionId, tile: GridPoint, rotation: Rotation, size: number) {
  if (definition in originalKinds) {
    const kind = originalKinds[definition as keyof typeof originalKinds]
    const base = layout[kind]
    const map = (p: GridPoint) => {
      const r = rotatePoint({ col: p.col - base.tile.col, row: p.row - base.tile.row }, rotation)
      return { col: tile.col + r.col, row: tile.row + r.row }
    }
    return { footprint: base.footprint.map(map), access: base.access.map(map).filter((p) => p.col >= 0 && p.row >= 0 && p.col < size && p.row < size) }
  }
  return geometry(definition as keyof typeof catalogue, tile, rotation)
}
function factory(d: DefinitionId) {
  return d in originalKinds ? originalKinds[d as keyof typeof originalKinds] : catalogue[d as keyof typeof catalogue].factory
}
function validate(s: SaveSnapshot, d: DefinitionId, tile: GridPoint, rotation: Rotation, omit?: string) {
  if (!tile || ![tile.col, tile.row, rotation].every(Number.isInteger) || rotation < 0 || rotation > 3)
    return 'Invalid placement.'
  const size = s.restaurant.size
  const { footprint, access } = shape(d, tile, rotation, size)
  const inside = (p: GridPoint) => p.col >= 0 && p.row >= 0 && p.col < size && p.row < size
  if (!footprint.every(inside)) return 'Outside the restaurant.'
  const station = s.stations.find((v) => v.id === omit)
  const table = s.tables.find((v) => v.id === omit)
  const decor = s.construction.objects.find((v) => v.id === omit && factory(v.definition) === 'decor')
  const removed = station?.footprint ?? (table ? [table.tile] : decor ? shape(decor.definition, decor.tile, decor.rotation, size).footprint : [])
  const blocked = obstacles(s).filter((p) => !removed.some((r) => same(r, p)))
  const protectedTiles = [s.restaurant.entrance, ...service.queue,
    ...s.stations.filter((v) => v.id !== omit).flatMap((v) => v.access),
    ...s.tables.filter((v) => v.id !== omit).map((v) => v.access), ...s.employees.map((v) => v.workArea)]
  if (footprint.some((p) => blocked.some((b) => same(b, p)) || protectedTiles.some((b) => same(b, p))))
    return 'Tile is occupied or reserved for access.'
  const next = [...blocked, ...footprint]
  const available = access.filter((p) => inside(p) && walkable({ x: p.col, y: p.row }, size, next))
  if (factory(d) !== 'decor' && !available.length) return 'No interaction tile is available.'
  const goals = [...protectedTiles, ...(factory(d) === 'decor' ? [] : available)]
  if (goals.some((p) => !findRoute({ size, revision: s.gridRevision + 1, blocked: next }, s.restaurant.entrance, p)))
    return 'Placement blocks a required route.'
  if (!walkable(s.player.position, size, next) ||
    s.employees.some((v) => !walkable(v.position, size, next) || footprint.some((p) => same(p, v.tile))) ||
    s.customers.some((v) => !walkable(v.position, size, next) || footprint.some((p) => same(p, v.tile))))
    return 'Someone is in the way.'
  return null
}
function busy(s: SaveSnapshot, id: string) {
  const station = s.stations.find((v) => v.id === id)
  const table = s.tables.find((v) => v.id === id)
  return !!(station && (station.jobs.length || station.inventory.slots.length || station.output.slots.length || claimed(s, id))) ||
    !!(table && table.state !== 'CLEAN') ||
    s.workforce.tasks.some((t) => ['RESERVED', 'IN_PROGRESS'].includes(t.state) &&
      (t.sourceId === id || t.destinationId === id || t.prepId === id || t.ovenId === id || t.counterId === id))
}
export function editLayout(s: SaveSnapshot, c: EditorCommand) {
  if (s.mode !== 'building' || s.player.restaurantId !== s.restaurant.id || c.revision !== s.gridRevision)
    return fail('Layout changed. Try again.')
  const commit = (message: string) => { s.gridRevision++; return ok(message) }
  if (c.type === 'paintFloor') {
    if (!c.tile || ![c.tile.col, c.tile.row, c.palette].every(Number.isInteger) ||
      c.tile.col < 0 || c.tile.row < 0 || c.tile.col >= s.restaurant.size || c.tile.row >= s.restaurant.size ||
      !structure.palettes[c.palette]) return fail('Invalid floor tile or palette.')
    const old = s.construction.floorTiles.find((v) => same(v.tile, c.tile))
    if ((old?.palette ?? s.construction.palette) === c.palette) return fail('Tile already uses this palette.')
    if (!post(s, { type: 'expense', relatedId: s.restaurant.id, deltaCoins: -structure.floorCost, description: 'Floor tile' }))
      return fail('Not enough coins.')
    s.construction.floorTiles = s.construction.floorTiles.filter((v) => !same(v.tile, c.tile))
    if (c.palette !== s.construction.palette) s.construction.floorTiles.push({ tile: { ...c.tile }, palette: c.palette })
    return commit('Floor tile painted.')
  }
  if (c.type === 'expandZone') {
    const zone = structure.zones[s.construction.zone]
    if (!zone || s.progression.fulfilledOrders < zone.orders) return fail('Expansion is locked.')
    if (!post(s, { type: 'expense', relatedId: s.restaurant.id, deltaCoins: -zone.cost, description: 'Floor expansion' }))
      return fail('Not enough coins.')
    s.restaurant.size = zone.size; s.construction.zone++; s.construction.expanded = true
    return commit('Floor expanded.')
  }
  if (c.type === 'customize') {
    const name = typeof c.name === 'string' ? c.name.trim() : ''
    if (name.length < 1 || name.length > 24 || !Number.isInteger(c.palette) || !structure.palettes[c.palette])
      return fail('Use a name of 1–24 characters and a valid palette.')
    s.restaurant.name = name; s.construction.palette = c.palette
    return commit('Restaurant customized.')
  }
  if (c.type === 'placeObject') {
    if (!Object.hasOwn(catalogue, c.definition)) return fail('Unknown object.')
    const def = catalogue[c.definition]
    if (s.progression.fulfilledOrders < def.unlock) return fail('Object is locked.')
    if (s.construction.objects.length >= 60) return fail('Object limit reached.')
    const error = validate(s, c.definition, c.tile, c.rotation)
    if (error) return fail(error)
    const id = s.restaurant.id + '/object/' + (s.construction.sequence + 1)
    if (!post(s, { type: 'expense', relatedId: id, deltaCoins: -def.cost, description: def.name }))
      return fail('Not enough coins.')
    const g = shape(c.definition, c.tile, c.rotation, s.restaurant.size)
    const access = g.access.filter((p) => p.col >= 0 && p.row >= 0 && p.col < s.restaurant.size && p.row < s.restaurant.size)
    if (def.factory === 'table') {
      const tile = c.tile
      const a = access.find((p) => !obstacles(s).some((b) => same(p, b)) && !!findRoute({ size: s.restaurant.size, revision: s.gridRevision, blocked: [...obstacles(s), ...g.footprint] }, s.restaurant.entrance, p))!
      s.tables.push({ id, restaurantId: s.restaurant.id, tile: { ...tile }, access: { ...a }, seats: def.seats!, state: 'CLEAN', customerId: null, until: 0 })
    } else if (def.factory !== 'decor') {
      const blocked = [...obstacles(s), ...g.footprint]
      const usable = access.filter((p) => !!findRoute({ size: s.restaurant.size, revision: s.gridRevision, blocked }, s.restaurant.entrance, p))
      s.stations.push({ id, restaurantId: s.restaurant.id, kind: def.factory, tile: { ...c.tile },
        footprint: g.footprint, access: usable, inventory: { capacity: def.factory === 'counter' ? 4 : 6, slots: [] },
        output: { capacity: def.factory === 'prep' || def.factory === 'oven' ? 2 : 1, slots: [] }, level: 0, slotLimit: 1,
        workerCapacity: 2, jobs: [], disabled: false })
    }
    s.construction.sequence++
    s.construction.objects.push({ id, definition: c.definition, tile: { ...c.tile }, rotation: c.rotation })
    return commit('Object placed.')
  }
  const object = definitionFor(s, c.id)
  if (!object) return fail('Object not found.')
  if (busy(s, c.id)) return fail('Object is in use. Wait until it is empty.')
  if (c.type === 'removeObject') {
    const kind = factory(object.definition)
    if (object.definition === 'originalStore' || (!s.construction.objects.some((o) => o.id === c.id) && !s.construction.purchasedTables.includes(c.id) && kind === 'table'))
      return fail('This original object cannot be sold.')
    if (['prep', 'oven', 'counter'].includes(kind) && s.stations.filter((v) => v.kind === kind).length <= 1)
      return fail('Keep at least one of each essential station.')
    const resale = object.definition in catalogue ? catalogue[object.definition as keyof typeof catalogue].resale :
      20
    if (!post(s, { type: 'sale', relatedId: c.id, deltaCoins: resale, description: 'Object resale' })) return fail('Resale failed.')
    s.stations = s.stations.filter((v) => v.id !== c.id)
    s.tables = s.tables.filter((v) => v.id !== c.id)
    s.construction.objects = s.construction.objects.filter((v) => v.id !== c.id)
    s.construction.purchasedTables = s.construction.purchasedTables.filter((v) => v !== c.id)
    return commit('Object sold.')
  }
  const error = validate(s, object.definition, c.tile, c.rotation, c.id)
  if (error) return fail(error)
  const g = shape(object.definition, c.tile, c.rotation, s.restaurant.size)
  const blocked = [...obstacles(s).filter((p) => !shape(object.definition, object.tile, object.rotation, s.restaurant.size).footprint.some((r) => same(r, p))), ...g.footprint]
  const usable = g.access.filter((p) => !!findRoute({ size: s.restaurant.size, revision: s.gridRevision, blocked }, s.restaurant.entrance, p))
  const station = s.stations.find((v) => v.id === c.id)
  const table = s.tables.find((v) => v.id === c.id)
  if (station) { station.tile = { ...c.tile }; station.footprint = g.footprint; station.access = usable }
  if (table) {
    if (!usable[0]) return fail('No seating access.')
    table.tile = { ...c.tile }; table.access = { ...usable[0] }
  }
  if (s.construction.objects.some((v) => v.id === c.id))
    s.construction.objects = s.construction.objects.map((v) => v.id === c.id ? { ...v, tile: { ...c.tile }, rotation: c.rotation } : v)
  else s.construction.objects.push({ ...object, tile: { ...c.tile }, rotation: c.rotation })
  return commit('Object moved.')
}
export function editorObjects(s: SaveSnapshot) {
  const ids = new Set([...s.stations.map((v) => v.id), ...s.tables.map((v) => v.id), ...s.construction.objects.map((v) => v.id)])
  return [...ids].map((id) => {
    const o = definitionFor(s, id)!
    return { ...o, tile: { ...o.tile }, ...shape(o.definition, o.tile, o.rotation, s.restaurant.size), factory: factory(o.definition) }
  })
}
