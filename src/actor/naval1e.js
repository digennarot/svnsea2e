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
