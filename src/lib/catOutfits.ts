// Outfits for the Cat theme: each streak badge also unlocks one. The user picks which to wear.

export interface CatOutfit {
  id: string          // picture: public/cats/outfits/<id>.webp
  name: string
  threshold: number   // the streak badge that unlocks it (see badges.ts)
}

export const OUTFITS: CatOutfit[] = [
  { id: 'sprout',      name: 'Leaf sprout',    threshold: 3 },
  { id: 'scarf',       name: 'Red scarf',      threshold: 7 },
  { id: 'firefighter', name: 'Firefighter',    threshold: 14 },
  { id: 'explorer',    name: 'Explorer',       threshold: 21 },
  { id: 'graduate',    name: 'Graduate',       threshold: 30 },
  { id: 'cape',        name: 'Superhero cape', threshold: 45 },
  { id: 'knight',      name: 'Knight',         threshold: 60 },
  { id: 'wizard',      name: 'Wizard',         threshold: 90 },
  { id: 'astronaut',   name: 'Astronaut',      threshold: 180 },
  { id: 'laurel',      name: 'Golden laurel',  threshold: 365 },
]

/** Off until all ten pictures are in public/cats/outfits; the wardrobe stays hidden until then */
export const OUTFITS_READY = false

/** Once a badge has been earned its outfit stays, even if old entries are later deleted */
export function isUnlocked(o: CatOutfit, best: number, seenBadges: number[] = []): boolean {
  return best >= o.threshold || seenBadges.includes(o.threshold)
}
