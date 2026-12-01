import "server-only";
import { type SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/server/data/client";
import { z } from "zod";
import type { PhotoSet } from "../../features/media/domain/public-image";
import { imageRoleRecordSchema, recordsToPhotoSet } from "./image-schemas";

type RpcClient = Pick<SupabaseClient, "rpc">;
const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const rowSchema = z.object({ ownerSlug: slug, record: imageRoleRecordSchema }).strict();
const RPC_SLUG_LIMIT = 200;

export interface PublicImageRoleReader {
  readCelebrityPhotoSetsBySlug(slugs: readonly string[]): Promise<Record<string, PhotoSet>>;
  readLivePhotoSetsBySlug(slugs: readonly string[]): Promise<Record<string, PhotoSet>>;
}

export class SupabasePublicImageRoleReader implements PublicImageRoleReader {
  constructor(private readonly db: RpcClient) {}
  private async read(ownerType: "celebrity" | "live", values: readonly string[]): Promise<Record<string, PhotoSet>> {
    const unique = [...new Set(z.array(slug).parse(values))];
    if (unique.length === 0) return {};
    const chunks = Array.from(
      { length: Math.ceil(unique.length / RPC_SLUG_LIMIT) },
      (_, index) => unique.slice(index * RPC_SLUG_LIMIT, (index + 1) * RPC_SLUG_LIMIT),
    );
    const responses = await Promise.all(chunks.map(async (slugs) => {
      const args = { p_owner_type: ownerType, p_slugs: slugs };
      let response = await this.db.rpc("read_published_public_image_roles", args);
      // This RPC only reads published roles; the SDK does not retry POST gateway failures. One more try for a dropped connection only:
      // a timeout (504, 524) means the database is already overloaded, and on 12/02 06:10 asking again tripled the calls into it.
      for (let attempt = 0; attempt < 1 && response.error && [502, 503, 520, 521, 522, 523].includes(response.status); attempt++) {
        await new Promise(resolve => setTimeout(resolve, 100 * 2 ** attempt));
        response = await this.db.rpc("read_published_public_image_roles", args);
      }
      const { data, error } = response;
      if (error) throw new Error(`public image role read failed: ${error.message}`);
      return rowSchema.array().parse(data);
    }));
    const rows = responses.flat();
    const grouped = new Map<string, ReturnType<typeof imageRoleRecordSchema.parse>[]>();
    for (const row of rows) {
      const records = grouped.get(row.ownerSlug) ?? [];
      if (records.some(record => record.role === row.record.role)) throw new Error("duplicate public image role");
      records.push(row.record); grouped.set(row.ownerSlug, records);
    }
    return Object.fromEntries([...grouped].map(([ownerSlug, records]) => [ownerSlug, recordsToPhotoSet(records)]));
  }
  readCelebrityPhotoSetsBySlug(slugs: readonly string[]) { return this.read("celebrity", slugs); }
  readLivePhotoSetsBySlug(slugs: readonly string[]) { return this.read("live", slugs); }
}

export function createPublicImageRoleReader(config: { url: string | undefined; serviceRoleKey: string | undefined }, client?: RpcClient): PublicImageRoleReader {
  return new SupabasePublicImageRoleReader(client ?? createClient(config.url, config.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }));
}
