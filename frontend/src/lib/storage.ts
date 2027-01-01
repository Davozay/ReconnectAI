/* Private photo storage for ReConnect AI (Supabase Storage).
   Buckets are private; display uses short-lived signed URLs (default 60s).
   Object layout "<owner-uid>/<unique-name>" is enforced by storage policies
   so users can never write into another user's folder.

   Every photo is normalized before use (mirrors mobile photo.ts): iPhones
   hand over HEIC files and huge JPEGs the backend rightly rejects, so
   incompatible photos are refused with a clear message and oversized ones
   are transcoded to a sensibly-sized JPEG. Compatible photos pass through
   untouched. */

import { requireSupabase } from './supabase';

export const PROFILE_BUCKET = 'profile-photos';
export const MEMORY_BUCKET = 'memory-photos';
export const CHAT_BUCKET = 'chat-attachments';
export const STORY_BUCKET = 'story-media';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const MAX_BYTES = 5 * 1024 * 1024;
const SIGNED_URL_TTL_SECONDS = 60;
/** Longest edge after normalization — crisp on screen, far under 5 MB. */
const MAX_EDGE = 2048;

export class StorageError extends Error {}

function isHeic(file: File): boolean {
  if (file.type === 'image/heic' || file.type === 'image/heif') return true;
  const name = file.name.split('?')[0].toLowerCase();
  return name.endsWith('.heic') || name.endsWith('.heif');
}

/* Magic-byte sniffing (mirrors backend/app/services/images.py) so the
   stored content type always matches the bytes. */
async function sniffMime(file: File): Promise<string | null> {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'image/png';
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61
  ) {
    return 'image/gif';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

async function currentUserId(): Promise<string> {
  const { data, error } = await requireSupabase().auth.getUser();
  if (error || !data.user) throw new StorageError('You must be signed in.');
  return data.user.id;
}

function objectName(mime: string): string {
  const ext =
    mime === 'image/png'
      ? 'png'
      : mime === 'image/gif'
        ? 'gif'
        : mime === 'image/webp'
          ? 'webp'
          : 'jpg';
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  return `${rand}.${ext}`;
}

async function uploadTo(
  bucket: string,
  file: File,
): Promise<{ path: string; width: number | null; height: number | null }> {
  if (file.size === 0) throw new StorageError('Empty file.');
  if (file.size > MAX_BYTES) {
    throw new StorageError('Photo exceeds the 5 MB limit.');
  }
  if (isHeic(file)) {
    throw new StorageError('That photo is HEIC — please convert it to JPEG first.');
  }
  // Trust the bytes over the declared type (some files lie about it).
  const sniffed = await sniffMime(file).catch(() => null);
  let mime = sniffed ?? file.type;
  if (!ALLOWED_TYPES.has(mime)) {
    throw new StorageError('Only JPEG, PNG, GIF, or WebP photos.');
  }
  let body = file;
  let dims = await readDimensions(body).catch(() => null);
  if (dims && Math.max(dims.width, dims.height) > MAX_EDGE) {
    const small = await downscaleToJpeg(body).catch(() => null);
    if (small) {
      body = small.file;
      mime = 'image/jpeg';
      dims = { width: small.width, height: small.height };
    }
  }
  if (body.size > MAX_BYTES) {
    throw new StorageError('Photo exceeds the 5 MB limit.');
  }
  if (body.size === 0) throw new StorageError('Empty file.');
  const uid = await currentUserId();
  const path = `${uid}/${objectName(mime)}`;
  const { error } = await requireSupabase().storage.from(bucket).upload(path, body, {
    contentType: mime,
    upsert: false,
  });
  if (error) throw new StorageError(error.message || 'Upload failed.');
  return { path, width: dims?.width ?? null, height: dims?.height ?? null };
}

/** Resizes an oversized photo to a sensibly-sized JPEG (mirrors mobile). */
function downscaleToJpeg(file: File): Promise<{ file: File; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight);
      const width = Math.round(img.naturalWidth * scale);
      const height = Math.round(img.naturalHeight * scale);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('canvas unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('could not transcode image'));
            return;
          }
          resolve({ file: new File([blob], 'photo.jpg', { type: 'image/jpeg' }), width, height });
        },
        'image/jpeg',
        0.85,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('unreadable image'));
    };
    img.src = url;
  });
}

function readDimensions(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('unreadable image'));
    };
    img.src = url;
  });
}

async function signedUrl(
  bucket: string,
  path: string,
  expiresIn = SIGNED_URL_TTL_SECONDS,
): Promise<string> {
  if (!path) throw new StorageError('No photo stored.');
  const { data, error } = await requireSupabase().storage.from(bucket).createSignedUrl(path, expiresIn);
  if (error || !data?.signedUrl) {
    throw new StorageError(error?.message || 'Could not load that photo.');
  }
  return data.signedUrl;
}

async function removeFrom(bucket: string, path: string): Promise<void> {
  if (!path) return;
  const { error } = await requireSupabase().storage.from(bucket).remove([path]);
  if (error) throw new StorageError(error.message || 'Could not delete that photo.');
}

/* ---------- profile photos ---------- */

export function uploadProfilePhoto(file: File) {
  return uploadTo(PROFILE_BUCKET, file);
}

export function getProfilePhotoUrl(path: string, expiresIn = SIGNED_URL_TTL_SECONDS) {
  return signedUrl(PROFILE_BUCKET, path, expiresIn);
}

export function deleteProfilePhoto(path: string) {
  return removeFrom(PROFILE_BUCKET, path);
}

/* ---------- memory photos ---------- */

export function uploadMemoryPhoto(file: File) {
  return uploadTo(MEMORY_BUCKET, file);
}

export function getMemoryPhotoUrl(path: string, expiresIn = SIGNED_URL_TTL_SECONDS) {
  return signedUrl(MEMORY_BUCKET, path, expiresIn);
}

export function deleteMemoryPhotoObject(path: string) {
  return removeFrom(MEMORY_BUCKET, path);
}

/* ---------- chat attachments ---------- */

export function uploadChatAttachment(file: File) {
  return uploadTo(CHAT_BUCKET, file);
}

export function getChatAttachmentUrl(path: string, expiresIn = SIGNED_URL_TTL_SECONDS) {
  return signedUrl(CHAT_BUCKET, path, expiresIn);
}

/* ---------- story media ---------- */

export function uploadStoryMedia(file: File) {
  return uploadTo(STORY_BUCKET, file);
}

export function getStoryMediaUrl(path: string, expiresIn = SIGNED_URL_TTL_SECONDS) {
  return signedUrl(STORY_BUCKET, path, expiresIn);
}

export function deleteStoryMedia(path: string) {
  return removeFrom(STORY_BUCKET, path);
}
