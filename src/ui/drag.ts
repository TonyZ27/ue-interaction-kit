import { useEffect, useRef } from 'react';
import type { DragEvent } from 'react';

export function usePanelDrag(onDragStartCheck?: () => boolean) {
  const cancelled = useRef(false);
  const dragging = useRef(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (dragging.current && event.key === 'Escape') cancelled.current = true;
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  function start(event: DragEvent, label: string, disabled: boolean) {
    if (disabled || (onDragStartCheck && !onDragStartCheck())) {
      event.preventDefault();
      return;
    }
    cancelled.current = false;
    dragging.current = true;
    if (event.dataTransfer) {
      event.dataTransfer.setData('text/plain', label);
      event.dataTransfer.effectAllowed = 'copy';
    }
  }

  function end(event: DragEvent, disabled: boolean, onDrop?: (clientX: number, clientY: number) => void) {
    const wasCancelled = cancelled.current;
    cancelled.current = false;
    dragging.current = false;
    if (disabled || wasCancelled || !onDrop) return;
    if (event.clientX >= 0 && event.clientX <= window.innerWidth && event.clientY >= 0 && event.clientY <= window.innerHeight) return;
    onDrop(event.clientX, event.clientY);
  }

  return { start, end };
}
