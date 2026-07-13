# 45-degree-trace-srj23

45-degree routing problems, stored entirely in this repository.

Each pair in [`circuits/`](circuits/) contains:

- a local TSX circuit source with every original connection retained; and
- a matching SRJ with every Pipeline-7-verified 45-degree trace baked in.
  Each baked trace declares its already-connected point group in `connectsTo`.
  Connections without a qualifying 45-degree route remain unresolved. If all
  connections qualify, one is deliberately left unresolved so the sample
  remains a routing problem.

Refresh the saved SRJs from the local TSX sources with:

```sh
bun run collect
```

Generate the root SRJ export index with:

```sh
bun run generate:index
```

It writes only `index.js`, which exports each local SRJ by its circuit name.

Preview the saved SRJs in Cosmos with:

```sh
bun run cosmos
```

The single `preview` fixture follows the original dataset’s numeric circuit-ID
control: use the input to switch among the generated SRJs.

The collector reads only `circuits/*.circuit.tsx`; it never deletes or rewrites
those sources. It renders each circuit and routes every connection independently
with Pipeline 7. It bakes every route that contains only horizontal, vertical,
and 45-degree segments while retaining all other connections for the router to
solve.
