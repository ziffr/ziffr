// /api/v1/metrics/{slug}/notes (spec 0064; GLOSSARY: Value Note). POST: adds a note to a value already there (scope
// values:submit), as the key's creator.
import { Refused } from "@ziffr/core/actor";
import { addValueNoteByKey } from "@ziffr/core/api-value-notes";
import { errorBody, json, jsonBody } from "@/lib/api";
import { metricRoute } from "@/lib/api-metric-route";
import { AddValueNote, ValueNoteAnswer } from "../../../schemas";

/** 201 with the note's id; 422 when it cannot be written, in the core's words, which tell a key that may not read
 * metrics nothing about the period. The same words on the same value again add nothing, so a retry is safe. */
export const POST = metricRoute("values:submit", async (actor, req, slug) => {
  const input = AddValueNote.parse(await jsonBody(req));
  try {
    return json(ValueNoteAnswer.parse(await addValueNoteByKey(actor, slug, input)), 201);
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    const body = errorBody("unprocessable", e.message);
    return json(body.body, body.status);
  }
});
