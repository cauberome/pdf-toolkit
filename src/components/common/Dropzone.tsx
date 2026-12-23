import React, { useRef, useState } from 'react';
import { UploadCloud, FileType } from 'lucide-react';

interface DropzoneProps {
  onFilesSelected: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  title?: string;
  subtitle?: string;
  disabled?: boolean;
  id?: string;
}

export const Dropzone: React.FC<DropzoneProps> = ({
  onFilesSelected,
  accept = '.pdf,application/pdf',
  multiple = false,
  title = 'Drop files here or click to browse',
  subtitle = 'PDF files only • Processed entirely on your machine',
  disabled = false,
  id = 'file-dropzone',
}) => {
  const [isDragOver, setIsDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    setIsDragOver(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (disabled) return;

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const files = Array.from(e.dataTransfer.files);
      onFilesSelected(files);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const files = Array.from(e.target.files);
      onFilesSelected(files);
      // Reset input value so selecting the same file again triggers change
      e.target.value = '';
    }
  };

  const handleClick = () => {
    if (!disabled && inputRef.current) {
      inputRef.current.click();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
      e.preventDefault();
      handleClick();
    }
  };

  return (
    <div
      id={id}
      className={`dropzone-root ${isDragOver ? 'drag-over' : ''} ${disabled ? 'disabled' : ''}`}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      tabIndex={disabled ? -1 : 0}
      role="button"
      aria-label={`${title}. ${subtitle}`}
      aria-disabled={disabled}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        onChange={handleInputChange}
        style={{ display: 'none' }}
        tabIndex={-1}
        aria-hidden="true"
      />

      <div className="dropzone-sheet">
        <span className="dropzone-fold" aria-hidden="true" />

        <div className="dropzone-icon-box">
          {isDragOver ? (
            <UploadCloud size={32} className="dropzone-icon" />
          ) : (
            <FileType size={32} className="dropzone-icon" />
          )}
        </div>

        <div className="dropzone-content">
          <p className="dropzone-title">{title}</p>
          <p className="dropzone-subtitle">{subtitle}</p>
        </div>

        <div className="dropzone-browse-badge">
          <span>Choose {multiple ? 'Files' : 'File'}</span>
        </div>
      </div>

      <style>{`
        .dropzone-root {
          cursor: pointer;
          position: relative;
          outline: none;
          filter: drop-shadow(0 1px 2px var(--border-subtle));
          transition: transform var(--transition-fast);
        }
        .dropzone-sheet {
          position: relative;
          background: var(--bg-card);
          border: 1px solid var(--border-strong);
          padding: 2.75rem 1.5rem;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 1rem;
          text-align: center;
          clip-path: polygon(0 0, calc(100% - 28px) 0, 100% 28px, 100% 100%, 0 100%);
          transition: background-color var(--transition-fast), border-color var(--transition-fast),
            transform var(--transition-fast);
        }
        .dropzone-fold {
          position: absolute;
          top: 0;
          right: 0;
          width: 28px;
          height: 28px;
          background: var(--desk-rule);
          clip-path: polygon(0 0, 0 100%, 100% 100%);
          transform-origin: 100% 0;
          transition: transform var(--transition-fast), background-color var(--transition-fast);
          pointer-events: none;
        }
        .dropzone-root:hover:not(.disabled) .dropzone-sheet {
          border-color: var(--accent-primary);
          background: var(--bg-card-hover);
          transform: translateY(-2px);
        }
        .dropzone-root:hover:not(.disabled) .dropzone-fold {
          transform: scale(1.15);
        }
        .dropzone-root:focus-visible {
          outline: 3px solid var(--accent-primary);
          outline-offset: 3px;
        }
        .dropzone-root:focus-visible .dropzone-sheet {
          border-color: var(--accent-primary);
        }
        .dropzone-root.drag-over .dropzone-sheet {
          border-color: var(--accent-primary);
          background: var(--accent-primary-light);
          transform: translateY(-4px);
        }
        .dropzone-root.drag-over .dropzone-fold {
          transform: scale(1.45);
          background: var(--accent-primary-border);
        }
        .dropzone-root.disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .dropzone-icon-box {
          width: 56px;
          height: 56px;
          border-radius: var(--radius-full);
          background: var(--accent-primary-light);
          border: 1px solid var(--accent-primary-border);
          display: flex;
          align-items: center;
          justify-content: center;
          color: var(--accent-primary);
          transition: transform var(--transition-fast);
        }
        .dropzone-root:hover:not(.disabled) .dropzone-icon-box {
          transform: scale(1.06);
        }
        .dropzone-title {
          font-size: 1.15rem;
          font-weight: 600;
          color: var(--text-primary);
          margin-bottom: 0.25rem;
        }
        .dropzone-subtitle {
          font-size: 0.85rem;
          color: var(--text-muted);
        }
        .dropzone-browse-badge {
          display: inline-flex;
          padding: 0.45rem 1rem;
          font-size: 0.85rem;
          font-weight: 600;
          border-radius: var(--radius-md);
          background: var(--surface-sunken);
          color: var(--text-primary);
          border: 1px solid var(--border-strong);
          transition: background-color var(--transition-fast), border-color var(--transition-fast),
            color var(--transition-fast);
        }
        .dropzone-root:hover:not(.disabled) .dropzone-browse-badge {
          background: var(--accent-primary-light);
          color: var(--accent-primary);
          border-color: var(--accent-primary-border);
        }
      `}</style>
    </div>
  );
};
