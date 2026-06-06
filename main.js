'use strict';

const express = require('express');
const { paginate } = require('./src/paginator');

const app = express();
const PORT = process.env.PORT || 3000;

// ── Middleware ───────────────────────────────────────────────────────────────
app.use(express.json({ limit: '5mb' }));

// Pretty-print JSON in development
if (process.env.NODE_ENV !== 'production') {
  app.set('json spaces', 2);
}

// ── Request logger ───────────────────────────────────────────────────────────
app.use((req, _res, next) => {
  const ts = new Date().toISOString();
  console.log(`[${ts}] ${req.method} ${req.path}`);
  next();
});

// ────────────────────────────────────────────────────────────────────────────
// GET /health  — liveness probe (utile pour Render / Railway / Docker)
// ────────────────────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ────────────────────────────────────────────────────────────────────────────
// GET /  — documentation succincte de l'API
// ────────────────────────────────────────────────────────────────────────────
app.get('/', (_req, res) => {
  res.json({
    name: 'PDF Pagination API',
    version: '1.0.0',
    author: 'KONVELBO Samuel',
    description:
      'API de pagination PDF déterministe. ' +
      'Découpe un tableau plat d\'éléments en pages logiques basées sur leur hauteur précalculée.',
    endpoints: {
      'POST /paginate': {
        description: 'Lance l\'algorithme de pagination',
        body: {
          config: { pageContentHeight: 'number (hauteur utile par page en px/mm)' },
          elements: [
            {
              id: 'string | number',
              calculatedHeight: 'number (positif)',
              data: 'object (payload métier brut)',
            },
          ],
        },
        response: {
          totalPages: 'number',
          pages: [
            {
              pageNumber: 'number',
              elements: 'array',
              remainingHeight: 'number',
              isLastPage: 'boolean',
            },
          ],
        },
      },
      'GET /health': { description: 'Liveness probe' },
    },
  });
});

// ────────────────────────────────────────────────────────────────────────────
// POST /paginate  — point d'entrée principal
// ────────────────────────────────────────────────────────────────────────────
app.post('/paginate', (req, res) => {
  try {
    const result = paginate(req.body);

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    // Determine HTTP status based on error code prefix
    const message = err.message || 'UNKNOWN_ERROR';
    let httpStatus = 400; // Bad Request by default for validation errors

    if (message.startsWith('OVERSIZED_ELEMENT')) httpStatus = 422;
    if (message.startsWith('INVALID_PAYLOAD'))   httpStatus = 400;
    if (message.startsWith('INVALID_CONFIG'))    httpStatus = 400;
    if (message.startsWith('INVALID_ELEMENTS'))  httpStatus = 400;
    if (message.startsWith('INVALID_ELEMENT['))  httpStatus = 422;

    return res.status(httpStatus).json({
      success: false,
      error: {
        code: message.split(':')[0].trim(),
        message,
      },
    });
  }
});

// ── 404 handler ──────────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: { code: 'NOT_FOUND', message: 'Route inconnue. Consultez GET / pour la documentation.' },
  });
});

// ── Global error handler ─────────────────────────────────────────────────────
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error('[UNHANDLED ERROR]', err);
  res.status(500).json({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'Une erreur interne est survenue.' },
  });
});

// ── Start server (skip when required by tests) ───────────────────────────────
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`\n✅  PDF Pagination API démarrée sur http://localhost:${PORT}`);
    console.log(`    Documentation : GET  http://localhost:${PORT}/`);
    console.log(`    Endpoint      : POST http://localhost:${PORT}/paginate`);
    console.log(`    Health check  : GET  http://localhost:${PORT}/health\n`);
  });
}

module.exports = app; // export for supertest
