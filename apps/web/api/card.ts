// GET /card/<txhash>[?run=recorded] (rewritten to /api/card?tx=…): the share page X reads for its preview.
import { pageResponse } from "./_lib/handlers.js";

export function GET(request: Request): Promise<Response> {
  return pageResponse(request);
}
