# Connector indices

A connection names its two ends by node id and picks the port by position:

```json
{ "fromNode": "1", "fromIndex": 0, "toNode": "2", "toIndex": 2 }
```

| Key | Meaning |
| --- | --- |
| `fromNode` | Id of the node whose output drives the wire. |
| `fromIndex` | Position in that node's **hydrated output list**. |
| `toNode` | Id of the node that receives the value. |
| `toIndex` | Position in that node's **hydrated input list**. |

The index is **not** the connector id. `core.print` has the connector ids `enabled`, `title` and
`in0`, and their indices are `0`, `1`, `2`.

## Why "hydrated"

Hydration is the step that copies a type's connector list onto the node instance when the document
loads. Before it a node has no ports at all, so an index cannot be checked and a connection cannot be
validated — which is why the loader keeps a connection whose endpoint still has no ports, and why a
hand-written document must be read with a definition lookup installed.

For a type whose connector set is fixed, the hydrated list is the declaration order and the generated
reference shows it directly:

```
docs/dev/nodes/generated/core.md

## `core.print`
### Connectors
| Index | Id | Direction | Name | Types | Initial types |
| 0 | `enabled` | in | Enabled | `bool` | `bool` |
| 1 | `title` | in | Title | `string` | `string` |
| 2 | `in0` | in | Value | `any` | `any` |
```

## Hiding never renumbers

A dropdown that declares `affectsInputs` can hide an input, and hiding it does **not** shift the
indices of the ports around it: the index is a slot in the declaration, so input `1` is input `1`
whether or not the selected option shows it. Two cells of the generated page answer the visibility
half of the question:

- the *Shown for* column of the **Connectors** table lists, per input, the selections
  (`control=value`) that leave it visible — `always` when no option hides it;
- the **Options** block prints, per option value, the ports that option shows together with their
  indices (`0 in0`, `1 in1`).

Read them in the order they are printed: set the control value first, take the port indices that
option shows, then write the wire. A port the option hides is not a port for that node — the panel
draws nothing there — even though its index stays reserved.

A wrong index and a wrong option value are therefore two different mistakes with two verdicts, and
they name different things: one reports a position the hydrated list does not have, the other names
the port and the control value that hide it. A `multi-dropdown` never hides a port — it adds values
to one — so no visibility verdict involves it.

## Caveat: connectors that depend on a control

A few types build their connector list from a control value (`affectsInputs`, `affectsOutputs`,
`typeInputSources`) — the math node grows an input per operand, a select node grows one per option. The
generated page flags those types in one line and its table describes the declaration, not every
variant:

> The connector set depends on `operation`: an option of that control adds or removes connectors, so
> the indices above describe the declaration and not every option. Take the index from the hydrated
> node when in doubt.

For such a node, set the control values first, then count the ports the type produces for those
values, then write the connection. Re-run the validator after changing a control on a node that has
connections: shifting indices are exactly the damage the checker exists to catch.

## How the check reads them

`npm run validate:collection-json` reports a missing endpoint, an index outside the hydrated port
list, and a wire into a port the selected control value hides — the first two with the port count it
judged against, the third with the port and the control that hide it:

```
graph-1 → connection 1:0 → 9:2 → to-node 9 does not exist
graph-1 → connection 1:0 → 2:5 → toIndex 5 is outside the 3 inputs of core.print
graph-1 → connection 1:0 → 4:1 → input "index" is hidden by control "setType" = "fill", which shows in, value, start, width
```

The first two are structural: the endpoint or the position does not exist. The third is a value
problem — the index exists, but not for the option the document selected — so fixing it means
changing a control value, not renumbering a wire.

Write the nodes first and the connections last, then let the validator be the judge.
