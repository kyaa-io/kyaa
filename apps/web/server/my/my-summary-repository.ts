import "server-only";

import { type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createClient } from "@/server/data/client";
import { giftUnreadSchema, type GiftUnread } from "../../features/gifts/domain/gift";
import { ownerMySummarySchema, prioritizeReservedLives, type MySummary, type OwnerMySummary } from "../../features/my/domain/my-summary";
import { SupabasePublishedContentRepository, type PublishedContentClient } from "../content/published-content-repository";
import { createPublicImageRoleReader, type PublicImageRoleReader } from "../media/public-image-reader";
import { createSupabaseChannelOperatorRepository } from "../operator/supabase-channel-operator-repository";
import type { ChannelOperatorRepository } from "../operator/channel-operator-gate";

interface RpcClient {
  rpc(name: string, parameters: Record<string, string>): PromiseLike<{ data: unknown; error: unknown }>;
}

/** The favorite the fan named in MY (feedback C1/C2, D's fan_profile_public_fields). Absent until that migration is applied, so a failure is "unknown". */
export interface ProfileFavoriteReader {
  read(appUserId: string, locale: "ko" | "en"): Promise<{ slug: string; name: string } | null>;
}
const profileFavoriteSchema = z.object({ favorite: z.object({ slug: z.string().min(1), name: z.string() }).nullable() });
export class SupabaseProfileFavoriteReader implements ProfileFavoriteReader {
  constructor(private readonly client: RpcClient) {}
  async read(appUserId: string, locale: "ko" | "en") {
    const { data, error } = await this.client.rpc("read_owned_fan_profile_public", { p_app_user_id: appUserId, p_locale: locale });
    if (error) throw new Error("Profile favorite query failed");
    const favorite = profileFavoriteSchema.parse(data).favorite;
    return favorite ? { slug: favorite.slug, name: favorite.name } : null;
  }
}

/** Unread gifts. Kept apart from the summary function so that function (and its migration) stays as it is. */
export interface GiftUnreadReader {
  read(appUserId: string): Promise<GiftUnread>;
}
export class SupabaseGiftUnreadReader implements GiftUnreadReader {
  constructor(private readonly client: RpcClient) {}
  async read(appUserId: string) {
    const { data, error } = await this.client.rpc("get_owned_gift_unread", { p_app_user_id: appUserId });
    if (error) throw new Error("Gift unread query failed");
    return giftUnreadSchema.parse(data);
  }
}

/** The hearts of every passport the owner holds. Separate from the summary function so that function (and its migration) stays as it is. */
export interface PassportHeartsReader {
  read(appUserId: string, passportIds: readonly string[]): Promise<ReadonlyMap<string, number>>;
}

const passportHeartsById = z.record(z.string().uuid(), z.number().int().nonnegative());

/** read_owned_passport_hearts answers passport_hearts(user, creator) per owned passport in one call: the same function the fan list
 * (read_group_public_people_hearts) and the tier read, so one definition everywhere. */
export class SupabasePassportHeartsReader implements PassportHeartsReader {
  constructor(private readonly client: RpcClient) {}
  async read(appUserId: string, passportIds: readonly string[]) {
    if (passportIds.length === 0) return new Map<string, number>();
    const { data, error } = await this.client.rpc("read_owned_passport_hearts", { p_app_user_id: appUserId });
    if (error) throw new Error("Passport hearts query failed");
    const hearts = passportHeartsById.parse(data);
    return new Map(passportIds.flatMap((id) => { const value = hearts[id]; return value === undefined ? [] : [[id, value] as const]; }));
  }
}

/** The same grant rows the operator gate reads. */
export type OperatorGrantReader = Pick<ChannelOperatorRepository, "listActiveChannelIds">;

export interface MySummaryRepository {
  get(input: { appUserId: string; locale: "ko" | "en"; asOf: Date; includeStages?: boolean; includeHearts?: boolean; includeGifts?: boolean; includeOperator?: boolean }): Promise<MySummary>;
}

interface OwnerMySummaryRepository {
  get(input: { appUserId: string; locale: "ko" | "en"; asOf: Date; includeStages?: boolean }): Promise<OwnerMySummary>;
}

interface PublicCreatorDirectory {
  list(locale: "ko" | "en"): Promise<readonly { slug: string }[]>;
}

export class SupabaseMySummaryRepository implements OwnerMySummaryRepository {
  constructor(private readonly client: RpcClient) {}
  async get(input: { appUserId: string; locale: "ko" | "en"; asOf: Date; includeStages?: boolean }): Promise<OwnerMySummary> {
    const read = async (includeStages: boolean) => {
      const { data, error } = await this.client.rpc(includeStages ? "get_owned_my_fan_activity_with_stages" : "get_owned_my_fan_activity", {
        p_app_user_id: input.appUserId,
        p_locale: input.locale,
        p_as_of: input.asOf.toISOString(),
      });
      if (error) throw new Error("MY summary query failed");
      return ownerMySummarySchema.safeParse(data);
    };
    let parsed = await read(input.includeStages === true);
    // A stage projection the contract rejects drops only the optional stage detail: callers already show the tier label
    // when stageProgress is absent, exactly as for a request without tierStages.
    if (!parsed.success && input.includeStages) {
      console.warn("MY_SUMMARY_STAGE_FALLBACK", { reason: "STAGE_PROJECTION_INVALID" });
      parsed = await read(false);
    }
    if (!parsed.success) throw new Error("MY summary projection is invalid");
    const summary: OwnerMySummary = parsed.data;
    const upcoming = prioritizeReservedLives(summary.live.upcoming, input.asOf.getTime());
    const upcomingIds = new Set(upcoming.map((event) => event.id));
    // Open-ended recurring schedules can stay scheduled after their start; preserve them as history.
    const history = [...summary.live.history, ...summary.live.upcoming.filter((event) => !upcomingIds.has(event.id))]
      .toSorted((left, right) => Date.parse(right.startsAt) - Date.parse(left.startsAt) || right.id.localeCompare(left.id));
    return { ...summary, live: { upcoming, history } };
  }
}

