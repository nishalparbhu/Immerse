import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { GlassButton } from '../../src/ui/liquid-glass';
import { NavigationIcon } from './navigation-icons';
import { uiMessage } from '../../src/prototypes/shared-homepages/ui-language';

export function MediaStrip({ id, label, children, prepared = true }: { id: string; label: string; children: ReactNode; prepared?: boolean }) {
  const strip = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    const node = strip.current;
    if (!node || !prepared) return;
    const sync = () => {
      const { left: frame } = node.getBoundingClientRect();
      const start = frame + node.clientLeft;
      const first = node.firstElementChild?.getBoundingClientRect();
      const last = node.lastElementChild?.getBoundingClientRect();
      const multiple = Boolean(first && last && node.childElementCount > 1);
      const left = multiple && Math.min(first!.left, last!.left) < start - 2;
      const right = multiple && Math.max(first!.right, last!.right) > start + node.clientWidth + 2;
      setEdges((current) => current.left === left && current.right === right ? current : { left, right });
    };
    const observer = new ResizeObserver(sync);
    const observeTiles = () => {
      observer.disconnect();
      observer.observe(node);
      if (node.firstElementChild) observer.observe(node.firstElementChild);
      if (node.lastElementChild) observer.observe(node.lastElementChild);
    };
    const mutation = new MutationObserver(observeTiles);
    mutation.observe(node, { childList: true });
    observeTiles();
    node.addEventListener('scroll', sync, { passive: true });
    sync();
    return () => { mutation.disconnect(); observer.disconnect(); node.removeEventListener('scroll', sync); };
  }, [id, prepared]);
  function advance(direction: number) {
    const node = strip.current;
    if (!node) return;
    node.scrollBy({ left: direction * node.clientWidth * .82,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
  return <div className="media-strip-wrap">
    <div className="shelf-grid" id={id} ref={strip} data-media-strip="">{children}</div>
    {([['left', -1], ['right', 1]] as const).map(([edge, direction]) => edges[edge] &&
      <GlassButton key={edge} size="sm" pull={false} className={`media-strip-step media-strip-${edge}`} aria-label={uiMessage(edge === 'left' ? 'Scroll {label} left' : 'Scroll {label} right', { label })}
        aria-controls={id} onClick={() => advance(direction)}><NavigationIcon name={edge} /></GlassButton>)}
  </div>;
}
