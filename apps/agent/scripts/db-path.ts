// The database file the service uses, for the admin scripts (same DB_PATH variable and default as src/config.ts).
export function loadConfigDbPath(): string { return process.env.DB_PATH ?? "data/agent.sqlite"; }
