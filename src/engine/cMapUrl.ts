/**
 * Where pdf.js finds the predefined character maps that some Chinese,
 * Japanese, and Korean PDFs name instead of embedding.
 *
 * The files ship with the site (see `pdfCMaps` in `vite.config.ts`) and pdf.js
 * fetches a single one only when a document calls for it. Absolute, because a
 * relative URL would be resolved differently by different callers.
 */
export default new URL(`${import.meta.env.BASE_URL}cmaps/`, document.baseURI).href;
