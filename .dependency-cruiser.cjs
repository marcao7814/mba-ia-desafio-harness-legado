// Regras de dependência dos gates (G4, G6, G7, G8, G9, G12). Ver documentacao/ADR-004 e docs/gates.md.
// tsPreCompilationDeps: true é o que faz `import type` contar — sem ele, G6 e G8 deixam
// passar imports só de tipo, porque somem na transpilação.

// Casa o pacote resolvido (node_modules/<pkg>/...) e o nome cru quando não resolve.
const pkg = (names) => `(^|/)node_modules/(@types/)?(${names})(/|$)|^(@types/)?(${names})(/|$)`

const PRISMA = pkg('@prisma/client|\\.prisma/client')
const EXPRESS_MULTER = pkg('express|express-serve-static-core|multer')
const OPENAI = pkg('openai')

module.exports = {
  forbidden: [
    {
      name: 'G4',
      comment: 'api/src/http/ não importa @prisma/client nem api/src/repositories/',
      severity: 'error',
      from: { path: '^api/src/http/' },
      to: { path: ['^api/src/repositories/', PRISMA] },
    },
    {
      name: 'G6',
      comment: 'api/src/services/ não importa express, multer nem api/src/http/ (inclusive tipos)',
      severity: 'error',
      from: { path: '^api/src/services/' },
      to: { path: ['^api/src/http/', EXPRESS_MULTER] },
    },
    {
      name: 'G7',
      comment: 'openai só é importado em api/src/integrations/',
      severity: 'error',
      from: { pathNot: '^api/src/integrations/' },
      to: { path: OPENAI },
    },
    {
      name: 'G8',
      comment: 'web/ não importa arquivos de api/ (inclusive tipos)',
      severity: 'error',
      from: { path: '^web/' },
      to: { path: ['^api/', '^(\\.\\./)+api/'] },
    },
    {
      name: 'G9',
      comment: 'nenhum import circular em api/src/ nem em web/src/',
      severity: 'error',
      from: { path: '^(api|web)/src/' },
      to: { circular: true },
    },
    {
      name: 'G12',
      comment: 'regra própria: @prisma/client só em api/src/repositories/',
      severity: 'error',
      from: { path: '^api/src/', pathNot: '^api/src/repositories/' },
      to: { path: PRISMA },
    },
  ],
  options: {
    tsPreCompilationDeps: true,
    moduleSystems: ['es6', 'cjs', 'tsd'],
    doNotFollow: { path: 'node_modules' },
    enhancedResolveOptions: {
      extensions: ['.ts', '.tsx', '.d.ts', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.json'],
    },
  },
}
