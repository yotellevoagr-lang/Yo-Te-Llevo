import { storage } from './firebase';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';

export type StorageFolder =
  | 'trips'
  | 'flyers'
  | 'settings'
  | 'gallery'
  | 'community'
  | 'raffles'
  | 'receipts'
  | 'private';

const ALLOWED_ROOT_FOLDERS = new Set<StorageFolder>([
  'trips',
  'flyers',
  'settings',
  'gallery',
  'community',
  'raffles',
  'receipts',
  'private',
]);

const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

const ALLOWED_VIDEO_MIME = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB

function normalizeFolderPath(folder: string): string {
  const cleaned = String(folder || '')
    .trim()
    .replace(/^\/+|\/+$/g, '');

  const segments = cleaned.split('/').filter(Boolean);
  if (segments.length === 0 || segments.length > 2) {
    throw new Error('Carpeta de almacenamiento inválida.');
  }

  const root = segments[0] as StorageFolder;
  if (!ALLOWED_ROOT_FOLDERS.has(root)) {
    throw new Error(`Carpeta de almacenamiento no permitida: ${root}`);
  }

  if (segments.length === 2) {
    // Allow strictly sanitized 2nd segment only for receipts sub-templates (e.g. template1-page1)
    if (root !== 'receipts' || !/^[a-zA-Z0-9_-]{1,48}$/.test(segments[1])) {
      throw new Error('Subcarpeta de almacenamiento no permitida.');
    }
    return `${root}/${segments[1]}`;
  }

  return root;
}

function validateFileForFolder(file: File, rootFolder: StorageFolder): {
  contentType: string;
  extension: string;
} {
  const mime = String(file.type || '').toLowerCase().trim();
  const isImage = ALLOWED_IMAGE_MIME.has(mime);
  const isVideo = ALLOWED_VIDEO_MIME.has(mime);

  const videosAllowed =
    rootFolder === 'gallery' ||
    rootFolder === 'flyers' ||
    rootFolder === 'community' ||
    rootFolder === 'settings';

  if (!isImage && !(videosAllowed && isVideo)) {
    throw new Error(
      videosAllowed
        ? 'Formato de archivo no permitido. Usá imágenes (JPG, PNG, WebP, GIF) o videos (MP4, WebM, MOV).'
        : 'Formato de archivo no permitido. Usá imágenes seguras (JPG, PNG, WebP, GIF; no SVG).'
    );
  }

  const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (file.size <= 0 || file.size > maxBytes) {
    throw new Error(
      isVideo
        ? 'El video supera el límite máximo permitido de 50 MB.'
        : 'La imagen supera el límite máximo permitido de 10 MB.'
    );
  }

  const extension = MIME_TO_EXT[mime] || 'bin';
  return { contentType: mime, extension };
}

function sanitizeCustomFileName(raw?: string): string | null {
  if (!raw) return null;
  const clean = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 64);
  return clean || null;
}

export async function uploadFileToStorage(
  file: File,
  folder: StorageFolder | string,
  customFileName?: string
): Promise<string> {
  try {
    const safeFolder = normalizeFolderPath(folder);
    const rootFolder = safeFolder.split('/')[0] as StorageFolder;
    const { contentType, extension } = validateFileForFolder(file, rootFolder);

    const timestamp = Date.now();
    const randomId = Math.random().toString(36).substring(2, 9);
    const safeCustom = sanitizeCustomFileName(customFileName);
    const fileName = safeCustom
      ? `${safeCustom}_${timestamp}_${randomId}.${extension}`
      : `${timestamp}_${randomId}.${extension}`;

    const storageRef = ref(storage, `${safeFolder}/${fileName}`);

    const metadata = {
      contentType,
      cacheControl:
        rootFolder === 'receipts' || rootFolder === 'private'
          ? 'private, max-age=300'
          : 'public, max-age=31536000',
    };

    await uploadBytes(storageRef, file, metadata);
    const downloadUrl = await getDownloadURL(storageRef);

    return downloadUrl;
  } catch (error: any) {
    console.error('Error uploading to Firebase Storage:', error?.code || '', error?.message || error);
    throw error;
  }
}

export async function uploadMultipleFilesToStorage(
  files: { file: File; id: string; type: 'image' | 'video' }[],
  folder: StorageFolder | string
): Promise<{ id: string; url: string; type: 'image' | 'video' }[]> {
  const uploadPromises = files.map(async ({ file, id, type }) => {
    const url = await uploadFileToStorage(file, folder);
    return { id, url, type };
  });

  return Promise.all(uploadPromises);
}

export async function deleteFileFromStorage(fileUrl: string): Promise<boolean> {
  try {
    if (!isStorageUrl(fileUrl)) {
      return true;
    }

    const parsed = new URL(fileUrl);
    const pathMatch = parsed.pathname.match(/\/o\/(.+)$/);
    if (!pathMatch) {
      console.warn('Could not extract path from storage URL:', fileUrl);
      return false;
    }
    const filePath = decodeURIComponent(pathMatch[1]);
    if (filePath.includes('..') || filePath.startsWith('/')) {
      return false;
    }
    const rootSegment = filePath.split('/')[0] as StorageFolder;
    if (!ALLOWED_ROOT_FOLDERS.has(rootSegment)) {
      return false;
    }

    const storageRef = ref(storage, filePath);
    await deleteObject(storageRef);
    return true;
  } catch (error: any) {
    if (error?.code === 'storage/object-not-found') {
      return true;
    }
    console.error('Error deleting file from storage:', error);
    return false;
  }
}

export async function deleteMultipleFilesFromStorage(urls: string[]): Promise<void> {
  const deletePromises = urls.map((url) => deleteFileFromStorage(url));
  await Promise.all(deletePromises);
}

export function isStorageUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'firebasestorage.googleapis.com' ||
      host === 'storage.googleapis.com' ||
      host.endsWith('.firebasestorage.app')
    );
  } catch {
    return false;
  }
}

export function isDataUrl(url: string): boolean {
  return typeof url === 'string' && url.startsWith('data:');
}
