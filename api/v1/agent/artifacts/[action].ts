import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  handleArtifactPreview,
  handleArtifactLibraryList,
  handleArtifactLibraryRename,
  handleArtifactLibraryDelete,
  handleArtifactResolve,
  handleArtifactResolveFile,
  handleArtifactTypedPreview,
} from "../../../../src/server/agent-artifact-routes.js";
import { sendError } from "../../../../src/server/agent-runtime.js";

function routeAction(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value.join("/") : (value ?? "");
}

/**
 * Keep the public artifact URLs stable while serving them from one Vercel
 * Serverless Function. Each artifact endpoint is a single path segment.
 * This keeps the Hobby deployment below its 12-function limit.
 */
export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  switch (routeAction(req.query.action)) {
    case "list":
      await handleArtifactLibraryList(req, res);
      return;
    case "rename":
      await handleArtifactLibraryRename(req, res);
      return;
    case "delete":
      await handleArtifactLibraryDelete(req, res);
      return;
    case "preview":
      await handleArtifactPreview(req, res);
      return;
    case "resolve":
      await handleArtifactResolve(req, res);
      return;
    case "resolve-file":
      await handleArtifactResolveFile(req, res);
      return;
    case "typed-preview":
      await handleArtifactTypedPreview(req, res);
      return;
    default:
      sendError(res, 404, "ARTIFACT_ROUTE_NOT_FOUND", "The requested artifact endpoint does not exist.");
  }
}
