// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, expect, it, vi } from "vitest";
import real from "@/server/commerce/__fixtures__/commerce-real-sql.json";
import { creatorCommerceSchema } from "../domain/commerce";
import { CreatorCommerceSeed } from "./use-creator-commerce";

afterEach(cleanup);

// The server seeds the home tab only. Moving between tabs must not rebuild the page under the seed.
it("keeps what is under it mounted when the seed comes and goes", () => {
  const mounted = vi.fn();
  function Page() { useEffect(() => { mounted(); }, []); return <p>page</p>; }
  const seed = creatorCommerceSchema.parse(real.guest);
  const view = render(<CreatorCommerceSeed slug="leeyoonmi" value={seed}><Page /></CreatorCommerceSeed>);
  view.rerender(<CreatorCommerceSeed slug="leeyoonmi" value={undefined}><Page /></CreatorCommerceSeed>);
  view.rerender(<CreatorCommerceSeed slug="leeyoonmi" value={seed}><Page /></CreatorCommerceSeed>);
  expect(mounted).toHaveBeenCalledTimes(1);
});
