// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SetupWizardForm } from "../components/setup-wizard-form";

const replace = vi.fn();
const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh })
}));

const error = vi.fn();
vi.mock("@/components/ui/toast-provider", () => ({
  useToast: () => ({ error })
}));

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  fetchMock.mockReset();
});

describe("SetupWizardForm", () => {
  it("renders the username counter at the maximum and decrements as the user types", () => {
    const { getByLabelText } = render(<SetupWizardForm />);
    const username = getByLabelText("Username");

    expect(screen.getByText("100 characters remaining")).toBeTruthy();

    fireEvent.input(username, { target: { value: "melodarr-admin" } });
    expect(screen.getByText("86 characters remaining")).toBeTruthy();
  });

  it("highlights the counter in danger when the limit is reached", () => {
    const { getByLabelText } = render(<SetupWizardForm />);
    const username = getByLabelText("Username");

    fireEvent.input(username, { target: { value: "a".repeat(100) } });

    const counter = screen.getByText("0 characters remaining");
    expect(counter.classList.contains("text-danger")).toBe(true);
  });

  it("shows a field-level error on the confirm input when passwords do not match", () => {
    const { getByLabelText, getByRole } = render(<SetupWizardForm />);
    const password = getByLabelText("Password", { exact: true });
    const confirm = getByLabelText("Confirm Password");
    const form = getByRole("button", { name: "Create Administrator" }).closest("form");

    fireEvent.input(password, { target: { value: "correct-password" } });
    fireEvent.input(confirm, { target: { value: "different-password" } });
    fireEvent.submit(form!);

    expect(screen.getByText("Passwords do not match.")).toBeTruthy();
    expect(confirm.getAttribute("aria-invalid")).toBe("true");
    expect(error).toHaveBeenCalledWith("Passwords do not match.", "Setup");
  });

  it("clears the field-level error when the confirmation is retyped to match", () => {
    const { getByLabelText, getByRole } = render(<SetupWizardForm />);
    const password = getByLabelText("Password", { exact: true });
    const confirm = getByLabelText("Confirm Password");
    const form = getByRole("button", { name: "Create Administrator" }).closest("form");

    fireEvent.input(password, { target: { value: "correct-password" } });
    fireEvent.input(confirm, { target: { value: "different-password" } });
    fireEvent.submit(form!);
    expect(screen.getByText("Passwords do not match.")).toBeTruthy();

    fireEvent.input(confirm, { target: { value: "correct-password" } });
    expect(screen.queryByText("Passwords do not match.")).toBeNull();
    expect(confirm.getAttribute("aria-invalid")).toBe("false");
  });

  it("submits without a field error when passwords match", () => {
    const { getByLabelText, getByRole } = render(<SetupWizardForm />);
    const username = getByLabelText("Username");
    const password = getByLabelText("Password", { exact: true });
    const confirm = getByLabelText("Confirm Password");
    const form = getByRole("button", { name: "Create Administrator" }).closest("form");

    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) });

    fireEvent.input(username, { target: { value: "admin" } });
    fireEvent.input(password, { target: { value: "correct-password" } });
    fireEvent.input(confirm, { target: { value: "correct-password" } });
    fireEvent.submit(form!);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Passwords do not match.")).toBeNull();
    expect(error).not.toHaveBeenCalled();
  });
});
