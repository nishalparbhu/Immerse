import { createContext, createElement, useContext, useEffect, useRef, useState } from 'react';
import { GlassDropdownMenu as Menu, GlassDropdownMenuContent as Content } from './vendor/liquid-glass/glass-dropdown-menu';
import { GlassDropdownMenuTrigger as MenuTrigger } from './vendor/liquid-glass/glass-dropdown-menu';
import type { GlassDropdownMenuProps, GlassDropdownMenuContentProps, GlassDropdownMenuTriggerProps } from './vendor/liquid-glass/glass-dropdown-menu';
import { GlassPopoverContent as PopoverContent, GlassPopoverTrigger as PopoverTrigger } from './vendor/liquid-glass/glass-popover';
import type { GlassPopoverContentProps, GlassPopoverTriggerProps } from './vendor/liquid-glass/glass-popover';
import { GlassButtonGroup as ButtonGroup } from './vendor/liquid-glass/glass-button-group';
import type { GlassButtonGroupProps } from './vendor/liquid-glass/glass-button-group';
import { getGlassEngine } from './vendor/liquid-glass/engine';

export { GlassBadge } from './vendor/liquid-glass/glass-badge';
export { GlassButton } from './vendor/liquid-glass/glass-button';
export { GlassButtonGroupItem } from './vendor/liquid-glass/glass-button-group';
export { GlassCard } from './vendor/liquid-glass/glass-card';
export { GlassTabs } from './vendor/liquid-glass/glass-tabs';
export { GlassSearch } from './vendor/liquid-glass/glass-search';
export { GlassStyles } from './vendor/liquid-glass/glass-layer';
export { GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogTitle } from './vendor/liquid-glass/glass-dialog';
export { GlassDropdownMenuItem } from './vendor/liquid-glass/glass-dropdown-menu';
export { GlassPopover, GlassPopoverClose, GlassPopoverDescription, GlassPopoverTitle } from './vendor/liquid-glass/glass-popover';
export { GlassToast, GlassToastDescription, GlassToaster, GlassToastTitle, toast } from './vendor/liquid-glass/glass-toast';

export function initializeGlassRenderer() {
  const canvas = HTMLCanvasElement.prototype;
  const getContext = canvas.getContext;
  canvas.getContext = function (this: HTMLCanvasElement, type: string, options?: WebGLContextAttributes) {
    if (type !== 'webgl2') return Reflect.apply(getContext, this, [type, options]);
    const context: WebGL2RenderingContext | null = Reflect.apply(getContext, this, [type, { ...options, failIfMajorPerformanceCaveat: true }]);
    const debug = context?.getExtension('WEBGL_debug_renderer_info');
    const renderer = debug && context?.getParameter(debug.UNMASKED_RENDERER_WEBGL);
    if (typeof renderer === 'string' && /swiftshader|llvmpipe|lavapipe|software|basic render driver/i.test(renderer)) {
      context?.getExtension('WEBGL_lose_context')?.loseContext();
      return null;
    }
    return context;
  } as typeof getContext;
  try {
    return Boolean(getGlassEngine());
  } finally {
    canvas.getContext = getContext;
  }
}

type ChangeDetails = Parameters<NonNullable<GlassDropdownMenuProps['onOpenChange']>>[1];
type OpenMenu = { close: (superseded: boolean) => void; mark: () => void };
let active: OpenMenu | undefined;
let closing: { owner: OpenMenu; time: number } | undefined;
const MenuSurface = createContext<{ superseded: boolean; overlay?: 'center' | 'edge' }>({ superseded: false });
export const GlassFinishContext = createContext<'clear' | 'frosted'>('clear');

export function dismissGlassDropdown() { active?.close(false); }

type ImmerseMenuProps = GlassDropdownMenuProps & { presentation?: 'overlay' | 'attached' };

export function GlassDropdownMenu({ open, defaultOpen, onOpenChange, children, modal = false, presentation = 'overlay', over, ...props }: ImmerseMenuProps) {
  const [shown, setShown] = useState(Boolean(defaultOpen));
  const [superseded, setSuperseded] = useState(false);
  const details = useRef<ChangeDetails>();
  const callback = useRef(onOpenChange);
  callback.current = onOpenChange;
  const owner = useRef<OpenMenu>({
    close(next) {
      setSuperseded(next);
      setShown(false);
      if (active === owner.current) active = undefined;
      if (details.current) callback.current?.(false, details.current);
    },
    mark: () => setSuperseded(true),
  });
  useEffect(() => () => { if (active === owner.current) active = undefined; }, []);

  function change(next: boolean, event: ChangeDetails) {
    if (next) {
      if (active && active !== owner.current) active.close(true);
      if (closing && closing.owner !== owner.current && performance.now() - closing.time < 350) closing.owner.mark();
      active = owner.current;
      setSuperseded(false);
      details.current = event;
    } else if (active === owner.current) {
      closing = { owner: owner.current, time: performance.now() };
      active = undefined;
    }
    setShown(next);
    onOpenChange?.(next, event);
  }

  const overlay = presentation === 'overlay' ? over ?? 'center' : undefined;
  return createElement(Menu, { ...props, over: overlay, modal, open: !superseded && (open ?? shown), onOpenChange: change },
    createElement(MenuSurface.Provider, { value: { superseded, overlay } }, children));
}

export function GlassDropdownMenuContent(props: GlassDropdownMenuContentProps) {
  const { superseded, overlay } = useContext(MenuSurface);
  const state = { ...props, 'data-immerse-menu': '', 'data-superseded': superseded || undefined,
    'data-immerse-overlay': props.sideOffset === undefined ? overlay : undefined };
  return createElement(Content, state);
}

function frostedTrigger(frosted: boolean) {
  return frosted ? { 'data-immerse-frost-anchor': '', 'data-glass-fill': '' } : {};
}

export function GlassDropdownMenuTrigger({ frosted, ...props }: GlassDropdownMenuTriggerProps & { frosted?: boolean }) {
  const finish = useContext(GlassFinishContext);
  return createElement(MenuTrigger, { ...props, ...frostedTrigger(frosted ?? (finish === 'frosted' && !props.asChild)) });
}

export function GlassPopoverTrigger({ frosted = false, ...props }: GlassPopoverTriggerProps & { frosted?: boolean }) {
  return createElement(PopoverTrigger, { ...props, ...frostedTrigger(frosted) });
}

export function GlassButtonGroup(props: Omit<GlassButtonGroupProps, 'material'>) {
  const finish = useContext(GlassFinishContext);
  const options = {
    ...props,
    material: finish === 'frosted' ? 'tinted' as const : 'clear' as const,
    'data-immerse-glass-button-group': '',
    'data-immerse-frost-anchor': finish === 'frosted' ? '' : undefined,
  };
  return createElement(ButtonGroup, options);
}

export function GlassPopoverContent(props: GlassPopoverContentProps) {
  const state = { ...props, 'data-immerse-overlay': props.sideOffset === undefined ? props.over ?? 'center' : undefined };
  return createElement(PopoverContent, state);
}
