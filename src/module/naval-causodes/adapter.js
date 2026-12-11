// SvnSea2eAdapter: 7th Sea 2e for causodes-shipcombat-core. The core thinks in
// success levels (SL): here SL = Raises. Built from the core's runtime API
// (never imported), only once the guard in index.js has passed.
import { ROLE_SKILLS, poolRaises, explodes, initiativeTotal, ratedRaises, shotHits } from './rules.js';

export const MODULE_ID = 'svnsea2e';
const TRAITS = ['brawn', 'finesse', 'resolve', 'wits', 'panache'];
const ROLE_OF_STATION = {
  captain: 'leadership', pilot: 'pilot', gunner: 'gunner',
  engineer: 'engineering', sensors: 'sensors', ordnance: 'ordnance',
};

const cap = (key) => key.charAt(0).toUpperCase() + key.slice(1);
const skillLabel = (key) => game.i18n.localize(`SVNSEA2E.Skill${cap(key)}`);
const traitLabel = (key) => game.i18n.localize(`SVNSEA2E.Trait${cap(key)}`);
// shortcut: a "skill|Trait" override matches the Trait label of the current language only; map every language if mixed-language tables need it
const traitKey = (spec) => TRAITS.find((t) => t === spec || traitLabel(t) === spec) ?? null;

const activeDice = (roll) => roll.dice.flatMap((d) => d.results).filter((r) => r.active !== false).map((r) => r.result);
const naturalDie = (roll) => activeDice(roll)[0] ?? 0;

