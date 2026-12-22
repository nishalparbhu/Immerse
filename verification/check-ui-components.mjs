import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const policyFile = 'src/ui/component-policy.json';
const entry = 'src/ui/liquid-glass.ts';
const vendor = 'src/ui/vendor/liquid-glass/';
const read = path => readFileSync(resolve(root, path), 'utf8');
const hash = text => createHash('sha256').update(text.replaceAll('\r\n', '\n')).digest('hex');
const readPolicy = () => JSON.parse(read(policyFile));
const markupExtensions = ['.html', '.htm'];
const codeExtensions = ['.js', '.cjs', '.mjs', '.jsx', '.ts', '.cts', '.mts', '.tsx'];
const native = new Map([
  ['button', 'button'], ['select', 'select'], ['dialog', 'dialog'], ['textarea', 'input'], ['menu', 'menu'],
]);
const roles = new Map([
  ['button', 'button'], ['tab', 'tabs'], ['tablist', 'tabs'], ['alertdialog', 'dialog'], ['dialog', 'dialog'],
  ['checkbox', 'checkbox'], ['switch', 'switch'], ['slider', 'slider'], ['searchbox', 'search'], ['textbox', 'input'],
  ['menu', 'menu'], ['menubar', 'menu'], ['combobox', 'select'], ['listbox', 'select'],
]);
const optOutInputTypes = new Set(['hidden', 'file', 'radio', 'color', 'date', 'datetime-local', 'time', 'week', 'month']);
const alternativeKits = /^(?:@ui-sdk\/|@radix-ui\/|@base-ui\/|@headlessui\/|@mui\/|@chakra-ui\/|@awesome\.me\/|@mantine\/|@heroui\/|@ariakit\/|react-(?:bootstrap|aria-components)(?:\/|$)|effect\/ui\/kit(?:\/|$))/;

function componentKind(tag, attrs) {
  const content = tag.toLowerCase();
  const role = roles.get(attrs.role?.toLowerCase());
  if (role) return role;
  if (content === 'input') {
    const type = attrs.type?.toLowerCase();
    if (optOutInputTypes.has(type)) return null;
    if (type === 'search') return 'search';
    if (type === 'checkbox') return 'checkbox';
    if (type === 'range') return 'slider';
    if (['button', 'reset', 'submit', 'image'].includes(type)) return 'button';
    return 'input';
  }
  const style = (attrs.class ?? attrs.classname ?? '').split(/\s+/);
  if (style.some(token => /^(?:(?:[\w]+-)*card|poster|(?:[\w]+-)*tile)$/.test(token))) return 'card';
  if (style.some(token => /^(?:[\w]+-)*badge$/.test(token))) return 'badge';
  if (style.some(token => /^(?:[\w]+-)*toast$/.test(token))) return 'toast';
  return native.get(content);
}

function attrsFromText(text) {
  const attributes = /(?:^|\s)(role|class|classname|type)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>={}]+))/gi;
  return Object.fromEntries([...text.matchAll(attributes)].map(([, key, double, single, bare]) => [key.toLowerCase(), double ?? single ?? bare]));
}

