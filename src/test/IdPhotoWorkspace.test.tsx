import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IdPhotoWorkspace } from '../components/workspaces/IdPhotoWorkspace';
import { ID_PHOTO_PRESETS, CANADA_PASSPORT } from '../engine/idPhotoPresets';
import { checkBackground, loadIdPhoto, renderIdPhoto } from '../engine/idPhoto';
import { findPerson, type PersonMask } from '../engine/personClient';
import { paintMask, replaceBackground } from '../engine/personMask';
import { drawWithOutfit, loadOutfit } from '../engine/outfitLayer';
import type { Outfit } from '../engine/outfits';
import { ProcessingError } from '../engine/errors';
import { downloadFile } from '../engine/download';
import { asFile, createPngBytes } from './fixtures';

const hoistedOutfits = vi.hoisted(() => ({ items: [] as Outfit[] }));

vi.mock('../engine/outfits', () => ({
  get OUTFITS() {
    return hoistedOutfits.items;
  },
}));

vi.mock('../engine/outfitLayer', async (original) => {
  const actual = await original<typeof import('../engine/outfitLayer')>();
  return {
    ...actual,
    loadOutfit: vi.fn(),
    drawWithOutfit: vi.fn(),
  };
});

vi.mock('../engine/idPhoto', async (original) => {
  const actual = await original<typeof import('../engine/idPhoto')>();
  return {
    ...actual,
    loadIdPhoto: vi.fn(),
    checkBackground: vi.fn(),
    renderIdPhoto: vi.fn(),
  };
});

vi.mock('../engine/personClient', async (original) => {
  const actual = await original<typeof import('../engine/personClient')>();
  return {
    ...actual,
    findPerson: vi.fn(),
  };
});

vi.mock('../engine/personMask', async (original) => {
  const actual = await original<typeof import('../engine/personMask')>();
  return {
    ...actual,
    paintMask: vi.fn((mask, stroke) => actual.paintMask(mask, stroke)),
    replaceBackground: vi.fn(),
  };
});

vi.mock('../engine/download', async (original) => {
  const actual = await original<typeof import('../engine/download')>();
  return {
    ...actual,
    downloadFile: vi.fn(),
  };
});

function fakeCanvas(width = 1200, height = 1600): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

const samplePhoto = (name = 'portrait.jpg') => asFile(createPngBytes(4, 4), name, 'image/jpeg');

function chooseFile(container: HTMLElement, file: File): void {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
}

const NO_GUARANTEE =
  'This helps you meet the rules. It cannot guarantee that a photo will be accepted.';

