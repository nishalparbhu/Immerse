import { useState, type CSSProperties } from 'react';
import { art } from '../../src/prototypes/shared-homepages/catalogue';
import { GlassButton, GlassTabs } from '../../src/ui/liquid-glass';
import { NavigationIcon } from './navigation-icons';

const finishes = [{ value: 'clear', label: 'Clear' }, { value: 'frosted', label: 'Frosted' }] as const;
const samples = [
  { name: 'Sapphire', hue: '#194db8', tint: .64, fill: '#1544ad', rim: '#a2c6ff9e', shine: '#b4d4ff62', note: 'A saturated blue lens with a bright, rounded edge.' },
  { name: 'Ice Blue', hue: '#246fbe', tint: .46, fill: '#185d9b', rim: '#d5ecffbf', shine: '#e1f6ff90', note: 'A lighter tint with a sharp, cool highlight.' },
  { name: 'Deep Ocean', hue: '#092970', tint: .78, fill: '#102b71', rim: '#779de7b3', shine: '#668fe458', note: 'A deeper blue with restrained reflections.' },
  { name: 'Electric Blue', hue: 'var(--electric-blue-tint)', tint: .7, fill: 'var(--electric-blue-fill)', rim: 'var(--electric-blue-rim)', shine: 'var(--electric-blue-shine)', note: 'A vivid blue center and a brighter outer rim.' },
  { name: 'Blue Smoke', hue: '#32598d', tint: .64, fill: '#2a4876', rim: '#b1c4ebab', shine: '#b6cbeb5e', note: 'A softer, desaturated blue for busy artwork.' },
  { name: 'Blue Prism', hue: '#263dc4', tint: .53, fill: '#2736a5', rim: '#aeb8ffb3', shine: '#93c4ff9c', note: 'An indigo lens with a cool blue edge reflection.' },
] as const;

export function WatchGlassLab({ home }: { home: string }) {
  const [finish, setFinish] = useState<'clear' | 'frosted'>('clear');
  const [pressed, setPressed] = useState('');
  return <main className="watch-glass-lab" data-finish={finish}>
    <header className="watch-glass-header">
      <a href={home}>Immerse</a>
      <h1>Blue Watch buttons</h1>
      <GlassTabs aria-label="Glass finish" options={finishes} value={finish} onValueChange={setFinish} />
    </header>
    <div className="watch-glass-grid" style={{ '--sample-art': `url(${art('tide')})` } as CSSProperties}>
      {samples.map(({ name, hue, tint, fill, rim, shine, note }) => <section key={name} className="watch-glass-example">
        <div className="watch-glass-art" data-glass-tone-example={name} style={{ '--glass-tint': hue, '--sample-fill': fill,
          '--sample-cover': `${Math.round(tint * 100)}%`, '--sample-rim': rim, '--sample-shine': shine } as CSSProperties}>
          <GlassButton className="watch-glass-sample" size="lg" tint={finish === 'frosted' ? Math.min(.92, tint + .12) : tint}
            icon={<NavigationIcon name="play" />} iconPosition="start" onClick={() => setPressed(name)}>Watch</GlassButton>
          <GlassButton className="watch-glass-sample watch-glass-icon" size="lg" tint={finish === 'frosted' ? Math.min(.92, tint + .12) : tint}
            aria-label={`Play · ${name}`} onClick={() => setPressed(name)}><NavigationIcon name="play" /></GlassButton>
        </div>
        <h2>{name}</h2>
        <p>{note}</p>
      </section>)}
    </div>
    <p role="status" className="watch-glass-feedback">{pressed && `Pressed ${pressed}`}</p>
  </main>;
}
