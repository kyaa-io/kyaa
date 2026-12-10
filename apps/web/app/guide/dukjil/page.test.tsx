import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import DukjilGuidePage from "./page";
import { loadGuideModel } from "@/features/dukjil-guide/server/load-guide-model";

vi.mock("@/features/dukjil-guide/server/load-guide-model", () => ({ loadGuideModel: vi.fn() }));

describe("/guide/dukjil", () => {
  it.each(["ko", "en"])("opens the guide in %s", async locale => {
    const page = await DukjilGuidePage({ searchParams: Promise.resolve({ locale }) });
    expect(loadGuideModel).toHaveBeenCalledWith(locale);
    expect(renderToStaticMarkup(page.props.children).match(/<h1\b/g)).toHaveLength(1);
    expect(page.props.currentPath).toBe("/guide/dukjil");
  });
});
