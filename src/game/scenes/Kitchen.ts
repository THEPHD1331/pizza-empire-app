import { catalogue, geometry, type PlaceableId } from '../../config/construction/catalogue'
import { drawBuiltObject } from '../rendering/construction'
import { drawGuest } from '../rendering/guest'
import Phaser from 'phaser'
import type { Bridge } from '../rendering/bridge'
import { paint, ink, plant, type Context } from '../rendering/paint'
import { drawRoom } from '../rendering/room'
import { drawGarden } from '../rendering/garden'
import { drawChef } from '../rendering/chef'
import { recipes } from '../../config/recipes'
import { pizzaInfo } from '../../simulation/inventory'
import { furniture, tray, pie } from '../rendering/props'
import { framing, follow, project, inFront, type Camera } from '../camera/projection'
import { movement } from '../../config/player'
import type { GridPoint, GameView, ItemId } from '../../models'

type Picture = Phaser.GameObjects.Image
type Station = GameView['stations'][number]
type Prop = { image: Picture; tile: GridPoint; footprint: readonly GridPoint[]; station?: Station; custom?: boolean }
type Frame = ReturnType<Bridge['advance']>

export class Kitchen extends Phaser.Scene {
  private view!: Camera
  private room!: Picture
  private chef!: Picture
  private shadow!: Picture
  private marker!: Picture
  private cargo!: Picture
  private effects!: Phaser.GameObjects.Graphics
  private people = new Map<string, { body: Picture; shadow: Picture }>()
  private staff = new Map<string, { body: Picture; shadow: Picture; cargo: Picture; texture: string; contents: string }>()
  private dishes = new Map<string, Picture>()
  private tables = new Map<string, Picture>()
  private chairs = new Set<string>()
  private roomSize = 8
  private layoutRevision = -1
  private palette = 0
  private lastItems?: Frame['items']
  private readonly props: Prop[] = []
  private readonly masks = new Map<string, { texture: Phaser.Textures.CanvasTexture; last: string }>()
  private readonly marks: { image: Picture; tile: GridPoint; station: Station }[] = []
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  constructor(private readonly bridge: Bridge) {
    super('kitchen')
  }

