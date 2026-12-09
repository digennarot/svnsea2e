import {
  naval1eDerived, rigManeuverModifier, NAVAL1E_MANEUVERS,
  naval1eExplodes, broadsideCost, broadsideDice, isCriticalHit, volleyHits, naval1eDamageUpdate, boardingCheck,
} from './naval1e.js';

const base = (over = {}) => ({
  traits: { cannons: 3, discipline: 2, sails: 4, hull: 3, crew: 4, ...over.traits },
  crewAllocation: { gunCrews: 1, topmen: 1, workGang: 1, boardingParty: 1, ...over.crewAllocation },
  damage: { hull: { hits: 0, structuralDamage: 0, ...over.hull } },
});

// The GM fills each Advantage's modifiers: these fixtures stand in for the 7 naval Advantages
const ADVANTAGES = {
  largeShip: { name: 'Large Ship', modifiers: { crewCapacityMultiplier: 2 } },
  smallShip: { name: 'Small Ship', modifiers: { crewCapacityMultiplier: 0.5 } },
  carronades: { name: 'Carronades', modifiers: { shortRangeCannonBonus: 2, longRangeCannonPenalty: 1 } },
  gunDrill: { name: 'Gun Drill', modifiers: { allowDoubleFire: true } },
  marines: { name: 'Marines', modifiers: { boardingCrewBonus: 2 } },
  swivelGuns: { name: 'Swivel Guns', modifiers: { boardingCrewMultiplier: 2 } },
  boardingNets: { name: 'Boarding Nets', modifiers: { boardingDefenseEffect: 'Gli abbordanti perdono 1 dado' } },
};

describe('naval1eDerived', () => {
  test('heroPointsMax is the lowest of the 5 traits', () => {
    expect(naval1eDerived(base()).heroPointsMax).toBe(2);
    expect(naval1eDerived(base({ traits: { discipline: 5, cannons: 1 } })).heroPointsMax).toBe(1);
  });

  test('chaseCannons is half the cannons, rounded up', () => {
    expect(naval1eDerived(base({ traits: { cannons: 3 } })).chaseCannons).toBe(2);
    expect(naval1eDerived(base({ traits: { cannons: 4 } })).chaseCannons).toBe(2);
    expect(naval1eDerived(base({ traits: { cannons: 1 } })).chaseCannons).toBe(1);
  });

  test('isHulled once structural damage reaches the hull trait', () => {
    expect(naval1eDerived(base({ hull: { structuralDamage: 2 } })).isHulled).toBe(false);
    expect(naval1eDerived(base({ hull: { structuralDamage: 3 } })).isHulled).toBe(true);
    expect(naval1eDerived(base({ hull: { structuralDamage: 4 } })).isHulled).toBe(true);
  });

  test('crew allocation over 4 stations must not exceed the crew trait', () => {
    const ok = naval1eDerived(base());
    expect(ok.crewAllocated).toBe(4);
    expect(ok.crewCapacity).toBe(4);
    expect(ok.crewAllocationValid).toBe(true);
    const over = naval1eDerived(base({ crewAllocation: { gunCrews: 2 } }));
    expect(over.crewAllocated).toBe(5);
    expect(over.crewAllocationValid).toBe(false);
  });

  test('no Advantages: neutral modifiers', () => {
    const d = naval1eDerived(base());
    expect(d).toMatchObject({
      shortRangeCannons: 3, longRangeCannons: 3, boardingStrength: 1, canDoubleFire: false, boardingDefense: [],
    });
  });

  test('Large Ship and Small Ship scale the crew capacity', () => {
    expect(naval1eDerived(base(), [ADVANTAGES.largeShip]).crewCapacity).toBe(8);
    expect(naval1eDerived(base(), [ADVANTAGES.smallShip]).crewCapacity).toBe(2);
    expect(naval1eDerived(base(), [ADVANTAGES.smallShip]).crewAllocationValid).toBe(false);
  });

  test('Carronades: more cannons at short range, fewer at long range (never below 0)', () => {
    const d = naval1eDerived(base({ traits: { cannons: 1 } }), [ADVANTAGES.carronades]);
    expect(d.shortRangeCannons).toBe(3);
    expect(d.longRangeCannons).toBe(0);
  });

  test('Gun Drill allows double fire', () => {
    expect(naval1eDerived(base(), [ADVANTAGES.gunDrill]).canDoubleFire).toBe(true);
  });

  test('Marines add and Swivel Guns multiply the boarding party', () => {
    expect(naval1eDerived(base(), [ADVANTAGES.marines]).boardingStrength).toBe(3);
    expect(naval1eDerived(base(), [ADVANTAGES.swivelGuns]).boardingStrength).toBe(2);
    expect(naval1eDerived(base(), [ADVANTAGES.marines, ADVANTAGES.swivelGuns]).boardingStrength).toBe(6);
  });

  test('Boarding Nets list their defense effect', () => {
    expect(naval1eDerived(base(), [ADVANTAGES.boardingNets]).boardingDefense).toEqual(['Gli abbordanti perdono 1 dado']);
  });

  test('all 7 Advantages together', () => {
    const d = naval1eDerived(base(), Object.values(ADVANTAGES));
    expect(d.crewCapacity).toBe(4); // 4 × 2 × 0.5
    expect(d.boardingStrength).toBe(6);
    expect(d.canDoubleFire).toBe(true);
  });
});

