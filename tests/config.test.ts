import { describe, expect, test } from "bun:test";
import { DEFAULTS, loadConfig } from "../config";

describe("loadConfig", () => {
  test("uses defaults when env is empty", () => {
    expect(loadConfig({})).toEqual({
      f1gstatsDb: "../F1GStats/f1gstats.sqlite",
      f1gstatsSessionsDb: "../F1GStats/f1gstats-sessions.sqlite",
      ttfDb: "./to-the-flag.sqlite",
      port: 3100,
      host: "127.0.0.1",
      writeToken: "",
      allowedHosts: [],
    });
  });

  test("defaults match the documented values", () => {
    expect(DEFAULTS.port).toBe(3100);
    expect(DEFAULTS.host).toBe("127.0.0.1");
    expect(DEFAULTS.ttfDb).toBe("./to-the-flag.sqlite");
    expect(DEFAULTS.f1gstatsSessionsDb).toBe("../F1GStats/f1gstats-sessions.sqlite");
    expect(DEFAULTS.writeToken).toBe("");
  });

  test("env overrides defaults", () => {
    const cfg = loadConfig({
      F1GSTATS_DB: "D:/data/f1.sqlite",
      F1GSTATS_SESSIONS_DB: "D:/data/f1-sessions.sqlite",
      TTF_DB: "D:/data/ttf.sqlite",
      PORT: "4000",
      HOST: "0.0.0.0",
      TTF_WRITE_TOKEN: "secret1234567890",
    });
    expect(cfg).toEqual({
      f1gstatsDb: "D:/data/f1.sqlite",
      f1gstatsSessionsDb: "D:/data/f1-sessions.sqlite",
      ttfDb: "D:/data/ttf.sqlite",
      port: 4000,
      host: "0.0.0.0",
      writeToken: "secret1234567890",
      allowedHosts: [],
    });
  });

  test("blank values fall back to defaults", () => {
    const cfg = loadConfig({ F1GSTATS_DB: "  ", F1GSTATS_SESSIONS_DB: " ", PORT: "", HOST: "", TTF_WRITE_TOKEN: "   " });
    expect(cfg.f1gstatsDb).toBe(DEFAULTS.f1gstatsDb);
    expect(cfg.f1gstatsSessionsDb).toBe(DEFAULTS.f1gstatsSessionsDb);
    expect(cfg.port).toBe(DEFAULTS.port);
    expect(cfg.host).toBe(DEFAULTS.host);
    expect(cfg.writeToken).toBe(DEFAULTS.writeToken);
    expect(cfg.allowedHosts).toEqual([]);
  });

  test("TTF_ALLOWED_HOSTS is split, trimmed and lower-cased; empty entries are dropped", () => {
    expect(loadConfig({ TTF_ALLOWED_HOSTS: " MyPC.local, laptop ,,  " }).allowedHosts).toEqual(["mypc.local", "laptop"]);
    expect(loadConfig({ TTF_ALLOWED_HOSTS: "" }).allowedHosts).toEqual([]);
  });

  test("an invalid TTF_ALLOWED_HOSTS entry does not throw here: it is refused at start", () => {
    expect(loadConfig({ TTF_ALLOWED_HOSTS: "http://x.local" }).allowedHosts).toEqual(["http://x.local"]);
  });

  test("invalid PORT throws RangeError", () => {
    expect(() => loadConfig({ PORT: "abc" })).toThrow(RangeError);
    expect(() => loadConfig({ PORT: "0" })).toThrow(RangeError);
    expect(() => loadConfig({ PORT: "70000" })).toThrow(RangeError);
    expect(() => loadConfig({ PORT: "31.5" })).toThrow(RangeError);
  });
});
