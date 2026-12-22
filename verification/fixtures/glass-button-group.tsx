import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { GlassButtonGroup, GlassButtonGroupItem, GlassFinishContext, initializeGlassRenderer } from '../../src/ui/liquid-glass';
import { initGlassFinish, readGlassFinish } from '../../search-workflow-experiment/interaction-refinement/glass-finish';

function Fixture() {
  const [density, choose] = useState('Compact');
  return <GlassFinishContext.Provider value={readGlassFinish()}>
    <main style={{ padding: 32 }}>
      <GlassButtonGroup data-stop="glass-density-fixture" aria-label="Display density">
        {['Compact', 'Comfortable'].map(label => <GlassButtonGroupItem key={label}
          aria-pressed={density === label} onClick={() => choose(label)}>{label}</GlassButtonGroupItem>)}
      </GlassButtonGroup>
    </main>
  </GlassFinishContext.Provider>;
}

initGlassFinish();
initializeGlassRenderer();
createRoot(document.getElementById('app')!).render(<Fixture />);
