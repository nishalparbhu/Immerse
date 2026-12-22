import { useEffect, useRef } from 'react';

let resize: ResizeObserver | undefined;

function observe(box: HTMLSpanElement, line: HTMLSpanElement) {
  resize ??= new ResizeObserver((entries) => {
    const boxes = new Set<HTMLElement>();
    for (const { target } of entries) {
      const box = target.closest<HTMLElement>('.scrolling-text');
      if (box) boxes.add(box);
    }
    const measurements = Array.from(boxes, box => ({
      box, overflow: Math.ceil((box.firstElementChild?.getBoundingClientRect().width ?? 0) - box.clientWidth),
    }));
    for (const { box, overflow } of measurements) {
      box.toggleAttribute('data-overflow', overflow > 1);
      if (overflow <= 1) continue;
      box.style.setProperty('--crawl-distance', `${-overflow}px`);
      box.style.setProperty('--crawl-time', `${Math.max(5, overflow / 28 + 2)}s`);
    }
  });
  resize.observe(box);
  resize.observe(line);
  return () => { resize?.unobserve(box); resize?.unobserve(line); };
}

export function ScrollingText({ children, className, label }: { children: string; className: string; label?: string }) {
  const viewport = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const box = viewport.current;
    const line = text.current;
    if (box && line) return observe(box, line);
  }, []);
  return <span ref={viewport} className={`${className} scrolling-text`} title={children} aria-label={label}>
    <span ref={text}>{children}</span>
  </span>;
}
