import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createDeploymentNoticeHandler } from "./deployment-notice";

const input = { deploymentId: 100, receiptId: 200, text: "✅ ByUs 수정사항이 반영됐어요\n\n• 알림의 점을 제목과 같은 높이에 맞췄어요.\n\n확인하기\nhttps://byus.kr/notifications" };
const deployment = { id: 100, sha: "a".repeat(40), environment: "Production", creator: { login: "vercel[bot]" } };
const status = { environment_url: "https://kyaa-test-sallylab.vercel.app", state: "success", environment: "Production", creator: deployment.creator };
const receipt = { id: 200, head_sha: deployment.sha, name: "Telegram deployment notice", external_id: "100", app: { slug: "github-actions" }, status: "in_progress" };
const repository = { id: 1307387500, full_name: "kyaa-io/kyaa" };
function setup({ deploymentValue = deployment, statusValue = status, receiptValue = receipt, repositoryValue = repository, githubRedirect = false, telegram = { ok: true, result: { message_id: 321, chat: { id: -5187701508 } } } as { ok: boolean; result: unknown }, timeout = false, telegramQueue = [] as unknown[] } = {}) {
  let renamed = false;
  const queue = [...telegramQueue];
  const fetcher = vi.fn(async (url: string | URL | Request) => {
    const path = String(url);
    if (path.includes("api.telegram.org")) { if (timeout) throw new Error("secret URL must not leak"); return Response.json(queue.length ? queue.shift() : telegram); }
    if (path === `https://api.github.com/repositories/${repository.id}`) return Response.json(renamed ? { ...repositoryValue, full_name: "kyaa-io/kyaa" } : repositoryValue);
    if (githubRedirect && !renamed && path.includes("/repos/kyaa-io/kyaa/")) { renamed = true; return new Response(null, { status: 301, headers: { location: "https://evil.test/redirect" } }); }
    if (path.includes("/statuses?")) return Response.json([statusValue]);
    if (path.includes("/check-runs/")) return Response.json(receiptValue);
    return Response.json(deploymentValue);
  });
  const handler = createDeploymentNoticeHandler({ secret: "operator", botToken: "test-token", fetcher: fetcher as typeof fetch });
  const call = (body: unknown = input, secret = "operator") => handler(new Request("https://byus.kr/api/internal/telegram/deployment-notices", { method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" }, body: JSON.stringify(body) }));
  return { call, fetcher };
}
describe("deployment notice boundary", () => {
  it("accepts the new brand while preserving queued legacy notices", async () => {
    const { call } = setup();
    expect((await call()).status).toBe(200);
    expect((await call({ ...input, text: input.text.replace("ByUs", "kyaa").replace("byus.kr", "kyaa.io") })).status).toBe(200);
    expect((await call({ ...input, text: input.text.replace("byus.kr", "kyaa.io.evil.test") })).status).toBe(400);
  });
  it("uses fixed room, no parse mode, no redirects, and returns the Telegram message id", async () => {
    const { call, fetcher } = setup(); expect(await (await call()).json()).toEqual({ ok: true, messageId: 321, chatId: -5187701508 });
    const send = fetcher.mock.calls.find(([url]) => String(url).includes("api.telegram.org"));
    const options = (send as unknown as [string, RequestInit])[1];
    expect(JSON.parse(String(options.body))).toEqual({ chat_id: -5187701508, text: input.text, link_preview_options: { is_disabled: true } });
    expect(options.redirect).toBe("error");
  });
  it("rejects missing auth and external links before any outbound call", async () => {
    const { call, fetcher } = setup(); expect((await call(input, "wrong")).status).toBe(401);
    expect((await call({ ...input, text: input.text.replace("byus.kr", "evil.test") })).status).toBe(400);
    expect((await call({ ...input, chatId: -999 })).status).toBe(400); expect(fetcher).not.toHaveBeenCalled();
  });
  it("sends a photo and its caption together, pinned to the verified deployment", async () => {
    const { call, fetcher } = setup();
    expect(await (await call({ ...input, images: ["release-notes/images/after.png"] })).json()).toMatchObject({ messageId: 321, messageIds: [321] });
    const sends = fetcher.mock.calls.filter(([url]) => String(url).includes("api.telegram.org"));
    expect(sends).toHaveLength(1); expect(String(sends[0][0])).toMatch(/\/sendPhoto$/);
    const options = (sends[0] as unknown as [string, RequestInit])[1];
    expect(JSON.parse(String(options.body))).toEqual({ chat_id: -5187701508, photo: `https://raw.githubusercontent.com/kyaa-io/kyaa/${deployment.sha}/release-notes/images/after.png`, caption: input.text, show_caption_above_media: true });
  });
  it.each(["kyaa-io/kyaa"])("pins API and photo URLs to the verified canonical repository %s", async (full_name) => {
    const { call, fetcher } = setup({ repositoryValue: { ...repository, full_name } });
    expect((await call({ ...input, images: ["release-notes/images/after.png"] })).status).toBe(200);
    const apiCalls = fetcher.mock.calls.filter(([url]) => String(url).includes("/repos/"));
    expect(apiCalls.length).toBeGreaterThan(0);
    expect(apiCalls.every(([url]) => String(url).startsWith(`https://api.github.com/repos/${full_name}/`))).toBe(true);
    const send = fetcher.mock.calls.find(([url]) => String(url).includes("api.telegram.org"));
    expect(JSON.parse(String((send as unknown as [string, RequestInit])[1].body)).photo).toBe(`https://raw.githubusercontent.com/${full_name}/${deployment.sha}/release-notes/images/after.png`);
  });
  it("re-resolves rename redirects by repository ID without following untrusted Location", async () => {
    const { call, fetcher } = setup({ githubRedirect: true });
    expect((await call({ ...input, images: ["release-notes/images/after.png"] })).status).toBe(200);
    expect(fetcher.mock.calls.some(([url]) => String(url).includes("evil.test"))).toBe(false);
    const sends = fetcher.mock.calls.filter(([url]) => String(url).includes("api.telegram.org"));
    expect(sends).toHaveLength(1);
    expect(JSON.parse(String((sends[0] as unknown as [string, RequestInit])[1].body)).photo).toContain("raw.githubusercontent.com/kyaa-io/kyaa/");
  });
  it.each([
    { ...repository, id: repository.id + 1 },
    { ...repository, full_name: "other/repo" },
    ...["ByUs-FanPassport/ByUs", "ByUs-FanPassport/kyaa", "kyaa-io/ByUs"].map(full_name => ({ ...repository, full_name })),
  ])("rejects a reused name or unrelated canonical repository before Telegram", async (repositoryValue) => {
    const { call, fetcher } = setup({ repositoryValue });
    expect((await call()).status).toBe(503);
    expect(fetcher.mock.calls.some(([url]) => String(url).includes("api.telegram.org"))).toBe(false);
  });
  it("sends multiple screenshots as one album and verifies every returned message", async () => {
    const images = ["release-notes/images/before.png", "release-notes/images/after.png"];
    for (const wrongRoom of [false, true]) {
      const { call, fetcher } = setup({ telegram: { ok: true, result: [
        { message_id: 321, chat: { id: -5187701508 } }, { message_id: 322, chat: { id: wrongRoom ? -1 : -5187701508 } },
      ] } });
      const response = await call({ ...input, images });
      expect(response.status).toBe(wrongRoom ? 503 : 200);
      if (!wrongRoom) expect(await response.json()).toMatchObject({ messageIds: [321, 322] });
      const sends = fetcher.mock.calls.filter(([url]) => String(url).includes("api.telegram.org"));
      expect(sends).toHaveLength(1); expect(String(sends[0][0])).toMatch(/\/sendMediaGroup$/);
      const media = JSON.parse(String((sends[0] as unknown as [string, RequestInit])[1].body)).media;
      expect(media[0].caption).toBe(input.text); expect(media[1].caption).toBeUndefined();
      expect(media.map((item: { show_caption_above_media: boolean }) => item.show_caption_above_media)).toEqual([true, true]);
    }
  });
  it("rejects unsafe images and excessive captions before any outbound call", async () => {
    const { call, fetcher } = setup();
    for (const images of [[], ["https://evil.test/a.png"], ["release-notes/images/../a.png"], ["release-notes/images/a.svg"], Array(11).fill("release-notes/images/a.png")]) {
      expect((await call({ ...input, images })).status).toBe(400);
    }
    expect((await call({ ...input, text: `${input.text}\n${"가".repeat(1024)}`, images: ["release-notes/images/a.png"] })).status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it.each([
    { deploymentValue: { ...deployment, environment: "Preview" } },
    { deploymentValue: { ...deployment, sha: "../../other" } },
    { statusValue: { ...status, state: "failure" } },
    { receiptValue: { ...receipt, external_id: "101" } },
    { receiptValue: { ...receipt, status: "completed" } },
    { receiptValue: { ...receipt, app: { slug: "unknown" } } },
  ])("does not send without trusted success and reserved receipt", async (config) => {
    const { call, fetcher } = setup(config); expect((await call()).status).toBe(409);
    expect(fetcher.mock.calls.some(([url]) => String(url).includes("api.telegram.org"))).toBe(false);
  });
  it("keeps timeouts uncertain and never retries the Telegram POST", async () => {
    const { call, fetcher } = setup({ timeout: true }); const response = await call();
    expect(await response.json()).toEqual({ error: { code: "TELEGRAM_NOTICE_UNCERTAIN" } });
    expect(fetcher.mock.calls.filter(([url]) => String(url).includes("api.telegram.org"))).toHaveLength(1);
  });
  describe("an album photo Telegram cannot download", () => {
    const images = ["release-notes/images/a.png", "release-notes/images/b.png", "release-notes/images/c.png"];
    const rejection = (n: number, code = "WEBPAGE_CURL_FAILED") => ({ ok: false, error_code: 400, description: `Bad Request: failed to send message #${n} with the error message "${code}"` });
    const album = (ids: number[]) => ({ ok: true, result: ids.map(message_id => ({ message_id, chat: { id: -5187701508 } })) });
    const telegramCalls = (fetcher: { mock: { calls: unknown[][] } }) => fetcher.mock.calls.filter(([url]) => String(url).includes("api.telegram.org")) as unknown as [string, RequestInit][];
    it("retries once without the named photo and reports it", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        const { call, fetcher } = setup({ telegramQueue: [rejection(2), album([401, 402])] });
        const response = await call({ ...input, images });
        expect(await response.json()).toEqual({ ok: true, messageId: 401, chatId: -5187701508, messageIds: [401, 402], skippedImages: ["release-notes/images/b.png"] });
        const sends = telegramCalls(fetcher);
        expect(sends).toHaveLength(2);
        const retried = JSON.parse(String(sends[1][1].body));
        expect(retried.media.map((item: { media: string }) => item.media.split("/").at(-1))).toEqual(["a.png", "c.png"]);
        expect(retried.media[0].caption).toBe(input.text);
        expect(warn).not.toHaveBeenCalled();
      } finally { warn.mockRestore(); }
    });
    it("continues as a single photo when only one remains", async () => {
      const { call, fetcher } = setup({ telegramQueue: [rejection(1, "WEBPAGE_MEDIA_EMPTY"), { ok: true, result: { message_id: 500, chat: { id: -5187701508 } } }] });
      expect(await (await call({ ...input, images: images.slice(0, 2) })).json()).toMatchObject({ messageId: 500, messageIds: [500], skippedImages: [images[0]] });
      const sends = telegramCalls(fetcher);
      expect(String(sends[1][0])).toMatch(/\/sendPhoto$/);
      expect(JSON.parse(String(sends[1][1].body)).photo).toMatch(/b\.png$/);
    });
    it("drops each photo Telegram names in turn, so two unreachable screenshots do not block the album", async () => {
      const ten = Array.from({ length: 10 }, (_, i) => `release-notes/images/p${i + 1}.png`);
      const { call, fetcher } = setup({ telegramQueue: [rejection(6), rejection(6), album([1, 2, 3, 4, 5, 6, 7, 8])] });
      const body = await (await call({ ...input, images: ten })).json();
      expect(body).toEqual({ ok: true, messageId: 1, chatId: -5187701508, messageIds: [1, 2, 3, 4, 5, 6, 7, 8], skippedImages: [ten[5], ten[6]] });
      const sends = telegramCalls(fetcher);
      expect(sends).toHaveLength(3);
      const last = JSON.parse(String(sends[2][1].body));
      expect(last.media.map((item: { media: string }) => item.media.split("/").at(-1))).toEqual(["p1.png", "p2.png", "p3.png", "p4.png", "p5.png", "p8.png", "p9.png", "p10.png"]);
    });
    it("stops after three dropped photos and answers with the last rejection", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        const ten = Array.from({ length: 10 }, (_, i) => `release-notes/images/p${i + 1}.png`);
        const { call, fetcher } = setup({ telegramQueue: [rejection(1), rejection(1), rejection(1), rejection(1)] });
        expect(await (await call({ ...input, images: ten })).json()).toEqual({ error: { code: "TELEGRAM_NOTICE_REJECTED" } });
        expect(telegramCalls(fetcher)).toHaveLength(4);
      } finally { warn.mockRestore(); }
    });
    describe("with a slow Telegram answer", () => {
      const slow = (queue: unknown[], secondsPerAnswer: number) => {
        const { call, fetcher } = setup({ telegramQueue: queue });
        const original = fetcher.getMockImplementation()!;
        // Only Date is faked, so the real AbortSignal.timeout never fires. Remember when each send's signal runs out,
        // and let an answer that arrives after that moment fail the way the real fetch does.
        const runsOutAt = new WeakMap<AbortSignal, number>();
        const realTimeout = AbortSignal.timeout.bind(AbortSignal);
        const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms: number) => {
          const signal = realTimeout(ms);
          runsOutAt.set(signal, Date.now() + ms);
          return signal;
        });
        fetcher.mockImplementation(async (url: string | URL | Request, init?: RequestInit) => {
          if (String(url).includes("api.telegram.org")) {
            vi.setSystemTime(Date.now() + secondsPerAnswer * 1000);
            const limit = init?.signal ? runsOutAt.get(init.signal) : undefined;
            if (limit !== undefined && Date.now() > limit) throw new DOMException("The operation timed out.", "TimeoutError");
          }
          return original(url);
        });
        return { call, fetcher, timeout };
      };
      const ten = Array.from({ length: 10 }, (_, i) => `release-notes/images/p${i + 1}.png`);
      afterEach(() => { vi.restoreAllMocks(); });
      it("stops retrying inside the shared time budget and rejects, since the last answer sent nothing", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        try {
          const { call, fetcher } = slow([rejection(1), rejection(1), rejection(1), rejection(1)], 12);
          expect(await (await call({ ...input, images: ten })).json()).toEqual({ error: { code: "TELEGRAM_NOTICE_REJECTED" } });
          // 12s + 12s leaves 1s, under the 3s minimum, so there is no third send even though the second answer arrived in time.
          expect(telegramCalls(fetcher)).toHaveLength(2);
        } finally { warn.mockRestore(); vi.useRealTimers(); }
      });
      it("keeps a first answer that outlasts the whole budget uncertain and sends nothing again", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        try {
          const { call, fetcher } = slow([album([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])], 26);
          expect(await (await call({ ...input, images: ten })).json()).toEqual({ error: { code: "TELEGRAM_NOTICE_UNCERTAIN" } });
          expect(telegramCalls(fetcher)).toHaveLength(1);
        } finally { vi.useRealTimers(); }
      });
      it("keeps a retry whose answer arrives after the time left uncertain", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        try {
          const { call, fetcher } = slow([rejection(1), album([1, 2, 3, 4, 5, 6, 7, 8, 9])], 14);
          // The first answer ends at 14s, leaving 11s for the retry; its 14s answer is past that limit.
          expect(await (await call({ ...input, images: ten })).json()).toEqual({ error: { code: "TELEGRAM_NOTICE_UNCERTAIN" } });
          expect(telegramCalls(fetcher)).toHaveLength(2);
        } finally { vi.useRealTimers(); }
      });
      it("gives every send only the time that is left of the budget", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        try {
          const { call, timeout } = slow([rejection(1), rejection(1), album([1, 2, 3, 4, 5, 6, 7, 8])], 8);
          await call({ ...input, images: ten });
          const limits = timeout.mock.calls.map(([ms]) => ms).filter(ms => ms !== 10_000);
          expect(limits).toEqual([25_000, 17_000, 9_000]);
        } finally { vi.useRealTimers(); }
      });
      it("still drops three photos when every answer is fast", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        try {
          const { call, fetcher } = slow([rejection(1), rejection(1), rejection(1), album([1, 2, 3, 4, 5, 6, 7])], 1);
          expect(await (await call({ ...input, images: ten })).json()).toMatchObject({ ok: true, skippedImages: [ten[0], ten[1], ten[2]] });
          expect(telegramCalls(fetcher)).toHaveLength(4);
        } finally { vi.useRealTimers(); }
      });
    });
    it("rejects instead of dropping a photo the caption split still needs", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        const longText = `${input.text}\n${"가".repeat(900)}\n${"나".repeat(900)}`;
        const { call, fetcher } = setup({ telegramQueue: [rejection(1)] });
        expect(await (await call({ ...input, text: longText, images: images.slice(0, 2) })).json()).toEqual({ error: { code: "TELEGRAM_NOTICE_REJECTED" } });
        expect(telegramCalls(fetcher)).toHaveLength(1);
      } finally { warn.mockRestore(); }
    });
    it("keeps a lost second answer uncertain", async () => {
      const lost = setup({ telegramQueue: [rejection(3)] });
      const original = lost.fetcher.getMockImplementation()!;
      let telegram = 0;
      lost.fetcher.mockImplementation(async (url: string | URL | Request) => { if (String(url).includes("api.telegram.org") && ++telegram === 2) throw new Error("timeout"); return original(url); });
      expect(await (await lost.call({ ...input, images })).json()).toEqual({ error: { code: "TELEGRAM_NOTICE_UNCERTAIN" } });
      expect(telegramCalls(lost.fetcher)).toHaveLength(2);
    });
    it("never retries other rejections, an unnamed photo, a single photo or a bad index", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        for (const [telegram, imageList] of [
          [{ ok: false, error_code: 400, description: "Bad Request: wrong file identifier/HTTP URL specified" }, images],
          [{ ok: false, error_code: 400, description: 'Bad Request: failed to send message #2 with the error message "PHOTO_INVALID_DIMENSIONS"' }, images],
          [{ ok: false, error_code: 400, description: 'Bad Request: failed to send message #9 with the error message "WEBPAGE_CURL_FAILED"' }, images],
          [{ ok: false, error_code: 429, description: 'Bad Request: failed to send message #2 with the error message "WEBPAGE_CURL_FAILED"' }, images],
          [{ ok: false, error_code: 400, description: "Bad Request: WEBPAGE_CURL_FAILED" }, images.slice(0, 1)],
        ] as [Record<string, unknown>, string[]][]) {
          const { call, fetcher } = setup({ telegram: telegram as { ok: boolean; result: unknown } });
          expect(await (await call({ ...input, images: imageList })).json()).toEqual({ error: { code: "TELEGRAM_NOTICE_REJECTED" } });
          expect(telegramCalls(fetcher)).toHaveLength(1);
        }
      } finally { warn.mockRestore(); }
    });
  });
  it("marks a Telegram negative response as a definitive rejection", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const telegram = { ok: false, result: null, error_code: 400, description: "Failed https://secret.test/test-token test-token" };
      const { call } = setup({ telegram });
      expect(await (await call()).json()).toEqual({ error: { code: "TELEGRAM_NOTICE_REJECTED" } });
      expect(warn).toHaveBeenCalledWith("TELEGRAM_NOTICE_REJECTED", { code: 400, description: "Failed [url] [redacted]" });
    } finally { warn.mockRestore(); }
  });
});


