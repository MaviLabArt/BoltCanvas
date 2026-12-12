import React from "react";
import { MemoryRouter } from "react-router-dom";
import { render, screen } from "@testing-library/react";
import { act } from "react";
import userEvent from "@testing-library/user-event";
import Cart from "../Cart.jsx";
import { StorefrontLanguageProvider } from "../../store/storefrontLanguage.jsx";

const removeMock = vi.fn();

vi.mock("../../store/cart.jsx", () => ({
  useCart: () => ({
    items: [
      {
        product: {
          id: "p1",
          title: "Test Product",
          priceSats: 1234,
          images: ["data:image/png;base64,iVBORw0KGgo="]
        },
        qty: 1
      }
    ],
    remove: removeMock,
    subtotal: () => 1234
  })
}));

describe("Cart page", () => {
  beforeEach(() => {
    localStorage.removeItem("ls-storefront-language");
    removeMock.mockClear();
  });

  afterEach(() => {
    localStorage.removeItem("ls-storefront-language");
    document.documentElement.lang = "en";
  });
  it("renders items and removes on click", async () => {
    await act(async () => {
      render(
        <MemoryRouter>
          <StorefrontLanguageProvider>
            <Cart />
          </StorefrontLanguageProvider>
        </MemoryRouter>
      );
    });

    expect(screen.getByText("Test Product")).toBeInTheDocument();
    const prices = screen.getAllByText(/1,234/);
    expect(prices.length).toBeGreaterThan(0);

    await act(async () => {
      await userEvent.click(screen.getByText("Remove"));
    });
    expect(removeMock).toHaveBeenCalledWith("p1");
  });

  it("renders the Italian cart and removes an item", async () => {
    localStorage.setItem("ls-storefront-language", "it");

    render(
      <MemoryRouter>
        <StorefrontLanguageProvider>
          <Cart />
        </StorefrontLanguageProvider>
      </MemoryRouter>
    );

    expect(screen.getByText("Il tuo carrello")).toBeInTheDocument();
    expect(screen.getByText("Test Product")).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Rimuovi" })
    );

    expect(removeMock).toHaveBeenCalledWith("p1");
  });
});
