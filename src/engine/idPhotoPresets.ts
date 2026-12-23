export type BackgroundPolicy = 'banned' | 'check-first' | 'free';
export type RequiredBackground = 'white' | 'light' | 'any';
export type SizeMm = { width: number; height: number };
export type RuleSource = { label: string; url: string };
export type IdPhotoPreset = {
  id: 'taiwan-passport' | 'taiwan-id-card' | 'vietnam-passport' | 'europe-35x45' | 'general';
  label: string;
  size: SizeMm;
  /** Only `general` lets the person change the size, from 10 to 200 mm. */
  sizeEditable: boolean;
  headMm: { min: number; max: number };
  chinFromTopMm: number;
  background: { policy: BackgroundPolicy; required: RequiredBackground };
  minPixels?: { width: number; height: number };
  minDpi?: number;
  maxBytes?: number;
  notes: string[];
  sources: RuleSource[];
  checkedOn: string;
};

const checkedOn = '2026-12-24';
const standard = {
  size: { width: 35, height: 45 }, sizeEditable: false,
  headMm: { min: 32, max: 36 }, chinFromTopMm: 38.5, checkedOn,
};
const taiwan = {
  ...standard,
  background: { policy: 'banned', required: 'white' } as const,
  minPixels: { width: 413, height: 531 }, maxBytes: 5_000_000,
};
const noEdits = 'Software, app and AI edits, composites and mirrored photos are banned. Even cropping in an app may be questioned.';
const proportions = 'https://www.exteriores.gob.es/Consulados/chicago/en/ServiciosConsulares/Documents/foto.pdf';

export const ID_PHOTO_PRESETS: readonly IdPhotoPreset[] = [
  {
    ...taiwan, id: 'taiwan-passport', label: 'Taiwan passport',
    notes: [noEdits, 'Use a photo less than 6 months old. Keep the camera at least 1.2 m from your face. Avoid close selfies.',
      'File limits come from a search summary of the passport office rules.'],
    sources: [{ label: 'Bureau of Consular Affairs', url: 'https://www.boca.gov.tw/cp-16-4123-c2932-1.html' }],
  },
  {
    ...taiwan, id: 'taiwan-id-card', label: 'Taiwan ID card',
    notes: [noEdits, 'Use a photo less than 2 years old.'],
    sources: [{ label: 'Department of Household Registration', url: 'https://www.ris.gov.tw/documents/html/5/3/187.html' }],
  },
  {
    id: 'vietnam-passport', label: 'Vietnam passport', checkedOn,
    size: { width: 40, height: 60 }, sizeEditable: false,
    headMm: { min: 42, max: 48 }, chinFromTopMm: 48.5,
    background: { policy: 'check-first', required: 'white' }, minDpi: 300, maxBytes: 3_999_999,
    notes: ['The official site was unavailable. These guidelines come from a 2023 news article.',
      'The head range estimates the article’s 75% face height. Place the eyes two fifths of the way down.'],
    sources: [{ label: 'The World and Vietnam Report', url: 'https://baoquocte.vn/huong-dan-cach-chup-anh-de-lam-ho-chieu-pho-thong-online-231375.html' }],
  },
  {
    ...standard, id: 'europe-35x45', label: 'Europe, 35 x 45',
    background: { policy: 'check-first', required: 'light' },
    notes: ['Check your country’s rules. Use a plain, light background.',
      'Germany accepts passport and ID photos only from certified providers or its own terminals.'],
    sources: [
      { label: 'Head height', url: proportions },
      { label: 'Size and background', url: 'https://mos.cudzoziemcy.gov.pl/media/dahpu5z1/fotografie-wymagania-en.pdf' },
      { label: 'Germany', url: 'https://stadt.muenchen.de/en-old/info/digital-passport-photos.html' },
    ],
  },
  {
    ...standard, id: 'general', label: 'General photo', sizeEditable: true,
    background: { policy: 'free', required: 'any' },
    notes: ['Choose dimensions from 10 to 200 mm. The head outline is a guide only.'],
    sources: [{ label: 'Default head proportions', url: proportions }],
  },
];

export const CANADA_PASSPORT = {
  label: 'Canada passport', checkedOn,
  notes: ['A commercial photographer must take the photo. No alterations are allowed, so this tool cannot prepare it.'],
  sources: [{ label: 'Government of Canada', url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/canadian-passports/photos.html' }],
};
