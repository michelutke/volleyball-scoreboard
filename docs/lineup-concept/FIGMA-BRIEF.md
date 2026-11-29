# Startaufstellung: Figma brief for design agents

Figma file: https://www.figma.com/design/Ypyg22EIVNkVnkptQQ2gDX (fileKey `Ypyg22EIVNkVnkptQQ2gDX`).
Call `create_session` with that key first and pass the returned `sessionId` to every Figma tool.
Load the skills `figma:figma-use` and `figma:figma-generate-design` before the first `use_figma`
call and pass `skillNames: "figma-use,figma-generate-design"`.

## The feature

Scorely is a Swiss volleyball scoring web app. Scorers run the match from a control page on a
phone. The stream shows a score bug overlay. New: the starting lineup ("Startaufstellung") of both
teams is entered by the scorers and shown in the stream.

Requirements from the owner:

- Entered by the scorers in the control page, also by guest scorers (share link).
- Adjustable per set, and easy to carry over from the previous set.
- Two directions, both fully designed so the owner can choose:
  - A: names and numbers only (six starters plus libero).
  - B: positions I to VI covered cleanly, libero visible.
- As simple as possible. One scorer, a phone, a short set break, reading the coach's lineup card.
- At least three variants per idea, then self-critique rounds. Keep every variant on the canvas.
- Open questions: design both answers and write the question down.

Facts:

- Swiss Volley API has no per game nomination. `GET /indoor/teams/{teamId}` returns the roster:
  `players[]` with `firstName`, `lastName`, `number`, `position`, `isCaptain`, `image`. `number`,
  `position`, `image` can be null. Whether the opponent's roster is readable is unverified, so
  manual entry (number, optional name) is a full path, not a corner case.
- Volleyball: seen from the own baseline looking at the net, front row left to right is IV III II,
  back row left to right is V VI I. Position I serves. Rotation is clockwise. The libero is outside
  the six, up to two liberos. On a court with both teams the far half is rotated by 180 degrees.
  With the net vertical in the middle, home on the left: home back column top to bottom V VI I,
  home front column (at the net) top to bottom IV III II; guest front column top to bottom
  II III IV, guest back column top to bottom I VI V.
- The overlay already knows a pause state (timeout, set break, finished). There is no state before
  the match yet. Guests cannot open the control link before the match is started today; that is a
  required backend change, list it, do not design around it.

## Owner's priorities (added later, they win over the rest)

- Scoring must keep working exactly as today. The lineup is an addition and never gets in the way
  of the score: nothing blocks, covers or delays the score buttons while a set runs.
- As simple as possible.
- Overlays in the CLASSIC scoreboard style (`src/lib/components/scoreboards/Classic.svelte` in the
  scoring repo), the layout the owner uses most. Where Classic conflicts with the brand notes
  below, Classic wins for the overlays.
- Use the `unslop:unslop` skill on every design.

## Brand (must follow)

- Colours (bound variables exist in the file, collection "Brand"): ink `#0a0a0a`, paper `#f5f3ee`,
  pulse red `#ff3d2e` (small accents only: serve dot, LIVE, one hero), cool blue `#1d4ed8`
  (set point, links, here also libero), greys 900 `#111111`, 850 `#161616`, 800 `#1c1c1c`,
  700 `#2a2a2a`, 500 `#6b6b6b`, 300 `#c8c5bd`, 100 `#ebe8e1`, warning `#eab308`, success
  `#22c55e`, error `#ef4444`.
- Square UI: corner radius 0 everywhere. Pills only for a primary CTA and LIVE.
- Type: Inter (Regular, Medium, Semi Bold, Bold, Extra Bold; "Semi Bold" and "Extra Bold" with a
  space). Numbers, scores, kickers in JetBrains Mono (Regular, Medium, Bold), tabular.
  Team names caps, Inter Extra Bold.
- Stream overlay: score bug top left at 96,54 on 1920x1080 (native 436x128: paper mark cell 64
  wide, team rows on ink, sets cell on `#2a2a2a`, points cell `#161616`). Safe area 16:9 is 5 %
  inset. 9:16 (1080x1920): top 240 and bottom 480 px stay clear, bug at 64,240. Never cover the
  middle of the court. Nothing blinks. Banners slide out from under the bug.
- Copy rules: never use middle dots as separators, never use em dashes or en dashes. Control page
  copy is German with Swiss spelling (ss instead of sharp s: "Schliessen", "gross"). Overlay labels
  are English today ("SET POINT", "TIMEOUT"); show the lineup overlay title in both German
  ("Startaufstellung") and English ("Starting six") where it helps the decision.

## Sample data (use everywhere, same players)

Home VBC Thun: 1 Lea Brunner, 3 Nina Aeschlimann (captain), 5 Sara Zürcher, 7 Jana von Allmen,
8 Mia Kaufmann, 9 Alina Wüthrich, 11 Elin Schneider-Oberholzer (long name on purpose),
12 Noemi Gerber (libero), 14 Lara Stucki, 15 Chiara Bieri, 17 Livia Moser, Fiona Hofer (no number).
Home start set 1: I 9, II 3, III 7, IV 5, V 8, VI 11, libero 12.

Guest Volley Bern (roster not loaded, numbers only in the worst case): start I 4, II 10, III 2,
IV 13, V 6, VI 21, libero 18. Names when known: 4 Meier, 10 Keller, 2 Baumann, 13 Frei,
6 Graf, 21 Roth, 18 Suter.

## Pages (ids)