describe("wave deployment notices", () => {
  const waveInput = { ...input, site: "wave", text: input.text.replace("ByUs", "kyaa wave").replace("byus.kr/notifications", "kyaawave.com/") };
  const waveStatus = { ...status, environment_url: "https://kyaawave-release-sallylab.vercel.app" };
  const waveReceipt = { ...receipt, name: "Telegram deployment notice · kyaa wave" };
  it("sends the wave notice through the same fixed room only for the wave project and receipt", async () => {
    const { call, fetcher } = setup({ statusValue: waveStatus, receiptValue: waveReceipt });
    expect(await (await call(waveInput)).json()).toMatchObject({ ok: true, messageId: 321, chatId: -5187701508 });
    expect(fetcher.mock.calls.filter(([url]) => String(url).includes("api.telegram.org"))).toHaveLength(1);
  });
  it("rejects cross-site links, titles, deployment projects and receipt names without sending", async () => {
    for (const body of [
      { ...waveInput, site: "kyaa" },
      { ...waveInput, text: input.text },
      { ...input, text: waveInput.text },
      { ...waveInput, text: waveInput.text.replace("kyaawave.com", "kyaawave.com.evil.test") },
    ]) {
      const { call, fetcher } = setup({ statusValue: waveStatus, receiptValue: waveReceipt });
      expect((await call(body)).status).toBe(400);
      expect(fetcher).not.toHaveBeenCalled();
    }
    for (const config of [
      { statusValue: status, receiptValue: waveReceipt },
      { statusValue: waveStatus, receiptValue: receipt },
      { statusValue: { ...waveStatus, environment_url: "https://kyaawave-release-sallylab.vercel.app.evil.test" }, receiptValue: waveReceipt },
    ]) {
      const { call, fetcher } = setup(config);
      expect((await call(waveInput)).status).toBe(409);
      expect(fetcher.mock.calls.some(([url]) => String(url).includes("api.telegram.org"))).toBe(false);
    }
    const { call } = setup({ statusValue: waveStatus });
    expect((await call()).status).toBe(409);
  });
});


