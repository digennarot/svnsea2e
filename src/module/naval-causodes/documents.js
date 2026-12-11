// Data models and sheets of the causodes types: the core's schema and sheet
// mixins on Foundry's TypeDataModel and ApplicationV2 document sheets.

// Sailing ships of Théah instead of the core's space classes: a label only, as in 2e (the core shows it, no rule reads it)
export const SHIP_CLASSES = ['sloop', 'cutter', 'schooner', 'brigantine', 'caravel', 'carrack', 'frigate', 'galleon', 'manOfWar', 'other'];
export const shipClassLabel = (value) => game.i18n.localize(`SVNSEA2E.Causodes.Class.${value}`);

export function createDocuments(api) {
  const { ShipSchemaMixin, NpcShipSchemaMixin, OrdnanceSchemaMixin, ShipComponentSchemaMixin } = api;
  const { ShipSheetMixin, NpcShipSheetMixin, OrdnanceSheetMixin, ShipComponentSheetMixin } = api;

  // the core's schema mixins extend super.defineSchema(), which TypeDataModel leaves abstract
  class Base extends foundry.abstract.TypeDataModel {
    static defineSchema() { return {}; }
  }
  class ActorBase extends Base {
    prepareBaseData() { super.prepareBaseData?.(); this.computeBase(); }
    prepareDerivedData() { super.prepareDerivedData?.(); this.computeDerived(); }
  }

  // What the core's sheets expect from a system's base sheet and Foundry v14 does not give:
  // - TABS declared flat ({ id, group, label } per tab) with super._prepareTabs(options), while v14 reads every
  //   TABS key as a group: present the flat map as its groups and give each part its tab;
  // - `actor` / `item` in the context (its templates read {{actor.img}}…), where v14 only sets `document`.
  const CoreSheetBase = (Base) => class extends Base {
    _getTabsConfig(group) {
      const tabs = Object.values(this.constructor.TABS).filter((t) => t.group === group);
      return tabs.length ? { tabs, initial: this.options.defaultTab ?? tabs[0].id } : null;
    }
    _prepareTabs() { return super._prepareTabs('primary'); }
    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      context.tabs = this._prepareTabs('primary');
      context[this.document.documentName.toLowerCase()] ??= this.document;
      return context;
    }
    async _preparePartContext(partId, context, options) {
      context = await super._preparePartContext(partId, context, options);
      context.tab = context.tabs?.[partId];
      return context;
    }
  };

  const SailingClasses = (Base) => class extends Base {
    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      context.shipClassifications = [
        { value: '', label: '' },
        ...SHIP_CLASSES.map((value) => ({ value, label: shipClassLabel(value) })),
      ];
      return context;
    }
  };

  const { HandlebarsApplicationMixin } = foundry.applications.api;
  const ActorSheet = CoreSheetBase(HandlebarsApplicationMixin(foundry.applications.sheets.ActorSheetV2));
  const ItemSheet = CoreSheetBase(HandlebarsApplicationMixin(foundry.applications.sheets.ItemSheetV2));
  const classes = ['svnsea2e-causodes'];

  return {
    models: {
      ship: class extends ShipSchemaMixin(ActorBase) {},
      npcShip: class extends NpcShipSchemaMixin(ActorBase) {},
      shipOrdnance: class extends OrdnanceSchemaMixin(ActorBase) {},
      component: class extends ShipComponentSchemaMixin(Base) {},
    },
    sheets: {
      ship: class extends SailingClasses(ShipSheetMixin(ActorSheet)) {
        static DEFAULT_OPTIONS = { classes: [...classes, 'shipcombat-ship'], form: { submitOnChange: true } };
      },
      npcShip: class extends SailingClasses(NpcShipSheetMixin(ActorSheet)) {
        static DEFAULT_OPTIONS = { classes: [...classes, 'shipcombat-ship', 'shipcombat-npc-ship'] };
      },
      shipOrdnance: class extends OrdnanceSheetMixin(ActorSheet) {
        static DEFAULT_OPTIONS = { classes };
      },
      component: class extends ShipComponentSheetMixin(ItemSheet) {
        static DEFAULT_OPTIONS = { classes };
      },
    },
  };
}
