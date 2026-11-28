import { afterEach, describe, expect, it } from "vitest";
import { isDemoClientStage } from "./demo-stage";

const saved = { a: process.env.DEMO_CLIENT_STAGE, b: process.env.NEXT_PUBLIC_DEMO_CLIENT_STAGE };
afterEach(() => {
  if (saved.a === undefined) delete process.env.DEMO_CLIENT_STAGE;
  else process.env.DEMO_CLIENT_STAGE = saved.a;
  if (saved.b === undefined) delete process.env.NEXT_PUBLIC_DEMO_CLIENT_STAGE;
  else process.env.NEXT_PUBLIC_DEMO_CLIENT_STAGE = saved.b;
});

describe("isDemoClientStage", () => {
  it("désactivé si aucune variable", () => {
    delete process.env.DEMO_CLIENT_STAGE;
    delete process.env.NEXT_PUBLIC_DEMO_CLIENT_STAGE;
    expect(isDemoClientStage()).toBe(false);
  });
  it.each(["1", "true", " TRUE "])("activé par DEMO_CLIENT_STAGE=%j", (v) => {
    delete process.env.NEXT_PUBLIC_DEMO_CLIENT_STAGE;
    process.env.DEMO_CLIENT_STAGE = v;
    expect(isDemoClientStage()).toBe(true);
  });
  it("activé par NEXT_PUBLIC_DEMO_CLIENT_STAGE=1", () => {
    delete process.env.DEMO_CLIENT_STAGE;
    process.env.NEXT_PUBLIC_DEMO_CLIENT_STAGE = "1";
    expect(isDemoClientStage()).toBe(true);
  });
  it.each(["0", "", "false", "non"])("désactivé par DEMO_CLIENT_STAGE=%j", (v) => {
    delete process.env.NEXT_PUBLIC_DEMO_CLIENT_STAGE;
    process.env.DEMO_CLIENT_STAGE = v;
    expect(isDemoClientStage()).toBe(false);
  });
});
