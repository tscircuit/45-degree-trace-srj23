import { convertSrjToGraphicsObject } from "@tscircuit/capacity-autorouter"
import {
  type GraphicsObject,
  getSvgFromGraphicsObject,
} from "graphics-debug"
import { useMemo, useState } from "react"
import type { SimpleRouteJson } from "@tscircuit/core"

const srjModules = import.meta.glob("../circuits/*.circuit.srj.json", {
  eager: true,
  import: "default",
}) as Record<string, SimpleRouteJson>

const getCircuitFilePath = (circuitId: number): string =>
  `../circuits/circuit${String(circuitId).padStart(3, "0")}.circuit.srj.json`

const getUnresolvedConnectionNames = (srj: SimpleRouteJson): string[] => {
  const bakedConnectionNames = new Set(
    srj.traces?.map((trace) => trace.connection_name) ?? [],
  )
  return srj.connections
    .filter((connection) => !bakedConnectionNames.has(connection.name))
    .map((connection) => connection.name)
}

const getPreviewGraphics = (srj: SimpleRouteJson): GraphicsObject => {
  const graphics = convertSrjToGraphicsObject(srj as never)
  const unresolvedConnectionNames = new Set(getUnresolvedConnectionNames(srj))
  const unresolvedPoints = srj.connections.flatMap((connection) =>
    unresolvedConnectionNames.has(connection.name)
      ? connection.pointsToConnect.map((point) => ({
          x: point.x,
          y: point.y,
          color: "#2563eb",
          label: `Unrouted ${connection.name}`,
        }))
      : [],
  )
  return { ...graphics, points: [...graphics.points, ...unresolvedPoints] }
}

export default function PreviewFixture(): React.JSX.Element {
  const [circuitId, setCircuitId] = useState(5)
  const selectedPath = getCircuitFilePath(circuitId)
  const srj = srjModules[selectedPath]

  const svg = useMemo(() => {
    if (!srj) {
      return null
    }
    return getSvgFromGraphicsObject(getPreviewGraphics(srj), {
      backgroundColor: "white",
    })
  }, [srj])
  const unresolvedConnectionNames = srj ? getUnresolvedConnectionNames(srj) : []

  return (
    <div className="grid gap-3">
      <label className="flex flex-row items-center gap-1.5">
        <span>Circuit ID</span>
        <input
          className="rounded border border-zinc-300 px-2 py-1"
          type="number"
          min={1}
          max={999}
          step={1}
          value={circuitId}
          onChange={(event) => {
            const nextValue = Number(event.target.value)
            if (Number.isFinite(nextValue)) {
              setCircuitId(nextValue)
            }
          }}
        />
      </label>

      {svg ? (
        <>
          <div
            className="overflow-auto border border-zinc-300 bg-white p-3"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
          <div>
            <div>Baked 45° traces: {String(srj?.traces?.length ?? 0)}</div>
            <div>
              Unrouted connections (blue endpoints):{" "}
              {unresolvedConnectionNames.join(", ")}
            </div>
          </div>
        </>
      ) : (
        <div>Missing SRJ for circuit {String(circuitId).padStart(3, "0")}.</div>
      )}
    </div>
  )
}
