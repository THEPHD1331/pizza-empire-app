import { useEffect, useRef, useState } from 'react'
import { catalogue, categories, geometry, originalKinds, structure, type PlaceableId, type Rotation } from '../config/construction/catalogue'
import { constructionConfig } from '../config/construction'
import { service } from '../config/customers'
import { layout } from '../config/equipment'
import type { GridPoint } from '../models'
import type { Simulation } from '../simulation/core/simulation'
import type { BuildCommand } from '../simulation/construction'
import type { Hud } from '../store/hud'

const equal = (a: GridPoint, b: GridPoint) => a.col === b.col && a.row === b.row
export function BuildEditor({ simulation, hud, close }: { simulation: Simulation; hud: Hud; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const [category, setCategory] = useState<(typeof categories)[number]>('Production')
  const [definition, setDefinition] = useState<PlaceableId | null>('prep')
  const [painting, setPainting] = useState(false)
  const [selected, setSelected] = useState('')
  const [tile, setTile] = useState<GridPoint>({ col: 3, row: 2 })
  const [rotation, setRotation] = useState<Rotation>(0)
  const [name, setName] = useState(simulation.select((s) => s.restaurant.name))
  const [palette, setPalette] = useState(simulation.select((s) => s.construction.palette))
  const [message, setMessage] = useState('')
  const size = hud.construction.size
  const revision = hud.construction.revision
  const objects = simulation.buildObjects()
  const object = objects.find((o) => o.id === selected)
  const command: BuildCommand | null = painting ? { type: 'paintFloor', tile, palette, revision } : definition
    ? { type: 'placeObject', definition, tile, rotation, revision }
    : object ? { type: 'editObject', id: object.id, tile, rotation, revision } : null
  const preview = command ? simulation.previewBuild(command) : null
  const ghost = painting ? [tile] : definition ? geometry(definition, tile, rotation).footprint : object
    ? (() => {
      if (object.definition in originalKinds) {
        const kind = originalKinds[object.definition as keyof typeof originalKinds]
        const base = layout[kind]
        return base.footprint.map((p) => {
          let x = p.col - base.tile.col, y = p.row - base.tile.row
          for (let i = 0; i < rotation; i++) [x, y] = [-y, x]
          return { col: tile.col + x, row: tile.row + y }
        })
      }
      return geometry(object.definition as PlaceableId, tile, rotation).footprint
    })() : []
  function rotate() { setRotation((r) => ((r + 1) % 4) as Rotation); setMessage('') }
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'KeyR' && !e.repeat && !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLSelectElement) && !(e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); rotate() }
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])
  function send(c: BuildCommand) {
    const result = simulation.previewBuild(c)
    if (!result.success) { setMessage(result.message); return }
    if (simulation.dispatch(c)) {
      setMessage(result.message)
      if (c.type === 'removeObject') setSelected('')
    }
  }
  const point = (col: number, row: number) => ({ x: size * 22 + (col - row) * 22, y: 20 + (col + row) * 11 })
  const polygon = (col: number, row: number) => {
    const p = point(col, row)
    return `${p.x},${p.y-11} ${p.x+22},${p.y} ${p.x},${p.y+11} ${p.x-22},${p.y}`
  }
  function cursor(e: React.PointerEvent<SVGSVGElement>, click: boolean) {
    const el = svg.current, matrix = el?.getScreenCTM()
    if (!el || !matrix) return
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse())
    const diff = (p.x - size * 22) / 22, sum = (p.y - 20) / 11
    const next = { col: Math.round((sum + diff) / 2), row: Math.round((sum - diff) / 2) }
    if (next.col < 0 || next.row < 0 || next.col >= size || next.row >= size) return
    if (click && !definition && !painting) {
      const hit = objects.find((o) => o.footprint.some((v) => equal(v, next)))
      if (hit) { setSelected(hit.id); setTile(hit.tile); setRotation(hit.rotation); setMessage(''); return }
    }
    if (!equal(tile, next)) { setTile(next); setMessage('') }
  }
  const zone = structure.zones[simulation.select((s) => s.construction.zone)]
  return <dialog ref={dialog} className="management build-editor" aria-label="Construction editor" onCancel={(e) => { e.preventDefault(); close() }}>
    <div className="menu-heading"><h2>Construction</h2><button onClick={close}>Done</button></div>
    <p>Simulation paused while building. Select a tile on the map, rotate with R, then confirm.</p>
    <div className="editor-layout">
      <div>
        <svg ref={svg} className="editor-map" viewBox={`0 0 ${size*44} ${size*22+24}`}
          aria-label="Isometric floor plan" onPointerMove={(e) => cursor(e, false)} onPointerDown={(e) => cursor(e, true)}>
          {Array.from({ length: size }, (_, col) => Array.from({ length: size }, (_, row) =>
            <polygon key={col+','+row} points={polygon(col,row)} fill={(col+row)%2 ? '#f2cb92' : '#ffe6b4'} stroke="#b77d50" strokeWidth="0.8" />))}
          {simulation.select((s) => s.restaurant.plants).map((p) =>
            <polygon key={'plant'+p.col+','+p.row} points={polygon(p.col,p.row)} fill="#83ad6d" stroke="#517744" />)}
          {service.queue.map((p) => <polygon key={'queue'+p.col+','+p.row} points={polygon(p.col,p.row)} fill="#e7b876" stroke="#926b42" />)}
          {objects.flatMap((o) => o.footprint.map((p) => <polygon key={o.id+p.col+','+p.row}
            points={polygon(p.col,p.row)} fill={o.id === selected ? '#a96d35' : o.factory === 'decor' ? '#73a65f' : '#b98258'}
            stroke="#71452b" strokeWidth="1" />))}
          {(() => {
            const p = simulation.select((s) => s.restaurant.entrance), xy = point(p.col,p.row)
            return <text x={xy.x} y={xy.y+3} textAnchor="middle" fontSize="8" fill="#654028">IN</text>
          })()}
          {ghost.map((p, i) => <polygon key={'ghost'+i} points={polygon(p.col,p.row)}
            fill={preview?.success ? '#45bc70' : '#e75142'} fillOpacity=".72" stroke="#603c29" />)}
        </svg>
        <div className="staff-controls">
          <label>Column<select value={tile.col} onChange={(e) => setTile({ ...tile, col: +e.target.value })}>
            {Array.from({ length: size }, (_, i) => <option key={i}>{i}</option>)}</select></label>
          <label>Row<select value={tile.row} onChange={(e) => setTile({ ...tile, row: +e.target.value })}>
            {Array.from({ length: size }, (_, i) => <option key={i}>{i}</option>)}</select></label>
          <button onClick={rotate}>Rotate · R</button>
          {!definition && !painting && <label>Object<select value={selected} onChange={(e) => {
            const hit = objects.find((o) => o.id === e.target.value)
            setSelected(e.target.value); setMessage('')
            if (hit) { setTile(hit.tile); setRotation(hit.rotation) }
          }}>
            <option value="">Select object</option>
            {objects.map((o) => <option key={o.id} value={o.id}>
              {o.definition in catalogue ? catalogue[o.definition as PlaceableId].name : o.definition.replace('original', '')}
              {' '}· {o.tile.col}, {o.tile.row}
            </option>)}
          </select></label>}
        </div>
      </div>
      <div>
        <nav className="editor-categories">{categories.map((c) => <button key={c} aria-pressed={category === c}
          onClick={() => { setCategory(c); setPainting(false); setDefinition(null); setSelected(''); setMessage('') }}>{c}</button>)}</nav>
        {category === 'Structural' ? <div className="staff-card">
          <label>Restaurant name<input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} /></label>
          <label>Palette<select value={palette} onChange={(e) => setPalette(+e.target.value)}>
            {structure.palettes.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}</select></label>
          <button onClick={() => send({ type: 'customize', name, palette, revision })}>Apply design</button>
          <button aria-pressed={painting} onClick={() => { setPainting(true); setDefinition(null); setSelected(''); setMessage('') }}>Paint floor · {structure.floorCost}</button>
          <button aria-pressed={definition === 'wall'} onClick={() => { setPainting(false); setDefinition('wall'); setSelected(''); setRotation(0); setMessage('') }}>Partition wall · {catalogue.wall.cost}</button>
          <button onClick={() => { setPainting(false); setDefinition(null); setSelected(''); setMessage('Select an object on the map.') }}>Select / move</button>
          {zone && <button disabled={hud.sales < zone.orders} onClick={() => send({ type: 'expandZone', revision })}>
            Expand to {zone.size} × {zone.size} · {zone.cost} coins · +{Math.round((constructionConfig.expansionPriceMultiplier - 1) * 100)}% pizza price</button>}
        </div> : <>
          {(Object.keys(catalogue) as PlaceableId[]).filter((id) => catalogue[id].category === category).map((id) =>
            <button className="catalogue-item" key={id} aria-pressed={definition === id} disabled={hud.sales < catalogue[id].unlock}
              onClick={() => { setPainting(false); setDefinition(id); setSelected(''); setRotation(0); setMessage('') }}>
              {catalogue[id].name} · {catalogue[id].cost}{hud.sales < catalogue[id].unlock ? ' · Locked' : ''}</button>)}
          <button aria-pressed={!definition} onClick={() => { setDefinition(null); setSelected(''); setMessage('Select an object on the map.') }}>Select / move</button>
        </>}
      </div>
    </div>
    {<div className="editor-actions">
      <span role="status">{message || (preview ? (preview.success ? 'Valid placement' : preview.message) : 'Select an object on the map.')}</span>
      {definition && <b>{catalogue[definition].cost} coins · {catalogue[definition].width} × {catalogue[definition].height} tiles</b>}
      {painting && <b>{structure.floorCost} coins</b>}
      {command && <button disabled={!preview?.success} onClick={() => send(command)}>{painting ? 'Paint tile' : definition ? 'Buy & place' : 'Move / rotate'}</button>}
      {object && !definition && <button onClick={() => send({ type: 'removeObject', id: object.id, revision })}>Sell</button>}
      <button onClick={() => { setPainting(false); setDefinition(null); setSelected(''); setMessage('Preview cancelled.') }}>Cancel preview</button>
    </div>}
  </dialog>
}
