export type SupportedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export const MAX_MEDIA_BYTES = 5 * 1024 * 1024; // 5 MB (FR-MEDIA-01)

const DATA_URL_RE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/;

export interface SanitizedImageResult {
  mimeType: SupportedImageMime;
  buffer: Buffer;
  originalSizeBytes: number;
  sanitizedSizeBytes: number;
  bytesRemoved: number;
  exifStripped: true;
}

/**
 * Validates MIME declaration, byte size (<= 5 MB), and binary magic bytes (FR-MEDIA-01, NFR-SEC-07).
 */
export function parseAndValidateImageDataUrl(dataUrl: string): {
  valid: boolean;
  mimeType?: SupportedImageMime;
  buffer?: Buffer;
  reason?: string;
} {
  const match = DATA_URL_RE.exec(dataUrl.trim());
  if (!match) {
    return {
      valid: false,
      reason: 'Only base64-encoded JPEG, PNG, or WebP images are allowed.',
    };
  }

  const mimeType = match[1] as SupportedImageMime;
  const base64Clean = (match[2] ?? '').replace(/\s+/g, '');
  if (!base64Clean) {
    return { valid: false, reason: 'Image payload is empty.' };
  }

  const buffer = Buffer.from(base64Clean, 'base64');
  if (buffer.length === 0) {
    return { valid: false, reason: 'Decoded image payload is empty.' };
  }
  if (buffer.length > MAX_MEDIA_BYTES) {
    return {
      valid: false,
      reason: `Image exceeds the maximum allowed size of ${Math.round(MAX_MEDIA_BYTES / (1024 * 1024))} MB.`,
    };
  }

  const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  const matches =
    (mimeType === 'image/jpeg' && isJpeg) ||
    (mimeType === 'image/png' && isPng) ||
    (mimeType === 'image/webp' && isWebp);

  if (!matches) {
    return {
      valid: false,
      reason: 'File content does not match the declared image format.',
    };
  }

  return { valid: true, mimeType, buffer };
}

/**
 * Strips APP1 (EXIF/GPS/XMP), APP2-APP15 metadata segments, and COM comments from JPEG buffers.
 */
function stripJpegMetadata(buffer: Buffer): Buffer {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    return buffer;
  }

  const output: Buffer[] = [buffer.subarray(0, 2)]; // SOI
  let offset = 2;

  while (offset + 1 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      output.push(buffer.subarray(offset));
      break;
    }

    // Skip fill bytes (0xFF padding)
    while (offset < buffer.length && buffer[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buffer.length) break;

    const marker = buffer[offset]!;
    offset += 1;

    // SOS (Start of Scan): append marker + remainder (compressed pixel stream + EOI) untouched
    if (marker === 0xda) {
      output.push(Buffer.from([0xff, marker]));
      output.push(buffer.subarray(offset));
      break;
    }

    // EOI or standalone restart/TEM markers (no length field)
    if (marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      output.push(Buffer.from([0xff, marker]));
      if (marker === 0xd9) break;
      continue;
    }

    if (offset + 2 > buffer.length) break;
    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) {
      break;
    }

    const segmentEnd = offset + segmentLength;
    const shouldStrip =
      (marker >= 0xe1 && marker <= 0xef) || // APP1..APP15 (EXIF, GPS, XMP, ICC, Adobe metadata)
      marker === 0xfe; // COM comment

    if (!shouldStrip) {
      output.push(Buffer.from([0xff, marker]));
      output.push(buffer.subarray(offset, segmentEnd));
    }

    offset = segmentEnd;
  }

  return Buffer.concat(output);
}

const PNG_STRIP_CHUNKS = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME', 'pHYs']);

/**
 * Strips EXIF, text, timestamp, and physical-pixel metadata chunks from PNG buffers.
 */
