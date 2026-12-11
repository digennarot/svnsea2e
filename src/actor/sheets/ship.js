import ActorSheetSS2e, { editable } from './base.js';
import { getItems, singleFlight } from '../../helpers.js';
import { crewAttack } from '../../wounds-chat.js';
import { shipOriginKey, shipOriginLabels } from '../rules.js';
import { NAVAL1E_AMMO, NAVAL1E_STATIONS, NAVAL1E_TRAITS } from '../naval1e.js';

/** Ships whose crew list is being saved: a click in that time would copy the old list and drop the new change. */
const savingCrews = singleFlight();

/** Saves the crew list changed by `change(crews)` in one update. A second change during the save is ignored. */
const changeCrews = (actor, change) =>
  savingCrews(actor.id, () => actor.update({ 'system.crews': change(actor.system.toObject().crews) }));

/**
 * The ship's roster as [{ id, role }], kept on the ship so its owner can add actors they don't own.
 * Older worlds kept `members` ids here and each role on the crew actor: `legacyRole(id)` reads it.
 */
export function crewRoster(shipsCrew, legacyRole = () => null) {
  if (shipsCrew?.roster) return shipsCrew.roster;
  return (shipsCrew?.members ?? []).flatMap((id) => {
    const role = legacyRole(id);
    return role ? [{ id, role }] : [];
  });
}

/** Crew roles in roster order, with their label keys. */
const CREW_ROLES = [
  ['captain', 'SVNSEA2E.Captain'],
  ['firstmate', 'SVNSEA2E.FirstMate'],
  ['quartermaster', 'SVNSEA2E.QuaterMaster'],
  ['accountant', 'SVNSEA2E.Accountant'],
  ['boatswain', 'SVNSEA2E.Boatswain'],
  ['shipsmaster', 'SVNSEA2E.ShipsMaster'],
  ['captaintops', 'SVNSEA2E.CaptainTops'],
  ['surgeon', 'SVNSEA2E.Surgeon'],
  ['cook', 'SVNSEA2E.Cook'],
  ['mastergunner', 'SVNSEA2E.MasterGunner'],
  ['mastermariner', 'SVNSEA2E.MasterMariner'],
  ['midshipmen', 'SVNSEA2E.Midshipmen'],
  ['powdermonkey', 'SVNSEA2E.PowderMonkey'],
  ['ableseaman', 'SVNSEA2E.AbleSeaman'],
  ['seaman', 'SVNSEA2E.Seaman'],
];

/**
 * Extend the base ActorSheetSS2e with some very simple modifications
 * @extends {ActorSheetSS2e}
 */
export class ActorSheetSS2eShip extends ActorSheetSS2e {
  static DEFAULT_OPTIONS = {
    classes: ['ship'],
    actions: {
      crewAdd: ActorSheetSS2eShip.#onCrewAdd,
      crewDelete: ActorSheetSS2eShip.#onCrewDelete,
      crewRemove: editable('_onRemoveFromCrew'),
      crewAct: ActorSheetSS2eShip.#onCrewAct,
      fireAdd: ActorSheetSS2eShip.#onFireAdd,
      fireDelete: ActorSheetSS2eShip.#onFireDelete,
    },
  };

