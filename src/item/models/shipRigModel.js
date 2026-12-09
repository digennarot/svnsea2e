import { template_schema_base } from "./shared";
import { NAVAL1E_MANEUVERS, NAVAL1E_RIGS, rigManeuverModifier } from "../../actor/naval1e";

const { NumberField, SchemaField, StringField } = foundry.data.fields;

/** A ship's rig (optional 1e layer): the GM sets its bonus or penalty on each maneuver. */
export class ShipRigModel extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      ...template_schema_base(),
      rigType: new StringField({ required: true, choices: NAVAL1E_RIGS, initial: "square" }),
      maneuvers: new SchemaField(Object.fromEntries(NAVAL1E_MANEUVERS.map((m) => [
        m, new NumberField({ required: true, integer: true, min: -5, max: 5, initial: 0 }),
      ]))),
    };
  }

  maneuverModifier(maneuver) {
    return rigManeuverModifier(this, maneuver);
  }
}