| Page | id | Status |
|---|---|---|
| 00 Lies mich | `0:1` | empty |
| 01 Eingabe A Liste | `1:2` | done: A1 tap from roster, A2 type six numbers, A3 number tile grid |
| 02 Eingabe B Positionen | `1:3` | done: B1 tap the court, B2 type numbers I to VI with preview, B3 player then cell |
| 03 Satz zu Satz | `1:4` | see STATE.md |
| 04 Overlay A Liste | `1:5` | see STATE.md |
| 05 Overlay B Positionen | `1:6` | see STATE.md |
| 06 Runde 2 Empfehlung | `1:7` | see STATE.md |
| 07 Entscheide und Fragen | `1:8` | see STATE.md |

Page conventions (match pages 01 and 02): page background `{r:0.92,g:0.91,b:0.88}`; a page title
(Inter Extra Bold 40, ink) at y -150 and a one or two line subtitle (16, ink) below it; variants
side by side from x 0, each followed by a paper note card (title, idea, "Dafür" list, "Dagegen"
list). Phone frames are 390 wide on ink. Overlay frames are 1920x1080 (and 1080x1920) with a
dark court backdrop, placed with 120 px gaps, the note card to the right or below. Name every
frame by its variant id and title, for example "C2 Frage in der Satzpause".

## Helper preamble

No state survives between `use_figma` calls, so paste this at the top of every script. It gives
bound colour paints `P(key)`, text `T(str, opts)` and auto layout frames `F('H'|'V', opts, kids)`.

```js
const V={ink:'VariableID:1:10',paper:'VariableID:1:11',pulse:'VariableID:1:12',cool:'VariableID:1:13',g900:'VariableID:1:14',g850:'VariableID:1:15',g800:'VariableID:1:16',g700:'VariableID:1:17',g500:'VariableID:1:18',g300:'VariableID:1:19',g100:'VariableID:1:20',warn:'VariableID:1:21',ok:'VariableID:1:22',err:'VariableID:1:23',court:'VariableID:1:24'};
const vv={};for(const k in V)vv[k]=await figma.variables.getVariableByIdAsync(V[k]);
const P=(k,o=1)=>[figma.variables.setBoundVariableForPaint({type:'SOLID',color:{r:0,g:0,b:0},opacity:o},'color',vv[k])];
for(const s of ['Regular','Medium','Semi Bold','Bold','Extra Bold'])await figma.loadFontAsync({family:'Inter',style:s});
for(const s of ['Regular','Medium','Bold'])await figma.loadFontAsync({family:'JetBrains Mono',style:s});
const T=(str,{s=14,w='Regular',c='paper',mono=false,up=false,ls=0,lh,width,align,o=1}={})=>{const t=figma.createText();t.fontName={family:mono?'JetBrains Mono':'Inter',style:w};t.characters=str;t.fontSize=s;t.fills=P(c,o);if(up)t.textCase='UPPER';if(ls)t.letterSpacing={unit:'PERCENT',value:ls};if(lh)t.lineHeight={unit:'PIXELS',value:lh};if(width){t.resize(width,t.height);t.textAutoResize='HEIGHT'}if(align)t.textAlignHorizontal=align;return t};
const F=(dir,o={},kids=[])=>{const {name,gap=0,p=0,px,py,pt,pb,fill,stroke,sw=1,w,h,ai,ji,r=0,clip=false,fk=false,gi}=o;const f=figma.createAutoLayout(dir==='H'?'HORIZONTAL':'VERTICAL');if(name)f.name=name;f.itemSpacing=gap;f.paddingLeft=f.paddingRight=px??p;f.paddingTop=pt??py??p;f.paddingBottom=pb??py??p;f.fills=fill?P(fill):[];if(stroke){f.strokes=P(stroke);f.strokeWeight=sw;f.strokeAlign='INSIDE'}if(ai)f.counterAxisAlignItems=ai;if(ji)f.primaryAxisAlignItems=ji;f.cornerRadius=r;f.clipsContent=clip;if(w!=null||h!=null){f.resize(w??100,h??100);const wm=w!=null?'FIXED':'AUTO',hm=h!=null?'FIXED':'AUTO';if(dir==='H'){f.primaryAxisSizingMode=wm;f.counterAxisSizingMode=hm}else{f.counterAxisSizingMode=wm;f.primaryAxisSizingMode=hm}}kids.forEach((k,i)=>{f.appendChild(k);if(fk&&dir==='V'){k.layoutSizingHorizontal='FILL';if(k.type==='TEXT')k.textAutoResize='HEIGHT'}if(gi===i){k.layoutGrow=1;if(k.type==='TEXT')k.textAutoResize='HEIGHT'}});return f};
```

Known limit: the opacity argument of `P(k, o)` is lost on variable bound paints. For a
translucent layer set `node.opacity` on the node instead.

`F` options: `name, gap, p, px, py, pt, pb, fill, stroke, sw, w, h, ai` (counter axis align),
`ji` (primary axis align), `r, clip, fk` (vertical frame: children fill the width), `gi` (index of
the child that grows). Colour keys are the keys of `V`. For children that should grow in a
horizontal frame set `child.layoutGrow = 1` after `F` returns. For absolute placement inside an
overlay frame create a plain `figma.createFrame()`, append children and set `x`/`y`.

Working pattern: one `use_figma` call per page or per variant, switch to the page with
`await figma.setCurrentPageAsync(await figma.getNodeByIdAsync(PAGE_ID))`, return created node ids,
then screenshot with `await node.screenshot()` (or the `get_screenshot` tool) and fix what looks
wrong: clipped text, overlaps, unreadable sizes, wrong position scheme. Judge phone screens at
phone size and overlays at stream size.
