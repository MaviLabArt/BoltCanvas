import { describe, expect, it } from "vitest";
import { renderMarkdown, stripMarkdown } from "./markdown.js";

describe("renderMarkdown", () => {
  it("renders headings, emphasis, and inline code", () => {
    const html = renderMarkdown("# Title\n\nSome **bold** and _italic_ with `code`.");
    expect(html).toContain("<h3");
    expect(html).toContain("Title");
    expect(html).toContain("<strong>");
    expect(html).toContain("<em>");
    expect(html).toContain("<code>code</code>");
  });

  it("sanitizes dangerous links and URLs", () => {
    const html = renderMarkdown("[bad](javascript:alert(1)) and ![img](data:text/html,<x>)");
    expect(html).not.toContain("<a");
    expect(html).not.toContain("<img");
    expect(html).toContain("bad");
    expect(html).toContain("img");
  });
});

describe("stripMarkdown", () => {
  it("removes tags and collapses whitespace", () => {
    const text = stripMarkdown("## Hello\n\nList:\n- One\n- Two\n\n[Link](https://example.com)");
    expect(text).toBe("Hello List: One Two Link");
  });
});


describe("Markdown URL safety", () => {
  it.each([
    "javascript:alert",
    "JaVaScRiPt:alert",
    "java\tscript:alert",
    "java\nscript:alert",
    "java\u0000script:alert",
    "data:text/html,test",
    "vbscript:alert",
    "file:///etc/passwd",
    "//example.com",
    "\\\\example.com",
    "custom:payload"
  ])("rejects unsafe URL %j", (url) => {
    const html = renderMarkdown("[label](" + url + ")");
    expect(html).not.toContain("<a ");
    expect(html).toContain("label");
  });

  it.each([
    "https://example.com",
    "http://example.com",
    "mailto:artist@example.com",
    "/about",
    "./gallery",
    "#contact"
  ])("preserves safe URL %j", (url) => {
    const html = renderMarkdown("[label](" + url + ")");
    expect(html).toContain('href="' + url + '"');
  });

  it("escapes raw HTML", () => {
    const html = renderMarkdown('<script>alert(1)</script>');
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("renders a horizontal separator", () => {
    expect(renderMarkdown("Before\n\n---\n\nAfter"))
      .toContain("<hr />");
  });

  it("omits separators from plain text excerpts", () => {
    expect(stripMarkdown("Before\n\n---\n\nAfter"))
      .toBe("Before After");
  });
});
