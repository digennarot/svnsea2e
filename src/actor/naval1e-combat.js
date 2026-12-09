// Optional 1e naval layer (world setting `naval1e`): rolls, broadsides and boarding. Rules live in naval1e.js.
import { findBestPartition } from '../roll/partition.js';
import { ActorType } from '../enums.js';
import { updateInitiative } from '../combat.js';
import {
  TARGET_DAMAGE_AREA, boardingCheck, broadsideCost, broadsideDice, isCriticalHit, naval1eDamageUpdate,
  naval1eExplodes, volleyHits,
} from './naval1e.js';

const TEMPLATE = 'systems/svnsea2e/templates/chats/naval1e-card.hbs';
const BATTERY = { short: 'shortRangeCannons', long: 'longRangeCannons', chase: 'chaseCannons' };
// 2e has no Craft or Command skill: Sailing and Warfare stand in for them
const ABSORB = { hull: ['hull', 'sailing'], sails: ['sails', 'athletics'], crew: ['discipline', 'warfare'] };

const t = (key, data) => game.i18n.localize(`SVNSEA2E.Naval1e.${key}`, data);
const warn = (key, data) => { ui.notifications.warn(t(key, data)); return null; };
const enabled = () => game.settings.get('svnsea2e', 'naval1e') || warn('Disabled');

async function rollDice(n, explodes) {
  if (n <= 0) return { rolls: [], raises: 0 };
  const r = await new Roll(`${n}d10${explodes ? 'x' : ''}`).evaluate();
  if (game.dice3d) await game.dice3d.showForRoll(r, game.user, true);
  const rolls = r.terms[0].results.map((d) => d.result).sort((a, b) => a - b);
  return { rolls, raises: findBestPartition(rolls, 10).raises };
}

/**
 * Ship Trait + the Hero's Skill (or the ship's Discipline for an NPC officer), plus Ship Hero Points
 * (the ship's owner) and Danger Points (the GM), each +1 die. A hulled ship's 10s do not explode.
 */
export async function naval1eRoll({ ship, traitKey, hero = null, skillKey = null, heroPoints = 0, dangerPoints = 0 }) {
  const n = ship.system.naval1e;
  if (heroPoints > 0 && (!ship.isOwner || heroPoints > n.heroPoints.value)) return warn('NoHeroPoints');
  const danger = dangerPoints > 0 ? game.actors.find((a) => a.type === ActorType.DANGERPOINTS) : null;
  if (dangerPoints > 0 && (!game.user.isGM || !danger || danger.system.points < dangerPoints)) return warn('NoDangerPoints');
  if (heroPoints > 0) await ship.update({ 'system.naval1e.heroPoints.value': n.heroPoints.value - heroPoints });
  if (danger) await danger.update({ 'system.points': danger.system.points - dangerPoints });
  const skill = hero ? (hero.system.skills?.[skillKey]?.value ?? 0) : n.traits.discipline;
  const explodes = naval1eExplodes(n.derived);
  return { ...(await rollDice(n.traits[traitKey] + skill + heroPoints + dangerPoints, explodes)), explodes };
}

/** The attacker's owner fires: pays the Raises, rolls the damage and posts a card the defender absorbs from. */
export async function fireBattery({
  attackerShip, defenderShip, batteryType = 'short', targetArea = 'hull', crossingTheT = false, activeDefense = null,
  upwind = false,
}) {
  if (!enabled()) return null;
  if (!attackerShip?.isOwner || defenderShip?.type !== 'ship' || !BATTERY[batteryType] || !TARGET_DAMAGE_AREA[targetArea])
    return warn('CannotFire');
  const n = attackerShip.system.naval1e;
  const { cost, blocked } = broadsideCost({
    distanceRaises: n.navigation.distanceRaises, targetArea, ammo: n.navigation.loadedAmmo,
    weatherGage: n.navigation.weatherGage, upwind,
  });
  if (blocked) return warn('AmmoOutOfRange');
  // In combat the broadside is paid from the ship's Raises; outside combat the card only shows the cost
  const inCombat = !!game.combat?.getCombatantsByActor(attackerShip).length;
  const shipRaises = attackerShip.system.initiative ?? 0;
  if (inCombat && shipRaises < cost) return warn('NotEnoughRaises', { cost, raises: shipRaises });
  const mods = broadsideDice({ dice: n.derived[BATTERY[batteryType]], targetArea, crossingTheT, activeDefense });
  const explodes = naval1eExplodes(n.derived);
  const { rolls, raises } = await rollDice(mods.dice, explodes);
  const volley = {
    defender: defenderShip.uuid, area: TARGET_DAMAGE_AREA[targetArea], damage: raises * mods.multiplier,
  };
  const content = await foundry.applications.handlebars.renderTemplate(TEMPLATE, {
    volley: true, attacker: attackerShip.name, defender: defenderShip.name, cost, rolls, explodes,
    target: t(`Target.${targetArea}`), damage: volley.damage, doubled: mods.multiplier > 1,
    critical: isCriticalHit(rolls), area: volley.area,
  });
  // Spent only once the card is ready, so a failed roll or render costs nothing
  if (inCombat) await updateInitiative(attackerShip, shipRaises - cost);
  return ChatMessage.create({
    style: CONST.CHAT_MESSAGE_STYLES.OTHER, content, speaker: ChatMessage.getSpeaker({ actor: attackerShip }),
    flags: { svnsea2e: { naval1eVolley: volley } },
  });
}

