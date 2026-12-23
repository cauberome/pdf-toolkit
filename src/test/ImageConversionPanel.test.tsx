import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import JSZip from 'jszip';
import { ImageConversionPanel } from '../components/workspaces/ImageConversionPanel';
import { ConvertWorkspace } from '../components/workspaces/ConvertWorkspace';
import { convertImage } from '../engine/imageConverter';
import { downloadFile } from '../engine/download';
import { ProcessingError } from '../engine/errors';
import { asFile, createPngBytes } from './fixtures';

vi.mock('../engine/imageConverter', () => ({ convertImage: vi.fn(), canWriteWebp: () => false }));
vi.mock('../engine/download', async (original) => {
  const actual = await original<typeof import('../engine/download')>();
  const download = vi.fn();
  return {
    ...actual,
    downloadFile: download,
    deliverOutputs: async (...[entries, zipName]: Parameters<typeof actual.deliverOutputs>) => {
      const plan = actual.planDelivery(entries, zipName);
      download(plan.kind === 'zip' ? await actual.buildZipBlob(entries) : plan.data, plan.name);
      return plan;
    },
  };
});

const photo = (name: string) => asFile(createPngBytes(4, 4), name, '');

function choose(container: HTMLElement, files: File[]): void {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  fireEvent.change(input);
}

describe('Image to Image', () => {
  beforeEach(() => {
    vi.mocked(downloadFile).mockClear();
    vi.mocked(convertImage).mockReset();
    vi.mocked(convertImage).mockImplementation(async (file) => new Blob([file.name]));
  });

  it('downloads a single photo directly, accepting HEIC that has no type', async () => {
    const { container } = render(<ImageConversionPanel />);
    choose(container, [photo('IMG_1.HEIC')]);
    fireEvent.click(screen.getByRole('button', { name: 'Convert 1 image to JPG' }));

    await waitFor(() => expect(downloadFile).toHaveBeenCalledTimes(1));
    expect(vi.mocked(downloadFile).mock.calls[0][1]).toBe('IMG_1.jpg');
  });

  it('keeps both of two photos that share a name', async () => {
    const { container } = render(<ImageConversionPanel />);
    choose(container, [photo('IMG_1.HEIC'), photo('IMG_1.HEIC')]);
    fireEvent.click(screen.getByRole('button', { name: 'Convert 2 images to JPG' }));

    await waitFor(() => expect(downloadFile).toHaveBeenCalledTimes(1));
    const [data, name] = vi.mocked(downloadFile).mock.calls[0];
    expect(name).toBe('converted-images.zip');
    const archive = await JSZip.loadAsync(data as Blob);
    expect(Object.keys(archive.files)).toEqual(['IMG_1.jpg', 'IMG_1 (2).jpg']);
  });

  it('names a bad file, delivers the rest, and keeps the list', async () => {
    vi.mocked(convertImage).mockImplementation(async (file) => {
      if (file.name !== 'bad.heic') return new Blob(['ok']);
      throw new ProcessingError('IMAGE_DECODE_FAILED', 'x', { fileName: file.name });
    });
    const { container } = render(<ImageConversionPanel />);
    choose(container, [photo('bad.heic'), photo('good.heic')]);
    fireEvent.click(screen.getByRole('button', { name: 'Convert 2 images to JPG' }));

    expect(await screen.findByText(/"bad.heic" could not be decoded/)).toBeInTheDocument();
    expect(screen.getByText('Converted 1 image into "good.jpg".')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Convert 2 images to JPG' })).toBeEnabled();
  });

  it('offers WebP only where the browser can write it', () => {
    const { container } = render(<ImageConversionPanel />);
    choose(container, [photo('a.png')]);
    expect(screen.getByRole('option', { name: /WebP/ })).toBeDisabled();
  });

  it('refuses files that are not images', () => {
    const { container } = render(<ImageConversionPanel />);
    choose(container, [asFile(new Uint8Array(4), 'notes.txt', 'text/plain')]);
    expect(screen.getByText(/JPG, PNG, WebP, or HEIC/)).toBeInTheDocument();
  });

  it('keeps the queued list when switching away from Image to Image and back', () => {
    const { container } = render(<ConvertWorkspace />);
    fireEvent.click(screen.getByRole('tab', { name: 'Image to Image' }));
    choose(container, [photo('holiday.heic')]);
    expect(screen.getByText('holiday.heic')).toBeVisible();

    fireEvent.click(screen.getByRole('tab', { name: 'Images to PDF' }));
    expect(screen.queryByText('holiday.heic')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Image to Image' }));
    expect(screen.getByText('holiday.heic')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Convert 1 image to JPG' })).toBeEnabled();
  });

  it('keeps progress and messages across tab switches and blocks a second run', async () => {
    let rejectRun!: (reason?: unknown) => void;
    vi.mocked(convertImage).mockImplementation(
      () =>
        new Promise<Blob>((_, reject) => {
          rejectRun = reject;
        }),
    );

    const { container } = render(<ConvertWorkspace />);
    fireEvent.click(screen.getByRole('tab', { name: 'Image to Image' }));
    choose(container, [photo('slow.heic')]);
    fireEvent.click(screen.getByRole('button', { name: 'Convert 1 image to JPG' }));

    expect(convertImage).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Finished 0 of 1...')).toBeVisible();

    // Switching away and back while running keeps progress and leaves Convert disabled.
    fireEvent.click(screen.getByRole('tab', { name: 'Images to PDF' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Image to Image' }));

    expect(screen.getByText('slow.heic')).toBeVisible();
    expect(screen.getByText('Finished 0 of 1...')).toBeVisible();
    const convertBtn = screen.getByRole('button', { name: 'Convert 1 image to JPG' });
    expect(convertBtn).toBeDisabled();
    fireEvent.click(convertBtn);
    expect(convertImage).toHaveBeenCalledTimes(1);

    // A failure that finishes while another tab is open is still shown on return.
    fireEvent.click(screen.getByRole('tab', { name: 'Images to PDF' }));
    rejectRun(new ProcessingError('IMAGE_DECODE_FAILED', 'x', { fileName: 'slow.heic' }));

    fireEvent.click(screen.getByRole('tab', { name: 'Image to Image' }));
    expect(await screen.findByText(/"slow.heic" could not be decoded/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Convert 1 image to JPG' })).toBeEnabled();
  });
});