  private texture(key: string, w: number, h: number, draw: (c: Context) => void) {
    const texture = this.textures.createCanvas(key, w, h)!
    draw(texture.context)
    texture.refresh()
  }
  create() {
    const { room } = this.bridge
    this.texture('garden', 1, 1, () => {})
    const garden = this.add.image(0, 0, 'garden').setOrigin(0).setDepth(-10)
    this.texture('room', 1600, 1120, (c) => {
      c.save()
      c.translate(800, 280)
      drawRoom(c, room)
      c.restore()
    })
    this.room = this.add
      .image(0, 0, 'room')
      .setOrigin(0.5, 280 / 1120)
      .setDepth(-9)
    this.texture('access', 220, 112, (c) => {
      c.scale(2, 2)
      paint(c).path([5, 28, 55, 3, 105, 28, 55, 53], '#63c9539e', '#fffbc1', 3)
    })
    const textureKinds = new Set<string>()
    for (const station of room.stations) {
      if (textureKinds.has(station.kind)) continue
      textureKinds.add(station.kind)
      for (const active of [true, false]) {
        this.texture(station.kind + (active ? '-active' : ''), 660, 720, (c) => {
          c.scale(2, 2)
          c.translate(165, 265)
          furniture(c, station.kind, active)
        })
      }
      const image = this.add.image(0, 0, station.kind).setOrigin(0.5, 265 / 360)
      this.props.push({ image, station, tile: station.tile, footprint: station.footprint })
      for (const tile of station.access) {
        this.marks.push({ image: this.add.image(0, 0, 'access').setDepth(-8), tile, station })
      }
    }
    this.texture('plant', 240, 250, (c) => {
      c.scale(2, 2)
      c.translate(60, 105)
      plant(c, 0.95)
    })
    for (const state of ['CLEAN', 'RESERVED', 'OCCUPIED', 'DIRTY']) {
      this.texture('table-' + state, 340, 280, (c) => {
        c.scale(2, 2)
        c.translate(85, 105)
        const { at, box, oval } = paint(c)
        for (const [x, y] of [[-42, -7], [42, -7], [0, 26]]) {
          at(x!, y!, () => box(29, 24, 23, '#e99b51', '#b35c34', '#8e472d'))
        }
        at(0, 0, () => box(85, 66, 43, '#ffdc94', '#c97840', '#a85a36'))
        oval(0, -44, 19, 8, '#fff4d8', ink, 2)
        if (state === 'DIRTY') {
          oval(8, -45, 6, 3, '#b46536')
          oval(-12, -43, 3, 2, '#ce6233')
        }
      })
    }
    for (const state of ['CLEAN', 'RESERVED', 'OCCUPIED', 'DIRTY']) {
      this.texture('chair-' + state, 340, 280, (c) => {
        c.scale(2, 2); c.translate(85, 105)
        const { at, box, oval } = paint(c)
        at(-22, 7, () => box(32, 30, 25, '#ffd18a', '#b96a38', '#8e4930'))
        at(22, -7, () => box(32, 30, 25, '#ffd18a', '#b96a38', '#8e4930'))
        if (state === 'DIRTY') oval(15, -27, 7, 3, '#b46536')
      })
    }
    for (const table of room.tables)
      this.tables.set(table.id, this.add.image(0, 0, 'table-' + table.state).setOrigin(0.5, 105 / 140))
    for (const tile of room.restaurant.plants)
      this.props.push({
        tile,
        footprint: [tile],
        image: this.add.image(0, 0, 'plant').setOrigin(0.5, 105 / 125),
      })
    for (const step of [-1, 0, 1])
      for (const carrying of [false, true]) {
        this.texture('owner' + step + carrying, 180, 260, (c) => {
          c.scale(2, 2)
          c.translate(45, 119)
          drawChef(c, step, carrying)
        })
        for (const role of ['chef', 'cashier', 'inventory', 'waiter', 'cleaner', 'general'] as const)
          this.texture(role + step + carrying, 180, 260, (c) => {
            c.scale(2, 2)
            c.translate(45, 119)
            drawChef(c, step, carrying, role)
          })
      }
    this.chef = this.add
      .image(0, 0, 'owner0false')
      .setOrigin(0.5, 119 / 130)
      .setDepth(0)
    this.texture('shadow', 160, 64, (c) => paint(c).oval(80, 32, 67, 24, '#793c2555'))
    this.shadow = this.add.image(0, 0, 'shadow').setDepth(-7)
    this.texture('tray', 160, 100, () => {})
    this.cargo = this.add.image(0, 0, 'tray').setDepth(0.1)
    this.texture('pointer', 100, 72, (c) => {
      c.scale(2, 2)
      const { path, line } = paint(c)
      path([7, 6, 43, 6, 25, 29], '#ffbf23', ink, 4)
      line([14, 11, 34, 11], '#fff88b', 3)
    })
    this.marker = this.add.image(0, 0, 'pointer').setOrigin(0.5, 1).setDepth(10)
    this.effects = this.add.graphics().setDepth(5)
    for (const recipe of Object.values(recipes)) {
      for (const stage of ['prepared', 'baked']) {
        this.texture(stage + recipe.id, 144, 96, (c) => {
          c.scale(2, 2)
          c.translate(36, 24)
          pie(c, recipe, stage === 'baked')
        })
      }
    }
    for (const s of room.stations) {
      if (s.kind === 'prep' || s.kind === 'oven')
        this.dishes.set(s.id, this.add.image(0, 0, 'preparedmargherita').setVisible(false))
    }
    const resize = () => {
      const { width: w, height: h } = this.scale.gameSize
      const texture = garden.texture as Phaser.Textures.CanvasTexture
      texture.setSize(w, h)
      drawGarden(texture.context, w, h)
      texture.refresh()
      garden.setSizeToFrame()
      const frame = this.bridge.advance(0)
      this.view = framing(w, h, frame.position, frame.zoom, frame.size)
    }
    resize()
    this.scale.on('resize', resize)
    this.events.once('shutdown', () => this.scale.off('resize', resize))
    this.game.canvas.dataset.ready = 'true'
  }

