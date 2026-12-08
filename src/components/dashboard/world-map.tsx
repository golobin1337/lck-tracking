'use client'

import * as React from 'react'
import {
  ComposableMap,
  Geographies,
  Geography,
  Marker,
} from 'react-simple-maps'
import { geoCentroid } from 'd3-geo'

type Tip = { x: number; y: number; label: string } | null

// Raio da bolha proporcional à contagem (com piso e teto legíveis).
function bubbleRadius(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0
  const t = Math.sqrt(count / max) // sqrt dá uma escala mais suave por área
  return 7 + 11 * t
}

export function WorldMap({
  counts,
  max,
}: {
  counts: Record<string, number>
  max: number
}) {
  const [tip, setTip] = React.useState<Tip>(null)
  const [hoverId, setHoverId] = React.useState<string | null>(null)

  function colorFor(id: string): string {
    const c = counts[id] ?? 0
    if (!c || max <= 0) return 'hsl(var(--muted))'
    const t = c / max
    return `hsl(var(--primary) / ${(0.3 + 0.7 * t).toFixed(2)})`
  }

  return (
    <div className="relative" onMouseLeave={() => setTip(null)}>
      <ComposableMap
        projection="geoEqualEarth"
        projectionConfig={{ scale: 150 }}
        width={800}
        height={380}
        style={{ width: '100%', height: 'auto' }}
      >
        <Geographies geography="/geo/world-110m.json">
          {({ geographies }) => (
            <>
              {geographies.map((geo) => {
                const id = String(geo.id)
                const count = counts[id] ?? 0
                const name = geo.properties?.name ?? ''
                return (
                  <Geography
                    key={geo.rsmKey}
                    geography={geo}
                    fill={hoverId === id ? 'hsl(var(--primary))' : colorFor(id)}
                    stroke="hsl(var(--border))"
                    strokeWidth={0.4}
                    onMouseMove={(e: React.MouseEvent) => {
                      setHoverId(id)
                      setTip({
                        x: e.clientX,
                        y: e.clientY,
                        label: `${name}: ${count}`,
                      })
                    }}
                    onMouseLeave={() => {
                      setHoverId(null)
                      setTip(null)
                    }}
                    style={{ outline: 'none' }}
                  />
                )
              })}

              {/* Marcadores: bolha com o nº de visitantes no local do país */}
              {geographies.map((geo) => {
                const id = String(geo.id)
                const count = counts[id] ?? 0
                if (count <= 0) return null
                const [lng, lat] = geoCentroid(geo)
                if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null
                const r = bubbleRadius(count, max)
                return (
                  <Marker
                    key={`m-${geo.rsmKey}`}
                    coordinates={[lng, lat]}
                    style={{ pointerEvents: 'none' }}
                  >
                    {/* Anel pulsante (radar) */}
                    <circle
                      r={r}
                      fill="none"
                      stroke="hsl(var(--primary))"
                      strokeWidth={1.5}
                    >
                      <animate
                        attributeName="r"
                        values={`${r};${r * 2.1}`}
                        dur="1.8s"
                        repeatCount="indefinite"
                      />
                      <animate
                        attributeName="opacity"
                        values="0.7;0"
                        dur="1.8s"
                        repeatCount="indefinite"
                      />
                    </circle>
                    {/* Bolha fixa */}
                    <circle
                      r={r}
                      fill="hsl(var(--primary) / 0.35)"
                      stroke="hsl(var(--primary))"
                      strokeWidth={1.5}
                    />
                    <circle r={Math.max(2.2, r * 0.3)} fill="hsl(var(--primary))" />
                    <text
                      y={-r - 4}
                      textAnchor="middle"
                      fontSize={12}
                      fontWeight={700}
                      fill="#fff"
                      stroke="hsl(var(--background))"
                      strokeWidth={0.6}
                      paintOrder="stroke"
                    >
                      {count}
                    </text>
                  </Marker>
                )
              })}
            </>
          )}
        </Geographies>
      </ComposableMap>

      {tip && (
        <div
          className="pointer-events-none fixed z-50 rounded-md border border-border bg-popover px-2 py-1 text-xs shadow-md"
          style={{ left: tip.x + 12, top: tip.y + 12 }}
        >
          {tip.label}
        </div>
      )}
    </div>
  )
}
