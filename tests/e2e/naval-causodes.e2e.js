// E2E for the optional causodes mode (CLAUDE.md, "Modalità opzionale causodes") on a live Foundry VTT.
// Needs the world launched with the modules causodes-shipcombat-core and socketlib active, and a free Gamemaster.
// Switches navalSystemMode to "causodes" and reloads; restores the previous mode at the end.
// Every document created here is named "E2E Temp…" or flagged svnsea2e.e2e, and is deleted before and after the run.
import { test, expect } from '@playwright/test';

const SHOTS = 'tests/screenshots';
const TEMP = 'E2E Temp';
const CAUSODES_TYPES = ['svnsea2e.ship', 'svnsea2e.npcShip', 'svnsea2e.shipOrdnance'];
// The core's own noise when it is active but the world keeps the native mode (not ours): its init logs the first,
// and its unguarded GM "ready" hook reads getFlag("", ...) on every actor, which throws the second
const CORE_NOT_CONFIGURED = /ShipCombat\.configure\(\) was not called|Flag scope "" is not valid/;
const errors = [];
let page;
let previousMode;

test.use({ launchOptions: { slowMo: Number(process.env.SLOWMO ?? 0) } });
test.describe.configure({ mode: 'serial' });

const sweepTempDocuments = () =>
  page.evaluate(async (prefix) => {
    const temp = (d) => d.name?.startsWith(prefix) || d.getFlag?.('svnsea2e', 'e2e');
    const actorIds = game.actors.filter(temp).map((a) => a.id);
    const messages = game.messages.filter(
      (m) => temp(m) || actorIds.includes(m.speaker?.actor) || m.speaker?.alias?.startsWith(prefix),
    );
    await ChatMessage.deleteDocuments(messages.map((m) => m.id));
    await Combat.deleteDocuments(game.combats.filter(temp).map((c) => c.id));
    await Actor.deleteDocuments(actorIds);
    await Scene.deleteDocuments(game.scenes.filter(temp).map((s) => s.id));
  }, TEMP);

const waitReady = () => page.waitForFunction(() => window.game?.ready === true, null, { timeout: 90_000 });

/** Sets the naval mode and reloads, since the core is configured before init. */
async function switchMode(mode) {
  await page.evaluate((m) => game.settings.set('svnsea2e', 'navalSystemMode', m), mode);
  errors.length = 0;
  await page.reload();
  await waitReady();
}

/** The sub-types the Create Actor dialog offers, opened the way the Actors sidebar does. */
async function createDialogTypes() {
  const types = await page.evaluate(async () => {
    const pending = CONFIG.Actor.documentClass.createDialog();
    await new Promise((r) => setTimeout(r, 500));
    const dialog = [...foundry.applications.instances.values()].find((a) => a.element?.querySelector('select[name="type"]'));
    const values = [...dialog.element.querySelectorAll('select[name="type"] option')].map((o) => o.value);
    await dialog.close();
    await pending;
    return values;
  });
  expect(types.length, 'the Create Actor dialog lists types').toBeGreaterThan(0);
  return types;
}

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error' || /deprecated/i.test(msg.text())) errors.push(`console ${msg.type()}: ${msg.text()}`);
  });

  await page.goto('/join');
  await expect(page, 'the world must be launched (not on /setup)').toHaveURL(/\/join/);
  const form = page.locator('form').filter({ has: page.locator('select') }).first();
  const select = form.locator('select').first();
  const gmId = await select.evaluate((el) => {
    const opts = [...el.options].filter((o) => o.value);
    return (opts.find((o) => /game ?master|\bgm\b/i.test(o.textContent)) ?? opts[0]).value;
  });
  await select.selectOption(gmId);
  await form.locator('input[type="password"]').fill(process.env.FOUNDRY_PASSWORD ?? '');
  await form.locator('button[type="submit"], button:not([type])').first().click();
  await page.waitForURL(/\/game/);
  await waitReady();
  expect(await page.evaluate(() => game.user.isGM), 'logged in user must be a GM').toBe(true);

  previousMode = await page.evaluate(() => game.settings.get('svnsea2e', 'navalSystemMode'));
  await sweepTempDocuments();
});

