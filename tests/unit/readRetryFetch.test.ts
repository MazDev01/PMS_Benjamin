import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ── ลองซ้ำคำสั่งอ่านเมื่อตัวกลางตัดการเชื่อมต่อ (บอสตัดสิน 3 ธ.ค. 69 · lib/readRetryFetch.ts) ──
//   จำลองตัวกลาง (Kong) ตอบ 502 "An invalid response was received from the upstream server" ครั้งแรก
//   ตกบนโค้ดเดิม: ไม่มี lib/readRetryFetch.ts · asCaller ไม่ลองซ้ำ → คำสั่งอ่านได้ 502 ถึงผู้เรียก
const URL_ = "http://127.0.0.1:55321";
const ตัวกลางตัด = () => new Response(JSON.stringify({ message: "An invalid response was received from the upstream server" }), { status: 502 });
const สำเร็จ = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { "Content-Type": "application/json" } });
const ฐานปฏิเสธอ่านอย่างเดียว = () => new Response(JSON.stringify({ code: "25006", message: "cannot execute INSERT in a read-only transaction" }), { status: 405 });
type เรียก = { url: string; method: string; headers: Headers };

/** fetch ปลอม: คำขอแรกตัวกลางตัด · ต่อไป GET ตอบตาม ผลGET */
function ตัวกลางปลอม(ผลGET: () => Response) {
  const บันทึก: เรียก[] = [];
  const f = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const method = String(init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    บันทึก.push({ url, method, headers: new Headers(init?.headers) });
    return บันทึก.length === 1 ? ตัวกลางตัด() : ผลGET();
  });
  return { f: f as unknown as typeof fetch, บันทึก };
}

describe("ตรรกะ สร้างfetchลองซ้ำอ่าน", () => {
  it("คำสั่ง rpc ที่ฐานยอมรันแบบอ่านอย่างเดียว: ลองซ้ำ 1 ครั้งด้วย GET (อาร์กิวเมนต์เป็น query) → ได้ผลจริง", async () => {
    const { สร้างfetchลองซ้ำอ่าน } = await import("../../packages/shared/lib/readRetryFetch");
    const { f, บันทึก } = ตัวกลางปลอม(() => สำเร็จ(["k1"]));
    const r = await สร้างfetchลองซ้ำอ่าน(f)(`${URL_}/rest/v1/rpc/hq_prospect_import_keys`, {
      method: "POST", body: JSON.stringify({ p_a: 1, p_b: "x" }), headers: { "Content-Type": "application/json", "Content-Profile": "public", Authorization: "Bearer t" } });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(["k1"]);
    expect(บันทึก.map(b => b.method)).toEqual(["POST", "GET"]);
    const u = new URL(บันทึก[1].url);
    expect(u.pathname).toBe("/rest/v1/rpc/hq_prospect_import_keys");
    expect(Object.fromEntries(u.searchParams)).toEqual({ p_a: "1", p_b: "x" });
    expect(บันทึก[1].headers.get("Authorization"), "ยังเป็นตัวผู้ใช้เดิม").toBe("Bearer t");
    expect(บันทึก[1].headers.get("Accept-Profile")).toBe("public");
    expect(บันทึก[1].headers.get("Content-Profile")).toBeNull();
  });

  it("คำสั่งที่เขียนข้อมูลถูกตัดกลางทาง: ไม่ส่ง POST ซ้ำ · GET ถูกฐานปฏิเสธ (อ่านอย่างเดียว) → ผู้เรียกได้ 502 เดิม", async () => {
    const { สร้างfetchลองซ้ำอ่าน } = await import("../../packages/shared/lib/readRetryFetch");
    const { f, บันทึก } = ตัวกลางปลอม(ฐานปฏิเสธอ่านอย่างเดียว);
    const r = await สร้างfetchลองซ้ำอ่าน(f)(`${URL_}/rest/v1/rpc/check_rate_limit`, { method: "POST", body: JSON.stringify({ p_key: "k", p_max: 5, p_window_seconds: 60 }) });
    expect(r.status).toBe(502);
    expect(บันทึก.filter(b => b.method === "POST"), "POST ส่งครั้งเดียว").toHaveLength(1);
  });

  it("ลองซ้ำครั้งเดียว ไม่วน: GET ก็ถูกตัดอีก → คืนผลครั้งที่ 2 ไม่ยิงครั้งที่ 3", async () => {
    const { สร้างfetchลองซ้ำอ่าน } = await import("../../packages/shared/lib/readRetryFetch");
    const { f, บันทึก } = ตัวกลางปลอม(ตัวกลางตัด);
    const r = await สร้างfetchลองซ้ำอ่าน(f)(`${URL_}/rest/v1/rpc/hq_prospect_import_keys`, { method: "POST", body: "{}" });
    expect(r.status).toBe(502);
    expect(บันทึก.map(b => b.method)).toEqual(["POST", "GET"]);
  });

  it("ไม่ลองซ้ำ: เขียนตาราง (POST/PATCH/DELETE) · GET ตาราง · 502 ที่ไม่ใช่ข้อความตัวกลาง · อาร์กิวเมนต์อ็อบเจกต์/อาร์เรย์/null/ข้อความยาว", async () => {
    const { สร้างfetchลองซ้ำอ่าน } = await import("../../packages/shared/lib/readRetryFetch");
    const กรณี: [string, RequestInit, (() => Response)?][] = [
      [`${URL_}/rest/v1/leads`, { method: "POST", body: "{}" }],
      [`${URL_}/rest/v1/leads?id=eq.1`, { method: "PATCH", body: "{}" }],
      [`${URL_}/rest/v1/leads?id=eq.1`, { method: "DELETE" }],
      [`${URL_}/rest/v1/leads?select=id`, { method: "GET" }],
      [`${URL_}/rest/v1/rpc/x`, { method: "POST", body: JSON.stringify({ p: { a: 1 } }) }],
      [`${URL_}/rest/v1/rpc/x`, { method: "POST", body: JSON.stringify({ p: [1, 2] }) }],
      [`${URL_}/rest/v1/rpc/x`, { method: "POST", body: JSON.stringify({ p: null }) }],
      [`${URL_}/rest/v1/rpc/x`, { method: "POST", body: JSON.stringify({ p: "ข้อความยาว".repeat(400) }) }],   // ที่อยู่ยาวเกิน = ไม่ลองซ้ำ
    ];
    for (const [url, init] of กรณี) {
      const { f, บันทึก } = ตัวกลางปลอม(() => สำเร็จ("ไม่ควรถึง"));
      const r = await สร้างfetchลองซ้ำอ่าน(f)(url, init);
      expect(r.status, `${init.method} ${url} ${String(init.body ?? "")}`).toBe(502);
      expect(บันทึก, `${init.method} ${url}`).toHaveLength(1);
    }
    // 502 ของที่อื่น (ไม่ใช่ข้อความตัวกลาง) ไม่ลองซ้ำ
    const อื่น = vi.fn(async () => new Response("bad gateway", { status: 502 })) as unknown as typeof fetch;
    const r = await สร้างfetchลองซ้ำอ่าน(อื่น)(`${URL_}/rest/v1/rpc/x`, { method: "POST", body: "{}" });
    expect(r.status).toBe(502);
    expect(อื่น).toHaveBeenCalledTimes(1);
  });
});

