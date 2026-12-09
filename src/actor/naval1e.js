// Optional 7th Sea 1e naval layer, on only with the world setting `naval1e`. It never touches the 2e track (rules.js).

export const NAVAL1E_TRAITS = ['cannons', 'discipline', 'sails', 'hull', 'crew'];
export const NAVAL1E_STATIONS = ['gunCrews', 'topmen', 'workGang', 'boardingParty'];
export const NAVAL1E_MANEUVERS = ['run', 'wear', 'reach', 'beat'];
export const NAVAL1E_RIGS = ['square', 'foreAndAft', 'hermaphrodite'];
export const NAVAL1E_AMMO = ['round', 'chain', 'grape'];

/** Values derived from the 1e data of a ship and the modifiers of its Ship Adventures (`{ modifiers }`). */
export function naval1eDerived({ traits, crewAllocation, damage }, adventures = []) {
  const mods = adventures.map((a) => a.modifiers ?? {});
  const sum = (key) => mods.reduce((n, m) => n + (m[key] ?? 0), 0);
  const product = (key) => mods.reduce((n, m) => n * (m[key] || 1), 1);

  const crewAllocated = NAVAL1E_STATIONS.reduce((n, s) => n + (crewAllocation[s] ?? 0), 0);
  const crewCapacity = traits.crew * product('crewCapacityMultiplier');
  return {
    heroPointsMax: Math.min(...NAVAL1E_TRAITS.map((t) => traits[t])),
    chaseCannons: Math.ceil(traits.cannons / 2),
    isHulled: damage.hull.structuralDamage >= traits.hull,
    crewAllocated,
    crewCapacity,
    crewAllocationValid: crewAllocated <= crewCapacity,
    shortRangeCannons: traits.cannons + sum('shortRangeCannonBonus'),
    longRangeCannons: Math.max(0, traits.cannons - sum('longRangeCannonPenalty')),
    boardingStrength: (crewAllocation.boardingParty + sum('boardingCrewBonus')) * product('boardingCrewMultiplier'),
    canDoubleFire: mods.some((m) => m.allowDoubleFire),
    boardingDefense: mods.map((m) => m.boardingDefenseEffect).filter(Boolean),
  };
}

/** A rig's bonus or penalty (`maneuvers` filled by the GM) on one maneuver: 0 with no rig. */
export const rigManeuverModifier = (rig, maneuver) => rig?.maneuvers?.[maneuver] ?? 0;

// Gunnery and boarding: fixed 1e numbers the user asked for (exception to "the GM enters the numbers").
export const NAVAL1E_TARGETS = ['hull', 'rigging', 'deck'];
const TARGET_COST = { hull: 0, rigging: 1, deck: 2 };
/** The damage track a target area hits. */
export const TARGET_DAMAGE_AREA = { hull: 'hull', rigging: 'sails', deck: 'crew' };

/** A hulled ship's 10s do not explode. */
export const naval1eExplodes = (derived) => !derived?.isHulled;

/** Raises a broadside costs; chain and grape shot cannot fire past 4 Raises of distance. */
export function broadsideCost({ distanceRaises, targetArea = 'hull', ammo = 'round', weatherGage = false, upwind = false }) {
  const special = ammo === 'chain' || ammo === 'grape';
  const cost = 1 + Math.floor(distanceRaises / 3) + (TARGET_COST[targetArea] ?? 0)
    + (special ? 1 : 0) - (weatherGage ? 1 : 0) + (upwind ? 1 : 0);
  return { cost, blocked: special && distanceRaises > 4 };
}

/** Damage dice and multiplier after Crossing the T and Active Defense (`'halve'` or `'cancelT'`). */
export function broadsideDice({ dice, targetArea, crossingTheT = false, activeDefense = null }) {
  const t = crossingTheT && activeDefense !== 'cancelT';
  let n = Math.max(0, dice - (t && targetArea === 'hull' ? 2 : 0));
  if (activeDefense === 'halve') n = Math.floor(n / 2);
  return { dice: n, multiplier: t && targetArea !== 'hull' ? 2 : 1 };
}

export const isCriticalHit = (rolls) => rolls.filter((d) => d === 10).length >= 2;

export const volleyHits = ({ damageRaises, multiplier = 1, absorbRaises = 0 }) =>
  Math.max(0, damageRaises * multiplier - absorbRaises);

/** Update for unabsorbed Hits: 1:1 Structural Damage on the hull, 1 point lost every 2 Hits on sails and crew. */
export function naval1eDamageUpdate(damage, area, hits) {
  if (!hits) return {};
  const key = `system.naval1e.damage.${area}`;
  if (area === 'hull') return { [`${key}.structuralDamage`]: damage.hull.structuralDamage + hits };
  const total = damage[area].hits + hits;
  return { [`${key}.hits`]: total % 2, [`${key}.lostPoints`]: damage[area].lostPoints + Math.floor(total / 2) };
}

/** Quick boarding at 1 Raise of distance, from the two ships' derived 1e values. */
export function boardingCheck({ distanceRaises, attacker, defender, isFirstRound = false }) {
  if (distanceRaises !== 1) return { allowed: false };
  const attackerStrength = attacker.boardingStrength;
  const defenderStrength = defender.boardingStrength;
  return {
    allowed: true,
    attackerStrength,
    defenderStrength,
    edge: attackerStrength === defenderStrength ? null : attackerStrength > defenderStrength ? 'attacker' : 'defender',
    defenseEffects: isFirstRound ? defender.boardingDefense : [],
  };
}