export class PublicImageMySummaryRepository implements MySummaryRepository {
  constructor(
    private readonly repository: OwnerMySummaryRepository,
    private readonly images: PublicImageRoleReader,
    private readonly published: PublicCreatorDirectory,
    private readonly hearts?: PassportHeartsReader,
    private readonly favorite?: ProfileFavoriteReader,
    private readonly gifts?: GiftUnreadReader,
    private readonly operators?: OperatorGrantReader,
  ) {}

  async get(input: { appUserId: string; locale: "ko" | "en"; asOf: Date; includeStages?: boolean; includeHearts?: boolean; includeGifts?: boolean; includeOperator?: boolean }): Promise<MySummary> {
    // Only hearts and photos need the owner read first (its passports and creators). The rest start with it, so the fan waits for one
    // round trip instead of one after another.
    // A failed gift read leaves the key out, like a request without gifts=1: no glow rather than a wrong one.
    const giftsRead = input.includeGifts && this.gifts ? this.gifts.read(input.appUserId).catch(() => {
      console.warn("MY_SUMMARY_GIFTS_FALLBACK", { reason: "GIFTS_READ_FAILED" });
      return null;
    }) : null;
    // A failed grant read leaves the key out: the web then shows no operator link and sends no request that could be refused.
    const operatorRead = input.includeOperator && this.operators ? this.operators.listActiveChannelIds(input.appUserId).then((ids) => ids.length > 0, () => {
      console.warn("MY_SUMMARY_OPERATOR_FALLBACK", { reason: "OPERATOR_READ_FAILED" });
      return null;
    }) : null;
    const favoriteRead = input.includeHearts && this.favorite ? this.favorite.read(input.appUserId, input.locale).then((value) => ({ value }), () => null) : null;
    const directoryRead = this.published.list(input.locale);
    // Only an answer with creators needs the directory, and that path awaits it below; its failure must not surface on the other paths.
    directoryRead.catch(() => {});
    const read = await this.repository.get(input);
    const slugs = read.creators.map(({ celebrity }) => celebrity.slug);
    const [withHeartCounts, photosBySlug, gifts, favorite, operator] = await Promise.all([
      input.includeHearts && this.hearts ? withHearts(read, input.appUserId, this.hearts) : read,
      slugs.length === 0 ? {} as Awaited<ReturnType<PublicImageRoleReader["readCelebrityPhotoSetsBySlug"]>> : this.images.readCelebrityPhotoSetsBySlug(slugs),
      giftsRead,
      favoriteRead,
      operatorRead,
    ]);
    const withFavorite: OwnerMySummary = favorite ? { ...withHeartCounts, favorite: favorite.value } : withHeartCounts;
    const withGifts: OwnerMySummary = gifts ? { ...withFavorite, gifts } : withFavorite;
    const summary: OwnerMySummary = operator === null ? withGifts : { ...withGifts, operator };
    if (summary.creators.length === 0) return { ...summary, creators: [] };
    const publicCreators = await directoryRead;
    const publicSlugs = new Set(publicCreators.map(({ slug }) => slug));
    return {
      ...summary,
      creators: summary.creators.map((creator) => {
        const photos = photosBySlug[creator.celebrity.slug];
        return {
          ...creator,
          celebrity: {
            ...creator.celebrity,
            ...(photos === undefined ? {} : { photos }),
            isPublic: publicSlugs.has(creator.celebrity.slug),
          },
        };
      }),
    };
  }
}

/** Adds `passport.hearts` (C1 header ♥N). A failed hearts read leaves the key out, like a request without hearts=1: the header then shows no number rather than a wrong one. */
async function withHearts(summary: OwnerMySummary, appUserId: string, reader: PassportHeartsReader): Promise<OwnerMySummary> {
  const ids = summary.creators.flatMap((creator) => creator.passport ? [creator.passport.id] : []);
  let hearts: ReadonlyMap<string, number>;
  try { hearts = await reader.read(appUserId, ids); } catch {
    console.warn("MY_SUMMARY_HEARTS_FALLBACK", { reason: "HEARTS_READ_FAILED" });
    return summary;
  }
  return { ...summary, creators: summary.creators.map((creator) => {
    const value = creator.passport ? hearts.get(creator.passport.id) : undefined;
    return value === undefined || !creator.passport ? creator : { ...creator, passport: { ...creator.passport, hearts: value } };
  }) };
}

export function createSupabaseMySummaryRepository(config: { url: string | undefined; serviceRoleKey: string | undefined }, client?: RpcClient): MySummaryRepository {
  const database = client ?? createClient(config.url, config.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  return new PublicImageMySummaryRepository(
    new SupabaseMySummaryRepository(database as unknown as RpcClient),
    createPublicImageRoleReader(config, database as unknown as SupabaseClient),
    new SupabasePublishedContentRepository(database as unknown as PublishedContentClient),
    new SupabasePassportHeartsReader(database as unknown as RpcClient),
    new SupabaseProfileFavoriteReader(database as unknown as RpcClient),
    new SupabaseGiftUnreadReader(database as unknown as RpcClient),
    createSupabaseChannelOperatorRepository(config, database as unknown as SupabaseClient),
  );
}
