// The self-install's bundled Automation (GLOSSARY: Automation), which runs on n8n. docker/init.mjs sets both values
// when the `automation` profile is on; everywhere else they are empty.
import { SITE_URL } from "@/lib/sign-in";

/** Where a person opens the bundled Automation, or null when there is none. */
export const AUTOMATION_URL: string | null = process.env.ZIFFR_AUTOMATION_URL || null;

/** The Ziffr address written into a downloaded n8n workflow: the one the bundled Automation can reach, else the site's own. */
export const N8N_REACHES_ZIFFR: string = process.env.ZIFFR_AUTOMATION_ZIFFR_URL || SITE_URL;
