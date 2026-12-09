export function cloneNativeShape(api: PluginAPI, source: ShapeWithTextNode): ShapeWithTextNode {
  try { return source.clone(); }
  catch (error) {
    if (!String(error).includes('Cloning SHAPE_WITH_TEXT nodes is not supported')) throw error;
  }
  // Verified in the ordinary Kit plugin: clone a temporary group, then ungroup
  // both original and copy. The returned layer remains SHAPE_WITH_TEXT.
  const parent = source.parent!;
  const index = parent.children.findIndex(n => n.id === source.id);
  const locked = source.locked;
  let originalGroup: GroupNode | undefined;
  let copyGroup: GroupNode | undefined;
  try {
    source.locked = false;
    try {
      originalGroup = api.group([source], parent, index);
      copyGroup = originalGroup.clone();
    } finally {
      if (originalGroup && !originalGroup.removed) api.ungroup(originalGroup);
      source.locked = locked;
    }
    if (source.parent?.id !== parent.id || parent.children.findIndex(n => n.id === source.id) !== index) {
      throw new Error('源图层层级未正确恢复，已停止插入。');
    }
    const node = api.ungroup(copyGroup).find((n): n is ShapeWithTextNode => n.type === 'SHAPE_WITH_TEXT');
    if (!node) throw new Error('未保留有效的原生 Text Shape。');
    return node;
  } catch (error) {
    if (copyGroup && !copyGroup.removed) copyGroup.remove();
    throw error;
  }
}


export const flowchartShapeScale = 3;

export async function loadShapeFonts(api: PluginAPI, source: ShapeWithTextNode) {
  const text = source.text;
  if (!text) return;
  const fonts = text.fontName === api.mixed
    ? (text.characters.length ? text.getRangeAllFontNames(0, text.characters.length) : [])
    : [text.fontName];
  await Promise.all(fonts.map(font => api.loadFontAsync(font)));
}

function scaleTextSublayer(
  api: PluginAPI,
  text: TextSublayerNode,
  scale: number,
  originalFontSize: number | PluginAPI['mixed'],
  originalRanges: (number | null)[] | null,
  originalLineHeight: LineHeight | PluginAPI['mixed'] | undefined,
) {
  const length = text.characters.length;
  if (typeof originalFontSize === 'number') {
    if (typeof text.fontSize === 'number' && Math.abs(text.fontSize - originalFontSize) < 0.01) {
      if (length > 0 && typeof text.setRangeFontSize === 'function') text.setRangeFontSize(0, length, originalFontSize * scale);
      else text.fontSize = originalFontSize * scale;
    }
  } else if (originalRanges) {
    let start = 0;
    while (start < length) {
      const base = originalRanges[start];
      let end = start + 1;
      while (end < length && originalRanges[end] === base) end++;
      if (base !== null) {
        const current = text.getRangeFontSize(start, end);
        if (typeof current === 'number' && Math.abs(current - base) < 0.01) {
          text.setRangeFontSize(start, end, base * scale);
        }
      }
      start = end;
    }
  }
  if (
    originalLineHeight &&
    originalLineHeight !== api.mixed &&
    originalLineHeight.unit === 'PIXELS' &&
    text.lineHeight !== api.mixed &&
    text.lineHeight?.unit === 'PIXELS' &&
    Math.abs(text.lineHeight.value - originalLineHeight.value) < 0.01
  ) {
    const nextLineHeight: LineHeight = { unit: 'PIXELS', value: originalLineHeight.value * scale };
    if (length > 0 && typeof text.setRangeLineHeight === 'function') text.setRangeLineHeight(0, length, nextLineHeight);
    else text.lineHeight = nextLineHeight;
  }
}

export function scaleNativeShape(api: PluginAPI, node: ShapeWithTextNode, scale = flowchartShapeScale) {
  if (scale === 1) return;
  const originalWidth = node.width;
  const originalHeight = node.height;
  const text = node.text;
  const length = text?.characters?.length ?? 0;
  const originalFontSize = text ? text.fontSize : undefined;
  const originalLineHeight = text ? text.lineHeight : undefined;
  const originalRanges = text && originalFontSize === api.mixed && length > 0 && typeof text.getRangeFontSize === 'function'
    ? Array.from({ length }, (_, index) => {
        const size = text.getRangeFontSize(index, index + 1);
        return typeof size === 'number' ? size : null;
      })
    : null;

  let rescaled = false;
  if (typeof node.rescale === 'function') {
    try {
      node.rescale(scale);
      rescaled = true;
    } catch (error) {
      if (!String(error).toLowerCase().includes('not supported')) throw error;
    }
  }
  if (!rescaled) {
    node.resize(originalWidth * scale, originalHeight * scale);
    if (typeof node.strokeWeight === 'number') node.strokeWeight *= scale;
  } else if (
    (Math.abs(node.width - originalWidth * scale) > 0.5 || Math.abs(node.height - originalHeight * scale) > 0.5) &&
    typeof node.resize === 'function'
  ) {
    node.resize(originalWidth * scale, originalHeight * scale);
  }

  if (text && originalFontSize !== undefined) {
    scaleTextSublayer(api, text, scale, originalFontSize, originalRanges, originalLineHeight);
  }
}
