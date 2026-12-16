/**
 * Returns a copy of a JPEG without the parts that can say where and when it
 * was taken (EXIF, XMP, IPTC and comments), or null if it isn't a JPEG.
 * The browser already redraws photos before uploading, which drops these;
 * this makes sure of it for anything sent another way.
 */
export function stripJpegMetadata(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    if (marker === undefined) return null;
    if (marker === 0xff) { i += 1; continue; } // padding before a marker
    if (marker === 0xd9) { kept.push(bytes.subarray(i, i + 2)); return join(kept); } // end of image
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { kept.push(bytes.subarray(i, i + 2)); i += 2; continue; }
    if (i + 4 > bytes.length) return null;
    const end = i + 2 + ((bytes[i + 2] << 8) | bytes[i + 3]);
    if (end > bytes.length || end < i + 4) return null;
    // Start of the picture data: the rest is the image itself, kept whole.
    if (marker === 0xda) { kept.push(bytes.subarray(i)); return join(kept); }
    const personal = marker === 0xe1 || marker === 0xed || marker === 0xfe; // EXIF/XMP, IPTC, comment
    if (!personal) kept.push(bytes.subarray(i, end));
    i = end;
  }
  return null;
}

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}
