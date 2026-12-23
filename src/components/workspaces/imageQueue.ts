/**
 * An image waiting to become a page. File names are not unique — phones and
 * screenshot tools reuse them freely — so each queued image gets its own id
 * and nothing ever looks one up by name.
 */
export type QueuedImage = { id: string; file: File };

let nextId = 0;

export function queueImages(files: File[]): QueuedImage[] {
  return files.map((file) => ({ id: `image-${++nextId}`, file }));
}

/** Returns `items` in the sequence given by `order`, matched by id. */
export function reorderById<T extends { id: string }>(items: T[], order: { id: string }[]): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  return order.flatMap(({ id }) => byId.get(id) ?? []);
}

export const IMAGE_ACCEPT =
  'image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif';

export const NO_IMAGES_MESSAGE = 'Please select valid JPG, PNG, WebP, or HEIC image files.';

/** A first pass by name; the engine checks the contents. Many systems report
 *  no type at all for HEIC, so the extension has to be enough. */
export function looksLikeImage(file: File): boolean {
  return /\.(jpe?g|png|webp|hei[cf])$/i.test(file.name) || file.type.startsWith('image/');
}
