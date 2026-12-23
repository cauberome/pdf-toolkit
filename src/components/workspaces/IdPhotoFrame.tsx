import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CropRect, CropView, headGuide } from '../../engine/idPhoto';
import type { IdPhotoPreset, SizeMm } from '../../engine/idPhotoPresets';
import type { PersonMask } from '../../engine/personClient';
import { BrushStroke, paintMask, replaceBackground } from '../../engine/personMask';
import { drawWithOutfit, type OutfitLayer, type OutfitPlacement } from '../../engine/outfitLayer';
import type { BrushToolMode } from './IdPhotoBackground';

interface IdPhotoFrameProps {
  source: HTMLCanvasElement;
  preset: IdPhotoPreset;
  size: SizeMm;
  view: CropView;
  crop: CropRect;
  onViewChange: (next: CropView) => void;
  background?: { colour: string; mask: PersonMask } | null;
  outfit?: OutfitLayer | null;
  brushMode?: BrushToolMode;
  brushRadius?: number;
  onPaintStroke?: (stroke: BrushStroke) => void;
  onOutfitPaintStroke?: (stroke: BrushStroke) => void;
  onOutfitPlacementChange?: (next: OutfitPlacement) => void;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(n, max));
}

function clampCentre(
  centreX: number,
  centreY: number,
  source: { width: number; height: number },
  crop: CropRect,
): { centreX: number; centreY: number } {
  const halfW = crop.width / (2 * source.width);
  const halfH = crop.height / (2 * source.height);
  return {
    centreX: clamp(centreX, halfW, 1 - halfW),
    centreY: clamp(centreY, halfH, 1 - halfH),
  };
}

/**
 * Interactive crop frame for ID photos. Renders the cropped preview on a canvas
 * and draws the head height guide as an SVG overlay so guides never enter the
 * exported file.
 */
