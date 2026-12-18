import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  GenerationJob,
  StudioSettings,
  UploadedReference,
} from '../shared/types.ts';

export interface StudioDatabaseSnapshot {
  jobs: GenerationJob[];
  uploads: UploadedReference[];
  settings: StudioSettings;
}

export interface StorageRepository {
  init(): Promise<void>;
  getSettings(): Promise<StudioSettings>;
  updateSettings(partial: Partial<StudioSettings>): Promise<StudioSettings>;
  listUploads(): Promise<UploadedReference[]>;
  getUploadById(id: string): Promise<UploadedReference | null>;
  saveUploadBuffer(params: {
    buffer: Buffer;
    mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
    originalName: string;
    label?: string;
    isCharacterReference?: boolean;
  }): Promise<UploadedReference>;
  toggleCharacterReference(
    id: string,
    isCharacterReference: boolean,
    label?: string
  ): Promise<UploadedReference | null>;
  deleteUpload(id: string): Promise<boolean>;
  readUploadBytes(upload: UploadedReference): Promise<Buffer>;
  listJobs(): Promise<GenerationJob[]>;
  getJobById(id: string): Promise<GenerationJob | null>;
  createJob(job: GenerationJob): Promise<GenerationJob>;
  updateJob(
    id: string,
    updater: (existing: GenerationJob) => GenerationJob
  ): Promise<GenerationJob | null>;
  deleteJob(id: string): Promise<boolean>;
  saveGeneratedImageBuffer(params: {
    buffer: Buffer;
    extension: 'png' | 'jpg' | 'webp';
  }): Promise<{ id: string; filename: string; url: string }>;
  resolveSafeFilePath(
    folder: 'uploads' | 'generations',
    filename: string
  ): string;
}

const DEFAULT_SETTINGS: StudioSettings = {
  comfyuiUrl: 'http://127.0.0.1:8188',
  comfyuiGpuUrl: '',
  preferredComfyEndpoint: 'auto',
  defaultCheckpoint: '',
  timeoutMs: 600_000,
  defaultStyleId: 'african-semi-realistic',
  defaultSteps: 28,
  defaultCfg: 7,
  allowExternalProvider: false,
  externalConsentGiven: false,
};

const MIME_TO_EXT: Record<'image/png' | 'image/jpeg' | 'image/webp', string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

export function detectImageMimeFromMagicBytes(
  buffer: Buffer
): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (buffer.length < 12) {
    return null;
  }
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export function readImageDimensionsFromBuffer(
  buffer: Buffer,
  mimeType: string
): { width: number; height: number } | null {
  if (mimeType === 'image/png' && buffer.length >= 24) {
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    if (width > 0 && height > 0) {
      return { width, height };
    }
  }

  if (mimeType === 'image/jpeg' && buffer.length >= 4) {
    let offset = 2;
    while (offset + 4 < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buffer[offset + 1];
      if (marker === 0xd9 || marker === 0xda) {
        break;
      }
      if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
        offset += 2;
        continue;
      }
      if (offset + 4 >= buffer.length) {
        break;
      }
      const segLength = buffer.readUInt16BE(offset + 2);
      if (segLength < 2) {
        break;
      }
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && offset + 9 <= buffer.length) {
        const height = buffer.readUInt16BE(offset + 5);
        const width = buffer.readUInt16BE(offset + 7);
        if (width > 0 && height > 0) {
          return { width, height };
        }
      }
      offset += 2 + segLength;
    }
  }

  if (mimeType === 'image/webp' && buffer.length >= 30) {
    const chunkHeader = buffer.subarray(12, 16).toString('ascii');
    if (chunkHeader === 'VP8X' && buffer.length >= 30) {
      const width = 1 + buffer.readUIntLE(24, 3);
      const height = 1 + buffer.readUIntLE(27, 3);
      if (width > 0 && height > 0) {
        return { width, height };
      }
    } else if (chunkHeader === 'VP8 ' && buffer.length >= 30) {
      const width = buffer.readUInt16LE(26) & 0x3fff;
      const height = buffer.readUInt16LE(28) & 0x3fff;
      if (width > 0 && height > 0) {
        return { width, height };
      }
    } else if (chunkHeader === 'VP8L' && buffer.length >= 25) {
      const b1 = buffer[21];
      const b2 = buffer[22];
      const b3 = buffer[23];
      const b4 = buffer[24];
      const width = 1 + (((b2 & 0x3f) << 8) | b1);
      const height = 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6));
      if (width > 0 && height > 0) {
        return { width, height };
      }
    }
  }

  return null;
}

