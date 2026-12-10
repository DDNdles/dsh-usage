import zlib from 'node:zlib';

export const DSH_SESSION_LOG_MAX_BYTES = 64 * 1024 * 1024;
export const DSH_SESSION_TEXT_MAX_BYTES = 128 * 1024 * 1024;
export const DSH_SESSION_ZSTD_MAX_WINDOW_BYTES = 128 * 1024 * 1024;

export interface ZstdFrameRange {
  start: number;
  end: number;
  maxContentBytes: number;
}

export interface ZstdInspection {
  frames: number;
  totalContentBytes: number | null;
  maxTotalContentBytes: number;
  frameRanges: ZstdFrameRange[];
}

/**
 * Inspect concatenated Zstandard frames without decompressing them.
 * DeepSeek Harness appends independent zstd frames to `session.v4.jsonl.zstd`,
 * so we locate every frame boundary and verify cumulative plaintext limits
 * before invoking Node's native zstd decoder.
 */
export function inspectDshZstdFrames(
  data: Buffer | Uint8Array,
  maxOutputBytes: number = DSH_SESSION_TEXT_MAX_BYTES,
): ZstdInspection {
  const input = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const limit =
    Number.isSafeInteger(maxOutputBytes) && maxOutputBytes >= 0
      ? maxOutputBytes
      : DSH_SESSION_TEXT_MAX_BYTES;
  let offset = 0;
  let totalContentBytes = 0;
  let allContentSizesDeclared = true;
  let frames = 0;
  const frameRanges: ZstdFrameRange[] = [];

  const need = (count: number, label: string) => {
    if (offset + count > input.length) {
      throw new Error(`Invalid DeepSeek Harness zstd ${label}`);
    }
  };

  const readUnsignedLE = (count: number): bigint => {
    need(count, 'frame header');
    let value = 0n;
    for (let i = 0; i < count; i += 1) {
      value |= BigInt(input[offset + i]!) << BigInt(i * 8);
    }
    offset += count;
    return value;
  };

  while (offset < input.length) {
    const frameStart = offset;
    need(4, 'magic');
    const magic = input.readUInt32LE(offset);
    offset += 4;

    if (magic >= 0x184d2a50 && magic <= 0x184d2a5f) {
      need(4, 'skippable frame size');
      const skipBytes = input.readUInt32LE(offset);
      offset += 4;
      need(skipBytes, 'skippable frame payload');
      offset += skipBytes;
      continue;
    }
    if (magic !== 0xfd2fb528) {
      throw new Error('Invalid DeepSeek Harness zstd frame magic');
    }

    need(1, 'descriptor');
    const descriptor = input[offset++]!;
    if ((descriptor & 0x08) !== 0) {
      throw new Error('Invalid DeepSeek Harness zstd reserved frame bit');
    }
    const contentSizeFlag = descriptor >>> 6;
    const singleSegment = (descriptor & 0x20) !== 0;
    const hasChecksum = (descriptor & 0x04) !== 0;
    const dictionaryIdBytes = [0, 1, 2, 4][descriptor & 0x03]!;
    let windowSize: number | null = null;
    if (!singleSegment) {
      need(1, 'window descriptor');
      const windowDescriptor = input[offset++]!;
      const windowBase = 2 ** (10 + (windowDescriptor >>> 3));
      windowSize = windowBase + (windowBase / 8) * (windowDescriptor & 0x07);
      if (windowSize > DSH_SESSION_ZSTD_MAX_WINDOW_BYTES) {
        throw new Error(
          `DeepSeek Harness zstd window exceeds ${DSH_SESSION_ZSTD_MAX_WINDOW_BYTES} bytes`,
        );
      }
    }
    need(dictionaryIdBytes, 'dictionary id');
    offset += dictionaryIdBytes;

    const contentSizeBytes =
      contentSizeFlag === 0 ? (singleSegment ? 1 : 0) : [0, 2, 4, 8][contentSizeFlag]!;
    let declaredContentBytes: bigint | null = null;
    if (contentSizeBytes > 0) {
      declaredContentBytes = readUnsignedLE(contentSizeBytes);
      if (contentSizeBytes === 2) declaredContentBytes += 256n;
      if (declaredContentBytes > BigInt(limit)) {
        throw new Error(`DeepSeek Harness decompressed session log exceeds ${limit} bytes`);
      }
      if (singleSegment) windowSize = Number(declaredContentBytes);
    } else {
      allContentSizesDeclared = false;
    }

    let lastBlock = false;
    let frameUpperBound = 0;
    while (!lastBlock) {
      need(3, 'block header');
      const blockHeader =
        input[offset]! | (input[offset + 1]! << 8) | (input[offset + 2]! << 16);
      offset += 3;
      lastBlock = (blockHeader & 1) !== 0;
      const blockType = (blockHeader >>> 1) & 0x03;
      const blockSize = blockHeader >>> 3;
      if (blockType === 3) {
        throw new Error('Invalid DeepSeek Harness zstd reserved block type');
      }
      const payloadBytes = blockType === 1 ? 1 : blockSize;
      need(payloadBytes, 'block payload');
      offset += payloadBytes;
      frameUpperBound +=
        blockType === 2 ? Math.min(Number(windowSize) || 128 * 1024, 128 * 1024) : blockSize;
      if (declaredContentBytes === null && frameUpperBound > limit) {
        throw new Error(`DeepSeek Harness decompressed session log exceeds ${limit} bytes`);
      }
    }

    if (hasChecksum) {
      need(4, 'checksum');
      offset += 4;
    }

    const boundedFrameBytes =
      declaredContentBytes === null ? frameUpperBound : Number(declaredContentBytes);
    totalContentBytes += boundedFrameBytes;
    if (allContentSizesDeclared && totalContentBytes > limit) {
      throw new Error(`DeepSeek Harness decompressed session log exceeds ${limit} bytes`);
    }
    frameRanges.push({ start: frameStart, end: offset, maxContentBytes: boundedFrameBytes });
    frames += 1;
  }

  if (frames === 0) {
    throw new Error('DeepSeek Harness zstd log contains no data frames');
  }

  return {
    frames,
    totalContentBytes: allContentSizesDeclared ? totalContentBytes : null,
    maxTotalContentBytes: totalContentBytes,
    frameRanges,
  };
}

