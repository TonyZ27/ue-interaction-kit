import { noteComponentKeys, noteTypes, versionPattern, validHref, type NoteDraft, type NoteSize } from '../notes';

export interface NoteBounds { x: number; y: number; width: number; height: number; transform?: Transform }

function validateNoteDraft(draft: NoteDraft) {
  const type = noteTypes.find(item => item.id === draft.type);
  if (!type || !versionPattern.test(draft.version)) throw new Error('请选择 Type，并填写仅含数字与小数点的版本号。');
  if (draft.href && !validHref(draft.href)) throw new Error('请填写有效的 http(s) 链接。');
  return type;
}

const fontKey = (font: FontName) => JSON.stringify(font);
const normalizeStyle = (style: string) => style.toLowerCase().replace(/[ -]/g, '');
const weightOrder = ['thin', 'extralight', 'light', 'regular', 'medium', 'semibold', 'bold', 'extrabold', 'black'];
const weight = (style: string) => {
  const index = weightOrder.indexOf(normalizeStyle(style));
  return index === -1 ? 3 : index;
};

function noteTextFonts(api: PluginAPI, text: TextNode): FontName[] {
  if (text.fontName && text.fontName !== api.mixed) return [text.fontName];
  return text.getStyledTextSegments(['fontName']).map(segment => segment.fontName);
}

async function loadNoteFonts(api: PluginAPI, root: ComponentNode | InstanceNode) {
  const { title, content, version, link } = findNoteFields(root);
  const fonts = new Map([title, content, version, link].flatMap(text => noteTextFonts(api, text).map(font => [fontKey(font), font])));
  const replacements = new Map<string, FontName>();
  let available: Font[] | undefined;
  for (const [key, font] of fonts) {
    try {
      await api.loadFontAsync(font);
    } catch {
      available ??= await api.listAvailableFontsAsync();
      const candidates = available.map(entry => entry.fontName).filter(item =>
        fontKey(item) !== key,
      );
      const familyRank = (item: FontName) => item.family === font.family && /^Noto Sans(?: |$)/i.test(item.family) ? 0 :
        /^Noto Sans(?: (?:CJK )?SC)?$/i.test(item.family) ? 1 : /^Noto Sans /i.test(item.family) ? 2 : ['Inter', 'Arial', 'Roboto'].includes(item.family) ? 3 : 4;
      candidates.sort((a, b) => familyRank(a) - familyRank(b) ||
        Number(/italic|oblique/i.test(a.style)) - Number(/italic|oblique/i.test(b.style)) ||
        Math.abs(weight(a.style) - weight(font.style)) - Math.abs(weight(b.style) - weight(font.style)));
      for (const candidate of candidates) {
        try {
          await api.loadFontAsync(candidate);
          replacements.set(key, candidate);
          break;
        } catch { /* Try the next available family or style. */ }
      }
      if (!replacements.has(key)) throw new Error('没有可用的 Note 字体，请在 Figma 中启用 Noto Sans 或 Inter 后重试。');
    }
  }
  return replacements;
}

function findNoteFields(instance: ComponentNode | InstanceNode) {
  const texts = instance.findAllWithCriteria({ types: ['TEXT'] });
  const textNamed = (name: string) => {
    const matches = texts.filter(text => text.name === name);
    if (matches.length !== 1) throw new Error(`Note 源组件字段 ${name} 不唯一或已变更。`);
    return matches[0];
  };
  const link = textNamed('fill-link');
  if (link.parent?.type !== 'FRAME') throw new Error('Note 链接容器已变更。');
  return { title: textNamed('title'), content: textNamed('content'), version: textNamed('Ver.'), link, linkFrame: link.parent };
}

