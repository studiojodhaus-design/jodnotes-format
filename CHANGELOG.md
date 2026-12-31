# Changes

## Unreleased

- Graphs: the `DNGP` part of a picture holds what a 2D or 3D graph was drawn from. Files without it are unchanged, and a reader that does not know it shows the graph's picture. The library reads and writes it as `image.graph`.
- Sounds and videos on a page: `media/` entries and the `DNMV` part of a picture. Files without them are unchanged, and a reader that does not know them shows a still picture.

## 1.0.0

First public description of format version 1, with a reader and writer in JavaScript.
