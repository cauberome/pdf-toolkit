import React, { useMemo, useRef, useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, Download, ExternalLink, Info, RotateCcw } from 'lucide-react';
import { Dropzone } from '../common/Dropzone';
import { StatusAlert } from '../common/StatusAlert';
import {
  CANADA_PASSPORT,
  ID_PHOTO_PRESETS,
  IdPhotoPreset,
  RequiredBackground,
  SizeMm,
} from '../../engine/idPhotoPresets';
import {
  BackgroundIssue,
  CropRect,
  CropView,
  IdPhotoResult,
  IdPhotoWarning,
  checkBackground,
  cropFor,
  loadIdPhoto,
  renderIdPhoto,
} from '../../engine/idPhoto';
import { findPerson, type PersonMask } from '../../engine/personClient';
import { BrushStroke, paintMask, replaceBackground } from '../../engine/personMask';
import { downloadFile } from '../../engine/download';
import { idPhotoFilename } from '../../engine/naming';
import { toUserMessage } from '../../engine/errors';
import { IMAGE_ACCEPT, NO_IMAGES_MESSAGE, looksLikeImage } from './imageQueue';
import { IdPhotoFrame } from './IdPhotoFrame';
import { BrushToolMode, IdPhotoBackground, IdPhotoBrushControls } from './IdPhotoBackground';

function sameCrop(a: CropRect, b: CropRect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

const MAX_UNDO_STEPS = 20;

type DocumentChoiceId = IdPhotoPreset['id'] | 'canada-passport';

const DEFAULT_VIEW: CropView = { centreX: 0.5, centreY: 0.5, zoom: 1 };

function adviceForIssue(issue: BackgroundIssue, required: RequiredBackground): string {
  switch (issue) {
    case 'dark':
      return 'The background looks too dark. Retake the photo against a plain, well-lit wall.';
    case 'tinted':
      return required === 'light'
        ? 'The background has a colour cast. Retake the photo against a plain, light wall.'
        : 'The background has a colour cast. Retake the photo against a white wall.';
    case 'uneven':
      return 'One side of the background is darker, often from a shadow. Stand further from the wall.';
    case 'busy':
      return 'The background is not plain. Retake the photo against an empty wall.';
  }
}

function formatWarning(warning: IdPhotoWarning): string {
  switch (warning.kind) {
    case 'too-few-pixels':
      return `Output is ${warning.width} × ${warning.height} px, below the minimum ${warning.minWidth} × ${warning.minHeight} px.`;
    case 'low-dpi':
      return `Resolution is ${warning.dpi} DPI, below the minimum ${warning.minDpi} DPI.`;
    case 'too-many-bytes': {
      const actualMb = (warning.bytes / 1_000_000).toFixed(2);
      const maxMb = (warning.maxBytes / 1_000_000).toFixed(1);
      return `File size is ${actualMb} MB (${warning.bytes.toLocaleString()} bytes), above the ${maxMb} MB (${warning.maxBytes.toLocaleString()} bytes) limit.`;
    }
  }
}

function sampleCroppedFrame(
  source: HTMLCanvasElement,
  crop: { x: number; y: number; width: number; height: number },
): ImageData {
  const sampleW = Math.min(200, Math.max(1, crop.width));
  const sampleH = Math.max(1, Math.round((sampleW * crop.height) / crop.width));
  const scratch = document.createElement('canvas');
  scratch.width = sampleW;
  scratch.height = sampleH;
  const ctx = scratch.getContext('2d');
  if (!ctx) {
    return { width: sampleW, height: sampleH, data: new Uint8ClampedArray(sampleW * sampleH * 4) } as ImageData;
  }
  ctx.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, sampleW, sampleH);
  return ctx.getImageData(0, 0, sampleW, sampleH);
}

