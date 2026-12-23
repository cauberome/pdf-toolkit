import React from 'react';
import { AlertTriangle, Eraser, Move, Paintbrush, Undo2 } from 'lucide-react';
import type { BackgroundPolicy } from '../../engine/idPhotoPresets';

export type BrushToolMode = 'move' | 'keep' | 'remove' | 'outfit' | 'show-photo' | 'show-outfit';

export const WHITE_BACKGROUND = '#ffffff';

const PRESET_COLOURS = [
  { label: 'White', value: WHITE_BACKGROUND },
  { label: 'Light grey', value: '#e6e6e6' },
  { label: 'Blue', value: '#4a90d9' },
] as const;

const BRUSH_SIZES = [
  { label: 'Small', radius: 8 },
  { label: 'Medium', radius: 16 },
  { label: 'Large', radius: 28 },
] as const;

interface IdPhotoBrushControlsProps {
  brushMode: BrushToolMode;
  brushRadius: number;
  canUndo: boolean;
  onBrushModeChange: (mode: BrushToolMode) => void;
  onBrushRadiusChange: (radius: number) => void;
  onUndo: () => void;
}

/** Touch-up brush controls shown directly under the photo frame, above Zoom. */
export const IdPhotoBrushControls: React.FC<IdPhotoBrushControlsProps> = ({
  brushMode,
  brushRadius,
  canUndo,
  onBrushModeChange,
  onBrushRadiusChange,
  onUndo,
}) => (
  <div className="brush-controls-bar">
    <div className="brush-row" role="group" aria-label="Refine edges">
      <button
        type="button"
        className={`bg-swatch-btn ${brushMode === 'move' ? 'active' : ''}`}
        onClick={() => onBrushModeChange('move')}
        aria-pressed={brushMode === 'move'}
      >
        <Move size={14} aria-hidden="true" />
        <span>Move</span>
      </button>
      <button
        type="button"
        className={`bg-swatch-btn ${brushMode === 'keep' ? 'active' : ''}`}
        onClick={() => onBrushModeChange('keep')}
        aria-pressed={brushMode === 'keep'}
      >
        <Paintbrush size={14} aria-hidden="true" />
        <span>Keep</span>
      </button>
      <button
        type="button"
        className={`bg-swatch-btn ${brushMode === 'remove' ? 'active' : ''}`}
        onClick={() => onBrushModeChange('remove')}
        aria-pressed={brushMode === 'remove'}
      >
        <Eraser size={14} aria-hidden="true" />
        <span>Remove</span>
      </button>
      <button
        type="button"
        className="bg-swatch-btn"
        onClick={onUndo}
        disabled={!canUndo}
      >
        <Undo2 size={14} aria-hidden="true" />
        <span>Undo</span>
      </button>
    </div>

    {(brushMode === 'keep' ||
      brushMode === 'remove' ||
      brushMode === 'show-photo' ||
      brushMode === 'show-outfit') && (
      <div className="brush-size-row" role="group" aria-label="Brush size">
        <span className="brush-size-label">Brush size</span>
        {BRUSH_SIZES.map((size) => (
          <button
            key={size.label}
            type="button"
            className={`bg-swatch-btn ${brushRadius === size.radius ? 'active' : ''}`}
            onClick={() => onBrushRadiusChange(size.radius)}
            aria-pressed={brushRadius === size.radius}
          >
            {size.label}
          </button>
        ))}
      </div>
    )}

    <style>{`
      .brush-controls-bar {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 0.45rem;
      }
      .brush-row,
      .brush-size-row {
        display: flex;
        align-items: center;
        justify-content: center;
        flex-wrap: wrap;
        gap: 0.45rem;
      }
      .brush-size-label {
        font-size: 0.8rem;
        color: var(--text-muted);
      }
    `}</style>
  </div>
);

interface IdPhotoBackgroundProps {
  policy: BackgroundPolicy;
  selectedColour: string | null;
  customColour: string;
  hasDetectedOnce: boolean;
  isDetecting: boolean;
  reapplyNotice: string | null;
  onSelectColour: (colour: string | null) => void;
  onCustomColourChange: (colour: string) => void;
}