it.each(["Production", "Production – kyaa", "Production – kyaawave"])("accepts trusted successful %s and rejects mismatched environment names", async environment => {
 const wave = environment === "Production – kyaawave";
 const configured = { ...status, environment, environment_url: wave ? "https://kyaawave-release-sallylab.vercel.app" : status.environment_url };
 const body = wave ? { ...input, site: "wave", text: input.text.replace("ByUs", "kyaa wave").replace("byus.kr", "kyaawave.com") } : input;
 const {call} = setup({deploymentValue:{...deployment,environment},statusValue:configured,receiptValue:{...receipt,name:wave?"Telegram deployment notice · kyaa wave":receipt.name}});
 expect((await call(body)).status).toBe(200);
 const wrong = setup({deploymentValue:{...deployment,environment},statusValue:{...configured,environment:"Preview"}});
 expect((await wrong.call(body)).status).toBe(409);
});

it("independently verifies AWS Actions identity and public SHA before Telegram", async () => {
  const payload = { provider:"aws",schemaVersion:1,environment:"prod",sourceSha:deployment.sha,imageDigest:`sha256:${"a".repeat(64)}`,sourceRunId:111,workflowRunId:112,workflowPath:".github/workflows/aws-platform.yml",publicLive:true };
  const awsDeployment = { ...deployment, environment:"AWS production",creator:{login:"github-actions[bot]"},payload };
  const awsStatus = { ...status, environment:awsDeployment.environment,creator:awsDeployment.creator,log_url:"https://github.com/kyaa-io/kyaa/actions/runs/112" };
  for (const scenario of ["valid","wrong_path","wrong_sha","preview"]) {
    const fetcher = vi.fn(async (url: string | URL | Request) => {
      const path=String(url);
      if(path.includes("api.telegram.org"))return Response.json({ok:true,result:{message_id:321,chat:{id:-5187701508}}});
      if(path.endsWith("/api/health/live"))return Response.json({status:"ok",revision:scenario==="wrong_sha"?"b".repeat(40):deployment.sha});
      if(path.includes("/repositories/"))return Response.json(repository);
      if(path.includes("/statuses?"))return Response.json([awsStatus]);
      if(path.includes("/check-runs/"))return Response.json(receipt);
      if(path.includes("/actions/runs/"))return Response.json({id:112,repository,path:scenario==="wrong_path"?"other.yml":payload.workflowPath,head_branch:"main",head_sha:deployment.sha,event:"workflow_dispatch",status:"in_progress"});
      if(path.includes("/compare/"))return Response.json({status:"identical"});
      return Response.json({...awsDeployment,payload:{...payload,publicLive:scenario!=="preview"}});
    });
    const handler=createDeploymentNoticeHandler({secret:"operator",botToken:"test",fetcher:fetcher as typeof fetch});
    const result=await handler(new Request("https://kyaa.io/api/internal/telegram/deployment-notices",{method:"POST",headers:{authorization:"Bearer operator","content-type":"application/json"},body:JSON.stringify(input)}));
    expect(result.status).toBe(scenario==="valid"?200:409);
    expect(fetcher.mock.calls.some(([url])=>String(url).includes("api.telegram.org"))).toBe(scenario==="valid");
  }
});

