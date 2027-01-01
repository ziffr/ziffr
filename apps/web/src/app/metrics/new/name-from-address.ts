// The name a New metric address may fill in (GLOSSARY: Metric): an example on the empty Home, a Rating asked for by name.

/** The address is untrusted: only one string, without control characters, cut to the length a name may have. The result is
 * only ever shown in the form's field; saving it is checked by the core like any typed name. */
export const nameFromAddress = (value: unknown) => typeof value === "string" ? value.replace(/\p{Cc}/gu, " ").trim().slice(0, 120) : "";
