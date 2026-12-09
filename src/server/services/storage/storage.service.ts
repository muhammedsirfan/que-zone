import { createClient } from '@supabase/supabase-js';
import { getEnv } from '@/server/env';
import { AppError } from '@/server/lib/errors';
import { STRINGS } from '@/shared/strings/en';

export interface StorageProvider {
  createSignedUpload(path: string): Promise<{ uploadUrl: string; token: string }>;
  stat(path: string): Promise<{ sizeBytes: number; contentType: string } | null>;
  getSignedViewUrls(paths: string[], ttlSeconds: number): Promise<Map<string, string>>;
  remove(path: string): Promise<void>;
  /** Public assets (logos). Callers check permissions and file contents first. */
  uploadPublic(bucket: string, path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  removePublic(bucket: string, path: string): Promise<void>;
  publicUrl(bucket: string, path: string): string;
  /** A public asset's bytes, or null if it cannot be read. */
  downloadPublic(bucket: string, path: string): Promise<Uint8Array | null>;
}

const BUCKET = 'ticket-photos';
/** Public bucket for company logos (migration 0008). */
export const BRAND_BUCKET = 'brand-assets';

function failed(): never {
  throw new AppError('QZ_PHOTO_UPLOAD', STRINGS.errors.QZ_PHOTO_UPLOAD);
}

/** Uses the secret key: callers must check permissions before calling. */
class SupabaseStorageProvider implements StorageProvider {
  private bucket(name = BUCKET) {
    const env = getEnv();
    return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    }).storage.from(name);
  }

  async uploadPublic(bucket: string, path: string, bytes: Uint8Array, contentType: string) {
    const { error } = await this.bucket(bucket).upload(path, bytes, { contentType, upsert: false });
    if (error) failed();
  }

  async removePublic(bucket: string, path: string) {
    await this.bucket(bucket).remove([path]);
  }

  async downloadPublic(bucket: string, path: string) {
    const { data, error } = await this.bucket(bucket).download(path);
    if (error || !data) return null;
    return new Uint8Array(await data.arrayBuffer());
  }

  /** Built by hand: the same address the storage client returns, without a network call. */
  publicUrl(bucket: string, path: string) {
    return `${getEnv().NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${bucket}/${path}`;
  }

  async createSignedUpload(path: string) {
    const { data, error } = await this.bucket().createSignedUploadUrl(path);
    if (error || !data) failed();
    return { uploadUrl: data.signedUrl, token: data.token };
  }

  async stat(path: string) {
    const { data, error } = await this.bucket().info(path);
    if (error || !data) return null;
    return { sizeBytes: data.size ?? 0, contentType: data.contentType ?? '' };
  }

  async getSignedViewUrls(paths: string[], ttlSeconds: number) {
    if (paths.length === 0) return new Map<string, string>();
    const { data, error } = await this.bucket().createSignedUrls(paths, ttlSeconds);
    if (error || !data) failed();
    return new Map(data.flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl] as const] : [])));
  }

  async remove(path: string) {
    await this.bucket().remove([path]);
  }
}

const provider = new SupabaseStorageProvider();

export function getStorage(): StorageProvider {
  return provider;
}
