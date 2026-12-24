/* Device photo picking for ReConnect AI (expo-image-picker).
   Returns the LocalImage shape the storage layer uploads.

   Every photo is normalized before use: iPhones hand over HEIC files and
   48MP JPEGs that the backend rightly rejects (JPEG/PNG/WebP/GIF only,
   max 8 MB), so incompatible or oversized photos are transcoded to a
   sensibly-sized JPEG. Compatible photos pass through untouched. */

import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import type { LocalImage } from './storage';

export class PhotoPickerError extends Error {}

/** Longest edge after normalization — crisp on device, far under 8 MB. */
const MAX_EDGE = 2048;

function toLocalImage(asset: ImagePicker.ImagePickerAsset): LocalImage {
  return {
    uri: asset.uri,
    mimeType: asset.mimeType,
    fileName: asset.fileName ?? undefined,
    fileSize: asset.fileSize,
    width: asset.width,
    height: asset.height,
  };
}

function isHeic(asset: ImagePicker.ImagePickerAsset): boolean {
  if (asset.mimeType === 'image/heic' || asset.mimeType === 'image/heif') return true;
  const name = (asset.fileName ?? asset.uri).split('?')[0].toLowerCase();
  return name.endsWith('.heic') || name.endsWith('.heif');
}

function isOversized(asset: ImagePicker.ImagePickerAsset): boolean {
  return (asset.width ?? 0) > MAX_EDGE || (asset.height ?? 0) > MAX_EDGE;
}

async function normalize(asset: ImagePicker.ImagePickerAsset): Promise<LocalImage> {
  if (!isHeic(asset) && !isOversized(asset)) return toLocalImage(asset);
  try {
    const actions: { resize: { width: number; height: number } }[] = [];
    if (isOversized(asset)) {
      const scale = MAX_EDGE / Math.max(asset.width, asset.height);
      actions.push({
        resize: {
          width: Math.round(asset.width * scale),
          height: Math.round(asset.height * scale),
        },
      });
    }
    const out = await manipulateAsync(asset.uri, actions, {
      compress: 0.85,
      format: SaveFormat.JPEG,
    });
    return {
      uri: out.uri,
      mimeType: 'image/jpeg',
      fileName: 'photo.jpg',
      width: out.width,
      height: out.height,
    };
  } catch {
    // Transcoding failed (e.g. animated GIF) — hand back the original and
    // let the backend explain with a specific error if it can't use it.
    return toLocalImage(asset);
  }
}

/**
 * Transcodes any photo to JPEG for AI analysis. The Detective only reads
 * pixels, so a guaranteed-consistent JPEG removes every format mismatch.
 */
export async function ensureJpeg(image: LocalImage): Promise<LocalImage> {
  try {
    const out = await manipulateAsync(
      image.uri,
      image.width && image.height && Math.max(image.width, image.height) > MAX_EDGE
        ? [
            {
              resize: {
                width: Math.round((image.width * MAX_EDGE) / Math.max(image.width, image.height)),
                height: Math.round((image.height * MAX_EDGE) / Math.max(image.width, image.height)),
              },
            },
          ]
        : [],
      { compress: 0.85, format: SaveFormat.JPEG },
    );
    return { uri: out.uri, mimeType: 'image/jpeg', fileName: 'photo.jpg', width: out.width, height: out.height };
  } catch {
    return image;
  }
}

/** Opens the system photo library. Returns null when the user cancels. */
export async function pickImageFromLibrary(): Promise<LocalImage | null> {
  const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (status !== 'granted') {
    throw new PhotoPickerError('Photo library access is needed to attach pictures.');
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 1,
  });
  if (result.canceled || result.assets.length === 0) return null;
  return normalize(result.assets[0]);
}

/** Opens the camera. Returns null when the user cancels. */
export async function takePhoto(): Promise<LocalImage | null> {
  const { status } = await ImagePicker.requestCameraPermissionsAsync();
  if (status !== 'granted') {
    throw new PhotoPickerError('Camera access is needed to take pictures.');
  }
  const result = await ImagePicker.launchCameraAsync({ quality: 1 });
  if (result.canceled || result.assets.length === 0) return null;
  return normalize(result.assets[0]);
}
