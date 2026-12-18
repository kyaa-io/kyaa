import { GroupsReleaseProvider } from "@/features/groups/ui/groups-release";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CreatorMediaPanel } from "./creator-media-panel";

const open = "11111111-1111-4111-8111-111111111111", lost = "22222222-2222-4222-8222-222222222222", lostToo = "33333333-3333-4333-8333-333333333333";
const photo = (id: string, title: string) => ({ id: `photo-${id}`, kind: "photos", title, image: null, asset: { id, width: 4, height: 3 }, href: `/c/kyaa-wave-fanpage/notices/${id}`, date: "2026-10-18T00:00:00Z" });
let data: ReturnType<typeof photo>[] = [];
vi.mock("next/navigation", () => ({ usePathname: () => "/kyaa-wave-fanpage", useSearchParams: () => new URLSearchParams("locale=ko"), useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => ({ ready: true, authenticated: false, user: null, getAccessToken: async () => null }) }));
vi.mock("@/features/auth/client/auth-fallback", () => ({ usePrivy: () => ({ ready: true, authenticated: false }) }));
vi.mock("@/components/byus-session-provider", () => ({ useByUsSession: () => ({ ready: true, generation: 0 }) }));
vi.mock("@/features/fanpage/ui/use-news-source", () => ({ useNewsSource: (url: string | null) => ({
  state: { status: "ready", data: url?.includes("/media?") ? data : [], nextCursor: null, moreLoading: false, moreError: false },
  retry: vi.fn(), loadMore: vi.fn(),
}) }));
const fetchAsset = vi.fn(async (input: RequestInfo | URL) => String(input).includes(open) ? new Response(new Blob(["x"], { type: "image/webp" }), { status: 200 }) : new Response('{"error":{"code":"FAN_WEB_NOT_FOUND"}}', { status: 404 }));
beforeEach(() => {
  fetchAsset.mockClear(); vi.stubGlobal("fetch", fetchAsset);
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:open"), revokeObjectURL: vi.fn() }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const gallery = () => render(<GroupsReleaseProvider enabled><CreatorMediaPanel slug="kyaa-wave-fanpage" locale="ko" preview /></GroupsReleaseProvider>);

it("drops the card of a gallery photo that cannot be opened and keeps the one that can", async () => {
  data = [photo(lost, "사라진 사진"), photo(open, "열리는 사진")];
  const { container } = gallery();
  await waitFor(() => expect(screen.queryByRole("link", { name: "사라진 사진" })).toBeNull());
  expect(screen.getByRole("link", { name: "열리는 사진" })).toBeInTheDocument();
  expect(container.querySelector("[data-creator-media-preview]")).not.toBeNull();
  expect(screen.queryByText("사진을 불러오지 못했어요.")).toBeNull();
  expect(screen.queryByRole("button", { name: "다시 시도" })).toBeNull();
});

it("does not draw the gallery section when every photo fails, and shows no failure line", async () => {
  data = [photo(lost, "사라진 사진"), photo(lostToo, "또 사라진 사진")];
  const { container } = gallery();
  await waitFor(() => expect(container.querySelector("[data-creator-media-preview]")).toBeNull());
  expect(fetchAsset).toHaveBeenCalledTimes(2);
  expect(screen.queryByText("사진을 불러오지 못했어요.")).toBeNull();
  expect(screen.queryByRole("status")).toBeNull();
  expect(container).toBeEmptyDOMElement();
});

it("leaves the all-media list without the failed photo as well", async () => {
  data = [photo(lost, "사라진 사진"), photo(open, "열리는 사진")];
  render(<GroupsReleaseProvider enabled><CreatorMediaPanel slug="kyaa-wave-fanpage" locale="ko" /></GroupsReleaseProvider>);
  await waitFor(() => expect(screen.queryByRole("link", { name: "사라진 사진" })).toBeNull());
  expect(screen.getByRole("link", { name: "열리는 사진" })).toBeInTheDocument();
  expect(screen.queryByText("사진을 불러오지 못했어요.")).toBeNull();
});

it("tells the page around it that the gallery is empty once every photo fails, and not while one is left", async () => {
  const onEmptyChange = vi.fn();
  data = [photo(lost, "사라진 사진"), photo(lostToo, "또 사라진 사진")];
  render(<GroupsReleaseProvider enabled><CreatorMediaPanel slug="kyaa-wave-fanpage" locale="ko" preview onEmptyChange={onEmptyChange} /></GroupsReleaseProvider>);
  await waitFor(() => expect(onEmptyChange).toHaveBeenLastCalledWith(true));
  cleanup();
  const kept = vi.fn();
  data = [photo(lost, "사라진 사진"), photo(open, "열리는 사진")];
  render(<GroupsReleaseProvider enabled><CreatorMediaPanel slug="kyaa-wave-fanpage" locale="ko" preview onEmptyChange={kept} /></GroupsReleaseProvider>);
  await waitFor(() => expect(screen.queryByRole("link", { name: "사라진 사진" })).toBeNull());
  expect(kept).not.toHaveBeenCalledWith(true);
});
