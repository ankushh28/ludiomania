/** Largest file we are willing to open in the browser before shrinking it. */
const MAX_SOURCE_BYTES = 12 * 1024 * 1024;

/** Cuts the middle square out of a picture and shrinks it to `size` pixels, as WebP (or JPEG where WebP is not supported). */
export async function squarePicture(file: File, size = 256): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('Choose a picture file.');
  if (file.size > MAX_SOURCE_BYTES) throw new Error('That picture is too big. Choose one under 12 MB.');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('That file could not be opened as a picture.');
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser cannot resize pictures.');
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  const toBlob = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));
  const blob = (await toBlob('image/webp')) ?? (await toBlob('image/jpeg'));
  if (!blob) throw new Error('Could not prepare the picture.');
  return blob;
}
