import { convertSrjToGraphicsObject } from "@tscircuit/capacity-autorouter"
import {
  type GraphicsObject,
  getSvgFromGraphicsObject,
} from "graphics-debug"
import { useEffect, useMemo, useState } from "react"
import type { SimpleRouteJson } from "@tscircuit/core"

const srjModules = import.meta.glob("../circuits/*.circuit.srj.json", {
  eager: true,
  import: "default",
}) as Record<string, SimpleRouteJson>

const circuitIds = Object.keys(srjModules)
  .map((path) => Number(path.match(/circuit(\d+)/)?.[1]))
  .filter(Number.isFinite)
  .sort((a, b) => a - b)

const defaultCircuitId = circuitIds[0] ?? 1

const getCircuitFilePath = (circuitId: number): string =>
  `../circuits/circuit${String(circuitId).padStart(3, "0")}.circuit.srj.json`

const getPreviewGraphics = (srj: SimpleRouteJson): GraphicsObject => {
  return convertSrjToGraphicsObject(srj as never)
}

const getUrlWindow = () => {
  if (typeof window === "undefined") return null

  try {
    if (
      window.parent !== window &&
      window.parent.location.origin === window.location.origin
    ) {
      return window.parent
    }
  } catch {
    // Fall back to the fixture window when the parent is not same-origin.
  }

  return window
}

const getCircuitIdFromUrl = () => {
  const urlWindow = getUrlWindow()
  if (!urlWindow) return defaultCircuitId

  const requestedValue = new URL(urlWindow.location.href).searchParams.get(
    "sample",
  )
  if (!requestedValue) return defaultCircuitId

  const requestedId = Number(requestedValue)
  return circuitIds.includes(requestedId) ? requestedId : defaultCircuitId
}

const setCircuitIdInUrl = (
  circuitId: number,
  mode: "pushState" | "replaceState",
) => {
  const urlWindow = getUrlWindow()
  if (!urlWindow) return

  const url = new URL(urlWindow.location.href)
  const sampleValue = String(circuitId)
  if (url.searchParams.get("sample") === sampleValue) return

  url.searchParams.set("sample", sampleValue)
  urlWindow.history[mode](urlWindow.history.state, "", url)
}

const getSvgDimensions = (srj: SimpleRouteJson) => {
  const bounds = (
    srj as SimpleRouteJson & {
      bounds?: { minX: number; minY: number; maxX: number; maxY: number }
    }
  ).bounds
  const width = Math.abs((bounds?.maxX ?? 1) - (bounds?.minX ?? 0))
  const height = Math.abs((bounds?.maxY ?? 1) - (bounds?.minY ?? 0))
  const svgHeight = 1000
  const ratio = width > 0 && height > 0 ? width / height : 1.5

  return {
    svgHeight,
    svgWidth: Math.max(360, Math.min(4000, Math.round(svgHeight * ratio))),
  }
}

export default function PreviewFixture(): React.JSX.Element {
  const [circuitId, setCircuitId] = useState(getCircuitIdFromUrl)
  const selectedPath = getCircuitFilePath(circuitId)
  const srj = srjModules[selectedPath]

  useEffect(() => {
    setCircuitIdInUrl(circuitId, "replaceState")

    const urlWindow = getUrlWindow()
    if (!urlWindow) return

    const syncCircuitIdFromUrl = () => {
      setCircuitId(getCircuitIdFromUrl())
    }

    urlWindow.addEventListener("popstate", syncCircuitIdFromUrl)
    return () => urlWindow.removeEventListener("popstate", syncCircuitIdFromUrl)
  }, [])

  const selectCircuitId = (nextCircuitId: number) => {
    if (!Number.isFinite(nextCircuitId) || nextCircuitId === circuitId) return

    setCircuitId(nextCircuitId)
    setCircuitIdInUrl(nextCircuitId, "pushState")
  }

  const svg = useMemo(() => {
    if (!srj) {
      return null
    }
    return getSvgFromGraphicsObject(getPreviewGraphics(srj), {
      backgroundColor: "white",
      ...getSvgDimensions(srj),
    })
  }, [srj])
  return (
    <main className="srj23-browser">
      <style>
        {[
          "html, body, #root { width: 100%; height: 100%; margin: 0; }",
          "* { box-sizing: border-box; }",
          ".srj23-browser { display: flex; flex-direction: column; gap: 12px; width: 100%; height: 100vh; min-height: 420px; padding: clamp(12px, 2.5vw, 24px); overflow: hidden; background: #f8fafc; color: #17202a; font-family: Inter, ui-sans-serif, system-ui, sans-serif; }",
          ".srj23-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; flex: 0 0 auto; }",
          ".srj23-input { width: 90px; border: 1px solid #cbd5e1; border-radius: 7px; padding: 7px 9px; font: inherit; }",
          ".srj23-input:focus-visible { outline: 3px solid rgba(37, 99, 235, 0.25); outline-offset: 1px; }",
          ".srj23-preview { flex: 1 1 auto; min-width: 0; min-height: 0; overflow: hidden; border: 1px solid #cbd5e1; border-radius: 10px; background: #fff; }",
          ".srj23-svg, .srj23-svg > svg { display: block; width: 100%; height: 100%; max-width: none; }",
        ].join("\\n")}
      </style>
      <div className="srj23-controls">
        <label>
          <span>Circuit ID</span>{" "}
          <input
            className="srj23-input"
            type="number"
            min={1}
            max={999}
            step={1}
            inputMode="numeric"
            value={circuitId}
            onChange={(event) => {
              const nextValue = event.currentTarget.valueAsNumber
              if (Number.isFinite(nextValue)) {
                selectCircuitId(nextValue)
              }
            }}
          />
        </label>
        <span>{circuitIds.length} available circuits · URL parameter: sample</span>
      </div>
      {svg ? (
        <>
          <div
            className="srj23-preview"
            role="img"
            aria-label={
              "Circuit " + String(circuitId).padStart(3, "0") + " visualization"
            }
          >
            <div
              className="srj23-svg"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          </div>
          <div>Saved traces: {String(srj?.traces?.length ?? 0)}</div>
        </>
      ) : (
        <div>Missing SRJ for circuit {String(circuitId).padStart(3, "0")}.</div>
      )}
    </main>
  )
}