export const IdPhotoBackground: React.FC<IdPhotoBackgroundProps> = ({
  policy,
  selectedColour,
  customColour,
  hasDetectedOnce,
  isDetecting,
  reapplyNotice,
  onSelectColour,
  onCustomColourChange,
}) => {
  if (policy === 'banned') {
    return (
      <div className="bg-controls-section bg-controls-banned">
        <span className="spec-label">Change background</span>
        <p className="spec-value">Off: Taiwan does not accept edited photos.</p>
        <style>{`
          .bg-controls-banned {
            display: flex;
            flex-direction: column;
            gap: 0.35rem;
          }
        `}</style>
      </div>
    );
  }

  const isCustomActive =
    selectedColour !== null && !PRESET_COLOURS.some((c) => c.value === selectedColour);

  return (
    <div className="bg-controls-section">
      <span className="spec-label">Change background</span>

      {policy === 'check-first' && (
        <p className="bg-policy-warning">
          <AlertTriangle size={14} className="bg-issue-icon" aria-hidden="true" />
          <span>Check that edited photos are accepted before you use this one.</span>
        </p>
      )}

      {!hasDetectedOnce && (
        <p className="bg-download-hint">
          First use downloads the local person detector (about 20 MB) from this site.
        </p>
      )}

      <div className="bg-colour-row" role="group" aria-label="Background colour">
        <button
          type="button"
          className={`bg-swatch-btn ${selectedColour === null ? 'active' : ''}`}
          onClick={() => onSelectColour(null)}
          disabled={isDetecting}
          aria-pressed={selectedColour === null}
        >
          Original
        </button>

        {PRESET_COLOURS.map((colour) => (
          <button
            key={colour.value}
            type="button"
            className={`bg-swatch-btn ${selectedColour === colour.value ? 'active' : ''}`}
            onClick={() => onSelectColour(colour.value)}
            disabled={isDetecting}
            aria-pressed={selectedColour === colour.value}
          >
            <span
              className="bg-swatch-dot"
              style={{ backgroundColor: colour.value }}
              aria-hidden="true"
            />
            <span>{colour.label}</span>
          </button>
        ))}

        <div className="bg-custom-group">
          <button
            type="button"
            className={`bg-swatch-btn ${isCustomActive ? 'active' : ''}`}
            onClick={() => onSelectColour(customColour)}
            disabled={isDetecting}
            aria-pressed={isCustomActive}
          >
            <span
              className="bg-swatch-dot"
              style={{ backgroundColor: customColour }}
              aria-hidden="true"
            />
            <span>Custom</span>
          </button>
          <input
            type="color"
            className="bg-custom-input"
            aria-label="Custom background colour"
            value={customColour}
            onChange={(e) => onCustomColourChange(e.target.value)}
          />
        </div>
      </div>

      {isDetecting && (
        <p className="bg-status-note" role="status">
          Finding person in your photo...
        </p>
      )}

      {reapplyNotice && (
        <p className="bg-reapply-note" role="status">
          {reapplyNotice}
        </p>
      )}

      <style>{`
        .bg-controls-section {
          display: flex;
          flex-direction: column;
          gap: 0.55rem;
        }
        .bg-policy-warning {
          display: flex;
          align-items: flex-start;
          gap: 0.45rem;
          font-size: 0.84rem;
          color: var(--accent-amber);
        }
        .bg-download-hint {
          font-size: 0.8rem;
          color: var(--text-muted);
        }
        .bg-colour-row {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 0.45rem;
        }
        .bg-custom-group {
          display: inline-flex;
          align-items: center;
          gap: 0.3rem;
        }
        .bg-swatch-btn {
          display: inline-flex;
          align-items: center;
          gap: 0.4rem;
          padding: 0.4rem 0.7rem;
          border-radius: var(--radius-sm);
          border: 1px solid var(--border-medium);
          background: var(--surface-sunken);
          color: var(--text-secondary);
          font-size: 0.83rem;
          font-weight: 600;
          cursor: pointer;
          transition: all var(--transition-fast);
        }
        .bg-swatch-btn:hover:not(:disabled) {
          color: var(--text-primary);
          border-color: var(--accent-primary);
          background: var(--bg-tertiary);
        }
        .bg-swatch-btn.active {
          color: var(--accent-primary);
          background: var(--accent-primary-light);
          border-color: var(--accent-primary-border);
        }
        .bg-swatch-btn:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }
        .bg-swatch-dot {
          width: 12px;
          height: 12px;
          border-radius: 999px;
          border: 1px solid var(--border-strong);
          flex-shrink: 0;
        }
        .bg-custom-input {
          width: 30px;
          height: 30px;
          padding: 2px;
          border-radius: var(--radius-sm);
          border: 1px solid var(--border-strong);
          background: var(--surface-field);
          cursor: pointer;
        }
        .bg-status-note {
          font-size: 0.84rem;
          color: var(--accent-cyan);
        }
        .bg-reapply-note {
          font-size: 0.84rem;
          color: var(--accent-amber);
        }
      `}</style>
    </div>
  );
};
