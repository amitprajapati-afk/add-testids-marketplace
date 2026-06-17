import { parse as babelParse } from '@babel/parser';

/** Parse TS/JS + JSX source to a Babel AST with absolute char offsets. */
export function parse(code, filename = 'file.tsx', { errorRecovery = true } = {}) {
  return babelParse(code, {
    sourceType: 'module',
    sourceFilename: filename,
    plugins: ['jsx', 'typescript', 'decorators-legacy', 'classProperties'],
    errorRecovery,
  });
}

/** Resolve a JSX element name node to a dotted string: `Button`, `Foo.Bar`. */
export function resolveName(nameNode) {
  if (!nameNode) return '';
  if (nameNode.type === 'JSXIdentifier') return nameNode.name;
  if (nameNode.type === 'JSXMemberExpression') {
    return `${resolveName(nameNode.object)}.${resolveName(nameNode.property)}`;
  }
  if (nameNode.type === 'JSXNamespacedName') {
    return `${nameNode.namespace.name}:${nameNode.name.name}`;
  }
  return '';
}

/** True if the opening element has a literal attribute with this name. */
export function hasAttr(openingEl, attrName) {
  return openingEl.attributes.some(
    (a) => a.type === 'JSXAttribute' && a.name.name === attrName,
  );
}

/** Get the string value of a literal attribute, or null. */
export function getAttr(openingEl, attrName) {
  const attr = openingEl.attributes.find(
    (a) => a.type === 'JSXAttribute' && a.name.name === attrName,
  );
  if (!attr || !attr.value) return null;
  if (attr.value.type === 'StringLiteral') return attr.value.value;
  return null;
}