/** The defender's owner absorbs a volley once: Trait + Skill per area, the rest becomes damage. */
async function absorb(message) {
  // Read from the message flags, not the button's data attributes: the DOM is client-editable
  const volley = message?.getFlag('svnsea2e', 'naval1eVolley');
  const ship = volley && fromUuidSync(volley.defender);
  if (!ship?.isOwner) return warn('NotDefender');
  if (ship.getFlag('svnsea2e', 'naval1eAbsorbed')?.[message.id]) return warn('AlreadyAbsorbed');
  const [traitKey, skillKey] = ABSORB[volley.area];
  const result = await naval1eRoll({ ship, traitKey, hero: game.user.character, skillKey });
  if (!result) return null;
  const hits = volleyHits({ damageRaises: volley.damage, absorbRaises: result.raises });
  await ship.update({
    ...naval1eDamageUpdate(ship.system.naval1e.damage, volley.area, hits),
    // One key per volley, so an older card cannot be absorbed again
    [`flags.svnsea2e.naval1eAbsorbed.${message.id}`]: true,
  });
  const content = await foundry.applications.handlebars.renderTemplate(TEMPLATE, {
    absorbed: true, defender: ship.name, rolls: result.rolls, explodes: result.explodes, absorbRaises: result.raises,
    hits, area: t(`Trait.${volley.area}`),
  });
  return ChatMessage.create({
    style: CONST.CHAT_MESSAGE_STYLES.OTHER, content, speaker: ChatMessage.getSpeaker({ actor: ship }),
  });
}

/** Quick boarding at 1 Raise of distance: compares the boarding strengths, Ship Adventures included. */
export async function resolveBoarding({ attackerShip, defenderShip, isFirstRound = false }) {
  if (!enabled()) return null;
  if (attackerShip?.type !== 'ship' || defenderShip?.type !== 'ship') return warn('CannotBoard');
  const r = boardingCheck({
    distanceRaises: attackerShip.system.naval1e.navigation.distanceRaises,
    attacker: attackerShip.system.naval1e.derived, defender: defenderShip.system.naval1e.derived, isFirstRound,
  });
  if (!r.allowed) return warn('BoardingOutOfRange');
  const content = await foundry.applications.handlebars.renderTemplate(TEMPLATE, {
    boarding: true, attacker: attackerShip.name, defender: defenderShip.name, ...r,
    edgeName: r.edge === 'attacker' ? attackerShip.name : r.edge === 'defender' ? defenderShip.name : null,
  });
  return ChatMessage.create({
    style: CONST.CHAT_MESSAGE_STYLES.OTHER, content, speaker: ChatMessage.getSpeaker({ actor: attackerShip }),
  });
}

/** Message ids being absorbed right now: blocks a fast double click before the ship flag is saved. */
const absorbing = new Set();

export function onNaval1eAbsorbClick(target) {
  const message = game.messages.get(target.closest('[data-message-id]')?.dataset.messageId);
  if (!message || absorbing.has(message.id)) return Promise.resolve();
  absorbing.add(message.id);
  return absorb(message).finally(() => absorbing.delete(message.id));
}

/** Only the defender's owners see the absorb button. */
export function hideNaval1eAbsorb(message, html) {
  const button = html.querySelector('.naval1e-absorb');
  const defender = message.getFlag('svnsea2e', 'naval1eVolley')?.defender;
  if (button && !fromUuidSync(defender)?.isOwner) button.remove();
}
