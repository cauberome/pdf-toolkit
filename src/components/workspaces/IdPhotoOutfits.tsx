import React from 'react';
import { Eye, Move, RotateCcw, Shirt } from 'lucide-react';
import type { Outfit } from '../../engine/outfits';
import type { BrushToolMode } from './IdPhotoBackground';

interface IdPhotoOutfitsProps {
  outfits: readonly Outfit[];
  selectedOutfitId: string | null;
  isLoading: boolean;
  notice?: string | null;
  error?: string | null;
  onSelectOutfit: (outfit: Outfit | null) => void;
}

interface IdPhotoOutfitControlsProps {
  sizePercent: number;
  degrees: number;
  brushMode: BrushToolMode;
  onSizePercentChange: (percent: number) => void;
  onDegreesChange: (degrees: number) => void;
  onFitAgain: () => void;
  onBrushModeChange: (mode: BrushToolMode) => void;
}

function outfitPreviewUrl(file: string): string {
  try {
    return new URL(file, document.baseURI).href;
  } catch {
    return file;
  }
}

/** Outfit adjustment sliders and pointer modes shown directly under the photo frame. */
export const IdPhotoOutfitControls: React.FC<IdPhotoOutfitControlsProps> = ({
  sizePercent,
  degrees,
  brushMode,
  onSizePercentChange,
  onDegreesChange,
  onFitAgain,
  onBrushModeChange,
}) => (
  <div className="outfit-adjust-block">
    <div className="outfit-tools-row" role="group" aria-label="Outfit tools">
      <button
        type="button"
        className={`outfit-tool-btn ${brushMode === 'outfit' ? 'active' : ''}`}
        onClick={() => onBrushModeChange('outfit')}
        aria-pressed={brushMode === 'outfit'}
      >
        <Move size={15} aria-hidden="true" />
        <span>Move outfit</span>
      </button>
      <button
        type="button"
        className={`outfit-tool-btn ${brushMode === 'show-photo' ? 'active' : ''}`}
        onClick={() => onBrushModeChange('show-photo')}
        aria-pressed={brushMode === 'show-photo'}
      >
        <Eye size={15} aria-hidden="true" />
        <span>Show photo</span>
      </button>
      <button
        type="button"
        className={`outfit-tool-btn ${brushMode === 'show-outfit' ? 'active' : ''}`}
        onClick={() => onBrushModeChange('show-outfit')}
        aria-pressed={brushMode === 'show-outfit'}
      >
        <Shirt size={15} aria-hidden="true" />
        <span>Show outfit</span>
      </button>
      <button
        type="button"
        className="outfit-tool-btn"
        onClick={onFitAgain}
      >
        <RotateCcw size={15} aria-hidden="true" />
        <span>Fit again</span>
      </button>
    </div>

    <div className="outfit-slider-row">
      <label className="control-label" htmlFor="id-photo-outfit-size">
        Outfit size
      </label>
      <input
        id="id-photo-outfit-size"
        type="range"
        min={50}
        max={200}
        step={1}
        value={sizePercent}
        onChange={(e) => onSizePercentChange(Number(e.target.value))}
        className="outfit-slider"
      />
      <span className="outfit-slider-value">{sizePercent}%</span>
    </div>

    <div className="outfit-slider-row">
      <label className="control-label" htmlFor="id-photo-outfit-tilt">
        Tilt
      </label>
      <input
        id="id-photo-outfit-tilt"
        type="range"
        min={-15}
        max={15}
        step={1}
        value={degrees}
        onChange={(e) => onDegreesChange(Number(e.target.value))}
        className="outfit-slider"
      />
      <span className="outfit-slider-value">{degrees}°</span>
    </div>

    <style>{`
      .outfit-adjust-block {
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
        width: 100%;
      }
      .outfit-tools-row {
        display: flex;
        align-items: center;
        justify-content: center;
        flex-wrap: wrap;
        gap: 0.45rem;
      }
      .outfit-tool-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 0.4rem;
        min-height: 44px;
        min-width: 44px;
        padding: 0.45rem 0.75rem;
        border-radius: var(--radius-sm);
        border: 1px solid var(--border-strong);
        background: var(--surface-sunken);
        color: var(--text-secondary);
        font-size: 0.83rem;
        font-weight: 600;
        cursor: pointer;
        transition: all var(--transition-fast);
      }
      .outfit-tool-btn:hover:not(:disabled) {
        color: var(--text-primary);
        border-color: var(--accent-primary);
        background: var(--bg-tertiary);
      }
      .outfit-tool-btn.active {
        color: var(--accent-primary);
        background: var(--accent-primary-light);
        border-color: var(--accent-primary-border);
      }
      .outfit-slider-row {
        display: flex;
        align-items: center;
        gap: 0.65rem;
        min-height: 44px;
      }
      .outfit-slider {
        flex: 1 1 auto;
        min-width: 0;
        min-height: 44px;
      }
      .outfit-slider-value {
        font-size: 0.84rem;
        font-variant-numeric: tabular-nums;
        color: var(--text-secondary);
        min-width: 3rem;
        text-align: right;
      }
    `}</style>
  </div>
);