function scan(file, text, fallbacks, components = readPolicy().components) {
  const findings = [];
  const add = (kind, position, detail) => {
    if (!kind || fallbacks.some(fallback => fallback.file === file && fallback.kind === kind)) return;
    const line = text.slice(0, position).split('\n').length;
    findings.push({file, line, kind, detail});
  };

  function markup(fragment, offset) {
    const opening = /<!--[\s\S]*?-->|<([a-z][\w-]*)(?=[\s/>]|$)([^<>]*)/gi;
    for (const match of fragment.matchAll(opening)) {
      if (!match[1]) continue;
      const kind = componentKind(match[1], attrsFromText(match[2]));
      add(kind, offset + match.index, `Use ${components[kind]} from Immerse’s shared Liquid Glass components. Run npm run ui:component -- ${kind}.`);
    }
  }

  function sourceCode(fragment, offset) {
    const ast = ts.createSourceFile(file, fragment, ts.ScriptTarget.Latest, true);
    const pos = node => offset + node.getStart(ast);
    const string = node => node && ts.isStringLiteralLike(node) ? node.text : undefined;
    const property = node => ts.isPropertyAccessExpression(node) ? node.name.text
      : ts.isElementAccessExpression(node) ? string(node.argumentExpression) : undefined;
    const viewBuilders = new Set(['h']);
    const attributes = node => !node || !ts.isObjectLiteralExpression(node) ? {} : Object.fromEntries(
      node.properties.filter(ts.isPropertyAssignment).map(attribute => [
        (string(attribute.name) ?? attribute.name.getText(ast)).toLowerCase(), string(attribute.initializer) ?? '',
      ]),
    );

    function checkImport(node) {
      const specifier = string(node);
      if (!specifier) return;
      const local = relative(root, resolve(root, dirname(file), specifier)).replaceAll('\\', '/');
      if (alternativeKits.test(specifier) || specifier.startsWith('.') && local.startsWith(vendor)) {
        add('library', pos(node), 'Import components from src/ui/liquid-glass.ts.');
      }
    }

    function checkElement(tag, attrs, node) {
      const kind = componentKind(tag, attrs);
      add(kind, pos(node), `Use ${components[kind]} from Immerse’s shared Liquid Glass components. Run npm run ui:component -- ${kind}.`);
    }

    function visit(node) {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) checkImport(node.moduleSpecifier);
      if (ts.isPropertyAssignment(node) && node.name.getText(ast) === 'view' && ts.isFunctionLike(node.initializer)) {
        const firstParam = node.initializer.parameters[0]?.name;
        if (firstParam && ts.isIdentifier(firstParam)) viewBuilders.add(firstParam.text);
      }
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const tag = node.tagName.getText(ast);
        if (tag === tag.toLowerCase()) {
          const attrs = Object.fromEntries(node.attributes.properties.filter(ts.isJsxAttribute).map(attribute => [
            attribute.name.getText(ast).toLowerCase(), string(attribute.initializer) ?? string(attribute.initializer?.expression) ?? '',
          ]));
          checkElement(tag, attrs, node);
        }
      }
      if (ts.isCallExpression(node)) {
        const name = property(node.expression);
        const [first] = node.arguments;
        if (node.expression.kind === ts.SyntaxKind.ImportKeyword || node.expression.getText(ast) === 'require') checkImport(first);
        if (['createElement', 'createElementNS', 'jsx', 'jsxs'].includes(name ?? node.expression.getText(ast))) {
          const tag = string(name === 'createElementNS' ? node.arguments[1] : first);
          if (tag) checkElement(tag, attributes(node.arguments[1]), node);
        }
        if (name && viewBuilders.has(node.expression.expression.getText(ast))) checkElement(name, attributes(first), node);
      }
      if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) {
        if (node.text.includes('<')) markup(node.text, pos(node) + 1);
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
  }

  if (markupExtensions.includes(extname(file))) {
    const scripts = /<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi;
    for (const match of text.matchAll(scripts)) sourceCode(match[1], match.index + match[0].indexOf('>') + 1);
    markup(text.replace(scripts, match => match.replace(/[^\n]/g, ' ')), 0);
  } else sourceCode(text, 0);
  return findings;
}

function* sourceFiles(folder) {
  for (const entry of readdirSync(resolve(root, folder), {withFileTypes:true})) {
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory() && `${path}/` !== vendor) yield* sourceFiles(path);
    if (entry.isFile() && [...markupExtensions, ...codeExtensions].includes(extname(path))) yield path;
  }
}

