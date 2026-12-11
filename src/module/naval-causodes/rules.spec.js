import { ROLE_SKILLS, poolRaises, explodes, initiativeTotal, ratedRaises, shotHits } from './rules.js';

const SKILLS_2E = 'aim athletics brawl convince empathy hide intimidate notice perform ride sailing scholarship tempt theft warfare weaponry'.split(' ');
const TRAITS_2E = ['brawn', 'finesse', 'resolve', 'wits', 'panache'];

describe('ROLE_SKILLS', () => {
  test('every core role skill maps to a 2e Trait and a 2e Skill', () => {
    for (const roleSkill of ['leadership', 'pilot', 'gunner', 'engineering', 'sensors', 'ordnance', 'navigation']) {
      expect(TRAITS_2E).toContain(ROLE_SKILLS[roleSkill].trait);
      expect(SKILLS_2E).toContain(ROLE_SKILLS[roleSkill].skill);
    }
  });

  test('the captain rolls Wits + Warfare, the gunner Finesse + Aim', () => {
    expect(ROLE_SKILLS.leadership).toEqual({ trait: 'wits', skill: 'warfare' });
    expect(ROLE_SKILLS.gunner).toEqual({ trait: 'finesse', skill: 'aim' });
  });
});

describe('poolRaises', () => {
  test('sums of 10 are Raises', () => {
    expect(poolRaises([9, 1, 6, 4, 3], 2)).toBe(2);
  });

  test('sums of 15 count 2 Raises only with Skill 4 or more', () => {
    expect(poolRaises([8, 7], 3)).toBe(1);
    expect(poolRaises([8, 7], 4)).toBe(2);
  });

  test('no Raise without a sum of 10', () => {
    expect(poolRaises([2, 3], 1)).toBe(0);
  });
});

describe('explodes', () => {
  test('10s explode only with Skill 5', () => {
    expect(explodes(4)).toBe(false);
    expect(explodes(5)).toBe(true);
  });
});

describe('initiativeTotal', () => {
  test('Raises first, dice total as a tie-break below one Raise', () => {
    expect(initiativeTotal(2, [9, 1, 6, 4])).toBe(2.2);
  });

  test('a big dice total never outranks one more Raise', () => {
    const many = Array(15).fill(10);
    expect(initiativeTotal(1, many)).toBeLessThan(initiativeTotal(2, []));
  });
});

describe('ratedRaises', () => {
  test('one d10 plus a rating: every full 10 is a Raise', () => {
    expect(ratedRaises(7, 3)).toBe(1);
    expect(ratedRaises(6, 3)).toBe(0);
    expect(ratedRaises(10, 40)).toBe(5);
  });
});

describe('shotHits', () => {
  test('a shot hits when die + accuracy reaches 10', () => {
    expect(shotHits(7, 3)).toBe(true);
    expect(shotHits(6, 3)).toBe(false);
  });

  test('a harder target raises the number to reach', () => {
    expect(shotHits(9, 2, 12)).toBe(false);
  });
});
