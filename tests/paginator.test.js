'use strict';

const request = require('supertest');
const app = require('../main');
const { paginate } = require('../src/paginator');

// ────────────────────────────────────────────────────────────────────────────
// Helper factory
// ────────────────────────────────────────────────────────────────────────────
/**
 * Build a simple element object.
 * @param {string|number} id
 * @param {number} calculatedHeight
 * @param {Object} [data]
 */
function makeElement(id, calculatedHeight, data = { label: `Item ${id}` }) {
  return { id, calculatedHeight, data };
}

/** Build a standard valid payload. */
function validPayload(pageContentHeight, elements) {
  return { config: { pageContentHeight, totalsBlockHeight: 0 }, elements };
}

// ════════════════════════════════════════════════════════════════════════════
// UNIT TESTS — paginate() function
// ════════════════════════════════════════════════════════════════════════════
describe('paginate() — algorithme core', () => {

  // ── Happy path ─────────────────────────────────────────────────────────
  describe('Cas nominaux', () => {

    test('Cas minimal : un seul élément → une seule page isLastPage:true', () => {
      const result = paginate(validPayload(1000, [
        makeElement('A', 200),
      ]));

      expect(result.totalPages).toBe(1);
      expect(result.pages).toHaveLength(1);
      expect(result.pages[0].pageNumber).toBe(1);
      expect(result.pages[0].isLastPage).toBe(true);
      expect(result.pages[0].elements).toHaveLength(1);
      expect(result.pages[0].remainingHeight).toBe(800);
    });

    test('Trois éléments qui tiennent tous sur une page', () => {
      const result = paginate(validPayload(1000, [
        makeElement(1, 200),
        makeElement(2, 300),
        makeElement(3, 400),
      ]));

      expect(result.totalPages).toBe(1);
      expect(result.pages[0].elements).toHaveLength(3);
      expect(result.pages[0].remainingHeight).toBe(100);
      expect(result.pages[0].isLastPage).toBe(true);
    });

    test('Exactement à la limite : remainingHeight === 0', () => {
      const result = paginate(validPayload(900, [
        makeElement(1, 300),
        makeElement(2, 300),
        makeElement(3, 300),
      ]));

      expect(result.totalPages).toBe(1);
      expect(result.pages[0].remainingHeight).toBe(0);
      expect(result.pages[0].isLastPage).toBe(true);
    });

    test('Débordement simple : 2 pages créées', () => {
      const result = paginate(validPayload(500, [
        makeElement(1, 300),
        makeElement(2, 300),   // 300+300=600 > 500 → nouvelle page
        makeElement(3, 100),
      ]));

      expect(result.totalPages).toBe(2);

      const p1 = result.pages[0];
      expect(p1.pageNumber).toBe(1);
      expect(p1.elements).toHaveLength(1);
      expect(p1.elements[0].id).toBe(1);
      expect(p1.remainingHeight).toBe(200);
      expect(p1.isLastPage).toBe(false);

      const p2 = result.pages[1];
      expect(p2.pageNumber).toBe(2);
      expect(p2.elements).toHaveLength(2);
      expect(p2.remainingHeight).toBe(100);
      expect(p2.isLastPage).toBe(true);
    });

    test('Trois pages créées avec des tailles variées', () => {
      const result = paginate(validPayload(400, [
        makeElement(1, 200),
        makeElement(2, 250),  // 200+250=450 > 400 → page 2
        makeElement(3, 150),
        makeElement(4, 300),  // 250+150=400, 400+300=700 > 400 → page 3
        makeElement(5, 100),
      ]));

      expect(result.totalPages).toBe(3);
      expect(result.pages[0].elements.map(e => e.id)).toEqual([1]);
      expect(result.pages[1].elements.map(e => e.id)).toEqual([2, 3]);
      expect(result.pages[2].elements.map(e => e.id)).toEqual([4, 5]);
      expect(result.pages[2].isLastPage).toBe(true);
      expect(result.pages[0].isLastPage).toBe(false);
      expect(result.pages[1].isLastPage).toBe(false);
    });

    test('isLastPage est true UNIQUEMENT pour la dernière page', () => {
      const result = paginate(validPayload(200, [
        makeElement(1, 200),
        makeElement(2, 200),
        makeElement(3, 200),
        makeElement(4, 200),
        makeElement(5, 200),
      ]));

      expect(result.totalPages).toBe(5);
      result.pages.slice(0, -1).forEach(p => expect(p.isLastPage).toBe(false));
      expect(result.pages.at(-1).isLastPage).toBe(true);
    });

    test('data du payload métier est transmis sans altération', () => {
      const originalData = { designation: 'Prestation A', qty: 3, unitPrice: 150.50, tax: '20%' };
      const result = paginate(validPayload(1000, [
        { id: 'row-1', calculatedHeight: 80, data: originalData },
      ]));

      expect(result.pages[0].elements[0].data).toEqual(originalData);
      expect(result.pages[0].elements[0].data).toBe(originalData); // même référence
    });

    test('Large payload : 100 éléments de 50px dans une page de 500px → 10 pages', () => {
      const elements = Array.from({ length: 100 }, (_, i) => makeElement(i + 1, 50));
      const result = paginate(validPayload(500, elements));

      expect(result.totalPages).toBe(10);
      result.pages.forEach((p, idx) => {
        expect(p.elements).toHaveLength(10);
        expect(p.remainingHeight).toBe(0);
        expect(p.isLastPage).toBe(idx === 9);
      });
    });
  });

  // ── Mode B (Format presets) ──────────────────────────────────────────
  describe('Mode B (Format presets)', () => {
    test('Format A4 en px avec marges par défaut', () => {
      // pageHeightMm: 297. Margins: 10+10+55+20 = 95. contentHeightMm: 202.
      // 202mm = 202 * 96 / 25.4 = 763.464...px
      const payload = {
        config: { format: 'A4', unit: 'px' },
        elements: [makeElement(1, 400), makeElement(2, 400)]
      };
      const result = paginate(payload);
      
      expect(result.totalPages).toBe(2);
      expect(result.formatMeta.pageContentHeight).toBeCloseTo(763.46, 1);
    });

    test('Format LETTER en mm avec marges personnalisées', () => {
      const payload = {
        config: { 
          format: 'LETTER', 
          unit: 'mm',
          margins: { marginTop: 0, marginBottom: 0, headerHeight: 0, footerHeight: 0 }
        },
        elements: [makeElement(1, 100)]
      };
      const result = paginate(payload);
      
      // Letter height is 279.4mm. With 0 margins, content height is 279.4mm.
      expect(result.formatMeta.pageContentHeight).toBeCloseTo(279.4, 1);
    });
    
    test('Erreur si format invalide', () => {
      const payload = {
        config: { format: 'UNKNOWN' },
        elements: [makeElement(1, 100)]
      };
      expect(() => paginate(payload)).toThrow(/INVALID_FORMAT/);
    });
    
    test('Erreur si pageContentHeight et format sont fournis', () => {
      const payload = {
        config: { pageContentHeight: 1000, format: 'A4' },
        elements: [makeElement(1, 100)]
      };
      expect(() => paginate(payload)).toThrow(/INVALID_CONFIG/);
    });

    // ── Nouveaux tests pour isSuite et headerSuiteHeight ──
    test('Utilise headerSuiteHeight pour accorder plus d\'espace à la page 2', () => {
      const payload = {
        config: {
          format: 'A4',
          unit: 'px',
          // A4 hauteur totale en px ~ 1123px.
          // Force other margins to 0 to make math simple:
          // A4 height in mm = 297. In px = 297 * 96 / 25.4 = 1122.52px
          // Page 1 header = 500. content = 1122.52 - 500 = 622.52px
          // Page 2 header = 100. content = 1122.52 - 100 = 1022.52px
          margins: { marginTop: 0, marginBottom: 0, footerHeight: 0, headerHeight: 500, headerSuiteHeight: 100 }
        },
        elements: [
          makeElement(1, 600), // Fits on Page 1 (600 <= 622.52). currentY = 600.
          makeElement(2, 50),  // Overflow on Page 1 (650 > 622.52). Flush Page 1 (600).
          makeElement(3, 900), // Page 2 starts at 50. 50 + 900 = 950 <= 1022.52. Fits.
          makeElement(4, 50),  // 950 + 50 = 1000 <= 1022.52. Fits.
          makeElement(5, 50),  // 1000 + 50 = 1050 > 1022.52. Overflow on Page 2. Flush Page 2 (50, 900, 50).
        ]
      };
      const result = paginate(payload);
      
      expect(result.totalPages).toBe(3);
      
      // Page 1
      expect(result.pages[0].elements).toHaveLength(1);
      expect(result.pages[0].isSuite).toBe(false);
      
      // Page 2 (bénéficie de l'espace suite)
      expect(result.pages[1].elements).toHaveLength(3);
      expect(result.pages[1].elements[0].id).toBe(2);
      expect(result.pages[1].elements[1].id).toBe(3);
      expect(result.pages[1].elements[2].id).toBe(4);
      expect(result.pages[1].isSuite).toBe(true);

      // Page 3
      expect(result.pages[2].elements).toHaveLength(1);
      expect(result.pages[2].elements[0].id).toBe(5);
      expect(result.pages[2].isSuite).toBe(true);
    });

    test('Mode A : suitePageContentHeight direct', () => {
      const payload = {
        config: { pageContentHeight: 500, suitePageContentHeight: 1000, totalsBlockHeight: 0 },
        elements: [
          makeElement(1, 400),
          makeElement(2, 900)
        ]
      };
      const result = paginate(payload);
      expect(result.totalPages).toBe(2);
      expect(result.pages[0].isSuite).toBe(false);
      expect(result.pages[1].isSuite).toBe(true);
      expect(result.pages[1].elements[0].id).toBe(2); // The 900px element fits on page 2!
    });
  });

  // ── Edge cases — errors ───────────────────────────────────────────────
  describe('Cas limites — erreurs attendues', () => {

    test('Élément géant : calculatedHeight > pageContentHeight → OVERSIZED_ELEMENT', () => {
      expect(() =>
        paginate(validPayload(500, [makeElement(1, 600)]))
      ).toThrow(/OVERSIZED_ELEMENT/);
    });

    test('calculatedHeight manquant → INVALID_ELEMENT', () => {
      expect(() =>
        paginate(validPayload(500, [{ id: 1, data: {} }]))
      ).toThrow(/calculatedHeight.*manquante/i);
    });

    test('calculatedHeight négatif → INVALID_ELEMENT', () => {
      expect(() =>
        paginate(validPayload(500, [makeElement(1, -10)]))
      ).toThrow(/positif/i);
    });

    test('calculatedHeight = 0 → INVALID_ELEMENT', () => {
      expect(() =>
        paginate(validPayload(500, [makeElement(1, 0)]))
      ).toThrow(/positif/i);
    });

    test('calculatedHeight = NaN → INVALID_ELEMENT', () => {
      expect(() =>
        paginate(validPayload(500, [makeElement(1, NaN)]))
      ).toThrow(/positif/i);
    });

    test('calculatedHeight = Infinity → INVALID_ELEMENT', () => {
      expect(() =>
        paginate(validPayload(500, [makeElement(1, Infinity)]))
      ).toThrow(/positif/i);
    });

    test('pageContentHeight manquant → INVALID_CONFIG', () => {
      expect(() =>
        paginate({ config: {}, elements: [makeElement(1, 100)] })
      ).toThrow(/INVALID_CONFIG/);
    });

    test('pageContentHeight négatif → INVALID_CONFIG', () => {
      expect(() =>
        paginate(validPayload(-100, [makeElement(1, 50)]))
      ).toThrow(/INVALID_CONFIG/);
    });

    test('elements tableau vide → INVALID_ELEMENTS', () => {
      expect(() =>
        paginate(validPayload(500, []))
      ).toThrow(/INVALID_ELEMENTS/);
    });

    test('elements n\'est pas un tableau → INVALID_ELEMENTS', () => {
      expect(() =>
        paginate({ config: { pageContentHeight: 500 }, elements: 'not-an-array' })
      ).toThrow(/INVALID_ELEMENTS/);
    });

    test('data manquant sur un élément → INVALID_ELEMENT', () => {
      expect(() =>
        paginate(validPayload(500, [{ id: 1, calculatedHeight: 100 }]))
      ).toThrow(/data.*obligatoire/i);
    });

    test('id manquant sur un élément → INVALID_ELEMENT', () => {
      expect(() =>
        paginate(validPayload(500, [{ calculatedHeight: 100, data: {} }]))
      ).toThrow(/"id".*obligatoire/i);
    });

    test('Payload null → INVALID_PAYLOAD', () => {
      expect(() => paginate(null)).toThrow(/INVALID_PAYLOAD/);
    });

    test('Payload tableau → INVALID_PAYLOAD', () => {
      expect(() => paginate([])).toThrow(/INVALID_PAYLOAD/);
    });
  });

  // ── totalsBlockHeight ─────────────────────────────────────────────────
  describe('totalsBlockHeight — réservation espace pour le bloc de totaux', () => {

    test('Sans totalsBlockHeight : utilise la valeur par défaut de 150', () => {
      // pageContentHeight=500, elements=[300, 100] → remainingHeight=100
      // Par défaut totalsBlockHeight=150. 100 < 150 → page vide supplémentaire !
      const result = paginate({
        config: { pageContentHeight: 500 },
        elements: [
          makeElement(1, 300),
          makeElement(2, 100),
        ]
      });

      expect(result.totalPages).toBe(2);
      expect(result.pages[0].isLastPage).toBe(false);
      expect(result.pages[0].remainingHeight).toBe(100);
      expect(result.pages[0].elements).toHaveLength(2);
      
      expect(result.pages[1].isLastPage).toBe(true);
      expect(result.pages[1].remainingHeight).toBe(500);
      expect(result.pages[1].elements).toHaveLength(0);
    });

    test('Espace suffisant : pas de page supplémentaire ajoutée', () => {
      // pageContentHeight=500, elements=[300, 100] → remainingHeight=100
      // totalsBlockHeight=80 ≤ 100 → espace suffisant, isLastPage sur la page courante
      const result = paginate({
        config: { pageContentHeight: 500, totalsBlockHeight: 80 },
        elements: [makeElement(1, 300), makeElement(2, 100)],
      });

      expect(result.totalPages).toBe(1);
      expect(result.pages[0].isLastPage).toBe(true);
      expect(result.pages[0].remainingHeight).toBe(100);
      expect(result.pages[0].elements).toHaveLength(2);
    });

    test('Espace insuffisant : une page vide supplémentaire est créée', () => {
      // pageContentHeight=500, elements=[300, 250] → overflow → page1=[300], page2=[250]
      // remainingHeight de page2 = 500-250 = 250
      // totalsBlockHeight=300 > 250 → page vide ajoutée
      const result = paginate({
        config: { pageContentHeight: 500, totalsBlockHeight: 300 },
        elements: [makeElement(1, 300), makeElement(2, 250)],
      });

      expect(result.totalPages).toBe(3);

      // Page 1 : contenu normal, pas la dernière
      expect(result.pages[0].pageNumber).toBe(1);
      expect(result.pages[0].isLastPage).toBe(false);
      expect(result.pages[0].elements).toHaveLength(1);

      // Page 2 : contenu, mais pas assez de place pour les totaux → pas la dernière
      expect(result.pages[1].pageNumber).toBe(2);
      expect(result.pages[1].isLastPage).toBe(false);
      expect(result.pages[1].elements).toHaveLength(1);
      expect(result.pages[1].remainingHeight).toBe(250);

      // Page 3 : page vide dédiée aux totaux
      expect(result.pages[2].pageNumber).toBe(3);
      expect(result.pages[2].isLastPage).toBe(true);
      expect(result.pages[2].elements).toHaveLength(0);   // ← vide
      expect(result.pages[2].remainingHeight).toBe(500);  // ← toute la page disponible
    });

    test('Exactement à la limite (remainingHeight === totalsBlockHeight) : espace suffisant', () => {
      // pageContentHeight=500, elements=[300, 100] → remainingHeight=100
      // totalsBlockHeight=100 exactement → espace suffisant (< strict), pas de page ajoutée
      const result = paginate({
        config: { pageContentHeight: 500, totalsBlockHeight: 100 },
        elements: [makeElement(1, 300), makeElement(2, 100)],
      });

      expect(result.totalPages).toBe(1);
      expect(result.pages[0].isLastPage).toBe(true);
      expect(result.pages[0].remainingHeight).toBe(100);
    });

    test('totalsBlockHeight négatif → INVALID_CONFIG', () => {
      expect(() => paginate({
        config: { pageContentHeight: 500, totalsBlockHeight: -50 },
        elements: [makeElement(1, 100)],
      })).toThrow(/INVALID_CONFIG/);
    });

    test('totalsBlockHeight = 0 → autorisé (désactive la vérification d\'espace)', () => {
      // pageContentHeight=500, elements=[300, 100] → remainingHeight=100
      // totalsBlockHeight=0 → pas de page supplémentaire même si espace restreint
      const result = paginate({
        config: { pageContentHeight: 500, totalsBlockHeight: 0 },
        elements: [makeElement(1, 300), makeElement(2, 100)],
      });

      expect(result.totalPages).toBe(1);
      expect(result.pages[0].isLastPage).toBe(true);
      expect(result.pages[0].remainingHeight).toBe(100);
    });

    test('totalsBlockHeight = "150" (string) → INVALID_CONFIG', () => {
      expect(() => paginate({
        config: { pageContentHeight: 500, totalsBlockHeight: '150' },
        elements: [makeElement(1, 100)],
      })).toThrow(/INVALID_CONFIG/);
    });
  });
});

