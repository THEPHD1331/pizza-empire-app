import { archetypes, service } from '../config/customers'
import { recipes } from '../config/recipes'
import { itemLabel } from '../simulation/inventory'
import { createStore } from 'zustand/vanilla'
import type { GameView } from '../models'
import type { Simulation } from '../simulation/core/simulation'
import { tickMs } from '../simulation/core/clock'
import { objective, prompt, target } from '../simulation/core/interactions'
import { outputCapacity, productionCapacity, stationFor, status } from '../simulation/production'
import { levelOf } from '../simulation/economy/management'
import { upgrades, type UpgradeId } from '../config/player'
import { count } from '../simulation/inventory'
import { roles, workforce, roleUnlocked } from '../config/employees'
import type { Role } from '../models'
import { diningMetrics } from '../simulation/dining'
import { movement } from '../config/player'
import { constructionConfig } from '../config/construction'

function selectHud(view: GameView) {
  const { inventory } = view.player
  return {
    mode: view.mode,
    restaurantName: view.restaurant.name,
    construction: {
      ...constructionConfig, expanded: view.construction.expanded, revision: view.gridRevision,
      size: view.restaurant.size, unlocked: view.progression.fulfilledOrders >= constructionConfig.expansionOrders,
      automationLevel: view.construction.automationLevel,
      zone: view.construction.zone,
      tables: view.tables.filter((t) => view.construction.purchasedTables.includes(t.id))
        .map((t) => ({ id: t.id, tile: { ...t.tile }, state: t.state })),
    },
    performance: diningMetrics(view),
    tables: view.tables.map((t) => ({
      id: t.id, state: t.state, seats: t.seats,
      near: Math.hypot(view.player.position.x - t.access.col, view.player.position.y - t.access.row) <= movement.reach,
      payable: view.customers.some((c) => c.id === t.customerId && c.state === 'DINING_PAY'),
    })),
    reputation: view.service.reputation,
    maxQueue: service.queue.length,
    notice: view.tick < view.service.until ? view.service.notice : '',
    shelf: stationFor(view, 'counter').inventory.slots.map((s) =>
      itemLabel(s.itemId).replace('Baked ', ''),
    ),
    queue: view.customers
      .filter((c) => c.slot !== null)
      .map((c) => {
        const order = view.orders.find((o) => o.id === c.orderId)
        return {
          id: c.id,
          name: archetypes[c.archetype].name,
          status: c.slot
            ? 'In line'
            : c.state === 'WAITING_IN_QUEUE'
              ? 'Approaching'
              : (order?.state ?? 'Arriving'),
          dish: order ? order.quantity + ' × ' + recipes[order.recipeId].name : '',
          price: order?.total,
          patience: Math.max(0, Math.ceil(100 * (1 - (view.tick - c.arrived) / c.patience))),
        }
      }),
    activeOrders: view.orders.filter((o) => !['COMPLETED', 'CANCELLED'].includes(o.state)).map((o) => ({
      id: o.id, dish: recipes[o.recipeId].name, quantity: o.quantity, status: o.state,
      dining: Boolean(o.tableId), total: o.total,
    })),
    tick: view.tick,
    machines: (['prep', 'oven'] as const).map((kind) => {
      const s = stationFor(view, kind)
      return {
        kind,
        status: status(s, view.tick),
        jobs: s.jobs.map((j) => ({ ...j })),
        slots: productionCapacity(s),
        ready: count(s.output),
        capacity: outputCapacity(s),
        inputs: count(s.inventory),
      }
    }),
    recipe: view.selectedRecipe,
    sales: view.progression.fulfilledOrders,
    staff: view.employees.map((e) => ({
      id: e.id, name: e.name, role: e.role, level: e.level, experience: e.experience,
      state: e.state, paid: e.paid, priority: e.priority,
      area: workforce.workAreas.findIndex((a) => a.col === e.workArea.col && a.row === e.workArea.row),
      task: view.workforce.tasks.find((t) => t.id === e.taskId)?.type ?? null,
      items: e.inventory.slots.map((s) => itemLabel(s.itemId) + ' × ' + s.quantity),
    })),
    staffRoles: (Object.keys(roles) as Role[]).filter((id) => id !== 'inventory').map((id) => ({
      id, ...roles[id],
      unlocked: roleUnlocked(id, view.progression.fulfilledOrders, view.employees.some((e) => e.role === 'chef')),
    })),
    employeeSequence: view.workforce.employeeSequence,
    staffLimit: workforce.limit,
    workAreas: workforce.workAreas.map((a) => ({ ...a })),
    maxStaffLevel: workforce.maxLevel,
    experiencePerLevel: workforce.experiencePerLevel,
    salarySeconds: workforce.salaryInterval / 20,
    recovery: view.workforce.recovery.slots.map((s) => ({ ...s, label: itemLabel(s.itemId) })),
    unlocked: [...view.progression.unlockedRecipes],
    upgrades: (Object.keys(upgrades) as UpgradeId[]).map((id) => {
      const level = levelOf(view, id)
      return { id, level, cost: upgrades[id].costs[level] }
    }),
    earned: view.ledger.earned,
    spent: view.ledger.spent,
    receipts: view.ledger.history.map((t) => ({ ...t })).reverse(),
    coins: view.restaurant.coins,
    capacity: inventory.capacity,
    carried: count(inventory),
    seconds: Math.floor((view.tick * tickMs) / 1000),
    action: prompt(view),
    objective: objective(view),
    items: inventory.slots.map((slot) => ({ ...slot })),
    feedback: null as null | { message: string; success: boolean; until: number },
  }
}

export function createHud(simulation: Simulation) {
  const store = createStore(() => simulation.select(selectHud))
  function sync() {
    store.setState(simulation.select(selectHud))
  }
  return {
    read: {
      getState: store.getState,
      getInitialState: store.getInitialState,
      subscribe: store.subscribe,
    },
    connect() {
      sync()
      return simulation.subscribe((event) => {
        if (event.type === 'modeChanged' || event.type === 'productionCompleted') sync()
        else if (event.type === 'feedback')
          store.setState({
            ...simulation.select(selectHud),
            feedback: {
              message: event.message,
              success: event.success,
              until: simulation.select((v) => v.tick) + 32,
            },
          })
      })
    },
    afterFrame() {
      const current = store.getState()
      simulation.select((view) => {
        const seconds = Math.floor((view.tick * tickMs) / 1000)
        if (
          (current.machines.some((s) => s.jobs.length) ||
            view.customers.length ||
            current.queue.length ||
            current.notice || view.employees.length || current.staff.length || view.tables.some((t) => t.state !== 'CLEAN')) &&
          view.tick - current.tick >= 4
        ) {
          const next = selectHud(view)
          if (current.feedback && view.tick < current.feedback.until) next.feedback = current.feedback
          store.setState(next)
        } else if (target(view)?.id !== current.action?.id) sync()
        else if (current.feedback && view.tick >= current.feedback.until)
          store.setState({ feedback: null, seconds })
        else if (seconds !== current.seconds) store.setState({ seconds })
      })
    },
  }
}

export type Hud = ReturnType<typeof selectHud>
