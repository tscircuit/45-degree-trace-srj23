import { readdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import type { SimpleRouteJson } from "@tscircuit/core"
import { addTraceConnectivityMetadata } from "../lib/add-trace-connectivity-metadata"

const circuitsDirectory = path.resolve("circuits")

const main = async (): Promise<void> => {
  const srjFileNames = (await readdir(circuitsDirectory))
    .filter((fileName) => fileName.endsWith(".circuit.srj.json"))
    .sort()
  let traceCount = 0

  for (const fileName of srjFileNames) {
    const filePath = path.join(circuitsDirectory, fileName)
    const srj = JSON.parse(await readFile(filePath, "utf8")) as SimpleRouteJson
    const inputTraces = srj.traces ?? []
    const traces = addTraceConnectivityMetadata(
      inputTraces,
      srj.connections,
    )
    traceCount += traces.length

    await writeFile(
      filePath,
      `${JSON.stringify({ ...srj, traces }, null, 2)}\n`,
    )
  }

  console.log(
    `Added connectivity metadata to ${traceCount} trace(s) across ${srjFileNames.length} SRJ(s).`,
  )
}

void main()