// ════════════════════════════════════════════════════════════════════════════
// INTEGRATION TESTS — HTTP API via supertest
// ════════════════════════════════════════════════════════════════════════════
describe('API HTTP — POST /paginate', () => {

  test('200 : retourne le résultat de pagination correct', async () => {
    const payload = validPayload(500, [
      makeElement(1, 300),
      makeElement(2, 300),
      makeElement(3, 100),
    ]);

    const res = await request(app).post('/paginate').send(payload).expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.totalPages).toBe(2);
    expect(res.body.pages).toHaveLength(2);
    expect(res.body.pages[1].isLastPage).toBe(true);
  });

  test('400 : pageContentHeight invalide', async () => {
    const res = await request(app)
      .post('/paginate')
      .send({ config: { pageContentHeight: -1 }, elements: [makeElement(1, 100)] })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toMatch(/INVALID_CONFIG/);
  });

  test('422 : élément géant', async () => {
    const res = await request(app)
      .post('/paginate')
      .send(validPayload(200, [makeElement(1, 300)]))
      .expect(422);

    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('OVERSIZED_ELEMENT');
  });

  test('GET /health retourne status ok', async () => {
    const res = await request(app).get('/health').expect(200);
    expect(res.body.status).toBe('ok');
  });

  test('GET / retourne la documentation', async () => {
    const res = await request(app).get('/').expect(200);
    expect(res.body.name).toBe('PDF Pagination API');
    expect(res.body.endpoints).toHaveProperty('POST /paginate');
  });

  test('404 sur route inconnue', async () => {
    const res = await request(app).get('/unknown').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
