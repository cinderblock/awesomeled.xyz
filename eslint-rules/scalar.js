/**
 * Source text for a YAML string value, in the quoting style the node already has.
 * @param {{ style: string }} node
 * @param {string} value
 */
export function scalarText(node, value) {
  if (node.style === 'double-quoted') return JSON.stringify(value);
  if (node.style === 'single-quoted') return `'${value.replaceAll("'", "''")}'`;
  return value;
}
