import "server-only";
import { z } from "zod";
import { qualificationSchema } from "@/features/groups/domain/qualification";
import { externalRoomLinksInput } from "@/features/groups/domain/external-room-link";
import { groupMessagesSchema, groupOwnReportsSchema } from "@/features/groups/domain/contracts";
import { applicationStatusListSchema } from "@/features/groups/domain/application-status";
import { groupMembersCsv, groupMissionStatsSchema, groupNoticeBroadcastStatusSchema, groupOperatorJjinfanFilter, groupOperatorMembersExportSchema, groupOperatorMembersSchema, groupOperatorSearch } from "@/features/groups/domain/operator-tools";
import { operatorToolsCopy } from "@/features/groups/ui/operator-tools-copy";
import { AuthError } from "@/features/auth/domain/auth-errors";
import type { FanpageDependencies } from "@/server/fanpage/routes";
import { APP_LOCALES } from "@/i18n/locales";
import { awardDukjilActionDetailed, dukjilBodyParams, dukjilWriteReward } from "@/server/dukjil/award";
import { prepareRichPostBody, readRichDocument, RICH_DOCUMENT_MAX_BYTES, richDocumentForPost, richDocumentPlainText } from "@/components/editor/rich-document";

const uuid = z.uuid();
const requestId = uuid;
/** K6: a new post on a creator's group board pays the 글쓰기 mission like a fan-page post: the same award call, the post id as the source
 * (a replayed write replays the award and pays nothing twice), the same text rules and daily cap. A page without a creator has no stamp
 * owner, so it pays nothing here. A page that could not be read is kept in the award failure table. Never throws: the post is already saved.
 * Answers the same `reward` key a fan-page post does. */
async function awardGroupPost(rpc: (name: string, args: Record<string, unknown>) => Promise<unknown>, owner: string, pageId: string, post: unknown, input: Record<string, unknown>) {
  const saved = z.object({ id: uuid }).passthrough().safeParse(post);
  if (!saved.success) return {};
  const params = dukjilBodyParams(groupPostAwardText(input));
  try {
    let celebrity: string | null;
    try {
      celebrity = z.object({ page: z.object({ celebrityId: uuid.nullable() }).passthrough() }).passthrough().parse(await rpc("groups_dispatch", { p_operation: "detail", p_actor: owner, p_page_id: pageId, p_item_id: null, p_input: {}, p_admin_id: null })).page.celebrityId;
    } catch (error) {
      try { await rpc("record_dukjil_award_failure", { p_user: owner, p_celebrity: null, p_action: "post", p_source: saved.data.id, p_params: params, p_state: null, p_message: `GROUP_POST_PAGE_UNREAD ${pageId}: ${error instanceof Error ? error.message : "unknown"}` }); } catch { /* best effort */ }
      return {};
    }
    if (!celebrity) return {};
    return dukjilWriteReward(await awardDukjilActionDetailed({ rpc, resolveCreatorId: async () => celebrity }, { appUserId: owner, creatorSlug: celebrity, actionKey: "post", sourceKey: saved.data.id, params }));
  } catch { return {}; }
}
/** The text a group post is judged by: its title and what the writer typed. A post holding only media stores its title as the body,
 * so that body is not counted again (a fan-page post counts the title alone the same way). */