  private place(image: Picture, tile: GridPoint) {
    const { x, y } = project({ x: tile.col, y: tile.row }, this.view)
    image.setPosition(x, y).setScale(this.view.scale / 2)
  }

  private paintTray(items: Frame['items']) {
    if (this.lastItems === items) return
    this.lastItems = items
    const texture = this.cargo.texture as Phaser.Textures.CanvasTexture
    const c = texture.context
    c.clearRect(0, 0, 160, 100)
    c.save()
    c.scale(2, 2)
    c.translate(40, 32)
    tray(
      c,
      items.flatMap((s) => Array<ItemId>(s.quantity).fill(s.itemId)),
    )
    c.restore()
    texture.refresh()
  }

  // Keep furniture opaque except for a soft window over an occluded chef.
  // Only repaint when the relative position or station highlight changes.
  private stationKey(station: Station, active: boolean, front: boolean, dx: number, dy: number) {
    const key = station.kind + (active ? '-active' : '')
    if (front || Math.abs(dx) > 180 || dy < -165 || dy > 135) return key
    const source = this.textures.get(key) as Phaser.Textures.CanvasTexture
    let mask = this.masks.get(station.id)
    if (!mask) {
      mask = {
        texture: this.textures.createCanvas(station.id + '-mask', source.width, source.height)!,
        last: '',
      }
      this.masks.set(station.id, mask)
    }
    const x = 330 + Math.round(dx * 2),
      y = 530 + Math.round((dy - 48) * 2)
    const stamp = [key, x, y].join('/')
    if (stamp !== mask.last) {
      mask.last = stamp
      const c = mask.texture.context
      c.clearRect(0, 0, source.width, source.height)
      c.drawImage(source.canvas, 0, 0)
      c.save()
      c.translate(x, y)
      c.scale(1, 1.45)
      c.globalCompositeOperation = 'destination-out'
      const fade = c.createRadialGradient(0, 0, 55, 0, 0, 110)
      fade.addColorStop(0, 'rgba(0,0,0,.82)')
      fade.addColorStop(1, 'transparent')
      c.fillStyle = fade
      c.fillRect(-110, -110, 220, 220)
      c.restore()
      mask.texture.refresh()
    }
    return mask.texture.key
  }

  private showProduction(f: Frame, t: number) {
    const k = this.view.scale
    const fx = this.effects.clear()
    for (const s of f.stations) {
      const dish = this.dishes.get(s.id)
      if (!dish) continue
      const output = s.output.slots[0]
      const job = s.jobs[0]
      const oven = s.kind === 'oven'
      const { x, y } = project({ x: s.tile.col, y: s.tile.row }, this.view)
      dish.setVisible(!!output || !!job)
      if (!output && !job) continue
      const ready = output ? pizzaInfo(output.itemId) : null
      const recipe = ready?.recipe.id ?? job!.recipe
      const key = (ready?.stage ?? 'prepared') + recipe
      if (dish.texture.key !== key) dish.setTexture(key)
      const lift = ready ? 6 + 3 * Math.sin(t * 0.25) : 0
      dish
        .setPosition(x - (oven ? 41 : 12) * k, y - ((oven ? 62 : 84) + lift) * k)
        .setScale(k * (ready ? 0.53 : 0.45))
        .setAngle(ready ? 0 : Math.sin(t * 0.35) * 5)
        .setDepth(inFront(f.position, s.footprint) ? -1 : 4)
      if (job) {
        const u = x + (oven ? -33 : 0) * k,
          v = y - (oven ? 138 : 120) * k
        const progress = Math.min(1, (f.time - job.started) / (job.due - job.started))
        fx.fillStyle(0x713c2c).fillRoundedRect(u - 55 * k, v, 110 * k, 16 * k, 8 * k)
        fx.fillStyle(0xfff7d4).fillRoundedRect(u - 52 * k, v + 3 * k, 104 * k, 10 * k, 5 * k)
        fx.fillStyle(oven ? 0xf17c27 : 0x39a555).fillRoundedRect(
          u - 52 * k,
          v + 3 * k,
          Math.max(8, 104 * progress) * k,
          10 * k,
          4 * k,
        )
        for (let i = 0; i < 3; i++) {
          const phase = (t * 0.05 + i / 3) % 1
          fx.fillStyle(oven ? 0xffe48c : 0xffffff, 1 - phase).fillCircle(
            u + (i * 15 - 13 + Math.sin(t * 0.28 + i) * 4) * k,
            v + (45 - 25 * phase) * k,
            (2 + phase * 2) * k,
          )
        }
      } else {
        const u = dish.x + 26 * k,
          v = dish.y - 21 * k
        fx.fillStyle(0x248453).fillCircle(u, v, 13 * k)
        fx.lineStyle(3 * k, 0xfffce4)
          .beginPath()
          .moveTo(u - 7 * k, v)
          .lineTo(u - 2 * k, v + 5 * k)
          .lineTo(u + 7 * k, v - 6 * k)
          .strokePath()
      }
    }
  }

