import { describe, expect, it } from "vitest";
import { checkSvgLogo } from "./svg-logo";

const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="300" height="80">${body}</svg>`;

describe("logo SVG : contrôle avant conversion", () => {
  it("accepte un logo ordinaire (couleurs, dégradé, texte, références internes)", () => {
    const logo = svg(
      `<defs><linearGradient id="g"><stop offset="0" stop-color="#f00"/></linearGradient></defs><rect width="300" height="80" fill="url(#g)"/><text x="10" y="50">Droguerie</text><use href="#g"/><image href="data:image/png;base64,AAAA"/>`,
    );
    expect(checkSvgLogo(`<?xml version="1.0"?>\n${logo}`)).toEqual({ ok: true });
  });
  it.each([
    ["script", svg(`<script>alert(1)</script>`)],
    ["gestionnaire d'événement", svg(`<rect onload="alert(1)"/>`)],
    ["entité externe (XXE)", `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]>${svg("<text>&x;</text>")}`],
    ["image externe", svg(`<image href="https://exemple.test/a.png"/>`)],
    ["fichier local", svg(`<image xlink:href="file:///etc/passwd"/>`)],
    ["url() externe", svg(`<rect style="fill:url(http://exemple.test/x)"/>`)],
    ["@import", svg(`<style>@import "http://exemple.test/a.css";</style>`)],
    ["foreignObject", svg(`<foreignObject><div/></foreignObject>`)],
  ])("refuse : %s", (_, text) => {
    expect(checkSvgLogo(text).ok).toBe(false);
  });
  it("refuse ce qui n'est pas un SVG", () => {
    expect(checkSvgLogo("bonjour")).toEqual({ ok: false, error: expect.stringContaining("SVG") });
  });
});
