// ── ข้อทดสอบ: เครื่องกันงานหนักซ้อนรอบตรวจเต็ม (scripts/heavy-guard.mjs · บอสสั่ง 30 พ.ย. 69) ─────────────────────────────────
//   บอส: "พิสูจน์: จำลองล็อกรอบตรวจ แล้วสั่ง vitest ต้องถูกปฏิเสธ · ไม่มีล็อก = รันได้"
//   ล็อกจำลองอยู่โฟลเดอร์ชั่วคราว (PMS_TESTDB_LOCK) — ไม่แตะล็อกฐานทดสอบจริง · เจ้าของล็อก = โปรเซส node ที่เปิดค้างไว้ในข้อนี้
//   ตรวจ: ① ทุกคำสั่งหนักใน package.json มี pre-script เรียกตัวกัน ② มีล็อกรอบเต็ม + เจ้าของยังทำงาน → npm run test:unit ถูกปฏิเสธ
//     (บอกป้ายรอบ · เซสชัน · vitest ไม่เริ่ม) ③ ตัวรอบเอง (กุญแจล็อกตรง token) → vitest รันได้ ④ ตัวลูกของรอบ (PMS_RUN_ID) ผ่าน
//     ⑤ ล็อกของงานอื่น (ทดสอบบางไฟล์) ผ่าน ⑥ ล็อกค้าง (โปรเซสตายแล้ว) ผ่าน ⑦ ไม่มีล็อก → npm run test:unit รันได้
//   ตกบนโค้ดเดิม: ไม่มี pre-script · npm run test:unit รันทั้งที่มีล็อกรอบเต็ม
// รัน: node tests/tools/heavy-guard.test.mjs
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { envตัวลูกแยกจากรอบ } from "../../scripts/lib/childEnv.mjs";

const ราก = process.cwd();
let ตก = 0;
const ผล = (ถูก, ชื่อ, เพิ่ม = "") => { if (!ถูก) ตก++; console.log(`${ถูก ? "✓" : "✗"} ${ชื่อ}${ถูก ? "" : `\n   ${String(เพิ่ม).slice(-1500)}`}`); };
const ที่ = mkdtempSync(path.join(tmpdir(), "heavy-guard-"));
const ไฟล์ล็อก = path.join(ที่, "testdb.lock");
const envสะอาด = (เพิ่ม = {}) => envตัวลูกแยกจากรอบ(process.env, { PMS_TESTDB_LOCK: ไฟล์ล็อก, ...เพิ่ม });
const วางล็อก = (o) => writeFileSync(ไฟล์ล็อก, JSON.stringify({ token: "zz-token-1", เซสชัน: "zz-เซสชันจำลอง", เริ่ม: new Date().toISOString(), เครื่อง: "zz", ...o }));
const npmหน่วย = (env) => spawnSync("npm", ["run", "test:unit", "--", "tests/unit/gateLockLabel.test.ts"], { cwd: ราก, env, encoding: "utf8", shell: true, timeout: 300_000 });
const ตัวกัน = (env) => spawnSync(process.execPath, ["scripts/heavy-guard.mjs", "ทดสอบ"], { cwd: ราก, env, encoding: "utf8" });
const ถือ = spawn(process.execPath, ["-e", "setTimeout(() => {}, 600000)"], { stdio: "ignore" });

