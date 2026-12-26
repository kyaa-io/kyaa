import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FanNumber } from "./fan-number";

describe("FanNumber fraction unit", () => {
  it("marks a `/9` denominator so the CSS joins it to the number as one `1/9`", () => {
    const { container } = render(<FanNumber value={1} unit="/9" size="lg" locale="ko" />);
    expect(container.firstElementChild).toHaveAttribute("data-unit", "fraction");
    expect(container.textContent).toBe("1/9");
  });

  it("leaves other units (P, 장) on the normal gap", () => {
    const { container } = render(<FanNumber value={1200} unit="P" locale="ko" />);
    expect(container.firstElementChild).not.toHaveAttribute("data-unit");
  });
});
