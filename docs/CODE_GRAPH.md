# Code graph

`graph.json`, `graph.html` and `GRAPH_REPORT.md` in the root come from the global Graphify installation. They describe
code only, from its syntax, without a language model. Open `graph.html` in a browser to explore.

Refresh after larger changes:

```powershell
graphify update .
Copy-Item graphify-out/graph.json, graphify-out/graph.html, graphify-out/GRAPH_REPORT.md .
```

Useful questions:

```powershell
graphify explain "LiveSession"                      # who uses it, what it uses
graphify affected "HistoryWriter"                   # what a change could break
graphify path "LiveSession" "HistoryWriter"           # how two parts are connected
```

The graph shows structure. Whether a change is right is shown by the tests.
