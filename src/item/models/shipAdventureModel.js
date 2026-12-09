import { template_schema_base } from "./shared";

const { BooleanField, NumberField, SchemaField, StringField } = foundry.data.fields;

const num = (initial, integer = true) => new NumberField({ required: true, integer, min: 0, initial });

const shipAdventureSchema = {
  ...template_schema_base(),
  // Optional 1e layer (world setting `naval1e`): the GM fills these, the 2e rules never read them
  cost: new NumberField({ required: true, integer: true, min: 1, max: 5, initial: 1 }),
  category: new StringField(),
  isRepeatable: new BooleanField({ initial: false }),
  modifiers: new SchemaField({
    crewCapacityMultiplier: num(1, false),
    boardingCrewBonus: num(0),
    boardingCrewMultiplier: num(1, false),
    shortRangeCannonBonus: num(0),
    longRangeCannonPenalty: num(0),
    allowDoubleFire: new BooleanField({ initial: false }),
    boardingDefenseEffect: new StringField(),
  }),
};

export class ShipAdventureModel extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return shipAdventureSchema;
  }
}
