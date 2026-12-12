"""Generate ct-jpegls-nearlossless.dcm (Task 8, .81).

CharLS near-lossless rejects signed pixels, so this derives an unsigned
8-bit windowed copy of ct-uncompressed.dcm (window -1024..3071 -> 0..255),
then the caller encodes it with: dcmcjpls +en <tmp.dcm> ct-jpegls-nearlossless.dcm
Writes the 8-bit derivative DICOM to the path given as argv[1].
Requires: pydicom, numpy.
"""
import sys
from pathlib import Path

import numpy as np
import pydicom

FIXTURES = Path(__file__).parent


def main() -> int:
    target = Path(sys.argv[1])
    ds = pydicom.dcmread(FIXTURES / "ct-uncompressed.dcm")
    pixels = ds.pixel_array.astype(np.int32)
    u8 = np.clip((pixels + 1024) * 255 // 4096, 0, 255).astype(np.uint8)
    ds.BitsAllocated = 8
    ds.BitsStored = 8
    ds.HighBit = 7
    ds.PixelRepresentation = 0
    ds.PixelData = u8.tobytes()
    ds.SOPInstanceUID = pydicom.uid.generate_uid()
    ds.save_as(target, enforce_file_format=True)
    print(f"wrote 8-bit derivative {target}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
