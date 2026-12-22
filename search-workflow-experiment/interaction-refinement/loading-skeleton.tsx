export function Skeleton({ className = '' }: { className?: string }) {
  return <span className={`immerse-skeleton ${className}`} aria-hidden="true" />;
}

export function LoadingTiles({ label, layout = 'shelf' }: { label: string; layout?: 'shelf' | 'grid' | 'centered' }) {
  return <div className={`tile-loading ${layout === 'centered' ? 'shelf-grid' : layout === 'shelf' ? 'shelf-skeletons' : 'full-catalogue-grid'}`}
    data-media-grid={layout === 'centered' ? '' : undefined} data-centered-media-grid={layout === 'centered' ? '' : undefined}
    role="status" aria-label={label} aria-busy="true">
    {Array.from({ length: 8 }, (_, index) => <div className="tile-loading-card" key={index} aria-hidden="true">
      <Skeleton className="tile-loading-art" />
      <span className="tile-loading-copy"><Skeleton /><Skeleton /><Skeleton /></span>
    </div>)}
  </div>;
}

export function LoadingContent({ label, variant = 'list' }: { label: string; variant?: 'list' | 'details' }) {
  return <div className={`content-loading content-loading-${variant}`} role="status" aria-label={label} aria-busy="true">
    <Skeleton /><Skeleton /><Skeleton /><Skeleton />
  </div>;
}
