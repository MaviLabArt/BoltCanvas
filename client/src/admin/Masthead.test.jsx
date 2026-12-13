import React, { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import Masthead from "./Masthead.jsx";

function Draft() {
  const [settings, setSettings] = useState({});
  return <Masthead settings={settings} update={(key, value) =>
    setSettings(prev => ({ ...prev, [key]: value }))} />;
}

describe("Masthead", () => {
  it("edits languages independently and restores the public fallback on clear", () => {
    render(<Draft />);
    const type = value => fireEvent.change(screen.getByRole("textbox"), { target: { value } });
    type("Il mio atelier");
    fireEvent.click(screen.getByText("EN"));
    expect(screen.getByText("Art that holds")).toBeInTheDocument();
    type("My studio");
    fireEvent.click(screen.getByText("IT"));
    expect(screen.getByRole("textbox")).toHaveValue("Il mio atelier");
    type("");
    expect(screen.getByText("L’arte che custodisce")).toBeInTheDocument();
    fireEvent.click(screen.getByText("EN"));
    expect(screen.getByText("My studio")).toBeInTheDocument();
  });

  it("shares link destinations without navigating", () => {
    render(<Draft />);
    fireEvent.click(screen.getByText("Esplora i dipinti"));
    fireEvent.change(screen.getByLabelText(/Destinazione/), { target: { value: "/art" } });
    fireEvent.click(screen.getByText("EN"));
    expect(screen.getByLabelText(/Destinazione/)).toHaveValue("/art");
    expect(screen.queryByRole("link")).toBeNull();
  });
});
