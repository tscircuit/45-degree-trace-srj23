# Partially routed SRJ dataset

Routing samples for testing how an autorouter solves one missing trace when the
other traces are already solved.

Each solvable source in [`circuits/`](circuits/) produces a matching generated
SRJ. The generator does exactly three things:

1. Solve the complete circuit.
2. Remove one trace.
3. Save the sample, with all other solved traces left in place.

If the full router cannot solve a source, its old generated SRJ is removed so
the dataset cannot retain a stale sample.

Regenerate the dataset and its export index with:

```sh
bun run generate
```

Preview the generated SRJs in Cosmos with:

```sh
bun run cosmos
```

The `preview` fixture accepts a numeric circuit ID and shows the partial routing
sample.
