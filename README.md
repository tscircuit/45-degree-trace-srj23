# 45-degree-trace-srj23

Programmatically collected 45-degree routing problems from
`/home/ohmx/Documents/autorouting-dataset-01`.

Each pair in [`circuits/`](circuits/) contains:

- a copied TSX with every original connection retained; and
- a matching SRJ with every Pipeline-7-verified 45-degree trace baked in.
  Connections without a qualifying 45-degree route remain unresolved. If all
  connections qualify, one is deliberately left unresolved so the sample
  remains a routing problem.

Regenerate the dataset with:

```sh
bun run collect
```

Preview the saved SRJs in Cosmos with:

```sh
bun run cosmos
```

The single `preview` fixture follows the original dataset’s numeric circuit-ID
control: use the input to switch among the generated SRJs.

The collector renders each source TSX with routing disabled and routes every
connection independently with Pipeline 7. It bakes every route that contains
only horizontal, vertical, and 45-degree segments while retaining all other
connections for the router to solve.
