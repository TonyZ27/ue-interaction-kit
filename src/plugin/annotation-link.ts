const numberProperty = '##44376:3';
const linkKey = 'ue-annotation-link-v1';

export function annotationNumber(node: BaseNode | null): string | undefined {
  if (node?.type !== 'INSTANCE' || node.removed) return undefined;
  const property = node.componentProperties?.[numberProperty];
  return property?.type === 'TEXT' && typeof property.value === 'string' ? property.value : undefined;
}

// Figma can leave the edited text sublayer selected after a property change.
export function selectedAnnotation(node: SceneNode): InstanceNode | undefined {
  for (let current: BaseNode | null = node; current && current.type !== 'PAGE'; current = current.parent) {
    if (current.type === 'INSTANCE' && annotationNumber(current) !== undefined) return current;
  }
}

export function annotationLink(connector: ConnectorNode): string | undefined {
  const [owner, source] = connector.getPluginData(linkKey).split('|');
  return owner === connector.id && source ? source : undefined;
}

export function setAnnotationLink(connector: ConnectorNode, source?: string) {
  connector.setPluginData(linkKey, source ? connector.id + '|' + source : '');
}

export function isOnPage(node: BaseNode, page: PageNode) {
  let current: BaseNode | null = node;
  while (current && current.type !== 'PAGE') {
    if (current.name === 'UE Interaction Kit · Foundation v1') return false;
    current = current.parent;
  }
  return current?.id === page.id;
}
