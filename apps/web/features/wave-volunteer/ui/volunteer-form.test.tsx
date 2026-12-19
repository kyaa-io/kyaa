import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { volunteerCopy } from "../copy";
import { VolunteerForm, validateVolunteerForm } from "./volunteer-form";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const ko = volunteerCopy.ko;
const data = (values: Record<string, string>) => { const form = new FormData(); for (const [key, value] of Object.entries(values)) form.set(key, value); return form; };
const valid = { name: "시험 이름", phone: "010-1234-5678", email: "test@example.com", affiliation: "시험 소속", sponsorIntent: "no", consent: "on" };

describe("volunteer form validation", () => {
  it("passes a complete form", () => expect(validateVolunteerForm(data(valid), ko)).toEqual({}));
  it("requires every field and one sponsor answer", () => {
    expect(validateVolunteerForm(data({}), ko)).toEqual({ name: ko.required, phone: ko.required, email: ko.required, affiliation: ko.required, sponsorIntent: ko.choose, consent: ko.consentError });
  });
  it.each([["010-12ab-5678"], ["12345"]])("rejects phone %s", phone => expect(validateVolunteerForm(data({ ...valid, phone }), ko).phone).toBe(ko.phoneError));
  it("accepts an international number with a plus sign", () => expect(validateVolunteerForm(data({ ...valid, phone: "+1 415 555 0132" }), ko).phone).toBeUndefined());
  it("needs an amount only when the answer is yes", () => {
    expect(validateVolunteerForm(data({ ...valid, sponsorIntent: "yes" }), ko).sponsorAmount).toBe(ko.required);
    expect(validateVolunteerForm(data({ ...valid, sponsorIntent: "yes", sponsorAmount: "0" }), ko).sponsorAmount).toBe(ko.amountError);
    expect(validateVolunteerForm(data({ ...valid, sponsorIntent: "yes", sponsorAmount: "50,000" }), ko)).toEqual({});
    expect(validateVolunteerForm(data({ ...valid, sponsorIntent: "no", sponsorAmount: "" }), ko)).toEqual({});
  });
  it("rejects a bad email", () => expect(validateVolunteerForm(data({ ...valid, email: "a@b" }), ko).email).toBe(ko.emailError));
});

describe("volunteer form", () => {
  it.each([["soon", ko.soon], ["closed", ko.closed]] as const)("shows %s without inputs", (state, text) => {
    render(<VolunteerForm locale="ko" state={state} />);
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
  it("shows field errors and does not send an incomplete form", () => {
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    render(<VolunteerForm locale="en" state="open" />);
    fireEvent.click(screen.getByRole("button", { name: volunteerCopy.en.submit }));
    expect(screen.getAllByText(volunteerCopy.en.required)).toHaveLength(4);
    expect(screen.getByText(volunteerCopy.en.choose)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("sends the application once and shows the received state", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "accepted" }), { status: 202 })); vi.stubGlobal("fetch", fetchMock);
    render(<VolunteerForm locale="ko" state="open" />);
    fireEvent.change(screen.getByLabelText(ko.name), { target: { value: valid.name } });
    fireEvent.change(screen.getByLabelText(ko.phone), { target: { value: valid.phone } });
    fireEvent.change(screen.getByLabelText(ko.email), { target: { value: valid.email } });
    fireEvent.change(screen.getByLabelText(ko.affiliation), { target: { value: valid.affiliation } });
    fireEvent.click(screen.getByLabelText(ko.yes));
    fireEvent.change(screen.getByLabelText(ko.sponsorAmount), { target: { value: "50000" } });
    expect((screen.getByLabelText(ko.sponsorAmount) as HTMLInputElement).value).toBe("50,000");
    fireEvent.click(screen.getByLabelText(ko.consent));
    fireEvent.click(screen.getByRole("button", { name: ko.submit }));
    await waitFor(() => expect(screen.getByText(ko.success)).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/kyaa-wave/volunteer");
    expect(JSON.parse(init.body)).toMatchObject({ locale: "ko", name: valid.name, phone: valid.phone, email: valid.email, affiliation: valid.affiliation, sponsorIntent: true, sponsorAmount: 50000, consent: true });
  });
  it("sends no amount when the answer is no", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "accepted" }), { status: 202 })); vi.stubGlobal("fetch", fetchMock);
    render(<VolunteerForm locale="ko" state="open" />);
    fireEvent.change(screen.getByLabelText(ko.name), { target: { value: valid.name } });
    fireEvent.change(screen.getByLabelText(ko.phone), { target: { value: valid.phone } });
    fireEvent.change(screen.getByLabelText(ko.email), { target: { value: valid.email } });
    fireEvent.change(screen.getByLabelText(ko.affiliation), { target: { value: valid.affiliation } });
    fireEvent.click(screen.getByLabelText(ko.yes));
    fireEvent.change(screen.getByLabelText(ko.sponsorAmount), { target: { value: "50000" } });
    fireEvent.click(screen.getByLabelText(ko.no));
    fireEvent.click(screen.getByLabelText(ko.consent));
    fireEvent.click(screen.getByRole("button", { name: ko.submit }));
    await waitFor(() => expect(screen.getByText(ko.success)).toBeTruthy());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ sponsorIntent: false, sponsorAmount: null });
  });
  it("shows the amount box only after yes, and drops what was typed when the answer turns back to no", () => {
    render(<VolunteerForm locale="ko" state="open" />);
    expect(screen.queryByLabelText(ko.sponsorAmount)).toBeNull();
    fireEvent.click(screen.getByLabelText(ko.no));
    expect(screen.queryByLabelText(ko.sponsorAmount)).toBeNull();
    fireEvent.click(screen.getByLabelText(ko.yes));
    fireEvent.change(screen.getByLabelText(ko.sponsorAmount), { target: { value: "1200" } });
    fireEvent.click(screen.getByLabelText(ko.no));
    expect(screen.queryByLabelText(ko.sponsorAmount)).toBeNull();
    fireEvent.click(screen.getByLabelText(ko.yes));
    expect((screen.getByLabelText(ko.sponsorAmount) as HTMLInputElement).value).toBe("");
  });
  it("says applications open soon when the server has no table yet", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: "VOLUNTEER_NOT_OPEN" } }), { status: 503 })));
    render(<VolunteerForm locale="en" state="open" />);
    const en = volunteerCopy.en;
    fireEvent.change(screen.getByLabelText(en.name), { target: { value: "Test" } });
    fireEvent.change(screen.getByLabelText(en.phone), { target: { value: "010-1234-5678" } });
    fireEvent.change(screen.getByLabelText(en.email), { target: { value: "t@example.com" } });
    fireEvent.change(screen.getByLabelText(en.affiliation), { target: { value: "Org" } });
    fireEvent.click(screen.getByLabelText(en.no));
    fireEvent.click(screen.getByLabelText(en.consent));
    fireEvent.click(screen.getByRole("button", { name: en.submit }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(en.soon));
  });
});