it("keeps accumulated announcements intact across album captions in one send", async () => {
  const images = ["release-notes/images/a.png", "release-notes/images/b.png", "release-notes/images/c.png"];
  const text = input.text.replace("알림의 점을 제목과 같은 높이에 맞췄어요.", Array.from({ length: 8 }, (_, i) => `${i}. ${"변경 안내 😀 ".repeat(25)}`).join("\n"));
  const {call,fetcher}=setup({telegram:{ok:true,result:images.map((_,i)=>({message_id:321+i,chat:{id:-5187701508}}))}});
  expect((await call({...input,text,images})).status).toBe(200);
  const sends=fetcher.mock.calls.filter(([url])=>String(url).includes("api.telegram.org"));
  expect(sends).toHaveLength(1);
  const media=JSON.parse(String((sends[0] as unknown as [string,RequestInit])[1].body)).media;
  const captions=media.map((m:{caption?:string})=>m.caption).filter((c:unknown)=>c!==undefined);
  expect(captions.length).toBeGreaterThan(1);
  expect(captions.every((c:string)=>Array.from(c).length<=1024)).toBe(true);
  expect(captions.join("\n")).toBe(text);
});

it("independently rejects forged AWS Wave identity, artifact, and cross-site receipts", async () => {
  const payload = { provider:"aws",schemaVersion:1,environment:"prod",site:"wave",sourceSha:deployment.sha,artifactDigest:`sha256:${"a".repeat(64)}`,workflowRunId:125,workflowPath:".github/workflows/kyaawave-aws.yml",publicLive:true };
  const awsDeployment = { ...deployment, environment:"AWS wave production",creator:{login:"github-actions[bot]"},payload };
  const awsStatus = { ...status, environment:awsDeployment.environment,creator:awsDeployment.creator,environment_url:"https://kyaawave.com",log_url:"https://github.com/kyaa-io/kyaa/actions/runs/125" };
  const waveInput={...input,site:"wave",text:input.text.replace("ByUs","kyaa wave").replace("byus.kr","kyaawave.com")};
  for(const scenario of ["valid","completed","path","branch","sha","site","digest","marker_sha","marker_schema","extra","actor","origin","receipt","cross_site","repository","failed"]) {
    const fetcher=vi.fn(async(url:string|URL|Request,init?:RequestInit)=>{
      const path=String(url);
      if(path.includes("api.telegram.org"))return Response.json({ok:true,result:{message_id:321,chat:{id:-5187701508}}});
      if(path.endsWith("/.well-known/kyaa-wave-release.json")) {
        expect(init?.cache).toBe("no-store");expect(init?.redirect).toBe("error");
        return Response.json({schemaVersion:scenario==="marker_schema"?2:1,sourceSha:scenario==="marker_sha"?"b".repeat(40):deployment.sha,artifactDigest:scenario==="digest"?`sha256:${"b".repeat(64)}`:payload.artifactDigest});
      }
      if(path.includes("/repositories/"))return Response.json(repository);
      if(path.includes("/statuses?"))return Response.json([{...awsStatus,...(scenario==="actor"?{creator:{login:"vercel[bot]"}}:{}),...(scenario==="origin"?{environment_url:"https://kyaawave.com/"}:{})}]);
      if(path.includes("/check-runs/"))return Response.json({...receipt,name:scenario==="receipt"?receipt.name:"Telegram deployment notice · kyaa wave"});
      if(path.includes("/actions/runs/"))return Response.json({id:125,repository:scenario==="repository"?{...repository,id:1}:repository,path:scenario==="path"?"other.yml":payload.workflowPath,head_branch:scenario==="branch"?"main":"codex/kyaawave-homepage-20261018",head_sha:scenario==="sha"?"b".repeat(40):deployment.sha,event:"push",status:["completed","failed"].includes(scenario)?"completed":"in_progress",conclusion:scenario==="failed"?"failure":"success"});
      return Response.json({...awsDeployment,payload:{...payload,...(scenario==="site"?{site:"kyaa"}:{}),...(scenario==="extra"?{extra:true}:{})}});
    });
    const handler=createDeploymentNoticeHandler({secret:"operator",botToken:"test",fetcher:fetcher as typeof fetch});
    const result=await handler(new Request("https://kyaa.io/api/internal/telegram/deployment-notices",{method:"POST",headers:{authorization:"Bearer operator","content-type":"application/json"},body:JSON.stringify(scenario==="cross_site"?input:waveInput)}));
    const valid=["valid","completed"].includes(scenario);
    expect(result.status,scenario).toBe(valid?200:409);
    expect(fetcher.mock.calls.some(([url])=>String(url).includes("api.telegram.org")),scenario).toBe(valid);
  }
});

