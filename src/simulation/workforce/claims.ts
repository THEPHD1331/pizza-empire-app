import type { GameView } from '../../models'

export function claimed(view: GameView, resource: string, except?: string) {
  const active = view.workforce.tasks.filter((t) =>
    t.id !== except && (t.state === 'RESERVED' || t.state === 'IN_PROGRESS') &&
    t.resources.includes(resource))
  const station = view.stations.find((s) => s.id === resource)
  const shelf = resource.endsWith('/shelf-space')
    ? view.stations.find((s) => s.id === resource.slice(0, -'/shelf-space'.length))
    : undefined
  const capacity = station?.workerCapacity ?? (shelf ? Math.max(0, shelf.inventory.capacity -
    shelf.inventory.slots.reduce((total, slot) => total + slot.quantity, 0)) : 1)
  return active.length >= Math.max(1, capacity)
}

export const shelfClaim = (counterId: string) => counterId + '/shelf-space'
