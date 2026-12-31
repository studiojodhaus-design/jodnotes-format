# The .jodnotes file format

Format version 1. This document may be shared and adapted under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

A `.jodnotes` file is one notebook: its pages, ink, text, pictures, and anything attached to it. Jodnotes writes the same file on iPad, iPhone and Android. Files are not encrypted, signed or locked, and nothing in them ties them to an app or an account.

You may read, show, edit, convert and write these files in any program, free or paid. See [README.md](README.md) for the terms.

**must**, **should** and **may** carry their usual meaning. Where this document and the files Jodnotes writes disagree, that is a mistake here; please open an issue.

Contents: [1 Package](#1-package) · [2 manifest.json](#2-manifestjson) · [3 document.json](#3-documentjson) · [4 Pages](#4-pages) · [5 Ink files](#5-ink-files) · [6 Objects](#6-objects) · [7 Drawing a page](#7-drawing-a-page) · [8 Extra files](#8-extra-files) · [9 Levels of support](#9-levels-of-support) · [10 Safety](#10-safety) · [11 Changes to the format](#11-changes-to-the-format) · [Names](#names)

## 1 Package

A ZIP archive, entries stored (0) or deflated (8).

| Entry | | What it is |
|---|---|---|
| `manifest.json` | required | What this file is |
| `document.json` | required | The notebook and its pages |
| `strokes/<page id>.bin` | one per page | Everything on that page. A missing entry means an empty page |
| `assets/<sha-256>.image` | | A picture (PNG, JPEG or WebP), exactly as it was added |
| `vectors/<sha-256>.svg` | | An SVG drawing |
| `pdf/source.pdf` | if any page has `pdfPageIndex` | The PDF the pages are written on |
| `source/<name>` | | The document the notebook was made from |
| `audio/recordings.json`, `audio/<name>` | | Recordings |
| `media/<sha-256>.<extension>` | | A sound or video that stands on a page, exactly as it was added |
| `extras/<kind>.json` | | Mind map, flashcards and so on ([8](#8-extra-files)) |

`<sha-256>` is 64 lower-case hexadecimal digits: the hash of that entry's bytes. The same picture used twice is stored once.

- Extension `.jodnotes`. MIME type `application/vnd.jodnotes`. On Apple systems the type identifier is `com.jodnotes.note`; declare it as an *imported* type.
- Entry names are UTF-8 with `/` between parts. A reader **must** refuse names that contain `..`, `:` or a backslash, or that start with `/`, and refuse a name that appears twice.
- A reader **must** ignore entries it does not know, and **should** keep them when it saves the file again.
- A file with this extension that is not a ZIP archive is something else and is not covered here.

JSON is UTF-8 without duplicate keys. Leave out what you have no value for, or write `null`. Ignore keys you do not know, and keep them when you save.

Times are milliseconds since 1 January 1970 UTC. Colours are 32-bit ARGB (`0xAARRGGBB`) in a **signed** integer: opaque black is `-16777216`. Ids are any unique text without `/`; Jodnotes uses UUIDs, and gives a document and its pages new ids when it opens a file.

## 2 manifest.json

At most 1 MB.

| Key | Type | |
|---|---|---|
| `formatVersion` | integer | `1`. A reader **must** refuse a higher number |
| `appVersion` | integer | `1` |
| `documentId` | text | |
| `documentType` | text | `NOTEBOOK`, or what it was made from: `PDF`, `PPTX`, `DOCX`, `SPREADSHEET`, `EPUB` |
| `title` | text | |
| `createdAt`, `exportedAt` | time | |

## 3 document.json

At most 16 MB.

| Key | Type | Default | |
|---|---|---|---|
| `name` | text | | Shown in the library |
| `coverType` | text | `Black` | [Cover name](#names). See the note on [covers](#names) |
| `templateType`, `orientation` | text | | Of the first page |
| `pageCount` | integer | | |
| `tags` | list of text | `[]` | |
| `lastViewedPageId` | text | `null` | |
| `bookmarkedPageIds` | list of text | `[]` | |
| `outline` | list | `[]` | `{ "title", "pageIndex", "depth" }`; `depth` 0 is the top level |
| `pages` | list | | At least one page |

## 4 Pages

| Key | Type | Default | |
|---|---|---|---|
| `id` | text | | Names the page's ink file |
| `pageIndex` | integer | | Order, from 0 |
| `templateType` | text | `Blank` | [Template name](#names) |
| `orientation` | text | `Portrait` | or `Landscape` |
| `createdAt` | time | | |
| `paperColor` | text | `Cream` | [Paper name](#names) |
| `customPaperColor` | integer | `null` | ARGB; wins over `paperColor`. May be written unsigned |
| `lineSpacing` | number | `32` | Between template lines, in page units |
| `lineWidth` | number | `1` | |
| `lineColor` | integer | `0` | `0` lets the reader choose |
| `pdfPageIndex` | integer | `null` | Page of `pdf/source.pdf` that lies under the ink, from 0 |
| `pdfWidth`, `pdfHeight` | number | `null` | Page size, also for pages without a PDF |
| `rotationDegrees` | integer | `0` | 0, 90, 180 or 270 |
| `layersData` | text | `null` | [Layers](#layers) |

**Size.** One page unit is 1/72 inch. The size is `pdfWidth` × `pdfHeight`. Without them it is 840 × 1120, or 1120 × 840 in landscape. If either is below 1 or not a number, use 612 × 792. When `rotationDegrees` is 90 or 270 the sides are swapped as shown.

**Coordinates** start at the top left of the page as it is shown, x to the right and y down. Ink may lie outside the page.

**Endless canvas.** A page 50,000 units or more on a side is a canvas without edges. It is 64,000 wide and high, and writing starts around its middle (32,000, 32,000). Show the part that holds objects.

### Layers

Without `layersData` a page has three layers, bottom to top: `<page id>:background`, `<page id>:notes`, `<page id>:objects`. New ink goes on `notes`. With it:

```
v1;<active layer id>;<layer>;<layer>…
<layer> = <id>,<name>,<visible>,<locked>,<opacity>,<order>
```

`name` is UTF-8 in URL-safe Base64 without padding. `visible` and `locked` are `1` or `0`, `opacity` 0 to 1. At most 64 layers and 32,768 characters. Hidden layers are not drawn.

## 5 Ink files

`strokes/<page id>.bin` holds every object on a page: ink, text, shapes and pictures. All numbers are **big-endian**.

| Written as | Means |
|---|---|
| `u8` `u16` `i32` `i64` | Integers; `u` unsigned, `i` signed |
| `f32` | IEEE 754 single |
| `bool` | `u8`, 0 or 1 |
| `str` | `u16` length in bytes, then *modified UTF-8* |
| `text` | `i32` length in bytes, then ordinary UTF-8 |

Modified UTF-8 encodes each UTF-16 unit by itself: an emoji becomes two three-byte halves, and U+0000 becomes `C0 80`. Java's `DataInput.readUTF` reads it directly.

```
i32  number of objects            (at most 2,000,000 in a file)
then for each object:
  str  id
  str  tool                       (see 6.1)
  i32  color
  f32  width                      (of the line, in page units)
  i32  payload size               (at most 32 MB)
  …    payload                    (see 6)
  i64  created at
```

`color` and `width` are for ink and shapes. Text and pictures carry their looks in the payload.

An object you cannot read **should** be skipped, not treated as a broken file. Its size is known, so the rest of the page still opens. Keep its bytes when you save.

## 6 Objects

A payload starts the same way for all:

```
i32  format        1 ink · 2 shape · 3 picture · 4 text · 5 vector · 6 small ink
i32  point count   1 to 1,000,000
…    points
```

In every format but 6, a point is:

```
f32 x · f32 y · f32 pressure (0 to 1) · i64 time · bool has tilt · [f32 tilt, radians from upright]
```

Shapes, pictures, text and vectors have exactly two points: opposite corners of the box, or the two ends of a line. After the points comes the part for that kind (6.3 to 6.6), then the parts shared by all (6.7).

### 6.1 Tools

The tool is a name, sometimes with settings after `?`, joined with `&`. Read the name; use the settings if you can; keep the text as it is.

| Tool | |
|---|---|
| `Pen_<kind>` | Ink. Kinds: `Natural` `Ball` `Calligraphy` `Fountain` `Brush` `Monoline`. `Pen` alone is a plain pen |
| `Pen_Pencil` | Pencil. `grade` is `H` `HB` `2B` `6B` or `MECH` |
| `Pen_Paint` | Paint. `kind` is `watercolor` `ink` `oil` `gouache` `airbrush` `charcoal` `pastel` or `dry` |
| `PEN_SHAPE` | Ink tidied into a clean outline |
| `HIGHLIGHTER` | Highlighter. `tip` is `Chisel` `Round` or `Square` |
| `SHAPE` `TEXT` `IMAGE` `STICKER` `VECTOR` | The kind of box |

Pen settings, all optional: `curve` how strongly pressure counts (`Soft` `Balanced` `Firm`), `ps` the same from 1 to 100, `st` and `et` tapered start and end, `tilt` tilt counts, `style` [line style](#names), `ang` nib angle in degrees, `stab` smoothing that was used while writing. The points are already smoothed; do not smooth them again.

`Pen_Ball` and `Pen_Monoline` keep one width. The others change with pressure, and `Pen_Calligraphy` with direction too. A see-through colour covers the whole stroke once: a stroke that crosses itself does not get darker there.

### 6.2 Small ink (format 6)

The same stroke in less room. Read both; **write format 1**, which everything reads.

```
u8   flags     1: some points have tilt · 2: some do not
i64  time      of the stroke's start
f32  origin x · f32 origin y
then for each point:
  varint dx · varint dy        steps of 1/1024 page unit since the point before
  varint dt                    milliseconds since the point before
  u16    pressure              ÷ (65535 / 4)
  [bool  has tilt]             only when both flags are set
  [u16   tilt]                 ÷ (65535 / π), when this point has one
```

`x = origin x + (sum of dx so far) / 1024`, and so on. A varint has 7 bits a byte, lowest first, the top bit set on all but the last byte, and is zig-zag coded: `n = (v >> 1) ^ -(v & 1)`. Use 64-bit integers.

### 6.3 Shape (format 2)

```
str type · str line style · bool has fill · [i32 fill] · bool arrow at start · bool arrow at end
bool shows axes · str settings
```

The last two may be missing in old files. `type` is a [shape name](#names). Treat an unknown type as `Rectangle` and an unknown line style as `Solid`.

`settings` is `key=value` joined with `;`, starting `v=2`. Only settings that differ from the default are written.

| Key | Default | |
|---|---|---|
| `rot` | 0 | Turn around the middle of the box, degrees clockwise |
| `flipX` `flipY` | 0 | `1` mirrors |
| `round` | 0.12 | Corner radius of `RoundedRectangle`, as a share of the short side |
| `corners` | 0 | Rounding of corners in other shapes, 0 to 1 |
| `apex` | 0.5 | Where the top of a triangle is, 0 left to 1 right |
| `vertices` | | Corners the person moved: `x,y,…` for 3 or 4 corners, as shares of the box |
| `curveKnots` | | Points a `Curve` runs through: `x,y,…` as shares of the box. `curveStraight=1` joins them with straight lines |
| `curvePos` `curveBend` | 0.5 | A curve with one bend |
| `arrowHead` `arrowShaft` | , 1/3 | Head length and shaft thickness of `BlockArrow` |
| `radialCount` `starInner` | , 0.4 | Points or sides; inner radius of a star |
| `amp` `freq` `ph` `damp` `curv` `shiftX` `shiftY` `span` | 1 1 0 0.25 1 0 0 1 | Function graphs |
| `dep` `depX` `depY` `top` `hideDashed` | 0.35, , , 0.5, 0 | Solids: depth, size of the top face, hidden edges left out |
| `axes` `axisX` `axisY` `axisDivX` `axisDivY` `axisTicks` `axisArrows` `tickSize` `axisNumbers` `axisNames` `grid` `gridDashed` | | Axes and grids |
| `tailZ` `statShade` `statAxes` `statGuides` | 1.8 1 1 1 | Statistics shapes |
| `hl` | 0 | `1`: drawn with the highlighter |

The exact outline of every shape is not part of this version. Basic shapes and lines follow from their names. For one you cannot draw, show the box and its name and keep the object as it is.

### 6.4 Picture (format 3)

```
str asset · f32 rotation · i64 order
```

`asset` is `<sha-256>.image`. The picture fills the box and is then turned around its middle, degrees clockwise. More may follow the shared parts, in this order, each with its own mark:

| Mark | Then |
|---|---|
| `DNIM` | `f32` opacity · `bool` mirrored left–right · `bool` mirrored top–bottom |
| `DNMT` | A formula: `text` LaTeX · `u8` size · `u8` colour. The asset is its picture |
| `DNIF` | `u8` look: 0 original, 1 black and white, 2 the same with high contrast, 3 sepia, 4 warm, 5 cool, 6 vivid, 7 faded, 8 inverted |
| `DNCR` | Crop: `f32` left, top, right, bottom, as shares of the picture · `u8` 0 rectangle, 1 ellipse, 2 outline |
| `DNMS` | After `DNCR`: `f32` corner radius (0 to 0.5) · `i32` count (at most 256) · `f32` x, y of each outline point, as shares of the cropped part |
| `DNER` | Erased parts: `i32` passes (at most 2,048), each `f32` radius · `f32` aspect · `i32` count (1 to 256) · `f32` x, y |
| `DNBG` | How a page background lay before: `f32` x, y, width, height, rotation · `i64` order · `f32` crop left, top, right, bottom, corner radius · `u8` crop shape · `i32` count · `f32` x, y |
| `DNMV` | A sound or video: `i32` size, then that many bytes, described below |
| `DNGP` | A graph: `i32` size (1 to 65,536), then that many bytes of UTF-8 JSON, described below. The asset is its picture |

All but `DNIM` are written only when needed. The box shows the cropped part; mirroring comes after the crop. Erased places are shares of the whole picture before crop and mirroring; `radius` is a share of its width, and `aspect` is its width over its height at the time.

With `DNMV` the picture is the still of a sound or a video, and is all a program needs to show the page. The bytes after its size are:

```
u8    0 sound, 1 video
str   file            the name in media/
i64   length          of the whole file, milliseconds
text  name            of a sound
i32   color           of a sound's card (0: the usual one)
i64   start · i64 end the piece that plays (end 0: to the end)
f32   speed           0.25 to 4
bool  sound off
i32   width · i32 height   of a video, pixels
u16   count (at most 1,024), then that many u8: how loud a sound is, step by step
i64   when the recording began, clock time in milliseconds (0: not known)
u16   count (at most 1,000), then for each pause of the recording: i64 from · i64 to, clock time
```

The file itself is never cut: start, end, speed and sound are applied when it plays. The recording's times tell which strokes were written while it ran. The bytes may end before them, and more may follow inside the size; skip it. If the file is missing, show the still.

#### Graphs

With `DNGP` the picture is a drawn graph, and is all a program needs to show the page. The JSON is what it was drawn from, so that it can be opened and changed again. If you change the JSON, put a new picture in its place too; if you cannot draw graphs, keep both as they are. Leave out, or write wrongly, any key and it takes the default below. Numbers outside a range are moved to its nearest end.

| Key | Meaning | Default |
|---|---|---|
| `v` | 1 | |
| `space` | `true` for a 3D graph. A graph keeps its 2D and its 3D formulas, and shows one of the two | `false` |
| `flat` `solid` | The formulas in 2D and in 3D, at most 24 each | one empty formula |
| `show` `show3` | The parts that are shown in 2D and in 3D | see below |
| `cx` `cy` | The value in the middle of a 2D graph | 0 |
| `s` | Page units for 1 on the x axis, 0.02 to 20,000 | 32 |
| `sy` | How many times that 1 on the y axis is, 0.001 to 1,000 | 1 |
| `yaw` `pitch` | How a 3D graph is turned and tilted, radians. `pitch` 0.05 to 1.52 | 0.65, 0.6 |
| `reach` | A 3D graph runs from −`reach` to `reach` on x and y, 0.2 to 200 | 5 |
| `low` `high` | The heights a 3D graph shows, both or neither | measured |
| `look` | 3D: `Surface` `Lines` `Contour` | `Surface` |
| `paper` | `White` `Clear` `Dark` | `White` |
| `light` | With `Clear` paper: light lines, for a dark page | `false` |
| `deg` | Angles are in degrees | `false` |
| `t` | Line width of the curves, page units, 0.5 to 12 | 2.4 |
| `w` `h` | The size it was drawn for, page units, 40 to 20,000. The picture's box may be another size since | 380, 300 |
| `letters` | The values of letters such as `a`, as `{"a":2}` | 1 each |
| `pins` | Coordinate labels, at most 60, each `[curve, x, y]`. `curve` counts the formulas of `flat` from 0; −1 is a key point, such as where a curve crosses an axis | none |

- **Formula:** `f` text, at most 200 characters · `c` color 0 to 7 · `on` shown · `line` `Solid` `Dashed` `Dotted`. The colors are, on light and on dark: 0 `#3A66A8` `#8DB8F2`, 1 `#B4554A` `#F0A196`, 2 `#3F8465` `#8CCBAB`, 3 `#7A5BB0` `#BDA4EA`, 4 `#A57A24` `#E3BF72`, 5 `#C2568C` `#F0A5C6`, 6 `#2B8A9A` `#8AD0DB`, 7 `#2B3746` `#EAF2FA`.
- **Parts:** `XAxis` `YAxis` `ZAxis` `Arrows` `Names` `XNumbers` `YNumbers` `ZNumbers` `PiNumbers` `Ticks` `Grid` `FineGrid` `Points` `Values` `Formulas` `Border` `Box` `Mesh`. Without the key, 2D shows the axes, their arrows, names and numbers, the grid and the key points; 3D shows the axes, their names and numbers, the grid and the lines on the surface. An empty list shows the curves alone.
- **Text of a formula:** ordinary maths, with every argument in brackets: `y=sqrt(x)`, `y=x^(2)`, `y=(1)/(x)`, `y=a·sin(b·x)`. A product needs no sign (`2x`), `·` is the sign. `≤` and `≥` shade a side; `<` and `>` do too, with a dashed edge. The functions are `sin cos tan sec csc cot asin acos atan sinh cosh tanh sqrt cbrt abs ln exp floor ceil sign`, `log(x)` (base 10), `log(x,b)` and `root(x,n)`. `π` or `pi`, and `e`, are the constants; every other single letter is a value from `letters`.
- **Kinds in 2D:** `y=…` or only its right side; `r=…` with `θ`; a point `(2,3)`; or any equation in x and y, such as `x^(2)+y^(2)=9`. **In 3D:** `z=…`, or any equation in x, y and z.
- A formula that cannot be read is kept and not drawn.

### 6.5 Text (format 4)

```
text  the words
str   font            Serif Sans Monospace Condensed SerifMono Casual Cursive SmallCaps Light Medium
f32   size            page units
i32   weight          400 regular, 700 bold
bool  italic
i32   color
str   align           Left Center Right
bool  has background · [i32 background]
f32   rotation
i64   order
i64   changed at
```

Then, after the shared parts, `DNTD`: `bool` underline · `bool` strikethrough. Optionally after it:

- `DNTF`: `str` font id (empty for none) · `bool` sticky note · `u8` packed · `bool` folded. In the packed byte, bits 0–1 are the heading level (0 to 3), bits 2–5 the look of a sticky note, and bit 6 means the box is a [table](#tables).
- `DNTR`: parts of the text that look different. `i32` count, then for each: `i32` start · `i32` end · `u8` flags · `bool` has color · `i32` color · `f32` size (0: as the box). Positions count UTF-16 units. Flags come in pairs, *is set* and *value*: bold 1 and 2, italic 4 and 8, underline 16 and 32, strikethrough 64 and 128.
- After `DNTR`, each only if used, and each ending with an `i32` 0: `DNTL` links (`i32` count, then `i32` part · `text` address), `DNTV` fonts (`i32` count, then `i32` part · `text` font id), `DNTS` scripts (`i32` count, then `i32` part · `u8` 1 superscript or 2 subscript).

Lines are 1.15 times the font's height. A font id names a font in Jodnotes that is not inside the file. If you do not have it, use the `font` family and keep the id.

#### Tables

A table is a text box whose words hold the cells. Lines end with a line feed:

```
JTBL1
h1                       h1: the first row is a heading, h0: it is not
0.5,0.5                  column widths, as shares of the box
34.0,34.0                row heights, page units
0⇥Day␟0⇥Pages            one line a row: cells joined by U+001F, each "<fill ARGB or 0><tab><words>"
```

In the words, `\\` is a backslash, `\n` a line feed and `\t` a tab. At most 60 rows and 20 columns. Lines after the rows that start `LOOK1` or `SUMS1` hold the look of single cells and formulas. The cells already show the results; keep those lines if you did not change the table, and drop them if you did.

### 6.6 Vector (format 5)

```
str asset · f32 rotation · f32 opacity · i32 tint · bool has tint · i64 order
```

`asset` is `<sha-256>.svg` in `vectors/`. With a tint, everything visible is drawn in that colour.

### 6.7 Shared parts

After the part for its kind, an object goes on with marked blocks. A mark is four ASCII letters read as an `i32` (`DNOB` is `0x444E4F42`). They come in the order given here. Old files stop earlier; a reader **must** accept an object that ends before any block.

1. `DNOB`: `bool` locked · `str` layer id. An empty id means the page's `notes` layer.
2. `DNGR`: `str` group id, empty for none. Objects with the same id are selected together.
3. The blocks of text (6.5) or pictures (6.4).
4. A link on the whole object, found from the **end** of the payload: UTF-8 bytes · `i32` their length (1 to 8,192) · `JNLK` (`0x4A4E4C4B`).

Links are `http:`, `https:`, `mailto:`, `tel:`, or `jodnotes://note/<document id>?page=<page id>` for a page. If that page is in the same file, go there.

If you meet a block you do not know, stop reading the object there and keep what you have. If you then change the object, that block is lost; if you do not, write its bytes back as they were.

## 7 Drawing a page

1. Paper colour.
2. The PDF page, or the template's lines.
3. The objects, bottom to top.

### Stacking

Each object has a moment: `order` for text, pictures and vectors (if it is not 0), otherwise `created at`. Later lies over earlier. Objects with the same moment keep their order in the file. "Bring to front" changes only the moment.

**Highlighter is the exception.** It lies under all ink, shapes and text, whenever they were made. Only pictures and vectors can lie under it:

- A highlighter lies directly over the newest earlier picture whose box it overlaps. If there is none, it lies under everything.
- Ink older than that picture, crossed by the highlighter and not covered by a picture, is drawn over the highlighter.

An object is a highlighter when its tool starts with `HIGHLIGHTER`, or when it is a shape with `hl=1` or with a line alpha from 1 to 159. `paintOrder` in the library does all of this.

### Looks

How a pen's edge, a pencil's grain or paint is drawn is up to you. The file gives the path, pressure, tilt, colour, width and tool. Ink will be in the same place and the same size in every app, but not identical in texture.

## 8 Extra files

Each is optional, and most files have none. If you do not support one, keep it. Short keys are used throughout; a key is left out when it has its default.

`extras/table.json`, `extras/document.json` and `extras/present.json` are not JSON: they are an ordinary `.xlsx`, `.docx` and `.pptx`.

### extras/mindmap.json

`v` 1 · `root` id of the first node · `layout` · `dir` · `edge` · `theme` · `auto` places nodes by itself · `nodes` · `links`

- Node: `id` · `p` parent · `t` words · `x` `y` · `s` scale · `sh` shape · `f` fill · `l` line · `c` text colour · `fs` text size · `b` `i` bold, italic · `ff` font · `ec` `ew` `bl` `bs` colour, width, label and style of the line to its parent · `co` folded · `mw` `mh` least size · `e` emoji · `n` note · `ox` `oy` moved by hand · `iw` `ih` `ink` handwriting, a list of `{ c, w, d }` with `d` Base64 of big-endian `f32` x, y. A parent comes before its children.
- Link: `id` · `a` `b` from, to · `t` label · `sa` `sb` sides · `st` style · `c` colour

`layout`: Tree List Orbit Planets Nested Bubble Spiral Coil Fishbone Timeline Table Free. `dir`: Right Left Down Up BothH BothV. `edge`: Curved Direct Elbow Continuous. `sh`: Rounded Pill Rect Ellipse Diamond Hexagon Underline Plain.

### extras/flowchart.json

`v` 1 · `theme` · `route` · `dir` Down or Right · `grid` · `paper` · `nodes` · `edges`

- Node: `id` · `sh` · `t` · `x` `y` its **middle** · `w` `h` · `f` `l` `c` fill, line, text colour · `fs` `b` `i` · `lw` line width · `d` dashed · `sd` shadow (default true) · `e` icon · `lk` locked · `ta` Left or Right
- Edge: `id` · `a` `b` · `sa` `sb` Top Right Bottom Left · `t` · `c` · `w` · `k` Solid Dashed Dotted · `r` route · `hd` `tl` head and tail · `bd` bend · `vx` `vy` a point it passes · `wp` list of points x, y

`route`: Elbow Straight Curved. Ends: None Arrow Open Dot Diamond Bar (head is Arrow, tail None by default). `sh`: Terminator Process Rounded Decision Data Document Predefined Database Manual Preparation Delay Display Merge Connector Cloud OffPage LoopLimit Extract Card PaperTape Or Note Text Group Lane.

### extras/flashcards.json

`v` 1 · `npd` new cards a day · `day` · `seen` · `cards`. Card: `id` · `f` front · `b` back · `s` New, Learning or Review · `d` due · `i` interval in days · `e` ease · `r` reviews · `l` lapses · `t` last reviewed.

### extras/typing.json

A typed note. `v` 1 · `blocks` · `p` paper · `g` tint · `ink` · `pics`

- Block: `id` · `k` Text Heading Bullet Check Number Sketch Photo Voice · `t` words · `c` checked · `o` folded · `i` indent (0 to 4) · `f` looks, a list of `[start, end, style, colour]` with style Bold Italic Underline Strike Highlight Color or Tape · `s` strokes of a sketch, each a list x, y, … on a field 1000 × 750 · `d` Base64 of a JPEG photo or an AAC recording (.m4a)
- `ink`, over the whole note, in thousandths of its width: `i` id · `p` Pen Pencil Marker Highlighter · `l` Solid Dashed Dotted · `c` colour, 0 follows the theme · `w` width · `q` x, y, …
- `pics`, same units: `i` id · `n` name · `x` `y` middle · `w` width · `h` height in thousandths of the width · `r` turn · `f` look · `a` opacity in percent · `m` mirrored · `k` crop · `v` 1 for a recording · `p` `t` colour and words of a sticky note · `s` `c` `sw` `l` a shape with its colour, line width and line · `d` Base64

### extras/form.json, extras/formanswers.json

`v` 1 · `title` · `description` · `paper` a4 or letter · `style` clean formal academic research cute playful elegant modern · `color` · `numbered` · `fields`

Field: `id` · `type` · `label` · `help` · `required` · `options` · `rows` · `width` full, half or third · `min` · `max` · `formula` · `answer` and `points` for a quiz · `show` `{ field, op, value }`, shown only when it matches; `op` is is, isnot, contains, filled, empty, over or under.

`type`: short long number money email phone link single multi dropdown yesno consent rating scale ranking grid gridmulti date time datetime name address thaiid table calc signature photo drawing section paragraph divider pagebreak.

Answers: `v` 1 · `responses`, each `{ id, at, answers }`. `answers` maps a field id to a list of text: usually one; several for `multi` and `ranking`; `row=column` counted from 0 for a grid; one line a row with tabs between cells for a table.

### audio/recordings.json

A list of `id` · `pageId` · `name` · `file` (in `audio/`) · `durationMs` · `createdAt` · `modifiedAt` · `fileSize` · `mimeType` · `markers` `{ id, positionMs, label, pageId }` · `pauses` `{ startWall, endWall }` in clock time · `pageTrail` `{ positionMs, pageId }`, the page that was open.

To light up ink as a recording plays, compare a point's time with `createdAt` plus the position, plus the pauses before it.

## 9 Levels of support

Say which one you offer, so people know what to expect.

1. **View.** Pages at the right size, paper, PDF, ink, text, pictures, stacking, hidden layers. Something is shown for every shape.
2. **Edit.** The same, and objects can be added, changed and removed. What you did not touch is written back as it was, including entries, keys and blocks you do not know.
3. **Full.** Also all shapes, tables, layers, recordings and extra files.

`samples/everything.jodnotes` holds one of nearly everything. `test/vectors.json` holds objects as Jodnotes writes them.

## 10 Safety

A file can come from anyone. Before trusting one:

- Check entry names as in [1](#1-package). Never use one as a path without checking.
- Limit how much is unpacked, by counting bytes as they come out and not by believing the ZIP directory.
- Check every count and size against the bytes that are left before making room for them.
- Treat every number as possibly infinite or not a number.
- Clean SVG before showing it: no scripts, no outside addresses.
- Ask before opening a link.

Files can hold more than the pages show: recordings, the original document, hidden layers, cropped and erased parts of pictures, and the time of every pen point. Tell people before they share one.

## 11 Changes to the format

- What is written here keeps its meaning.
- New data arrives as new keys, new entries, new blocks at the end of an object, new names, or a new object `format`. Handle all of these as described and today's reader keeps working.
- `formatVersion` goes up only if older readers could no longer open a file safely.
- Changes are listed in [CHANGELOG.md](CHANGELOG.md).

Please do not add your own keys or blocks to Jodnotes' files. Put your data in `extras/x-<your app>.json`. Jodnotes ignores it, and does not keep it when it saves the notebook again.

## Names

**Templates:** Blank Ruled Grid Dotted Margin Cornell Checklist Music Isometric Graph Handwriting Calligraphy Planner Weekly Storyboard TwoColumn Meeting Hexagon

**Paper:** White `FFFFFF` · WarmWhite `FFFDF8` · Ivory `FDFBF7` · Cream `FAF7F0` · SoftBeige `F4EDE2` · Kraft `EADBCE` · YellowPad `FFF9C4` · EyeCareGreen `EBF5EE` · PastelBlue `EBF3FA` · PastelRose `FDF0F2` · LightGray `ECEAE4` · DarkSlate `2B2F38` · Dark `242321` · Black `121212` · Custom

**Covers:** Black Ivory DarkPaper Jodnotes HalftoneMidnight HalftoneCoral HalftoneMint HalftoneSun HalftoneLilac HalftoneRose HalftoneMono PatternSunset PatternSky PatternNewsprint Custom None. A notebook with any cover but `None` usually has it as its first page: a page with one locked picture whose object id starts with `cover-`. Write `None` if you do not make such a page.

**Line styles:** Solid Dotted LongDash ShortDash DotDash MixedDash Dashed

**Shapes**

- **Basic:** Rectangle RoundedRectangle Capsule Ellipse Triangle Diamond Parallelogram Trapezoid BlockArrow RegularPolygon Star Heart
- **Lines:** Line Curve Arrow DoubleArrow
- **Math:** Linear Parabola Cubic Sqrt Abs Reciprocal ReciprocalSquare Exp ExpGrowth ExpDecay Ln Log10 Sin Cos Tan Sinh Cosh Tanh Sigmoid Gaussian DampedSine Cardioid Spiral Lemniscate
- **Graphs:** AxesXY AxisX AxisY CoordinatePlane GraphGrid
- **Engineering:** FirstOrderRise FirstOrderDecay Underdamped CriticallyDamped Overdamped DampedOscillation StepResponse
- **Solids:** Cube RectangularPrism Pyramid Cylinder Cone Sphere TriangularPrism TruncatedPyramid TruncatedCone HollowPipe
- **Science:** Resistor Radical BellCurve BellOneTailed BellTwoTailed FCurve
- **Electrical:** Capacitor PolarizedCapacitor Inductor Diode Led ZenerDiode Cell Battery DcSource AcSource Ground ChassisGround SwitchSpst SwitchSpdt PushButton Fuse Lamp Motor Generator Transformer Ammeter Voltmeter Potentiometer VariableResistor Junction WireCrossing TransistorNpn TransistorPnp MosfetN MosfetP OpAmp GateAnd GateOr GateNot GateNand GateNor GateXor GateXnor
- **Mechanical:** Spring Damper MassBlock Pulley Gear Bearing Shaft Bolt Nut BeamSimple BeamCantilever PinSupport RollerSupport FixedSupport GroundHatch Hinge ForceArrow TorqueArrow DistributedLoad Pump CheckValve GateValve GlobeValve PistonCylinder
- **Statistics:** SkewRight SkewLeft BellLeftTailed BellCentral BellBands ChiSquare TDistribution UniformDist ExponentialDist BimodalDist CumulativeNormal ErrorTypes SamplingCompare Histogram HistogramSkewed BinomialBars PoissonBars BoxPlot DotPlot ScatterPositive ScatterNegative ScatterNone ScatterRegression ParetoChart QQPlot ControlChart ConfidenceIntervals VennTwo VennThree ProbabilityTree
- **Lab:** LensConvex LensConcave RefractionRay PrismDispersion LensRayConvex LensRayConcave MirrorConcave MirrorConvex PlaneMirror TotalInternalReflection DoubleSlit BarMagnet ElectricDipole TransverseWave StandingWave LongitudinalWave ProjectileMotion InclinedPlane Pendulum BohrAtom EnergyLevels PVCycle PlanetOrbit Solenoid Thermometer Beaker ErlenmeyerFlask TestTube RoundFlask BunsenBurner BenzeneRing ReactionExothermic ReactionEndothermic TitrationCurve MaxwellBoltzmann PhaseDiagram GalvanicCell AnimalCell DnaHelix Neuron PunnettSquare
