// What every screen of First Steps gets (spec 0067; GLOSSARY: First Steps).
import type { TrialWelcome } from "@ziffr/core/trial-welcome";
import type { FirstStepsAnswers, FirstStepsResume, FirstStepsScreen } from "@ziffr/core/first-steps-screens";
import type { FirstStepsPicks } from "@ziffr/core/first-steps";
import type { NewWorkspacePlacement } from "@ziffr/core/new-workspace-placement";
import type { NewWorkspaceOffer } from "@ziffr/core/trials";
import type { AboutAnswers } from "../draft";

/** One suggested first Metric: its catalog id, name, plain sentence and how often it is due. */
export type FirstStepsOffer = { id: number; name: string; line: string; often: string; monthly: boolean };

/** What the clean slate's screens show: the name of the first Metric once there is one, the suggestions and the picks. */
export type FirstStepsClean = { metricName: string | null; offers: FirstStepsOffer[]; askCompany: boolean } & FirstStepsPicks;

/** What the server tells the browser, and nothing more: the asker's own id (to key their draft), the Workspace they made
 * here with its answers, the Workspaces they may ask to join, and what this Ziffr offers a newcomer. */
export type FirstStepsContext = {
  personId: string;
  /** The person's own name as the profile has it, or "" where sign-in only had their address. */
  personName: string;
  /** Null until the Workspace exists. */
  workspace: { id: string; answers: FirstStepsAnswers; resume: FirstStepsResume } | null;
  /** Null until the Workspace exists. */
  clean: FirstStepsClean | null;
  joinable: { id: string; name: string; asked: boolean }[];
  /** Whether one more Workspace may be made, and what to say about it; null once the Workspace exists. */
  offer: NewWorkspaceOffer | null;
  /** The numbers of the trial this Workspace is or the new one will be; null where it is none. */
  trial?: TrialWelcome | null;
  /** Where "Compare plans" on the last screen leads: the plans in Ziffr for who may buy here, else the public page of plans;
   * null where there is no trial or nothing to buy. */
  compare?: string | null;
  /** The day this Workspace's trial ends, in words; null before the Workspace is made. */
  trialEnds?: string | null;
  /** Which Organisation the new Workspace joins, hosted only; null once the Workspace exists. */
  placement: NewWorkspacePlacement | null;
  /** The sign-up link's Partner Code, only where a new Organisation will carry it. */
  partnerCode?: string | null;
  /** Whether the person belongs to a Workspace, so there is a Home to go back to. */
  hasWorkspace: boolean;
  importOffered: boolean;
  /** The person's own Practice Workspace (its id, whether it is ready), or null; only where they have no Workspace of their own yet. */
  practice?: { id: string; ready: boolean } | null;
  /** The Workspace was made, but not every answer was saved. */
  unsaved: boolean;
  /** The chapters the server draws: the New metric wizard and the first Dashboard. */
  wizard?: React.ReactNode;
  dashboard?: React.ReactNode;
};

/** A screen's way to read and give answers and to move on. */
export type ScreenProps = {
  context: FirstStepsContext;
  answers: FirstStepsAnswers;
  /** Keeps part of the answers. */
  update: (patch: Partial<FirstStepsAnswers>) => void;
  /** The About you answers kept so far. */
  about: AboutAnswers;
  updateAbout: (patch: Partial<AboutAnswers>) => void;
  /** Opens a screen; `query` adds to its address what the screen shows, such as which set. */
  go: (screen: FirstStepsScreen, query?: Record<string, string>) => void;
  /** Drops the draft and loads a page anew, for when the server has the answers. */
  leave: (url: string) => void;
};
