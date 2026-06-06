'use strict';

/**
 * Predefined page format constants.
 *
 * All dimensions follow the PDF/print standard:
 *   - mm  : millimeters (physical measure)
 *   - pt  : PostScript points (1pt = 1/72 inch) — PDF native unit
 *   - px  : pixels at 96 DPI (1in = 96px ; 1mm = 96/25.4 ≈ 3.7795px)
 *
 * Formula: px = mm * 96 / 25.4
 *
 * DEFAULT MARGINS represent a typical invoice/quote layout:
 *   - marginTop    : blank space above the content area (below the header)
 *   - marginBottom : blank space below the content area (above the footer)
 *   - headerHeight : fixed block at the top (logo, company info, client block,
 *                    invoice title + number, date…)
 *   - footerHeight : fixed block at the bottom (page number, legal notices,
 *                    bank details…)
 *
 * pageContentHeight = pageHeight - marginTop - marginBottom
 *                                - headerHeight - footerHeight
 */
const FORMATS = {
  // ── ISO A4 — 210 × 297 mm ─────────────────────────────────────────────
  A4: {
    label: 'ISO A4',
    width:  { mm: 210,  pt: 595.28, px: 794  },
    height: { mm: 297,  pt: 841.89, px: 1123 },
    /** Default margins for a standard invoice layout (all values in mm). */
    defaultMargins: {
      marginTop:    10,   // blank gap between header bottom and first element
      marginBottom: 10,   // blank gap between last element and footer top
      headerHeight: 55,   // logo + company + client block + invoice title
      footerHeight: 20,   // page counter + legal line
    },
  },

  // ── ISO A3 — 297 × 420 mm ─────────────────────────────────────────────
  A3: {
    label: 'ISO A3',
    width:  { mm: 297,  pt: 841.89, px: 1123 },
    height: { mm: 420,  pt: 1190.55, px: 1587 },
    defaultMargins: {
      marginTop:    10,
      marginBottom: 10,
      headerHeight: 55,
      footerHeight: 20,
    },
  },

  // ── US Letter — 216 × 279 mm ──────────────────────────────────────────
  LETTER: {
    label: 'US Letter',
    width:  { mm: 215.9, pt: 612,  px: 816  },
    height: { mm: 279.4, pt: 792,  px: 1056 },
    defaultMargins: {
      marginTop:    10,
      marginBottom: 10,
      headerHeight: 55,
      footerHeight: 20,
    },
  },

  // ── US Legal — 216 × 356 mm ───────────────────────────────────────────
  LEGAL: {
    label: 'US Legal',
    width:  { mm: 215.9, pt: 612,  px: 816  },
    height: { mm: 355.6, pt: 1008, px: 1344 },
    defaultMargins: {
      marginTop:    10,
      marginBottom: 10,
      headerHeight: 55,
      footerHeight: 20,
    },
  },
};

/**
 * Supported unit identifiers for pageContentHeight resolution.
 * @type {string[]}
 */
const SUPPORTED_UNITS = ['mm', 'pt', 'px'];

function convertMmTo(val, unit) {
  if (unit === 'mm') return val;
  if (unit === 'pt') return val * 72 / 25.4;
  if (unit === 'px') return val * 96 / 25.4;
  return val;
}

/**
 * Resolves the effective pageContentHeight (in the chosen unit) from a
 * format + margins configuration.
 *
 * @param {string} format   - One of the FORMATS keys (e.g. "A4").
 * @param {string} unit     - Target unit: "mm" | "pt" | "px".
 * @param {Object} [margins] - Override any of the default margins (values must be in the target `unit`).
 *   @param {number} [margins.marginTop]
 *   @param {number} [margins.marginBottom]
 *   @param {number} [margins.headerHeight]
 *   @param {number} [margins.headerSuiteHeight]
 *   @param {number} [margins.footerHeight]
 * @returns {{ pageContentHeight: number, suitePageContentHeight: number, meta: Object }}
 * @throws {Error} If format or unit is invalid.
 */
