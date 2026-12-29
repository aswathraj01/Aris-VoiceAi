"""Read-only checks for our unsigned, solid NSIS candidate. Never run it."""
import hashlib
import json
import struct
import zlib
from pathlib import Path

root = Path(__file__).resolve().parents[1]
version = json.loads((root / "package.json").read_text())["version"]
installer = root / "dist" / f"ARIS-{version}-x64-user-unsigned.exe"
payload = root / "dist" / "win-unpacked"
data = installer.read_bytes()
offset = data.index(b"\xef\xbe\xad\xdeNullsoftInst") - 4
header_size, length = struct.unpack_from("<II", data, offset + 20)
if offset + length != len(data) or data[:2] != b"MZ":
    raise ValueError("Incomplete NSIS candidate")
if zlib.crc32(data[512:-4]) != struct.unpack_from("<I", data, len(data)-4)[0]:
    raise ValueError("NSIS CRC mismatch")
start = offset + 28
stream = zlib.decompress(data[start:-4], -15)
if struct.unpack_from("<I", stream)[0] != header_size:
    raise ValueError("Unexpected NSIS header length")
cursor = 4 + header_size
blocks = set()
while cursor < len(stream):
    size = struct.unpack_from("<I", stream, cursor)[0]
    cursor += 4
    if cursor + size > len(stream):
        raise ValueError("Truncated NSIS block")
    blocks.add(hashlib.sha256(memoryview(stream)[cursor:cursor+size]).digest())
    cursor += size

files = [p for p in payload.rglob("*") if p.is_file()]
for path in files:
    with path.open("rb") as source:
        if hashlib.file_digest(source, "sha256").digest() not in blocks:
            raise ValueError("Missing payload bytes for " + str(path.relative_to(payload)))
print(f"NSIS CRC and all {len(files)} unpacked file hashes verified. No executable launched.")
