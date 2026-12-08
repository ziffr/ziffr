// The Welcome Email's switch (GLOSSARY: Welcome Email), apart from the sending so that the settings page can ask it
// without loading the job.

/** Whether the Installation sends the Welcome Email: ZIFFR_WELCOME_MAIL, off unless switched on. */
export const welcomeMailSwitchedOn = (settings: Record<string, string | undefined>): boolean => settings.ZIFFR_WELCOME_MAIL?.trim().toLowerCase() === "true";
