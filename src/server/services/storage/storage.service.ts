import { createClient } from '@supabase/supabase-js';
import { getEnv } from '@/server/env';
import { AppError } from '@/server/lib/errors';
import { STRINGS } from '@/shared/strings/en';

export interface StorageProvider {
  createSignedUpload(path: string): Promise<{ uploadUrl: string; token: string }>;
  stat(path: string): Promise<{ sizeBytes: number; contentType: string } | null>;
  getSignedViewUrls(paths: string[], ttlSeconds: number): Promise<Map<string, string>>;
  remove(path: string): Promise<void>;
}

const BUCKET = 'ticket-photos';

function failed(): never {
  throw new AppError('QZ_PHOTO_UPLOAD', STRINGS.errors.QZ_PHOTO_UPLOAD);
}

/** Uses the secret key: callers must check permissions before calling. */
class SupabaseStorageProvider implements StorageProvider {
  private bucket() {
    const env = getEnv();
    return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    }).storage.from(BUCKET);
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
