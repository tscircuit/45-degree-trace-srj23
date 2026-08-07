# Partially routed SRJ dataset

Routing samples for testing how an autorouter solves missing traces when other
traces are already solved.

Each solvable source in [`circuits/`](circuits/) produces a matching generated
SRJ. The generator:

1. Removes connections with fewer than two physical endpoints because they do
   not require routing.
2. Solves the complete circuit.
3. Ranks traces by their routed wire length.
4. Removes up to ten of the longest traces while retaining at least five.
5. Saves the partial routing sample.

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