function stripPngMetadata(buffer: Buffer): Buffer {
  if (buffer.length < 8) return buffer;

  const output: Buffer[] = [buffer.subarray(0, 8)]; // PNG signature
  let offset = 8;

  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const chunkEnd = offset + 12 + length;

    if (chunkEnd > buffer.length) {
      output.push(buffer.subarray(offset));
      break;
    }

    if (!PNG_STRIP_CHUNKS.has(type)) {
      output.push(buffer.subarray(offset, chunkEnd));
    }

    offset = chunkEnd;
    if (type === 'IEND') break;
  }

  return Buffer.concat(output);
}

const WEBP_STRIP_CHUNKS = new Set(['EXIF', 'XMP ']);

/**
 * Strips EXIF and XMP metadata chunks from WebP RIFF containers and updates VP8X flags & file size.
 */
function stripWebpMetadata(buffer: Buffer): Buffer {
  if (buffer.length < 12) return buffer;

  const chunks: Buffer[] = [];
  let offset = 12;

  while (offset + 8 <= buffer.length) {
    const chunkType = buffer.subarray(offset, offset + 4).toString('ascii');
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const paddedSize = chunkSize + (chunkSize % 2);
    const chunkEnd = offset + 8 + paddedSize;

    if (chunkEnd > buffer.length) break;

    if (!WEBP_STRIP_CHUNKS.has(chunkType)) {
      const copy = Buffer.from(buffer.subarray(offset, chunkEnd));
      if (chunkType === 'VP8X' && chunkSize >= 1 && copy.length > 8) {
        // Clear EXIF (bit 3 = 0x08) and XMP (bit 2 = 0x04) metadata presence flags
        copy[8] = copy[8]! & ~(0x08 | 0x04);
      }
      chunks.push(copy);
    }

    offset = chunkEnd;
  }

  const body = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(4 + body.length, 4);
  header.write('WEBP', 8, 'ascii');

  return Buffer.concat([header, body]);
}

/**
 * Strips EXIF, GPS, XMP, and text metadata from supported image formats (FR-MEDIA-02).
 */
export function stripImageMetadata(
  buffer: Buffer,
  mimeType: SupportedImageMime
): SanitizedImageResult {
  const originalSizeBytes = buffer.length;
  const sanitized =
    mimeType === 'image/jpeg'
      ? stripJpegMetadata(buffer)
      : mimeType === 'image/png'
        ? stripPngMetadata(buffer)
        : stripWebpMetadata(buffer);

  return {
    mimeType,
    buffer: sanitized,
    originalSizeBytes,
    sanitizedSizeBytes: sanitized.length,
    bytesRemoved: Math.max(0, originalSizeBytes - sanitized.length),
    exifStripped: true,
  };
}

const EMAIL_PATTERN = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const PHONE_PATTERN = /(?:\+?\d[\d\s\-()]{7,}\d)/g;

/**
 * Detects and masks personal contact details (emails/phones) in public descriptions (PRD §10).
 */
export function sanitizePublicDescription(raw: string): {
  sanitizedText: string;
  warnings: string[];
} {
  let sanitizedText = raw;
  const warnings: string[] = [];

  if (EMAIL_PATTERN.test(raw)) {
    sanitizedText = sanitizedText.replace(EMAIL_PATTERN, '[email hidden]');
    warnings.push(
      'Email addresses were masked from the public description to protect your privacy.'
    );
  }
  EMAIL_PATTERN.lastIndex = 0;

  if (PHONE_PATTERN.test(raw)) {
    sanitizedText = sanitizedText.replace(PHONE_PATTERN, '[phone hidden]');
    warnings.push(
      'Phone numbers were masked from the public description. Use masked in-app chat for handovers.'
    );
  }
  PHONE_PATTERN.lastIndex = 0;

  return { sanitizedText, warnings };
}

/**
 * Rounds coordinates to 3 decimal places (~111 m precision grid) per FR-PRIV-02.
 */
export function fuzzCoordinates(
  coords?: { lat: number; lng: number } | null
): { lat: number; lng: number } | null {
  if (!coords || !Number.isFinite(coords.lat) || !Number.isFinite(coords.lng)) {
    return null;
  }
  return {
    lat: Math.round(coords.lat * 1000) / 1000,
    lng: Math.round(coords.lng * 1000) / 1000,
  };
}