export function computeProportionalDimensions(
  srcWidth: number,
  srcHeight: number,
  targetW: number,
  targetH: number
): { width: number; height: number } {
  if (
    !Number.isFinite(srcWidth) ||
    !Number.isFinite(srcHeight) ||
    srcWidth <= 0 ||
    srcHeight <= 0
  ) {
    return {
      width: Math.max(256, Math.min(1024, Math.round(targetW / 8) * 8)),
      height: Math.max(256, Math.min(1024, Math.round(targetH / 8) * 8)),
    };
  }

  const longBudget = Math.max(targetW, targetH);
  const shortBudget = Math.min(targetW, targetH);
  const boxW = srcWidth >= srcHeight ? longBudget : shortBudget;
  const boxH = srcWidth >= srcHeight ? shortBudget : longBudget;

  const scale = Math.min(boxW / srcWidth, boxH / srcHeight);
  const round8 = (n: number) =>
    Math.max(256, Math.min(1024, Math.round((n * scale) / 8) * 8));

  return {
    width: round8(srcWidth),
    height: round8(srcHeight),
  };
}

export class LocalFileRepository implements StorageRepository {
  private readonly baseDir: string;
  private readonly uploadsDir: string;
  private readonly generationsDir: string;
  private readonly dbPath: string;
  private writeQueue: Promise<void> = Promise.resolve();
  private defaultOverrides: Partial<StudioSettings>;

  constructor(baseDir: string, defaultOverrides: Partial<StudioSettings> = {}) {
    this.baseDir = path.resolve(baseDir);
    this.uploadsDir = path.resolve(this.baseDir, 'uploads');
    this.generationsDir = path.resolve(this.baseDir, 'generations');
    this.dbPath = path.resolve(this.baseDir, 'studio-db.json');
    this.defaultOverrides = defaultOverrides;
  }

  async init(): Promise<void> {
    await fs.mkdir(this.uploadsDir, { recursive: true });
    await fs.mkdir(this.generationsDir, { recursive: true });

    try {
      await fs.access(this.dbPath);
    } catch {
      const initial: StudioDatabaseSnapshot = {
        jobs: [],
        uploads: [],
        settings: {
          ...DEFAULT_SETTINGS,
          ...this.defaultOverrides,
        },
      };
      await this.atomicWriteDb(initial);
    }
  }

