// G5 (variáveis de ambiente só em config/) e G11 (nenhum endereço fixo fora de config/).
// Análise pela AST do TypeScript: pega as várias formas de escrever o mesmo acesso,
// não só o texto `process.env`. Ver documentacao/specs/SPEC-02 §3.
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { ROOT } from '../lib/common.mjs'

const ts = createRequire(path.join(ROOT, 'api', 'package.json'))('typescript')

const SOURCE_EXT = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/
const SCOPES = [
  { dir: 'api/src', configDir: 'api/src/config/' },
  { dir: 'web/src', configDir: 'web/src/config/' },
]
const PROCESS_MODULES = new Set(['process', 'node:process'])
const GLOBAL_OBJECTS = new Set(['globalThis', 'global', 'window', 'self'])
const FIXED_ADDRESS = /\bhttps?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\])(?![\w.-])/i
const FIXED_TMP = /^\/tmp\//

function listFiles(dir) {
  const out = []
  const abs = path.join(ROOT, dir)
  if (!fs.existsSync(abs)) return out
  for (const entry of fs.readdirSync(abs, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() || !SOURCE_EXT.test(entry.name)) continue
    const full = path.join(entry.parentPath ?? entry.path, entry.name)
    out.push(path.relative(ROOT, full).split(path.sep).join('/'))
  }
  return out
}

const propName = (node) => {
  if (ts.isPropertyAccessExpression(node)) return node.name.text
  if (ts.isElementAccessExpression(node) && node.argumentExpression) {
    const arg = node.argumentExpression
    if (ts.isStringLiteralLike(arg)) return arg.text
  }
  return undefined
}

const unwrap = (node) => {
  while (node && (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node) || ts.isSatisfiesExpression?.(node))) {
    node = node.expression
  }
  return node
}

const isRequireOf = (node, modules) =>
  ts.isCallExpression(node) &&
  ts.isIdentifier(node.expression) &&
  node.expression.text === 'require' &&
  node.arguments.length === 1 &&
  ts.isStringLiteralLike(node.arguments[0]) &&
  modules.has(node.arguments[0].text)

const isImportMeta = (node) =>
  ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword && node.name.text === 'meta'

function analyze(file) {
  const text = fs.readFileSync(path.join(ROOT, file), 'utf8')
  const kind = file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind)
  const processAliases = new Set(['process'])
  let env = false
  let address = false

  // 1ª passada: nomes que passam a significar `process`.
  const collect = (node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && PROCESS_MODULES.has(node.moduleSpecifier.text)) {
      const clause = node.importClause
      if (clause?.name) processAliases.add(clause.name.text)
      const bindings = clause?.namedBindings
      if (bindings && ts.isNamespaceImport(bindings)) processAliases.add(bindings.name.text)
      if (bindings && ts.isNamedImports(bindings)) {
        for (const el of bindings.elements) if ((el.propertyName ?? el.name).text === 'env') env = true
      }
    }
    if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      const expr = node.moduleReference.expression
      if (ts.isStringLiteral(expr) && PROCESS_MODULES.has(expr.text)) processAliases.add(node.name.text)
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && isProcess(unwrap(node.initializer))) {
      processAliases.add(node.name.text)
    }
    ts.forEachChild(node, collect)
  }

  // `process`, `globalThis.process`, `require('process')`, ou um apelido de process.
  function isProcess(node) {
    node = unwrap(node)
    if (!node) return false
    if (ts.isIdentifier(node)) return processAliases.has(node.text)
    if (isRequireOf(node, PROCESS_MODULES)) return true
    if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) && propName(node) === 'process') {
      const base = unwrap(node.expression)
      return ts.isIdentifier(base) && GLOBAL_OBJECTS.has(base.text)
    }
    return false
  }

  const isEnvHolder = (node) => isProcess(node) || isImportMeta(unwrap(node))

  const visit = (node) => {
    // x.env / x['env'] em process ou import.meta
    if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) && propName(node) === 'env' && isEnvHolder(node.expression)) {
      env = true
    }
    // const { env } = process | import.meta
    if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer && isEnvHolder(node.initializer)) {
      for (const el of node.name.elements) {
        const key = el.propertyName ?? el.name
        if ((ts.isIdentifier(key) || ts.isStringLiteralLike(key)) && key.text === 'env') env = true
      }
    }
    // Endereços fixos em literais
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      if (FIXED_ADDRESS.test(node.text) || FIXED_TMP.test(node.text)) address = true
    }
    ts.forEachChild(node, visit)
  }

  collect(sf)
  visit(sf)
  return { env, address }
}

export function checkSourceRules() {
  const violations = []
  for (const scope of SCOPES) {
    for (const file of listFiles(scope.dir)) {
      if (file.startsWith(scope.configDir)) continue // exceção que define a regra
      const { env, address } = analyze(file)
      if (env) violations.push({ rule: 'G5', file })
      if (address) violations.push({ rule: 'G11', file })
    }
  }
  return violations
}
