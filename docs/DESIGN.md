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
| Tokens | Colours, spacing (8, 12, 16, 24 px), sizes and breakpoints in `styles/variables.css` |
| Shell | Dark green navigation rail of 232 px, grouped as Monitor, Analyse, Records, System, or 68 px when collapsed. White header with the path and the state of monitoring, database and backend. Green header and bottom navigation on phones |
| Layout | Content up to 1640 px. Two blocks side by side share one gap. Dark surfaces are kept for camera pictures and the rail |
| Panels | `components/Panel.tsx`: a title row and a body. Status, figures and tables without a need for a frame stand without one |
| Corners | 4 px for controls, 6 px for panels |
| Elevation | Only for things that float: dialogs, messages, menus |
| Controls | 40 px high, at least 44 px on phones. One main button per area |
| Icons | One own set, one stroke width, always with a word or a label |
| Data | Every value has its unit and where it comes from: measured, estimated, assumed, entered |
| Charts | Drawn in SVG, direct labels, no decoration |
| Type alignment | Overpass sits high in its line. `styles/fonts.css` sets ascent and descent so capitals line up with icons |
| Motion | Only where something changes. Off when the system asks for less motion |
| Files | One stylesheet per page, class names start with the page name. A test enforces both |

Colours, type and wording are in [the brand guidelines](../brand/BRAND_GUIDELINES.md).

## Each page has its own shape

| Page | Shape | What comes first |
|---|---|---|
| Overview | Console and readiness list, instrument strip, activity | Whether monitoring runs and what would stop it |
| Live Monitoring | Console with status line, picture, figures and controls, side panel | The picture. The side panel holds the setup before the start and the assessment after it |
| Video Inspection | Workspace: frame, timeline, assessment, tabs | The frame and what it means |
| Safe Speed | Result band over the full width, then inputs and what they rest on | The speed, its confidence, and what is not known |
| Risk Analysis | Events with the evidence beside them | The events |
| Road Geometry | Drawing sheet: picture and distance chart, plan view | The shape of the road |
| Reports | Register, and one document per session with headings in a side column | The sessions |
| Settings | Section list on the left, one form | Who a setting applies to |
| About | Document with contents list | The result of the final check: 90 % intended, 72 % held |

A live picture is shown only on the device that runs the session. The Overview can open the local camera on request, to
aim it. That preview stays in the browser. A reading that does not exist is written as "No reading" with the reason,
never as 0.

## States

Every page has its own text for empty, loading, failed, not connected and refused, and says what to do next. Live
results older than 2.5 s disappear, so an old picture never looks current.
