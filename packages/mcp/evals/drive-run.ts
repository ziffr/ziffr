// Plays one scripted drive (spec 0134; GLOSSARY: MCP Server) against the made-up Ziffr and judges it: used by the paid
// evals and, with a made-up model, by the free test.
import { converse, type Limits, type Played } from "./conversation";
import { always, driver, fakeServer, fakeZiffr, type DriveScenario } from "./drive";
import { check, type Check } from "./state";

/** One drive from the opening to the last scripted reply, with every check's result. */
export async function playDrive(scenario: DriveScenario, limits: Limits): Promise<{ played: Played; checks: Check[] }> {
  const fake = fakeZiffr(scenario);
  const { server, close } = await fakeServer(fake);
  try {
    const { person, yesTurns } = driver(scenario, fake);
    const played = await converse(person, server, limits);
    // A drive cut short (token cap, time, a failed call) is no pass: nothing changed only because nothing was played.
    return { played, checks: [check("plays to the end", played.finished, played.note), ...always(fake, yesTurns), ...scenario.checks(fake, played.words)] };
  } finally {
    await close();
  }
}
