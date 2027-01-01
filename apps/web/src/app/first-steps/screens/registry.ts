// Which component draws which screen of First Steps (spec 0067; GLOSSARY: First Steps): one file per screen.
import type { ComponentType } from "react";
import type { FirstStepsScreen } from "@ziffr/core/first-steps-screens";
import { AboutScreen } from "./about";
import { DoneScreen } from "./done";
import { FinishScreen } from "./finish";
import { FirstScreen } from "./first";
import { DashboardScreen } from "./dashboard";
import { PlanScreen } from "./plan";
import { SenderScreen } from "./sender";
import { SetScreen } from "./set";
import { SetsScreen } from "./sets";
import type { ScreenProps } from "./types";
import { ValueScreen } from "./value";
import { WorkspaceScreen } from "./workspace";

/** Every screen, by the name `?step=` takes. */
export const SCREENS: Record<FirstStepsScreen, ComponentType<ScreenProps>> = {
  plan: PlanScreen, about: AboutScreen, workspace: WorkspaceScreen, sets: SetsScreen, set: SetScreen, first: FirstScreen, own: FirstScreen, value: ValueScreen, sender: SenderScreen, dashboard: DashboardScreen, done: DoneScreen, finish: FinishScreen,
};
