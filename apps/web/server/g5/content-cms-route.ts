import { z } from "zod";
import { AuthError } from "../../features/auth/domain/auth-errors";
import type { AdminSession } from "../admin/admin-session-gate";
import {
  CmsError,
  commandPayload,
  quizCommandPayload,
  type ContentCmsRepository,
} from "./content-cms";
export interface CmsRouteDeps {
  authorize(input: {
    authorization: string;
    correlationId: string;
  }): Promise<AdminSession>;
  repository: ContentCmsRepository;
  invalidatePublicContent(): void;
}
export function correlation(request: Request) {
  const value = request.headers.get("x-correlation-id")?.trim();
  return z.string().uuid().safeParse(value).success
    ? value!
    : crypto.randomUUID();
}
async function actor(request: Request, deps: CmsRouteDeps, id: string) {
  return deps.authorize({
    authorization: request.headers.get("authorization") ?? "",
    correlationId: id,
  });
}
function failure(error: unknown) {
  if (error instanceof AuthError)
    return Response.json({ error: error.code }, { status: error.status });
  if (error instanceof z.ZodError)
    return Response.json(
      { error: "INVALID_REQUEST", issues: error.issues },
      { status: 400 },
    );
  if (error instanceof CmsError)
    return Response.json(
      { error: error.code, message: error.message },
      { status: { NOT_FOUND: 404, FORBIDDEN: 403, INVALID: 409, UNAVAILABLE: 503 }[error.code] },
    );
  return Response.json({ error: "INTERNAL_ERROR" }, { status: 500 });
}
export function celebrityHandlers(deps: CmsRouteDeps) {
  return {
    async GET(request: Request) {
      try {
        const c = correlation(request),
          admin = await actor(request, deps, c),
          id = new URL(request.url).searchParams.get("id");
        const items = await deps.repository.celebrities(admin, id);
        const platformFollowers = await deps.repository.platformFollowers(admin, id).catch(() => null);
        const displayNames = await deps.repository.displayNames(admin, id).catch(() => null);
        return Response.json({
          items,
          displayNames,
          platformFollowers,
          followersUnavailable: platformFollowers === null,
          role: admin.role,
        });
      } catch (e) {
        return failure(e);
      }
    },
    async POST(request: Request) {
      try {
        const c = correlation(request),
          admin = await actor(request, deps, c),
          body = commandPayload.parse(await request.json());
        if (body.action === "retry_registration") {
          return Response.json(await deps.repository.retryRegistration(admin, c, body.celebrityId));
        }
        if (body.action === "save_platform_followers") {
          const result = await deps.repository.savePlatformFollowers(admin, c, body.celebrityId, body.items);
          return Response.json({ platformFollowers: result });
        }
        if (body.action === "save_display_names") {
          const result = await deps.repository.saveDisplayNames(admin, c, body.celebrityId, body.names);
          deps.invalidatePublicContent();
          return Response.json({ displayNames: result });
        }
        if (body.action === "save") {
          const result = await deps.repository.saveCelebrity(
              admin,
              c,
              body.celebrityId,
              body.payload,
          );
          deps.invalidatePublicContent();
          return Response.json(result);
        }
        if (body.action === "archive") {
          const result = await deps.repository.archive(
            admin,
            c,
            body.celebrityId,
            body.reason,
          );
          deps.invalidatePublicContent();
          return Response.json(result);
        }
        const result = await deps.repository.publication(
          admin,
          c,
          body.celebrityId,
          body.action === "publish",
        );
        deps.invalidatePublicContent();
        return Response.json(result);
      } catch (e) {
        return failure(e);
      }
    },
  };
}
export function quizHandlers(deps: CmsRouteDeps) {
  return {
    async GET(request: Request, celebrityId: string) {
      try {
        const c = correlation(request),
          admin = await actor(request, deps, c);
        return Response.json({
          items: await deps.repository.quizzes(admin, celebrityId),
          role: admin.role,
        });
      } catch (e) {
        return failure(e);
      }
    },
    async POST(request: Request, celebrityId: string) {
      try {
        const c = correlation(request),
          admin = await actor(request, deps, c),
          body = quizCommandPayload.parse(await request.json());
        if (body.action === "save")
          return Response.json(
            await deps.repository.saveQuiz(admin, c, celebrityId, body.payload),
          );
        const result = await deps.repository.quizCommand(
          admin,
          c,
          celebrityId,
          body.action,
          body.quizId,
        );
        if (body.action === "publish") deps.invalidatePublicContent();
        return Response.json(result);
      } catch (e) {
        return failure(e);
      }
    },
  };
}
