// ── ข้อทดสอบ: ตัวล้างฐานเริ่มตัวกลาง (Kong) ของฐานทดสอบใหม่หลังล้างทุกครั้ง (บอสตัดสิน 3 ธ.ค. 69 · scripts/lib/testDbGateway.mjs) ──
//   เหตุ: ล้างฐานแล้ว IP ของ auth สลับ Kong จำ IP เดิม → สร้างบัญชีทดสอบได้ {} (3 ธ.ค. 69 · .local/handoff/ab-503-20261203/ip-shuffle.jsonl)
//   1) เริ่มใหม่ได้เฉพาะ supabase_kong_pms-dbcheck · ฐาน dev (pms-dev) / ชื่ออื่น = โยน และไม่เรียก docker
//   2) ถามสุขภาพ auth ผ่านตัวกลางซ้ำจนได้ 200 · มีเพดาน (ไม่วนไม่รู้จบ) · ได้ 200 ครั้งแรก = ไม่หน่วงเลย (ไม่รอคงที่)
//   3) reset-test-db.mjs เรียกขั้นนี้หลังล้างฐาน (①) ก่อนสร้างบัญชี (③) และเฉพาะฐานที่มีตัวกัน (ฐานทดสอบ)
//   ตกบนโค้ดเดิม: ไม่มี scripts/lib/testDbGateway.mjs · reset-test-db ไม่มีขั้น ①ข
// รัน: node tests/tools/testdb-gateway.test.mjs (ไม่แตะฐาน · ไม่แตะ docker)
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const ราก = process.cwd();
let ตก = 0;
const ผล = (ถูก, ชื่อ, เพิ่ม = "") => { if (!ถูก) ตก++; console.log(`${ถูก ? "✓" : "✗"} ${ชื่อ}${ถูก || !เพิ่ม ? "" : ` — ${เพิ่ม}`}`); };
const ไฟล์ = join(ราก, "scripts/lib/testDbGateway.mjs");
ผล(existsSync(ไฟล์), "มี scripts/lib/testDbGateway.mjs");
if (!existsSync(ไฟล์)) { console.log(`\n✗ ตก ${ตก} ข้อ`); process.exit(1); }   // ไม่ใช่การข้าม: ไม่มีตัวช่วย = ตก
const m = await import(pathToFileURL(ไฟล์).href);
const โยน = (fn) => { try { fn(); return ""; } catch (e) { return String(e.message); } };

// 1) เฉพาะฐานทดสอบ
ผล(m.ตัวกลางของ("pms-dbcheck") === "supabase_kong_pms-dbcheck", "ฐานทดสอบ → supabase_kong_pms-dbcheck");
for (const p of ["pms-dev", "Benjamin-HQ-main", "pms-blank", "", undefined])
  ผล(/เฉพาะฐานทดสอบ/.test(โยน(() => m.ตัวกลางของ(p))), `ไม่ใช่ฐานทดสอบ "${p}" = โยน`);
const เรียก = [];
const exec = (cmd, args) => { เรียก.push([cmd, ...args].join(" ")); return ""; };
ผล(m.เริ่มตัวกลางใหม่("pms-dbcheck", { exec }) === "supabase_kong_pms-dbcheck" && เรียก.join("|") === "docker restart supabase_kong_pms-dbcheck",
  "เริ่มใหม่ = docker restart supabase_kong_pms-dbcheck ครั้งเดียว", เรียก.join("|"));
เรียก.length = 0;
ผล(/เฉพาะฐานทดสอบ/.test(โยน(() => m.เริ่มตัวกลางใหม่("pms-dev", { exec }))) && เรียก.length === 0, "ฐาน dev = โยน · ไม่เรียก docker เลย", เรียก.join("|"));

// 2) ถามซ้ำมีเพดาน · ไม่รอคงที่
const ตอบ = (...สถานะ) => { let i = 0; return async () => { const s = สถานะ[Math.min(i++, สถานะ.length - 1)]; if (s instanceof Error) throw s; return { status: s }; }; };
let หน่วง = 0;
const นับหน่วง = async () => { หน่วง++; };
let r = await m.รอตัวกลางถึงตัวยืนยันตัวตน({ api: "http://127.0.0.1:1", anon: "a", fetchFn: ตอบ(200), หน่วง: นับหน่วง });
ผล(r.ok && r.ครั้ง === 1 && หน่วง === 0, "ได้ 200 ครั้งแรก = พร้อมทันที ไม่หน่วงเลย", JSON.stringify(r) + ` หน่วง ${หน่วง}`);
หน่วง = 0;
r = await m.รอตัวกลางถึงตัวยืนยันตัวตน({ api: "http://127.0.0.1:1", anon: "a", fetchFn: ตอบ(502, new Error("ECONNREFUSED"), 200), หน่วง: นับหน่วง });
ผล(r.ok && r.ครั้ง === 3 && หน่วง === 2, "502 → ต่อไม่ติด → 200 = พร้อมที่ครั้งที่ 3", JSON.stringify(r) + ` หน่วง ${หน่วง}`);
หน่วง = 0;
r = await m.รอตัวกลางถึงตัวยืนยันตัวตน({ api: "http://127.0.0.1:1", anon: "a", fetchFn: ตอบ(502), หน่วง: นับหน่วง, ครั้งสูงสุด: 5 });
ผล(!r.ok && r.ครั้ง === 5 && หน่วง === 4 && r.สุดท้าย === "502", "502 ตลอด = หยุดที่เพดาน 5 ครั้ง (ไม่วนไม่รู้จบ) · บอกสถานะสุดท้าย", JSON.stringify(r));

// 3) ลำดับใน reset-test-db.mjs
const ตัวล้าง = readFileSync(join(ราก, "scripts/reset-test-db.mjs"), "utf8");
const ที่ล้าง = ตัวล้าง.indexOf('"db", "reset"'), ที่เริ่มใหม่ = ตัวล้าง.indexOf("เริ่มตัวกลางใหม่(projectId)"), ที่รอ = ตัวล้าง.indexOf("รอตัวกลางถึงตัวยืนยันตัวตน({"),
  ที่บัญชี = ตัวล้าง.indexOf("auth.admin.createUser");
ผล(ที่ล้าง > 0 && ที่เริ่มใหม่ > ที่ล้าง && ที่รอ > ที่เริ่มใหม่ && ที่บัญชี > ที่รอ, "reset-test-db: ล้าง → เริ่มตัวกลางใหม่ → รอ auth → สร้างบัญชี",
  `ล้าง ${ที่ล้าง} · เริ่มใหม่ ${ที่เริ่มใหม่} · รอ ${ที่รอ} · บัญชี ${ที่บัญชี}`);
const ก่อนเริ่มใหม่ = ตัวล้าง.slice(Math.max(0, ที่เริ่มใหม่ - 300), ที่เริ่มใหม่);
ผล(/if \(ฐานมีตัวกัน\(\)\)/.test(ก่อนเริ่มใหม่), "เริ่มตัวกลางใหม่เฉพาะฐานที่มีตัวกัน (ฐานทดสอบ)");
ผล(/process\.exit\(1\)/.test(ตัวล้าง.slice(ที่รอ, ที่รอ + 400)), "auth ไม่ตอบถึงเพดาน = ตัวล้างตก (ไม่บอกพร้อม)");

console.log(ตก ? `\n✗ ตก ${ตก} ข้อ` : "\nALL PASS");
process.exit(ตก ? 1 : 0);