test.afterAll(async () => {
  await sweepTempDocuments().catch(() => {});
  if (previousMode && page) await switchMode(previousMode).catch(() => {});
  await page?.close();
});

test('the core and socketlib are active', async () => {
  const active = await page.evaluate(() => ({
    core: !!game.modules.get('causodes-shipcombat-core')?.active,
    socketlib: !!game.modules.get('socketlib')?.active,
  }));
  expect(active).toEqual({ core: true, socketlib: true });
});

test('native mode: the bridge stays off and its types are hidden', async () => {
  await switchMode('native');
  const state = await page.evaluate(() => ({
    model: !!CONFIG.Actor.dataModels['svnsea2e.ship'],
    adapter: globalThis.ShipCombat?._api?.SystemAdapter?._current?.moduleId ?? null,
  }));
  expect(state).toEqual({ model: false, adapter: null });

  const types = await createDialogTypes();
  for (const type of CAUSODES_TYPES) expect(types, `${type} is hidden in native mode`).not.toContain(type);
  expect(types).toContain('ship');

  const ours = errors.filter((e) => !CORE_NOT_CONFIGURED.test(e));
  expect(ours, ours.join('\n')).toEqual([]);
});

test('causodes mode: the core is configured with the 2e adapter', async () => {
  await switchMode('causodes');
  const state = await page.evaluate(() => {
    const adapter = globalThis.ShipCombat._api.SystemAdapter.current;
    return {
      moduleId: adapter.moduleId,
      models: ['svnsea2e.ship', 'svnsea2e.npcShip', 'svnsea2e.shipOrdnance'].map((t) => !!CONFIG.Actor.dataModels[t]),
      component: !!CONFIG.Item.dataModels['svnsea2e.component'],
      formula: adapter.getRollFormula(),
      captain: adapter.getDefaultRoleSkillMapping().captain.skillKey,
    };
  });
  expect(state).toEqual({ moduleId: 'svnsea2e', models: [true, true, true], component: true, formula: '1d10', captain: 'warfare' });

  const types = await createDialogTypes();
  for (const type of CAUSODES_TYPES) expect(types, `${type} is offered in causodes mode`).toContain(type);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('causodes mode: a Hero rolls a station in Raises and the ship sheet renders', async () => {
  const result = await page.evaluate(async (prefix) => {
    const scene = await Scene.create({ name: `${prefix} Causodes`, flags: { svnsea2e: { e2e: true } } });
    await scene.activate();
    const ship = await Actor.create({ name: `${prefix} Brigantino`, type: 'svnsea2e.ship' });
    const gunner = await Actor.create({
      name: `${prefix} Cannoniere`,
      type: 'playercharacter',
      system: { traits: { finesse: { value: 4 } }, skills: { aim: { value: 3 } } },
    });
    await scene.createEmbeddedDocuments('Token', [{ name: ship.name, actorId: ship.id, x: 500, y: 400, actorLink: true }]);
    await ship.sheet.render({ force: true });
    await new Promise((r) => setTimeout(r, 1000));
    const el = ship.sheet.element;
    const visibleTabs = [...el.querySelectorAll('section.tab[data-tab]')].filter((s) => s.offsetHeight > 0).map((s) => s.dataset.tab);

    const adapter = globalThis.ShipCombat._api.SystemAdapter.current;
    const test = await adapter.rollSkillTest(gunner, 'gunner');
    const message = game.messages.get(test.messageId);
    return {
      SL: test.SL,
      dice: test.roll.dice[0].results.length,
      flag: message?.getFlag('svnsea2e', 'SL'),
      eligible: adapter.isCrewActorEligible(gunner),
      sheet: !!ship.sheet.rendered,
      navTabs: el.querySelectorAll('nav.sheet-tabs [data-tab]').length,
      visibleTabs,
      img: ship.img,
      headerImg: el.querySelector('[data-edit="img"]')?.getAttribute('src'),
      headerImgLoaded: el.querySelector('[data-edit="img"]')?.naturalWidth > 0,
      classes: [...el.querySelectorAll('select[name="system.classification"] option')].map((o) => o.value),
      detailTops: [...new Set([...el.querySelectorAll('.detail-group')].map((g) => Math.round(g.getBoundingClientRect().top)))].length,
      labelsUnder: [...el.querySelectorAll('.detail-group')].every((g) => {
        const field = g.querySelector('.input-group').getBoundingClientRect();
        const label = g.querySelector('label').getBoundingClientRect();
        return label.top >= field.bottom - 1 && label.left < field.right && label.right > field.left;
      }),
      messageId: test.messageId,
    };
  }, TEMP);

  expect(result.dice, 'Finesse 4 + Aim 3 = 7 dice').toBe(7);
  expect(Number.isInteger(result.SL) && result.SL >= 0, 'SL is a count of Raises').toBe(true);
  expect(result.flag).toBe(result.SL);
  expect(result.eligible).toBe(true);
  expect(result.sheet, 'the core ship sheet renders').toBe(true);
  expect(result.navTabs, 'the station tabs are listed').toBeGreaterThan(1);
  expect(result.visibleTabs, 'exactly the overview tab shows').toEqual(['overview']);
  expect(result.img, 'no 7th Sea type icon for a core type').not.toContain('systems/svnsea2e/icons/');
  expect(result.headerImg, 'the header shows the actor image').toBe(result.img);
  expect(result.headerImgLoaded, 'the header image loads').toBe(true);
  expect(result.classes, 'sailing ships, not the core space classes').toContain('galleon');
  expect(result.classes).not.toContain('planetKiller');
  expect(result.detailTops, 'classification, model and faction share one row').toBe(1);
  expect(result.labelsUnder, 'each label is a caption under its own field').toBe(true);

  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/naval-causodes-sheet.png` });
  await page.evaluate(() => {
    ui.sidebar.expand();
    ui.sidebar.changeTab('chat', 'primary');
  });
  await expect(page.locator(`#sidebar [data-message-id="${result.messageId}"]`)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/naval-causodes-chat.png` });
  expect(errors, errors.join('\n')).toEqual([]);
});

test('causodes mode: the targeting popup shows the localized ship class', async () => {
  const text = await page.evaluate(() => {
    // Same markup as the core's targeting-popup.hbs line for a target's class.
    const el = document.createElement('div');
    el.innerHTML = '<span class="shipcombat-tp-l1-class"><i class="fa-solid fa-ship"></i> galleon</span>';
    Hooks.callAll('renderTargetingPopup', {}, el);
    return { shown: el.textContent.trim(), label: game.i18n.localize('SVNSEA2E.Causodes.Class.galleon') };
  });
  expect(text.label).not.toBe('SVNSEA2E.Causodes.Class.galleon');
  expect(text.shown).toBe(text.label);
});

test('causodes mode: NPC ship initiative is Raises from one d10, never a d20', async () => {
  const init = await page.evaluate(async (prefix) => {
    const scene = game.scenes.find((s) => s.name === `${prefix} Causodes`);
    const npc = await Actor.create({
      name: `${prefix} Galeone PNG`,
      type: 'svnsea2e.npcShip',
      system: { attributes: { piloting: 5 } },
    });
    const [token] = await scene.createEmbeddedDocuments('Token', [{ name: npc.name, actorId: npc.id, x: 900, y: 400, actorLink: true }]);
    const combat = await Combat.create({ scene: scene.id, active: true, flags: { svnsea2e: { e2e: true } } });
    const [combatant] = await combat.createEmbeddedDocuments('Combatant', [{ tokenId: token.id, actorId: npc.id, sceneId: scene.id }]);
    await combat.rollInitiative([combatant.id]);
    return {
      initiative: combat.combatants.get(combatant.id).initiative,
      rolled: game.messages.contents.at(-1)?.rolls?.[0]?.formula,
    };
  }, TEMP);

  // one d10 + piloting 5: 0 or 1 Raise, plus the die / 100 as tie-break
  expect(init.rolled).toBe('1d10');
  expect(init.initiative).toBeGreaterThanOrEqual(0.01);
  expect(init.initiative).toBeLessThan(2);
  expect(errors, errors.join('\n')).toEqual([]);
});