export const IdPhotoWorkspace: React.FC = () => {
  const [selectedId, setSelectedId] = useState<DocumentChoiceId>(ID_PHOTO_PRESETS[0].id);
  const [customWidth, setCustomWidth] = useState('35');
  const [customHeight, setCustomHeight] = useState('45');

  const [source, setSource] = useState<HTMLCanvasElement | null>(null);
  const [fileName, setFileName] = useState('');
  const [view, setView] = useState<CropView>(DEFAULT_VIEW);
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastExport, setLastExport] = useState<{
    result: IdPhotoResult;
    size: SizeMm;
    outputName: string;
  } | null>(null);

  // Background replacement state
  const [bgColour, setBgColour] = useState<string | null>(null);
  const [customColour, setCustomColour] = useState('#dbeafe');
  const [mask, setMask] = useState<PersonMask | null>(null);
  const [maskHistory, setMaskHistory] = useState<PersonMask[]>([]);
  const [hasDetectedOnce, setHasDetectedOnce] = useState(false);
  const [isDetecting, setIsDetecting] = useState(false);
  const [brushMode, setBrushMode] = useState<BrushToolMode>('move');
  const [brushRadius, setBrushRadius] = useState(16);
  const [reapplyNotice, setReapplyNotice] = useState<string | null>(null);
  const detectEpochRef = useRef(0);
  const pendingColourRef = useRef<string | null>(null);

  const isCanada = selectedId === 'canada-passport';
  const preset: IdPhotoPreset | null = isCanada
    ? null
    : ID_PHOTO_PRESETS.find((p) => p.id === selectedId) ?? ID_PHOTO_PRESETS[0];

  const parsedWidth = Number(customWidth);
  const parsedHeight = Number(customHeight);
  const customSizeValid =
    Number.isFinite(parsedWidth) &&
    Number.isFinite(parsedHeight) &&
    parsedWidth >= 10 &&
    parsedWidth <= 200 &&
    parsedHeight >= 10 &&
    parsedHeight <= 200;

  const sizeValid = !preset || !preset.sizeEditable || customSizeValid;
  const activeSize: SizeMm = useMemo(() => {
    if (!preset) return { width: 35, height: 45 };
    if (!preset.sizeEditable) return preset.size;
    return customSizeValid
      ? { width: parsedWidth, height: parsedHeight }
      : preset.size;
  }, [preset, customSizeValid, parsedWidth, parsedHeight]);

  const crop = useMemo(() => {
    if (!source) return null;
    return cropFor({ width: source.width, height: source.height }, activeSize, view);
  }, [source, activeSize, view]);

  const activeBackground = useMemo(
    () =>
      preset &&
      preset.background.policy !== 'banned' &&
      bgColour &&
      mask &&
      crop &&
      sameCrop(mask.crop, crop)
        ? { colour: bgColour, mask }
        : null,
    [preset, bgColour, mask, crop],
  );

  const backgroundIssues = useMemo<BackgroundIssue[]>(() => {
    if (!source || !crop || !preset) return [];
    const frame = sampleCroppedFrame(source, crop);
    if (activeBackground) {
      replaceBackground(frame, activeBackground.mask, activeBackground.colour);
    }
    return checkBackground(frame, preset.background.required);
  }, [source, crop, preset, activeBackground]);

  const clearBackgroundEdit = (notice: string | null = null) => {
    detectEpochRef.current += 1;
    pendingColourRef.current = null;
    setIsDetecting(false);
    setBgColour(null);
    setMask(null);
    setMaskHistory([]);
    setBrushMode('move');
    setReapplyNotice(notice);
  };

  const handleCropChange = (nextSize: SizeMm, nextView: CropView) => {
    setLastExport(null);
    if (!source || !crop) return;
    const nextCrop = cropFor({ width: source.width, height: source.height }, nextSize, nextView);
    if (sameCrop(crop, nextCrop)) return;
    if (bgColour !== null || mask !== null || isDetecting) {
      clearBackgroundEdit(
        bgColour !== null || isDetecting
          ? 'The photo moved, so the background needs to be applied again.'
          : null,
      );
    }
  };

  const handleDocumentChange = (nextId: DocumentChoiceId) => {
    setSelectedId(nextId);
    setErrorMessage(null);
    setLastExport(null);

    const nextPreset =
      nextId === 'canada-passport'
        ? null
        : ID_PHOTO_PRESETS.find((p) => p.id === nextId) ?? null;

    if (!nextPreset || nextPreset.background.policy === 'banned') {
      clearBackgroundEdit(null);
      return;
    }

    if (source && crop && (mask || isDetecting)) {
      const nextSize = nextPreset.sizeEditable && customSizeValid
        ? { width: parsedWidth, height: parsedHeight }
        : nextPreset.size;
      const nextCrop = cropFor({ width: source.width, height: source.height }, nextSize, view);
      if (!sameCrop(mask ? mask.crop : crop, nextCrop)) {
        clearBackgroundEdit(
          bgColour !== null || isDetecting
            ? 'The frame size changed, so the background needs to be applied again.'
            : null,
        );
      }
    }
  };

  const handleSelectColour = async (colour: string | null) => {
    if (!preset || !source || !crop) return;
    setErrorMessage(null);
    setLastExport(null);
    setReapplyNotice(null);

    if (colour === null) {
      detectEpochRef.current += 1;
      pendingColourRef.current = null;
      setIsDetecting(false);
      setBgColour(null);
      setBrushMode('move');
      return;
    }

    if (preset.background.policy === 'banned') return;

    if (mask && sameCrop(mask.crop, crop)) {
      setBgColour(colour);
      return;
    }

    pendingColourRef.current = colour;
    const epoch = ++detectEpochRef.current;
    setIsDetecting(true);
    try {
      const detected = await findPerson(source, crop, fileName);
      if (detectEpochRef.current !== epoch) return;
      setHasDetectedOnce(true);
      setMask(detected);
      setMaskHistory([]);
      setBgColour(pendingColourRef.current ?? colour);
    } catch (err) {
      if (detectEpochRef.current !== epoch) return;
      setErrorMessage(toUserMessage(err));
    } finally {
      if (detectEpochRef.current === epoch) {
        setIsDetecting(false);
      }
    }
  };

  const handleCustomColourChange = (colour: string) => {
    setCustomColour(colour);
    if (!preset || preset.background.policy === 'banned') return;
    pendingColourRef.current = colour;
    if (isDetecting) return;
    void handleSelectColour(colour);
  };

  const handlePaintStroke = (stroke: BrushStroke) => {
    if (!mask) return;
    setMaskHistory((prev) => [...prev, mask].slice(-MAX_UNDO_STEPS));
    setMask(paintMask(mask, stroke));
    setLastExport(null);
  };

  const handleUndo = () => {
    setMaskHistory((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setMask(previous);
      setLastExport(null);
      return prev.slice(0, -1);
    });
  };

  const handleFilesSelected = async (files: File[]) => {
    setErrorMessage(null);
    setLastExport(null);
    const file = files[0];
    if (!file) return;

    if (!looksLikeImage(file)) {
      setErrorMessage(NO_IMAGES_MESSAGE);
      return;
    }

    setIsLoading(true);
    try {
      const canvas = await loadIdPhoto(file);
      clearBackgroundEdit(null);
      setSource(canvas);
      setFileName(file.name);
      setView(DEFAULT_VIEW);
    } catch (err) {
      setErrorMessage(toUserMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  const handleDownload = async () => {
    if (!preset || !source || !crop || !sizeValid || isDetecting) return;
    setErrorMessage(null);
    setIsExporting(true);
    try {
      const result = await renderIdPhoto({
        preset,
        size: activeSize,
        source,
        crop,
        fileName,
        ...(activeBackground ? { background: activeBackground } : {}),
      });
      const outputName = idPhotoFilename(fileName);
      downloadFile(result.data, outputName, 'image/jpeg');
      setLastExport({ result, size: activeSize, outputName });
    } catch (err) {
      setErrorMessage(toUserMessage(err));
    } finally {
      setIsExporting(false);
    }
  };

  const handleResetPhoto = () => {
    clearBackgroundEdit(null);
    setSource(null);
    setFileName('');
    setView(DEFAULT_VIEW);
    setErrorMessage(null);
    setLastExport(null);
  };

  const docInfo = isCanada ? CANADA_PASSPORT : preset!;

  return (
    <div className="workspace-root">
      {/* Header */}
      <div className="workspace-header">
        <div className="workspace-title-box">
          <div className="workspace-icon" style={{ background: 'rgba(14, 165, 233, 0.15)', color: '#38bdf8' }}>
            <Camera size={24} />
          </div>
          <div>
            <h1 className="workspace-title">ID Photo</h1>
            <p className="workspace-subtitle">
              Crop a photo to passport or ID proportions and check its background locally in your browser.
            </p>
          </div>
        </div>

        {source && !isCanada && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleResetPhoto}
            disabled={isLoading || isExporting}
          >
            <RotateCcw size={16} />
            <span>Change photo</span>
          </button>
        )}
      </div>

      {/* Standing no-guarantee notice */}
      <div className="id-photo-disclaimer" role="note">
        <Info size={16} className="disclaimer-icon" aria-hidden="true" />
        <span>This helps you meet the rules. It cannot guarantee that a photo will be accepted.</span>
      </div>

      {/* Document selector bar */}
      <div className="glass-panel id-photo-toolbar">
        <div className="doc-selector-group">
          <label className="control-label" htmlFor="id-photo-document">
            Document
          </label>
          <select
            id="id-photo-document"
            className="control-select"
            value={selectedId}
            onChange={(e) => handleDocumentChange(e.target.value as DocumentChoiceId)}
          >
            {ID_PHOTO_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
            <option value="canada-passport">{CANADA_PASSPORT.label}</option>
          </select>
        </div>

        <div className="rules-meta">
          <span className="checked-date">Rules checked {docInfo.checkedOn}</span>
          <span className="meta-sep" aria-hidden="true">·</span>
          <div className="source-links">
            {docInfo.sources.map((src) => (
              <a
                key={src.url}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="source-link"
              >
                <span>{src.label}</span>
                <ExternalLink size={12} aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* Main layout */}
      {isCanada ? (
        <div className="glass-panel id-photo-canada-card">
          <h2 className="panel-heading">{CANADA_PASSPORT.label}</h2>
          <ul className="rules-notes-list">
            {CANADA_PASSPORT.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="id-photo-grid">
          {/* Left column: upload or interactive crop frame */}
          <div className="glass-panel id-photo-stage">
            {!source || !crop ? (
              <Dropzone
                onFilesSelected={handleFilesSelected}
                accept={IMAGE_ACCEPT}
                multiple={false}
                title="Drop a JPG, PNG, WebP, or iPhone (HEIC) photo here"
                subtitle="Your photo stays on this device — nothing is uploaded"
                disabled={isLoading}
              />
            ) : (
              <div className="stage-active">
                <IdPhotoFrame
                  source={source}
                  preset={preset!}
                  size={activeSize}
                  view={view}
                  crop={crop}
                  background={activeBackground}
                  brushMode={brushMode}
                  brushRadius={brushRadius}
                  onPaintStroke={handlePaintStroke}
                  onViewChange={(next) => {
                    setView(next);
                    handleCropChange(activeSize, next);
                  }}
                />

                {activeBackground && !isDetecting && (
                  <IdPhotoBrushControls
                    brushMode={brushMode}
                    brushRadius={brushRadius}
                    canUndo={maskHistory.length > 0}
                    onBrushModeChange={setBrushMode}
                    onBrushRadiusChange={setBrushRadius}
                    onUndo={handleUndo}
                  />
                )}

                <div className="zoom-row">
                  <label className="control-label" htmlFor="id-photo-zoom">
                    Zoom
                  </label>
                  <input
                    id="id-photo-zoom"
                    type="range"
                    min={1}
                    max={8}
                    step={0.05}
                    value={view.zoom}
                    onChange={(e) => {
                      const nextView = { ...view, zoom: Number(e.target.value) };
                      setView(nextView);
                      handleCropChange(activeSize, nextView);
                    }}
                    className="zoom-slider"
                  />
                  <span className="zoom-value">{view.zoom.toFixed(2)}×</span>
                </div>

                <p className="frame-hint">
                  {activeBackground && brushMode !== 'move'
                    ? 'Drag on the photo to paint the background mask, or switch to Move to reposition.'
                    : 'Drag the photo or focus the frame and use arrow keys (hold Shift for larger steps).'}
                </p>
              </div>
            )}
          </div>

          {/* Right column: rules, custom size, background check, download */}
          <div className="glass-panel id-photo-sidebar">
            <div className="spec-row">
              <span className="spec-label">Size</span>
              <span className="spec-value">
                {activeSize.width} × {activeSize.height} mm
              </span>
            </div>

            {preset!.sizeEditable && (
              <div className="custom-size-block">
                <div className="custom-size-inputs">
                  <div className="size-field">
                    <label className="control-label" htmlFor="id-photo-width">
                      Width (mm)
                    </label>
                    <input
                      id="id-photo-width"
                      type="number"
                      min={10}
                      max={200}
                      value={customWidth}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setCustomWidth(raw);
                        const w = Number(raw);
                        if (Number.isFinite(w) && w >= 10 && w <= 200 && parsedHeight >= 10 && parsedHeight <= 200) {
                          handleCropChange({ width: w, height: parsedHeight }, view);
                        }
                      }}
                      className="size-input"
                    />
                  </div>
                  <div className="size-field">
                    <label className="control-label" htmlFor="id-photo-height">
                      Height (mm)
                    </label>
                    <input
                      id="id-photo-height"
                      type="number"
                      min={10}
                      max={200}
                      value={customHeight}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setCustomHeight(raw);
                        const h = Number(raw);
                        if (Number.isFinite(h) && h >= 10 && h <= 200 && parsedWidth >= 10 && parsedWidth <= 200) {
                          handleCropChange({ width: parsedWidth, height: h }, view);
                        }
                      }}
                      className="size-input"
                    />
                  </div>
                </div>
                {!customSizeValid && (
                  <p className="size-error" role="alert">
                    Width and height must be between 10 and 200 mm.
                  </p>
                )}
              </div>
            )}

            <div className="spec-row">
              <span className="spec-label">Head</span>
              <span className="spec-value">
                {preset!.sizeEditable
                  ? 'Guide only'
                  : `${preset!.headMm.min}–${preset!.headMm.max} mm (keep crown between the top lines)`}
              </span>
            </div>

            {source && (
              <IdPhotoBackground
                policy={preset!.background.policy}
                selectedColour={bgColour}
                customColour={customColour}
                hasDetectedOnce={hasDetectedOnce}
                isDetecting={isDetecting}
                reapplyNotice={reapplyNotice}
                onSelectColour={(c) => void handleSelectColour(c)}
                onCustomColourChange={handleCustomColourChange}
              />
            )}

            {/* Background check results */}
            {source && preset!.background.required !== 'any' && (
              <div className="bg-check-section">
                <span className="spec-label">Background check</span>
                {backgroundIssues.length === 0 ? (
                  <p className="bg-check-ok">
                    <CheckCircle2 size={15} aria-hidden="true" />
                    <span>No obvious background issues found.</span>
                  </p>
                ) : activeBackground ? (
                  <p className="bg-issue-item">
                    <AlertTriangle size={15} className="bg-issue-icon" aria-hidden="true" />
                    <span>
                      {preset!.background.required === 'light'
                        ? 'This document needs a light, plain background. Choose White or Light grey, or touch up the edges.'
                        : 'This document needs a white background. Choose White, or touch up the edges.'}
                    </span>
                  </p>
                ) : (
                  <ul className="bg-issues-list">
                    {backgroundIssues.map((issue) => (
                      <li key={issue} className="bg-issue-item">
                        <AlertTriangle size={15} className="bg-issue-icon" aria-hidden="true" />
                        <span>{adviceForIssue(issue, preset!.background.required)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Document notes */}
            <div className="notes-section">
              <span className="spec-label">Rules & notes</span>
              <ul className="rules-notes-list">
                {preset!.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </div>

            {/* Download button */}
            {source && (
              <button
                type="button"
                className="btn btn-primary btn-lg download-btn"
                onClick={handleDownload}
                disabled={!sizeValid || isExporting || isLoading || isDetecting}
              >
                <Download size={18} />
                <span>{isExporting ? 'Preparing JPG...' : 'Download JPG'}</span>
              </button>
            )}

            {/* Export summary & warnings */}
            {lastExport && (
              <div className="export-summary" role="status">
                <p className="export-summary-title">
                  Saved <strong>{lastExport.outputName}</strong>:{' '}
                  {lastExport.size.width} × {lastExport.size.height} mm,{' '}
                  {lastExport.result.width} × {lastExport.result.height} px,{' '}
                  {lastExport.result.dpi} DPI.
                </p>
                {lastExport.result.warnings.length > 0 && (
                  <ul className="export-warnings-list">
                    {lastExport.result.warnings.map((w) => (
                      <li key={w.kind} className="export-warning-item">
                        <AlertTriangle size={14} aria-hidden="true" />
                        <span>{formatWarning(w)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {errorMessage && (
        <StatusAlert
          type="error"
          title="Error"
          message={errorMessage}
          onDismiss={() => setErrorMessage(null)}
        />
      )}

      <style>{`
        .workspace-root {
          display: flex;
          flex-direction: column;
          gap: 1.5rem;
        }
        .workspace-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 1rem;
        }
        .workspace-title-box {
          display: flex;
          align-items: center;
          gap: 1rem;
        }
        .workspace-icon {
          width: 48px;
          height: 48px;
          border-radius: var(--radius-md);
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .workspace-title {
          font-size: 1.75rem;
          font-weight: 700;
        }
        .workspace-subtitle {
          font-size: 0.9rem;
          color: var(--text-muted);
        }
        .id-photo-disclaimer {
          display: flex;
          align-items: center;
          gap: 0.6rem;
          padding: 0.75rem 1rem;
          border-radius: var(--radius-md);
          background: rgba(14, 165, 233, 0.1);
          border: 1px solid rgba(56, 189, 248, 0.3);
          color: var(--text-secondary);
          font-size: 0.88rem;
        }
        .disclaimer-icon {
          color: #38bdf8;
          flex-shrink: 0;
        }
        .id-photo-toolbar {
          padding: 1rem 1.25rem;
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 1rem;
        }
        .doc-selector-group {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          flex-wrap: wrap;
        }
        .control-label {
          font-size: 0.85rem;
          font-weight: 600;
          color: var(--text-secondary);
        }
        .control-select {
          background: rgba(0, 0, 0, 0.4);
          border: 1px solid var(--border-medium);
          border-radius: var(--radius-sm);
          padding: 0.5rem 0.85rem;
          color: var(--text-primary);
          font-size: 0.9rem;
          outline: none;
        }
        .control-select:focus {
          border-color: var(--accent-cyan);
        }
        .rules-meta {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 0.5rem;
          font-size: 0.82rem;
          color: var(--text-muted);
        }
        .source-links {
          display: inline-flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 0.75rem;
        }
        .source-link {
          display: inline-flex;
          align-items: center;
          gap: 0.25rem;
          color: var(--accent-cyan);
          text-decoration: underline;
        }
        .id-photo-canada-card {
          padding: 1.5rem;
          display: flex;
          flex-direction: column;
          gap: 0.75rem;
        }
        .panel-heading {
          font-size: 1.15rem;
          font-weight: 700;
          color: var(--text-primary);
        }
        .id-photo-grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
          gap: 1.5rem;
          align-items: start;
        }
        @media (max-width: 820px) {
          .id-photo-grid {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .id-photo-stage,
        .id-photo-sidebar {
          padding: 1.5rem;
          display: flex;
          flex-direction: column;
          gap: 1rem;
        }
        .stage-active {
          display: flex;
          flex-direction: column;
          gap: 1rem;
        }
        .zoom-row {
          display: flex;
          align-items: center;
          gap: 0.75rem;
        }
        .zoom-slider {
          flex: 1 1 auto;
          min-width: 0;
        }
        .zoom-value {
          font-size: 0.85rem;
          font-variant-numeric: tabular-nums;
          color: var(--text-secondary);
          min-width: 3.2rem;
          text-align: right;
        }
        .frame-hint {
          font-size: 0.8rem;
          color: var(--text-muted);
          text-align: center;
        }
        .spec-row {
          display: flex;
          flex-direction: column;
          gap: 0.2rem;
        }
        .spec-label {
          font-size: 0.78rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: var(--text-muted);
        }
        .spec-value {
          font-size: 0.92rem;
          color: var(--text-primary);
        }
        .custom-size-block {
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
        }
        .custom-size-inputs {
          display: flex;
          gap: 1rem;
          flex-wrap: wrap;
        }
        .size-field {
          display: flex;
          flex-direction: column;
          gap: 0.3rem;
          flex: 1 1 110px;
        }
        .size-input {
          background: rgba(0, 0, 0, 0.4);
          border: 1px solid var(--border-medium);
          border-radius: var(--radius-sm);
          padding: 0.45rem 0.65rem;
          color: var(--text-primary);
          font-size: 0.9rem;
          width: 100%;
        }
        .size-error {
          font-size: 0.82rem;
          color: #fca5a5;
        }
        .bg-check-section,
        .notes-section {
          display: flex;
          flex-direction: column;
          gap: 0.45rem;
        }
        .bg-check-ok {
          display: flex;
          align-items: center;
          gap: 0.45rem;
          font-size: 0.88rem;
          color: #6ee7b7;
        }
        .bg-issues-list,
        .export-warnings-list {
          list-style: none;
          display: flex;
          flex-direction: column;
          gap: 0.45rem;
          padding: 0;
          margin: 0;
        }
        .bg-issue-item,
        .export-warning-item {
          display: flex;
          align-items: flex-start;
          gap: 0.45rem;
          font-size: 0.86rem;
          color: #fde68a;
        }
        .bg-issue-icon {
          flex-shrink: 0;
          margin-top: 2px;
        }
        .rules-notes-list {
          padding-left: 1.15rem;
          display: flex;
          flex-direction: column;
          gap: 0.35rem;
          font-size: 0.86rem;
          color: var(--text-secondary);
          line-height: 1.45;
        }
        .download-btn {
          width: 100%;
          justify-content: center;
        }
        .export-summary {
          padding: 0.85rem 1rem;
          border-radius: var(--radius-sm);
          background: rgba(16, 185, 129, 0.1);
          border: 1px solid rgba(16, 185, 129, 0.3);
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
        }
        .export-summary-title {
          font-size: 0.88rem;
          color: var(--text-primary);
        }
      `}</style>
    </div>
  );
};
