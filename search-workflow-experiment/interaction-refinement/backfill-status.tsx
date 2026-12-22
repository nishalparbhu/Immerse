import { useEffect, useState } from 'react';
import { Surface } from '../../src/prototypes/shared-homepages/components';
import { ui } from '../../src/prototypes/shared-homepages/ui-language';
import { GlassButton } from '../../src/ui/liquid-glass';
import { catalogueBase } from './full-media';
import { Skeleton } from './loading-skeleton';

type Progress = { total: number; processed: number; remaining: number; etaSeconds?: number; matched?: number; perHour?: number };

const failureLabels = {
  'rate-limit': 'Request throttled', 'access-denied': 'Access denied', 'not-found': 'Source item not found',
  'request-failed': 'Source request failed', timeout: 'Request timed out', connection: 'Connection failed',
  'no-video': 'No video detected', 'invalid-response': 'Invalid source response', unrecorded: 'Original error unavailable',
};

const failureStages = {
  guide: 'Guide check', 'movie-stream': 'Movie stream', 'episode-stream': 'Episode stream', 'episode-list': 'Series episode list',
};

type ProcessingFailure = {
  stage: keyof typeof failureStages; id: string; title: string; reason: keyof typeof failureLabels;
  status: number | null; failedAt: number; retryAt: number; recoveredAt: number | null;
};

type Report = {
  state: 'running' | 'complete' | 'unavailable'; updatedAt?: number;
  streamChecks?: 'running' | 'paused' | 'unavailable';
  movies?: { editions: number; measured: number };
  episodes?: { editions: number; measured: number; providerEpisodes: number };
  series?: { editions: number; inventoriesCurrent: number; withEpisodes: number };
  grouping?: { groups: number; groupedEditions: number };
  failures?: ProcessingFailure[];
  progress?: {
    movies?: Progress; episodes?: Progress; seriesInventory?: Progress;
    titlesCleaned?: { movies?: Progress; series?: Progress };
    identityReview?: { movies?: Progress; series?: Progress };
  };
};

function useProcessingStatus<T>(endpoint: string) {
  const [report, setReport] = useState<T>();
  const [stale, setStale] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch(`${catalogueBase}/${endpoint}`, { cache: 'no-store', credentials: 'omit',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) });
        if (!response.ok) throw new Error();
        const next = await response.json() as T;
        if (!controller.signal.aborted) { setReport(next); setStale(false); }
      } catch {
        if (!controller.signal.aborted) setStale(true);
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 30_000);
    return () => { window.clearInterval(timer); controller.abort(); };
  }, [endpoint]);
  return { report, stale };
}

function counts(processed: number, total: number): Progress {
  return { processed, total, remaining: Math.max(0, total - processed) };
}

function estimatedTime(locale: string, seconds: number) {
  const [unit, size] = seconds >= 86400 ? ['day', 86400] as const :
    seconds >= 3600 ? ['hour', 3600] as const : ['minute', 60] as const;
  return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long', maximumSignificantDigits: 2 })
    .format(Math.max(1, Math.ceil(seconds / size)));
}

function ProgressRow({ label, value, locale, showEta, showRate = showEta, pendingEstimate = false }: {
  label: string; value?: Progress; locale: string; showEta?: boolean; showRate?: boolean; pendingEstimate?: boolean;
}) {
  if (!value) return null;
  const number = new Intl.NumberFormat(locale);
  return <><dt>{ui(label)}</dt><dd>
    <span>{number.format(value.processed)} / {number.format(value.total)}</span>
    {value.remaining > 0 && <small>{ui('Remaining')}{' '}{number.format(value.remaining)}</small>}
    {value.matched !== undefined && <small>{ui('Matched')}{' '}{number.format(value.matched)}</small>}
    {showRate && value.perHour !== undefined && <small>{ui('Checks per hour')}{' '}{number.format(Math.round(value.perHour))}</small>}
    {showEta && value.remaining > 0 && (value.etaSeconds ?
      <small>{ui('Estimated processing time')}{' '}{estimatedTime(locale, value.etaSeconds)}</small> :
      pendingEstimate && <small>{ui('Estimating time remaining')}</small>)}
  </dd></>;
}

