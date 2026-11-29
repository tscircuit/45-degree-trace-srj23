import { readdir, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { AutoroutingPipelineSolver } from "@tscircuit/capacity-autorouter"
import { RootCircuit } from "@tscircuit/core"
import type { SimpleRouteJson } from "@tscircuit/core"
import { getSimpleRouteJsonFromCircuitJson } from "tscircuit"

type CircuitModule = { default: () => React.JSX.Element }
type Trace = NonNullable<SimpleRouteJson["traces"]>[number]

const circuitsDirectory = path.resolve("circuits")
const maximumTracesToRemove = 10
const minimumRemainingTraces = 5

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

const solve = (srj: SimpleRouteJson): SimpleRouteJson => {
  const solver = new AutoroutingPipelineSolver(srj as never)

  while (!solver.solved && !solver.failed) {
    solver.step()
  }
  if (solver.failed) {
    throw new Error("the autorouter could not solve the circuit")
  }
  return solver.getOutputSimpleRouteJson() as unknown as SimpleRouteJson
}

const assertNoSinglePointConnections = (
  srj: SimpleRouteJson,
): void => {
  const singlePointConnections = srj.connections.filter(
    (connection) => connection.pointsToConnect.length === 1,
  )

  if (singlePointConnections.length === 0) return

  const connectionNames = singlePointConnections
    .map((connection) => connection.name)
    .join(", ")
  throw new Error(
    `found ${singlePointConnections.length} single-point connection(s): ${connectionNames}`,
  )
}

const getTraceLength = (trace: Trace): number => {
  let length = 0

  for (let pointIndex = 1; pointIndex < trace.route.length; pointIndex += 1) {
    const start = trace.route[pointIndex - 1]
    const end = trace.route[pointIndex]
    if (start.route_type !== "wire" || end.route_type !== "wire") continue
    length += Math.hypot(end.x - start.x, end.y - start.y)
  }

  return length
}

const removeLongestTraces = (solvedSrj: SimpleRouteJson): SimpleRouteJson => {
  const traces = solvedSrj.traces ?? []
  const tracesToRemoveCount = Math.min(
    maximumTracesToRemove,
    traces.length - minimumRemainingTraces,
  )
  if (tracesToRemoveCount < 1) {
    throw new Error(
      `a sample needs more than ${minimumRemainingTraces} solved traces`,
    )
  }

  const traceIndexesToRemove = new Set(
    traces
      .map((trace, index) => ({ index, length: getTraceLength(trace) }))
      .sort((a, b) => b.length - a.length || a.index - b.index)
      .slice(0, tracesToRemoveCount)
      .map(({ index }) => index),
  )

  return {
    ...solvedSrj,
    traces: traces.filter((_, index) => !traceIndexesToRemove.has(index)),
  }
}

const generateSample = async (fileName: string): Promise<void> => {
  const modulePath = path.join(circuitsDirectory, fileName)
  const baseName = fileName.replace(/\.circuit\.tsx$/, "")
  const outputPath = path.join(
    circuitsDirectory,
    `${baseName}.circuit.srj.json`,
  )

  try {
    const unsolvedSrj = await renderCircuitModule(modulePath)
    assertNoSinglePointConnections(unsolvedSrj)
    const solvedSrj = solve(unsolvedSrj)
    const sample = removeLongestTraces(solvedSrj)
    await writeFile(outputPath, `${JSON.stringify(sample, null, 2)}\n`)
    const removedTraceCount =
      (solvedSrj.traces?.length ?? 0) - (sample.traces?.length ?? 0)
    console.log(
      `${baseName}: sample ready; removed ${removedTraceCount}; retained ${sample.traces?.length ?? 0}`,
    )
  } catch (error) {
    await rm(outputPath, { force: true })
    throw error
  }
}

const main = async (): Promise<void> => {
  const requestedFileNames = new Set(process.argv.slice(2))
  const circuitFileNames = (await readdir(circuitsDirectory))
    .filter((fileName) => fileName.endsWith(".circuit.tsx"))
    .filter(
      (fileName) =>
        requestedFileNames.size === 0 || requestedFileNames.has(fileName),
    )
    .sort()

  const missingFileNames = [...requestedFileNames].filter(
    (fileName) => !circuitFileNames.includes(fileName),
  )
  if (missingFileNames.length > 0) {
    throw new Error(
      `unknown circuit file(s): ${missingFileNames.join(", ")}`,
    )
  }

  let generatedCount = 0

  for (const fileName of circuitFileNames) {
    try {
      await generateSample(fileName)
      generatedCount += 1
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.log(`${fileName}: skipped (${message})`)
    }
  }
  console.log(`Generated ${generatedCount} partially routed sample(s).`)
}

void main()
