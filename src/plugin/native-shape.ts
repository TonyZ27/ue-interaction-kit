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