function groupPostAwardText(input: Record<string, unknown>) {
  const title = typeof input.title === "string" ? input.title : "", body = typeof input.body === "string" ? input.body : "";
  const doc = input.bodyDoc === undefined ? null : readRichDocument(input.bodyDoc);
  const mediaOnly = doc !== null && !richDocumentPlainText(doc).trim() && body === title;
  return mediaOnly ? title : [title, body].filter(Boolean).join("\n");
}
const visitedCursor = z.object({v:z.literal(1),sort:z.literal("visited"),owner:uuid,id:uuid,lastSeenAt:z.iso.datetime({offset:true}).nullable()}).strict();
function decodeVisitedCursor(token:string,owner:string) {
 if (!/^[A-Za-z0-9_-]{1,512}$/.test(token)) throw new SyntaxError("invalid cursor");
 const bytes=Buffer.from(token,"base64url");
 if(bytes.toString("base64url")!==token) throw new SyntaxError("invalid cursor");
 const cursor=visitedCursor.parse(JSON.parse(bytes.toString("utf8")));
 if(cursor.owner!==owner) throw new SyntaxError("cursor owner mismatch");
 return cursor;
}
const base = z.object({ qualification: qualificationSchema.optional(), expectedRevision: z.number().int().min(1).optional(), kind: z.enum(["fan", "hobby", "brand"]), name: z.string().trim().min(1).max(100), description: z.string().trim().min(1).max(1000), imageAssetId:uuid.nullable().optional(), imageUrl: z.string().max(2048).refine(v => /^https:\/\//.test(v) || /^\/[^/]/.test(v)).nullable().optional(), question: z.string().trim().max(300).nullable().optional(), externalLinks: externalRoomLinksInput.optional(), requestId }).strict();
/** `body` stays plain text for every older reader. With a document it is derived here, never taken from the client. */
const groupPostFields = { title: z.string().trim().min(1).max(100), body: z.string().trim().min(1).max(20000).optional(), visibility: z.enum(["public", "members"]), category: z.enum(["notice","free"]).optional(), assetIds: z.array(uuid).max(5).optional(), bodyDoc: z.unknown().optional(), requestId };
function preparedPost<T extends { body?: string; bodyDoc?: unknown; assetIds?: string[]; title: string }>(value: T) {
  if (value.bodyDoc === undefined) {
    if (value.body === undefined) throw new SyntaxError("body required");
    return value;
  }
  const prepared = prepareRichPostBody({ document: value.bodyDoc, assetIds: value.assetIds ?? [], maxPlainLength: 20000 });
  return { ...value, body: prepared.body || value.title, bodyDoc: prepared.document, assetIds: prepared.assetIds };
}
const groupPostInput = z.object(groupPostFields).strict().transform(preparedPost);
/** B8: a new notice may ask the worker to notify every member (once a KST day per page, decided in SQL). Edits never notify. */
const groupNewPostInput = z.object({ ...groupPostFields, notifyMembers: z.boolean().optional() }).strict()
  .refine(value => value.notifyMembers !== true || value.category === "notice").transform(preparedPost);
/** The stored document, matched to the post's current text and attachments. A plain edit never removes it; a reader that did not ask never receives it. */
function richGroupPost(result: unknown) {
  const post = z.object({ title: z.string(), body: z.string(), assets: z.array(z.object({ id: z.string() })).optional(), bodyDoc: z.unknown().optional() }).passthrough().safeParse(result);
  if (!post.success) {
    const other = z.object({ bodyDoc: z.unknown().optional() }).passthrough().safeParse(result);
    if (!other.success || other.data.bodyDoc === undefined) return result;
    const { bodyDoc: _unread, ...rest } = other.data;
    return { ...rest, bodyDocUnavailable: true };
  }
  if (post.data.bodyDoc === undefined) return result;
  const { bodyDoc: stored, ...rest } = post.data, read = readRichDocument(stored);
  // A post holding only media stores its title as the body.
  const mediaOnly = read !== null && !richDocumentPlainText(read).trim() && post.data.body === post.data.title;
  const bodyDoc = richDocumentForPost(stored, mediaOnly ? "" : post.data.body, (post.data.assets ?? []).map(asset => asset.id));
  return bodyDoc ? { ...rest, bodyDoc } : { ...rest, bodyDocUnavailable: true };
}
const inputSchemas = {
  apply: base,
  revise: base,
  "post-edit": groupPostInput,
  join: z.object({ answer: z.string().trim().max(1000).optional(), requestId }).strict(),
  role: z.object({ appUserId: uuid, role: z.enum(["manager", "member"]), requestId }).strict(),
  transfer: z.object({ appUserId: uuid, requestId }).strict(),
  post: groupNewPostInput,
  room: z.object({ name: z.string().trim().min(1).max(100), minimumTier: z.enum(["Member", "Bronze", "Silver", "Gold", "Platinum", "Diamond"]).default("Gold"), requestId }).strict(),
  message: z.object({ body: z.string().trim().max(2000), assetId: uuid.optional(), requestId }).strict().refine(value => Boolean(value.body || value.assetId)),
  settings: z.object({ name: z.string().trim().min(1).max(100), description: z.string().trim().max(1000), question: z.string().trim().max(300).nullable(), anonymous: z.boolean(), imageAssetId:uuid.nullable().optional(), externalLinks: externalRoomLinksInput.optional(), requestId }).strict(),
  "comment-edit": z.object({body:z.string().trim().min(1).max(2000)}).strict(),
  comment: z.object({body:z.string().trim().min(1).max(2000),parentId:uuid.nullable().optional(),assetIds:z.array(uuid).max(5).optional(),requestId}).strict(),
  reaction: z.object({liked:z.boolean(),requestId}).strict(),
  dislike: z.object({disliked:z.boolean(),requestId}).strict(),
  "room-state": z.object({name:z.string().trim().min(1).max(100),status:z.enum(["scheduled","open","readonly","closed"]),minimumTier:z.enum(["Member","Bronze","Silver","Gold","Platinum","Diamond"]),opensAt:z.iso.datetime({offset:true}).nullable().optional(),closesAt:z.iso.datetime({offset:true}).nullable().optional(),requestId}).strict().refine(v=>v.status!=="scheduled"||Boolean(v.opensAt)),
  report:z.object({targetType:z.enum(["post","comment","message"]),targetId:uuid,reason:z.string().trim().min(1).max(1000),requestId}).strict(),
  "resolve-report":z.object({status:z.enum(["submitted","reviewing","action_requested","resolved"]),resolution:z.string().trim().min(1).max(1000),remove:z.boolean().default(false),requestId}).strict(),
  "page-resolve-report":z.object({status:z.enum(["reviewing","action_requested","resolved"]),resolution:z.string().trim().min(1).max(1000),remove:z.boolean().default(false),requestId}).strict(),
  "artist-bind":z.object({appUserId:uuid,requestId}).strict(),
  "artist-unbind":z.object({appUserId:uuid,requestId}).strict(),
  "set-notifications":z.union([z.object({enabled:z.boolean()}).strict(),z.object({notices:z.boolean(),events:z.boolean(),recipients:z.boolean(),activity:z.boolean()}).strict().transform(value=>({enabled:true,...value}))]),
  "set-presence-setting":z.object({enabled:z.boolean().optional(),notifyEnabled:z.boolean().optional()}).strict().refine(v=>v.enabled!==undefined||v.notifyEnabled!==undefined),
  review: z.object({expectedRevision:z.number().int().min(1).optional(), action: z.enum(["approve", "reject", "request_changes", "start_review"]), reason: z.string().trim().max(1000).optional(), celebrityId: uuid.optional(), requestId }).strict(),
};
/**
 * Fan pages opened from a fan's request (Unverified) answer `unverified: true`; pages whose official mark alone is switched off answer
 * `noOfficialMark: true`. Either way the card and the page head leave out the kyaa official mark; only `unverified` also adds the fan-made chip.
 */
async function markUnverified(result: unknown, read: FanpageDependencies["unverifiedCreators"], readNoMark?: FanpageDependencies["creatorsWithoutOfficialMark"]) {
  const record = (value: unknown) => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  const top = record(result);
  if (!top || (!read && !readNoMark)) return result;
  const ids = (await read?.())?.ids ?? new Set<string>();
  const noMarkIds = (await readNoMark?.())?.ids ?? new Set<string>();
  if (!ids.size && !noMarkIds.size) return result;
  const mark = (value: unknown) => {
    const page = record(value);
    if (!page) return value;
    const id = String(page.celebrityId);
    return ids.has(id) ? { ...page, unverified: true } : noMarkIds.has(id) ? { ...page, noOfficialMark: true } : value;
  };
  return { ...(mark(top) as object), ...(Array.isArray(top.items) ? { items: top.items.map(mark) } : {}), ...(record(top.page) ? { page: mark(top.page) } : {}) };
}

const postPositionSchema = z.object({ total: z.number().int().nonnegative(), cursor: z.uuid().nullable() }).strict();
export type GroupOperation = "directory" | "resolve" | "detail" | "applications" | "application-status" | "apply" | "revise" | "post-edit" | "join" | "leave" | "bookmark" | "unbookmark" | "members" | "role" | "transfer" | "posts" | "post" | "post-detail" | "post-remove" | "rooms" | "room" | "messages" | "message" | "settings" | "admin-applications" | "review" | "comments" | "comment" | "comment-edit" | "comment-remove" | "reaction" | "dislike" | "room-state" | "report" | "admin-reports" | "resolve-report" | "report-evidence" | "artist-bind" | "artist-unbind" | "artist-bindings" | "presence" | "heartbeat" | "presence-setting" | "set-presence-setting" | "notifications" | "set-notifications" | "room-read" | "page-reports" | "page-resolve-report" | "own-reports" | "operator-members" | "operator-members-export" | "notice-broadcast-status" | "mission-stats";
const headers = { "cache-control": "private, no-store", vary: "Authorization" };
export const groupsUnavailable = () => Response.json({ error: { code: "GROUPS_UNAVAILABLE" } }, { status: 503, headers });
const GROUP_POST_REQUEST_BYTES = RICH_DOCUMENT_MAX_BYTES + 32768;
async function boundedBody(request: Request, maxBytes = 98304) {
  const reader = request.body?.getReader(); if (!reader) throw new SyntaxError("body required");
  const chunks: Uint8Array[] = []; let size = 0;
  try { while (true) { const part = await reader.read(); if (part.done) break; size += part.value.byteLength; if (size > maxBytes) { await reader.cancel(); throw new Error("GROUPS_BODY_TOO_LARGE"); } chunks.push(part.value); } }
  finally { reader.releaseLock(); }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
export function createGroupHandler(deps: FanpageDependencies) {
  return async (operation: GroupOperation, request: Request, params: { id?: string; itemId?: string; slug?: string; postId?:string } = {}) => {
    try {
      const url = new URL(request.url); const auth = request.headers.get("authorization");
      const one = (key: string) => { const v = url.searchParams.getAll(key); if (v.length > 1) throw new SyntaxError("duplicate query"); return v[0]; };
      const admin = ["admin-applications", "review", "admin-reports", "resolve-report", "report-evidence", "artist-bind", "artist-unbind", "artist-bindings"].includes(operation) ? await deps.authorizeAdmin(auth, crypto.randomUUID()) : null;
      if (admin && request.method !== "GET" && admin.role === "viewer") throw new Error("GROUPS_FORBIDDEN");
      const isPublic = ["directory", "resolve", "detail", "posts", "post-detail", "comments", "presence"].includes(operation) && !one("mine") && !one("owned");
      const owner = admin?.appUserId ?? ((!isPublic || auth !== null) ? (await deps.authorize(auth)).appUserId : null);
      const payload: Record<string, unknown> = {};
      if (operation in inputSchemas) Object.assign(payload, inputSchemas[operation as keyof typeof inputSchemas].parse(await boundedBody(request, operation === "post" || operation === "post-edit" ? GROUP_POST_REQUEST_BYTES : undefined)));
      if (operation === "application-status") {
        const item = params.itemId ? uuid.parse(params.itemId) : null;
        const limit = item ? 1 : z.coerce.number().int().min(1).max(50).parse(one("limit") ?? 20);
        const read = applicationStatusListSchema.safeParse(await deps.rpc("group_application_status", { p_actor: owner, p_item_id: item, p_limit: limit }));
        if (!read.success) return groupsUnavailable();
        if (!item) return Response.json(read.data, { headers });
        return read.data.items[0] ? Response.json(read.data.items[0], { headers }) : Response.json({ error: { code: "GROUPS_NOT_FOUND" } }, { status: 404, headers });
      }
      if (operation === "operator-members" || operation === "operator-members-export") {
        const input = { search: groupOperatorSearch.parse(one("search") ?? ""), jjinfan: groupOperatorJjinfanFilter.parse(one("jjinfan") ?? "all") };
        const pageId = uuid.parse(params.id);
        if (operation === "operator-members") {
          const read = groupOperatorMembersSchema.safeParse(await deps.rpc("groups_dispatch", { p_operation: operation, p_actor: owner, p_page_id: pageId, p_item_id: null, p_input: { ...input, cursor: uuid.optional().parse(one("cursor")), limit: z.coerce.number().int().min(1).max(50).parse(one("limit") ?? 30) }, p_admin_id: null }));
          return read.success ? Response.json(read.data, { headers }) : groupsUnavailable();
        }
        const locale = z.enum(APP_LOCALES).parse(one("locale") ?? "ko");
        const exported = await deps.rpc("groups_dispatch", { p_operation: operation, p_actor: owner, p_page_id: pageId, p_item_id: null, p_input: input, p_admin_id: null });
        // Over 20,000 rows the RPC answers a value, not an exception, so the attempt and its 10-minute limit stay recorded.
        if (z.object({ error: z.literal("GROUPS_EXPORT_TOO_LARGE") }).strict().safeParse(exported).success) return Response.json({ error: { code: "GROUPS_EXPORT_TOO_LARGE" } }, { status: 413, headers });
        const read = groupOperatorMembersExportSchema.safeParse(exported);
        if (!read.success) return groupsUnavailable();
        const copy = operatorToolsCopy(locale);
        const csv = groupMembersCsv(read.data, { nickname: copy.nickname, joinedAt: copy.joined, hearts: copy.hearts, missions: copy.missions, lastActive: copy.lastActive });
        return new Response(csv, { headers: { ...headers, "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="members-${pageId}.csv"` } });
      }
      if (operation === "notice-broadcast-status") {
        const read = groupNoticeBroadcastStatusSchema.safeParse(await deps.rpc("groups_content_dispatch", { p_operation: operation, p_actor: owner, p_page_id: uuid.parse(params.id), p_item_id: null, p_input: {}, p_admin_id: null }));
        return read.success ? Response.json(read.data, { headers }) : groupsUnavailable();
      }
      if (operation === "mission-stats") {
        const date = z.iso.date();
        const input = { from: date.optional().parse(one("from")), to: date.optional().parse(one("to")) };
        const read = groupMissionStatsSchema.safeParse(await deps.rpc("group_activities_dispatch", { p_operation: operation, p_actor: owner, p_page_id: uuid.parse(params.id), p_item_id: null, p_sub_id: null, p_input: input, p_admin_id: null }));
        return read.success ? Response.json(read.data, { headers }) : groupsUnavailable();
      }
      if (operation === "directory") {
        const sort=z.enum(["popular", "recent", "today", "visited", "discovery"]).parse(one("sort") ?? "popular");
        const mine=z.enum(["joined", "bookmarked"]).optional().parse(one("mine"));
        const type=z.enum(["all", "fan", "hobby", "brand", "nonfan"]).parse(one("type") ?? "all");
        const search=z.string().max(100).parse(one("search") ?? "");
        const owned=z.enum(["1"]).optional().parse(one("owned")) === "1";
        const artistRole=z.enum(["idol","creator","brand","underground_idol"]).optional().parse(one("artistRole"));
        const cursor=one("cursor");
        if(sort==="discovery" && (mine || owned)) throw new SyntaxError("invalid discovery scope");
        if(sort==="visited" && (mine!=="joined" || !owner || type!=="all" || search!=="" || owned || artistRole)) throw new SyntaxError("invalid visited scope");
        Object.assign(payload,{owned,artistRole,type,search,sort,mine,cursor:sort==="visited"?(cursor?decodeVisitedCursor(cursor,owner!):undefined):uuid.optional().parse(cursor),limit:z.coerce.number().int().min(1).max(50).parse(one("limit") ?? 8)});
      }
      if (operation === "directory" && payload.sort === "today" && payload.cursor) throw new SyntaxError("today does not accept a cursor");
      if (["posts", "messages", "members", "comments", "applications", "admin-applications", "admin-reports", "page-reports"].includes(operation)) Object.assign(payload, { cursor: uuid.optional().parse(one(operation === "messages" ? "after" : "cursor")), limit: z.coerce.number().int().min(1).max(100).parse(one("limit") ?? 30) });
      if (operation === "own-reports") Object.assign(payload,{cursor:uuid.optional().parse(one("cursor")),limit:z.coerce.number().int().min(1).max(30).parse(one("limit")??30)});
      if (operation === "members") payload.search=z.string().trim().max(100).parse(one("search")??"");
      if((operation === "comment-remove" || operation === "comment-edit") && params.postId)payload.postId=uuid.parse(params.postId);
      if (operation === "post-detail" && z.enum(["rich"]).optional().parse(one("format"))) payload.format = "rich";
      // New keys only for a web that asks: the deployed web parses these responses without them.
      if (operation === "directory" && z.enum(["facts"]).optional().parse(one("fields"))) payload.fields = "facts";
      const commentFields = operation === "comments" ? z.enum(["replies","editable"]).optional().parse(one("fields")) : undefined;
      if (commentFields === "replies") payload.fields = "replies";
      if (operation === "posts") Object.assign(payload,{search:z.string().max(100).parse(one("search")??""),category:z.enum(["all","notice","free"]).parse(one("category")??"all"),sort:z.enum(["recent","popular"]).parse(one("sort")??"recent")});
      // A numbered board page: skip `offset` posts and report how many there are.
      const postOffset = operation === "posts" ? z.coerce.number().int().min(0).max(100_000).optional().parse(one("offset")) : undefined;
      if (postOffset !== undefined && payload.cursor) throw new SyntaxError("offset and cursor are exclusive");
      if (["directory","resolve","detail"].includes(operation)) { const requested = one("locale"); if (requested !== undefined) payload.locale = z.enum(APP_LOCALES).parse(requested); }
      if (operation === "resolve") payload.slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100).parse(params.slug);
      const content=["own-reports","applications","admin-applications","review","posts","post-detail","post","post-edit","post-remove","comments","comment","comment-remove","reaction","dislike","room-state","report","page-reports","page-resolve-report","admin-reports","resolve-report","report-evidence","artist-bind","artist-unbind","artist-bindings","presence","heartbeat","presence-setting","set-presence-setting","notifications","set-notifications","room-read","rooms","messages","message"].includes(operation);
      const readPosition = async () => postPositionSchema.parse(await deps.rpc("read_group_post_position", { p_actor: owner, p_page_id: uuid.parse(params.id), p_search: payload.search, p_category: payload.category, p_sort: payload.sort, p_offset: postOffset }));
      // The first page needs no starting post, so it never waits for the count and still opens when the count cannot be read.
      const position = postOffset ? await readPosition() : undefined;
      if (position?.cursor) payload.cursor = position.cursor;
      const countPromise = postOffset === 0 ? readPosition().then(value => value.total, () => undefined) : Promise.resolve(position?.total);
      const result = await deps.rpc((commentFields === "editable" || operation === "comment-edit" || operation === "comment-remove")?"group_member_comments":content?"groups_content_dispatch":"groups_dispatch", { p_operation: operation, p_actor: owner, p_page_id: params.id ? uuid.parse(params.id) : null, p_item_id: params.itemId ? uuid.parse(params.itemId) : null, p_input: payload, p_admin_id: admin?.allowlistId ?? null });
      if(operation === "directory" && payload.sort === "visited") {
        const data=z.object({items:z.array(z.unknown()),totalCount:z.number().int().nonnegative(),nextCursor:visitedCursor.nullable()}).passthrough().parse(result);
        if(data.nextCursor && data.nextCursor.owner!==owner) throw new SyntaxError("cursor owner mismatch");
        return Response.json(await markUnverified({...data,nextCursor:data.nextCursor?Buffer.from(JSON.stringify(data.nextCursor)).toString("base64url"):null},deps.unverifiedCreators,deps.creatorsWithoutOfficialMark),{headers});
      }
      if(operation === "own-reports")return Response.json(groupOwnReportsSchema.parse(result),{headers});
      if(operation === "messages"){const messages=groupMessagesSchema.parse(result);return Response.json({...messages,items:messages.items.map(item=>({...item,mine:item.profileId===owner}))},{headers});}
      if (operation === "post" && owner && params.id) return Response.json({ ...(result as object), ...await awardGroupPost((name, args) => deps.rpc(name, args), owner, uuid.parse(params.id), result, payload) }, { headers });
      if (postOffset !== undefined) {
        // The dispatch above still decides whether the viewer may read the page. Past the last post there is nothing to list.
        const total = await countPromise, listed = result as { items: unknown[]; nextCursor: string | null };
        return Response.json({ ...listed, ...(postOffset && !position!.cursor ? { items: [], nextCursor: null } : {}), ...(total === undefined ? {} : { total }) }, { headers });
      }
      if (operation === "post-detail") return Response.json(richGroupPost(result), { headers });
      if (["directory", "resolve", "detail"].includes(operation)) return Response.json(await markUnverified(result, deps.unverifiedCreators, deps.creatorsWithoutOfficialMark), { headers });
      return Response.json(result, { headers });
    } catch (error) {
      if (error instanceof AuthError) return Response.json({ error: { code: error.code } }, { status: error.status, headers });
      const raw = error instanceof Error ? error.message : "";
      if (raw === "GROUPS_RATE_LIMITED:notice_broadcast") return Response.json({ error: { code: "GROUPS_RATE_LIMITED", reason: "notice_broadcast" } }, { status: 409, headers });
      const [code, entryReason] = raw.startsWith("GROUPS_FORBIDDEN:") ? ["GROUPS_FORBIDDEN", raw.slice(17)] : [raw, ""];
      const status = ({ GROUPS_FORBIDDEN: 403, GROUPS_NOT_FOUND: 404, GROUPS_CONFLICT: 409, GROUPS_INVALID_REQUEST: 400, GROUPS_BODY_TOO_LARGE: 413, GROUPS_RATE_LIMITED: 429, GROUPS_EXPORT_TOO_LARGE: 413 } as Record<string, number>)[code];
      if (error instanceof z.ZodError || error instanceof SyntaxError) return Response.json({ error: { code: "GROUPS_INVALID_REQUEST" } }, { status: 400, headers });
      return status ? Response.json({ error: { code, ...(["stage_low", "jjinfan_required", "not_member"].includes(entryReason) ? { reason: entryReason } : {}) } }, { status, headers }) : groupsUnavailable();
    }
  };
}
