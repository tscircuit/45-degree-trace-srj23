import type {
  SimpleRouteConnection,
  SimplifiedPcbTrace,
} from "@tscircuit/core"

type ConnectionPoint = SimpleRouteConnection["pointsToConnect"][number]
type WireRoutePoint = Extract<
  SimplifiedPcbTrace["route"][number],
  { route_type: "wire" }
>

const traceEndpointMatchTolerance = 0.001

const getConnectionPointAtTraceEndpoint = (
  endpoint: WireRoutePoint,
  connectionPoints: ConnectionPoint[],
): ConnectionPoint | undefined => {
  const matchTolerance = Math.max(
    traceEndpointMatchTolerance,
    endpoint.width / 2,
  )
  let bestPoint: ConnectionPoint | undefined
  let bestPointUsesEndpointLayer = false
  let bestDistance = Infinity

  for (const point of connectionPoints) {
    const pointUsesEndpointLayer =
      point.layers?.includes(endpoint.layer) ?? point.layer === endpoint.layer
    const pointDistance = Math.hypot(point.x - endpoint.x, point.y - endpoint.y)
    if (pointDistance > matchTolerance) continue
    if (
      !bestPoint ||
      (pointUsesEndpointLayer && !bestPointUsesEndpointLayer) ||
      (pointUsesEndpointLayer === bestPointUsesEndpointLayer &&
        pointDistance < bestDistance)
    ) {
      bestPoint = point
      bestPointUsesEndpointLayer = pointUsesEndpointLayer
      bestDistance = pointDistance
    }
  }

  return bestPoint
}

const getTraceEndpointPointIds = (
  trace: SimplifiedPcbTrace,
  connection: SimpleRouteConnection,
): [string, string] => {
  const wireRoutePoints = trace.route.filter(
    (routePoint): routePoint is WireRoutePoint =>
      routePoint.route_type === "wire",
  )
  const firstWirePoint = wireRoutePoints[0]
  const lastWirePoint = wireRoutePoints.at(-1)
  const startPoint = firstWirePoint
    ? getConnectionPointAtTraceEndpoint(
        firstWirePoint,
        connection.pointsToConnect,
      )
    : undefined
  const endPoint = lastWirePoint
    ? getConnectionPointAtTraceEndpoint(
        lastWirePoint,
        connection.pointsToConnect,
      )
    : undefined

  if (!startPoint?.pointId || !endPoint?.pointId || startPoint === endPoint) {
    throw new Error(`Could not identify endpoints for ${trace.pcb_trace_id}`)
  }

  return [startPoint.pointId, endPoint.pointId]
}

export const addTraceConnectivityMetadata = (
  traces: SimplifiedPcbTrace[],
  connections: SimpleRouteConnection[],
): SimplifiedPcbTrace[] => {
  const connectionByName = new Map(
    connections.map((connection) => [connection.name, connection]),
  )
  const traceEndpoints = traces.map((trace) => {
    const connection = trace.connection_name
      ? connectionByName.get(trace.connection_name)
      : undefined
    if (!connection) {
      throw new Error(`No connection found for ${trace.pcb_trace_id}`)
    }
    return getTraceEndpointPointIds(trace, connection)
  })
  const parent = new Map<string, string>()
  const find = (pointId: string): string => {
    const currentParent = parent.get(pointId) ?? pointId
    if (currentParent === pointId) {
      parent.set(pointId, pointId)
      return pointId
    }
    const root = find(currentParent)
    parent.set(pointId, root)
    return root
  }
  const union = (firstPointId: string, secondPointId: string): void => {
    const firstRoot = find(firstPointId)
    const secondRoot = find(secondPointId)
    if (firstRoot !== secondRoot) {
      parent.set(secondRoot, firstRoot)
    }
  }

  for (const [startPointId, endPointId] of traceEndpoints) {
    union(startPointId, endPointId)
  }

  const pointIdsByRoot = new Map<string, string[]>()
  for (const pointId of parent.keys()) {
    const root = find(pointId)
    const pointIds = pointIdsByRoot.get(root) ?? []
    pointIds.push(pointId)
    pointIdsByRoot.set(root, pointIds)
  }

  return traces.map((trace, traceIndex) => ({
    ...trace,
    connectsTo: pointIdsByRoot.get(find(traceEndpoints[traceIndex]![0]))!,
  }))
}