function RecentFailures({ failures, locale }: { failures?: ProcessingFailure[]; locale: string }) {
  if (!failures?.length) return null;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  return <div className="backfill-failures">
    <h3>{ui('Recent failures')}</h3>
    <ul>{failures.map(failure => <li key={`${failure.stage}:${failure.id}`}>
      <strong>{failure.title || failure.id}</strong>
      <small>{ui(failureStages[failure.stage])}{' · '}{ui(failureLabels[failure.reason])}
        {failure.status && <> (HTTP {failure.status})</>}</small>
      <small>{date.format(failure.failedAt * 1000)}{' · '}
        {failure.recoveredAt ? ui('Recovered') : <>
          {ui('Next retry')}{' '}{date.format(failure.retryAt * 1000)}
        </>}</small>
    </li>)}</ul>
  </div>;
}

const processingJobs = [
  { id: 'vod', title: 'VOD processing', description: 'Groups editions and fills in stream details, titles and artwork.' },
  { id: 'live', title: 'Live TV and Catch-up', description: 'Refreshes TV guides, channel logos and replay availability.' },
] as const;

export function BackfillStatus({ connected }: { connected: boolean }) {
  const [expanded, setExpanded] = useState<typeof processingJobs[number]>();
  return <div className="settings-jobs">
    {processingJobs.map(job => {
      const open = expanded === job;
      const action = ui(open ? 'Hide status' : 'View status');
      return <section key={job.id} className="interaction-setting" aria-labelledby={`settings-job-${job.id}`}>
        <div><h2 id={`settings-job-${job.id}`}>{ui(job.title)}</h2><p>{ui(job.description)}</p></div>
        <GlassButton className="trial-action" data-stop={`settings-status-${job.id}`} material="clear" pull={false}
          aria-label={`${action} · ${ui(job.title)}`} aria-expanded={open} aria-controls="settings-job-report"
          onClick={() => setExpanded(open ? undefined : job)}>{action}</GlassButton>
      </section>;
    })}
    <div id="settings-job-report" hidden={!expanded}>
      {expanded && <Surface className="settings-job-card">
        <div key={expanded.id} className="settings-job-scroll" role="region" aria-labelledby="settings-job-report-heading"
          tabIndex={0} data-stop="settings-job-report">
          <h2 id="settings-job-report-heading">{ui(expanded.title)}</h2>
          {connected ? expanded.id === 'vod' ? <VodProcessingStatus /> : <LiveProcessingStatus /> :
            <p role="status">{ui('Status unavailable')}</p>}
        </div>
      </Surface>}
    </div>
  </div>;
}

function VodProcessingStatus() {
  const { report, stale } = useProcessingStatus<Report>('backfill');
  const locale = document.documentElement.lang;
  const number = new Intl.NumberFormat(locale);
  const date = report?.updatedAt ? new Date(report.updatedAt * 1000) : undefined;
  const progress = report?.progress;
  const isCurrent = Boolean(date && !stale && Date.now() - date.getTime() <= 180_000);
  const showEta = isCurrent && report?.state === 'running' && report.streamChecks === 'running';
  const state = report?.state === 'running' && !isCurrent ? 'Last reported running' :
    report?.state === 'running' ? 'Backfill running' : report?.state === 'complete' ? 'Backfill pass complete' : 'Status unavailable';
  return <div className="backfill-progress" aria-busy={!report && !stale}>
      {!report ? (stale ? <p role="status">{ui('Status unavailable')}</p> : <Skeleton className="backfill-loading" />) : <>
        <div className="backfill-progress-heading">
          <strong role="status">{ui(state)}</strong>
          {date && <time dateTime={date.toISOString()}>{new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date)}</time>}
        </div>
        {report.state === 'running' && report.streamChecks === 'paused' && <p>{ui('Stream checks are paused for playback.')}</p>}
        {report.state === 'running' && report.streamChecks === 'unavailable' && <p>{ui('The latest stream checks failed. Provider metadata can still update.')}</p>}
        {(progress || report.movies || report.episodes || report.series) && <dl>
          <ProgressRow label="Movie names cleaned" value={progress?.titlesCleaned?.movies} locale={locale} />
          <ProgressRow label="Series names cleaned" value={progress?.titlesCleaned?.series} locale={locale} />
          <ProgressRow label="Movie identities checked" value={progress?.identityReview?.movies} locale={locale} />
          <ProgressRow label="Series identities checked" value={progress?.identityReview?.series} locale={locale} />
          <ProgressRow label="Movies inspected" value={progress?.movies ?? (report.movies && counts(report.movies.measured, report.movies.editions))}
            locale={locale} showEta={showEta} pendingEstimate />
          <ProgressRow label="Series episode lists checked" value={progress?.seriesInventory ?? (report.series && counts(report.series.inventoriesCurrent, report.series.editions))}
            locale={locale} />
          <ProgressRow label="Discovered episodes inspected" value={progress?.episodes ?? (report.episodes && counts(report.episodes.measured, report.episodes.editions))}
            locale={locale} showEta={showEta} pendingEstimate />
          {report.episodes && <><dt>{ui('Episodes with provider metadata')}</dt><dd>{number.format(report.episodes.providerEpisodes)}</dd></>}
          {report.grouping && <><dt>{ui('Titles with multiple versions')}</dt><dd>{number.format(report.grouping.groups)}</dd></>}
        </dl>}
        <RecentFailures failures={report.failures} locale={locale} />
        {date && (stale || Date.now() - date.getTime() > 180_000) && <p>{ui('Showing the last available update.')}</p>}
      </>}
    </div>;
}

