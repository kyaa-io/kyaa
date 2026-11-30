// Real image routes over the real S3 adapter: only the S3 SDK, PostgREST transport and login wiring are faked.
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@aws-sdk/client-s3", async (original) => ({ ...await original<typeof import("@aws-sdk/client-s3")>(), S3Client: class { send = mocks.send; } }));
vi.mock("@/server/wave/access", () => ({ withWaveAccess: <T,>(handler: T) => handler }));
vi.mock("@/server/config/env", () => ({ loadServerEnv: () => ({}) }));
vi.mock("@/server/fanpage/dependencies", async () => ({
  createFanpageDependencies: () => ({ rpc: async () => ({ storagePath: PATH, mimeType: "image/webp" }) }),
}));

import { GET as contentAsset } from "../../app/api/content-assets/[id]/route";
import { GET as fanAvatar } from "../../app/api/fan-avatars/[imageId]/route";
import { createClient } from "@supabase/supabase-js";
import { isMissingStorageObject } from "./missing-object";

const PATH = "22222222-2222-4222-8222-222222222222/33333333-3333-4333-8333-333333333333.webp";
const id = "11111111-1111-4111-8111-111111111111";
const s3Error = (name: string, httpStatusCode: number) => Object.assign(new Error(name), { name, $metadata: { httpStatusCode } });
const settled: unknown[] = [];

beforeEach(() => {
  settled.length = 0;
  mocks.send.mockReset();
  vi.stubEnv("AWS_STORAGE_ENABLED", "true"); vi.stubEnv("AWS_REGION", "ap-northeast-2");
  vi.stubEnv("S3_PUBLIC_BUCKET", "public-assets"); vi.stubEnv("S3_PRIVATE_BUCKET", "private-assets");
  vi.stubEnv("ASSET_PUBLIC_BASE_URL", "https://assets.example.test/public-assets");
  vi.stubEnv("POSTGREST_URL", "http://postgrest.test"); vi.stubEnv("POSTGREST_SERVICE_TOKEN", "t".repeat(48));
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const name = String(input instanceof Request ? input.url : input).split("/rpc/")[1]?.split("?")[0];
    if (name === "settle_content_thumbnail_upload") settled.push(JSON.parse(String(init?.body)));
    const answers: Record<string, unknown> = {
      get_s3_storage_object_state: null, begin_content_thumbnail_upload: 1, settle_content_thumbnail_upload: true,
      read_public_avatar_image: { objectPath: `${id}/2-${id}.webp` },
    };
    if (!name || !(name in answers)) throw new Error(`unexpected call ${String(name)}`);
    return Response.json(answers[name]);
  });
});

const routes = {
  original: () => contentAsset(new Request(`https://kyaa.test/api/content-assets/${id}`), { params: Promise.resolve({ id }) }),
  thumbnail: () => contentAsset(new Request(`https://kyaa.test/api/content-assets/${id}?size=thumbnail`), { params: Promise.resolve({ id }) }),
  avatar: () => fanAvatar(new Request(`https://kyaa.test/api/fan-avatars/${id}?revision=2`), { params: Promise.resolve({ imageId: id }) }),
};

describe.each(Object.entries(routes))("image route: %s", (_, call) => {
  it("answers 404 when the stored object does not exist", async () => {
    mocks.send.mockRejectedValue(s3Error("NoSuchKey", 404));
    expect((await call()).status).toBe(404);
  });

  it.each([["AccessDenied", 403], ["NoSuchBucket", 404], ["InternalError", 500], ["SlowDown", 503], ["TimeoutError", undefined]])(
    "keeps %s a server failure", async (name, status) => {
      mocks.send.mockRejectedValue(status ? s3Error(String(name), Number(status)) : new Error(String(name)));
      expect((await call()).status).toBe(503);
    });
});

it("releases the thumbnail lease after a missing original so the next read is not blocked", async () => {
  mocks.send.mockRejectedValue(s3Error("NoSuchKey", 404));
  expect((await routes.thumbnail()).status).toBe(404);
  expect(settled).toEqual([{ p_storage_path: PATH, p_generation: 1, p_succeeded: true }]);
});

it("keeps the thumbnail lease when the original read fails for another reason", async () => {
  mocks.send.mockRejectedValueOnce(s3Error("NoSuchKey", 404)).mockRejectedValue(s3Error("InternalError", 500));
  expect((await routes.thumbnail()).status).toBe(503);
  expect(settled).toEqual([{ p_storage_path: PATH, p_generation: 1, p_succeeded: false }]);
});

it("reads Supabase and S3 missing-object answers, but not a missing bucket", () => {
  expect(isMissingStorageObject({ statusCode: "404", message: "Object not found" })).toBe(true);
  expect(isMissingStorageObject({ statusCode: "NoSuchKey" })).toBe(true);
  for (const error of [null, undefined, {}, { statusCode: "503" }, { statusCode: "403" }, { statusCode: "404", message: "Bucket not found" }]) {
    expect(isMissingStorageObject(error)).toBe(false);
  }
});

// The default backend: the installed Supabase client turns the storage API answer into the error the routes read.
it.each([["Object not found", true], ["Bucket not found", false]])("reads the Supabase client answer: %s", async (message, missing) => {
  const supabase = createClient("https://project.supabase.test", "k".repeat(48), { auth: { persistSession: false }, global: {
    fetch: async () => Response.json({ statusCode: "404", error: "not_found", message }, { status: 400 }),
  } });
  const { error } = await supabase.storage.from("fan-content-assets").download(PATH);
  expect(isMissingStorageObject(error)).toBe(missing);
});