// คำขอจำลอง — asCaller อ่านแค่ cookies.get / headers.get (callerToken · _cookie.ts)
const คำขอ = () => ({ cookies: { get: () => undefined }, headers: new Headers({ Authorization: "Bearer user-token" }) }) as unknown as Parameters<typeof import("../../packages/shared/server/v1/_ctx").asCaller>[0];

describe("เสียบเข้าตัวเชื่อมของหน้า API (asCaller) จริง", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", URL_);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-test");
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it("rpc อ่านผ่าน asCaller: ตัวกลางตัดครั้งแรก → ผู้เรียกได้ข้อมูล ไม่ใช่ 502", async () => {
    const { f, บันทึก } = ตัวกลางปลอม(() => สำเร็จ(["k1", "k2"]));
    vi.stubGlobal("fetch", f);
    const { asCaller } = await import("../../packages/shared/server/v1/_ctx");
    const sb = asCaller(คำขอ())!;
    const { data, error } = await sb.rpc("hq_prospect_import_keys");
    expect(error, "ไม่ใช่ invalid response from upstream").toBeNull();
    expect(data).toEqual(["k1", "k2"]);
    expect(บันทึก.map(b => b.method)).toEqual(["POST", "GET"]);
  });

  it("rpc เขียนผ่าน asCaller: ตัวกลางตัด → ไม่ส่ง POST ซ้ำ · ผู้เรียกได้ error เดิม", async () => {
    const { f, บันทึก } = ตัวกลางปลอม(ฐานปฏิเสธอ่านอย่างเดียว);
    vi.stubGlobal("fetch", f);
    const { asCaller } = await import("../../packages/shared/server/v1/_ctx");
    const sb = asCaller(คำขอ())!;
    const { error } = await sb.rpc("check_rate_limit", { p_key: "k", p_max: 5, p_window_seconds: 60 });
    expect(String(error?.message ?? "")).toMatch(/invalid response was received from the upstream server/i);
    expect(บันทึก.filter(b => b.method === "POST")).toHaveLength(1);
    // แอปรายงานข้อผิดพลาดเดิม (503 "ระบบขัดข้องชั่วคราว") ไม่ใช่ 405/อ่านอย่างเดียว ที่ผู้ใช้งง (คนรวมงานกำหนด 4 ธ.ค. 69)
    const { dbFail } = await import("../../packages/shared/server/v1/_ctx");
    const ตอบ = dbFail("test.write", error!);
    expect(ตอบ.status).toBe(503);
    expect(JSON.stringify(await ตอบ.json())).not.toMatch(/read-only|405|25006/);
  });
});