describe('IdPhotoWorkspace', () => {
  beforeEach(() => {
    hoistedOutfits.items = [];
    vi.mocked(loadIdPhoto).mockReset();
    vi.mocked(checkBackground).mockReset();
    vi.mocked(renderIdPhoto).mockReset();
    vi.mocked(findPerson).mockReset();
    vi.mocked(paintMask).mockClear();
    vi.mocked(replaceBackground).mockClear();
    vi.mocked(loadOutfit).mockReset();
    vi.mocked(drawWithOutfit).mockClear();
    vi.mocked(downloadFile).mockReset();

    vi.mocked(loadIdPhoto).mockResolvedValue(fakeCanvas(1200, 1600));
    vi.mocked(loadOutfit).mockResolvedValue(fakeCanvas(200, 240));
    vi.mocked(checkBackground).mockReturnValue([]);
    vi.mocked(findPerson).mockImplementation(async (_source, crop) => ({
      width: 20,
      height: 26,
      alpha: new Uint8ClampedArray(20 * 26).fill(200),
      crop,
    }));
    vi.mocked(renderIdPhoto).mockResolvedValue({
      data: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
      width: 700,
      height: 900,
      dpi: 508,
      warnings: [],
    });
  });

  it('shows notes, source links, checked date, and no-guarantee notice for every preset', () => {
    render(<IdPhotoWorkspace />);
    const select = screen.getByLabelText('Document');

    for (const preset of ID_PHOTO_PRESETS) {
      fireEvent.change(select, { target: { value: preset.id } });
      expect(screen.getByText(NO_GUARANTEE)).toBeInTheDocument();
      expect(screen.getByText(`Rules checked ${preset.checkedOn}`)).toBeInTheDocument();
      for (const note of preset.notes) {
        expect(screen.getByText(note)).toBeInTheDocument();
      }
      for (const source of preset.sources) {
        const link = screen.getByRole('link', { name: source.label });
        expect(link).toHaveAttribute('href', source.url);
      }
    }
  });

  it('shows Canada explanation, source link, no-guarantee notice, and no upload or download', () => {
    const { container } = render(<IdPhotoWorkspace />);
    fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'canada-passport' } });

    expect(screen.getByText(NO_GUARANTEE)).toBeInTheDocument();
    expect(screen.getByText(`Rules checked ${CANADA_PASSPORT.checkedOn}`)).toBeInTheDocument();
    for (const note of CANADA_PASSPORT.notes) {
      expect(screen.getByText(note)).toBeInTheDocument();
    }
    const link = screen.getByRole('link', { name: CANADA_PASSPORT.sources[0].label });
    expect(link).toHaveAttribute('href', CANADA_PASSPORT.sources[0].url);
    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect(screen.queryByRole('button', { name: /Download JPG/i })).toBeNull();
  });

  it('validates custom width and height for General photo (10 to 200 mm)', async () => {
    const { container } = render(<IdPhotoWorkspace />);
    fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
    chooseFile(container, samplePhoto());

    const downloadBtn = await screen.findByRole('button', { name: /Download JPG/i });
    const widthInput = screen.getByLabelText(/Width/i);
    const heightInput = screen.getByLabelText(/Height/i);
    expect(downloadBtn).toBeEnabled();

    fireEvent.change(widthInput, { target: { value: '9' } });
    expect(downloadBtn).toBeDisabled();
    expect(screen.getByText(/between 10 and 200 mm/i)).toBeInTheDocument();

    fireEvent.change(widthInput, { target: { value: '35' } });
    fireEvent.change(heightInput, { target: { value: '201' } });
    expect(downloadBtn).toBeDisabled();
    expect(screen.getByText(/between 10 and 200 mm/i)).toBeInTheDocument();

    fireEvent.change(heightInput, { target: { value: '50' } });
    expect(downloadBtn).toBeEnabled();
  });

  it('changes the crop passed to renderIdPhoto via arrow keys and zoom slider', async () => {
    const { container } = render(<IdPhotoWorkspace />);
    chooseFile(container, samplePhoto());

    const downloadBtn = await screen.findByRole('button', { name: /Download JPG/i });
    fireEvent.click(downloadBtn);
    await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(1));
    const initialCrop = vi.mocked(renderIdPhoto).mock.calls[0][0].crop;

    const zoomSlider = screen.getByLabelText(/Zoom/i);
    fireEvent.change(zoomSlider, { target: { value: '2' } });
    const frame = screen.getByRole('application');
    fireEvent.keyDown(frame, { key: 'ArrowRight', shiftKey: true });
    fireEvent.keyDown(frame, { key: 'ArrowDown' });

    fireEvent.click(downloadBtn);
    await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(2));
    const movedCrop = vi.mocked(renderIdPhoto).mock.calls[1][0].crop;

    expect(movedCrop.width).toBeLessThan(initialCrop.width);
    expect(movedCrop.height).toBeLessThan(initialCrop.height);
    expect(movedCrop.x).not.toBe(initialCrop.x);
    expect(movedCrop.y).not.toBe(initialCrop.y);
  });

  it('keeps the loaded photo when changing documents', async () => {
    const { container } = render(<IdPhotoWorkspace />);
    chooseFile(container, samplePhoto('my-face.jpg'));

    expect(await screen.findByRole('button', { name: /Download JPG/i })).toBeEnabled();

    fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'vietnam-passport' } });
    expect(screen.getByRole('button', { name: /Download JPG/i })).toBeEnabled();
    expect(screen.getByText(/40 × 60 mm/)).toBeInTheDocument();
    expect(loadIdPhoto).toHaveBeenCalledTimes(1);
  });

  it('shows advice for every background issue while keeping Download enabled', async () => {
    vi.mocked(checkBackground).mockReturnValue(['dark', 'tinted', 'uneven', 'busy']);
    const { container } = render(<IdPhotoWorkspace />);
    chooseFile(container, samplePhoto());

    expect(
      await screen.findByText(
        'The background looks too dark. Retake the photo against a plain, well-lit wall.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('The background has a colour cast. Retake the photo against a white wall.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'One side of the background is darker, often from a shadow. Stand further from the wall.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('The background is not plain. Retake the photo against an empty wall.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Download JPG/i })).toBeEnabled();

    // Light-background document adjusts the tinted advice wording.
    fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'europe-35x45' } });
    expect(
      screen.getByText(
        'The background has a colour cast. Retake the photo against a plain, light wall.',
      ),
    ).toBeInTheDocument();
  });

  it('reports millimetres, pixels, DPI, and every warning with its numbers after download', async () => {
    vi.mocked(renderIdPhoto).mockResolvedValue({
      data: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
      width: 200,
      height: 257,
      dpi: 145,
      warnings: [
        { kind: 'too-few-pixels', width: 200, height: 257, minWidth: 413, minHeight: 531 },
        { kind: 'low-dpi', dpi: 145, minDpi: 300 },
        { kind: 'too-many-bytes', bytes: 5_400_000, maxBytes: 5_000_000 },
      ],
    });

    const { container } = render(<IdPhotoWorkspace />);
    chooseFile(container, samplePhoto('passport.heic'));

    fireEvent.click(await screen.findByRole('button', { name: /Download JPG/i }));
    await waitFor(() => expect(downloadFile).toHaveBeenCalledTimes(1));
    expect(vi.mocked(downloadFile).mock.calls[0][1]).toBe('passport-id-photo.jpg');

    const summary = screen.getByRole('status');
    expect(within(summary).getByText(/35 × 45 mm, 200 × 257 px, 145 DPI/)).toBeInTheDocument();
    expect(within(summary).getByText(/below the minimum 413 × 531 px/)).toBeInTheDocument();
    expect(within(summary).getByText(/below the minimum 300 DPI/)).toBeInTheDocument();
    expect(within(summary).getByText(/above the 5\.0 MB/)).toBeInTheDocument();
  });

  it('caps the preview frame within 320 x 480 for tall custom sizes (10 x 200 mm)', async () => {
    const { container } = render(<IdPhotoWorkspace />);
    fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
    chooseFile(container, samplePhoto());

    await screen.findByRole('button', { name: /Download JPG/i });
    fireEvent.change(screen.getByLabelText(/Width/i), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/Height/i), { target: { value: '200' } });

    const frame = screen.getByRole('application');
    const canvas = frame.querySelector('canvas') as HTMLCanvasElement;
    expect(canvas.width).toBe(24);
    expect(canvas.height).toBe(480);
    expect(frame.style.maxWidth).toBe('24px');
  });

  it('moves immediately on one arrow key press after zooming in to a corner and zooming back out', async () => {
    const { container } = render(<IdPhotoWorkspace />);
    chooseFile(container, samplePhoto());

    const downloadBtn = await screen.findByRole('button', { name: /Download JPG/i });
    const zoomSlider = screen.getByLabelText(/Zoom/i);
    const frame = screen.getByRole('application');

    // Zoom in to 4 and move all the way to the bottom-right corner.
    fireEvent.change(zoomSlider, { target: { value: '4' } });
    for (let i = 0; i < 30; i++) {
      fireEvent.keyDown(frame, { key: 'ArrowRight', shiftKey: true });
      fireEvent.keyDown(frame, { key: 'ArrowDown', shiftKey: true });
    }

    // Zoom back out to 1: the crop is now clamped at the bottom edge (1200x1543 inside 1200x1600).
    fireEvent.change(zoomSlider, { target: { value: '1' } });
    fireEvent.click(downloadBtn);
    await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(1));
    const beforeKey = vi.mocked(renderIdPhoto).mock.calls[0][0].crop;

    // A single ArrowUp press must change the crop immediately rather than being swallowed.
    fireEvent.keyDown(frame, { key: 'ArrowUp' });
    fireEvent.click(downloadBtn);
    await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(2));
    const afterKey = vi.mocked(renderIdPhoto).mock.calls[1][0].crop;

    expect(afterKey.y).toBeLessThan(beforeKey.y);
  });

  describe('background controls', () => {
    it('shows banned message and no colour controls for Taiwan', async () => {
      const { container } = render(<IdPhotoWorkspace />);
      chooseFile(container, samplePhoto());
      await screen.findByRole('button', { name: /Download JPG/i });

      expect(screen.getByText('Off: Taiwan does not accept edited photos.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'White' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Light grey' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Blue' })).toBeNull();
    });

    it('shows check-first warning beside colour controls for Vietnam and Europe', async () => {
      const { container } = render(<IdPhotoWorkspace />);
      chooseFile(container, samplePhoto());
      await screen.findByRole('button', { name: /Download JPG/i });

      for (const id of ['vietnam-passport', 'europe-35x45']) {
        fireEvent.change(screen.getByLabelText('Document'), { target: { value: id } });
        expect(
          screen.getByText('Check that edited photos are accepted before you use this one.'),
        ).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'White' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Light grey' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Blue' })).toBeInTheDocument();
      }
    });

    it('calls findPerson once when picking a colour and reuses the mask for another colour', async () => {
      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      await screen.findByRole('button', { name: /Download JPG/i });

      expect(screen.getByText(/about 20 MB/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'White' }));
      await waitFor(() => expect(findPerson).toHaveBeenCalledTimes(1));

      fireEvent.click(screen.getByRole('button', { name: 'Blue' }));
      expect(findPerson).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('button', { name: /Download JPG/i }));
      await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(1));
      expect(vi.mocked(renderIdPhoto).mock.calls[0][0].background?.colour).toBe('#4a90d9');
    });

    it('returns to Original and notifies when moving or zooming after applying a background', async () => {
      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      await screen.findByRole('button', { name: /Download JPG/i });

      fireEvent.click(screen.getByRole('button', { name: 'White' }));
      await waitFor(() => expect(findPerson).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(screen.getByRole('button', { name: /Download JPG/i })).toBeEnabled());

      fireEvent.change(screen.getByLabelText(/Zoom/i), { target: { value: '2' } });
      expect(screen.getByText(/apply.*background.*again|applied again/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Download JPG/i }));
      await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(1));
      expect(vi.mocked(renderIdPhoto).mock.calls[0][0].background).toBeUndefined();
    });

    it('restores Original and omits background when switching from General with White to Taiwan', async () => {
      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      await screen.findByRole('button', { name: /Download JPG/i });

      fireEvent.click(screen.getByRole('button', { name: 'White' }));
      await waitFor(() => expect(findPerson).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(screen.getByRole('button', { name: /Download JPG/i })).toBeEnabled());

      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'taiwan-passport' } });
      fireEvent.click(screen.getByRole('button', { name: /Download JPG/i }));
      await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(1));
      expect(vi.mocked(renderIdPhoto).mock.calls[0][0].background).toBeUndefined();
    });

    it('shows NO_PERSON_FOUND and DETECTOR_UNAVAILABLE messages and keeps photo and position', async () => {
      vi.mocked(findPerson)
        .mockRejectedValueOnce(new ProcessingError('NO_PERSON_FOUND', 'x', { fileName: 'portrait.jpg' }))
        .mockRejectedValueOnce(new ProcessingError('DETECTOR_UNAVAILABLE', 'x', { fileName: 'portrait.jpg' }));

      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto('portrait.jpg'));
      await screen.findByRole('button', { name: /Download JPG/i });

      fireEvent.change(screen.getByLabelText(/Zoom/i), { target: { value: '2' } });

      fireEvent.click(screen.getByRole('button', { name: 'White' }));
      expect(await screen.findByText(/No person was found in "portrait\.jpg"/i)).toBeInTheDocument();
      expect((screen.getByLabelText(/Zoom/i) as HTMLInputElement).value).toBe('2');

      fireEvent.click(screen.getByRole('button', { name: 'Blue' }));
      expect(await screen.findByText(/person detector, which could not be loaded/i)).toBeInTheDocument();
      expect((screen.getByLabelText(/Zoom/i) as HTMLInputElement).value).toBe('2');
    });

    it('disables Download while detecting and supports up to 20 brush undo steps', async () => {
      let resolveDetect!: (mask: PersonMask) => void;
      vi.mocked(findPerson).mockImplementationOnce(
        () =>
          new Promise<PersonMask>((resolve) => {
            resolveDetect = resolve;
          }),
      );

      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      const downloadBtn = await screen.findByRole('button', { name: /Download JPG/i });

      fireEvent.click(screen.getByRole('button', { name: 'White' }));
      expect(downloadBtn).toBeDisabled();

      const baseMask: PersonMask = {
        width: 20,
        height: 26,
        alpha: new Uint8ClampedArray(20 * 26).fill(200),
        crop: { x: 0, y: 29, width: 1200, height: 1543 },
      };
      resolveDetect(baseMask);
      await waitFor(() => expect(downloadBtn).toBeEnabled());

      // Switch to Remove brush and paint 22 strokes; undo should restore up to 20 steps.
      fireEvent.click(screen.getByRole('button', { name: /Remove/i }));
      const frame = screen.getByRole('application');
      vi.spyOn(frame, 'getBoundingClientRect').mockReturnValue({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 200,
        bottom: 260,
        width: 200,
        height: 260,
        toJSON: () => ({}),
      });

      for (let i = 0; i < 22; i++) {
        fireEvent.pointerDown(frame, { pointerId: 1, button: 0, clientX: 50, clientY: 50 });
        fireEvent.pointerUp(frame, { pointerId: 1, button: 0, clientX: 50, clientY: 50 });
      }

      const undoBtn = screen.getByRole('button', { name: /Undo/i });
      expect(undoBtn).toBeEnabled();
      for (let i = 0; i < 20; i++) {
        expect(undoBtn).toBeEnabled();
        fireEvent.click(undoBtn);
      }
      expect(undoBtn).toBeDisabled();
    });

    it('cancels an in-flight detection when switching to a document with a different crop', async () => {
      let resolveDetect!: (mask: PersonMask) => void;
      vi.mocked(findPerson).mockImplementationOnce(
        () =>
          new Promise<PersonMask>((resolve) => {
            resolveDetect = resolve;
          }),
      );

      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      const downloadBtn = await screen.findByRole('button', { name: /Download JPG/i });

      fireEvent.click(screen.getByRole('button', { name: 'White' }));
      expect(downloadBtn).toBeDisabled();

      // Switch from General (35x45) to Vietnam (40x60) while detection is still pending.
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'vietnam-passport' } });
      expect(screen.getByText(/needs to be applied again/i)).toBeInTheDocument();
      expect(downloadBtn).toBeEnabled();

      // Even if the stale detection resolves afterwards, it must not be applied.
      resolveDetect({
        width: 20,
        height: 26,
        alpha: new Uint8ClampedArray(20 * 26).fill(200),
        crop: { x: 0, y: 29, width: 1200, height: 1543 },
      });
      await Promise.resolve();

      fireEvent.click(downloadBtn);
      await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(1));
      expect(vi.mocked(renderIdPhoto).mock.calls[0][0].background).toBeUndefined();
    });

    it('runs background check on the replaced background and shows tailored advice when issues remain', async () => {
      vi.mocked(checkBackground).mockReturnValue(['dark']);
      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'vietnam-passport' } });
      chooseFile(container, samplePhoto());
      await screen.findByRole('button', { name: /Download JPG/i });

      fireEvent.click(screen.getByRole('button', { name: 'Blue' }));
      await waitFor(() => expect(findPerson).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(replaceBackground).toHaveBeenCalled());

      expect(
        screen.getByText('This document needs a white background. Choose White, or touch up the edges.'),
      ).toBeInTheDocument();

      // Light-background document gets the light-background guidance.
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'europe-35x45' } });
      fireEvent.click(screen.getByRole('button', { name: 'Blue' }));
      await waitFor(() => expect(findPerson).toHaveBeenCalledTimes(2));
      expect(
        await screen.findByText(
          'This document needs a light, plain background. Choose White or Light grey, or touch up the edges.',
        ),
      ).toBeInTheDocument();
    });

    it('keeps the applied background when a move does not actually change the crop', async () => {
      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      const downloadBtn = await screen.findByRole('button', { name: /Download JPG/i });

      fireEvent.click(screen.getByRole('button', { name: 'White' }));
      await waitFor(() => expect(findPerson).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(downloadBtn).toBeEnabled());

      // On 1200x1600 at zoom 1 with 35x45, crop.width === 1200 so ArrowRight cannot move horizontally.
      const frame = screen.getByRole('application');
      fireEvent.keyDown(frame, { key: 'ArrowRight' });
      expect(screen.queryByText(/needs to be applied again/i)).toBeNull();

      fireEvent.click(downloadBtn);
      await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(1));
      expect(vi.mocked(renderIdPhoto).mock.calls[0][0].background?.colour).toBe('#ffffff');
    });

    it('keeps the custom colour picker enabled during search, applies the latest colour, and lets Custom re-apply it', async () => {
      let resolveDetect!: (mask: PersonMask) => void;
      vi.mocked(findPerson).mockImplementationOnce(
        () =>
          new Promise<PersonMask>((resolve) => {
            resolveDetect = resolve;
          }),
      );

      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      const downloadBtn = await screen.findByRole('button', { name: /Download JPG/i });

      const picker = screen.getByLabelText('Custom background colour');
      fireEvent.change(picker, { target: { value: '#ff0000' } });
      expect(picker).toBeEnabled();
      fireEvent.change(picker, { target: { value: '#2200cc' } });
      expect(findPerson).toHaveBeenCalledTimes(1);

      resolveDetect({
        width: 20,
        height: 26,
        alpha: new Uint8ClampedArray(20 * 26).fill(200),
        crop: { x: 0, y: 29, width: 1200, height: 1543 },
      });
      await waitFor(() => expect(downloadBtn).toBeEnabled());

      fireEvent.click(downloadBtn);
      await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(1));
      expect(vi.mocked(renderIdPhoto).mock.calls[0][0].background?.colour).toBe('#2200cc');

      // Switch to Original, then click the Custom button to re-apply the already-selected colour.
      fireEvent.click(screen.getByRole('button', { name: 'Original' }));
      fireEvent.click(screen.getByRole('button', { name: 'Custom' }));
      fireEvent.click(downloadBtn);
      await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(2));
      expect(vi.mocked(renderIdPhoto).mock.calls[1][0].background?.colour).toBe('#2200cc');
    });

    it('shows the re-apply notice when moving or zooming cancels an in-flight detection', async () => {
      vi.mocked(findPerson).mockImplementationOnce(() => new Promise<PersonMask>(() => {}));

      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      await screen.findByRole('button', { name: /Download JPG/i });

      fireEvent.click(screen.getByRole('button', { name: 'White' }));
      fireEvent.change(screen.getByLabelText(/Zoom/i), { target: { value: '2' } });
      expect(screen.getByText(/needs to be applied again/i)).toBeInTheDocument();
    });
  });

  describe('formal outfits', () => {
    const OUTFIT_A: Outfit = {
      id: 'dark-suit-wide',
      label: 'Dark suit, wide',
      file: 'outfits/dark-suit-wide.webp',
      width: 1600,
      height: 1920,
      collarLeft: { x: 640, y: 220 },
      collarRight: { x: 960, y: 220 },
    };
    const OUTFIT_B: Outfit = {
      id: 'white-shirt-narrow',
      label: 'White shirt, narrow',
      file: 'outfits/white-shirt-narrow.webp',
      width: 1600,
      height: 1920,
      collarLeft: { x: 660, y: 230 },
      collarRight: { x: 940, y: 230 },
    };

    afterEach(() => {
      hoistedOutfits.items = [];
    });

    it('shows nothing about outfits when OUTFITS is empty', async () => {
      hoistedOutfits.items = [];
      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      await screen.findByRole('button', { name: /Download JPG/i });

      expect(screen.queryByRole('radiogroup', { name: 'Outfit' })).toBeNull();
      expect(screen.queryByText(/Leave room for your shoulders/i)).toBeNull();
      expect(screen.queryByText(/For CVs, school and work cards/i)).toBeNull();
    });

    it('shows the outfit section for General only, with both spec notes word for word', async () => {
      hoistedOutfits.items = [OUTFIT_A, OUTFIT_B];
      const { container } = render(<IdPhotoWorkspace />);
      chooseFile(container, samplePhoto());
      await screen.findByRole('button', { name: /Download JPG/i });

      for (const id of ['taiwan-passport', 'vietnam-passport', 'europe-35x45', 'canada-passport']) {
        fireEvent.change(screen.getByLabelText('Document'), { target: { value: id } });
        expect(screen.queryByRole('radiogroup', { name: 'Outfit' })).toBeNull();
        expect(screen.queryByText('Leave room for your shoulders.')).toBeNull();
      }

      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      const group = screen.getByRole('radiogroup', { name: 'Outfit' });
      const radios = within(group).getAllByRole('radio');
      expect(radios[0]).toHaveTextContent('No outfit');
      expect(radios[1]).toHaveTextContent('Dark suit, wide');
      expect(radios[2]).toHaveTextContent('White shirt, narrow');
      expect(screen.getByText('Leave room for your shoulders.')).toBeInTheDocument();
      expect(
        screen.getByText('For CVs, school and work cards. Do not use this for a passport or official ID.'),
      ).toBeInTheDocument();
    });

    it('applies White first when picking an outfit with no background colour, running findPerson once', async () => {
      hoistedOutfits.items = [OUTFIT_A, OUTFIT_B];
      const fakeCtx = {
        clearRect: vi.fn(),
        drawImage: vi.fn(),
        getImageData: vi.fn(() => ({ width: 200, height: 260, data: new Uint8ClampedArray(200 * 260 * 4) })),
        putImageData: vi.fn(),
      } as unknown as CanvasRenderingContext2D;
      const ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(fakeCtx);
      try {
        const { container } = render(<IdPhotoWorkspace />);
        fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
        chooseFile(container, samplePhoto());
        const downloadBtn = await screen.findByRole('button', { name: /Download JPG/i });

        fireEvent.click(screen.getByRole('radio', { name: 'Dark suit, wide' }));
        await waitFor(() => expect(loadOutfit).toHaveBeenCalledWith(OUTFIT_A));
        await waitFor(() => expect(findPerson).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(downloadBtn).toBeEnabled());

        expect(drawWithOutfit).toHaveBeenCalled();

        fireEvent.click(downloadBtn);
        await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(1));
        const req = vi.mocked(renderIdPhoto).mock.calls[0][0];
        expect(req.background?.colour).toBe('#ffffff');
        expect(req.outfit?.outfit.id).toBe('dark-suit-wide');
        expect(findPerson).toHaveBeenCalledTimes(1);
      } finally {
        ctxSpy.mockRestore();
      }
    });

    it.each(['taiwan-passport', 'vietnam-passport', 'europe-35x45'] as const)(
      'removes the outfit, shows the notice, and omits outfit on export when switching to %s',
      async (targetDoc) => {
        hoistedOutfits.items = [OUTFIT_A, OUTFIT_B];
        const { container } = render(<IdPhotoWorkspace />);
        fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
        chooseFile(container, samplePhoto());
        const downloadBtn = await screen.findByRole('button', { name: /Download JPG/i });

        fireEvent.click(screen.getByRole('radio', { name: 'Dark suit, wide' }));
        await waitFor(() => expect(screen.getByRole('button', { name: 'Fit again' })).toBeInTheDocument());
        await waitFor(() => expect(downloadBtn).toBeEnabled());

        fireEvent.change(screen.getByLabelText('Document'), { target: { value: targetDoc } });
        expect(
          screen.getByText('Outfits are only for General photos, so yours was removed.'),
        ).toBeInTheDocument();

        fireEvent.click(downloadBtn);
        await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(1));
        expect(vi.mocked(renderIdPhoto).mock.calls[0][0].outfit).toBeUndefined();
      },
    );

    it('hides the outfit when the photo moves and brings the same outfit back fitted again when colour is re-applied', async () => {
      hoistedOutfits.items = [OUTFIT_A, OUTFIT_B];
      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      const downloadBtn = await screen.findByRole('button', { name: /Download JPG/i });

      fireEvent.click(screen.getByRole('radio', { name: 'Dark suit, wide' }));
      await waitFor(() => expect(downloadBtn).toBeEnabled());
      await waitFor(() => expect(screen.getByRole('button', { name: 'Fit again' })).toBeInTheDocument());

      // Move/zoom the photo: outfit is hidden with the apply-again notice.
      fireEvent.change(screen.getByLabelText(/Zoom/i), { target: { value: '2' } });
      expect(screen.getByText(/needs to be applied again/i)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Fit again' })).toBeNull();

      // Re-apply a colour: same outfit comes back fitted to the new crop.
      fireEvent.click(screen.getByRole('button', { name: 'Light grey' }));
      await waitFor(() => expect(findPerson).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Fit again' })).toBeInTheDocument());

      fireEvent.click(downloadBtn);
      await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(1));
      const req = vi.mocked(renderIdPhoto).mock.calls[0][0];
      expect(req.background?.colour).toBe('#e6e6e6');
      expect(req.outfit?.outfit.id).toBe('dark-suit-wide');
      expect(req.outfit?.visible.crop).toEqual(req.crop);
    });

    it('shows OUTFIT_UNAVAILABLE on load failure and keeps the previous outfit', async () => {
      hoistedOutfits.items = [OUTFIT_A, OUTFIT_B];
      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      const downloadBtn = await screen.findByRole('button', { name: /Download JPG/i });

      fireEvent.click(screen.getByRole('radio', { name: 'Dark suit, wide' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Fit again' })).toBeInTheDocument());

      vi.mocked(loadOutfit).mockRejectedValueOnce(new ProcessingError('OUTFIT_UNAVAILABLE', 'boom'));
      fireEvent.click(screen.getByRole('radio', { name: 'White shirt, narrow' }));

      expect(
        await screen.findByText('That outfit could not be loaded. Check your connection, then try again.'),
      ).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'Dark suit, wide' })).toHaveAttribute('aria-checked', 'true');

      fireEvent.click(downloadBtn);
      await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(1));
      expect(vi.mocked(renderIdPhoto).mock.calls[0][0].outfit?.outfit.id).toBe('dark-suit-wide');
    });

    it('ends on the second outfit when picked while the first is still loading', async () => {
      hoistedOutfits.items = [OUTFIT_A, OUTFIT_B];
      let resolveFirst!: (canvas: HTMLCanvasElement) => void;
      let resolveSecond!: (canvas: HTMLCanvasElement) => void;
      vi.mocked(loadOutfit)
        .mockImplementationOnce(() => new Promise((r) => { resolveFirst = r; }))
        .mockImplementationOnce(() => new Promise((r) => { resolveSecond = r; }));

      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      const downloadBtn = await screen.findByRole('button', { name: /Download JPG/i });

      fireEvent.click(screen.getByRole('radio', { name: 'Dark suit, wide' }));
      fireEvent.click(screen.getByRole('radio', { name: 'White shirt, narrow' }));

      resolveSecond(fakeCanvas(200, 240));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Fit again' })).toBeInTheDocument());
      resolveFirst(fakeCanvas(200, 240));
      await Promise.resolve();

      expect(screen.getByRole('radio', { name: 'White shirt, narrow' })).toHaveAttribute('aria-checked', 'true');
      fireEvent.click(downloadBtn);
      await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(1));
      expect(vi.mocked(renderIdPhoto).mock.calls[0][0].outfit?.outfit.id).toBe('white-shirt-narrow');
    });

    it('undoes an outfit brush stroke before an earlier background brush stroke', async () => {
      hoistedOutfits.items = [OUTFIT_A, OUTFIT_B];
      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      const downloadBtn = await screen.findByRole('button', { name: /Download JPG/i });

      fireEvent.click(screen.getByRole('radio', { name: 'Dark suit, wide' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Show photo' })).toBeInTheDocument());

      const frame = screen.getByRole('application');
      vi.spyOn(frame, 'getBoundingClientRect').mockReturnValue({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 200,
        bottom: 260,
        width: 200,
        height: 260,
        toJSON: () => ({}),
      });

      // 1. Background stroke (Remove)
      fireEvent.click(screen.getByRole('button', { name: /^Remove$/i }));
      fireEvent(frame, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 60, clientY: 60 }));
      fireEvent(frame, new MouseEvent('pointerup', { bubbles: true, button: 0, clientX: 60, clientY: 60 }));

      // 2. Outfit stroke (Show photo)
      fireEvent.click(screen.getByRole('button', { name: 'Show photo' }));
      fireEvent(frame, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 100, clientY: 160 }));
      fireEvent(frame, new MouseEvent('pointerup', { bubbles: true, button: 0, clientX: 100, clientY: 160 }));

      // Verify both masks were painted before Undo.
      fireEvent.click(downloadBtn);
      await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(1));
      const beforeUndo = vi.mocked(renderIdPhoto).mock.calls[0][0];
      expect(Math.min(...beforeUndo.background!.mask.alpha)).toBe(0);
      expect(Math.min(...beforeUndo.outfit!.visible.alpha)).toBe(0);

      // First Undo reverts the outfit stroke ONLY (background stroke stays).
      fireEvent.click(screen.getByRole('button', { name: /Undo/i }));
      fireEvent.click(downloadBtn);
      await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(2));
      const afterFirstUndo = vi.mocked(renderIdPhoto).mock.calls[1][0];
      expect(Math.min(...afterFirstUndo.outfit!.visible.alpha)).toBe(255);
      expect(Math.min(...afterFirstUndo.background!.mask.alpha)).toBe(0);

      // Second Undo reverts the background stroke.
      fireEvent.click(screen.getByRole('button', { name: /Undo/i }));
      fireEvent.click(downloadBtn);
      await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(3));
      const afterSecondUndo = vi.mocked(renderIdPhoto).mock.calls[2][0];
      expect(Math.min(...afterSecondUndo.background!.mask.alpha)).toBe(200);
    });

    it('removes the outfit and shows a notice when choosing Original background', async () => {
      hoistedOutfits.items = [OUTFIT_A, OUTFIT_B];
      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      const downloadBtn = await screen.findByRole('button', { name: /Download JPG/i });

      fireEvent.click(screen.getByRole('radio', { name: 'Dark suit, wide' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Fit again' })).toBeInTheDocument());

      fireEvent.click(screen.getByRole('button', { name: 'Original' }));
      expect(
        screen.getByText('An outfit needs a plain background, so yours was removed.'),
      ).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'No outfit' })).toHaveAttribute('aria-checked', 'true');
      expect(screen.getByRole('radio', { name: 'Dark suit, wide' })).toHaveAttribute('aria-checked', 'false');

      fireEvent.click(downloadBtn);
      await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(1));
      expect(vi.mocked(renderIdPhoto).mock.calls[0][0].outfit).toBeUndefined();
    });

    it('does nothing when clicking the outfit that is already on the photo', async () => {
      hoistedOutfits.items = [OUTFIT_A, OUTFIT_B];
      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      const downloadBtn = await screen.findByRole('button', { name: /Download JPG/i });

      fireEvent.click(screen.getByRole('radio', { name: 'Dark suit, wide' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Show photo' })).toBeInTheDocument());

      // Adjust tilt and paint a Show photo stroke.
      fireEvent.change(screen.getByLabelText(/Tilt/i), { target: { value: '8' } });
      fireEvent.click(screen.getByRole('button', { name: 'Show photo' }));
      const frame = screen.getByRole('application');
      vi.spyOn(frame, 'getBoundingClientRect').mockReturnValue({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 200,
        bottom: 260,
        width: 200,
        height: 260,
        toJSON: () => ({}),
      });
      fireEvent(frame, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 100, clientY: 160 }));
      fireEvent(frame, new MouseEvent('pointerup', { bubbles: true, button: 0, clientX: 100, clientY: 160 }));

      // Click the already-active outfit again.
      fireEvent.click(screen.getByRole('radio', { name: 'Dark suit, wide' }));

      fireEvent.click(downloadBtn);
      await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(1));
      const req = vi.mocked(renderIdPhoto).mock.calls[0][0];
      expect(req.outfit?.placement.degrees).toBe(8);
      expect(Math.min(...req.outfit!.visible.alpha)).toBe(0);
      expect(screen.getByRole('button', { name: /Undo/i })).toBeEnabled();
    });

    it('remembers a newly picked outfit if the photo moves before it finishes loading', async () => {
      hoistedOutfits.items = [OUTFIT_A, OUTFIT_B];
      let resolveSecondOutfit!: (canvas: HTMLCanvasElement) => void;
      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      const downloadBtn = await screen.findByRole('button', { name: /Download JPG/i });

      // Apply first outfit.
      fireEvent.click(screen.getByRole('radio', { name: 'Dark suit, wide' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Fit again' })).toBeInTheDocument());

      // Start loading second outfit, then move/zoom the photo before it loads.
      vi.mocked(loadOutfit).mockImplementationOnce(
        () => new Promise<HTMLCanvasElement>((r) => { resolveSecondOutfit = r; }),
      );
      fireEvent.click(screen.getByRole('radio', { name: 'White shirt, narrow' }));
      fireEvent.change(screen.getByLabelText(/Zoom/i), { target: { value: '2' } });
      resolveSecondOutfit(fakeCanvas(200, 240));
      await Promise.resolve();

      // Choose a colour again: the second outfit (not the first) must be fitted.
      fireEvent.click(screen.getByRole('button', { name: 'White' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Fit again' })).toBeInTheDocument());
      expect(screen.getByRole('radio', { name: 'White shirt, narrow' })).toHaveAttribute('aria-checked', 'true');

      fireEvent.click(downloadBtn);
      await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(1));
      expect(vi.mocked(renderIdPhoto).mock.calls[0][0].outfit?.outfit.id).toBe('white-shirt-narrow');
    });

    it('ignores a stale detection failure in handleSelectOutfit after the photo has moved', async () => {
      hoistedOutfits.items = [OUTFIT_A, OUTFIT_B];
      let rejectDetect!: (err: unknown) => void;
      vi.mocked(findPerson).mockImplementationOnce(
        () => new Promise<PersonMask>((_resolve, reject) => { rejectDetect = reject; }),
      );

      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      await screen.findByRole('button', { name: /Download JPG/i });

      fireEvent.click(screen.getByRole('radio', { name: 'Dark suit, wide' }));
      fireEvent.change(screen.getByLabelText(/Zoom/i), { target: { value: '2' } });

      rejectDetect(new ProcessingError('NO_PERSON_FOUND', 'stale', { fileName: 'portrait.jpg' }));
      await new Promise((r) => setTimeout(r, 20));

      expect(screen.queryByText(/No person was found/i)).toBeNull();
    });

    it('cancels an in-flight second outfit when clicking the active outfit again', async () => {
      hoistedOutfits.items = [OUTFIT_A, OUTFIT_B];
      let resolveSecond!: (canvas: HTMLCanvasElement) => void;
      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      const downloadBtn = await screen.findByRole('button', { name: /Download JPG/i });

      // Apply A and tilt it.
      fireEvent.click(screen.getByRole('radio', { name: 'Dark suit, wide' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Fit again' })).toBeInTheDocument());
      fireEvent.change(screen.getByLabelText(/Tilt/i), { target: { value: '7' } });

      // Start loading B, then click A again before B resolves.
      vi.mocked(loadOutfit).mockImplementationOnce(
        () => new Promise<HTMLCanvasElement>((r) => { resolveSecond = r; }),
      );
      fireEvent.click(screen.getByRole('radio', { name: 'White shirt, narrow' }));
      expect(screen.getByText('Loading outfit...')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('radio', { name: 'Dark suit, wide' }));
      expect(screen.queryByText('Loading outfit...')).toBeNull();

      // Even after B resolves, A stays active with its tilt preserved.
      resolveSecond(fakeCanvas(200, 240));
      await Promise.resolve();
      expect(screen.getByRole('radio', { name: 'Dark suit, wide' })).toHaveAttribute('aria-checked', 'true');

      fireEvent.click(downloadBtn);
      await waitFor(() => expect(renderIdPhoto).toHaveBeenCalledTimes(1));
      const req = vi.mocked(renderIdPhoto).mock.calls[0][0];
      expect(req.outfit?.outfit.id).toBe('dark-suit-wide');
      expect(req.outfit?.placement.degrees).toBe(7);
    });

    it('shows the plain-background notice and load failure inside the Outfit section, directly under its heading', async () => {
      hoistedOutfits.items = [OUTFIT_A, OUTFIT_B];
      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      await screen.findByRole('button', { name: /Download JPG/i });

      fireEvent.click(screen.getByRole('radio', { name: 'Dark suit, wide' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Fit again' })).toBeInTheDocument());

      const outfitSection = screen.getByRole('radiogroup', { name: 'Outfit' }).parentElement!;

      // Choosing Original places the notice inside the Outfit section.
      fireEvent.click(screen.getByRole('button', { name: 'Original' }));
      expect(
        within(outfitSection).getByText('An outfit needs a plain background, so yours was removed.'),
      ).toBeInTheDocument();

      // A failed outfit load places its message inside the Outfit section.
      vi.mocked(loadOutfit).mockRejectedValueOnce(new ProcessingError('OUTFIT_UNAVAILABLE', 'offline'));
      fireEvent.click(screen.getByRole('radio', { name: 'White shirt, narrow' }));
      expect(
        await within(outfitSection).findByText(
          'That outfit could not be loaded. Check your connection, then try again.',
        ),
      ).toBeInTheDocument();
    });

    it('clears the plain-background notice when a background colour is chosen again', async () => {
      hoistedOutfits.items = [OUTFIT_A, OUTFIT_B];
      const { container } = render(<IdPhotoWorkspace />);
      fireEvent.change(screen.getByLabelText('Document'), { target: { value: 'general' } });
      chooseFile(container, samplePhoto());
      await screen.findByRole('button', { name: /Download JPG/i });

      fireEvent.click(screen.getByRole('radio', { name: 'Dark suit, wide' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Fit again' })).toBeInTheDocument());

      fireEvent.click(screen.getByRole('button', { name: 'Original' }));
      expect(
        screen.getByText('An outfit needs a plain background, so yours was removed.'),
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'White' }));
      expect(
        screen.queryByText('An outfit needs a plain background, so yours was removed.'),
      ).toBeNull();
    });
  });
});