describe('rigManeuverModifier', () => {
  // The GM fills each rig's maneuver modifiers: these stand in for the 3 rigs
  const RIGS = {
    square: { rigType: 'square', maneuvers: { run: 1, wear: 0, reach: 0, beat: -1 } },
    foreAndAft: { rigType: 'foreAndAft', maneuvers: { run: -1, wear: 0, reach: 1, beat: 1 } },
    hermaphrodite: { rigType: 'hermaphrodite', maneuvers: { run: 0, wear: 1, reach: 0, beat: 0 } },
  };

  test.each(Object.entries(RIGS))('%s returns its modifier for each maneuver', (_, rig) => {
    for (const m of NAVAL1E_MANEUVERS) expect(rigManeuverModifier(rig, m)).toBe(rig.maneuvers[m]);
  });

  test('no rig or unknown maneuver: 0', () => {
    expect(rigManeuverModifier(undefined, 'run')).toBe(0);
    expect(rigManeuverModifier(RIGS.square, 'tack')).toBe(0);
  });
});

describe('naval1eExplodes', () => {
  test('10s explode unless the ship is hulled', () => {
    expect(naval1eExplodes({ isHulled: false })).toBe(true);
    expect(naval1eExplodes({ isHulled: true })).toBe(false);
    expect(naval1eExplodes(naval1eDerived(base({ hull: { structuralDamage: 3 } })))).toBe(false);
  });
});

describe('broadsideCost', () => {
  test('1 Raise plus 1 every 3 Raises of distance', () => {
    expect(broadsideCost({ distanceRaises: 0 }).cost).toBe(1);
    expect(broadsideCost({ distanceRaises: 2 }).cost).toBe(1);
    expect(broadsideCost({ distanceRaises: 3 }).cost).toBe(2);
    expect(broadsideCost({ distanceRaises: 6 }).cost).toBe(3);
  });

  test('target area: +1 rigging, +2 deck, +0 hull', () => {
    expect(broadsideCost({ distanceRaises: 0, targetArea: 'hull' }).cost).toBe(1);
    expect(broadsideCost({ distanceRaises: 0, targetArea: 'rigging' }).cost).toBe(2);
    expect(broadsideCost({ distanceRaises: 0, targetArea: 'deck' }).cost).toBe(3);
  });

  test.each(['chain', 'grape'])('%s shot costs +1 and is blocked past 4 Raises of distance', (ammo) => {
    expect(broadsideCost({ distanceRaises: 4, ammo })).toEqual({ cost: 3, blocked: false });
    expect(broadsideCost({ distanceRaises: 5, ammo }).blocked).toBe(true);
    expect(broadsideCost({ distanceRaises: 5, ammo: 'round' }).blocked).toBe(false);
  });

  test('weather gage -1, upwind +1', () => {
    expect(broadsideCost({ distanceRaises: 3, weatherGage: true }).cost).toBe(1);
    expect(broadsideCost({ distanceRaises: 3, upwind: true }).cost).toBe(3);
    expect(broadsideCost({ distanceRaises: 3, weatherGage: true, upwind: true }).cost).toBe(2);
  });
});

