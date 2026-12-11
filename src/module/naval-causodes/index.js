// Optional causodes-shipcombat-core bridge. Inert on import: nothing runs
// unless the world chose `navalSystemMode = "causodes"` and the core is active.
// The native naval code is neither imported nor changed.
import { MODULE_ID, createAdapter } from './adapter.js';
import { SHIP_CLASSES, createDocuments, shipClassLabel } from './documents.js';

export const CORE_ID = 'causodes-shipcombat-core';
export const ACTOR_TYPES = ['ship', 'npcShip', 'shipOrdnance'].map((t) => `${MODULE_ID}.${t}`);
export const ITEM_TYPES = [`${MODULE_ID}.component`];

/** The guard: read in init (settings registered), before the core's own init. */
export const causodesActive = () =>
  game.settings.get(MODULE_ID, 'navalSystemMode') === 'causodes' &&
  !!game.modules.get(CORE_ID)?.active &&
  !!globalThis.ShipCombat?._api;

/** Configures the core; must run during the system's init, which precedes the core's. */
export function activateCausodes() {
  if (!causodesActive()) return false;
  const { ShipCombat } = globalThis;
  const Adapter = createAdapter(ShipCombat._api);
  ShipCombat.configure({ moduleId: MODULE_ID, adapter: new Adapter() });

  const { models, sheets } = createDocuments(ShipCombat._api);
  const { DocumentSheetConfig } = foundry.applications.apps;
  const register = (cls, config, short, label) => {
    const type = `${MODULE_ID}.${short}`;
    config.dataModels[type] = models[short];
    config.typeLabels[type] = `TYPES.${cls.documentName}.${type}`;
    DocumentSheetConfig.registerSheet(cls, MODULE_ID, sheets[short], { types: [type], makeDefault: true, label });
  };
  register(Actor, CONFIG.Actor, 'ship', 'SHIPCOMBAT.Sheet.Ship');
  register(Actor, CONFIG.Actor, 'npcShip', 'SHIPCOMBAT.Sheet.NpcShip');
  register(Actor, CONFIG.Actor, 'shipOrdnance', 'SHIPCOMBAT.Sheet.Torpedo');
  register(Item, CONFIG.Item, 'component', 'SHIPCOMBAT.Sheet.Component');

  // The core's targeting popup hard-codes its space classes and shows any other value raw: label ours
  Hooks.on('renderTargetingPopup', (app, element) => {
    for (const span of element.querySelectorAll('.shipcombat-tp-l1-class')) {
      const text = [...span.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && SHIP_CLASSES.includes(n.textContent.trim()));
      if (text) text.textContent = ` ${shipClassLabel(text.textContent.trim())}`;
    }
  });

  // helpers the core's templates expect from the game system
  const npcRoles = () => ({ '': '—' });
  if (!Handlebars.helpers.add)
    Handlebars.registerHelper('add', (...args) => args.slice(0, -1).reduce((sum, n) => sum + (Number(n) || 0), 0));
  if (!Handlebars.helpers.config)
    Handlebars.registerHelper('config', (key) => (key === 'npcRoles' ? npcRoles() : {}));
  return true;
}

/** Types the Create dialogs hide while the bridge is off. */
export const hiddenTypes = () => (causodesActive() ? [] : [...ACTOR_TYPES, ...ITEM_TYPES]);
