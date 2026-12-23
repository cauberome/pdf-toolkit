import React, { useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { Dropzone } from '../common/Dropzone';
import { FileListItem, OrderedFileList } from '../common/OrderedFileList';
import { ProgressBar } from '../common/ProgressBar';
import { StatusAlert } from '../common/StatusAlert';
import { canWriteWebp } from '../../engine/imageConverter';
import type { ImageFileFormat } from '../../engine/types';
import { IMAGE_ACCEPT } from './imageQueue';
import { ImageConversionState, useImageConversion } from './useImageConversion';

const FORMAT_LABELS: Record<ImageFileFormat, string> = { jpeg: 'JPG', png: 'PNG', webp: 'WebP' };

const count = (n: number) => `${n} ${n === 1 ? 'image' : 'images'}`;

interface ImageConversionPanelProps {
  state?: ImageConversionState;
}

/** Converts image files, including iPhone photos, to another image format. */
export const ImageConversionPanel: React.FC<ImageConversionPanelProps> = ({ state }) => {
  const localState = useImageConversion();
  const {
    images,
    format,
    progress,
    errorMessage,
    successMessage,
    handleFiles,
    handleReorder,
    handleRemove,
    handleFormatChange,
    handleClear,
    handleConvert,
    dismissError,
    dismissSuccess,
  } = state ?? localState;
  const [webpAvailable] = useState(canWriteWebp);
  const busy = progress !== null;

  const items: FileListItem[] = images.map(({ id, file }) => ({
    id,
    name: file.name,
    size: file.size,
    status: 'ready',
  }));

  return (
    <>
      <Dropzone
        onFilesSelected={handleFiles}
        accept={IMAGE_ACCEPT}
        multiple={true}
        title="Drop JPG, PNG, WebP, or iPhone (HEIC) photos here"
        subtitle="Change one image or many to another format"
        disabled={busy}
      />

      {images.length > 0 && (
        <div className="glass-panel convert-card">
          <OrderedFileList
            files={items}
            onReorder={handleReorder}
            onRemove={handleRemove}
          />

          <div className="convert-action-bar">
            <div className="controls-group">
              <div className="control-item">
                <label className="control-label" htmlFor="image-target-select">
                  Convert to
                </label>
                <select
                  id="image-target-select"
                  className="control-select"
                  value={format}
                  onChange={(event) => handleFormatChange(event.target.value as ImageFileFormat)}
                  disabled={busy}
                >
                  <option value="jpeg">JPG (smaller, opens anywhere)</option>
                  <option value="png">PNG (lossless, keeps transparency)</option>
                  <option value="webp" disabled={!webpAvailable}>
                    {webpAvailable ? 'WebP (smallest)' : 'WebP (not available in this browser)'}
                  </option>
                </select>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleClear}
                disabled={busy}
              >
                <RotateCcw size={16} />
                <span>Clear list</span>
              </button>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={handleConvert}
              disabled={busy}
            >
              <Download size={18} />
              <span>
                Convert {count(images.length)} to {FORMAT_LABELS[format]}
              </span>
            </button>
          </div>
        </div>
      )}

      {progress && (
        <ProgressBar
          percentage={Math.round((progress.done / progress.total) * 100)}
          message={`Finished ${progress.done} of ${progress.total}...`}
        />
      )}

      {errorMessage && (
        <StatusAlert
          type="error"
          title="Error"
          message={errorMessage}
          onDismiss={dismissError}
        />
      )}
      {successMessage && (
        <StatusAlert
          type="success"
          title="Success"
          message={successMessage}
          onDismiss={dismissSuccess}
        />
      )}
    </>
  );
};
