"""Generate HTJ2K DICOM fixtures from ct-uncompressed.dcm (Task 8 spike).

OpenJPH ojph_compress only produces a codestream, so this script:
1. exports pixel data as 16-bit PGM (two's-complement bit pattern preserved),
2. runs ojph_compress (-reversible true = lossless / false = lossy),
3. encapsulates the codestream into DICOM PixelData with pydicom and sets
   the HTJ2K TransferSyntaxUID (.201 lossless / .202 lossy).

Usage:
  python make-htj2k.py --ojph /path/to/ojph_compress [--lossy]
Requires: pydicom, numpy.
"""
import argparse
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import pydicom
from pydicom.encaps import encapsulate

FIXTURES = Path(__file__).parent


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--ojph", required=True, help="path to ojph_compress binary")
    parser.add_argument("--lossy", action="store_true", help="produce lossy (.202) instead of lossless (.201)")
    args = parser.parse_args()

    ds = pydicom.dcmread(FIXTURES / "ct-uncompressed.dcm")
    pixels = ds.pixel_array  # int16, signed
    rows, columns = int(ds.Rows), int(ds.Columns)
    be_bytes = pixels.view(np.uint16).astype(">u2").tobytes()

    with tempfile.TemporaryDirectory() as tmp:
        pgm_path = Path(tmp) / "frame.pgm"
        j2k_path = Path(tmp) / "frame.j2k"
        pgm_path.write_bytes(f"P5\n{columns} {rows}\n65535\n".encode() + be_bytes)

        cmd = [args.ojph, "-i", str(pgm_path), "-o", str(j2k_path)]
        if args.lossy:
            cmd += ["-reversible", "false", "-qfactor", "90"]
        else:
            cmd += ["-reversible", "true"]
        subprocess.run(cmd, check=True, capture_output=True, text=True)
        codestream = j2k_path.read_bytes()

    ds.PixelData = encapsulate([codestream])
    ds.file_meta.TransferSyntaxUID = "1.2.840.10008.1.2.4.202" if args.lossy else "1.2.840.10008.1.2.4.201"
    ds.SOPInstanceUID = pydicom.uid.generate_uid()
    target = FIXTURES / ("ct-htj2k-lossy.dcm" if args.lossy else "ct-htj2k-lossless.dcm")
    ds.save_as(target, enforce_file_format=True)
    print(f"wrote {target} ({target.stat().st_size} bytes, codestream {len(codestream)} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
