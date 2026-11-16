import { useEffect, useRef, useState, type ReactNode } from 'react';
import chevron from './assets/card-chevron.svg';

export function Card({ title, id, className, defaultExpanded = true, expanded: controlledExpanded, onExpandedChange, pending, anchorPrevious = false, children }: {
  title: string; id: string; className: string; defaultExpanded?: boolean; expanded?: boolean; onExpandedChange?: (expanded: boolean) => void; pending?: boolean; anchorPrevious?: boolean; children: ReactNode;
}) {
  const [localExpanded, setExpanded] = useState(defaultExpanded);
  const expanded = controlledExpanded ?? localExpanded;
  const section = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const userOpened = useRef(false);
  useEffect(() => {
    if (!expanded || !anchorPrevious || !userOpened.current) return;
    let cancelled = false;
    const frame = requestAnimationFrame(() => {
      const animations = body.current?.getAnimations() ?? [];
      void Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
        if (cancelled) return;
        const previous = section.current?.previousElementSibling;
        if (!previous) return;
        window.scrollTo({ top: window.scrollY + previous.getBoundingClientRect().bottom - 16,
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
      });
    });
    return () => { cancelled = true; cancelAnimationFrame(frame); };
  }, [expanded, anchorPrevious]);
  return <section ref={section} className={`${className} kit-card`} aria-labelledby={`${id}-title`} aria-busy={pending} data-expanded={expanded}>
    <h1 id={`${id}-title`}><button type="button" className="card-header" aria-expanded={expanded} aria-controls={`${id}-body`} onClick={() => { userOpened.current = !expanded; setExpanded(!expanded); onExpandedChange?.(!expanded); }}>
      <span>{title}</span><img className="card-chevron" src={chevron} alt="" />
    </button></h1>
    <div ref={body} className="card-collapse" inert={!expanded} aria-hidden={!expanded} id={`${id}-body`}>
      <div className="card-clip"><fieldset className="card-content" disabled={!expanded}>{children}</fieldset></div>
    </div>
  </section>;
}
