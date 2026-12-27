import { act, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { holdResultEntry, useResultBack } from "./use-result-back";

function Probe({ active, blocked, toSelect }: { active: boolean; blocked: boolean; toSelect: () => void }) {
  useResultBack(active, blocked, toSelect, "runGuard");
  return null;
}
const popped = () => new Promise<void>((done) => addEventListener("popstate", () => done(), { once: true }));
async function back() {
  const seen = popped();
  history.back();
  await act(async () => { await seen; });
}
function stack(guards = 1) {
  history.replaceState({ base: true }, "", location.href);
  for (let i = 0; i < guards; i++) history.pushState({ runGuard: true }, "", location.href);
}
afterEach(() => vi.restoreAllMocks());

it("goes to the choose screen once when the browser's back is pressed on a result (K-7578e3)", async () => {
  stack();
  const toSelect = vi.fn();
  render(<Probe active blocked={false} toSelect={toSelect} />);
  await back();
  expect(toSelect).toHaveBeenCalledTimes(1);
  expect(history.state).toMatchObject({ base: true });
});

it("stays on the result and puts the guard back while the score is being saved", async () => {
  stack();
  const toSelect = vi.fn();
  render(<Probe active blocked toSelect={toSelect} />);
  await back();
  expect(toSelect).not.toHaveBeenCalled();
  expect(history.state).toMatchObject({ runGuard: true });
  await back();
  expect(toSelect).not.toHaveBeenCalled();
});

it("does not listen outside the result, and stops listening when it ends", async () => {
  stack(2);
  const toSelect = vi.fn();
  const view = render(<Probe active={false} blocked={false} toSelect={toSelect} />);
  await back();
  expect(toSelect).not.toHaveBeenCalled();
  view.rerender(<Probe active blocked={false} toSelect={toSelect} />);
  view.rerender(<Probe active={false} blocked={false} toSelect={toSelect} />);
  await back();
  await waitFor(() => expect(toSelect).not.toHaveBeenCalled());
});

function LimitProbe({ active }: { active: boolean }) {
  useResultBack(active, false, () => {}, "sajuLimit");
  return null;
}

it("clears a guard left by holdResultEntry before a reload, so the first back press moves one visible step", async () => {
  history.replaceState({ base: true }, "", location.href);
  holdResultEntry("sajuLimit");
  expect(history.state).toMatchObject({ sajuLimit: location.href });
  const seen = popped();
  render(<LimitProbe active={false} />);
  await act(async () => { await seen; });
  expect(history.state).toMatchObject({ base: true });
  expect(history.state.sajuLimit).toBeUndefined();
});

it("keeps a guard whose address differs (state copied to a later step) and the game guard (true)", async () => {
  const spy = vi.spyOn(history, "back");
  history.replaceState({ sajuLimit: "http://other/address" }, "", location.href);
  const copied = render(<LimitProbe active={false} />);
  copied.unmount();
  stack();
  render(<Probe active={false} blocked={false} toSelect={() => {}} />);
  expect(spy).not.toHaveBeenCalled();
});
