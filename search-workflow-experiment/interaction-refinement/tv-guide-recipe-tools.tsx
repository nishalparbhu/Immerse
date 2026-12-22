import { Action } from '../../src/prototypes/shared-homepages/components';
import { ScheduleDayPicker } from './schedule-day-picker';
import { guideDays, guideDayLabels } from './tv-guide-trial-data';
import type { GuideDay } from './tv-guide-trial-data';

const dayOptions = guideDays.map(value => ({ value, label: guideDayLabels[value] }));

export function GuideScheduleTools({ day, select, now, showReturn }: {
  day: GuideDay; select: (value: GuideDay) => void; now: () => void; showReturn: boolean;
}) {
  return <div className="guide-trial-dates">
    <ScheduleDayPicker stop="guide-schedule-day" value={day} days={dayOptions} select={select} />
    {showReturn && <Action id="guide-now" run={now}>Back to now</Action>}
  </div>;
}
