import {
  computeProportionalDimensions,
  readImageDimensionsFromBuffer,
} from '../repository.ts';

export function readJpegExifOrientation(buffer: Buffer): number {
  if (buffer.length < 16 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    return 1;
  }
  let offset = 2;
  while (offset + 4 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      break;
    }
    const marker = buffer[offset + 1];
    if (marker === 0xda || marker === 0xd9) {
      break;
    }
    const segLen = buffer.readUInt16BE(offset + 2);
    if (marker === 0xe1 && offset + 14 < buffer.length) {
      if (buffer.subarray(offset + 4, offset + 10).toString('ascii') === 'Exif\0\0') {
        const tiffStart = offset + 10;
        const endian = buffer.subarray(tiffStart, tiffStart + 2).toString('ascii');
        const le = endian === 'II';
        const readU16 = (pos: number) =>
          le ? buffer.readUInt16LE(pos) : buffer.readUInt16BE(pos);
        const readU32 = (pos: number) =>
          le ? buffer.readUInt32LE(pos) : buffer.readUInt32BE(pos);

        if (tiffStart + 8 <= buffer.length) {
          const ifdOffset = readU32(tiffStart + 4);
          const ifdPos = tiffStart + ifdOffset;
          if (ifdPos + 2 <= buffer.length) {
            const entries = readU16(ifdPos);
            for (let i = 0; i < entries; i += 1) {
              const entryPos = ifdPos + 2 + i * 12;
              if (entryPos + 12 > buffer.length) {
                break;
              }
              const tag = readU16(entryPos);
              if (tag === 0x0112) {
                const orient = readU16(entryPos + 8);
                if (orient >= 1 && orient <= 8) {
                  return orient;
                }
              }
            }
          }
        }
      }
    }
    if (segLen < 2) {
      break;
    }
    offset += 2 + segLen;
  }
  return 1;
}

export function analyzeComposition(params: {
  buffer?: Buffer;
  mimeType?: string;
  recordedWidth?: number;
  recordedHeight?: number;
  observedComposition?: string;
}): {
  sourceWidth: number;
  sourceHeight: number;
  exifOrientation: number;
  aspectRatioLabel: string;
  compositionSummary: string;
} {
  let width = params.recordedWidth ?? 0;
  let height = params.recordedHeight ?? 0;
  let exifOrientation = 1;

  if (params.buffer && params.mimeType) {
    if (!width || !height) {
      const parsed = readImageDimensionsFromBuffer(params.buffer, params.mimeType);
      if (parsed) {
        width = parsed.width;
        height = parsed.height;
      }
    }
    if (params.mimeType === 'image/jpeg') {
      exifOrientation = readJpegExifOrientation(params.buffer);
      if (exifOrientation >= 5 && exifOrientation <= 8 && width > 0 && height > 0) {
        const swap = width;
        width = height;
        height = swap;
      }
    }
  }

  if (!width || !height) {
    width = 512;
    height = 640;
  }

  const ratio = width / height;
  const aspectRatioLabel =
    Math.abs(ratio - 1) < 0.08
      ? '1:1'
      : ratio > 1.15
        ? 'paysage'
        : 'portrait';

  return {
    sourceWidth: width,
    sourceHeight: height,
    exifOrientation,
    aspectRatioLabel,
    compositionSummary:
      params.observedComposition?.trim() ||
      `cadrage ${aspectRatioLabel} (${width}×${height}) conservé intégralement`,
  };
}

export function computeArchitectureTargetSize(params: {
  sourceWidth: number;
  sourceHeight: number;
  architecture: 'sdxl' | 'sd15';
  isCpuFallback?: boolean;
}): { width: number; height: number } {
  if (params.isCpuFallback) {
    return computeProportionalDimensions(
      params.sourceWidth,
      params.sourceHeight,
      384,
      512
    );
  }
  if (params.architecture === 'sdxl') {
    return computeProportionalDimensions(
      params.sourceWidth,
      params.sourceHeight,
      768,
      1024
    );
  }
  return computeProportionalDimensions(
    params.sourceWidth,
    params.sourceHeight,
    512,
    640
  );
}