  static #onCrewAct(event, target) {
    return crewAttack(this.actor, Number(target.dataset.index));
  }

  // An Observer's change would only be refused by the server
  static #onCrewAdd() {
    if (!this.isEditable) return;
    return changeCrews(this.actor, (crews) => [...crews, { name: '', strength: 0 }]);
  }

  static #onCrewDelete(event, target) {
    if (!this.isEditable) return;
    return changeCrews(this.actor, (crews) => crews.filter((_, i) => i !== Number(target.dataset.index)));
  }

  static #onFireAdd() {
    if (!this.isEditable) return;
    const fires = this.actor.system.toObject().naval1e.damage.fires;
    return this.actor.update({ 'system.naval1e.damage.fires': [...fires, { id: foundry.utils.randomID(), location: '', intensity: 1 }] });
  }

  static #onFireDelete(event, target) {
    if (!this.isEditable) return;
    const fires = this.actor.system.toObject().naval1e.damage.fires;
    return this.actor.update({ 'system.naval1e.damage.fires': fires.filter((f) => f.id !== target.dataset.id) });
  }

  static PARTS = { sheet: { template: 'systems/svnsea2e/templates/actors/ship.hbs' } };

  static INITIAL_TAB = 'roster';

  /**
   * Organize and classify Items for Character sheets.
   *
   * @param {Object} actorData The actor to prepare.
   *
   * @return {undefined}
   */
  _prepareShipItems(data, sheetData) {
    const actorData = data.document.system;
    sheetData.adventures = getItems(data, 'shipadventure');
    sheetData.backgrounds = getItems(data, 'shipbackground');
    sheetData.origin = actorData.origin;
    sheetData.class = actorData.class;
    sheetData.crewstatus = actorData.crewstatus;
    sheetData.cargo = actorData.cargo;
    sheetData.crews = actorData.crews;
    sheetData.crewMax = actorData.crewMax;
    sheetData.crewTotal = actorData.crewTotal;
    sheetData.damaged = actorData.damaged;
    sheetData.sunk = actorData.sunk;
    sheetData.canFire = !actorData.damaged && !actorData.sunk;
    sheetData.actorId = this.actor.id;
    const origins = CONFIG.SVNSEA2E.shipOrigins;
    sheetData.shipOrigins = Object.values(origins);
    const key = shipOriginKey(actorData.origin, shipOriginLabels(origins, (text) => game.i18n.localize(text)));
    sheetData.naval1eOn = game.settings.get('svnsea2e', 'naval1e');
    if (sheetData.naval1eOn) {
      const n = actorData.naval1e;
      sheetData.n1e = n;
      sheetData.rigs = getItems(data, 'shiprig');
      sheetData.n1eTraits = NAVAL1E_TRAITS.map((t) => ({ key: t, label: `SVNSEA2E.Naval1e.Trait.${t}`, value: n.traits[t] }));
      sheetData.n1eStations = NAVAL1E_STATIONS.map((s) => ({ key: s, label: `SVNSEA2E.Naval1e.Station.${s}`, value: n.crewAllocation[s] }));
      sheetData.n1eAmmo = Object.fromEntries(NAVAL1E_AMMO.map((a) => [a, `SVNSEA2E.Naval1e.Ammo.${a}`]));
    }
    sheetData.originHint = key ? game.i18n.localize(`SVNSEA2E.ShipOriginHint.${key}`) : '';
  }

  /**
   * Process any flags that the actor might have that would affect the sheet .
   *
   * @param {Obejct} data The data object to update with any flag data.
   * @param {Object} flags The set of flags for the Actor
   */
  _processFlags(data, flags, sheetData) {
    const crew = Object.fromEntries(
      CREW_ROLES.map(([role, label]) => [
        role,
        { label: game.i18n.localize(label), cssClass: role, actors: [], dataset: { type: 'shipsCrew', role } },
      ]),
    );
    for (const { id, role } of this._roster()) {
      const actor = game.actors.get(id);
      if (actor) crew[role]?.actors.push(actor);
    }
    sheetData.crew = Object.values(crew);
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    if (!this.isEditable) return;

    this._on('.roster li.item', this._onDragCrewStart.bind(this), 'dragstart');
    this._on('.roster .items-list', this._onCrewDragOver.bind(this), 'dragover');
    this._on('.roster li.item-header', this._onCrewDragEnter, 'dragenter');
    this._on('.roster li.item-header', this._onCrewDragLeave, 'dragleave');
  }

  /**
   * Handles drop events for the Crew list (called by the core drop handler).
   *
   * @param {Event} event The originating drop event
   * @param {Actor} actor The dropped Actor document
   * @override
   */
  async _onDropActor(event, actor) {
    event.target.style.background = '';
    // A drop on a crew row (not only on a role header) still finds its role; a world actor is needed
    const role = event.target.closest('[data-role]')?.dataset.role;
    if (!role || actor.pack || !game.actors.has(actor.id)) return null;

    const roster = this._roster().filter((m) => m.id !== actor.id);
    await this.actor.update({ 'flags.svnsea2e.shipsCrew.roster': [...roster, { id: actor.id, role }] });
    return actor;
  }

  /**
   * Handles dragenter for the crews tab
   * @param {Event} event The originating dragenter event
   */
  _onCrewDragEnter(event) {
    event.target.style.background = 'rgba(0,0,0,0.3)';
  }

  /**
   * Handles dragleave for the crews tab
   * @param {Event} event The originating dragleave event
   */
  _onCrewDragLeave(event) {
    event.target.style.background = '';
  }

  /**
   * Handle dragging crew members on the sheet.
   *
   * @param {Event} event Originating dragstart event
   */
  _onDragCrewStart(event) {
    const actorId = event.currentTarget.dataset.actorId;
    const actor = game.actors.get(actorId);

    event.dataTransfer.setData('text/plain', JSON.stringify(actor.toDragData()));
  }

  /**
   * Handles ondragover for crew drag-n-drop
   *
   * @param {Event} event Orgininating ondragover event
   */
  _onCrewDragOver(event) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }

  /**
   * Remove an actor from the crew.
   *
   * @param {Event} event The originating click event
   */
  _onRemoveFromCrew(event, target) {
    const actorId = target.closest('.item').dataset.actorId;
    return this.actor.update({ 'flags.svnsea2e.shipsCrew.roster': this._roster().filter((m) => m.id !== actorId) });
  }

  /** This ship's roster, read from an older world's format when needed. */
  _roster() {
    const legacyRole = (id) => {
      const flag = game.actors.get(id)?.getFlag('svnsea2e', 'crewMember');
      return flag?.shipId === this.actor.id ? flag.role : null;
    };
    return crewRoster(this.actor.getFlag('svnsea2e', 'shipsCrew'), legacyRole);
  }
}
