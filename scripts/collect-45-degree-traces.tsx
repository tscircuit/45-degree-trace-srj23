import { readdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { AutoroutingPipelineSolver } from "@tscircuit/capacity-autorouter"
import { RootCircuit } from "@tscircuit/core"
import type { SimpleRouteJson, SimplifiedPcbTrace } from "@tscircuit/core"
import { getSimpleRouteJsonFromCircuitJson } from "tscircuit"
import { addTraceConnectivityMetadata } from "../lib/add-trace-connectivity-metadata"

type CircuitModule = { default: () => React.JSX.Element }

const circuitsDirectory = path.resolve("circuits")
const tolerance = 1e-6

const isOctilinear45DegreeTrace = (trace: SimplifiedPcbTrace): boolean => {
  let hasDiagonalSegment = false
  const wirePoints = trace.route.filter(
    (routePoint) => routePoint.route_type === "wire",
  )

  for (let pointIndex = 1; pointIndex < wirePoints.length; pointIndex += 1) {
    const previousPoint = wirePoints[pointIndex - 1]
    const point = wirePoints[pointIndex]
    const deltaX = Math.abs(point.x - previousPoint.x)
    const deltaY = Math.abs(point.y - previousPoint.y)
    const isHorizontalOrVertical = deltaX < tolerance || deltaY < tolerance
    const isDiagonal =
      deltaX >= tolerance && Math.abs(deltaX - deltaY) < tolerance

    if (!isHorizontalOrVertical && !isDiagonal) {
      return false
    }
    hasDiagonalSegment ||= isDiagonal
  }

  return hasDiagonalSegment
}

const renderCircuitModule = async (
  modulePath: string,
): Promise<SimpleRouteJson> => {
  const moduleUrl = `${pathToFileURL(modulePath).href}?v=${Date.now()}`
  const { default: Circuit } = (await import(moduleUrl)) as CircuitModule
  const circuit = new RootCircuit()
  circuit.schematicDisabled = true
  circuit.add(<Circuit />)
  await circuit.renderUntilSettled()
  const { simpleRouteJson } = getSimpleRouteJsonFromCircuitJson({
    circuitJson: circuit.getCircuitJson(),
  })
  return simpleRouteJson
}

const solveConnection = (
  srj: SimpleRouteJson,
  connectionName: string,
): SimplifiedPcbTrace | null => {
  const isolatedSrj: SimpleRouteJson = {
    ...structuredClone(srj),
    connections: srj.connections.filter(
      (connection) => connection.name === connectionName,
    ),
  }
  const solver = new AutoroutingPipelineSolver(isolatedSrj as never)

  while (!solver.solved && !solver.failed) {
    solver.step()
  }
  if (solver.failed) {
    return null
  }
  return (
    (solver
      .getOutputSimpleRouteJson()
      .traces?.find((trace) => trace.connection_name === connectionName) ?? null
    ) as SimplifiedPcbTrace | null
  )
}

const findQualifyingConnectionNames = (
  srj: SimpleRouteJson,
): string[] =>
  srj.connections
    .map((connection) => {
      const trace = solveConnection(srj, connection.name)
      return trace && isOctilinear45DegreeTrace(trace)
        ? connection.name
        : null
    })
    .filter((connectionName): connectionName is string => connectionName !== null)

const collectCircuit = async (
  fileName: string,
): Promise<boolean> => {
  const modulePath = path.join(circuitsDirectory, fileName)
  const originalSrj = await renderCircuitModule(modulePath)
  const qualifyingConnectionNames = findQualifyingConnectionNames(originalSrj)

  const hasNonQualifyingConnection =
    qualifyingConnectionNames.length < originalSrj.connections.length
  if (
    qualifyingConnectionNames.length === 0 ||
    (!hasNonQualifyingConnection && qualifyingConnectionNames.length < 2)
  ) {
    return false
  }

  const baseName = fileName.replace(/\.circuit\.tsx$/, "")
  const bakedConnectionNames = hasNonQualifyingConnection
    ? qualifyingConnectionNames
    : qualifyingConnectionNames.slice(0, -1)
  const bakedTraces = bakedConnectionNames.map((connectionName) => {
    const trace = solveConnection(originalSrj, connectionName)
    if (!trace || !isOctilinear45DegreeTrace(trace)) {
      throw new Error(`${fileName} could not bake ${connectionName}`)
    }
    return trace
  })
  const unresolvedConnectionNames = originalSrj.connections
    .filter((connection) => !bakedConnectionNames.includes(connection.name))
    .map((connection) => connection.name)
  const selectedSrj: SimpleRouteJson = {
    ...originalSrj,
    traces: addTraceConnectivityMetadata(
      bakedTraces,
      originalSrj.connections,
    ),
  }
  await writeFile(
    path.join(circuitsDirectory, `${baseName}.circuit.srj.json`),
    `${JSON.stringify(selectedSrj, null, 2)}\n`,
  )
  console.log(
    `${baseName}: baked ${bakedConnectionNames.length}; unresolved ${unresolvedConnectionNames.length}`,
  )
  return true
}

const main = async (): Promise<void> => {
  const circuitFileNames = (await readdir(circuitsDirectory))
    .filter((fileName) => fileName.endsWith(".circuit.tsx"))
    .sort()
  let collectedCount = 0
  for (const fileName of circuitFileNames) {
    try {
      collectedCount += Number(await collectCircuit(fileName))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.log(`${fileName}: skipped (${message})`)
    }
  }
  console.log(`Collected ${collectedCount} 45-degree routing problem(s).`)
}

void main()
