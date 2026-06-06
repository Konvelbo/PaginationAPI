'use strict';

const { FORMATS, SUPPORTED_UNITS, resolveFormat } = require('./formats');

/**
 * Validates the full input payload for the pagination algorithm.
 *
 * Two modes are supported for specifying the page height:
 *
 *   MODE A — Direct value (backward-compatible):
 *     config.pageContentHeight: <number>
 *
 *   MODE B — Format preset (new):
 *     config.format: "A4" | "A3" | "LETTER" | "LEGAL"
 *     config.unit:   "mm" | "pt" | "px"   (default: "px")
 *     config.margins: {                    (all optional, override defaults)
 *       marginTop, marginBottom, headerHeight, footerHeight
 *     }
 *
 * In Mode B, pageContentHeight is computed automatically by resolveFormat()
 * and injected into config before the algorithm runs.
 *
 * @param {Object} input
 * @throws {Error} On any invalid input.
 * @returns {{ resolvedConfig: Object }} config enriched with pageContentHeight and suitePageContentHeight
 */
function validateInput(input) {
  // ── 1. Top-level structure ───────────────────────────────────────────────
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('INVALID_PAYLOAD: Le corps de la requête doit être un objet JSON.');
  }

  const { config, elements } = input;

  if (!config || typeof config !== 'object') {
    throw new Error('INVALID_CONFIG: La propriété "config" est manquante ou invalide.');
  }

  // ── 2. Resolve pageContentHeight (Mode A or Mode B) ─────────────────────
  let pageContentHeight;
  let suitePageContentHeight;
  let formatMeta = null;

  const hasDirectHeight = config.pageContentHeight !== undefined && config.pageContentHeight !== null;
  const hasFormat       = config.format !== undefined && config.format !== null;

  if (hasDirectHeight && hasFormat) {
    throw new Error(
      'INVALID_CONFIG: Utilisez soit "config.pageContentHeight" (valeur directe), ' +
      'soit "config.format" (preset A4, LETTER…), pas les deux en même temps.'
    );
  }

  if (!hasDirectHeight && !hasFormat) {
    throw new Error(
      'INVALID_CONFIG: Vous devez fournir soit "config.pageContentHeight" (valeur directe), ' +
      `soit "config.format" (valeurs disponibles : ${Object.keys(FORMATS).join(', ')}).`
    );
  }

  if (hasFormat) {
    // ── Mode B : format preset ──────────────────────────────────────────
    const unit = config.unit || 'px'; // default unit: pixels
    const margins = config.margins || {};

    // resolveFormat() throws INVALID_FORMAT / INVALID_UNIT / INVALID_MARGIN
    const resolved = resolveFormat(config.format, unit, margins);
    pageContentHeight = resolved.pageContentHeight;
    suitePageContentHeight = resolved.suitePageContentHeight;
    formatMeta = resolved.meta;

  } else {
    // ── Mode A : direct value ───────────────────────────────────────────
    if (
      typeof config.pageContentHeight !== 'number' ||
      !isFinite(config.pageContentHeight) ||
      config.pageContentHeight <= 0
    ) {
      throw new Error(
        'INVALID_CONFIG: "config.pageContentHeight" doit être un nombre positif fini. ' +
        `Valeur reçue : ${JSON.stringify(config.pageContentHeight)}`
      );
    }
    pageContentHeight = config.pageContentHeight;

    if (config.suitePageContentHeight !== undefined && config.suitePageContentHeight !== null) {
      if (
        typeof config.suitePageContentHeight !== 'number' ||
        !isFinite(config.suitePageContentHeight) ||
        config.suitePageContentHeight <= 0
      ) {
        throw new Error(
          'INVALID_CONFIG: "config.suitePageContentHeight" doit être un nombre positif fini. ' +
          `Valeur reçue : ${JSON.stringify(config.suitePageContentHeight)}`
        );
      }
      suitePageContentHeight = config.suitePageContentHeight;
    } else {
      suitePageContentHeight = pageContentHeight;
    }
  }

  // ── 3. totalsBlockHeight (optional) ────────────────────────────────────
  // This value represents the fixed height (in the same unit as calculatedHeight)
  // of the financial totals block rendered on the last page by the frontend.
  // If provided, the paginator will ensure the last page has enough remaining
  // space to hold it — otherwise an extra blank page is appended.
  // Default is 150 if not specified by the frontend.
  let totalsBlockHeight = 150;
  if (config.totalsBlockHeight !== undefined && config.totalsBlockHeight !== null) {
    if (
      typeof config.totalsBlockHeight !== 'number' ||
      !isFinite(config.totalsBlockHeight) ||
      config.totalsBlockHeight < 0
    ) {
      throw new Error(
        'INVALID_CONFIG: "config.totalsBlockHeight" doit être un nombre positif fini (>= 0). ' +
        `Valeur reçue : ${JSON.stringify(config.totalsBlockHeight)}`
      );
    }
    totalsBlockHeight = config.totalsBlockHeight;
  }

  // ── 4. elements array ────────────────────────────────────────────────────
  if (!Array.isArray(elements)) {
    throw new Error('INVALID_ELEMENTS: La propriété "elements" doit être un tableau.');
  }

  if (elements.length === 0) {
    throw new Error('INVALID_ELEMENTS: Le tableau "elements" ne peut pas être vide.');
  }

  // ── 4. Per-element validation ────────────────────────────────────────────
  elements.forEach((element, index) => {
    const prefix = `INVALID_ELEMENT[${index}]`;

    if (!element || typeof element !== 'object' || Array.isArray(element)) {
      throw new Error(`${prefix}: Chaque élément doit être un objet. Reçu : ${JSON.stringify(element)}`);
    }

    if (element.id === undefined || element.id === null) {
      throw new Error(`${prefix}: La propriété "id" est obligatoire.`);
    }

    if (!Object.prototype.hasOwnProperty.call(element, 'calculatedHeight')) {
      throw new Error(
        `${prefix} (id=${element.id}): La propriété "calculatedHeight" est manquante.`
      );
    }

    if (
      typeof element.calculatedHeight !== 'number' ||
      !isFinite(element.calculatedHeight) ||
      element.calculatedHeight <= 0
    ) {
      throw new Error(
        `${prefix} (id=${element.id}): "calculatedHeight" doit être un nombre positif fini. ` +
        `Valeur reçue : ${JSON.stringify(element.calculatedHeight)}`
      );
    }

    if (element.data === undefined || element.data === null) {
      throw new Error(
        `${prefix} (id=${element.id}): La propriété "data" est obligatoire.`
      );
    }

    // ── 5. Giant-element check ─────────────────────────────────────────
    const maxAvailableHeight = Math.max(pageContentHeight, suitePageContentHeight);
    if (element.calculatedHeight > maxAvailableHeight) {
      throw new Error(
        `OVERSIZED_ELEMENT: L'élément à l'index ${index} (id=${element.id}) a une hauteur ` +
        `de ${element.calculatedHeight} ${hasFormat ? (config.unit || 'px') : 'unités'}, ` +
        `ce qui dépasse la hauteur de page disponible ` +
        `(${maxAvailableHeight} ${hasFormat ? (config.unit || 'px') : 'unités'}). ` +
        `Cet élément ne peut tenir sur aucune page.`
      );
    }
  });

  // Return enriched config so paginator can use the resolved values
  return { pageContentHeight, suitePageContentHeight, formatMeta, totalsBlockHeight };
}

module.exports = { validateInput };