/** Outfit chooser shown in the sidebar below background controls (General photo only). */
export const IdPhotoOutfits: React.FC<IdPhotoOutfitsProps> = ({
  outfits,
  selectedOutfitId,
  isLoading,
  notice = null,
  error = null,
  onSelectOutfit,
}) => {
  if (outfits.length === 0) return null;

  return (
    <div className="outfit-controls-section">
      <span className="spec-label">Outfit</span>

      {notice && (
        <p className="outfit-inline-notice" role="status">
          {notice}
        </p>
      )}

      {error && (
        <p className="outfit-inline-error" role="alert">
          {error}
        </p>
      )}

      <div className="outfit-radio-group" role="radiogroup" aria-label="Outfit">
        <button
          type="button"
          role="radio"
          aria-checked={selectedOutfitId === null}
          className={`outfit-option-btn outfit-option-none ${selectedOutfitId === null ? 'active' : ''}`}
          onClick={() => onSelectOutfit(null)}
        >
          <span className="outfit-none-label">No outfit</span>
        </button>

        {outfits.map((outfit) => {
          const checked = selectedOutfitId === outfit.id;
          return (
            <button
              key={outfit.id}
              type="button"
              role="radio"
              aria-checked={checked}
              className={`outfit-option-btn ${checked ? 'active' : ''}`}
              onClick={() => onSelectOutfit(outfit)}
            >
              <img
                src={outfitPreviewUrl(outfit.file)}
                alt=""
                className="outfit-thumb"
                aria-hidden="true"
              />
              <span className="outfit-option-label">{outfit.label}</span>
            </button>
          );
        })}
      </div>

      <p className="outfit-note">
        For CVs, school and work cards. Do not use this for a passport or official ID.
      </p>

      {isLoading && (
        <p className="outfit-status" role="status">
          Loading outfit...
        </p>
      )}

      <style>{`
        .outfit-controls-section {
          display: flex;
          flex-direction: column;
          gap: 0.6rem;
        }
        .outfit-radio-group {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
          gap: 0.5rem;
        }
        .outfit-option-btn {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 0.4rem;
          min-height: 44px;
          min-width: 44px;
          padding: 0.5rem;
          border-radius: var(--radius-sm);
          border: 1px solid var(--border-strong);
          background: var(--surface-sunken);
          color: var(--text-secondary);
          font-size: 0.8rem;
          font-weight: 600;
          text-align: center;
          cursor: pointer;
          transition: all var(--transition-fast);
        }
        .outfit-option-btn:hover:not(:disabled) {
          color: var(--text-primary);
          border-color: var(--accent-primary);
          background: var(--bg-tertiary);
        }
        .outfit-option-btn.active {
          color: var(--accent-primary);
          background: var(--accent-primary-light);
          border-color: var(--accent-primary-border);
        }
        .outfit-thumb {
          width: 100%;
          height: 76px;
          object-fit: contain;
          flex-shrink: 0;
          border-radius: 3px;
          background: var(--bg-card);
        }
        .outfit-none-label,
        .outfit-option-label {
          line-height: 1.25;
        }
        .outfit-note {
          font-size: 0.8rem;
          color: var(--text-muted);
        }
        .outfit-status {
          font-size: 0.84rem;
          color: var(--accent-cyan);
        }
        .outfit-inline-notice {
          font-size: 0.84rem;
          color: var(--accent-amber);
        }
        .outfit-inline-error {
          font-size: 0.84rem;
          color: var(--accent-rose);
        }
      `}</style>
    </div>
  );
};
