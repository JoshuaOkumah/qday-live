// GET /card/<txhash>.png[?run=recorded] (rewritten to /api/card-image?tx=…): the survivor card PNG, only for verified runs.
import { imageResponse } from "./_lib/handlers.js";

export function GET(request: Request): Promise<Response> {
  return imageResponse(request);
}

// Crawlers sometimes check with HEAD first; answer it the same way (the body is dropped).
export { GET as HEAD };