export function createAdapter({ SystemAdapter }) {
  return class SvnSea2eAdapter extends SystemAdapter {
    get moduleId() { return MODULE_ID; }
    get systemName() { return '7th Sea 2e'; }

    get allocationUnitTerms() {
      return {
        singular: game.i18n.localize('SVNSEA2E.Causodes.Raise'),
        plural: game.i18n.localize('SVNSEA2E.Causodes.Raises'),
      };
    }

    get SheetBaseClass() {
      return foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.sheets.ActorSheetV2);
    }
    get ItemSheetBaseClass() {
      return foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.sheets.ItemSheetV2);
    }
    get ActorModelBaseClass() { return foundry.abstract.TypeDataModel; }
    get ItemModelBaseClass() { return foundry.abstract.TypeDataModel; }
    get sheetCSSClasses() { return ['svnsea2e-causodes']; }

    /* Skills: a core role skill, or a "skill|Trait" pair chosen on the ship sheet */
    resolveSkill(roleSkill) {
      if (ROLE_SKILLS[roleSkill]) {
        const { skill, trait } = ROLE_SKILLS[roleSkill];
        return { key: skill, specialisation: trait };
      }
      if (roleSkill?.includes('|')) {
        const [key, spec] = roleSkill.split('|');
        return { key, specialisation: traitKey(spec) };
      }
      throw new Error(`${MODULE_ID} | unknown role skill "${roleSkill}"`);
    }

    getDefaultRoleSkillMapping() {
      return Object.fromEntries(Object.entries(ROLE_OF_STATION).map(([station, roleSkill]) => {
        const { skill, trait } = ROLE_SKILLS[roleSkill];
        return [station, {
          skillKey: skill,
          specialisation: traitLabel(trait),
          rootLabel: skillLabel(skill),
          label: `${traitLabel(trait)} + ${skillLabel(skill)}`,
        }];
      }));
    }

    async getRoleSkillOptions() {
      const skills = Object.keys(CONFIG.SVNSEA2E?.skills ?? {});
      return skills.flatMap((skill) => TRAITS.map((trait) => ({
        value: `${skill}|${traitLabel(trait)}`,
        skillKey: skill,
        specName: traitLabel(trait),
        label: `${traitLabel(trait)} + ${skillLabel(skill)}`,
      }))).sort((a, b) => a.label.localeCompare(b.label));
    }

    getSkillLabel(key) { return skillLabel(key); }

    getSkillScore(actor, skillKey) {
      return actor?.system?.skills?.[skillKey]?.value ?? null;
    }

    isCrewActorEligible(actor) {
      return ['playercharacter', 'hero'].includes(actor?.type);
    }

    /* Rolls: Trait + Skill d10 (± bonus dice), Raises from sums of 10 */
    getRollDiceIcon() { return 'fa-dice-d10'; }

    async _rollPool(crewActor, roleSkill, { modifier = 0, flavor, speaker } = {}) {
      const { key, specialisation } = this.resolveSkill(roleSkill);
      const skill = crewActor?.system?.skills?.[key]?.value ?? 0;
      const trait = crewActor?.system?.traits?.[specialisation]?.value ?? 0;
      const n = Math.max(trait + skill + Math.round(modifier), 0);
      const roll = await new Roll(`${n}d10${explodes(skill) ? 'x' : ''}`).evaluate();
      const dice = activeDice(roll);
      const SL = poolRaises(dice, skill);
      const label = `${traitLabel(specialisation)} + ${skillLabel(key)}`;
      const message = await roll.toMessage({
        flavor: `${flavor ?? label}: ${game.i18n.format('SVNSEA2E.Causodes.RaisesCount', { n: SL })}`,
        speaker: speaker ?? ChatMessage.getSpeaker({ actor: crewActor }),
        flags: { [MODULE_ID]: { SL } },
      });
      return { SL, dice, roll, message };
    }

    async rollSkillTest(crewActor, roleSkill, options = {}) {
      const { SL, roll, message } = await this._rollPool(crewActor, roleSkill, options);
      return { SL, succeeded: SL > 0, roll, messageId: message?.id ?? '' };
    }

    parseRollResultFromMessage(message) {
      const SL = message?.getFlag?.(MODULE_ID, 'SL');
      return { SL: typeof SL === 'number' ? SL : null, roll: message?.rolls?.[0] ?? null };
    }

    isOverclockSuccess(result) { return (result?.SL ?? 0) > 0; }

    /* Initiative: Raises, with the dice total as a tie-break (never a d20) */
    async rollShipInitiative(crewActor, roleSkill, options = {}) {
      const { SL, dice, roll, message } = await this._rollPool(crewActor, roleSkill, options);
      return { total: initiativeTotal(SL, dice), roll, message };
    }

    async rollShipInitiativeFromAttribute(attributeValue, flavorLabel, options = {}) {
      const roll = await new Roll('1d10').evaluate();
      const die = naturalDie(roll);
      const message = await roll.toMessage({ flavor: flavorLabel, speaker: options.speaker ?? {} });
      return { total: initiativeTotal(ratedRaises(die, Number(attributeValue) || 0), [die]), roll, message };
    }

    /* Single shots and NPC rolls: one d10 plus a rating, every full 10 is a Raise */
    getRollFormula() { return '1d10'; }
    getModifierStepSize() { return 1; }
    getHitBonusStep() { return 1; }
    getAccuracyAllocationStep() { return 1; }
    getSensorDisruptionPenalty() { return 1; }
    getMaxDecayBands() { return 3; }

    computeSuccessLevel(roll, target) { return ratedRaises(naturalDie(roll), Number(target) || 0); }

    // the pilot's evasion raises the sum a shot must reach
    getTargetAC(actor) { return 10 + (actor?.system?.resources?.pilot?.allocEvasion ?? 0); }

    isHit(roll, accuracy, targetAC = null) { return shotHits(naturalDie(roll), accuracy, targetAC ?? 10); }
    isCriticalHit(roll) { return naturalDie(roll) === 10; }
    isCriticalMiss(roll) { return naturalDie(roll) === 1; }

    formatModifier(value) { return `${value >= 0 ? '+' : ''}${value}`; }
    formatTargetNumber(target) { return `${target}+`; }
    formatAccuracyDisplay(accuracy, targetAC = null) { return `1d10 ${this.formatModifier(accuracy)} ⇒ ${targetAC ?? 10}+`; }
    formatChatAccuracyDisplay(_accuracy, targetAC) { return `${targetAC ?? 10}+`; }
    formatChatHitMod(accuracy) { return accuracy === null ? null : this.formatModifier(accuracy); }

    // The core does not call this today (it resolves shots with isHit); kept as one shot so the contract holds
    async resolveHitRoll({ modifiers = [], weaponItem, targetActor, options = {} }) {
      const accuracy = modifiers.reduce((sum, m) => sum + (m.value ?? 0), 0);
      const target = this.getTargetAC(targetActor);
      const roll = await new Roll('1d10').evaluate();
      const die = naturalDie(roll);
      const hit = shotHits(die, accuracy, target);
      const message = await roll.toMessage({ flavor: options.flavor ?? weaponItem?.name ?? '', speaker: options.speaker ?? {} });
      return {
        hit,
        sl: hit ? Math.max(1, ratedRaises(die, accuracy)) : -1,
        roll,
        message,
        displayTarget: target,
        breakdownParts: modifiers.filter((m) => m.value).map((m) => `${m.label ?? m.key ?? '?'}: ${this.formatModifier(m.value)}`),
      };
    }
  };
}