  private drawLine(f: Frame, t: number) {
    const k = this.view.scale,
      fx = this.effects
    for (const [id, pair] of this.people)
      if (!f.guests.some((g) => g.id === id)) {
        pair.body.destroy()
        pair.shadow.destroy()
        this.people.delete(id)
      }
    for (const guest of f.guests) {
      const n = Number(guest.id.split('/').pop()) - 1
      const step = guest.walking ? Math.round(Math.sin(t * 0.65)) : 0
      const key = 'guest-' + guest.archetype + '-' + (n % 3) + '-' + step
      if (!this.textures.exists(key))
        this.texture(key, 144, 204, (c) => {
          c.scale(2, 2)
          c.translate(36, 96)
          drawGuest(c, guest.archetype, n % 3, step)
        })
      let pair = this.people.get(guest.id)
      if (!pair) {
        pair = {
          body: this.add.image(0, 0, key).setOrigin(0.5, 96 / 102),
          shadow: this.add.image(0, 0, 'shadow').setDepth(-6),
        }
        this.people.set(guest.id, pair)
      }
      const { x, y } = project(guest.position, this.view)
      const leaving = guest.state === 'LEAVING' || guest.state === 'CANCELLED'
      const bob = guest.walking ? Math.abs(Math.sin(t * 0.65)) * 4 : Math.sin(t * 0.17 + n) * 1.5
      const near = Math.hypot(guest.position.x - f.position.x, guest.position.y - f.position.y) < 0.65
      pair.body
        .setTexture(key)
        .setScale(0.48 * k)
        .setPosition(x, y - bob * k)
        .setAngle(step * 3)
        .setDepth(near ? -0.1 : 2 + (guest.position.x + guest.position.y) * 0.01)
      pair.shadow.setPosition(x, y).setScale(0.39 * k)
      if (leaving || guest.state === 'PAYING' || guest.state === 'PLACING_ORDER') {
        const happy = (guest.satisfaction ?? 0) >= 60
        const color = leaving ? (happy ? 0x178051 : 0xcf4126) : 0xffbf34
        const v = y - (99 + bob) * k
        fx.fillStyle(0x693725)
          .fillCircle(x, v, 14 * k)
          .fillStyle(color)
          .fillCircle(x, v, 11 * k)
        if (leaving) {
          for (const side of [-1, 1])
            fx.fillStyle(0xffffff).fillCircle(x + side * 4 * k, v - 3 * k, 1.5 * k)
          fx.lineStyle(2 * k, 0xffffff)
            .beginPath()
            .moveTo(x - 5 * k, v + 3 * k)
            .lineTo(x, v + (happy ? 6 : 0) * k)
            .lineTo(x + 5 * k, v + 3 * k)
            .strokePath()
        } else {
          fx.fillStyle(0x673424)
            .fillRoundedRect(x - 2 * k, v - 7 * k, 4 * k, 9 * k, k)
            .fillCircle(x, v + 6 * k, 2 * k)
        }
      }
    }
  }

