import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const THEME_PATH = join(ROOT, 'src', 'styles', 'theme.css');
const SRC_DIR = join(ROOT, 'src');
const COMPONENTS_DIR = join(ROOT, 'src', 'components');

function walk(dir: string, ext: RegExp): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      results.push(...walk(full, ext));
    } else if (ext.test(entry)) {
      results.push(full);
    }
  }
  return results;
}

function parseTokens(css: string): Map<string, string> {
  const tokens = new Map<string, string>();
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(css)) !== null) {
    tokens.set(match[1], match[2].trim());
  }
  return tokens;
}

function parseHexRgb(value: string): [number, number, number] {
  const clean = value.trim().replace(/^#/, '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  throw new Error(`Expected solid hex colour, got "${value}"`);
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const linear = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(parseHexRgb(hexA));
  const l2 = relativeLuminance(parseHexRgb(hexB));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

const ALLOWED_COLOURS_BY_FILE: Record<string, Set<string>> = {
  'src/components/workspaces/IdPhotoBackground.tsx': new Set(['#ffffff', '#e6e6e6', '#4a90d9']),
  'src/components/workspaces/IdPhotoWorkspace.tsx': new Set(['#dbeafe']),
};

describe('Light theme tokens and component hygiene', () => {
  it('has no colour values in components', () => {
    const files = walk(COMPONENTS_DIR, /\.tsx$/);
    const violations: string[] = [];
    const hexRe = /(?<![\w/-])#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;
    const fnRe = /\b(?:rgba?|hsla?)\s*\(/gi;

    for (const file of files) {
      const rel = relative(ROOT, file).replace(/\\/g, '/');
      const allowed = ALLOWED_COLOURS_BY_FILE[rel] ?? new Set<string>();
      const content = readFileSync(file, 'utf8');

      for (const match of content.matchAll(hexRe)) {
        const value = match[0].toLowerCase();
        if (!allowed.has(value)) {
          violations.push(`${rel}: ${match[0]}`);
        }
      }
      for (const match of content.matchAll(fnRe)) {
        violations.push(`${rel}: ${match[0]}`);
      }
    }

    expect(violations).toEqual([]);
  });

  it('keeps text readable', () => {
    const tokens = parseTokens(readFileSync(THEME_PATH, 'utf8'));
    const fgTokens = [
      '--text-primary',
      '--text-secondary',
      '--text-muted',
      '--text-dim',
      '--accent-primary',
      '--accent-cyan',
      '--accent-emerald',
      '--accent-amber',
      '--accent-rose',
    ];
    const bgTokens = [
      '--bg-primary',
      '--bg-card',
      '--surface-sunken',
      '--accent-primary-light',
      '--accent-cyan-light',
      '--accent-emerald-light',
      '--accent-amber-light',
      '--accent-rose-light',
    ];

    for (const fg of fgTokens) {
      const fgVal = tokens.get(fg);
      expect(fgVal, `Missing token ${fg}`).toBeDefined();
      for (const bg of bgTokens) {
        const bgVal = tokens.get(bg);
        expect(bgVal, `Missing token ${bg}`).toBeDefined();
        const ratio = contrastRatio(fgVal!, bgVal!);
        expect(ratio, `${fg} (${fgVal}) on ${bg} (${bgVal}) contrast ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
      }
    }

    const onAccent = tokens.get('--on-accent');
    expect(onAccent, 'Missing --on-accent').toBeDefined();
    for (const accentBg of ['--accent-primary', '--accent-primary-hover']) {
      const bgVal = tokens.get(accentBg);
      expect(bgVal, `Missing token ${accentBg}`).toBeDefined();
      const ratio = contrastRatio(onAccent!, bgVal!);
      expect(ratio, `--on-accent on ${accentBg} contrast ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps input borders visible', () => {
    const tokens = parseTokens(readFileSync(THEME_PATH, 'utf8'));
    const borderStrong = tokens.get('--border-strong');
    expect(borderStrong, 'Missing --border-strong').toBeDefined();

    for (const bg of ['--bg-primary', '--surface-field']) {
      const bgVal = tokens.get(bg);
      expect(bgVal, `Missing token ${bg}`).toBeDefined();
      const ratio = contrastRatio(borderStrong!, bgVal!);
      expect(ratio, `--border-strong on ${bg} contrast ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(3);
    }
  });

  it('uses only defined tokens', () => {
    const themeTokens = parseTokens(readFileSync(THEME_PATH, 'utf8'));
    const files = walk(SRC_DIR, /\.(?:ts|tsx|css)$/);
    const varUseRe = /var\(\s*(--[a-z0-9-]+)\s*(?:,[^)]+)?\)/gi;
    const varDefRe = /(--[a-z0-9-]+)\s*:/gi;
    const undefinedUses: string[] = [];

    for (const file of files) {
      const rel = relative(ROOT, file).replace(/\\/g, '/');
      if (rel.startsWith('src/test/')) continue;
      const content = readFileSync(file, 'utf8');
      const localDefs = new Set<string>();
      for (const m of content.matchAll(varDefRe)) {
        localDefs.add(m[1]);
      }
      for (const m of content.matchAll(varUseRe)) {
        const name = m[1];
        if (!themeTokens.has(name) && !localDefs.has(name)) {
          undefinedUses.push(`${rel}: ${name}`);
        }
      }
    }

    expect(undefinedUses).toEqual([]);
  });
});
