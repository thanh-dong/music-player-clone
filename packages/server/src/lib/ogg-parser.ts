/**
 * Parse an Ogg page starting at `offset` in `data`.
 * Returns the page size (header + segment data) or -1 if incomplete/invalid.
 *
 * Ogg page layout (RFC 3533):
 *   0-3:   "OggS" capture pattern
 *   4:     stream structure version (0)
 *   5:     header type flag
 *   6-13:  granule position (little-endian int64)
 *   14-17: serial number
 *   18-21: page sequence number
 *   22-25: CRC checksum
 *   26:    number of page segments
 *   27..:  segment table (one byte per segment)
 *   ...:   segment data
 */
export function getOggPageSize(data: Uint8Array, offset: number): number {
  // Need at least 27 bytes for the fixed header
  if (offset + 27 > data.length) return -1;
  // Verify "OggS" capture pattern
  if (
    data[offset] !== 0x4f ||
    data[offset + 1] !== 0x67 ||
    data[offset + 2] !== 0x67 ||
    data[offset + 3] !== 0x53
  ) {
    return -1;
  }
  const numSegments = data[offset + 26];
  const headerSize = 27 + numSegments;
  if (offset + headerSize > data.length) return -1;

  let bodySize = 0;
  for (let i = 0; i < numSegments; i++) {
    bodySize += data[offset + 27 + i];
  }
  return headerSize + bodySize;
}

/**
 * Read the granule position (bytes 6-13) of an Ogg page as a bigint.
 * Header pages (OpusHead, OpusTags) have granule_position = 0.
 * Audio pages have granule_position > 0.
 */
export function getOggGranulePosition(data: Uint8Array, offset: number): bigint {
  // Little-endian 64-bit integer at bytes 6-13
  let value = 0n;
  for (let i = 0; i < 8; i++) {
    value |= BigInt(data[offset + 6 + i]) << BigInt(i * 8);
  }
  return value;
}

/**
 * Extract Ogg header pages (granule_position === 0) from a raw chunk.
 * Returns the extracted header pages. Stops capturing once an audio page
 * (granule_position > 0) is encountered or the data is not a valid Ogg page.
 *
 * @returns An object with `headers` (extracted pages) and `done` (whether headers are complete).
 */
export function extractOggHeaderPages(chunk: Uint8Array): {
  headers: Uint8Array[];
  done: boolean;
} {
  const headers: Uint8Array[] = [];
  let offset = 0;

  while (offset < chunk.length) {
    const pageSize = getOggPageSize(chunk, offset);
    if (pageSize < 0) {
      // Not a valid Ogg page boundary — stop scanning
      return { headers, done: true };
    }
    if (offset + pageSize > chunk.length) {
      // Incomplete page in this chunk — stop scanning
      return { headers, done: true };
    }

    const granule = getOggGranulePosition(chunk, offset);
    if (granule > 0n) {
      // This is an audio page — headers are done
      return { headers, done: true };
    }

    // granule_position === 0 → header page (OpusHead or OpusTags)
    headers.push(new Uint8Array(chunk.slice(offset, offset + pageSize)));
    offset += pageSize;
  }

  return { headers, done: false };
}
