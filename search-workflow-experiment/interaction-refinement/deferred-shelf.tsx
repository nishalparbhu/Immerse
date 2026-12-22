import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

const pending = new WeakMap<Element, () => void>();
const stripObservers = new WeakMap<Element, IntersectionObserver>();
const shelves = new Map<Element, () => void>();
let scheduled = 0;

function prepareNearbyShelves() {
  if (scheduled) return;
  scheduled = requestAnimationFrame(() => {
    scheduled = 0;
    const margin = innerHeight * 1.15;
    const nearby = [...shelves].filter(([node]) => {
      const { top, bottom } = node.getBoundingClientRect();
      return bottom >= -margin && top <= innerHeight + margin;
    });
    for (const [node, prepare] of nearby) {
      shelves.delete(node);
      prepare();
    }
  });
}

export function watchVisibility(node: Element, prepare: () => void, strip?: Element | null) {
  if (!strip) {
    if (!shelves.size) {
      window.addEventListener('scroll', prepareNearbyShelves, { passive: true });
      window.addEventListener('resize', prepareNearbyShelves);
    }
    shelves.set(node, prepare);
    prepareNearbyShelves();
    return () => {
      shelves.delete(node);
      if (!shelves.size) {
        window.removeEventListener('scroll', prepareNearbyShelves);
        window.removeEventListener('resize', prepareNearbyShelves);
      }
    };
  }
  let horizontal = stripObservers.get(strip);
  if (!horizontal) {
    horizontal = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) pending.get(entry.target)?.();
    }, { root: strip, rootMargin: '0px 100%' });
    stripObservers.set(strip, horizontal);
  }
  pending.set(node, prepare);
  horizontal.observe(node);
  return () => { pending.delete(node); horizontal.unobserve(node); };
}

export function DeferredShelf({ id, label, defer, children }: {
  id: string; label: string; defer: boolean; children: (ready: boolean) => ReactNode;
}) {
  const shelf = useRef<HTMLElement>(null);
  const [prepared, setPrepared] = useState(false);
  const ready = prepared || !defer;
  useEffect(() => {
    const node = shelf.current;
    if (!node || ready) return;
    return watchVisibility(node, () => setPrepared(true));
  }, [ready]);
  return <section ref={shelf} className="shelf" data-section={id} data-shelf-prepared={ready}
    aria-labelledby={`shelf-heading-${id}`} onFocusCapture={ready ? undefined : () => setPrepared(true)}>
    <div className="shelf-heading"><h2 id={`shelf-heading-${id}`}>{label}</h2></div>
    {children(ready)}
  </section>;
}
