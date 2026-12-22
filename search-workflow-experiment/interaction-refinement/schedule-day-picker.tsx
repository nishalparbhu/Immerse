import type { ReactNode } from 'react';
import { GlassDropdownMenu, GlassDropdownMenuContent, GlassDropdownMenuItem, GlassDropdownMenuTrigger } from '../../src/ui/liquid-glass';
import { ui } from '../../src/prototypes/shared-homepages/ui-language';

export function ScheduleDropdown({ label, stop, name, open, change, recording, pattern, frosted, children }: {
  label: string; stop: string; name: string; open?: boolean; change?: (open: boolean) => void; recording?: boolean; pattern?: string;
  frosted?: boolean; children: ReactNode;
}) {
  return <GlassDropdownMenu from="top" open={open} onOpenChange={change}>
    <GlassDropdownMenuTrigger data-stop={stop} data-ui-pattern={pattern} className="trial-action detail-dropdown-trigger" frosted={frosted}>
      {recording !== undefined && <span className="recording-dot" data-active={recording} aria-hidden="true" />}{ui(label)}<svg className="detail-dropdown-chevron" aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
    </GlassDropdownMenuTrigger>
    <GlassDropdownMenuContent align="start" className="detail-dropdown-content" aria-label={ui(name)}>{children}</GlassDropdownMenuContent>
  </GlassDropdownMenu>;
}

export function ScheduleDayPicker<T extends string | number>({ stop, value, days, select }: {
  stop: string; value: T; days: readonly { value: T; label: string }[]; select: (value: T) => void;
}) {
  const label = days.find(day => day.value === value)?.label ?? 'Day';
  return <ScheduleDropdown label={label} stop={stop} name="Schedule days" pattern="schedule-day-picker">
    {days.map(day => <GlassDropdownMenuItem key={day.value} aria-current={day.value === value || undefined}
      onSelect={() => select(day.value)}>{ui(day.label)}</GlassDropdownMenuItem>)}
  </ScheduleDropdown>;
}
