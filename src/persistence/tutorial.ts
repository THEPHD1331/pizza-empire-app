import type { GameView } from '../models'
import { pizzaInfo } from '../simulation/inventory'

export const tutorialSteps = [
  'Move around the kitchen with the joystick or WASD.',
  'Accept a guest order at the counter.',
  'Prepare a pizza at the prep table.',
  'Bake the prepared pizza in the oven.',
  'Serve the pizza at the counter.',
  'Collect payment for your first sale.',
  'Hire a chef in Kitchen → Staff after six paid orders.',
  'Hire a cashier and watch your team complete a sale.',
  'Expand the restaurant with Edit layout → Structural.',
] as const

export function advanceTutorial(step: number, s: GameView): number {
  const paid = s.progression.fulfilledOrders > 0
  const accepted = s.orders.some((o) => !['PENDING','CANCELLED'].includes(o.state))
  const inventories = [s.player.inventory, ...s.employees.map((e) => e.inventory),
    ...s.stations.flatMap((v) => [v.inventory, v.output])]
  const hasStage = (stage: 'prepared' | 'baked') => inventories.some((bag) =>
    bag.slots.some((v) => pizzaInfo(v.itemId)?.stage === stage))
  const prep = s.stations.some((v) => v.kind === 'prep' && v.jobs.length) || hasStage('prepared')
  const baked = s.stations.some((v) => v.kind === 'oven' && v.jobs.length) || hasStage('baked')
  const chef = s.employees.some((e) => e.role === 'chef')
  const cashier = s.employees.some((e) => e.role === 'cashier')
  const automated = s.workforce.tasks.some((t) => t.type === 'pay' && t.state === 'COMPLETED')
  const conditions = [
    Math.hypot(s.player.position.x - 4, s.player.position.y - 4) > 0.5 || paid,
    accepted || paid, prep || baked || paid, baked || paid,
    s.orders.some((o) => o.state === 'SERVED' || o.state === 'COMPLETED') || paid,
    paid, chef, (chef && cashier && automated) || s.construction.expanded, s.construction.expanded,
  ]
  while (step < conditions.length && conditions[step]) step++
  return step
}
