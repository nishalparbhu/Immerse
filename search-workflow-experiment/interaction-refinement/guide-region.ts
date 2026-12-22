export const guideRegions = {
  england: 'England',
  scotland: 'Scotland',
  wales: 'Wales',
  'northern-ireland': 'Northern Ireland',
  us: 'United States',
  worldwide: 'Worldwide',
} as const;

export type GuideRegion = keyof typeof guideRegions;
const key = 'immerse.guide-region';

export function guideRegion(): GuideRegion {
  try {
    const value = localStorage.getItem(key);
    if (value && Object.hasOwn(guideRegions, value)) return value as GuideRegion;
  } catch {}
  return 'england';
}

export function saveGuideRegion(value: GuideRegion) {
  try { localStorage.setItem(key, value); } catch {}
}
