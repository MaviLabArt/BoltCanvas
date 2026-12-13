import React from "react";
import { render, screen } from "@testing-library/react";
import TipPreview from "./TipPreview.jsx";

describe("Tip preview", () => {
  it("displays the address without any payment destination or QR", () => {
    const { container } = render(<TipPreview address="  demo@example.invalid  " language="it" />);
    expect(screen.getByText("demo@example.invalid")).toBeVisible();
    expect(screen.getByRole("button",{name:"Apri nel wallet"})).toBeDisabled();
    expect(screen.getByRole("button",{name:"Fattura del negozio"})).toBeDisabled();
    expect(container.querySelector("a, svg, img, canvas")).toBeNull();
  });
  it("updates immediately and disappears on clearing the address", () => {
    const { container, rerender } = render(<TipPreview address="a@example.invalid" language="en" />);
    expect(screen.getByRole("button",{name:"Shop invoice"})).toBeDisabled();
    rerender(<TipPreview address=" " language="en" />);
    expect(container).toBeEmptyDOMElement();
  });
});