  resolveSafeFilePath(
    folder: 'uploads' | 'generations',
    filename: string
  ): string {
    if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/.test(filename)) {
      throw new Error('Nom de fichier non autorisé.');
    }
    const targetDir =
      folder === 'uploads' ? this.uploadsDir : this.generationsDir;
    const resolved = path.resolve(targetDir, filename);
    if (!resolved.startsWith(targetDir + path.sep)) {
      throw new Error('Accès au chemin refusé.');
    }
    return resolved;
  }

  private async readDb(): Promise<StudioDatabaseSnapshot> {
    try {
      const raw = await fs.readFile(this.dbPath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StudioDatabaseSnapshot>;
      return {
        jobs: Array.isArray(parsed.jobs) ? parsed.jobs : [],
        uploads: Array.isArray(parsed.uploads) ? parsed.uploads : [],
        settings: {
          ...DEFAULT_SETTINGS,
          ...this.defaultOverrides,
          ...(parsed.settings ?? {}),
        },
      };
    } catch {
      return {
        jobs: [],
        uploads: [],
        settings: {
          ...DEFAULT_SETTINGS,
          ...this.defaultOverrides,
        },
      };
    }
  }

  private async atomicWriteDb(data: StudioDatabaseSnapshot): Promise<void> {
    const tmpPath = `${this.dbPath}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
    await fs.rename(tmpPath, this.dbPath);
  }

  private enqueueWrite<T>(
    mutator: (db: StudioDatabaseSnapshot) => Promise<{ db: StudioDatabaseSnapshot; result: T }> | { db: StudioDatabaseSnapshot; result: T }
  ): Promise<T> {
    const run = this.writeQueue.then(async () => {
      const current = await this.readDb();
      const { db, result } = await mutator(current);
      await this.atomicWriteDb(db);
      return result;
    });
    this.writeQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  async getSettings(): Promise<StudioSettings> {
    const db = await this.readDb();
    return db.settings;
  }

  async updateSettings(
    partial: Partial<StudioSettings>
  ): Promise<StudioSettings> {
    return this.enqueueWrite((db) => {
      const next: StudioSettings = {
        ...db.settings,
        ...partial,
      };
      return {
        db: { ...db, settings: next },
        result: next,
      };
    });
  }

  async listUploads(): Promise<UploadedReference[]> {
    const db = await this.readDb();
    return [...db.uploads].sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
    );
  }

  async getUploadById(id: string): Promise<UploadedReference | null> {
    const db = await this.readDb();
    return db.uploads.find((u) => u.id === id) ?? null;
  }

  async saveUploadBuffer(params: {
    buffer: Buffer;
    mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
    originalName: string;
    label?: string;
    isCharacterReference?: boolean;
  }): Promise<UploadedReference> {
    const id = `ref_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const ext = MIME_TO_EXT[params.mimeType];
    const filename = `${id}.${ext}`;
    const targetPath = this.resolveSafeFilePath('uploads', filename);

    await fs.writeFile(targetPath, params.buffer);

    const safeLabel = (params.label || params.originalName || 'Image importée')
      .replace(/[<>]/g, '')
      .slice(0, 80);

    const dimensions = readImageDimensionsFromBuffer(
      params.buffer,
      params.mimeType
    );

    const record: UploadedReference = {
      id,
      filename,
      originalName: safeLabel,
      mimeType: params.mimeType,
      sizeBytes: params.buffer.length,
      url: `/api/files/uploads/${filename}`,
      createdAt: new Date().toISOString(),
      label: safeLabel,
      isCharacterReference: Boolean(params.isCharacterReference),
      width: dimensions?.width,
      height: dimensions?.height,
    };

    return this.enqueueWrite((db) => ({
      db: {
        ...db,
        uploads: [record, ...db.uploads],
      },
      result: record,
    }));
  }

  async toggleCharacterReference(
    id: string,
    isCharacterReference: boolean,
    label?: string
  ): Promise<UploadedReference | null> {
    return this.enqueueWrite((db) => {
      let updated: UploadedReference | null = null;
      const uploads = db.uploads.map((item) => {
        if (item.id !== id) {
          return item;
        }
        updated = {
          ...item,
          isCharacterReference,
          label: label ? label.replace(/[<>]/g, '').slice(0, 80) : item.label,
        };
        return updated;
      });
      return {
        db: { ...db, uploads },
        result: updated,
      };
    });
  }

  async deleteUpload(id: string): Promise<boolean> {
    const existing = await this.getUploadById(id);
    if (!existing) {
      return false;
    }
    try {
      const targetPath = this.resolveSafeFilePath('uploads', existing.filename);
      await fs.unlink(targetPath);
    } catch {
      // File may already be missing; proceed with metadata deletion
    }
    return this.enqueueWrite((db) => ({
      db: {
        ...db,
        uploads: db.uploads.filter((item) => item.id !== id),
      },
      result: true,
    }));
  }

  async readUploadBytes(upload: UploadedReference): Promise<Buffer> {
    const targetPath = this.resolveSafeFilePath('uploads', upload.filename);
    return fs.readFile(targetPath);
  }

  async listJobs(): Promise<GenerationJob[]> {
    const db = await this.readDb();
    return [...db.jobs].sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
    );
  }

  async getJobById(id: string): Promise<GenerationJob | null> {
    const db = await this.readDb();
    return db.jobs.find((j) => j.id === id) ?? null;
  }

  async createJob(job: GenerationJob): Promise<GenerationJob> {
    return this.enqueueWrite((db) => ({
      db: {
        ...db,
        jobs: [job, ...db.jobs],
      },
      result: job,
    }));
  }

  async updateJob(
    id: string,
    updater: (existing: GenerationJob) => GenerationJob
  ): Promise<GenerationJob | null> {
    return this.enqueueWrite((db) => {
      let updatedJob: GenerationJob | null = null;
      const jobs = db.jobs.map((job) => {
        if (job.id !== id) {
          return job;
        }
        updatedJob = updater(job);
        return updatedJob;
      });
      return {
        db: { ...db, jobs },
        result: updatedJob,
      };
    });
  }

  async deleteJob(id: string): Promise<boolean> {
    const existing = await this.getJobById(id);
    if (!existing) {
      return false;
    }
    for (const img of existing.outputImages) {
      try {
        const filePath = this.resolveSafeFilePath('generations', img.filename);
        await fs.unlink(filePath);
      } catch {
        // Ignore missing files
      }
    }
    return this.enqueueWrite((db) => ({
      db: {
        ...db,
        jobs: db.jobs.filter((job) => job.id !== id),
      },
      result: true,
    }));
  }

  async saveGeneratedImageBuffer(params: {
    buffer: Buffer;
    extension: 'png' | 'jpg' | 'webp';
  }): Promise<{ id: string; filename: string; url: string }> {
    const id = `img_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const filename = `${id}.${params.extension}`;
    const filePath = this.resolveSafeFilePath('generations', filename);
    await fs.writeFile(filePath, params.buffer);
    return {
      id,
      filename,
      url: `/api/files/generations/${filename}`,
    };
  }
}
