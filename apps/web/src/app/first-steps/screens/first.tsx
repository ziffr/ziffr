// First Steps, the chapter "Your first Metric" (spec 0151; GLOSSARY: First Steps, Metric): the New metric wizard itself,
// drawn by the page. A Metric that was there when the screen opened is named, with the way on.
import { useState } from "react";
import { firstName } from "@ziffr/core/first-steps-screens";
import { Button } from "@/components/ui/button";
import { ScreenHeading, Unsaved } from "../parts";
import type { ScreenProps } from "./types";

/** The wizard, or what is there already. */
export function FirstScreen({ context, leave }: ScreenProps) {
  // Read once: making the Metric draws the page again, and the wizard must stay to connect it.
  const [had] = useState(context.clean?.metricName ?? null);
  const hello = firstName(context.personName);
  if (!context.clean) return null;
  const on = () => leave("/first-steps?step=dashboard");
  if (had) {
    return (
      <>
        <ScreenHeading title={`${had} is added.`}>Next, give it a place to be seen.</ScreenHeading>
        <Button type="button" className="h-11 w-full md:h-10" onClick={on}>Go on to your Dashboard</Button>
      </>
    );
  }
  return (
    <>
      <ScreenHeading title={`${context.workspace?.answers.name} is ready${hello ? `, ${hello}` : ""}. Add your first Metric?`}>A Metric is something you follow over time.</ScreenHeading>
      {context.unsaved && <Unsaved />}
      {context.wizard}
    </>
  );
}