describe('broadsideDice', () => {
  test('no modifiers: same dice, damage x1', () => {
    expect(broadsideDice({ dice: 5, targetArea: 'hull' })).toEqual({ dice: 5, multiplier: 1 });
  });

  test('Crossing the T: -2 dice on hull, double damage on rigging and deck', () => {
    expect(broadsideDice({ dice: 5, targetArea: 'hull', crossingTheT: true })).toEqual({ dice: 3, multiplier: 1 });
    expect(broadsideDice({ dice: 5, targetArea: 'rigging', crossingTheT: true })).toEqual({ dice: 5, multiplier: 2 });
    expect(broadsideDice({ dice: 5, targetArea: 'deck', crossingTheT: true })).toEqual({ dice: 5, multiplier: 2 });
    expect(broadsideDice({ dice: 1, targetArea: 'hull', crossingTheT: true }).dice).toBe(0);
  });

  test('Active Defense halves the dice (rounded down) or cancels Crossing the T', () => {
    expect(broadsideDice({ dice: 5, targetArea: 'hull', activeDefense: 'halve' })).toEqual({ dice: 2, multiplier: 1 });
    expect(broadsideDice({ dice: 5, targetArea: 'deck', crossingTheT: true, activeDefense: 'cancelT' }))
      .toEqual({ dice: 5, multiplier: 1 });
    expect(broadsideDice({ dice: 6, targetArea: 'deck', crossingTheT: true, activeDefense: 'halve' }))
      .toEqual({ dice: 3, multiplier: 2 });
  });
});

describe('isCriticalHit', () => {
  test('two or more 10s on the damage roll', () => {
    expect(isCriticalHit([10, 3, 7])).toBe(false);
    expect(isCriticalHit([10, 10, 2])).toBe(true);
    expect(isCriticalHit([10, 10, 10])).toBe(true);
    expect(isCriticalHit([])).toBe(false);
  });
});

describe('volleyHits', () => {
  test('damage Raises x multiplier, minus the absorbed Raises, never below 0', () => {
    expect(volleyHits({ damageRaises: 3, multiplier: 2, absorbRaises: 1 })).toBe(5);
    expect(volleyHits({ damageRaises: 2, multiplier: 1, absorbRaises: 4 })).toBe(0);
  });
});

describe('naval1eDamageUpdate', () => {
  const damage = { hull: { hits: 0, structuralDamage: 1 }, sails: { hits: 1, lostPoints: 0 }, crew: { hits: 0, lostPoints: 2 } };

  test('hull: each Hit is 1 Structural Damage', () => {
    expect(naval1eDamageUpdate(damage, 'hull', 3)).toEqual({ 'system.naval1e.damage.hull.structuralDamage': 4 });
  });

  test('sails and crew: every 2 Hits lose 1 point, the odd Hit stays', () => {
    expect(naval1eDamageUpdate(damage, 'sails', 2)).toEqual({
      'system.naval1e.damage.sails.hits': 1, 'system.naval1e.damage.sails.lostPoints': 1,
    });
    expect(naval1eDamageUpdate(damage, 'crew', 4)).toEqual({
      'system.naval1e.damage.crew.hits': 0, 'system.naval1e.damage.crew.lostPoints': 4,
    });
  });

  test('0 Hits change nothing', () => {
    expect(naval1eDamageUpdate(damage, 'hull', 0)).toEqual({});
  });
});

describe('boardingCheck', () => {
  const derived = (adv = []) => naval1eDerived(base(), adv);

  test('only at 1 Raise of distance', () => {
    expect(boardingCheck({ distanceRaises: 2, attacker: derived(), defender: derived() }).allowed).toBe(false);
    expect(boardingCheck({ distanceRaises: 1, attacker: derived(), defender: derived() }).allowed).toBe(true);
  });

  test('Marines and Swivel Guns give the attacker the edge', () => {
    const r = boardingCheck({
      distanceRaises: 1, attacker: derived([ADVANTAGES.marines, ADVANTAGES.swivelGuns]), defender: derived(),
    });
    expect(r).toMatchObject({ attackerStrength: 6, defenderStrength: 1, edge: 'attacker' });
  });

  test('equal strength: no edge', () => {
    expect(boardingCheck({ distanceRaises: 1, attacker: derived(), defender: derived() }).edge).toBeNull();
  });

  test('Boarding Nets apply only on the first Round', () => {
    const defender = derived([ADVANTAGES.boardingNets]);
    expect(boardingCheck({ distanceRaises: 1, attacker: derived(), defender, isFirstRound: true }).defenseEffects)
      .toEqual(['Gli abbordanti perdono 1 dado']);
    expect(boardingCheck({ distanceRaises: 1, attacker: derived(), defender, isFirstRound: false }).defenseEffects)
      .toEqual([]);
  });

  test('Large Ship and Small Ship: their GM modifiers flow through naval1eDerived', () => {
    const large = { modifiers: { crewCapacityMultiplier: 2, boardingCrewMultiplier: 2 } };
    const small = { modifiers: { crewCapacityMultiplier: 0.5, boardingCrewMultiplier: 0.5 } };
    const r = boardingCheck({ distanceRaises: 1, attacker: derived([large]), defender: derived([small]) });
    expect(r).toMatchObject({ attackerStrength: 2, defenderStrength: 0.5, edge: 'attacker' });
  });
});
