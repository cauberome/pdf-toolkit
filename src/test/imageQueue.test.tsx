import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ConvertWorkspace } from '../components/workspaces/ConvertWorkspace';
import { AddPagesWorkspace } from '../components/workspaces/AddPagesWorkspace';
import { asFile, createPngBytes, createTestPdf } from './fixtures';

function selectFiles(container: HTMLElement, selector: string, files: File[]): void {
  const input = container.querySelector(selector) as HTMLInputElement;
  expect(input).toBeTruthy();
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  fireEvent.change(input);
}

/** Two different pictures sharing a name, as phones and screenshots produce. */
function sameNamedImages(): File[] {
  return [
    asFile(createPngBytes(4, 4), 'image.png', 'image/png'),
    asFile(createPngBytes(64, 64), 'image.png', 'image/png'),
  ];
}

/** File sizes are the only thing on screen that tells the two apart. */
function listedSizes(container: HTMLElement): string[] {
  return [...container.querySelectorAll('.file-item .file-meta > span:first-child')].map(
    (element) => element.textContent ?? '',
  );
}

function expectIndependentImages(container: HTMLElement): void {
  const before = listedSizes(container);
  expect(before).toHaveLength(2);
  expect(before[0]).not.toBe(before[1]);

  fireEvent.click(screen.getAllByRole('button', { name: 'Move image.png down' })[0]);
  expect(listedSizes(container)).toEqual([before[1], before[0]]);

  fireEvent.click(screen.getAllByRole('button', { name: 'Remove image.png' })[0]);
  expect(listedSizes(container)).toEqual([before[0]]);
}

describe('images that share a file name', () => {
  it('move and remove independently in Convert', () => {
    const { container } = render(<ConvertWorkspace />);
    selectFiles(container, 'input[type="file"]', sameNamedImages());
    expectIndependentImages(container);
  });

  it('move and remove independently in Add Pages', async () => {
    const { container } = render(<AddPagesWorkspace />);
    selectFiles(container, 'input[type="file"]', [
      asFile(await createTestPdf(1), 'base.pdf', 'application/pdf'),
    ]);
    await waitFor(() => screen.getByRole('tab', { name: /Import Images/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Import Images/i }));

    selectFiles(container, '#add-images-dropzone input[type="file"]', sameNamedImages());
    expectIndependentImages(container);
  });
});
