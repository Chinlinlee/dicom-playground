#!/usr/bin/env bash
# Regenerate tests/fixtures/*.dcm from the pydicom CT_small base image.
# Requires DCMTK 3.7.0 on PATH: dcmodify, dcmconv, dcmcrle, dcmcjpeg, dcmcjpls, dcmdump.
# Usage (from repo root):  bash tests/fixtures/generate-fixtures.sh
# The script downloads the base image into tests/fixtures/.work/, scrubs it,
# converts every supported variant, verifies each with dcmdump, and cleans up.
set -eu
cd "$(dirname "$0")/../.."
OUT=tests/fixtures
WORK=$OUT/.work
mkdir -p "$WORK" "$OUT"
BASE_URL=https://raw.githubusercontent.com/pydicom/pydicom/main/src/pydicom/data/test_files/CT_small.dcm
ORIG=$WORK/CT_small_original.dcm
SCRUBBED=$WORK/ct_base_scrubbed.dcm

curl -L -o "$ORIG" "$BASE_URL"
cp "$ORIG" "$SCRUBBED"

# --- Scrub: synthetic identity, cleared dates/institution, no private tags, fresh UIDs ---
dcmodify -nb -ep \
  -gst -gse -gin \
  -imt \
  -m "0010,0010=TEST^FIXTURE" \
  -m "0010,0020=FIXTURE0001" \
  -e "0010,1002" \
  -e "0010,0030" -e "0010,1010" -e "0010,1030" -e "0010,21b0" \
  -e "0008,0080" -e "0008,0090" -e "0008,1010" -e "0008,0201" -e "0008,0014" \
  -e "0008,0012" -e "0008,0013" -e "0008,0020" -e "0008,0021" \
  -e "0008,0022" -e "0008,0023" -e "0008,0030" -e "0008,0031" \
  -e "0008,0032" -e "0008,0033" \
  "$SCRUBBED"

# --- Conversions (verified DCMTK 3.7.0 commands) ---
dcmconv +te "$SCRUBBED" "$OUT/ct-uncompressed.dcm"
dcmconv +ti "$SCRUBBED" "$OUT/ct-implicit-vr-le.dcm"
dcmconv +tb "$SCRUBBED" "$OUT/ct-explicit-vr-be.dcm"
dcmconv +td "$SCRUBBED" "$OUT/ct-deflated-explicit-vr-le.dcm"
dcmcrle "$SCRUBBED" "$OUT/ct-rle-lossless.dcm"
dcmcjpeg +eb +be +q 90 "$SCRUBBED" "$OUT/ct-jpeg-baseline.dcm"
dcmcjpeg +ee +be +q 90 "$SCRUBBED" "$OUT/ct-jpeg-extended.dcm"
dcmcjpeg +el +tl "$SCRUBBED" "$OUT/ct-jpeg-lossless.dcm"
dcmcjpls +el "$SCRUBBED" "$OUT/ct-jpegls-lossless.dcm"

# JPEG-LS near-lossless: expected to fail on this signed-pixel base (CharLS rejects
# signed pixels). Recorded as blocked in docs/test-fixtures.md; do not fake it.
dcmcjpls +en "$SCRUBBED" "$WORK/ct-jpegls-nearlossless-attempt.dcm" \
  || echo "JPEG-LS near-lossless: FAILED as expected (signed pixels), see registry"

# MPEG-2 negative test: real PixelData is NOT an MPEG stream; only the
# TransferSyntaxUID is relabelled so the parser must classify it unsupported.
# dcmodify refuses to touch group 0002, so patch the meta element directly
# (Explicit VR LE) and fix the (0002,0000) group-length by the same delta.
cp "$SCRUBBED" "$OUT/ct-mpeg2-negative.dcm"
python - "$OUT/ct-mpeg2-negative.dcm" <<'PYEOF'
import struct, sys
path = sys.argv[1]
data = bytearray(open(path, "rb").read())
assert data[128:132] == b"DICM", "not a Part 10 file"
uid = b"1.2.840.10008.1.2.4.100"
uid += b"\x00" * (len(uid) % 2)  # UI values are padded to even length
i = data.index(b"\x02\x00\x10\x00")  # (0002,0010), Explicit VR LE in meta
assert data[i+4:i+6] == b"UI"
(old_len,) = struct.unpack_from("<H", data, i+6)
delta = len(uid) - old_len
new = data[:i+6] + struct.pack("<H", len(uid)) + uid + data[i+8+old_len:]
# (0002,0000) group length = bytes after that element; grows by delta
g = new.index(b"\x02\x00\x00\x00")
(gl,) = struct.unpack_from("<I", new, g+8)
new[g+8:g+12] = struct.pack("<I", gl + delta)
open(path, "wb").write(new)
print(f"MPEG-2 relabel: TSUID len {old_len}->{len(uid)}, group length +{delta}")
PYEOF

# --- Verification ---
echo "=== files ==="
ls -l "$OUT"/*.dcm
echo "=== TransferSyntaxUID (0002,0010) per file (numeric, from meta bytes) ==="
for f in "$OUT"/*.dcm; do
  printf "%s  " "$(basename "$f")"
  python -c "
import struct, sys
d = open(sys.argv[1], 'rb').read()
i = d.index(b'\x02\x00\x10\x00')
ln = struct.unpack_from('<H', d, i+6)[0]
print(d[i+8:i+8+ln].decode().rstrip(chr(0)))
" "$f"
done
echo "=== scrub check (uncompressed): PatientName/ID ==="
dcmdump "$SCRUBBED" 2>/dev/null | grep -E '\((0010,0010|0010,0020)\)' || true
echo "=== private-tag groups remaining in any fixture (expect none) ==="
for f in "$OUT"/*.dcm; do
  hits=$(dcmdump "$f" 2>/dev/null | grep -cE '^\((0009|0011|0019|0021|0029|0041),' || true)
  echo "$(basename "$f"): private-tag lines=$hits"
done

rm -rf "$WORK"
echo "Done. .work cleaned up."
