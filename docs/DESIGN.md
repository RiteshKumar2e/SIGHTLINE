# Design

## What we took from the reference

[Rover](https://rover.riteshkr.xyz/) was opened at desktop and phone size and used as a measure of quality, not copied.

| Seen there | Used here |
|---|---|
| Neutral paper colours and thin lines instead of shadows | Same idea, own palette |
| Drawing-like illustration with a technical purpose | Plan view of the road, stopping distance to scale |
| Few, clearly ranked text sizes | One title, one section size, body, note |
| One main action on each screen | Start, Analyse, Save |

Not taken: logo, colours, texts, page structure.

## System

| Part | Rule |
|---|---|
| Tokens | Colours, spacing (4, 8, 12, 16, 24, 40 px), sizes and breakpoints in `styles/variables.css` |
| Layout | Sidebar of 224 px, or 64 px when collapsed. Bottom navigation on phones. Content up to 1360 px |
| Corners | 4 px for controls, 6 px for panels |
| Elevation | Only for things that float: dialogs, messages, menus |
| Controls | 40 px high, at least 44 px on phones. One main button per area |
| Icons | One own set, one stroke width, always with a word or a label |
| Data | Every value has its unit and where it comes from: measured, estimated, assumed, entered |
| Charts | Drawn in SVG, direct labels, no decoration |
| Motion | Only where something changes. Off when the system asks for less motion |
| Files | One stylesheet per page, class names start with the page name. A test enforces both |

Colours, type and wording are in [the brand guidelines](../brand/BRAND_GUIDELINES.md).

## States

Every page has its own text for empty, loading, failed, not connected and refused, and says what to do next. Live
results older than 2.5 s disappear, so an old picture never looks current.
