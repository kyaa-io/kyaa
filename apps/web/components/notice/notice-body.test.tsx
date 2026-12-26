import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NoticeBody, NoticeTitle, NoticeTranslation, NoticeTranslationControl } from "./notice-body";
import { TranslatedText } from "@/features/content-safety/ui/use-automatic-translation";

vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => ({ ready: true, authenticated: false, user: null }) }));
vi.mock("@/components/byus-session-provider", () => ({ useByUsSession: () => ({ ready: true, ownerId: null, generation: 1 }) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("NoticeBody", () => {
  it("opens a post brought over from Instagram with its mirrored cover and shows the address as the source card", () => {
    const reel = "https://www.instagram.com/aya40099/p/DgAVk8STg50/", image = "/api/public/notice-media/d8722660-c4ad-44e2-8625-580c44080075";
    const document = { type: "doc" as const, content: [
      { type: "paragraph", content: [{ type: "text", text: "انتو بتستخدمو اي 😊" }] },
      { type: "paragraph", attrs: { sourceCover: { href: reel, image } }, content: [{ type: "text", text: reel, marks: [{ type: "link", attrs: { href: reel } }] }] },
    ] };
    const shown = render(<NoticeBody locale="ko" document={document} />);
    const cover = screen.getByRole("link", { name: "Instagram에서 보기, 새 창" });
    expect(cover).toHaveAttribute("href", reel);
    expect(cover.querySelector("img")).toHaveAttribute("src", image);
    const source = screen.getByRole("link", { name: "@aya40099, Instagram에서 보기, 새 창" });
    expect(source).toHaveAttribute("href", reel);
    expect(source.querySelector("img")).toHaveAttribute("src", "/images/guest-home/instagram.svg");
    expect(cover.compareDocumentPosition(source) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(shown.container).not.toHaveTextContent(reel);
    shown.unmount();
    render(<NoticeBody locale="ja" document={document} />);
    expect(screen.getByRole("link", { name: "@aya40099, Instagramで見る, 新しいウィンドウで開く" })).toBeTruthy();
  });

  it("draws an address line that carries a saved preview as one article card, and a plain line otherwise", () => {
    const href = "https://news.example/article/1";
    const card = { href, title: "팬덤 플랫폼 꺄, 'KYAA WAVE' 개최", siteName: "한국경제", image: "https://assets.example/a.webp" };
    const line = (attrs?: Record<string, unknown>) => ({ type: "paragraph", ...(attrs ? { attrs } : {}), content: [{ type: "text", text: href }] });
    const shown = render(<NoticeBody locale="ko" document={{ type: "doc", content: [line({ linkCard: card })] }} />);
    const link = screen.getByRole("link", { name: `${card.title}, 한국경제, 새 창` });
    expect(link).toHaveAttribute("href", href);
    expect(link).toHaveAttribute("target", "_blank");
    // A card saved before the size was kept is the old fixed 960×504 copy.
    expect(link.querySelector("img")).toHaveAttribute("src", card.image);
    expect(link.querySelector("img")).toHaveAttribute("alt", card.title);
    expect(link.querySelector("img")).toHaveAttribute("height", "504");
    expect(link).toHaveTextContent("한국경제");
    expect(shown.container).not.toHaveTextContent(href);
    shown.unmount();
    const mongolian = render(<NoticeBody locale="mn" document={{ type: "doc", content: [line({ linkCard: card })] }} />);
    expect(screen.getByRole("link", { name: `${card.title}, 한국경제, шинэ цонхонд нээгдэнэ` })).toBeTruthy();
    mongolian.unmount();
    render(<NoticeBody locale="ko" document={{ type: "doc", content: [line()] }} />);
    expect(screen.getByRole("link")).toHaveTextContent(href);
    expect(screen.getByRole("link").querySelector("img")).toBeNull();
  });

  it("draws a news notice's publisher line as the article card when it carries one, and as the written link otherwise", () => {
    const href = "https://www.hankyung.example/article/1";
    const card = { href, title: "글로벌 크리에이터 전창하, GGGI 글로벌 캠페인 활동증서 수령", siteName: "한국경제 · 원문", image: "https://assets.example/a.webp", width: 720, height: 720 };
    const publisher = (attrs?: Record<string, unknown>) => ({ type: "paragraph", ...(attrs ? { attrs } : {}), content: [{ type: "text", text: "한국경제 · 원문", marks: [{ type: "link", attrs: { href } }] }] });
    const shown = render(<NoticeBody locale="ko" document={{ type: "doc", content: [publisher({ linkCard: card })] }} />);
    const link = screen.getByRole("link", { name: `${card.title}, 한국경제 · 원문, 새 창` });
    expect(link).toHaveAttribute("href", href);
    expect(link).toHaveAttribute("data-outbound-kind", "external");
    expect(link.querySelector("img")).toHaveAttribute("alt", card.title);
    // The frame takes the shape of our copy (a portrait is kept as a square) before the picture loads.
    expect(link.querySelector("img")).toHaveAttribute("width", "720");
    expect(link.querySelector("img")).toHaveAttribute("height", "720");
    expect(screen.getAllByRole("link")).toHaveLength(1);
    shown.unmount();
    render(<NoticeBody locale="ko" document={{ type: "doc", content: [publisher()] }} />);
    expect(screen.getByRole("link")).toHaveTextContent("한국경제 · 원문");
    expect(screen.getByRole("link").querySelector("img")).toBeNull();
  });

  it("renders approved Tiptap JSON without HTML injection and announces external links", () => {
    render(
      <NoticeBody
        locale="ko"
        document={{
          type: "doc",
          content: [{
            type: "paragraph",
            content: [{
              type: "text",
              text: "공식 채널",
              marks: [{ type: "link", attrs: { href: "https://example.com/news" } }],
            }],
          }],
        }}
      />,
    );

    expect(screen.getByRole("link", { name: "공식 채널, 새 창" })).toHaveAttribute(
      "href",
      "https://example.com/news",
    );
    expect(screen.getByRole("link")).toHaveAttribute("target", "_blank");
  });
  it("shows a bare web address as a link and keeps its text", () => {
    const url = "https://www.instagram.com/p/DfJw9D7ha--/";
    const { container } = render(<NoticeBody locale="ko" document={{ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: `영상은 ${url} 에서 봐요` }] }] }} />);
    const link = screen.getByRole("link", { name: `${url}, 새 창` });
    expect(link).toHaveAttribute("href", url);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(container.textContent).toBe(`영상은 ${url}, 새 창 에서 봐요`);
  });

  it("marks only a paragraph that is one web address as a link line, so only that link grows its touch area", () => {
    const url = "https://x.com/kyaa_app/status/1";
    render(<NoticeBody locale="ko" document={{ type: "doc", content: [
      { type: "paragraph", content: [{ type: "text", text: url }] },
      { type: "paragraph", content: [{ type: "text", text: `영상은 ${url} 에서 봐요` }] },
    ] }} />);
    const [alone, inSentence] = screen.getAllByRole("link", { name: `${url}, 새 창` });
    expect(alone.parentElement).toHaveAttribute("data-link-line", "");
    expect(inSentence.parentElement).not.toHaveAttribute("data-link-line");
  });
  it("translates text runs in one batch while preserving media, links and formatting", async () => {
    const fetcher = vi.fn().mockImplementation(async () => Response.json({ translatedTexts: ["News", "Read the announcement"], cached: false }));
    vi.stubGlobal("fetch", fetcher);
    const document = { type: "doc" as const, content: [
      { type: "paragraph", content: [{ type: "text", text: "새로운 소식", marks: [{ type: "bold" }] }] },
      { type: "paragraph", content: [{ type: "text", text: "공지 읽기", marks: [{ type: "link", attrs: { href: "https://example.com/news" } }] }] },
      { type: "image", attrs: { src: "https://example.com/image.png", alt: "Photo" } },
    ] };
    render(<NoticeBody document={document} locale="en" />);
    expect(screen.getByRole("img", { name: "Photo" })).toBeInTheDocument();
    await screen.findByText("News");
    expect(screen.getByText("News").closest("strong")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Read the announcement, opens in a new window" })).toHaveAttribute("href", "https://example.com/news");
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({ texts: ["새로운 소식", "공지 읽기"], targetLocale: "en" });
    expect(fetcher).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Show original" }));
    expect(screen.getByText("새로운 소식")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Photo" })).toBeInTheDocument();
    expect(document.content[0].content![0].text).toBe("새로운 소식");
  });
  it("asks to translate a long text in another Latin-script language once the detector arrives, and leaves the reader's own language alone", async () => {
    const fetcher = vi.fn().mockImplementation(async () => Response.json({ translatedTexts: ["I am very happy to share this moment with all of you."], cached: false }));
    vi.stubGlobal("fetch", fetcher);
    const document = { type: "doc" as const, content: [
      { type: "paragraph", content: [{ type: "text", text: "We are so excited to see everyone at the concert tonight!" }] },
      { type: "paragraph", content: [{ type: "text", text: "Estoy muy feliz de compartir este momento con todos ustedes." }] },
    ] };
    render(<NoticeBody document={document} locale="en" />);
    await screen.findByText("I am very happy to share this moment with all of you.");
    expect(screen.getByText("We are so excited to see everyone at the concert tonight!")).toBeInTheDocument();
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({ text: "Estoy muy feliz de compartir este momento con todos ustedes.", targetLocale: "en" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  const doc = { type: "doc" as const, content: [{ type: "paragraph", content: [{ type: "text", text: "본문 원문" }] }] };
  const shared = (title: string, source = doc) => <NoticeTranslation title={title} document={source} locale="en"><NoticeTitle locale="en" /><NoticeTranslationControl locale="en" /><NoticeBody document={source} locale="en" /></NoticeTranslation>;
  // The translation request is shared per text, so each case that needs its own request uses its own body.
  const failing = { type: "doc" as const, content: [{ type: "paragraph", content: [{ type: "text", text: "실패할 본문" }] }] };
  it("translates only the body, with one request and one toggle, and never the title", async () => {
    const fetcher = vi.fn().mockImplementation(async () => Response.json({ translatedText: "Body en", cached: false }));
    vi.stubGlobal("fetch", fetcher);
    render(shared("제목 원문"));
    expect(await screen.findByText("Body en")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("제목 원문");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetcher.mock.calls[0][1].body).text).toBe("본문 원문");
    expect(screen.getAllByRole("button")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Show original" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("제목 원문");
    expect(screen.getByText("본문 원문")).toBeInTheDocument();
    expect(doc.content[0].content![0].text).toBe("본문 원문");
  });
  it("keeps the original title and body when translation fails", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ error: { code: "TRANSLATION_FAILED" } }, { status: 500 }));
    vi.stubGlobal("fetch", fetcher);
    render(shared("실패 제목", failing));
    // An automatic attempt that fails stays silent: the original is shown and no error appears until the reader presses the button.
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    const translate = await screen.findByRole("button", { name: "Translate" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("실패 제목");
    expect(screen.getByText("실패할 본문")).toBeInTheDocument();
    fireEvent.click(translate);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("실패 제목");
    expect(screen.getByText("실패할 본문")).toBeInTheDocument();
  });
  it("shows a standalone title control after the heading and falls back to the original on failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ translatedText: "Live title" })));
    const { unmount } = render(<TranslatedText as="h1" text="라이브 제목" locale="en" controls="after" />);
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Live title");
    expect(screen.getByRole("heading", { level: 1 }).querySelector("button")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show original" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("라이브 제목");
    unmount();
    const failing = vi.fn().mockRejectedValue(new Error("network"));
    vi.stubGlobal("fetch", failing);
    render(<TranslatedText as="h1" text="실패하는 라이브 제목" locale="en" controls="after" />);
    await waitFor(() => expect(failing).toHaveBeenCalledTimes(1));
    const retry = await screen.findByRole("button", { name: "Translate" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("실패하는 라이브 제목");
    fireEvent.click(retry);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("실패하는 라이브 제목");
  });
});