function applyNoteDraft(api: PluginAPI, instance: InstanceNode, draft: NoteDraft, replacements: ReadonlyMap<string, FontName>) {
  const type = validateNoteDraft(draft);
  const color = { r: parseInt(type.color.slice(1, 3), 16) / 255, g: parseInt(type.color.slice(3, 5), 16) / 255, b: parseInt(type.color.slice(5, 7), 16) / 255 };
  const theme = (paints: readonly Paint[] | PluginAPI['mixed']): Paint[] | undefined => {
    if (!Array.isArray(paints)) return undefined;
    return paints.map(paint => {
      if (paint.type !== 'SOLID' || paint.opacity === 0 || (paint.color.r > .99 && paint.color.g > .99 && paint.color.b > .99)) return paint;
      const { boundVariables: _bindings, ...solid } = paint;
      return { ...solid, color };
    });
  };
  const { title, content, version, link, linkFrame } = findNoteFields(instance);
  for (const text of [title, content, version, link]) {
    const fonts = noteTextFonts(api, text);
    const missing = fonts.find(font => replacements.has(fontKey(font)));
    // A whole-field font override can replace a missing font before editing characters.
    if (missing) text.fontName = replacements.get(fontKey(missing))!;
  }
  title.characters = type.label;
  content.characters = draft.content;
  content.visible = Boolean(draft.content);
  version.characters = `Ver.${draft.version}`;
  linkFrame.visible = Boolean(draft.href);
  link.hyperlink = draft.href ? { type: 'URL', value: draft.href.trim() } : null;
  for (const node of [instance, ...instance.findAll()]) {
    if ('fills' in node) { const fills = theme(node.fills); if (fills) node.fills = fills; }
    if ('strokes' in node) { const strokes = theme(node.strokes); if (strokes) node.strokes = strokes; }
  }
  instance.fills = [{ type: 'SOLID', color, opacity: .16 }];
  instance.name = `Handoff Note · ${type.label} · Ver.${draft.version}`;
}

export function readNoteDraft(instance: InstanceNode): NoteDraft {
  const { title, content, version, link, linkFrame } = findNoteFields(instance);
  const type = noteTypes.find(item => item.label === title.characters)?.id ?? 'Update';
  const rawVersion = version.characters.replace(/^Ver\.\s*/i, '');
  return {
    type,
    version: versionPattern.test(rawVersion) ? rawVersion : '',
    content: content.visible ? content.characters : '',
    href: linkFrame.visible && link.hyperlink && typeof link.hyperlink === 'object' && link.hyperlink.type === 'URL' ? link.hyperlink.value : '',
  };
}

// Bounds are in the destination's local coordinates. Placement policy belongs to runtime.ts.
export async function createNote(api: PluginAPI, parent: PageNode | FrameNode | SectionNode, bounds: NoteBounds, size: NoteSize, draft: NoteDraft, assertCurrent: () => void) {
  validateNoteDraft(draft);
  assertCurrent();
  const component = await api.importComponentByKeyAsync(noteComponentKeys[size]);
  assertCurrent();
  if (component.key !== noteComponentKeys[size]) throw new Error('Note 组件身份不匹配。');
  const replacements = await loadNoteFonts(api, component);
  assertCurrent();

  let instance: InstanceNode | undefined;
  api.commitUndo();
  try {
    instance = component.createInstance();
    parent.appendChild(instance);
    if (parent.type === 'FRAME' && parent.layoutMode !== 'NONE') instance.layoutPositioning = 'ABSOLUTE';
    applyNoteDraft(api, instance, draft, replacements);
    instance.resize(bounds.width, bounds.height);
    if (bounds.transform) instance.relativeTransform = bounds.transform;
    else { instance.x = bounds.x; instance.y = bounds.y; }
    instance.locked = true;
    api.commitUndo();
    return instance;
  } catch (error) {
    if (instance && !instance.removed) instance.remove();
    throw error;
  }
}

export async function updateNoteInstance(api: PluginAPI, instance: InstanceNode, draft: NoteDraft, assertCurrent: () => void) {
  validateNoteDraft(draft);
  assertCurrent();
  const replacements = await loadNoteFonts(api, instance);
  assertCurrent();
  const wasLocked = instance.locked;
  api.commitUndo();
  try {
    if (wasLocked) instance.locked = false;
    applyNoteDraft(api, instance, draft, replacements);
  } finally {
    if (!instance.removed) instance.locked = wasLocked;
  }
  api.commitUndo();
  return instance;
}
