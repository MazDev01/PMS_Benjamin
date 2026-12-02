// ── ข้อทดสอบ: ตัวตรวจ check-no-real-emails (บอสสั่ง 30 พ.ย. 69 · โฟลเดอร์จำลอง PMS_EMAIL_ROOT) ─────────────────────────────
//   ตก: อีเมลโดเมนนอกรายการ (บริษัทที่ดูเหมือนจริง · gmail · example.co.th · benjamin.com · อีเมลแบบ ${ตัวแปร}@ · ชื่อหน้าภาษาไทย)
//   ผ่าน: *.test · *.example · *.invalid · example.com · benjaminpebsteel.com (+ โดเมนย่อย) · ส่วนผู้ใช้ในลิงก์ · ชื่อแพ็กเกจ/รุ่น
//   ข้อความที่ตัวตรวจพิมพ์ต้องไม่มีอีเมลเต็ม (มีแค่ไฟล์:บรรทัด + โดเมน)
// รัน: node tests/tools/no-real-emails.test.mjs
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let ตก = 0;
const ผล = (ถูก, ชื่อ, เพิ่ม = "") => { if (!ถูก) ตก++; console.log(`${ถูก ? "✓" : "✗"} ${ชื่อ}${ถูก ? "" : `\n   ${String(เพิ่ม).slice(-1500)}`}`); };
const รัน = (ไฟล์) => {
  const ที่ = mkdtempSync(path.join(tmpdir(), "no-real-emails-"));
  try {
    for (const [ชื่อ, เนื้อ] of Object.entries(ไฟล์)) { mkdirSync(path.dirname(path.join(ที่, ชื่อ)), { recursive: true }); writeFileSync(path.join(ที่, ชื่อ), เนื้อ); }
    return spawnSync(process.execPath, ["scripts/check-no-real-emails.mjs"], { env: { ...process.env, PMS_EMAIL_ROOT: ที่ }, encoding: "utf8" });
  } finally { rmSync(ที่, { recursive: true, force: true }); }
};

const ผ่านได้ = [
  'const a = "admin@example.test"; const b = "sales@rayongsteel.example";',
  'placeholder="name@example.com" · x@y.invalid · cnx@dealer.benjaminpebsteel.com · info@benjaminpebsteel.com',
  'const dsn = "https://abc123@o123.ingest.sentry.io/1"; const db = "postgres://user.x@aws-0.pooler.supabase.com:6543/postgres";',
  'import x from "@pms/shared"; "react@18.3.1" · "pnpm@11.15.1" · @media (max-width: 640px) · `${code}@dealer.benjaminpebsteel.com`',
];
for (const [i, บรรทัด] of ผ่านได้.entries()) {
  const r = รัน({ [`ok${i}.ts`]: บรรทัด + "\n" });
  ผล(r.status === 0, `ผ่าน: ${บรรทัด.slice(0, 70)}`, `${r.status}\n${r.stdout}${r.stderr}`);
}

// ตัวอย่างที่ต้องตก ประกอบจากชิ้น (ชื่อหน้า · โดเมน) — ไฟล์นี้เองจึงไม่มีอีเมลต้องห้ามเป็นตัวอักษรติดกัน (ตัวตรวจตรวจไฟล์นี้ด้วย)
const อ = (หน้า, โดเมน) => [หน้า, โดเมน].join("@");
const ต้องตก = {
  "บริษัทที่ดูเหมือนจริง": [`{ email: "${อ("sales", "rayongsteel.co.th")}" }`, "rayongsteel.co.th"],
  "สถาบัน": [`email:"${อ("info", "cmis.ac.th")}"`, "cmis.ac.th"],
  "gmail": [`ตัวอย่าง ${อ("owner", "gmail.com")}`, "gmail.com"],
  "example.co.th (ไม่ได้สงวน)": [`"${อ("zzt-1", "example.co.th")}"`, "example.co.th"],
  "benjamin.com (โดเมนคนอื่น)": [`TEST_ADMIN_EMAIL=${อ("admin", "benjamin.com")}`, "benjamin.com"],
  "อีเมลแบบมีตัวแปร": ["`${dealerCode.toLowerCase()}" + "@dealer.com`", "dealer.com"],
  "ชื่อหน้าภาษาไทย": [`localDealerEmail(CODE, "${อ("เดิม", "x.co")}")`, "x.co"],
  "ตัวพิมพ์ใหญ่": [`"${อ("ADMIN", "BENJAMIN.CO.TH")}"`, "benjamin.co.th"],
};
for (const [ชื่อ, [บรรทัด, โดเมน]] of Object.entries(ต้องตก)) {
  const r = รัน({ "src/a.ts": `// ok\n${บรรทัด}\n` });
  const ออก = `${r.stdout}${r.stderr}`;
  ผล(r.status === 1 && ออก.includes(`src/a.ts:2 · อีเมลโดเมน ${โดเมน}`), `ตก: ${ชื่อ} → บอกไฟล์:บรรทัด + โดเมน`, `${r.status}\n${ออก}`);
  const ชื่อหน้า = บรรทัด.match(/([A-Za-z0-9._%+-]+)@/)?.[1];
  ผล(!ชื่อหน้า || !ออก.includes(`${ชื่อหน้า}@`), `ตก: ${ชื่อ} → ไม่พิมพ์อีเมลเต็ม`, ออก);
}

console.log(ตก ? `\n✗ ตก ${ตก} ข้อ` : "\nALL PASS");
process.exit(ตก ? 1 : 0);
