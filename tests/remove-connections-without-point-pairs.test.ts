import { expect, test } from "bun:test"
import type { SimpleRouteJson } from "@tscircuit/core"
import { removeConnectionsWithoutPointPairs } from "../scripts/generate-dataset"

test("removes connections that cannot produce a routing point pair", () => {
  const srj = {
    connections: [
      { name: "empty", pointsToConnect: [] },
      {
        name: "single",
        pointsToConnect: [{ x: 0, y: 0, layer: "top" }],
      },
      {
        name: "routable",
        pointsToConnect: [
          { x: 0, y: 0, layer: "top" },
          { x: 1, y: 0, layer: "top" },
        ],
      },
    ],
  } as SimpleRouteJson

  const filteredSrj = removeConnectionsWithoutPointPairs(srj)

  expect(filteredSrj.connections.map((connection) => connection.name)).toEqual(
    ["routable"],
  )
  expect(srj.connections).toHaveLength(3)
})
