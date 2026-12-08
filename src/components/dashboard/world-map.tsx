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

// Raio da bolha — pequeno e uniforme (estilo UTMify), leve variação por volume.
function bubbleRadius(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0
  const t = Math.sqrt(count / max)
  return 4.5 + 3.5 * t // ~4.5 a 8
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
                      stroke="hsl(var(--cyan))"
                      strokeWidth={1.2}
                    >
                      <animate
                        attributeName="r"
                        values={`${r};${r * 2.6}`}
                        dur="2s"
                        repeatCount="indefinite"
                      />
                      <animate
                        attributeName="opacity"
                        values="0.6;0"
                        dur="2s"
                        repeatCount="indefinite"
                      />
                    </circle>
                    {/* Halo + bolha fixa */}
                    <circle r={r * 1.4} fill="hsl(var(--cyan) / 0.18)" />
                    <circle
                      r={r}
                      fill="hsl(var(--cyan) / 0.9)"
                      stroke="#fff"
                      strokeWidth={1.2}
                    />
                    <circle r={r * 0.4} fill="#fff" />
                    <text
                      y={-r - 6}
                      textAnchor="middle"
                      fontSize={11}
                      fontWeight={700}
                      fill="#fff"
                      stroke="hsl(var(--background))"
                      strokeWidth={0.8}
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
