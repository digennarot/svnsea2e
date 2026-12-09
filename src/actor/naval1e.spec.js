import { naval1eDerived, rigManeuverModifier, NAVAL1E_MANEUVERS } from './naval1e.js';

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