function resolveFormat(format, unit, margins = {}) {
  const formatKey = String(format).toUpperCase();

  if (!FORMATS[formatKey]) {
    throw new Error(
      `INVALID_FORMAT: Le format "${format}" n'est pas supporté. ` +
      `Formats disponibles : ${Object.keys(FORMATS).join(', ')}.`
    );
  }

  if (!SUPPORTED_UNITS.includes(unit)) {
    throw new Error(
      `INVALID_UNIT: L'unité "${unit}" n'est pas supportée. ` +
      `Unités disponibles : ${SUPPORTED_UNITS.join(', ')}.`
    );
  }

  const fmt = FORMATS[formatKey];
  const defMm = fmt.defaultMargins;

  // Convert default margins from mm to the target unit
  const def = {
    marginTop: convertMmTo(defMm.marginTop, unit),
    marginBottom: convertMmTo(defMm.marginBottom, unit),
    headerHeight: convertMmTo(defMm.headerHeight, unit),
    footerHeight: convertMmTo(defMm.footerHeight, unit),
  };

  // Merge default margins with caller overrides (values are in the target unit)
  const marginTop    = margins.marginTop    ?? def.marginTop;
  const marginBottom = margins.marginBottom ?? def.marginBottom;
  const headerHeight = margins.headerHeight ?? def.headerHeight;
  const headerSuiteHeight = margins.headerSuiteHeight ?? headerHeight; // Fallback to headerHeight if not provided
  const footerHeight = margins.footerHeight ?? def.footerHeight;

  // Validate merged margins
  [
    ['marginTop',    marginTop],
    ['marginBottom', marginBottom],
    ['headerHeight', headerHeight],
    ['headerSuiteHeight', headerSuiteHeight],
    ['footerHeight', footerHeight],
  ].forEach(([name, val]) => {
    if (typeof val !== 'number' || !isFinite(val) || val < 0) {
      throw new Error(
        `INVALID_MARGIN: "config.margins.${name}" doit être un nombre ≥ 0. ` +
        `Valeur reçue : ${JSON.stringify(val)}`
      );
    }
  });

  // Total consumed height in the target unit (Page 1 vs Page Suite)
  const consumedFirst = marginTop + marginBottom + headerHeight + footerHeight;
  const consumedSuite = marginTop + marginBottom + headerSuiteHeight + footerHeight;
  
  // Note: we use the exact calculation for pageHeight instead of the rounded constants 
  // to avoid rounding errors when subtracting margins.
  const pageHeightExact = convertMmTo(fmt.height.mm, unit);

  if (consumedFirst >= pageHeightExact || consumedSuite >= pageHeightExact) {
    throw new Error(
      `INVALID_MARGIN: La somme des marges est supérieure ou ` +
      `égale à la hauteur de la page (${Math.round(pageHeightExact*100)/100}${unit}). Il ne reste aucun espace pour le contenu.`
    );
  }

  // Content height in target unit
  const pageContentHeight = Math.round((pageHeightExact - consumedFirst) * 100) / 100;
  const suitePageContentHeight = Math.round((pageHeightExact - consumedSuite) * 100) / 100;

  return {
    pageContentHeight,
    suitePageContentHeight,
    meta: {
      format: formatKey,
      label: fmt.label,
      unit,
      pageSize: {
        width:  fmt.width[unit],
        height: fmt.height[unit],
      },
      margins: { 
        marginTop: Math.round(marginTop * 100) / 100, 
        marginBottom: Math.round(marginBottom * 100) / 100, 
        headerHeight: Math.round(headerHeight * 100) / 100, 
        headerSuiteHeight: Math.round(headerSuiteHeight * 100) / 100,
        footerHeight: Math.round(footerHeight * 100) / 100 
      },
      consumedHeight: Math.round(consumedFirst * 100) / 100,
      consumedSuiteHeight: Math.round(consumedSuite * 100) / 100,
      pageContentHeight,
      suitePageContentHeight,
    },
  };
}

module.exports = { FORMATS, SUPPORTED_UNITS, resolveFormat };
