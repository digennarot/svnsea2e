// Pure 7th Sea 2e rules of the optional causodes bridge: no game, no foundry.
import { findBestPartition } from '../../roll/partition.js';

/** Core role skills → the Trait + Skill a Hero rolls at that station. */
export const ROLE_SKILLS = {
  leadership: { trait: 'wits', skill: 'warfare' },
  pilot: { trait: 'finesse', skill: 'sailing' },
  gunner: { trait: 'finesse', skill: 'aim' },
  engineering: { trait: 'wits', skill: 'scholarship' },
  sensors: { trait: 'wits', skill: 'notice' },
  ordnance: { trait: 'brawn', skill: 'athletics' },
  navigation: { trait: 'wits', skill: 'sailing' },
};

/** Raises of a pool: sums of 10, or 15 for 2 Raises with Skill 4+. */
export const poolRaises = (dice, skill) =>
  findBestPartition(dice, 10, skill >= 4 ? 15 : undefined).raises;

export const explodes = (skill) => skill >= 5;

/** Raises, then the dice total as a tie-break that never adds up to one more Raise. */
export const initiativeTotal = (raises, dice) =>
  raises + Math.min(dice.reduce((sum, die) => sum + die, 0), 99) / 100;

/** One d10 plus a flat rating (NPC attribute or accuracy): every full 10 is a Raise. */
export const ratedRaises = (die, rating) => Math.floor((die + rating) / 10);

export const shotHits = (die, accuracy, target = 10) => die + accuracy >= target;
