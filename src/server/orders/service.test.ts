// Commande directe : le serveur revérifie la taille choisie (jamais le prix envoyé par le navigateur).
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  product: null as null | Record<string, unknown>,
  created: [] as Record<string, unknown>[],
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    product: { findFirst: async () => db.product },
    order: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        db.created.push(data);
        return { number: 41 + db.created.length };
      },
    },
  },
}));

import { createOrder } from "./service";

const customer = { customerName: "Client", city: "Rabat", address: "1 rue", phone: "+212600000000" };
const sized = (variants: { id: string; label: string; price: number | null; inStock: boolean }[]) => ({
  id: "p1", name: "Vis", slug: "vis", reference: null, price: 10, showPrice: true, variantLabel: null, variants,
});

beforeEach(() => {
  db.product = null;
  db.created = [];
});

describe("commande directe : taille revérifiée par le serveur", () => {
  it("produit vendu par taille SANS taille choisie (onglet ancien, requête forgée) : refusée", async () => {
    db.product = sized([{ id: "v1", label: "4×40", price: 5, inStock: true }]);
    expect(await createOrder("vis", customer, null)).toEqual({ ok: false, reason: "variant" });
    expect(db.created).toHaveLength(0);
  });

  it("taille épuisée ou inconnue : refusée", async () => {
    db.product = sized([{ id: "v1", label: "4×40", price: 5, inStock: false }]);
    expect(await createOrder("vis", customer, "v1")).toEqual({ ok: false, reason: "variant" });
    expect(await createOrder("vis", customer, "autre")).toEqual({ ok: false, reason: "variant" });
    expect(db.created).toHaveLength(0);
  });

  it("taille disponible : nom avec la taille, prix de la taille", async () => {
    db.product = sized([{ id: "v1", label: "4×40", price: 5, inStock: true }]);
    expect(await createOrder("vis", customer, "v1")).toEqual({ ok: true, number: 42 });
    expect(db.created[0]).toMatchObject({ productName: "Vis — Taille : 4×40", unitPrice: 5 });
  });

  it("produit sans taille : commande normale ; produit plus commandable : refusée", async () => {
    db.product = sized([]);
    expect(await createOrder("vis", customer, null)).toMatchObject({ ok: true });
    db.product = null;
    expect(await createOrder("vis", customer, null)).toEqual({ ok: false, reason: "unavailable" });
  });
});
