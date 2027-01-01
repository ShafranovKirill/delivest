import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
const requireClient = createRequire(new URL('../client/package.json', import.meta.url))
const ts = requireClient('typescript')

if (process.argv[2] === '--selftest') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ddd-client-'))
  try {
    fs.mkdirSync(path.join(dir, 'modules/a'), { recursive: true })
    fs.mkdirSync(path.join(dir, 'modules/b'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'modules/a/index.ts'), "export { run } from '../b/index'\n")
    fs.writeFileSync(path.join(dir, 'modules/b/index.ts'), 'export function run() {}\n')
    fs.writeFileSync(path.join(dir, 'modules/a/use.ts'), "import { run } from './index'\nrun()\nrun()\n")
    fs.writeFileSync(path.join(dir, 'modules/a/dynamic.ts'), "import('../b/index')\n")
    fs.writeFileSync(path.join(dir, 'modules/a/inline-types.ts'), "import { type Thing } from '../b/index'\n")
    fs.writeFileSync(path.join(dir, 'modules/a/mixed-types.ts'), "import Foo, { type Thing } from '../b/index'\n")
    const result = spawnSync(process.execPath, [new URL(import.meta.url).pathname, dir], { encoding: 'utf8' })
    if (result.status !== 0) throw new Error(result.stderr)
    const rows = result.stdout.trim().split('\n').map(JSON.parse)
    if (rows.filter((row) => row.kind === 'imported_call').length !== 2 || !rows.some((row) => row.kind === 'reexport') || !rows.some((row) => row.kind === 'dynamic_import') || !rows.some((row) => row.kind === 'transitive_import' && row.fingerprint === 'reachable')) throw new Error('client graph fixture failed')
    if (!rows.some((row) => row.path === 'modules/a/inline-types.ts' && row.kind === 'import' && row.typeOnly === true) ||
        !rows.some((row) => row.path === 'modules/a/mixed-types.ts' && row.kind === 'import' && row.typeOnly === false)) throw new Error('inline type classification failed')
    console.log('ddd client selftest OK')
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  process.exit(0)
}

const root = path.resolve(process.argv[2] ?? 'src')
const extensions = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.vue']
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    return entry.isDirectory() ? walk(full) : extensions.some((ext) => full.endsWith(ext)) ? [full] : []
  })
}
function resolve(from, spec) {
  const base = spec.startsWith('@/') ? path.join(root, spec.slice(2)) : spec.startsWith('.') ? path.resolve(path.dirname(from), spec) : null
  if (!base) return null
  return [base, ...extensions.map((ext) => base + ext), ...extensions.map((ext) => path.join(base, 'index' + ext))]
    .find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile()) ?? null
}
function area(file) {
  const parts = path.relative(root, file).split(path.sep)
  return parts[0] === 'modules' && parts.length > 2 ? parts[1] : parts[0]
}
const files = walk(root)
const rows = []
const edges = new Map()
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8')
  const parts = file.endsWith('.vue') ? [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => ({ code: m[1], offset: source.slice(0, m.index).split('\n').length - 1 })) : [{ code: source, offset: 0 }]
  for (const { code, offset } of parts) {
    const ast = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    if (ast.parseDiagnostics.length) throw new Error(`${file}: ${ast.parseDiagnostics[0].messageText}`)
    const bindings = new Map()
    function visit(node) {
      let spec = null
      let kind = null
      let typeOnly = false
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        spec = node.moduleSpecifier.text
        kind = ts.isExportDeclaration(node) ? 'reexport' : 'import'
        const named = ts.isImportDeclaration(node) ? node.importClause?.namedBindings : node.exportClause
        const allNamedTypes = !node.importClause?.name && named && (ts.isNamedImports(named) || ts.isNamedExports(named)) &&
          named.elements.length > 0 && named.elements.every((item) => item.isTypeOnly)
        typeOnly = Boolean(node.isTypeOnly || node.importClause?.isTypeOnly || allNamedTypes)
        if (node.isTypeOnly || node.importClause?.isTypeOnly) kind += '_type'
        if (ts.isImportDeclaration(node)) {
          const target = resolve(file, spec)
          const clause = node.importClause
          if (target && clause) {
            if (clause.name) bindings.set(clause.name.text, [target, 'default'])
            const named = clause.namedBindings
            if (named && ts.isNamedImports(named)) for (const element of named.elements) bindings.set(element.name.text, [target, element.propertyName?.text ?? element.name.text])
            if (named && ts.isNamespaceImport(named)) bindings.set(named.name.text, [target, '*'])
          }
        }
      } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        kind = 'dynamic_import'
        spec = node.arguments.length === 1 && ts.isStringLiteral(node.arguments[0]) ? node.arguments[0].text : `<unresolved:${node.arguments.map((arg) => arg.getText(ast)).join(',')}>`
      } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
        kind = 'import_type'
        spec = node.argument.literal.text
      }
      if (kind) {
        const target = resolve(file, spec)
        const relative = path.relative(root, file).replaceAll(path.sep, '/')
        const row = { path: relative, line: offset + ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1, module: area(file), function: '<module>', arity: 0, kind, target: target ? path.relative(root, target).replaceAll(path.sep, '/') : spec, fingerprint: kind.startsWith('import') || kind.startsWith('reexport') ? node.getText(ast).replace(/\s+/g, ' ') : spec, evidence: node.getText(ast).slice(0, 160), ...(kind === 'import' || kind === 'reexport' ? { typeOnly } : {}) }
        rows.push(row)
        if (target && !kind.endsWith('_type')) {
          if (!edges.has(file)) edges.set(file, new Set())
          edges.get(file).add(target)
        }
      }
      if (ts.isCallExpression(node)) {
        const expression = node.expression
        const name = ts.isIdentifier(expression) ? expression.text : ts.isPropertyAccessExpression(expression) && ts.isIdentifier(expression.expression) ? expression.expression.text : null
        if (name && bindings.has(name)) {
          const [target, imported] = bindings.get(name)
          rows.push({ path: path.relative(root, file).replaceAll(path.sep, '/'), line: offset + ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1, module: area(file), function: '<module>', arity: node.arguments.length, kind: 'imported_call', target: path.relative(root, target).replaceAll(path.sep, '/'), fingerprint: imported === '*' ? expression.name.text : imported, evidence: node.getText(ast).slice(0, 160) })
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(ast)
  }
}
for (const start of files) {
  const seen = new Set([start])
  const queue = [...(edges.get(start) ?? [])].map((target) => [target, 1])
  while (queue.length) {
    const [target, depth] = queue.shift()
    if (seen.has(target)) continue
    seen.add(target)
    if (depth > 1 && area(start) !== area(target)) rows.push({ path: path.relative(root, start).replaceAll(path.sep, '/'), line: 0, module: area(start), function: '<module>', arity: 0, kind: 'transitive_import', fingerprint: 'reachable', target: path.relative(root, target).replaceAll(path.sep, '/'), evidence: `reachable in ${depth} imports` })
    for (const next of edges.get(target) ?? []) queue.push([next, depth + 1])
  }
}
for (const row of rows) console.log(JSON.stringify(row))
