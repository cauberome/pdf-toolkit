import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import { Dashboard } from '../components/dashboard/Dashboard';
import { TOOLS } from '../components/desk/tools';
import { OrderedFileList, FileListItem } from '../components/common/OrderedFileList';
import { ThumbnailGrid, PageItem } from '../components/common/ThumbnailGrid';
import { MergeWorkspace } from '../components/workspaces/MergeWorkspace';
import { EditWorkspace } from '../components/workspaces/EditWorkspace';
import { SplitWorkspace } from '../components/workspaces/SplitWorkspace';
import { ConvertWorkspace } from '../components/workspaces/ConvertWorkspace';
import { CompressWorkspace } from '../components/workspaces/CompressWorkspace';
import { CropWorkspace } from '../components/workspaces/CropWorkspace';
import { AddPagesWorkspace } from '../components/workspaces/AddPagesWorkspace';
import { IdPhotoWorkspace } from '../components/workspaces/IdPhotoWorkspace';

const EXPECTED_TITLES = [
  'Merge PDFs',
  'Split PDF',
  'ID Photo',
  'Delete & Reorder',
  'Convert',
  'Compress PDF',
  'Crop PDF',
  'Add Pages',
];

function mockReducedMotion(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? matches : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function firePointerEnter(target: HTMLElement, pointerType: 'mouse' | 'touch') {
  const event = createEvent.pointerOver(target, { bubbles: true });
  Object.defineProperty(event, 'pointerType', { value: pointerType, configurable: true });
  fireEvent(target, event);
}

describe('The Desk home page', () => {
  const originalIO = globalThis.IntersectionObserver;

  beforeEach(() => {
    mockReducedMotion(false);
    // Default stub that does not auto-trigger intersection unless a test triggers it.
    globalThis.IntersectionObserver = vi.fn().mockImplementation(() => ({
      observe: vi.fn(),
      unobserve: vi.fn(),
      disconnect: vi.fn(),
    })) as unknown as typeof IntersectionObserver;
  });

  afterEach(() => {
    globalThis.IntersectionObserver = originalIO;
  });

  it('shows all eight tools in the spec order', () => {
    render(<Dashboard onNavigate={vi.fn()} />);
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent?.trim());
    expect(headings).toEqual(EXPECTED_TITLES);
  });

  it('opens each tool from its button', () => {
    const onNavigate = vi.fn();
    render(<Dashboard onNavigate={onNavigate} />);

    for (const tool of TOOLS) {
      fireEvent.click(screen.getByRole('button', { name: tool.title }));
      expect(onNavigate).toHaveBeenLastCalledWith(tool.id);
    }
    expect(onNavigate).toHaveBeenCalledTimes(8);
  });

  it('plays on mouse hover and keyboard focus, but not touch pointerenter', () => {
    const { container } = render(<Dashboard onNavigate={vi.fn()} />);
    const items = container.querySelectorAll('.desk-item');
    const firstItem = items[0] as HTMLElement;
    const firstArt = firstItem.querySelector('[data-tool="merge"]') as HTMLElement;

    expect(firstArt).toHaveAttribute('data-playing', 'false');

    // Touch pointerenter must not start hover-play.
    firePointerEnter(firstItem, 'touch');
    expect(firstArt).toHaveAttribute('data-playing', 'false');

    // Mouse pointerenter starts playing.
    firePointerEnter(firstItem, 'mouse');
    expect(firstArt).toHaveAttribute('data-playing', 'true');

    // Keyboard focus on another tool starts playing.
    const secondArt = container.querySelector('[data-tool="split"]') as HTMLElement;
    expect(secondArt).toHaveAttribute('data-playing', 'false');
    fireEvent.focus(screen.getByRole('button', { name: 'Split PDF' }));
    expect(secondArt).toHaveAttribute('data-playing', 'true');
  });

  it('opens a tool immediately while its object is still playing', () => {
    const onNavigate = vi.fn();
    const { container } = render(<Dashboard onNavigate={onNavigate} />);
    const firstItem = container.querySelector('.desk-item') as HTMLElement;
    const firstArt = firstItem.querySelector('[data-tool="merge"]') as HTMLElement;

    firePointerEnter(firstItem, 'mouse');
    expect(firstArt).toHaveAttribute('data-playing', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Merge PDFs' }));
    expect(onNavigate).toHaveBeenCalledWith('merge');
  });

  it('never plays with prefers-reduced-motion: reduce', () => {
    mockReducedMotion(true);
    let callback: IntersectionObserverCallback | null = null;
    globalThis.IntersectionObserver = vi.fn().mockImplementation((cb: IntersectionObserverCallback) => {
      callback = cb;
      return { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() };
    }) as unknown as typeof IntersectionObserver;

    const { container } = render(<Dashboard onNavigate={vi.fn()} />);
    const firstItem = container.querySelector('.desk-item') as HTMLElement;
    if (callback) {
      (callback as IntersectionObserverCallback)(
        [{ isIntersecting: true, intersectionRatio: 1, target: firstItem } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    }

    fireEvent.pointerEnter(firstItem, { pointerType: 'mouse' });
    fireEvent.focus(screen.getByRole('button', { name: 'Merge PDFs' }));

    const arts = container.querySelectorAll('[data-tool]');
    expect(arts.length).toBe(8);
    for (const art of arts) {
      expect(art).toHaveAttribute('data-playing', 'false');
    }
  });

  it('works without IntersectionObserver and nothing plays by itself', () => {
    // @ts-expect-error simulating environment without IntersectionObserver
    globalThis.IntersectionObserver = undefined;

    const { container } = render(<Dashboard onNavigate={vi.fn()} />);
    const arts = container.querySelectorAll('[data-tool]');
    expect(arts.length).toBe(8);
    for (const art of arts) {
      expect(art).toHaveAttribute('data-playing', 'false');
    }
  });

  it('says "never uploaded" exactly once on the home page', () => {
    render(<Dashboard onNavigate={vi.fn()} />);
    const matches = screen.getAllByText(/never uploaded/i);
    expect(matches).toHaveLength(1);
  });
});

describe('Tool pages (T-013)', () => {
  const originalIO = globalThis.IntersectionObserver;

  beforeEach(() => {
    mockReducedMotion(false);
    globalThis.IntersectionObserver = vi.fn().mockImplementation(() => ({
      observe: vi.fn(),
      unobserve: vi.fn(),
      disconnect: vi.fn(),
    })) as unknown as typeof IntersectionObserver;
  });

  afterEach(() => {
    globalThis.IntersectionObserver = originalIO;
  });

  it('each tool page shows its own drawing and keeps its h1 title', () => {
    const cases: Array<{ tool: string; title: string; Component: React.ComponentType }> = [
      { tool: 'merge', title: 'Merge PDF Files', Component: MergeWorkspace },
      { tool: 'edit', title: 'Delete & Reorder Pages', Component: EditWorkspace },
      { tool: 'split', title: 'Split PDF Document', Component: SplitWorkspace },
      { tool: 'convert', title: 'Convert Document & Images', Component: ConvertWorkspace },
      { tool: 'compress', title: 'Compress PDF', Component: CompressWorkspace },
      { tool: 'crop', title: 'Crop PDF', Component: CropWorkspace },
      { tool: 'add-pages', title: 'Add Pages to PDF', Component: AddPagesWorkspace },
      { tool: 'id-photo', title: 'ID Photo', Component: IdPhotoWorkspace },
    ];

    for (const { tool, title, Component } of cases) {
      const { container, unmount } = render(<Component />);
      const heading = screen.getByRole('heading', { level: 1 });
      expect(heading.textContent?.trim()).toBe(title);
      const art = container.querySelector(`svg[data-tool="${tool}"]`);
      expect(art, `Expected DeskArt for ${tool}`).not.toBeNull();
      unmount();
    }
  });

  it('late items do not wait: first 12 thumbnails settle 0-330ms, items 13-100 have no animation', () => {
    const pages: PageItem[] = Array.from({ length: 100 }, (_, i) => ({
      id: `p-${i + 1}`,
      originalIndex: i,
      pageNumber: i + 1,
      selected: true,
    }));

    const { container } = render(
      <ThumbnailGrid
        pages={pages}
        onToggleSelect={vi.fn()}
        onReorder={vi.fn()}
      />,
    );

    const cards = container.querySelectorAll<HTMLElement>('.page-card');
    expect(cards.length).toBe(100);

    for (let i = 0; i < 12; i++) {
      expect(cards[i].classList.contains('is-settling')).toBe(true);
      expect(cards[i].style.animationDelay).toBe(`${i * 30}ms`);
    }

    for (let i = 12; i < 100; i++) {
      expect(cards[i].classList.contains('is-settling')).toBe(false);
      expect(cards[i].style.animationDelay).toBe('');
    }
  });

  it('reordering does not replay the settling animation on existing files', () => {
    const initial: FileListItem[] = [
      { id: 'f-1', name: 'first.pdf', size: 1024, pageCount: 2, status: 'ready' },
      { id: 'f-2', name: 'second.pdf', size: 2048, pageCount: 3, status: 'ready' },
    ];

    const Wrapper: React.FC = () => {
      const [files, setFiles] = useState<FileListItem[]>(initial);
      return (
        <OrderedFileList
          files={files}
          onReorder={setFiles}
          onRemove={(id) => setFiles((prev) => prev.filter((f) => f.id !== id))}
        />
      );
    };

    const { container } = render(<Wrapper />);
    const beforeItems = container.querySelectorAll<HTMLElement>('.file-item');
    expect(beforeItems[0].classList.contains('is-settling')).toBe(true);
    expect(beforeItems[1].classList.contains('is-settling')).toBe(true);

    // Move second.pdf up to position 0
    fireEvent.click(screen.getByRole('button', { name: 'Move second.pdf up' }));

    const afterItems = container.querySelectorAll<HTMLElement>('.file-item');
    expect(afterItems[0].textContent).toContain('second.pdf');
    expect(afterItems[1].textContent).toContain('first.pdf');
    expect(afterItems[0].classList.contains('is-settling')).toBe(false);
    expect(afterItems[1].classList.contains('is-settling')).toBe(false);
  });
});
