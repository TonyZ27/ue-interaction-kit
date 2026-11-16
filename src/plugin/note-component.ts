import { noteComponentKeys, noteTypes, versionPattern, validHref, type NoteDraft, type NoteSize } from '../notes';

export interface NoteBounds { x: number; y: number; width: number; height: number; transform?: Transform }

// Bounds are in the destination's local coordinates. Placement policy belongs to runtime.ts.
export async function createNote(api: PluginAPI, parent: PageNode | FrameNode | SectionNode, bounds: NoteBounds, size: NoteSize, draft: NoteDraft, assertCurrent: () => void) {
  const type = noteTypes.find(item => item.id === draft.type);
  if (!type || !versionPattern.test(draft.version)) throw new Error('请选择 Type，并填写仅含数字与小数点的版本号。');
  if (draft.href && !validHref(draft.href)) throw new Error('请填写有效的 http(s) 链接。');
  assertCurrent();
  const component = await api.importComponentByKeyAsync(noteComponentKeys[size]);
  assertCurrent();
  if (component.key !== noteComponentKeys[size]) throw new Error('Note 组件身份不匹配。');
  const fonts = new Map<string, FontName>();
  for (const text of component.findAllWithCriteria({ types: ['TEXT'] })) {
    for (const segment of text.getStyledTextSegments(['fontName'])) fonts.set(JSON.stringify(segment.fontName), segment.fontName);
  }
  await Promise.all([...fonts.values()].map(font => api.loadFontAsync(font)));
  assertCurrent();

  const color = { r: parseInt(type.color.slice(1, 3), 16) / 255, g: parseInt(type.color.slice(3, 5), 16) / 255, b: parseInt(type.color.slice(5, 7), 16) / 255 };
  const theme = (paints: readonly Paint[] | PluginAPI['mixed']): Paint[] | undefined => {
    if (!Array.isArray(paints)) return undefined;
    return paints.map(paint => {
      if (paint.type !== 'SOLID' || paint.opacity === 0 || (paint.color.r > .99 && paint.color.g > .99 && paint.color.b > .99)) return paint;
      const { boundVariables: _bindings, ...solid } = paint;
      return { ...solid, color };
    });
  };
  let instance: InstanceNode | undefined;
  api.commitUndo();
  try {
    instance = component.createInstance();
    parent.appendChild(instance);
    if (parent.type === 'FRAME' && parent.layoutMode !== 'NONE') instance.layoutPositioning = 'ABSOLUTE';
    const texts = instance.findAllWithCriteria({ types: ['TEXT'] });
    const textNamed = (name: string) => {
      const matches = texts.filter(text => text.name === name);
      if (matches.length !== 1) throw new Error(`Note 源组件字段 ${name} 不唯一或已变更。`);
      return matches[0];
    };
    const title = textNamed('title'), content = textNamed('content'), version = textNamed('Ver.'), link = textNamed('fill-link');
    title.characters = type.label;
    content.characters = draft.content;
    content.visible = Boolean(draft.content);
    version.characters = `Ver.${draft.version}`;
    if (link.parent?.type !== 'FRAME') throw new Error('Note 链接容器已变更。');
    link.parent.visible = Boolean(draft.href);
    link.hyperlink = draft.href ? { type: 'URL', value: draft.href.trim() } : null;
    for (const node of [instance, ...instance.findAll()]) {
      if ('fills' in node) { const fills = theme(node.fills); if (fills) node.fills = fills; }
      if ('strokes' in node) { const strokes = theme(node.strokes); if (strokes) node.strokes = strokes; }
    }
    instance.fills = [{ type: 'SOLID', color, opacity: .16 }];
    instance.resize(bounds.width, bounds.height);
    if (bounds.transform) instance.relativeTransform = bounds.transform;
    else { instance.x = bounds.x; instance.y = bounds.y; }
    instance.name = `Handoff Note · ${type.label} · Ver.${draft.version}`;
    instance.locked = true;
    api.commitUndo();
    return instance;
  } catch (error) {
    if (instance && !instance.removed) instance.remove();
    throw error;
  }
}
