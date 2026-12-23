import { useState } from 'react';
import { FileListItem } from '../common/OrderedFileList';
import { convertImage } from '../../engine/imageConverter';
import { deliverOutputs } from '../../engine/download';
import { toUserMessage } from '../../engine/errors';
import {
  CONVERTED_IMAGES_ZIP_FILENAME,
  convertedImageFilename,
  uniqueFilenames,
} from '../../engine/naming';
import type { ImageFileFormat } from '../../engine/types';
import {
  looksLikeImage,
  NO_IMAGES_MESSAGE,
  QueuedImage,
  queueImages,
  reorderById,
} from './imageQueue';

const count = (n: number) => `${n} ${n === 1 ? 'image' : 'images'}`;

export interface ImageConversionState {
  images: QueuedImage[];
  format: ImageFileFormat;
  progress: { done: number; total: number } | null;
  errorMessage: string | null;
  successMessage: string | null;
  handleFiles: (files: File[]) => void;
  handleReorder: (order: FileListItem[]) => void;
  handleRemove: (id: string) => void;
  handleFormatChange: (format: ImageFileFormat) => void;
  handleClear: () => void;
  handleConvert: () => Promise<void>;
  dismissError: () => void;
  dismissSuccess: () => void;
}

/**
 * State for the Image to Image tab, kept in the parent workspace so switching
 * tabs preserves the queue, running conversion, and messages.
 */
export function useImageConversion(): ImageConversionState {
  const [images, setImages] = useState<QueuedImage[]>([]);
  const [format, setFormat] = useState<ImageFileFormat>('jpeg');
  /** `null` when nothing is running. */
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const busy = progress !== null;

  const clearMessages = () => {
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const handleFiles = (files: File[]) => {
    clearMessages();
    const accepted = files.filter(looksLikeImage);
    if (accepted.length === 0) {
      setErrorMessage(NO_IMAGES_MESSAGE);
      return;
    }
    setImages((current) => [...current, ...queueImages(accepted)]);
  };

  const handleReorder = (order: FileListItem[]) => {
    setImages((current) => reorderById(current, order));
  };

  const handleRemove = (id: string) => {
    setImages((current) => current.filter((image) => image.id !== id));
  };

  const handleClear = () => {
    setImages([]);
    clearMessages();
  };

  const handleConvert = async () => {
    if (busy || images.length === 0) return;
    clearMessages();
    setProgress({ done: 0, total: images.length });

    // One at a time: a decoded photo can take a couple of hundred megabytes.
    const converted: { name: string; data: Blob }[] = [];
    const failures: string[] = [];
    for (const [index, { file }] of images.entries()) {
      try {
        const data = await convertImage(file, format);
        converted.push({ name: convertedImageFilename(file.name, format), data });
      } catch (error) {
        failures.push(toUserMessage(error));
      }
      setProgress({ done: index + 1, total: images.length });
    }

    try {
      if (converted.length > 0) {
        const names = uniqueFilenames(converted.map(({ name }) => name));
        const plan = await deliverOutputs(
          converted.map(({ data }, index) => ({ name: names[index], data })),
          CONVERTED_IMAGES_ZIP_FILENAME,
          `image/${format}`,
        );
        setSuccessMessage(`Converted ${count(converted.length)} into "${plan.name}".`);
      }
    } catch (error) {
      failures.push(toUserMessage(error));
    }
    // The list is kept either way, so another format is one click away.
    if (failures.length > 0) setErrorMessage(failures.join(' '));
    setProgress(null);
  };

  return {
    images,
    format,
    progress,
    errorMessage,
    successMessage,
    handleFiles,
    handleReorder,
    handleRemove,
    handleFormatChange: setFormat,
    handleClear,
    handleConvert,
    dismissError: () => setErrorMessage(null),
    dismissSuccess: () => setSuccessMessage(null),
  };
}