function LiveProcessingStatus() {
  const { report, stale } = useProcessingStatus<{ state: 'running' | 'partial' | 'complete' | 'unavailable'; updatedAt?: number;
    logos?: number; publishedGuides?: number; providerChannels?: number; replayListings?: number; checked?: number; failed?: number;
    publicGuidePartial?: boolean; providerUnavailable?: boolean;
    failures?: ProcessingFailure[];
    progress?: { channelReview?: Progress; providerGuideReview?: Progress; catchupReview?: Progress; stationMatches?: number;
      freshGuideChannels?: number; catchupChannelsWithReplays?: number; guideChecksPerMinute?: number } }>('live-processing');
  const locale = document.documentElement.lang;
  const number = new Intl.NumberFormat(locale);
  const date = report?.updatedAt ? new Date(report.updatedAt * 1000) : undefined;
  const progress = report?.progress;
  const facts = [['Stations matched', progress?.stationMatches], ['Channel logos', report?.logos], ['Public TV guides', report?.publishedGuides],
    ['Current provider guides', progress?.freshGuideChannels ?? report?.providerChannels],
    ['Channels with available replays', progress?.catchupChannelsWithReplays], ['Replay listings', report?.replayListings],
    ['Guide checks in last batch', report?.checked], ['Failed guide checks in last batch', report?.failed],
    ['Guide checks per minute in last batch', progress?.guideChecksPerMinute === undefined ? undefined :
      Math.round(progress.guideChecksPerMinute)]] as const;
  return <div className="backfill-progress" aria-busy={!report && !stale}>
      {!report ? (stale ? <p role="status">{ui('Status unavailable')}</p> : <Skeleton className="backfill-loading" />) : <>
        <div className="backfill-progress-heading">
          <strong role="status">{ui({ running: 'Refresh running', partial: 'Last refresh incomplete', complete: 'Refresh complete', unavailable: 'Status unavailable' }[report.state])}</strong>
          {date && <time dateTime={date.toISOString()}>{new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date)}</time>}
        </div>
        {report.state === 'partial' && report.publicGuidePartial && !report.providerUnavailable && !report.failed &&
          <p>{ui('Some public guide feeds were unavailable.')}</p>}
        {(progress || facts.some(([, value]) => value !== undefined)) && <dl>
          <ProgressRow label="Channel names and logos checked" value={progress?.channelReview} locale={locale} />
          <ProgressRow label="Provider guides checked" value={progress?.providerGuideReview} locale={locale} />
          <ProgressRow label="Catch-up channels checked" value={progress?.catchupReview} locale={locale} showEta={!stale} showRate={false} />
          {facts.map(([label, value]) => value === undefined ? null :
            <div key={label} style={{ display: 'contents' }}><dt>{ui(label)}</dt><dd>{number.format(value)}</dd></div>)}
        </dl>}
        <RecentFailures failures={report.failures} locale={locale} />
        {stale && date && <p>{ui('Showing the last available update.')}</p>}
      </>}
    </div>;
}
