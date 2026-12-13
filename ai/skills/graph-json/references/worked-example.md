# Worked example

A complete document: a constant feeds a print node, through the print node's `in0` input — index `2` of
its three inputs. Everything else is the smallest legal envelope.

Both type ids come from the core package page,
[docs/dev/nodes/generated/core.md](../../../../docs/dev/nodes/generated/core.md): `core.const` declares one
output (`out0`, index `0`), `core.print` three inputs (`enabled`, `title`, `in0`). The
`controlValues` map below is that page's **Default control values** block for `core.const` with one
number changed; `core.print` declares no controls, so its map is `{}`.

## The document

```json
{
    "id": "0bd1e2f4-1a2b-4c3d-8e9f-0a1b2c3d4e5f",
    "title": "Threshold demo",
    "targetId": "generic_micropython",
    "deviceRuntimeId": "general",
    "version": {
        "major": 1,
        "minor": 0,
        "patch": 0,
        "dirty": { "major": false, "minor": false, "patch": false }
    },
    "webAssetGenerationMode": "compressed",
    "metadata": {
        "description": "Prints a threshold.",
        "tags": ["demo"],
        "author": "Christian Perwass",
        "licence": "GPL3.0",
        "licenceUrl": "",
        "source": ""
    },
    "graphs": [
        {
            "id": "graph-1",
            "name": "Main",
            "executionType": "continuous",
            "enabled": true,
            "triggerName": "",
            "signalNames": [],
            "signalMode": "any",
            "runOnStart": true,
            "triggerIntervalMs": 500,
            "highlightColor": "#5b7fc7",
            "nodes": [
                {
                    "id": "1",
                    "type": "core.const",
                    "userName": null,
                    "x": 80,
                    "y": 120,
                    "width": 180,
                    "collapsed": false,
                    "controlValues": {
                        "valueMode": "custom",
                        "valueType": "float",
                        "floatValue": 21.5,
                        "intValue": 50,
                        "boolValue": false,
                        "stringValue": "Hello",
                        "specialValue": "pi"
                    },
                    "inputDefaults": {}
                },
                {
                    "id": "2",
                    "type": "core.print",
                    "userName": { "en": "Console" },
                    "x": 400,
                    "y": 120,
                    "width": 150,
                    "collapsed": false,
                    "controlValues": {},
                    "inputDefaults": {}
                }
            ],
            "connections": [
                { "fromNode": "1", "fromIndex": 0, "toNode": "2", "toIndex": 2 }
            ],
            "documentationAreas": [],
            "viewportConfig": { "translateX": 0, "translateY": 0, "scale": 1 }
        }
    ],
    "activeGraphIdx": 0,
    "history": null
}
```

## The check

```bash
npm run validate:collection-json -- threshold-demo.json
```

```
ok
```

Exit code `0`. A single mistake turns that into one line and exit code `1` — for example the wire
aimed at an index the print node does not have:

```
graph-1 → connection 1:0 → 2:5 → toIndex 5 is outside the 3 inputs of core.print
```

## Reusing it

- Change `id`, `title` and `metadata` to describe the new document; keep the rest of the envelope.
- Add nodes by copying one record and changing `id`, `type`, `x`, `y` and `controlValues`. Keep the nine
  keys and their order.
- Point a connection at a different port by changing its index, not its id.
- If the document is going to ship as a demo, it belongs in the demo folder, which is generated: adjust
  the source and run `npm run generate:demo-documents` instead of writing the file by hand.

The test suite validates this document, so an example that drifts from the format fails the build.
