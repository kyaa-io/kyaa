import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { AuthError } from "@/features/auth/domain/auth-errors";
import { createMobileMediaHandlers } from "./routes";

const me = "11111111-1111-4111-8111-111111111111", asset = "22222222-2222-4222-8222-222222222222", requestId = "33333333-3333-4333-8333-333333333333";
const rpc = vi.fn(), signUpload = vi.fn(), process = vi.fn(), cleanup = vi.fn(), stream = vi.fn();
const authorize = vi.fn(async (value: string | null) => { if (value !== "Bearer valid") throw new AuthError("AUTHENTICATION_REQUIRED", 401, "Log in"); return { appUserId: me }; });
const api = createMobileMediaHandlers({ authorize, rpc, signUpload, process, cleanup, stream });
const state = { assetId: asset, state: "ready", kind: "image", purpose: "dm", contentType: "image/jpeg", byteSize: 100, assetVersion: 1, width: 10, height: 20, durationSeconds: null, failureCode: null, retryAt: null, expiresAt: "2026-10-12T00:00:00Z" };
const request = (path: string, body?: unknown, method = "GET") => new Request(`https://byus.test${path}`, { method, headers: { authorization: "Bearer valid", "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

describe("mobile media routes", () => {
  beforeEach(() => vi.clearAllMocks());
  it("streams guest group media only after the group publication ACL",async()=>{
    rpc.mockResolvedValue({storagePath:"private/group/image.png",contentType:"image/png"});stream.mockResolvedValue(new Response(new Uint8Array([1]),{status:200}));
    const response=await api.read(new Request("https://byus.test/api/groups/media/"+asset),asset,false,true);
    expect(response.status).toBe(200);expect(authorize).not.toHaveBeenCalled();expect(rpc).toHaveBeenCalledWith("authorize_group_media_read",{p_app_user_id:null,p_asset_id:asset,p_variant:"original"});
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("does not turn invalid supplied group credentials into guest access",async()=>{
    const response=await api.read(new Request("https://byus.test/api/groups/media/"+asset,{headers:{authorization:"bad"}}),asset,false,true);
    expect(response.status).toBe(401);expect(rpc).not.toHaveBeenCalled();expect(stream).not.toHaveBeenCalled();
  });
  it("does not stream private group media after membership is revoked",async()=>{
    rpc.mockResolvedValue(null);expect((await api.read(request("/api/groups/media/"+asset),asset,false,true)).status).toBe(404);expect(stream).not.toHaveBeenCalled();
  });
  it("reserves one immutable private upload", async () => {
    rpc.mockResolvedValue({ assetId: asset, storagePath: `${me}/${asset}/original.jpg`, expiresAt: state.expiresAt, replayed: false });
    signUpload.mockResolvedValue({ uploadUrl: "https://storage.test/upload", token: "short-token", tokenExpiresAt: "2026-10-12T02:00:00Z" });
    const response = await api.reserve(request("/api/me/media/uploads", { kind: "image", purpose: "dm", contentType: "image/jpeg", byteSize: 100, requestId }, "POST"));
    expect(response.status).toBe(201); expect(await response.json()).toMatchObject({ assetId: asset, uploadToken: "short-token" });
    expect(rpc).toHaveBeenCalledWith("reserve_owned_mobile_media", { p_app_user_id: me, p_kind: "image", p_purpose: "dm", p_content_type: "image/jpeg", p_byte_size: 100, p_request_id: requestId });
    expect(rpc).toHaveBeenCalledWith("record_owned_mobile_media_upload_token", { p_app_user_id: me, p_asset_id: asset, p_token_expires_at: "2026-10-12T02:00:00Z" });
  });
  it("reserves a validated official post video", async () => {
    rpc.mockResolvedValue({ assetId: asset, storagePath: `${me}/${asset}/original.mp4`, expiresAt: state.expiresAt, replayed: false });
    signUpload.mockResolvedValue({ uploadUrl: "https://storage.test/upload", token: "short-token", tokenExpiresAt: "2026-10-12T02:00:00Z" });
    const response = await api.reserve(request("/api/me/media/uploads", { kind: "video", purpose: "official_post", contentType: "video/mp4", byteSize: 1000, requestId }, "POST"));
    expect(response.status).toBe(201);
    expect(rpc).toHaveBeenCalledWith("reserve_owned_mobile_media", expect.objectContaining({ p_kind: "video", p_purpose: "official_post" }));
  });
  it("rejects an oversized photo before storage signing", async () => {
    const response = await api.reserve(request("/api", { kind: "image", purpose: "fan_post", contentType: "image/jpeg", byteSize: 8 * 1024 * 1024 + 1, requestId }, "POST"));
    expect(response.status).toBe(400); expect(signUpload).not.toHaveBeenCalled();
  });
  it("stops reading an oversized streamed reservation body", async () => {
    const body = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(5000)); controller.close(); } });
    const oversized = new Request("https://byus.test/api", { method: "POST", headers: { authorization: "Bearer valid" }, body, duplex: "half" } as RequestInit & { duplex: "half" });
    expect((await api.reserve(oversized)).status).toBe(413); expect(rpc).not.toHaveBeenCalled();
  });
  it("queues validation then returns its durable state", async () => {
    rpc.mockResolvedValueOnce({}).mockResolvedValueOnce(state);
    expect((await api.complete(request("/api", undefined, "POST"), asset)).status).toBe(200);
    expect(process).toHaveBeenCalledWith(asset);
  });
  it("rechecks access and forwards Range while streaming the upstream body", async () => {
    rpc.mockResolvedValue({ storagePath: `${me}/${asset}/original.jpg`, contentType: "image/jpeg" });
    const body = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([1, 2])); controller.close(); } });
    stream.mockResolvedValue(new Response(body, { status: 206, headers: { "content-range": "bytes 0-1/100", "content-length": "2" } }));
    const ranged = new Request(`https://byus.test/api/media/${asset}`, { headers: { authorization: "Bearer valid", range: "bytes=0-1" } });
    const response = await api.read(ranged, asset);
    expect(response.status).toBe(206); expect(response.headers.get("content-range")).toBe("bytes 0-1/100"); expect(stream).toHaveBeenCalledWith(`${me}/${asset}/original.jpg`, "bytes=0-1");
  });
  it("fails closed when current access is gone", async () => { rpc.mockResolvedValue(null); expect((await api.read(request(`/api/media/${asset}`), asset)).status).toBe(404); expect(stream).not.toHaveBeenCalled(); });
  it("preserves an authorized unsatisfiable Range response", async () => {
    rpc.mockResolvedValue({ storagePath: "owner/asset/original.mp4", contentType: "video/mp4" });
    stream.mockResolvedValue(new Response(null, { status: 416, headers: { "content-range": "bytes */100" } }));
    const ranged = new Request(`https://byus.test/api/media/${asset}`, { headers: { authorization: "Bearer valid", range: "bytes=200-300" } });
    const response = await api.read(ranged, asset); expect(response.status).toBe(416); expect(response.headers.get("content-range")).toBe("bytes */100");
  });
  it("serves public official images only through the publication ACL", async () => {
    rpc.mockResolvedValueOnce({ storagePath: "author/asset/photo.jpg", contentType: "image/jpeg" });
    stream.mockResolvedValueOnce(new Response(new Uint8Array([1, 2])));
    const anonymous = new Request(`https://byus.test/api/public/notice-media/${asset}`);
    expect((await api.read(anonymous, asset, true)).status).toBe(200);
    expect(authorize).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledWith("authorize_public_official_media_read", { p_asset_id: asset, p_variant: "original" });
    rpc.mockResolvedValueOnce(null); stream.mockClear();
    expect((await api.read(anonymous, asset, true)).status).toBe(404);
    expect(stream).not.toHaveBeenCalled();
  });
  it("lets only the reader's browser keep a public official image, and never a signed-in, refused or other media read", async () => {
    const found = { storagePath: "author/asset/photo.jpg", contentType: "image/jpeg" };
    const publicUrl = `https://byus.test/api/public/notice-media/${asset}`;
    rpc.mockResolvedValue(found); stream.mockImplementation(async () => new Response(new Uint8Array([1, 2])));
    expect((await api.read(new Request(publicUrl), asset, true)).headers.get("cache-control")).toBe("private, max-age=3600");
    // a request that carries credentials (a Wave participant's read goes through the same handler) is never stored
    expect((await api.read(new Request(publicUrl, { headers: { authorization: "Bearer valid" } }), asset, true)).headers.get("cache-control")).toBe("private, no-store");
    // member media, group media and fan post media keep no-store with or without credentials
    expect((await api.read(request(`/api/media/${asset}`), asset)).headers.get("cache-control")).toBe("private, no-store");
    expect((await api.read(new Request(`https://byus.test/api/fan-posts/media/${asset}`), asset, false, false, false, true)).headers.get("cache-control")).toBe("private, no-store");
    stream.mockImplementation(async () => new Response(null, { status: 416 }));
    expect((await api.read(new Request(publicUrl, { headers: { range: "bytes=9-" } }), asset, true)).headers.get("cache-control")).toBe("private, no-store");
    rpc.mockResolvedValue(null);
    expect((await api.read(new Request(publicUrl), asset, true)).headers.get("cache-control")).toBe("private, no-store");
  });
  it("checks public official media without streaming a response body", async () => {
    rpc.mockResolvedValueOnce({ storagePath: "author/asset/video.mp4", contentType: "video/mp4" });
    stream.mockResolvedValueOnce(new Response(null, { headers: { "content-length": "123" } }));
    const response = await api.read(new Request(`https://byus.test/api/public/notice-media/${asset}`, { method: "HEAD" }), asset, true);
    expect(response.status).toBe(200);
    expect(response.body).toBeNull();
    expect(response.headers.get("content-length")).toBe("123");
    expect(stream).toHaveBeenCalledWith("author/asset/video.mp4", null, "HEAD");
  });

  it("uses the image target ACL for both guest and supplied credentials",async()=>{rpc.mockResolvedValue({storagePath:"private/representative.png",contentType:"image/png"});stream.mockResolvedValue(new Response(new Uint8Array([1])));expect((await api.read(new Request("https://byus.test/api/groups/images/"+asset),asset,false,false,true)).status).toBe(200);expect(rpc).toHaveBeenCalledWith("authorize_group_image_read",{p_app_user_id:null,p_asset_id:asset,p_variant:"original"});rpc.mockClear();expect((await api.read(new Request("https://byus.test/api/groups/images/"+asset,{headers:{authorization:"invalid"}}),asset,false,false,true)).status).toBe(401);expect(rpc).not.toHaveBeenCalled();});
  it("denies an image after its target access is revoked",async()=>{rpc.mockResolvedValue(null);expect((await api.read(request("/api/groups/images/"+asset),asset,false,false,true)).status).toBe(404);expect(stream).not.toHaveBeenCalled();});
  it("rejects video reservations for a representative image before signing storage",async()=>{expect((await api.reserve(request("/api",{kind:"video",purpose:"group_image",contentType:"video/mp4",byteSize:100,requestId},"POST"))).status).toBe(400);expect(signUpload).not.toHaveBeenCalled();});

});
it('reserves a bounded targetless fan_post video with server ownership, while unrelated image purposes stay image-only',async()=>{
 rpc.mockResolvedValue({assetId:asset,storagePath:'owned/video.mp4',expiresAt:'2026-10-12T02:00:00Z',replayed:false});signUpload.mockResolvedValue({uploadUrl:'https://storage.test/upload',token:'short-token',tokenExpiresAt:'2026-10-12T02:00:00Z'});
 expect((await api.reserve(request('/api',{kind:'video',purpose:'fan_post',contentType:'video/mp4',byteSize:200*1024*1024,requestId},'POST'))).status).toBe(201);expect(rpc).toHaveBeenCalledWith('reserve_owned_mobile_media',expect.objectContaining({p_app_user_id:me,p_purpose:'fan_post',p_kind:'video'}));
 rpc.mockClear();signUpload.mockClear();expect((await api.reserve(request('/api',{kind:'video',purpose:'fan_post',contentType:'video/mp4',byteSize:200*1024*1024+1,requestId},'POST'))).status).toBe(400);for(const purpose of ['dm','group_post','wave_post','official_post'])expect((await api.reserve(request('/api',{kind:'video',purpose,contentType:'video/mp4',byteSize:50*1024*1024+1,requestId},'POST'))).status).toBe(400);for(const purpose of ['certification','support','group_image'])expect((await api.reserve(request('/api',{kind:'video',purpose,contentType:'video/mp4',byteSize:100,requestId},'POST'))).status).toBe(400);expect(signUpload).not.toHaveBeenCalled();
});
it('serves optional-viewer fanboard media only through its dedicated ACL and preserves Range/HEAD',async()=>{vi.clearAllMocks();
 rpc.mockResolvedValue({storagePath:'owned/attached.mp4',contentType:'video/mp4'});stream.mockResolvedValue(new Response(null,{status:206,headers:{'content-range':'bytes 0-9/100','content-length':'10'}}));
 const response=await api.read(new Request('https://fixture.test/api/fan-posts/media/'+asset,{method:'HEAD',headers:{range:'bytes=0-9'}}),asset,false,false,false,true);expect(response.status).toBe(206);expect(authorize).not.toHaveBeenCalled();expect(rpc).toHaveBeenCalledWith('authorize_fan_post_media_read',{p_app_user_id:null,p_asset_id:asset,p_variant:'original'});expect(stream).toHaveBeenCalledWith('owned/attached.mp4','bytes=0-9','HEAD');expect(response.headers.get('content-range')).toBe('bytes 0-9/100');
 rpc.mockClear();stream.mockClear();expect((await api.read(new Request('https://fixture.test/api/fan-posts/media/'+asset,{headers:{authorization:'bad'}}),asset,false,false,false,true)).status).toBe(401);expect(rpc).not.toHaveBeenCalled();expect(stream).not.toHaveBeenCalled();
});
it('does not stream hidden/private/unknown fanboard assets and leaves generic media authentication mandatory',async()=>{vi.clearAllMocks();rpc.mockResolvedValue(null);expect((await api.read(new Request('https://fixture.test/api/fan-posts/media/'+asset),asset,false,false,false,true)).status).toBe(404);expect(stream).not.toHaveBeenCalled();rpc.mockClear();expect((await api.read(new Request('https://fixture.test/api/media/'+asset),asset)).status).toBe(401);expect(rpc).not.toHaveBeenCalled();});
