import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { storage } from '../firebase';

export interface UploadMediaResult {
  url: string;
  storagePath: string | null;
  usedFallback: boolean;
}

const MAX_FALLBACK_DATA_URL_BYTES = 340_000;

async function compressImageToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = objectUrl;
    });

    const attempts = [
      { maxDim: 1080, quality: 0.78 },
      { maxDim: 800, quality: 0.68 },
      { maxDim: 600, quality: 0.56 },
    ];

    for (const attempt of attempts) {
      const scale = Math.min(1, attempt.maxDim / Math.max(img.width, img.height, 1));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas compression unavailable.');

      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', attempt.quality);
      if (dataUrl.length <= MAX_FALLBACK_DATA_URL_BYTES || attempt === attempts[attempts.length - 1]) {
        return dataUrl;
      }
    }

    throw new Error('Could not compress image.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read media file.'));
    reader.readAsDataURL(file);
  });
}

function isStorageRecoverableError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code: string }).code)
      : '';
  return (
    code === 'storage/unknown' ||
    code === 'storage/bucket-not-found' ||
    code === 'storage/unauthorized' ||
    code === 'storage/retry-limit-exceeded' ||
    code === 'storage/unauthenticated'
  );
}

/**
 * Uploads a media file to Firebase Storage with progress updates.
 * If Firebase Storage fails (for example `storage/unknown` when Storage bucket/CORS
 * is not yet provisioned in Firebase Console), automatically falls back to a
 * compressed image payload so photo posts, avatars, covers, and stories still publish cleanly.
 */
export async function uploadMediaFile(
  file: File,
  storagePath: string,
  onProgress?: (pct: number) => void
): Promise<UploadMediaResult> {
  if (storage) {
    try {
      const storageRef = ref(storage, storagePath);
      const url = await new Promise<string>((resolve, reject) => {
        const uploadTask = uploadBytesResumable(storageRef, file, {
          contentType: file.type,
        });

        // Guard against hung retries when Storage bucket is unprovisioned
        const stallTimer = window.setTimeout(() => {
          uploadTask.cancel();
          reject({ code: 'storage/retry-limit-exceeded' });
        }, 25000);

        uploadTask.on(
          'state_changed',
          (snapshot) => {
            const pct = snapshot.totalBytes
              ? Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100)
              : 0;
            onProgress?.(pct);
          },
          (err) => {
            window.clearTimeout(stallTimer);
            reject(err);
          },
          async () => {
            window.clearTimeout(stallTimer);
            try {
              const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
              resolve(downloadUrl);
            } catch (err) {
              reject(err);
            }
          }
        );
      });

      onProgress?.(100);
      return { url, storagePath, usedFallback: false };
    } catch (err) {
      if (!isStorageRecoverableError(err)) {
        throw err;
      }
      console.warn('Firebase Storage unavailable, attempting safe fallback:', err);
    }
  }

  if (file.type.startsWith('image/')) {
    const compressedUrl = await compressImageToDataUrl(file);
    onProgress?.(100);
    return { url: compressedUrl, storagePath: null, usedFallback: true };
  }

  if (file.type.startsWith('video/') && file.size <= 450 * 1024) {
    const dataUrl = await readFileAsDataUrl(file);
    onProgress?.(100);
    return { url: dataUrl, storagePath: null, usedFallback: true };
  }

  throw new Error(
    'Firebase Storage upload failed (storage/unknown). Enable Firebase Storage & Storage Rules in your Firebase Console to upload large videos.'
  );
}
