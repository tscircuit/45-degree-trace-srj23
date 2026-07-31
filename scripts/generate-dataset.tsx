import { readdir, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { AutoroutingPipelineSolver } from "@tscircuit/capacity-autorouter"
import { RootCircuit } from "@tscircuit/core"
import type { SimpleRouteJson } from "@tscircuit/core"
import { getSimpleRouteJsonFromCircuitJson } from "tscircuit"

type CircuitModule = { default: () => React.JSX.Element }

const circuitsDirectory = path.resolve("circuits")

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

const removeOneTrace = (solvedSrj: SimpleRouteJson): SimpleRouteJson => {
  const traces = solvedSrj.traces ?? []
  if (traces.length < 2) {
    throw new Error("a sample needs at least two solved traces")
  }

  return {
    ...solvedSrj,
    traces: traces.slice(0, -1),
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
    const solvedSrj = solve(unsolvedSrj)
    const sample = removeOneTrace(solvedSrj)
    await writeFile(outputPath, `${JSON.stringify(sample, null, 2)}\n`)
    console.log(`${baseName}: sample ready`)
  } catch (error) {
    await rm(outputPath, { force: true })
    throw error
  }
}

const main = async (): Promise<void> => {
  const circuitFileNames = (await readdir(circuitsDirectory))
    .filter((fileName) => fileName.endsWith(".circuit.tsx"))
    .sort()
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