function check() {
  const policy = readPolicy();
  const fallbacks = policy.fallbacks;
  for (const fallback of fallbacks) {
    if (!/^src\/ui\/fallbacks\/(?:[\w.-]+\/)*[\w.-]+$/.test(fallback.file) || fallback.file.split('/').includes('..')
      || !Object.hasOwn(policy.components, fallback.kind) || !['no-webgl', 'reduced-motion', 'unsupported-input'].includes(fallback.condition)
      || !fallback.evidence || !read(fallback.file).trim()) throw new Error('Invalid Liquid Glass fallback. Supply a shared implementation, condition and review evidence.');
  }
  const files = [...sourceFiles('src')].filter(file => file !== entry).sort();
  const findings = files.flatMap(file => scan(file, read(file), fallbacks, policy.components));
  const pinned = JSON.parse(read(`${vendor}component-sha256.json`));
  const pinnedFiles = new Set(pinned.map(item => item.file));
  const vendorFiles = readdirSync(resolve(root, vendor)).filter(file => codeExtensions.includes(extname(file)));
  if (pinnedFiles.size !== vendorFiles.length || vendorFiles.some(file => !pinnedFiles.has(file))) {
    findings.push({file:vendor, line:1, kind:'provenance', detail:'Pin every vendored source file in component-sha256.json.'});
  }
  for (const {file, sha256} of pinned) {
    if (hash(read(vendor + file)) !== sha256.toLowerCase()) {
      findings.push({file:vendor + file, line:1, kind:'provenance', detail:'Restore the pinned upstream source or review an explicit upgrade.'});
    }
  }
  for (const role of ['badge', 'button', 'card', 'tabs']) {
    const name = policy.components[role];
    const component = `glass-${role}.tsx`;
    if (!pinnedFiles.has(component) || !read(entry).includes(`export { ${name} } from './vendor/liquid-glass/glass-${role}';`)) {
      findings.push({file:entry, line:1, kind:role, detail:`Export the original ${name} from the pinned upstream component.`});
    }
  }
  return {passed:findings.length === 0, source:policy.source, checkedFiles:files, findings};
}

function describe(query) {
  const {catalogue, components, source} = readPolicy();
  const normalized = query.trim().toLowerCase().replaceAll(/[\s_-]+/g, '');
  if (!normalized) return `Usage: npm run ui:component -- <control>\nKnown controls: ${Object.keys(components).join(', ')}\n`;
  const match = Object.entries(components).find(([role, name]) => [role, name].some(value =>
    value.toLowerCase().replaceAll('-', '') === normalized));
  if (!match) return `No match in the project’s Liquid Glass catalogue for ${query.trim()}. Check ${catalogue} before building a custom control.\n`;
  const [role, name] = match;
  const adapter = ts.createSourceFile(entry, read(entry), ts.ScriptTarget.Latest, true);
  const installed = adapter.statements.some(statement =>
    (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause) &&
      statement.exportClause.elements.some(element => element.name.text === name)) ||
    (ts.isFunctionDeclaration(statement) && statement.name?.text === name &&
      statement.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword)));
  const action = installed ? `Use the local export from ${entry}.`
    : `Integrate the upstream component in ${entry} from the pinned source or review a revision update.\nPinned source: ${source}`;
  return `${name} ${installed ? 'is available locally.' : 'is in the upstream catalogue.'}\n${action}\n${catalogue}/${role}\n`;
}

const findingLine = ({file, line, detail}) => `${file}:${line} ${detail}`;

function report(result) {
  for (const finding of result.findings) console.error(findingLine(finding));
  console.log(`Liquid Glass components ${result.passed ? 'passed' : 'failed'} across ${result.checkedFiles.length} source files.`);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [mode, ...terms] = process.argv.slice(2);
  if (mode === '--lookup') process.stdout.write(describe(terms.join(' ')));
  else if (mode === undefined) {
    const result = check();
    mkdirSync(resolve(root, 'evidence'), {recursive:true});
    writeFileSync(resolve(root, 'evidence/ui-components.json'), `${JSON.stringify(result, null, 2)}\n`);
    report(result);
    if (!result.passed) process.exitCode = 1;
  } else {
    console.error(`Unknown component check option ${mode}.`);
    process.exitCode = 1;
  }
}

export { describe, scan };
