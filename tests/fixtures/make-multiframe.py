"""Generate ct-multiframe-3.dcm from ct-uncompressed.dcm (Task 7 fixture).

Duplicates the single frame 3 times (middle frame inverted so frame
switching is visually verifiable), sets NumberOfFrames=3.
Run with pydicom available: python tests/fixtures/make-multiframe.py
"""
from pathlib import Path

import pydicom

FIXTURES = Path(__file__).parent
SOURCE = FIXTURES / "ct-uncompressed.dcm"
TARGET = FIXTURES / "ct-multiframe-3.dcm"

ds = pydicom.dcmread(SOURCE)
frame_bytes = ds.PixelData
assert len(frame_bytes) > 0 and len(frame_bytes) % 2 == 0

inverted = bytes(b ^ 0xFF for b in frame_bytes)
ds.PixelData = frame_bytes + inverted + frame_bytes
ds.NumberOfFrames = "3"
ds.SOPInstanceUID = pydicom.uid.generate_uid()
ds.save_as(TARGET, enforce_file_format=True)
print(f"wrote {TARGET} ({TARGET.stat().st_size} bytes, frames=3)")
