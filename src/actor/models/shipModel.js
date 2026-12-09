import { template_schema_base } from "./shared";

import { shipDerived, shipOriginKey, shipOriginLabels, shipTrack } from "../rules";
import { NAVAL1E_AMMO, NAVAL1E_TRAITS, naval1eDerived } from "../naval1e";

const {
  ArrayField,
  BooleanField,
  SchemaField,
  NumberField,
  StringField,
  HTMLField
} = foundry.data.fields;

function int(initial = 0, min = 0, max) {
  return new NumberField({ required: true, integer: true, min, max, initial });
}

const shipSchema = {
  ...template_schema_base(),

  background: new StringField(),
  class: new StringField(),
  cargo: new HTMLField(),
  origin: new StringField(),
  crewstatus: new StringField(),
  wealth: new NumberField({ required: true, integer: true, min: 0, initial: 0 }),
  // Crew strength (10, +5 for Eisen ships), split into Crews that act like Brute Squads
  crewMax: new NumberField({ required: true, integer: true, min: 0, initial: 10 }),
  crews: new ArrayField(new SchemaField({
    name: new StringField(),
    strength: new NumberField({ required: true, integer: true, min: 0, initial: 5 }),
  }), { initial: [{ name: "", strength: 10 }] }),
  sunk: new BooleanField({ initial: false }),
  // Optional 1e layer (world setting `naval1e`): kept apart so the 2e track above never reads it
  naval1e: new SchemaField({
    traits: new SchemaField(Object.fromEntries(NAVAL1E_TRAITS.map((t) => [t, int(2, 1, 5)]))),
    crewAllocation: new SchemaField({
      gunCrews: int(), topmen: int(), workGang: int(), boardingParty: int(),
      reassignedThisRound: new BooleanField({ initial: false }),
    }),
    damage: new SchemaField({
      hull: new SchemaField({ hits: int(), structuralDamage: int() }),
      sails: new SchemaField({ hits: int(), lostPoints: int() }),
      crew: new SchemaField({ hits: int(), lostPoints: int() }),
      fires: new ArrayField(new SchemaField({
        id: new StringField({ required: true, blank: false, initial: () => foundry.utils.randomID() }),
        location: new StringField(),
        intensity: int(1),
      })),
    }),
    navigation: new SchemaField({
      weatherGage: new BooleanField({ initial: false }),
      distanceRaises: int(6),
      loadedAmmo: new StringField({ required: true, choices: NAVAL1E_AMMO, initial: "round" }),
    }),
    heroPoints: new SchemaField({ value: int(), max: int() }),
  }),
}

// Ship Backgrounds are hand-made or from the compendium: only the name identifies them
const FAMOUS_BATTLE_NAMES = ["battaglia famosa", "famous battle"];

export class ShipModel extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return shipSchema;
  }

  /** wounds/dwounds are the ship's Hits and Critical Hits; their size depends on Origin and Backgrounds. */
  prepareDerivedData() {
    const famousBattle = !!this.parent?.items?.some(
      (i) => i.type === "shipbackground" && FAMOUS_BATTLE_NAMES.includes(i.name?.trim().toLowerCase()),
    );
    const labels = shipOriginLabels(CONFIG.SVNSEA2E?.shipOrigins, (text) => game.i18n?.localize(text) ?? text);
    const castille = shipOriginKey(this.origin, labels) === "castille";
    const track = shipTrack({ castille, famousBattle });
    this.wounds.max = track.hitsMax;
    this.wounds.value = Math.min(this.wounds.value, track.hitsMax);
    this.dwounds.max = track.criticalsMax;
    this.dwounds.value = Math.min(this.dwounds.value, track.criticalsMax);
    Object.assign(this, shipDerived(this.dwounds.value, this.dwounds.max, this.crews));

    const items = this.parent?.items ?? [];
    const n = this.naval1e;
    n.derived = naval1eDerived(n, items.filter((i) => i.type === "shipadventure").map((i) => i.system));
    n.heroPoints.max = n.derived.heroPointsMax;
    n.heroPoints.value = Math.min(n.heroPoints.value, n.heroPoints.max);
    n.rig = items.find((i) => i.type === "shiprig")?.system ?? null;
  }
}