  private drawStaff(f: Frame, t: number) {
    const k = this.view.scale
    for (const [id, pair] of this.staff) {
      if (f.workers.some((w) => w.id === id)) continue
      pair.body.destroy()
      pair.shadow.destroy()
      pair.cargo.destroy()
      this.textures.remove(pair.texture)
      this.staff.delete(id)
    }
    for (const worker of f.workers) {
      let pair = this.staff.get(worker.id)
      if (!pair) {
        const texture = 'staff-tray-' + worker.id
        this.texture(texture, 160, 100, () => {})
        pair = {
          body: this.add.image(0, 0, worker.role + '0false').setOrigin(0.5, 119 / 130),
          shadow: this.add.image(0, 0, 'shadow').setDepth(-6),
          cargo: this.add.image(0, 0, texture), texture, contents: '',
        }
        this.staff.set(worker.id, pair)
      }
      const { x, y } = project(worker.position, this.view)
      const step = worker.walking ? Math.round(Math.sin(t * 0.85)) : 0
      const carrying = worker.items.length > 0
      const bob = worker.walking ? Math.abs(Math.sin(t * 0.85)) * 5 : 0
      const depth = 0.5 + (worker.position.x + worker.position.y) * 0.01
      pair.body.setTexture(worker.role + step + carrying).setPosition(x, y - bob * k)
        .setScale(0.51 * k).setAngle(step * 3).setDepth(depth)
      pair.shadow.setPosition(x, y).setScale(k / 2)
      const contents = JSON.stringify(worker.items)
      if (carrying && contents !== pair.contents) {
        pair.contents = contents
        const texture = this.textures.get(pair.texture) as Phaser.Textures.CanvasTexture
        const c = texture.context
        c.clearRect(0, 0, 160, 100)
        c.save()
        c.scale(2, 2)
        c.translate(40, 32)
        tray(c, worker.items.flatMap((s) => Array<ItemId>(s.quantity).fill(s.itemId)))
        c.restore()
        texture.refresh()
      }
      pair.cargo.setVisible(carrying).setPosition(x, y - (14 + bob) * k)
        .setScale(k / 2).setDepth(depth + 0.1)
      const v = y - (125 + bob) * k
      this.effects.fillStyle(0x713c2c).fillCircle(x, v, 10 * k)
      this.effects.fillStyle(worker.role === 'chef' ? 0x267d9b : 0x45936b).fillCircle(x, v, 8 * k)
    }
  }

  private refreshLayout() {
    const view = this.bridge.layout()
    for (const prop of this.props) prop.image.destroy()
    this.props.length = 0
    for (const mark of this.marks) mark.image.destroy()
    this.marks.length = 0
    for (const dish of this.dishes.values()) dish.destroy()
    this.dishes.clear()
    const records = view.construction.objects
    this.chairs = new Set(records.filter((o) => o.definition === 'chair').map((o) => o.id))
    const builtTexture = (id: string, tile: GridPoint, footprint: readonly GridPoint[], definition: typeof records[number]['definition'], rotation: typeof records[number]['rotation']) => {
      const key = 'built-' + definition + '-' + rotation
      if (!this.textures.exists(key)) this.texture(key, 1000, 880, (c) => {
        c.save(); c.scale(2, 2); c.translate(250, 210)
        drawBuiltObject(c, definition, rotation, tile, footprint)
        c.restore()
      })
      return this.add.image(0, 0, key).setOrigin(0.5, 210 / 440)
    }
    for (const station of view.stations) {
      const record = records.find((o) => o.id === station.id)
      const image = record ? builtTexture(station.id, station.tile, station.footprint, record.definition, record.rotation)
        : this.add.image(0, 0, station.kind).setOrigin(0.5, 265 / 360)
      this.props.push({ image, station, tile: station.tile, footprint: [...station.footprint], custom: !!record })
      for (const tile of station.access)
        this.marks.push({ image: this.add.image(0, 0, 'access').setDepth(-8), tile, station })
      if (station.kind === 'prep' || station.kind === 'oven')
        this.dishes.set(station.id, this.add.image(0, 0, 'preparedmargherita').setVisible(false))
    }
    for (const tile of view.restaurant.plants) this.props.push({
      tile, footprint: [tile], image: this.add.image(0, 0, 'plant').setOrigin(0.5, 105 / 125),
    })
    for (const record of records) {
      if (!(record.definition in catalogue) || catalogue[record.definition as PlaceableId].factory !== 'decor') continue
      const footprint = geometry(record.definition as PlaceableId, record.tile, record.rotation).footprint
      this.props.push({ tile: record.tile, footprint,
        image: builtTexture(record.id, record.tile, footprint, record.definition, record.rotation), custom: true })
    }
  }

