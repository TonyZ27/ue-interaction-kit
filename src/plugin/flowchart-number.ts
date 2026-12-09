import type { AnnotationAction, AnnotationAssociation } from '../shared';
import { annotationComponentKey, numberComponentKey } from './annotation';
import { annotationNumber, annotationNumberProperty, instanceNumber, isOnPage, markerNumberProperty, selectedAnnotation, selectedNumberInstance } from './annotation-link';

const linkKey = 'ue-flowchart-number-link-v1';
const selectedFlowchartNumber = (node: SceneNode) => selectedNumberInstance(node, markerNumberProperty);

function readLink(node: InstanceNode): { annotationId: string; lastNumber: string } | undefined {
  const data = node.getPluginData?.(linkKey);
  if (!data) return;
  const [owner, annotationId, ...number] = data.split('|');
  if (owner === node.id && annotationId && number.length) return { annotationId, lastNumber: number.join('|') };
}

function writeLink(node: InstanceNode, annotationId: string, number: string) {
  node.setPluginData(linkKey, [node.id, annotationId, number].join('|'));
}

function linkedMarkers(page: PageNode) {
  return page.findAllWithCriteria({ types: ['INSTANCE'], pluginData: { keys: [linkKey] } });
}

function workingInstance(node: InstanceNode, page: PageNode) {
  if (node.removed || !isOnPage(node, page)) return false;
  for (let parent = node.parent; parent && parent.type !== 'PAGE'; parent = parent.parent) {
    if (parent.type === 'INSTANCE' || parent.type === 'COMPONENT' || parent.type === 'COMPONENT_SET') return false;
  }
  return true;
}

function writeNumber(node: InstanceNode, property: string, number: string) {
  const locked = node.locked;
  if (locked) node.locked = false;
  try { node.setProperties({ [property]: number }); }
  finally { if (locked) node.locked = true; }
}

export function flowchartNumberContext(page: PageNode, instances?: ReadonlyMap<string, InstanceNode>): AnnotationAssociation | undefined {
  const selection = page.selection;
  const markers = selection.flatMap(node => selectedFlowchartNumber(node) ?? []);
  if (!markers.length) return;
  const waiting = (label: string): AnnotationAssociation => ({ status: 'waiting', label });
  const marker = markers[0];
  if (!workingInstance(marker, page)) return waiting('请选择工作画布中的数字编号');
  const link = readLink(marker);
  if (selection.length === 1 && link) {
    const annotation = instances ? instances.get(link.annotationId) : page.findAllWithCriteria({ types: ['INSTANCE'] }).find(node => node.id === link.annotationId);
    return annotation && workingInstance(annotation, page) && annotationNumber(annotation) !== undefined
      ? { status: 'linked', label: '已同步标注编号' }
      : { status: 'missing', label: '标注已失效' };
  }
  const annotations = selection.flatMap(node => selectedAnnotation(node) ?? []);
  if (selection.length !== 2 || markers.length !== 1 || annotations.length !== 1) return waiting('请同时选中一个数字编号和一个标注');
  const annotation = annotations[0];
  if (!workingInstance(annotation, page)) return waiting('请选择工作画布中的标注');
  if (link) return waiting('此数字编号已关联，请先解除关联');
  const candidates = instances?.values() ?? linkedMarkers(page);
  for (const candidate of candidates) {
    if (readLink(candidate)?.annotationId === annotation.id && instanceNumber(candidate, markerNumberProperty) !== undefined && workingInstance(candidate, page)) {
      return waiting('此标注已关联另一个数字编号');
    }
  }
  const number = annotationNumber(annotation);
  return number?.trim() ? { status: 'ready', label: '同步后使用标注编号 ' + number } : waiting('请先填写标注编号');
}

export function syncFlowchartNumbers(page: PageNode) {
  const markers = linkedMarkers(page);
  if (!markers.length) return flowchartNumberContext(page);
  const instances = new Map(page.findAllWithCriteria({ types: ['INSTANCE'] }).map(node => [node.id, node]));
  for (const marker of markers) {
    const link = readLink(marker);
    if (!link) continue;
    const markerValue = instanceNumber(marker, markerNumberProperty);
    if (markerValue === undefined || !workingInstance(marker, page)) continue;
    const annotation = instances.get(link.annotationId);
    const annotationValue = annotationNumber(annotation ?? null);
    if (!annotation || annotationValue === undefined || !workingInstance(annotation, page)) continue;
    const annotationChanged = annotationValue.trim() !== '' && annotationValue !== link.lastNumber;
    const markerChanged = markerValue.trim() !== '' && markerValue !== link.lastNumber;
    if (!annotationChanged && !markerChanged) continue;
    const number = annotationChanged ? annotationValue : markerValue;
    if (markerValue !== number) writeNumber(marker, markerNumberProperty, number);
    if (annotationValue !== number) writeNumber(annotation, annotationNumberProperty, number);
    writeLink(marker, annotation.id, number);
  }
  return flowchartNumberContext(page, instances);
}

export async function applyFlowchartNumberLink(api: PluginAPI, page: PageNode, action: AnnotationAction, verify: () => void) {
  const markers = page.selection.flatMap(node => selectedFlowchartNumber(node) ?? []);
  const marker = markers[0];
  if (markers.length !== 1 || !workingInstance(marker, page)) throw new Error('请选择一个数字编号。');
  if (action === 'link') {
    const context = flowchartNumberContext(page);
    if (context?.status !== 'ready') throw new Error(context?.label ?? '请同时选中一个数字编号和一个标注。');
    const annotation = page.selection.flatMap(node => selectedAnnotation(node) ?? [])[0];
    const [markerComponent, annotationComponent] = await Promise.all([marker.getMainComponentAsync(), annotation.getMainComponentAsync()]);
    verify();
    if (!page.selection.some(node => selectedFlowchartNumber(node)?.id === marker.id) ||
      !page.selection.some(node => selectedAnnotation(node)?.id === annotation.id)) {
      throw new Error('关联目标已变化，请重新选择。');
    }
    const number = annotationNumber(annotation);
    const latest = flowchartNumberContext(page);
    if (markerComponent?.key !== numberComponentKey || annotationComponent?.key !== annotationComponentKey ||
      !number?.trim() || latest?.status !== 'ready') {
      throw new Error(latest?.status === 'waiting' ? latest.label : '请选择有效的数字编号和标注。');
    }
    if (instanceNumber(marker, markerNumberProperty) !== number) writeNumber(marker, markerNumberProperty, number);
    writeLink(marker, annotation.id, number);
    api.commitUndo();
    page.selection = [marker];
    return;
  }
  const link = readLink(marker);
  if (page.selection.length !== 1 || !link) throw new Error('请单选已关联的数字编号。');
  if (action === 'unlink') {
    marker.setPluginData(linkKey, '');
    api.commitUndo();
  } else {
    const annotation = await api.getNodeByIdAsync(link.annotationId);
    verify();
    if (readLink(marker)?.annotationId !== link.annotationId) throw new Error('关联目标已变化，请重新选择。');
    if (annotation?.type !== 'INSTANCE' || !workingInstance(annotation, page) || annotationNumber(annotation) === undefined) {
      throw new Error('标注已失效，可解除关联。');
    }
    page.selection = [annotation];
    api.viewport.scrollAndZoomIntoView([annotation]);
  }
}