it("sends DEV-tagged notices only for exact dev workflow, live SHA and separate receipt", async () => {
 const devInput={...input,site:"dev",text:"[DEV 반영] kyaa 수정사항이 반영됐어요\n\n• 버튼 간격을 디자인과 맞췄어요.\n\n확인하기\nhttps://dev.kyaa.io/nchive"};
 const payload={provider:"aws",schemaVersion:1,environment:"dev",sourceSha:deployment.sha,imageDigest:"sha256:"+"b".repeat(64),sourceRunId:123,workflowRunId:123,workflowPath:".github/workflows/aws-platform.yml",publicLive:false};
 for(const scenario of ["valid","sha","run_sha","failed","receipt","prod_link","site","origin","extra"]) {
  const fetcher=vi.fn(async(url: string | URL | Request)=>{const path=String(url);
   if(path.includes("api.telegram.org"))return Response.json({ok:true,result:{message_id:321,chat:{id:-5187701508}}});
   if(path.includes("/repositories/"))return Response.json(repository);
   if(path.includes("/statuses?"))return Response.json([{state:"success",environment:"AWS dev",creator:{login:"github-actions[bot]"},environment_url:scenario==="origin"?"https://evil.test":"https://dev.kyaa.io",log_url:"https://github.com/kyaa-io/kyaa/actions/runs/123"}]);
   if(path.includes("/check-runs/"))return Response.json({...receipt,name:scenario==="receipt"?receipt.name:"Telegram deployment notice · DEV"});
   if(path.includes("/actions/runs/"))return Response.json({id:123,repository,head_sha:scenario==="run_sha"?"c".repeat(40):deployment.sha,head_branch:"main",path:payload.workflowPath,event:"push",status:"completed",conclusion:scenario==="failed"?"failure":"success"});
   if(path.includes("/api/health/live"))return Response.json({status:"ok",revision:scenario==="sha"?"c".repeat(40):deployment.sha});
   return Response.json({...deployment,environment:"AWS dev",creator:{login:"github-actions[bot]"},payload:scenario==="extra"?{...payload,extra:true}:payload});
  });
  const handler=createDeploymentNoticeHandler({secret:"operator",botToken:"test-token",fetcher:fetcher as typeof fetch});
  const body=scenario==="prod_link"?{...devInput,text:devInput.text.replace("dev.kyaa.io","kyaa.io")}:scenario==="site"?{...devInput,site:"kyaa"}:devInput;
  const result=await handler(new Request("https://dev.kyaa.io/api/internal/telegram/deployment-notices",{method:"POST",headers:{authorization:"Bearer operator","content-type":"application/json"},body:JSON.stringify(body)}));
  expect(result.status,scenario).toBe(scenario==="valid"?200:["prod_link","site"].includes(scenario)?400:409);
  expect(fetcher.mock.calls.some(([url])=>String(url).includes("api.telegram.org")),scenario).toBe(scenario==="valid");
 }
});

