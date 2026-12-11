jest.mock('../../wounds-chat.js', () => ({ crewAttack: jest.fn() }));

describe('ship crew add and delete', () => {
  let sheet;
  let ship;
  let actions;

  // Like Foundry: the crew list the sheet reads changes only after the save has finished.
  const saved = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

  beforeAll(() => {
    global.foundry = {
      applications: {
        api: { ApplicationV2: class {}, HandlebarsApplicationMixin: (base) => base, DialogV2: {} },
        sheets: { ActorSheetV2: class {} },
      },
    };
    global.game = { i18n: { localize: (key) => key } };
  });

  beforeEach(() => {
    const { ActorSheetSS2eShip } = require('./ship.js');
    actions = ActorSheetSS2eShip.DEFAULT_OPTIONS.actions;
    ship = {
      id: 's1',
      crewList: [{ name: 'Prua', strength: 5 }],
      update: jest.fn(async (changes) => {
        await saved();
        ship.crewList = changes['system.crews'];
      }),
    };
    ship.system = { toObject: () => ({ crews: ship.crewList.map((c) => ({ ...c })) }) };
    sheet = { actor: ship, isEditable: true };
  });

  it('an Observer, who cannot edit the sheet, changes nothing', async () => {
    sheet.isEditable = false;
    await actions.crewAdd.call(sheet, {}, {});
    await actions.crewDelete.call(sheet, {}, { dataset: { index: '0' } });
    expect(ship.update).not.toHaveBeenCalled();
  });

  it('a second Add click during the save does not drop the first crew', async () => {
    actions.crewAdd.call(sheet, {}, {});
    actions.crewAdd.call(sheet, {}, {});
    await saved(20);
    expect(ship.update).toHaveBeenCalledTimes(1);
    expect(ship.crewList).toHaveLength(2);
  });

  it('a second Delete during the save is ignored, so the crews are not overwritten', async () => {
    ship.crewList = [{ name: 'Prua', strength: 5 }, { name: 'Poppa', strength: 3 }];
    actions.crewDelete.call(sheet, {}, { dataset: { index: '0' } });
    actions.crewDelete.call(sheet, {}, { dataset: { index: '1' } });
    await saved(20);
    expect(ship.crewList.map((c) => c.name)).toEqual(['Poppa']);
  });
});

describe('ship roster', () => {
  let crewRoster;
  let ActorSheetSS2eShip;

  beforeAll(() => {
    global.foundry = {
      applications: {
        api: { ApplicationV2: class {}, HandlebarsApplicationMixin: (base) => base, DialogV2: {} },
        sheets: { ActorSheetV2: class {} },
      },
    };
    ({ crewRoster, ActorSheetSS2eShip } = require('./ship.js'));
  });

  it('reads the roster kept on the ship', () => {
    expect(crewRoster({ roster: [{ id: 'a', role: 'captain' }] })).toEqual([{ id: 'a', role: 'captain' }]);
  });

  it('reads an older world: member ids on the ship, roles on the actors', () => {
    const roles = { a: 'captain', b: null };
    expect(crewRoster({ members: ['a', 'b'] }, (id) => roles[id])).toEqual([{ id: 'a', role: 'captain' }]);
    expect(crewRoster(undefined)).toEqual([]);
  });

  it("a drop writes only the ship, so its owner can add an actor they don't own", async () => {
    const ship = {
      id: 's1',
      getFlag: () => ({ roster: [{ id: 'a', role: 'cook' }] }),
      update: jest.fn(),
    };
    global.game = { actors: { has: () => true, get: () => null } };
    const sheet = Object.assign(Object.create(ActorSheetSS2eShip.prototype), { actor: ship });
    const other = { id: 'a', setFlag: jest.fn() };
    const role = { dataset: { role: 'captain' } };
    await sheet._onDropActor({ target: { style: {}, closest: () => role } }, other);
    expect(other.setFlag).not.toHaveBeenCalled();
    expect(ship.update).toHaveBeenCalledWith({ 'flags.svnsea2e.shipsCrew.roster': [{ id: 'a', role: 'captain' }] });
  });
});
