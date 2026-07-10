import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { AutoroutingPipelineSolver } from "@tscircuit/capacity-autorouter"
import { RootCircuit } from "@tscircuit/core"
import type { SimpleRouteJson, SimplifiedPcbTrace } from "@tscircuit/core"
import { getSimpleRouteJsonFromCircuitJson } from "tscircuit"
import ts from "typescript"

type CircuitModule = { default: () => React.JSX.Element }

const oldDatasetDirectory = "/home/ohmx/Documents/autorouting-dataset-01"
const oldCircuitDirectory = path.join(oldDatasetDirectory, "lib/circuit")
const outputDirectory = path.resolve("circuits")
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

const prepareTsxSource = (sourceText: string): string => {
  const sourceFile = ts.createSourceFile(
    "circuit.tsx",
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  )
  const transformer: ts.TransformerFactory<ts.SourceFile> = (context) => {
    const visit = (node: ts.Node): ts.VisitResult<ts.Node> => {
      if (
        ts.isImportDeclaration(node) &&
        ts.isStringLiteral(node.moduleSpecifier) &&
        node.moduleSpecifier.text === "lib/shouldAutorouterRun"
      ) {
        return []
      }
      if (
        ts.isJsxAttribute(node) &&
        ts.isIdentifier(node.name) &&
        node.name.text === "routingDisabled"
      ) {
        return ts.factory.createJsxAttribute(node.name, undefined)
      }
      return ts.visitEachChild(node, visit, context)
    }
    return (file) => ts.visitNode(file, visit) as ts.SourceFile
  }
  const result = ts.transform(sourceFile, [transformer])
  const transformedFile = result.transformed[0]
  result.dispose()
  return ts.createPrinter({ newLine: ts.NewLineKind.LineFeed }).printFile(
    transformedFile,
  )
}

const collectCircuit = async (
  fileName: string,
  sampleNumber: number,
): Promise<boolean> => {
  const oldModulePath = path.join(oldCircuitDirectory, fileName)
  const sourceText = await readFile(oldModulePath, "utf8")
  const originalSrj = await renderCircuitModule(oldModulePath)
  const qualifyingConnectionNames = findQualifyingConnectionNames(originalSrj)

  const hasNonQualifyingConnection =
    qualifyingConnectionNames.length < originalSrj.connections.length
  if (
    qualifyingConnectionNames.length === 0 ||
    (!hasNonQualifyingConnection && qualifyingConnectionNames.length < 2)
  ) {
    return false
  }

  const baseName = `circuit${String(sampleNumber).padStart(3, "0")}`
  const outputTsxPath = path.join(outputDirectory, `${baseName}.circuit.tsx`)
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
    traces: bakedTraces,
  }
  await writeFile(outputTsxPath, prepareTsxSource(sourceText))
  await writeFile(
    path.join(outputDirectory, `${baseName}.circuit.srj.json`),
    `${JSON.stringify(selectedSrj, null, 2)}\n`,
  )
  console.log(
    `${baseName}: baked ${bakedConnectionNames.length}; unresolved ${unresolvedConnectionNames.length}`,
  )
  return true
}

const main = async (): Promise<void> => {
  process.env.TSCIRCUIT_DATASET_DISABLE_AUTOROUTER = "true"
  await rm(outputDirectory, { recursive: true, force: true })
  await mkdir(outputDirectory, { recursive: true })

  const circuitFileNames = (await readdir(oldCircuitDirectory)).filter(
    (fileName) => fileName.endsWith(".tsx"),
  )
  let collectedCount = 0
  for (const fileName of circuitFileNames) {
    try {
      collectedCount += Number(await collectCircuit(fileName, collectedCount + 1))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.log(`${fileName}: skipped (${message})`)
    }
  }
  console.log(`Collected ${collectedCount} 45-degree routing problem(s).`)
}

void main()
