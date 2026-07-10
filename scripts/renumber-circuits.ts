import { readdir, rename } from "node:fs/promises"
import path from "node:path"

const circuitsDirectory = path.resolve("circuits")

const getCircuitBaseNames = async (): Promise<string[]> => {
  const fileNames = await readdir(circuitsDirectory)
  const baseNames = fileNames
    .filter((fileName) => fileName.endsWith(".circuit.srj.json"))
    .map((fileName) => fileName.replace(".circuit.srj.json", ""))
    .sort()

  for (const baseName of baseNames) {
    if (!fileNames.includes(`${baseName}.circuit.tsx`)) {
      throw new Error(`Missing TSX pair for ${baseName}`)
    }
  }
  return baseNames
}

const main = async (): Promise<void> => {
  const baseNames = await getCircuitBaseNames()

  for (let index = 0; index < baseNames.length; index += 1) {
    const baseName = baseNames[index]
    const temporaryBaseName = `.renumber-${index}`
    await rename(
      path.join(circuitsDirectory, `${baseName}.circuit.tsx`),
      path.join(circuitsDirectory, `${temporaryBaseName}.circuit.tsx`),
    )
    await rename(
      path.join(circuitsDirectory, `${baseName}.circuit.srj.json`),
      path.join(circuitsDirectory, `${temporaryBaseName}.circuit.srj.json`),
    )
  }

  for (let index = 0; index < baseNames.length; index += 1) {
    const temporaryBaseName = `.renumber-${index}`
    const sequentialBaseName = `circuit${String(index + 1).padStart(3, "0")}`
    await rename(
      path.join(circuitsDirectory, `${temporaryBaseName}.circuit.tsx`),
      path.join(circuitsDirectory, `${sequentialBaseName}.circuit.tsx`),
    )
    await rename(
      path.join(circuitsDirectory, `${temporaryBaseName}.circuit.srj.json`),
      path.join(circuitsDirectory, `${sequentialBaseName}.circuit.srj.json`),
    )
  }

  console.log(`Renumbered ${baseNames.length} circuit pairs from 001 to ${String(baseNames.length).padStart(3, "0")}.`)
}

void main()