it("sends DEV screenshots under the production path, count and caption rules", async () => {
 const devText="[DEV 반영] kyaa 수정사항이 반영됐어요\n\n• 버튼 간격을 디자인과 맞췄어요.\n\n확인하기\nhttps://dev.kyaa.io/nchive";
 const payload={provider:"aws",schemaVersion:1,environment:"dev",sourceSha:deployment.sha,imageDigest:"sha256:"+"b".repeat(64),sourceRunId:123,workflowRunId:123,workflowPath:".github/workflows/aws-platform.yml",publicLive:false};
 const run=async(images: unknown, text=devText)=>{
  const fetcher=vi.fn(async(url: string | URL | Request)=>{const path=String(url);
   if(path.includes("api.telegram.org"))return Response.json({ok:true,result:Array.isArray(images)&&images.length>1?images.map((_,i)=>({message_id:321+i,chat:{id:-5187701508}})):{message_id:321,chat:{id:-5187701508}}});
   if(path.includes("/repositories/"))return Response.json(repository);
   if(path.includes("/statuses?"))return Response.json([{state:"success",environment:"AWS dev",creator:{login:"github-actions[bot]"},environment_url:"https://dev.kyaa.io",log_url:"https://github.com/kyaa-io/kyaa/actions/runs/123"}]);
   if(path.includes("/check-runs/"))return Response.json({...receipt,name:"Telegram deployment notice · DEV"});
   if(path.includes("/actions/runs/"))return Response.json({id:123,repository,head_sha:deployment.sha,head_branch:"main",path:payload.workflowPath,event:"push",status:"completed",conclusion:"success"});
   if(path.includes("/api/health/live"))return Response.json({status:"ok",revision:deployment.sha});
   return Response.json({...deployment,environment:"AWS dev",creator:{login:"github-actions[bot]"},payload});
  });
  const handler=createDeploymentNoticeHandler({secret:"operator",botToken:"test-token",fetcher:fetcher as typeof fetch});
  const result=await handler(new Request("https://dev.kyaa.io/api/internal/telegram/deployment-notices",{method:"POST",headers:{authorization:"Bearer operator","content-type":"application/json"},body:JSON.stringify({...input,site:"dev",text,images})}));
  const telegram=fetcher.mock.calls.find(([url])=>String(url).includes("api.telegram.org")) as unknown as [string, RequestInit] | undefined;
  return {status:result.status,body:await result.json(),telegram:telegram&&{url:String(telegram[0]),body:JSON.parse(String(telegram[1].body))}};
 };
 const one=await run(["release-notes/images/after.png"]);
 expect(one.status).toBe(200);
 expect(one.telegram?.url).toMatch(/\/sendPhoto$/);
 expect(one.telegram?.body).toEqual({chat_id:-5187701508,photo:`https://raw.githubusercontent.com/kyaa-io/kyaa/${deployment.sha}/release-notes/images/after.png`,caption:devText,show_caption_above_media:true});
 const many=await run(["release-notes/images/before.png","release-notes/images/after.png"]);
 expect(many.status).toBe(200);
 expect(many.telegram?.url).toMatch(/\/sendMediaGroup$/);
 expect(many.body.messageIds).toEqual([321,322]);
 for(const [images,text] of [[[]],[["https://evil.test/a.png"]],[["release-notes/images/../a.png"]],[["release-notes/images/a.svg"]],[Array(11).fill("release-notes/images/a.png")],[["release-notes/images/a.png"],`${devText}\n${"가".repeat(1024)}`]] as [unknown,string?][]){
  const rejected=await run(images,text);
  expect(rejected.status).toBe(400);
  expect(rejected.telegram).toBeUndefined();
 }
});
