/* Private photo storage for ReConnect AI (Supabase Storage, native).
   Buckets are private; display uses short-lived signed URLs (default 60s).
   Object layout "<owner-uid>/<unique-name>" is enforced by storage policies
   so users can never write into another user's folder.
   Uploads take expo-image-picker assets (file URIs), not web Files. */

import { requireSupabase } from './supabase';

export const PROFILE_BUCKET = 'profile-photos';
export const MEMORY_BUCKET = 'memory-photos';
export const CHAT_BUCKET = 'chat-attachments';
export const STORY_BUCKET = 'story-media';

export interface LocalImage {
  uri: string;
  mimeType?: string;
  fileName?: string;
  fileSize?: number;
  width?: number;
  height?: number;
}

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const MAX_BYTES = 5 * 1024 * 1024;
const SIGNED_URL_TTL_SECONDS = 60;

export class StorageError extends Error {}

function mimeOf(image: LocalImage): string {
  if (image.mimeType) return image.mimeType;
  const lower = image.uri.split('?')[0].toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

function checkImage(image: LocalImage, mime: string): void {
  if (!ALLOWED_TYPES.has(mime)) {
    throw new StorageError('Only JPEG, PNG, GIF, or WebP photos.');
  }
  if (typeof image.fileSize === 'number') {
    if (image.fileSize === 0) throw new StorageError('Empty file.');
    if (image.fileSize > MAX_BYTES) {
      throw new StorageError('Photo exceeds the 5 MB limit.');
    }
  }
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
  const rand = `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e12).toString(36)}`;
  return `${rand}.${ext}`;
}

/* Magic-byte sniffing (mirrors backend/app/services/images.py) so the
   stored content type always matches the bytes. */
function sniffMime(bytes: Uint8Array): string | null {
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

async function uploadTo(
  bucket: string,
  image: LocalImage,
): Promise<{ path: string; width: number | null; height: number | null }> {
  const uid = await currentUserId();
  const res = await fetch(image.uri);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length === 0) throw new StorageError('Empty file.');
  if (bytes.length > MAX_BYTES) {
    throw new StorageError('Photo exceeds the 5 MB limit.');
  }
  // Trust the bytes over the picker's declared type (some library assets
  // report no MIME type; HEIC was already transcoded at pick time).
  const mime = sniffMime(bytes) ?? mimeOf(image);
  checkImage(image, mime);
  const path = `${uid}/${objectName(mime)}`;
  const { error } = await requireSupabase().storage.from(bucket).upload(path, bytes, {
    contentType: mime,
    upsert: false,
  });
  if (error) throw new StorageError(error.message || 'Upload failed.');
  return { path, width: image.width ?? null, height: image.height ?? null };
}

async function signedUrl(
  bucket: string,
  path: string,
  expiresIn = SIGNED_URL_TTL_SECONDS,
): Promise<string> {
  if (!path) throw new StorageError('No photo stored.');
  const { data, error } = await requireSupabase().storage
    .from(bucket)
    .createSignedUrl(path, expiresIn);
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

export function uploadProfilePhoto(image: LocalImage) {
  return uploadTo(PROFILE_BUCKET, image);
}

export function getProfilePhotoUrl(path: string, expiresIn = SIGNED_URL_TTL_SECONDS) {
  return signedUrl(PROFILE_BUCKET, path, expiresIn);
}

export function deleteProfilePhoto(path: string) {
  return removeFrom(PROFILE_BUCKET, path);
}

/* ---------- memory photos ---------- */

export function uploadMemoryPhoto(image: LocalImage) {
  return uploadTo(MEMORY_BUCKET, image);
}

export function getMemoryPhotoUrl(path: string, expiresIn = SIGNED_URL_TTL_SECONDS) {
  return signedUrl(MEMORY_BUCKET, path, expiresIn);
}

export function deleteMemoryPhotoObject(path: string) {
  return removeFrom(MEMORY_BUCKET, path);
}

/* ---------- chat attachments ---------- */

export function uploadChatAttachment(image: LocalImage) {
  return uploadTo(CHAT_BUCKET, image);
}

export function getChatAttachmentUrl(path: string, expiresIn = SIGNED_URL_TTL_SECONDS) {
  return signedUrl(CHAT_BUCKET, path, expiresIn);
}

/* ---------- story media ---------- */

export function uploadStoryMedia(image: LocalImage) {
  return uploadTo(STORY_BUCKET, image);
}

export function getStoryMediaUrl(path: string, expiresIn = SIGNED_URL_TTL_SECONDS) {
  return signedUrl(STORY_BUCKET, path, expiresIn);
}

export function deleteStoryMedia(path: string) {
  return removeFrom(STORY_BUCKET, path);
}
