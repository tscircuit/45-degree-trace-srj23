import { readdir, writeFile } from "node:fs/promises"
import path from "node:path"

const circuitsDirectory = path.resolve("circuits")
const srjFileSuffix = ".circuit.srj.json"

const toCircuitName = (srjFileName: string): string =>
  srjFileName.slice(0, -srjFileSuffix.length)

const main = async (): Promise<void> => {
  const srjFileNames = (await readdir(circuitsDirectory))
    .filter((fileName) => fileName.endsWith(srjFileSuffix))
    .sort()

  if (srjFileNames.length === 0) {
    throw new Error(`No SRJ files found in ${circuitsDirectory}`)
  }

  const indexSource = srjFileNames
    .map((srjFileName) => {
      const circuitName = toCircuitName(srjFileName)
      return `export { default as ${circuitName} } from "./circuits/${srjFileName}" with { type: "json" }`
    })
    .join("\n")

  await writeFile(path.resolve("index.js"), `${indexSource}\n`)
  console.log(`Generated index.js with ${srjFileNames.length} SRJ exports`)
}

void main()
