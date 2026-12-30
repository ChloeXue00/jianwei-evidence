import { useEffect, useState, useRef, type CSSProperties, type PointerEvent as DragEvent } from 'react'
import { PanelLeft, PanelRight, GripVertical, PanelRightClose, PanelLeftClose } from 'lucide-react'

type Side = 'left' | 'right'
interface Dimensions {
  left?: number
  right?: number
  hideLeft?: boolean
  hideRight?: boolean
}
const pref = 'jianwei:columns:1'
const compact = 42
const clip = (n: number, a: number, b: number) => Math.min(Math.max(n, a), Math.max(a, b))
function restored(): Dimensions {
  try {
    const d = JSON.parse(localStorage.getItem(pref) ?? '{}')
    if (!d || typeof d !== 'object') return {}
    return {
      left: Number.isFinite(d.left) ? d.left : undefined,
      right: Number.isFinite(d.right) ? d.right : undefined,
      hideLeft: d.hideLeft === true,
      hideRight: d.hideRight === true,
    }
  } catch {
    return {}
  }
}
export function layout(d: Dimensions, screen: number) {
  const width = Math.min(2000, screen)
  const hasLeft = screen > 800
  const hasRight = screen > 1100
  const wide = hasLeft && !d.hideLeft
  const other = hasRight && !d.hideRight
  const middle = hasRight ? 500 : Math.min(500, width - 224)
  const leftMin = 224,
    rightMin = 300
  const capLeft = 405,
    capRight = 560
  const idealLeft = clip(Math.round(width * 0.195), 242, 326)
  const idealRight = clip(Math.round(width * 0.28), 330, 487)
  const left = hasLeft
    ? wide
      ? clip(
          d.left ?? idealLeft,
          leftMin,
          Math.min(capLeft, width - middle - (other ? rightMin : hasRight ? compact : 0)),
        )
      : compact
    : 0
  const right = hasRight
    ? other
      ? clip(d.right ?? idealRight, rightMin, Math.min(capRight, width - middle - left))
      : compact
    : 0
  const limits = {
    left: [leftMin, Math.min(capLeft, width - right - middle)],
    right: [rightMin, Math.min(capRight, width - left - middle)],
  }
  return { left, right, limits, hasLeft, hasRight, showLeft: wide, showRight: other }
}

export function usePanels() {
  const [dims, set] = useState(restored)
  const [width, resize] = useState(() => document.documentElement.clientWidth)
  const [dragging, setDragging] = useState<Side | null>(null)
  const grab = useRef<{ side: Side; id: number; start: number; initial: number } | undefined>(undefined)
  const draw = layout(dims, width)
  useEffect(() => {
    const onResize = () => resize(document.documentElement.clientWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  useEffect(() => {
    if (dragging) return
    try {
      localStorage.setItem(pref, JSON.stringify(dims))
    } catch {
      /* Controls still work in memory. */
    }
  }, [dims, dragging])
  function toggle(side: Side, hide: boolean) {
    set((d) => ({ ...d, [side === 'left' ? 'hideLeft' : 'hideRight']: hide }))
  }
  function adjust(side: Side, n?: number) {
    const [min, max] = draw.limits[side]
    set((d) => ({ ...d, [side]: n === undefined ? undefined : clip(Math.round(n), min, max) }))
  }
  function rail(side: Side) {
    const left = side === 'left',
      expanded = left ? draw.showLeft : draw.showRight
    const name = left ? '事件库' : '原文核对'
    const Icon = left ? (expanded ? PanelLeftClose : PanelLeft) : expanded ? PanelRightClose : PanelRight
    const label = (expanded ? '收起' : '展开') + name
    return (
      <button
        className={'panel-switch ' + (expanded ? '' : 'rail')}
        title={label}
        aria-label={label}
        aria-expanded={expanded}
        aria-controls={left ? 'events-panel' : 'evidence-panel'}
        onClick={() => {
          toggle(side, expanded)
          requestAnimationFrame(() =>
            document
              .querySelector<HTMLButtonElement>(
                '#' + (left ? 'events-panel' : 'evidence-panel') + ' .panel-switch',
              )
              ?.focus({ preventScroll: true }),
          )
        }}
      >
        <Icon />
        {!expanded && <span>{name}</span>}
      </button>
    )
  }
  function bar(side: Side) {
    const isLeft = side === 'left'
    if (isLeft ? !draw.showLeft : !draw.showRight) return null
    const dir = isLeft ? 1 : -1
    const [min, max] = draw.limits[side]
    const end = (e: DragEvent<HTMLDivElement>) => {
      if (e.pointerId === grab.current?.id) {
        grab.current = undefined
        setDragging(null)
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          e.currentTarget.releasePointerCapture(e.pointerId)
      }
    }
    return (
      <div
        className={'adjust-column ' + side}
        role="separator"
        aria-orientation="vertical"
        aria-label={isLeft ? '调整事件库宽度' : '调整原文栏宽度'}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={draw[side]}
        aria-valuetext={draw[side] + ' 像素'}
        tabIndex={0}
        title="拖动调整宽度，双击恢复默认。也可使用方向键。"
        onKeyDown={(e) => {
          const step = e.shiftKey ? 32 : 12
          switch (e.key) {
            case 'ArrowLeft':
              adjust(side, draw[side] - dir * step)
              break
            case 'ArrowRight':
              adjust(side, draw[side] + dir * step)
              break
            case 'Home':
              adjust(side, min)
              break
            case 'End':
              adjust(side, max)
              break
            case 'Enter':
              adjust(side)
              break
            default:
              return
          }
          e.preventDefault()
        }}
        onDoubleClick={() => adjust(side)}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return
          e.preventDefault()
          e.currentTarget.setPointerCapture(e.pointerId)
          grab.current = { side, id: e.pointerId, start: e.clientX, initial: draw[side] }
          setDragging(side)
        }}
        onPointerMove={(e) => {
          const g = grab.current
          if (!g || g.side !== side || g.id !== e.pointerId) return
          adjust(side, g.initial + (e.clientX - g.start) * dir)
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      >
        <GripVertical />
      </div>
    )
  }
  const sizes = { '--list-size': draw.left + 'px', '--source-size': draw.right + 'px' } as CSSProperties
  return { ...draw, toggle, rail, bar, sizes, dragging }
}