/**
 * Decode a single isolated Zstandard frame using Node >= 22.15 / 24 native zlib.
 */
export function decodeDshZstdFrameSync(
  frameBytes: Buffer,
  maxOutputBytes: number = DSH_SESSION_TEXT_MAX_BYTES,
): Buffer {
  const fn = (
    zlib as unknown as {
      zstdDecompressSync?: (buf: Buffer, options?: { maxOutputLength?: number }) => Buffer;
    }
  ).zstdDecompressSync;
  if (typeof fn !== 'function') {
    throw new Error('Node 24+ native zlib.zstdDecompressSync is required to decode .zstd session logs');
  }
  return fn(frameBytes, { maxOutputLength: maxOutputBytes });
}

/**
 * Decode a concatenated multi-frame DSH zstd log buffer into plaintext UTF-8 bytes.
 */
export function decodeDshZstdSync(
  data: Buffer | Uint8Array,
  maxOutputBytes: number = DSH_SESSION_TEXT_MAX_BYTES,
): Buffer {
  const input = Buffer.isBuffer(data) ? data : Buffer.from(data);
  if (input.length === 0) return Buffer.alloc(0);
  const inspected = inspectDshZstdFrames(input, maxOutputBytes);
  const parts: Buffer[] = [];
  let total = 0;
  for (const frame of inspected.frameRanges) {
    const remainingOutputBytes = maxOutputBytes - total;
    const decoded = decodeDshZstdFrameSync(
      input.subarray(frame.start, frame.end),
      remainingOutputBytes,
    );
    total += decoded.length;
    if (total > maxOutputBytes) {
      throw new Error(`DeepSeek Harness decompressed session log exceeds ${maxOutputBytes} bytes`);
    }
    parts.push(decoded);
  }
  if (inspected.totalContentBytes !== null && total !== inspected.totalContentBytes) {
    throw new Error('DeepSeek Harness zstd content size mismatch');
  }
  return Buffer.concat(parts, total);
}