export const IdPhotoFrame: React.FC<IdPhotoFrameProps> = ({
  source,
  preset,
  size,
  view,
  crop,
  onViewChange,
  background = null,
  outfit = null,
  brushMode = 'move',
  brushRadius = 16,
  onPaintStroke,
  onOutfitPaintStroke,
  onOutfitPlacementChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startView: CropView;
  } | null>(null);
  const outfitDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPlacement: OutfitPlacement;
  } | null>(null);
  const strokeRef = useRef<{
    pointerId: number;
    target: 'background' | 'outfit';
    mode: 'keep' | 'remove';
    points: { x: number; y: number }[];
    liveMask: PersonMask;
    pendingFrom: number;
  } | null>(null);
  const rafRef = useRef<number | null>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number; diameter: number } | null>(null);

  const isPaintingBackground = Boolean(background && (brushMode === 'keep' || brushMode === 'remove'));
  const isPaintingOutfit = Boolean(
    background && outfit && (brushMode === 'show-photo' || brushMode === 'show-outfit'),
  );
  const isPainting = isPaintingBackground || isPaintingOutfit;
  const isMovingOutfit = Boolean(background && outfit && brushMode === 'outfit');

  const MAX_FRAME_WIDTH = 320;
  const MAX_FRAME_HEIGHT = 480;
  const previewScale = Math.min(MAX_FRAME_WIDTH / size.width, MAX_FRAME_HEIGHT / size.height);
  const previewWidth = Math.max(1, Math.round(size.width * previewScale));
  const previewHeight = Math.max(1, Math.round(size.height * previewScale));

  const actualCentreX = (crop.x + crop.width / 2) / source.width;
  const actualCentreY = (crop.y + crop.height / 2) / source.height;

  const drawPreview = useCallback(
    (activeMask: PersonMask | null, colour: string | null, activeOutfit: OutfitLayer | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = previewWidth;
      canvas.height = previewHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, previewWidth, previewHeight);
      ctx.drawImage(
        source,
        crop.x,
        crop.y,
        crop.width,
        crop.height,
        0,
        0,
        previewWidth,
        previewHeight,
      );
      if (activeMask && colour && activeOutfit) {
        drawWithOutfit(ctx, { colour, mask: activeMask }, activeOutfit);
      } else if (activeMask && colour) {
        const pixels = ctx.getImageData(0, 0, previewWidth, previewHeight);
        replaceBackground(pixels, activeMask, colour);
        ctx.putImageData(pixels, 0, 0);
      }
    },
    [source, crop, previewWidth, previewHeight],
  );

  useEffect(() => {
    drawPreview(background?.mask ?? null, background?.colour ?? null, outfit);
  }, [drawPreview, background, outfit]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const guide = headGuide(preset, size);
  const crownTopPct = guide.crownHighest * 100;
  const crownBottomPct = guide.crownLowest * 100;
  const chinPct = guide.chin * 100;
  const headTopPct = (crownTopPct + crownBottomPct) / 2;
  const headCenterY = (headTopPct + chinPct) / 2;
  const headRadiusY = Math.max(4, (chinPct - headTopPct) / 2);
  const headRadiusX = Math.min(34, headRadiusY * 0.72 * (size.height / size.width));

  const toMaskPoint = (event: React.PointerEvent<HTMLDivElement>): { x: number; y: number } | null => {
    if (!background) return null;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: clamp(((event.clientX - rect.left) / rect.width) * background.mask.width, 0, background.mask.width - 1),
      y: clamp(((event.clientY - rect.top) / rect.height) * background.mask.height, 0, background.mask.height - 1),
    };
  };

  const updateCursor = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isPainting || !background) {
      if (cursor !== null) setCursor(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const diameter = Math.max(6, (brushRadius * 2 * rect.width) / background.mask.width);
    setCursor({
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
      diameter,
    });
  };

  const flushLiveStroke = () => {
    rafRef.current = null;
    const stroke = strokeRef.current;
    if (!stroke || !background) return;
    if (stroke.pendingFrom >= stroke.points.length) return;
    const startIdx = Math.max(0, stroke.pendingFrom - 1);
    const segment = stroke.points.slice(startIdx);
    stroke.pendingFrom = stroke.points.length;
    stroke.liveMask = paintMask(stroke.liveMask, {
      points: segment,
      radius: brushRadius,
      mode: stroke.mode,
    });
    if (stroke.target === 'outfit' && outfit) {
      drawPreview(background.mask, background.colour, { ...outfit, visible: stroke.liveMask });
    } else {
      drawPreview(stroke.liveMask, background.colour, outfit);
    }
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    updateCursor(event);

    if (isPaintingBackground && background && (brushMode === 'keep' || brushMode === 'remove')) {
      const pt = toMaskPoint(event);
      if (pt) {
        const liveMask = paintMask(background.mask, {
          points: [pt],
          radius: brushRadius,
          mode: brushMode,
        });
        strokeRef.current = {
          pointerId: event.pointerId,
          target: 'background',
          mode: brushMode,
          points: [pt],
          liveMask,
          pendingFrom: 1,
        };
        drawPreview(liveMask, background.colour, outfit);
      }
      return;
    }

    if (
      isPaintingOutfit &&
      background &&
      outfit &&
      (brushMode === 'show-photo' || brushMode === 'show-outfit')
    ) {
      const pt = toMaskPoint(event);
      if (pt) {
        const paintMode: 'keep' | 'remove' = brushMode === 'show-outfit' ? 'keep' : 'remove';
        const liveMask = paintMask(outfit.visible, {
          points: [pt],
          radius: brushRadius,
          mode: paintMode,
        });
        strokeRef.current = {
          pointerId: event.pointerId,
          target: 'outfit',
          mode: paintMode,
          points: [pt],
          liveMask,
          pendingFrom: 1,
        };
        drawPreview(background.mask, background.colour, { ...outfit, visible: liveMask });
      }
      return;
    }

    if (isMovingOutfit && outfit) {
      outfitDragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startPlacement: { ...outfit.placement },
      };
      return;
    }

    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startView: { ...view, centreX: actualCentreX, centreY: actualCentreY },
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    updateCursor(event);

    const stroke = strokeRef.current;
    if (stroke && stroke.pointerId === event.pointerId) {
      const pt = toMaskPoint(event);
      if (pt) {
        stroke.points.push(pt);
        if (rafRef.current === null) {
          rafRef.current = requestAnimationFrame(flushLiveStroke);
        }
      }
      return;
    }

    const outfitDrag = outfitDragRef.current;
    if (outfitDrag && outfitDrag.pointerId === event.pointerId && onOutfitPlacementChange) {
      const rect = event.currentTarget.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dx = (event.clientX - outfitDrag.startX) / rect.width;
      const dy = (event.clientY - outfitDrag.startY) / rect.height;
      onOutfitPlacementChange({
        ...outfitDrag.startPlacement,
        x: clamp(outfitDrag.startPlacement.x + dx, -0.5, 1.5),
        y: clamp(outfitDrag.startPlacement.y + dy, -0.5, 1.5),
      });
      return;
    }

    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    const deltaX = -(dx / rect.width) * (crop.width / source.width);
    const deltaY = -(dy / rect.height) * (crop.height / source.height);
    const clamped = clampCentre(
      drag.startView.centreX + deltaX,
      drag.startView.centreY + deltaY,
      source,
      crop,
    );
    onViewChange({ ...drag.startView, ...clamped });
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const stroke = strokeRef.current;
    if (stroke && stroke.pointerId === event.pointerId) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      strokeRef.current = null;
      if (stroke.points.length > 0) {
        if (stroke.target === 'outfit') {
          onOutfitPaintStroke?.({ points: stroke.points, radius: brushRadius, mode: stroke.mode });
        } else {
          onPaintStroke?.({ points: stroke.points, radius: brushRadius, mode: stroke.mode });
        }
      }
      return;
    }
    if (outfitDragRef.current?.pointerId === event.pointerId) {
      outfitDragRef.current = null;
    }
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const stepFraction = event.shiftKey ? 0.05 : 0.01;

    if (isMovingOutfit && outfit && onOutfitPlacementChange) {
      let nextX = outfit.placement.x;
      let nextY = outfit.placement.y;
      switch (event.key) {
        case 'ArrowLeft':
          nextX -= stepFraction;
          break;
        case 'ArrowRight':
          nextX += stepFraction;
          break;
        case 'ArrowUp':
          nextY -= stepFraction;
          break;
        case 'ArrowDown':
          nextY += stepFraction;
          break;
        default:
          return;
      }
      event.preventDefault();
      onOutfitPlacementChange({
        ...outfit.placement,
        x: clamp(nextX, -0.5, 1.5),
        y: clamp(nextY, -0.5, 1.5),
      });
      return;
    }

    const stepX = (stepFraction * crop.width) / source.width;
    const stepY = (stepFraction * crop.height) / source.height;

    let nextX = actualCentreX;
    let nextY = actualCentreY;

    switch (event.key) {
      case 'ArrowLeft':
        nextX -= stepX;
        break;
      case 'ArrowRight':
        nextX += stepX;
        break;
      case 'ArrowUp':
        nextY -= stepY;
        break;
      case 'ArrowDown':
        nextY += stepY;
        break;
      default:
        return;
    }

    event.preventDefault();
    const clamped = clampCentre(nextX, nextY, source, crop);
    onViewChange({ ...view, ...clamped });
  };

  const frameAriaLabel = isPaintingOutfit
    ? 'Photo crop frame. Drag to paint where the photo or outfit shows, or switch to Move outfit to reposition.'
    : isPaintingBackground
      ? 'Photo crop frame. Drag to paint the background mask, or use arrow keys to position the photo.'
      : isMovingOutfit
        ? 'Photo crop frame. Drag or use arrow keys to move the outfit; hold Shift for larger steps.'
        : 'Photo crop frame. Drag or use arrow keys to position the photo; hold Shift for larger steps.';

  return (
    <div
      className={`id-photo-frame ${isPainting ? 'painting' : ''}`}
      style={{ maxWidth: `${previewWidth}px`, aspectRatio: `${size.width} / ${size.height}` }}
      role="application"
      tabIndex={0}
      aria-label={frameAriaLabel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={() => setCursor(null)}
      onKeyDown={handleKeyDown}
    >
      <canvas ref={canvasRef} className="id-photo-canvas" />

      <svg
        className="id-photo-guide"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <rect
          x="0"
          y={crownTopPct}
          width="100"
          height={Math.max(0.5, crownBottomPct - crownTopPct)}
          fill="var(--on-photo-crown-fill)"
        />
        <line
          x1="0"
          y1={crownTopPct}
          x2="100"
          y2={crownTopPct}
          stroke="var(--on-photo-crown)"
          strokeWidth="0.6"
          strokeDasharray="3 2"
        />
        <line
          x1="0"
          y1={crownBottomPct}
          x2="100"
          y2={crownBottomPct}
          stroke="var(--on-photo-crown)"
          strokeWidth="0.6"
          strokeDasharray="3 2"
        />
        <line
          x1="0"
          y1={chinPct}
          x2="100"
          y2={chinPct}
          stroke="var(--on-photo-chin)"
          strokeWidth="0.6"
          strokeDasharray="3 2"
        />
        <ellipse
          cx="50"
          cy={headCenterY}
          rx={headRadiusX}
          ry={headRadiusY}
          fill="none"
          stroke="var(--on-photo-oval)"
          strokeWidth="0.7"
          strokeDasharray="2.5 2"
        />
      </svg>

      {isPainting && cursor && (
        <div
          className="brush-cursor"
          aria-hidden="true"
          style={{
            left: `${cursor.x}px`,
            top: `${cursor.y}px`,
            width: `${cursor.diameter}px`,
            height: `${cursor.diameter}px`,
          }}
        />
      )}

      <span className="guide-label guide-label-crown" style={{ top: `${crownTopPct}%` }} aria-hidden="true">
        Crown
      </span>
      <span className="guide-label guide-label-chin" style={{ top: `${chinPct}%` }} aria-hidden="true">
        Chin
      </span>

      <style>{`
        .id-photo-frame {
          position: relative;
          width: 100%;
          max-width: 320px;
          margin: 0 auto;
          border-radius: var(--radius-md);
          overflow: hidden;
          border: 2px solid var(--border-strong);
          background: var(--on-photo-canvas-bg);
          cursor: grab;
          touch-action: none;
          user-select: none;
          outline: none;
        }
        .id-photo-frame:active {
          cursor: grabbing;
        }
        .id-photo-frame.painting,
        .id-photo-frame.painting:active {
          cursor: crosshair;
        }
        .id-photo-frame:focus-visible {
          border-color: var(--accent-primary);
          box-shadow: var(--shadow-md);
        }
        .id-photo-canvas {
          display: block;
          width: 100%;
          height: 100%;
        }
        .id-photo-guide {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          pointer-events: none;
        }
        .brush-cursor {
          position: absolute;
          transform: translate(-50%, -50%);
          border-radius: 999px;
          border: 2px solid var(--on-photo-brush-ring);
          box-shadow: 0 0 0 1px var(--on-photo-brush-shadow);
          pointer-events: none;
        }
        .guide-label {
          position: absolute;
          right: 6px;
          transform: translateY(-50%);
          font-size: 0.68rem;
          font-weight: 700;
          letter-spacing: 0.03em;
          padding: 0.1rem 0.35rem;
          border-radius: 4px;
          background: var(--on-photo-label-bg);
          pointer-events: none;
        }
        .guide-label-crown {
          color: var(--on-photo-crown-label);
        }
        .guide-label-chin {
          color: var(--on-photo-chin-label);
        }
      `}</style>
    </div>
  );
};
