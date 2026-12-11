jest.mock('../combat.js', () => ({ updateInitiative: jest.fn() }));
import { fireBattery, registerNaval1eQuery } from './naval1e-combat.js';

const QUERY = 'svnsea2e.naval1eAbsorb';

describe('absorbing a 1e volley on the GM client', () => {
  let ship;
  let query;
  const owner = { user: { id: 'owner' } };

  beforeEach(() => {
    let absorbed = {};
    ship = {
      system: { naval1e: { damage: { hull: { structuralDamage: 1 } } } },
      getFlag: (scope, key) => (key === 'naval1eAbsorbed' ? absorbed : undefined),
      testUserPermission: (user) => user.id === 'owner',
      update: jest.fn(async (data) => {
        absorbed = { ...absorbed, m1: data['flags.svnsea2e.naval1eAbsorbed.m1'] };
      }),
    };
    const volley = { defender: 'Actor.s1', area: 'hull', damage: 3 };
    global.game = {
      settings: { get: () => true },
      users: new Map([['owner', { id: 'owner' }], ['intruder', { id: 'intruder' }]]),
      messages: new Map([['m1', { id: 'm1', getFlag: () => volley }]]),
    };
    global.CONFIG = { queries: {} };
    global.fromUuid = jest.fn(async () => ship);
    registerNaval1eQuery();
    query = CONFIG.queries[QUERY];
  });

  it('takes the damage once when two owners absorb the same volley together', async () => {
    const results = await Promise.allSettled([
      query({ messageId: 'm1', raises: 1 }, owner),
      query({ messageId: 'm1', raises: 1 }, owner),
    ]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    expect(results[1].reason.message).toBe('SVNSEA2E.Naval1e.AlreadyAbsorbed');
    expect(ship.update).toHaveBeenCalledTimes(1);
    expect(ship.update).toHaveBeenCalledWith({
      'system.naval1e.damage.hull.structuralDamage': 3,
      'flags.svnsea2e.naval1eAbsorbed.m1': true,
    });
  });

  it('refuses a requester who does not own the defending ship', async () => {
    await expect(query({ messageId: 'm1', raises: 0 }, { user: { id: 'intruder' } })).rejects.toThrow('not allowed');
    expect(ship.update).not.toHaveBeenCalled();
  });
});

describe('firing a 1e broadside', () => {
  it('tells how many Raises the broadside costs when the ship has too few', async () => {
    global.game = {
      settings: { get: () => true },
      combat: { getCombatantsByActor: () => [{}] },
      i18n: { format: (key, data) => `${key} ${JSON.stringify(data ?? {})}` },
    };
    global.ui = { notifications: { warn: jest.fn() } };
    const attackerShip = {
      isOwner: true,
      system: { initiative: 0, naval1e: { navigation: { distanceRaises: 0, loadedAmmo: 'round', weatherGage: false } } },
    };
    expect(await fireBattery({ attackerShip, defenderShip: { type: 'ship' } })).toBeNull();
    expect(ui.notifications.warn).toHaveBeenCalledWith('SVNSEA2E.Naval1e.NotEnoughRaises {"cost":1,"raises":0}');
  });
});