  update(_time: number, delta: number) {
    const f = this.bridge.advance(delta)
    if (f.size !== this.roomSize || f.palette !== this.palette || f.revision !== this.layoutRevision) {
      this.palette = f.palette
      this.roomSize = f.size
      const texture = this.textures.get('room') as Phaser.Textures.CanvasTexture
      const c = texture.context
      c.clearRect(0, 0, texture.width, texture.height)
      c.save()
      c.translate(800, 280)
      drawRoom(c, this.bridge.layout())
      c.restore()
      texture.refresh()
    }
    if (f.revision !== this.layoutRevision) {
      this.layoutRevision = f.revision
      this.refreshLayout()
    }
    for (const [id, image] of this.tables) {
      if (!f.tables.some((t) => t.id === id)) { image.destroy(); this.tables.delete(id) }
    }
    for (const table of f.tables)
      if (!this.tables.has(table.id))
        this.tables.set(table.id, this.add.image(0, 0, 'table-' + table.state).setOrigin(0.5, 105 / 140))
    const { width, height } = this.scale.gameSize
    if (f.running) {
      const goal = framing(width, height, f.position, f.zoom, f.size)
      if (this.reducedMotion.matches) this.view = goal
      else follow(this.view, goal, delta)
    }
    const { scale: k, origin } = this.view
    const t = this.reducedMotion.matches ? 0 : f.time
    const pos = project(f.position, this.view)
    this.room.setPosition(origin.x, origin.y).setScale(k)
    for (const mark of this.marks) {
      const active = mark.station.id === f.target
      mark.image
        .setVisible(f.running && (active || mark.station.kind === f.goal))
        .setAlpha(active ? 1 : 0.75)
      this.place(mark.image, mark.tile)
    }
    for (const { image, tile, station, footprint, custom } of this.props) {
      this.place(image, tile)
      const front = inFront(f.position, footprint)
      image.setDepth((front ? -5 : 1) + (tile.col + tile.row) * 0.1)
      if (station && custom) {
        if (station.id === f.target) image.setTint(0xffedb3)
        else image.clearTint()
      } else if (station) {
        const key = this.stationKey(
          station,
          station.id === f.target,
          front,
          (pos.x - image.x) / k,
          (pos.y - image.y) / k,
        )
        if (image.texture.key !== key) image.setTexture(key)
      }
    }
    this.showProduction(f, t)
    for (const table of f.tables) {
      const image = this.tables.get(table.id)
      if (!image) continue
      this.place(image, table.tile)
      image.setTexture((this.chairs.has(table.id) ? 'chair-' : 'table-') + table.state).setDepth(
        inFront(f.position, [table.tile]) ? -5 : 1 + (table.tile.col + table.tile.row) * 0.1)
    }
    this.drawLine(f, t)
    this.drawStaff(f, t)
    const walking = Math.hypot(f.velocity.x, f.velocity.y) > 0.05
    const carrying = f.items.length > 0
    const step = walking ? Math.round(Math.sin(t * 0.85)) : 0
    const reach =
      f.until > f.time && !this.reducedMotion.matches
        ? Math.sin((Math.PI * (f.until - f.time)) / movement.cooldownTicks)
        : 0
    const bob = walking ? Math.abs(Math.sin(t * 0.85)) * 5 : 1 - Math.cos(t * 0.17)
    const key = 'owner' + step + carrying
    if (this.chef.texture.key !== key) this.chef.setTexture(key)
    this.chef
      .setPosition(pos.x, pos.y - bob * k)
      .setScale(0.54 * k)
      .setAngle(step * 3 + reach * 9)
    this.shadow.setPosition(pos.x, pos.y).setScale(k / 2)
    if (carrying) this.paintTray(f.items)
    this.cargo
      .setVisible(carrying)
      .setPosition(pos.x, pos.y - (14 + bob + reach * 12) * k)
      .setScale(k / 2)
    this.marker.setPosition(pos.x, pos.y - (123 + bob + Math.sin(t * 0.22) * 5) * k).setScale(0.42 * k)
  }
}