try {
  // ① pre-script ครบ
  const s = JSON.parse(readFileSync(path.join(ราก, "package.json"), "utf8")).scripts ?? {};
  for (const k of ["typecheck", "checks", "test:unit", "build", "test", "test:prodbuild", "gate:fast"])
    ผล(/node scripts\/heavy-guard\.mjs/.test(s[`pre${k}`] ?? ""), `คำสั่งหนัก "${k}" มี pre-script เรียกตัวกัน (pre${k})`, s[`pre${k}`] ?? "ไม่มี");

  // ② มีรอบตรวจเต็มรันอยู่ → npm run test:unit ถูกปฏิเสธ
  วางล็อก({ pid: ถือ.pid, งาน: "รอบตรวจเต็ม (zz12345)" });
  let r = npmหน่วย(envสะอาด());
  const ออก = `${r.stdout}\n${r.stderr}`;
  ผล(r.status !== 0 && /ถูกปฏิเสธ/.test(ออก) && ออก.includes("รอบตรวจเต็ม (zz12345)") && ออก.includes("zz-เซสชันจำลอง") && ออก.includes(`โปรเซส ${ถือ.pid}`),
    "มีรอบตรวจเต็มรันอยู่ → npm run test:unit ถูกปฏิเสธ พร้อมบอกรอบไหน (ป้าย · เซสชัน · โปรเซส)", `${r.status}\n${ออก}`);
  ผล(!/Test Files|RUN\s+v\d/.test(ออก), "ถูกปฏิเสธแล้ว vitest ไม่เริ่มเลย", ออก);

  // ③ ตัวรอบเอง (กุญแจล็อกตรง token) → รันได้จริง
  r = npmหน่วย(envสะอาด({ PMS_TESTDB_LOCK_HELD: "zz-token-1" }));
  ผล(r.status === 0 && /Test Files\s+1 passed/.test(r.stdout), "คำสั่งของรอบเอง (PMS_TESTDB_LOCK_HELD = token) → vitest รันได้ (รอบไม่ปฏิเสธตัวเอง)", `${r.status}\n${r.stdout}${r.stderr}`);
  r = ตัวกัน(envสะอาด({ PMS_TESTDB_LOCK_HELD: "zz-token-อื่น" }));
  ผล(r.status === 1, "กุญแจล็อกไม่ตรง token ของรอบ = ไม่นับว่าอยู่ในรอบ → ปฏิเสธ", `${r.status}\n${r.stderr}`);

  // ④ ตัวลูกของรอบที่ตัดกุญแจล็อกออกแต่ยังมีรหัสรอบ (ข้อ dev-build-separate · build ของรอบ) → ผ่าน
  r = ตัวกัน(envสะอาด({ PMS_RUN_ID: "2026-11-30-zz" }));
  ผล(r.status === 0, "ตัวลูกของรอบ (PMS_RUN_ID) → ผ่าน", `${r.status}\n${r.stderr}`);

  // ⑤ ล็อกของงานอื่นที่ไม่ใช่รอบเต็ม → ผ่าน
  วางล็อก({ pid: ถือ.pid, งาน: "ทดสอบบางไฟล์ (1 ไฟล์ · zz12345)" });
  r = ตัวกัน(envสะอาด());
  ผล(r.status === 0, "ล็อกของงานทดสอบบางไฟล์ (ไม่ใช่รอบเต็ม) → ผ่าน", `${r.status}\n${r.stderr}`);

  // ⑥ ล็อกรอบเต็มค้างของโปรเซสที่ตายแล้ว → ผ่าน
  const ตาย = spawnSync(process.execPath, ["-e", "console.log(process.pid)"], { encoding: "utf8" });
  วางล็อก({ pid: Number(ตาย.stdout.trim()), งาน: "รอบตรวจเต็ม (zz12345)" });
  r = ตัวกัน(envสะอาด());
  ผล(r.status === 0, "ล็อกรอบเต็มค้าง (โปรเซสเจ้าของตายแล้ว) → ผ่าน", `${r.status}\n${r.stderr}`);

  // ⑦ ไม่มีล็อก → npm run test:unit รันได้
  rmSync(ไฟล์ล็อก, { force: true });
  r = npmหน่วย(envสะอาด());
  ผล(r.status === 0 && /Test Files\s+1 passed/.test(r.stdout), "ไม่มีล็อก → npm run test:unit รันได้", `${r.status}\n${r.stdout}${r.stderr}`);
} catch (e) {
  ผล(false, "ข้อทดสอบรันจนจบ", e.stack ?? e);
} finally {
  ถือ.kill();
  rmSync(ที่, { recursive: true, force: true });
}

console.log(ตก ? `\n✗ ตก ${ตก} ข้อ` : "\nALL PASS");
process.exit(ตก ? 1 : 0);
