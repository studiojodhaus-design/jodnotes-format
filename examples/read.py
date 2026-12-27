#!/usr/bin/env python3
"""python3 examples/read.py file.jodnotes   lists every object on every page.

Standard library only. It reads the header of each object; SPEC.md section 6
describes what is inside the payload. Licensed under the Apache License 2.0.
"""
import json
import struct
import sys
import zipfile


def java_str(data, at):
    """u16 length, then modified UTF-8 (SPEC.md section 5)."""
    (size,) = struct.unpack_from(">H", data, at)
    at += 2
    raw = data[at:at + size].replace(b"\xc0\x80", b"\x00")
    text = raw.decode("utf-8", "surrogatepass")
    text = text.encode("utf-16", "surrogatepass").decode("utf-16")
    return text, at + size


def objects(data):
    (count,) = struct.unpack_from(">i", data, 0)
    at = 4
    for _ in range(count):
        object_id, at = java_str(data, at)
        tool, at = java_str(data, at)
        color, width, size = struct.unpack_from(">ifi", data, at)
        at += 12
        payload = data[at:at + size]
        at += size
        (created,) = struct.unpack_from(">q", data, at)
        at += 8
        kind, points = struct.unpack_from(">ii", payload, 0)
        yield {"id": object_id, "tool": tool, "color": color & 0xFFFFFFFF,
               "width": width, "format": kind, "points": points, "created": created}


def main(path):
    with zipfile.ZipFile(path) as z:
        manifest = json.loads(z.read("manifest.json"))
        if manifest["formatVersion"] > 1:
            sys.exit("This file needs a newer reader.")
        print(manifest.get("title", ""))
        for page in json.loads(z.read("document.json"))["pages"]:
            print(f"page {page['pageIndex'] + 1}")
            name = f"strokes/{page['id']}.bin"
            if name not in z.namelist():
                continue
            for o in objects(z.read(name)):
                print(f"  {o['tool']:<22} #{o['color']:08x}  width {o['width']:g}  points {o['points']}")


if __name__ == "__main__":
    main(sys.argv[1])
