import { describe, expect, it } from "vitest";
import { downloadImage, isPublicAddress } from "./remote-image";

describe("isPublicAddress", () => {
  it.each(["8.8.8.8", "151.101.1.69", "2606:4700:4700::1111", "::ffff:8.8.8.8"])("accepte %s", (ip) => {
    expect(isPublicAddress(ip)).toBe(true);
  });

  it.each([
    "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.14", "169.254.169.254", "100.64.0.1", "0.0.0.0",
    "224.0.0.1", "::1", "::", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "localhost", "pas-une-ip",
  ])("refuse %s", (ip) => {
    expect(isPublicAddress(ip)).toBe(false);
  });
});

describe("downloadImage", () => {
  it.each([
    ["ftp://example.com/a.png", "http"],
    ["file:///etc/passwd", "http"],
    ["pas une adresse", "invalide"],
    ["https://user:pass@example.com/a.png", "identifiants"],
    ["https://example.com:8443/a.png", "port"],
    ["http://127.0.0.1/a.png", "réseau privé"],
    ["http://[::1]/a.png", "réseau privé"],
    ["http://169.254.169.254/latest/meta-data", "réseau privé"],
  ])("refuse %s", async (url, message) => {
    const result = await downloadImage(url);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain(message);
  });

  it("refuse un nom de domaine qui pointe vers la machine elle-même (localhost)", async () => {
    // L'adresse passe les vérifications de forme : c'est la résolution DNS (safeLookup) qui bloque.
    const result = await downloadImage("http://localhost/a.png");
    expect(result).toEqual({ ok: false, error: "Adresse refusée : elle pointe vers un réseau privé, pas vers Internet." });
  });

  it("accepte une image collée en data: URL", async () => {
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
    const result = await downloadImage(`data:image/png;base64,${png.toString("base64")}`);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.file.size).toBe(png.length);
  });

  it("refuse une data: URL qui n'est pas une image", async () => {
    const result = await downloadImage("data:text/html;base64,PHNjcmlwdD4=");
    expect(result.ok).toBe(false);
  });
});
