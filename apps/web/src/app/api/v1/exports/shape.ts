// How an Export Run is written in the API's answers (GLOSSARY: Export Run; spec 0132, ticket #3517).
import type { ApiExportRun } from "@ziffr/core/api-exports";

/** The API's shape of one run. */
export const runBody = (r: ApiExportRun) => ({
  number: r.number, format: r.format, created_at: r.createdAt, finished_at: r.finishedAt, expires_at: r.expiresAt,
  rows: r.rows, metrics: r.metrics, left_out: r.leftOut, size: r.size, files: r.files.map((f) => ({ name: f.name, rows: f.rows, size: f.size, sha256: f.sha256 })),
});
