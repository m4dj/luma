/**
 * Lightweight, zero-dependency JPEG EXIF APP1 extractor and injector.
 * Preserves GPS coordinates, capture date/time, and camera metadata when exporting JPEGs,
 * while normalizing EXIF Orientation to 1 (upright) because canvas output is already rotated.
 */

const EXIF_HEADER = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00]; // "Exif\0\0"
const MAX_HEADER_SCAN_BYTES = 512 * 1024; // 512 KB covers APP0/APP1/ICC/XMP headers fast

export interface ExifMetadata {
  /** Raw JPEG APP1 segment bytes including FF E1 + length + "Exif\0\0" + TIFF body */
  app1Segment: Uint8Array;
  hasGps: boolean;
}

function isExifPayload(bytes: Uint8Array, payloadStart: number, payloadLen: number): boolean {
  if (payloadLen < EXIF_HEADER.length + 8) return false;
  for (let i = 0; i < EXIF_HEADER.length; i++) {
    if (bytes[payloadStart + i] !== EXIF_HEADER[i]) return false;
  }
  return true;
}

/**
 * Normalizes TIFF IFD0 Orientation (0x0112) to 1 in place and checks for GPSInfoIFDPointer (0x8825).
 */
function normalizeOrientationAndDetectGps(app1Segment: Uint8Array): boolean {
  let hasGps = false;
  const tiffStart = 10; // 2 (FF E1) + 2 (len) + 6 ("Exif\0\0")
  if (app1Segment.byteLength < tiffStart + 8) return false;

  const view = new DataView(
    app1Segment.buffer,
    app1Segment.byteOffset,
    app1Segment.byteLength
  );

  const b0 = app1Segment[tiffStart];
  const b1 = app1Segment[tiffStart + 1];
  let littleEndian: boolean;
  if (b0 === 0x49 && b1 === 0x49) {
    littleEndian = true; // "II"
  } else if (b0 === 0x4d && b1 === 0x4d) {
    littleEndian = false; // "MM"
  } else {
    return false;
  }

  if (view.getUint16(tiffStart + 2, littleEndian) !== 0x002a) {
    return false;
  }

  const ifd0Offset = view.getUint32(tiffStart + 4, littleEndian);
  const ifd0Pos = tiffStart + ifd0Offset;
  if (ifd0Pos + 2 > app1Segment.byteLength) return false;

  const entryCount = view.getUint16(ifd0Pos, littleEndian);
  for (let i = 0; i < entryCount; i++) {
    const entryPos = ifd0Pos + 2 + i * 12;
    if (entryPos + 12 > app1Segment.byteLength) break;
    const tag = view.getUint16(entryPos, littleEndian);
    const type = view.getUint16(entryPos + 2, littleEndian);
    const count = view.getUint32(entryPos + 4, littleEndian);

    // Tag 0x0112 = Orientation (SHORT, count 1) -> set to 1 (normal upright)
    if (tag === 0x0112 && type === 3 && count === 1) {
      view.setUint16(entryPos + 8, 1, littleEndian);
    }

    // Tag 0x8825 = GPSInfoIFDPointer
    if (tag === 0x8825) {
      hasGps = true;
    }
  }

  return hasGps;
}

/**
 * Extracts the EXIF APP1 segment from an uploaded JPEG File without loading the full file into memory.
 */
export async function extractExifFromFile(file: File): Promise<ExifMetadata | null> {
  const looksLikeJpeg =
    file.type === 'image/jpeg' ||
    file.type === 'image/jpg' ||
    /\.jpe?g$/i.test(file.name);
  if (!looksLikeJpeg) return null;

  try {
    const buffer = await file.slice(0, MAX_HEADER_SCAN_BYTES).arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
      return null;
    }

    let pos = 2;
    while (pos + 1 < bytes.length) {
      if (bytes[pos] !== 0xff) break;
      const markerStart = pos;
      while (pos < bytes.length && bytes[pos] === 0xff) pos++;
      if (pos >= bytes.length) break;

      const marker = bytes[pos++];
      // Stop at Start of Scan (image data) or End of Image
      if (marker === 0xda || marker === 0xd9) break;
      // Standalone markers without payload length
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;

      if (pos + 2 > bytes.length) break;
      const segLength = (bytes[pos] << 8) | bytes[pos + 1];
      if (segLength < 2) break;

      const segEnd = pos + segLength;
      if (segEnd > bytes.length) break;

      if (marker === 0xe1 && isExifPayload(bytes, pos + 2, segLength - 2)) {
        const segmentCopy = bytes.slice(markerStart, segEnd);
        const hasGps = normalizeOrientationAndDetectGps(segmentCopy);
        return { app1Segment: segmentCopy, hasGps };
      }

      pos = segEnd;
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Inserts a normalized EXIF APP1 segment into a freshly encoded JPEG Blob right after SOI/APP0.
 */
export async function injectExifIntoJpegBlob(
  jpegBlob: Blob,
  exif: ExifMetadata | null
): Promise<Blob> {
  if (!exif || exif.app1Segment.length < 18) return jpegBlob;

  try {
    const buffer = await jpegBlob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
      return jpegBlob;
    }

    // Preserve SOI (FF D8) and any leading APP0 (JFIF) segment
    let insertPos = 2;
    let pos = 2;
    while (pos + 3 < bytes.length && bytes[pos] === 0xff) {
      const markerStart = pos;
      let mPos = pos;
      while (mPos < bytes.length && bytes[mPos] === 0xff) mPos++;
      if (mPos + 2 >= bytes.length) break;

      const marker = bytes[mPos];
      if (marker === 0xe0) {
        const segLen = (bytes[mPos + 1] << 8) | bytes[mPos + 2];
        if (segLen < 2 || mPos + 1 + segLen > bytes.length) break;
        pos = mPos + 1 + segLen;
        insertPos = pos;
        continue;
      }

      // Skip any pre-existing empty EXIF APP1 segment emitted by the browser
      if (marker === 0xe1) {
        const segLen = (bytes[mPos + 1] << 8) | bytes[mPos + 2];
        if (
          segLen >= 2 &&
          mPos + 1 + segLen <= bytes.length &&
          isExifPayload(bytes, mPos + 3, segLen - 2)
        ) {
          const before = bytes.subarray(0, markerStart);
          const after = bytes.subarray(mPos + 1 + segLen);
          const out = new Uint8Array(
            before.length + exif.app1Segment.length + after.length
          );
          out.set(before, 0);
          out.set(exif.app1Segment, before.length);
          out.set(after, before.length + exif.app1Segment.length);
          return new Blob([out], { type: 'image/jpeg' });
        }
      }
      break;
    }

    const before = bytes.subarray(0, insertPos);
    const after = bytes.subarray(insertPos);
    const out = new Uint8Array(
      before.length + exif.app1Segment.length + after.length
    );
    out.set(before, 0);
    out.set(exif.app1Segment, before.length);
    out.set(after, before.length + exif.app1Segment.length);
    return new Blob([out], { type: 'image/jpeg' });
  } catch {
    return jpegBlob;
  }
}
