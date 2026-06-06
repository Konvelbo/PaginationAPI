'use strict';

const { validateInput } = require('./validator');

/**
 * Deterministic PDF pagination algorithm.
 *
 * Splits a flat array of elements into logical pages based on each element's
 * pre-calculated height and the available page content height.
 *
 * No page-break logic is delegated to the PDF renderer — this function is the
 * single source of truth for layout.
 *
 * @param {Object} input
 * @param {Object} input.config
 * @param {number} input.config.pageContentHeight  - Usable height per page (same unit as calculatedHeight).
 * @param {number} [input.config.totalsBlockHeight] - Optional. Fixed height of the financial totals block.
 *   If the last page doesn't have enough remainingHeight to display it, a blank
 *   extra page is appended with isLastPage:true to host the totals block.
 * @param {Array}  input.elements                  - Ordered array of elements to paginate.
 * @returns {PaginationResult}
 *
 * @typedef {Object} PageObject
 * @property {number}  pageNumber      - 1-based page index.
 * @property {Array}   elements        - Elements assigned to this page (empty [] on the overflow totals page).
 * @property {number}  remainingHeight - Unused space at the bottom of the page.
 * @property {boolean} isLastPage      - true only for the final page (totals block must be drawn here).
 * @property {boolean} isSuite         - true for all pages except the first one.
 *
 * @typedef {Object} PaginationResult
 * @property {number}      totalPages - Total number of pages produced.
 * @property {PageObject[]} pages     - Array of page objects.
 */
function paginate(input) {
  // ── Validation (throws on any invalid input) ─────────────────────────────
  // validateInput returns the resolved pageContentHeight, suitePageContentHeight, formatMeta and totalsBlockHeight
  const { pageContentHeight, suitePageContentHeight, formatMeta, totalsBlockHeight } = validateInput(input);

  const { elements } = input;

  // ── State accumulator ────────────────────────────────────────────────────
  /** @type {PageObject[]} */
  const pages = [];

  /** @type {Array} Elements collected for the page being built. */
  let currentPageElements = [];

  /** @type {number} Running total of heights on the current page. */
  let currentY = 0;

  /** @type {number} 1-based page counter. */
  let pageCounter = 1;

  // ── Main iteration loop ──────────────────────────────────────────────────
  for (const element of elements) {
    const availableHeight = pageCounter === 1 ? pageContentHeight : suitePageContentHeight;
    const willOverflow = (currentY + element.calculatedHeight) > availableHeight;

    if (willOverflow) {
      // ── Scenario A: overflow → flush current page, start a new one ───────
      pages.push({
        pageNumber: pageCounter,
        elements: currentPageElements,
        remainingHeight: availableHeight - currentY,
        isLastPage: false,
        isSuite: pageCounter > 1,
      });

      // Reset accumulator
      pageCounter += 1;
      currentPageElements = [element];        // current element seeds new page
      currentY = element.calculatedHeight;

    } else {
      // ── Scenario B: element fits → accumulate ────────────────────────────
      currentPageElements.push(element);
      currentY += element.calculatedHeight;
    }
  }

  // ── Loop closure: flush the last (possibly only) page ────────────────────
  if (currentPageElements.length > 0) {
    const availableHeight = pageCounter === 1 ? pageContentHeight : suitePageContentHeight;
    const lastPageRemaining = availableHeight - currentY;

    // ── Totals block overflow check ──────────────────────────────────────────
    // If config.totalsBlockHeight was provided, we must verify that the last
    // page has enough remaining space to display the financial totals block.
    //
    //   Case A — Space is sufficient (or totalsBlockHeight is 0/not set):
    //     → Close the last page normally with isLastPage: true.
    //
    //   Case B — Space is insufficient:
    //     → Close the current page as a regular content page (isLastPage: false).
    //     → Append a new BLANK page (elements: []) dedicated exclusively to the
    //       totals block, with isLastPage: true and remainingHeight: suitePageContentHeight
    //       (the whole page is available for the frontend to draw the totals).
    // ─────────────────────────────────────────────────────────────────────────

    if (totalsBlockHeight > 0 && lastPageRemaining < totalsBlockHeight) {
      // Case B: not enough room — flush content page, create a blank totals page
      pages.push({
        pageNumber: pageCounter,
        elements: currentPageElements,
        remainingHeight: lastPageRemaining,
        isLastPage: false,
        isSuite: pageCounter > 1,
      });

      pageCounter += 1;

      // Blank page: the renderer will fill it entirely with the totals block
      // Because it is an extra page, it is inherently a "suite" page.
      pages.push({
        pageNumber: pageCounter,
        elements: [],
        remainingHeight: suitePageContentHeight,
        isLastPage: true,
        isSuite: true,
      });

    } else {
      // Case A: enough room (or no totalsBlockHeight specified)
      pages.push({
        pageNumber: pageCounter,
        elements: currentPageElements,
        remainingHeight: lastPageRemaining,
        isLastPage: true,
        isSuite: pageCounter > 1,
      });
    }
  }

  // Ensure every non-last page has isLastPage explicitly false
  // (already set above, but defensive explicit pass for clarity)
  for (let i = 0; i < pages.length - 1; i++) {
    pages[i].isLastPage = false;
  }

  // ── Return strict output structure ───────────────────────────────────────
  const output = {
    totalPages: pages.length,
    pages,
  };

  if (formatMeta) {
    output.formatMeta = formatMeta;
  }

  return output;
}

module.exports = { paginate };
