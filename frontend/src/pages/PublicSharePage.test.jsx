import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { publicApi } from "../api/client";
import { setTokens } from "../api/tokens";
import { goTo } from "../lib/navigation";
import { MESSAGES } from "../lib/shareMessages";
import { authHeader, fakeAdapter } from "../test/fakeAdapter";
import PublicSharePage from "./PublicSharePage.jsx";

vi.mock("../lib/navigation", () => ({ goTo: vi.fn() }));

const INFO = { name: "plans.pdf", size: 2048, password_required: true, expires_at: null };

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/s/tok123"]}>
      <Routes>
        <Route path="/s/:token" element={<PublicSharePage />} />
      </Routes>
    </MemoryRouter>,
  );
}

function useBackend({ info = { data: INFO }, download = { data: { url: "https://signed.example/x" } } } = {}) {
  const backend = fakeAdapter((config) => (config.method === "get" ? info : download));
  publicApi.defaults.adapter = backend.adapter;
  return backend;
}

beforeEach(() => {
  vi.mocked(goTo).mockReset();
});

describe("PublicSharePage", () => {
  it("is honest that not found, expired and revoked look the same", async () => {
    useBackend({ info: { status: 404, data: { detail: "Not found." } } });
    renderPage();
    expect(await screen.findByText(MESSAGES.notFound)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /download/i })).not.toBeInTheDocument();
  });

  it("shows a throttling message on 429", async () => {
    useBackend({ info: { status: 429 } });
    renderPage();
    expect(await screen.findByText(MESSAGES.throttled)).toBeInTheDocument();
  });

  it("asks for the password, reports a wrong one, and sends no auth header", async () => {
    setTokens({ access: "owner-access", refresh: "r" }); // even a logged-in visitor
    const backend = useBackend({ download: { status: 403, data: { detail: "Incorrect password." } } });
    renderPage();

    expect(await screen.findByText("plans.pdf")).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Download" });
    expect(button).toBeDisabled(); // password required

    await userEvent.type(screen.getByLabelText("Password"), "guess");
    await userEvent.click(button);

    expect(await screen.findByText(MESSAGES.wrongPassword)).toBeInTheDocument();
    expect(goTo).not.toHaveBeenCalled();
    expect(JSON.parse(backend.calls[1].data)).toEqual({ password: "guess" });
    expect(backend.calls.map(authHeader)).toEqual([undefined, undefined]);
  });

  it("reports a used-up link on 410", async () => {
    useBackend({ info: { data: { ...INFO, password_required: false } }, download: { status: 410 } });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Download" }));
    expect(await screen.findByText(MESSAGES.limitReached)).toBeInTheDocument();
  });

  it("goes to the signed URL on success", async () => {
    useBackend({ info: { data: { ...INFO, password_required: false } } });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Download" }));
    await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith("https://signed.example/x"));
  });
});
