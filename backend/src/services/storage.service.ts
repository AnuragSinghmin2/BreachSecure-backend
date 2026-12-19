import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { logger } from '../utils/logger';

export interface StorageSaveResult {
  fileRef: string;
  sizeBytes: number;
}

export interface IStorageService {
  saveFile(key: string, data: Buffer | Uint8Array, contentType?: string): Promise<StorageSaveResult>;
  getFileStream(fileRef: string): Promise<Readable>;
  getFilePath(fileRef: string): Promise<string>;
  deleteFile(fileRef: string): Promise<void>;
  fileExists(fileRef: string): Promise<boolean>;
}

export function getCanonicalStorageDir(): string {
  if (process.env.REPORTS_STORAGE_DIR) {
    return process.env.REPORTS_STORAGE_DIR;
  }
  let curr = process.cwd();
  for (let i = 0; i < 4; i++) {
    const pkgPath = path.join(curr, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
        if (pkg.workspaces) {
          return path.join(curr, 'uploads', 'reports');
        }
      } catch {}
    }
    const parent = path.dirname(curr);
    if (parent === curr) break;
    curr = parent;
  }
  return path.resolve(process.cwd(), 'uploads', 'reports');
}

/**
 * Local Disk Storage Provider.
 *
 * PRODUCTION NOTE:
 * When deploying to serverless containers (e.g. Google Cloud Run or AWS ECS/Fargate),
 * instances have ephemeral file systems. Production environments should implement
 * and inject an object storage provider (e.g. Google Cloud Storage or AWS S3)
 * implementing the IStorageService interface.
 */
export class LocalDiskStorageService implements IStorageService {
  private baseDir: string;

  constructor(customDir?: string) {
    this.baseDir = customDir || getCanonicalStorageDir();

    // Ensure the storage directory exists outside web root
    this.ensureDirectoryExists();
  }

  private ensureDirectoryExists(): void {
    try {
      if (!fs.existsSync(this.baseDir)) {
        fs.mkdirSync(this.baseDir, { recursive: true });
      }
    } catch (err: any) {
      logger.error(`[StorageService] Failed to create storage directory ${this.baseDir}: ${err.message}`);
    }
  }

  private resolveSafePath(fileRef: string): string {
    // Sanitize fileRef to prevent path traversal (e.g. ../../)
    const sanitizedKey = path.basename(fileRef);
    return path.join(this.baseDir, sanitizedKey);
  }

  async saveFile(
    key: string,
    data: Buffer | Uint8Array,
    _contentType?: string
  ): Promise<StorageSaveResult> {
    this.ensureDirectoryExists();
    const filePath = this.resolveSafePath(key);
    await fs.promises.writeFile(filePath, data);
    const stats = await fs.promises.stat(filePath);

    return {
      fileRef: path.basename(filePath),
      sizeBytes: stats.size,
    };
  }

  async getFileStream(fileRef: string): Promise<Readable> {
    const filePath = this.resolveSafePath(fileRef);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Report file not found: ${fileRef}`);
    }
    return fs.createReadStream(filePath);
  }

  async getFilePath(fileRef: string): Promise<string> {
    const filePath = this.resolveSafePath(fileRef);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Report file not found: ${fileRef}`);
    }
    return filePath;
  }

  async deleteFile(fileRef: string): Promise<void> {
    try {
      const filePath = this.resolveSafePath(fileRef);
      if (fs.existsSync(filePath)) {
        await fs.promises.unlink(filePath);
      }
    } catch (err: any) {
      // Ignore if file was already removed
      if (err.code !== 'ENOENT') {
        logger.warn(`[StorageService] Failed to delete file ${fileRef}: ${err.message}`);
      }
    }
  }

  async fileExists(fileRef: string): Promise<boolean> {
    const filePath = this.resolveSafePath(fileRef);
    return fs.existsSync(filePath);
  }
}

// Global storage singleton
export let storageService: IStorageService = new LocalDiskStorageService();

export function setStorageService(custom: IStorageService): void {
  storageService = custom;
}
