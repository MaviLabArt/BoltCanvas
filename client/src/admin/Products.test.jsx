import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
  translate: (_it, en) => en ?? _it
}));

vi.mock("../services/api.js", () => ({
  default: { get: mocks.apiGet, put: vi.fn(), post: vi.fn(), delete: vi.fn() },
  absoluteApiUrl: value => value || ""
}));
vi.mock("./i18n.jsx", () => ({
  useAdminI18n: () => ({ t: mocks.translate })
}));
vi.mock("../components/AsyncButton.jsx", () => ({
  default: ({ children, onClick, disabled, ...props }) => (
    <button type="button" onClick={onClick} disabled={disabled} {...props}>
      {children}
    </button>
  )
}));

import Products from "./Products.jsx";

describe("Products reorder status overlay", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    const items = [
      { id: "sold-1", title: "Sold painting", artworkStatus: "sold", imageCount: 0 },
      { id: "available-1", title: "Available painting", artworkStatus: "for_sale", imageCount: 0 }
    ];

    mocks.apiGet.mockImplementation(async path => {
      if (path === "/admin/settings") return { data: {} };
      if (path === "/admin/products?page=1&pageSize=24") {
        return { data: { items, page: 1, totalPages: 1, total: items.length } };
      }
      if (path === "/admin/products?page=1&pageSize=100") {
        return { data: { items, page: 1, totalPages: 1, total: items.length } };
      }
      return { data: {} };
    });
  });

  it("keeps the reorder position badge above the sold-artwork overlay", async () => {
    render(<Products />);

    await waitFor(() => {
      expect(screen.getByText("SOLD")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Reorder" })).toBeEnabled();
    });

    fireEvent.click(screen.getByRole("button", { name: "Reorder" }));

    const badge = await screen.findByText("#1");
    const overlayLabel = await screen.findByText("SOLD");

    expect(badge).toHaveClass("z-10");
    expect(overlayLabel.parentElement).toHaveClass("z-0");
  });
  it("searches all pages through the admin endpoint and clears the filter", async () => {
    const original = mocks.apiGet.getMockImplementation();
    mocks.apiGet.mockImplementation(async path => {
      if (path === "/admin/products?page=1&pageSize=24&search=Hidden%20work") {
        return { data: { items: [{ id: "hidden", title: "Hidden work", hidden: true, imageCount: 0 }],
          page: 1, totalPages: 1, total: 1 } };
      }
      return original(path);
    });
    render(<Products />);
    await screen.findByText("Available painting");
    fireEvent.click(screen.getByRole("button", { name: "Search artworks" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Artwork title" }), { target: { value: "Hidden work" } });
    fireEvent.click(screen.getByRole("button", { name: "Search", exact: true }));
    await screen.findByText("Hidden work");
    expect(screen.getByRole("button", { name: "Reorder" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    await screen.findByText("Available painting");
    expect(screen.getByRole("button", { name: "Reorder" })).toBeEnabled();
  });
  it("omits secondary-language editing and preview controls for English-only shops", async () => {
    const original = mocks.apiGet.getMockImplementation();
    mocks.apiGet.mockImplementation(async path => path === "/admin/settings"
      ? { data: { atelier: { secondary: "" } } } : original(path));
    render(<Products />);
    await screen.findByText("Available painting");
    fireEvent.click(screen.getByRole("button", { name: /Add product/ }));
    expect(screen.getByRole("textbox", { name: "Subtitle", exact: true })).toBeInTheDocument();
    expect(screen.queryByLabelText("Preview language")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Subtitle — Italiano/)).not.toBeInTheDocument();
    const preview = screen.getByLabelText("Artwork preview");
    fireEvent.change(screen.getByRole("textbox", { name: "Subtitle", exact: true }), { target: { value: "Oil on canvas" } });
    expect(preview).toHaveTextContent("Oil on canvas");
  });

  it("previews unsaved bilingual copy with independent fallbacks", async () => {
    const original = mocks.apiGet.getMockImplementation();
    mocks.apiGet.mockImplementation(async path => path === "/admin/settings"
      ? { data: { atelier: { secondary: "it" } } } : original(path));
    render(<Products />);
    await screen.findByText("Available painting");
    fireEvent.click(screen.getByRole("button", { name: /Add product/ }));
    const language = await screen.findByLabelText("Preview language");
    fireEvent.change(screen.getByRole("textbox", { name: "English subtitle" }), { target: { value: "Oil on paper" } });
    fireEvent.change(screen.getByRole("textbox", { name: "English description" }), { target: { value: "English draft" } });
    fireEvent.change(screen.getByLabelText("Subtitle — Italiano (IT)"), { target: { value: "Olio su carta" } });
    fireEvent.change(language, { target: { value: "it" } });
    const preview = screen.getByLabelText("Artwork preview");
    expect(preview).toHaveTextContent("Olio su carta");
    expect(preview).toHaveTextContent("English draft");
    fireEvent.change(screen.getByLabelText("Long description — Italiano (IT)"), { target: { value: "Bozza italiana" } });
    expect(preview).toHaveTextContent("Bozza italiana");
    expect(preview).not.toHaveTextContent("English draft");
    expect(screen.queryByRole("button", { name: "Purchase artwork" })).not.toBeInTheDocument();
  });
  it("keeps shipping collapsed until requested without disturbing draft text", async () => {
    render(<Products />);
    await screen.findByText("Available painting");
    fireEvent.click(screen.getByRole("button", { name: /Add product/ }));
    const summary = screen.getByText("Shipping", { exact: true });
    const details = summary.closest("details");
    expect(details).not.toHaveAttribute("open");
    const description = screen.getByRole("textbox", { name: "English description" });
    fireEvent.change(description, { target: { value: "Draft to preserve" } });
    fireEvent.click(summary);
    expect(details).toHaveAttribute("open");
    expect(screen.getByText(/Shipping prices come from Settings/)).toBeInTheDocument();
    fireEvent.click(summary);
    expect(details).not.toHaveAttribute("open");
    expect(description).toHaveValue("Draft to preserve");
    expect(screen.getByLabelText("Artwork preview")).toHaveTextContent("Draft to preserve");
  });
});
