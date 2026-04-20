import type { Terrain } from "../../lib/useGameStore";

export const TERRAIN_DESCRIPTIONS: Record<
  Terrain,
  { label: string; description: string; playerBonus: string }
> = {
  HIGH_GROUND: {
    label: "High Ground",
    description: "You strike from an elevated position.",
    playerBonus: "+20% damage dealt",
  },
  FOREST: {
    label: "Forest",
    description: "Dense cover disrupts enemy attacks.",
    playerBonus: "+25% dodge success rate",
  },
  OPEN_FIELD: {
    label: "Open Field",
    description: "No terrain advantage for either side.",
    playerBonus: "Neutral — pure skill decides",
  },
  RUINS: {
    label: "Ruins",
    description: "Broken walls create defensive chokepoints.",
    playerBonus: "+15% parry effectiveness",
  },
  RIVER: {
    label: "River Crossing",
    description: "Slowed footing makes both combatants careful.",
    playerBonus: "+5 stamina recovered per round",
  },
};
