// Promotion (spec 0136): a refusal that the person can lift by confirming: a Total open to people who do not see every
// part, or a Dashboard or Deck that more people would see Metrics on. It says which, so the screen can offer the tick.
import { Refused } from "@ziffr/core/actor";
import type { PartRef } from "./kinds";

/** What the person confirms: `open` for a Total, `reveal` for a Dashboard or Deck. */
export type Confirm = "open" | "reveal";

/** A Refused that asks for a confirmation; `part` names the part by its id in the source, where one part asks. */
export class ConfirmNeeded extends Refused {
  constructor(message: string, readonly confirm: Confirm, readonly part?: PartRef) {
    super(message);
  }
}
