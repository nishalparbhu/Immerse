import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';

const root = resolve(import.meta.dirname, '..');
const preview = 'search-workflow-experiment/interaction-refinement/';
const existing = new Set([
  preview + 'entry.tsx:content-language',
  preview + 'entry.tsx:guide-region',
  preview + 'player-lab.tsx:stop',
  preview + 'schedule-day-picker.tsx:stop',
  preview + "version-picker.tsx:'play-' + id",
  preview + 'version-lab.tsx:label',
]);

const components = { GlassDropdownMenuTrigger: 'menu', GlassButtonGroup: 'button-group' };
const nonempty = value => typeof value === 'string' && value.trim().length > 0;

export function surfaceCoverage() {
  const cases = JSON.parse(readFileSync(resolve(root, 'verification/glass-surface-cases.json'), 'utf8'));
  if (!Array.isArray(cases)) return { cases: [], failures: ['Glass browser cases must be an array.'] };
  const planned = new Map();
  const failures = [];
  for (const item of cases) {
    if (!item || typeof item !== 'object') {
      failures.push('Each glass browser case must be an object.');
      continue;
    }
    const key = item.source + ':' + item.stop;
    const group = item.component === 'button-group';
    const buttons = Array.isArray(item.buttons) ? item.buttons : [];
    if (!nonempty(item.source) || !nonempty(item.stop) || !/^[\w-]+$/.test(item.stop) ||
        !nonempty(item.page) || !/^[a-z-]+$/.test(item.page) || !nonempty(item.label) ||
        !Object.values(components).includes(item.component) || planned.has(key) ||
        (group && (!buttons.length || !buttons.every(nonempty) || new Set(buttons).size !== buttons.length)) ||
        (item.selection && (!group || !buttons.includes(item.selection.initial) || !buttons.includes(item.selection.activate) ||
          item.selection.initial === item.selection.activate))) {
      failures.push(`Invalid or duplicate glass browser case: ${key}`);
      continue;
    }
    planned.set(key, item.component);
  }
  const occurrences = new Set();
  const files = globSync(['src/**/*.tsx', preview + '**/*.tsx'], { cwd: root, exclude: ['src/ui/vendor/**'] });
  for (const filename of files) {
    const file = filename.replaceAll('\\', '/');
    const source = ts.createSourceFile(file, readFileSync(resolve(root, file), 'utf8'), ts.ScriptTarget.Latest, true);
    const names = new Map();
    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
      const module = statement.moduleSpecifier.text;
      const bindings = statement.importClause?.namedBindings;
      if (/\/vendor\/liquid-glass\/glass-(?:dropdown-menu|button-group)$/.test(module) && file !== 'src/ui/liquid-glass.ts') {
        failures.push(`Use Immerse’s shared glass component instead of the raw vendor import: ${file}`);
      }
      if (!/(^|\/)liquid-glass(?:\.ts)?$/.test(module) || !bindings) continue;
      if (ts.isNamespaceImport(bindings)) {
        for (const [name, component] of Object.entries(components)) names.set(bindings.name.text + '.' + name, component);
      }
      else for (const binding of bindings.elements) {
        const component = components[(binding.propertyName ?? binding.name).text];
        if (component) names.set(binding.name.text, component);
      }
    }
    function visit(node) {
      if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && names.has(node.tagName.getText(source))) {
        const initializer = node.attributes.properties.find(prop => ts.isJsxAttribute(prop) && prop.name.getText(source) === 'data-stop')?.initializer;
        const expression = initializer && ts.isJsxExpression(initializer) ? initializer.expression : initializer;
        const literal = expression && ts.isStringLiteralLike(expression) ? expression.text : undefined;
        const stop = literal ?? expression?.getText(source);
        const key = file + ':' + stop;
        const where = stop ? key : file + ':' + (source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1);
        const component = names.get(node.tagName.getText(source));
        if (occurrences.has(key) || (!(component === 'menu' && existing.has(key)) && (!literal || planned.get(key) !== component))) {
          failures.push(`Missing browser coverage for Liquid Glass ${component} ${where}. Give it a unique, fixed data-stop and a case in verification/glass-surface-cases.json.`);
        }
        occurrences.add(key);
      }
      ts.forEachChild(node, visit);
    }
    if (names.size) visit(source);
  }
  for (const key of planned.keys()) if (!occurrences.has(key)) failures.push(`Browser case has no matching glass control: ${key}`);
  return { cases, failures };
}
