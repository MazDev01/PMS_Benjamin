// ── ตัวตรวจ: อีเมลในไฟล์ที่ git เก็บต้องเป็นโดเมนในรายการอนุญาตเท่านั้น (บอสสั่ง 30 พ.ย. 69) ─────────────────────────────────
// ที่มา: ข้อมูลตัวอย่าง/ข้อทดสอบใช้อีเมลโดเมนที่ดูเหมือนบริษัทจริง (rayongsteel.co.th · cmsteelbuild.co.th · cmis.ac.th · benjamin.com …)
//   บางโดเมนมีอยู่จริงและรับอีเมลได้ · ฐาน dev มีจดหมายค้างส่งถึงโดเมนเหล่านี้ 83 ฉบับ — ถ้า SMTP ถูกตั้งเป็นเครื่องส่งจริง = ออกไปถึงคนจริง
//   เปลี่ยนเป็นโดเมนสงวนทั้งหมดแล้ว (30 พ.ย. 69) · ตัวตรวจนี้กันไม่ให้กลับมา
// รายการอนุญาต (คนรวมงานตัดสิน 30 พ.ย. 69): โดเมนสงวนไว้เป็นตัวอย่างจริง *.test · *.example · *.invalid · example.com/.net/.org
//   + โดเมนบริษัทเรา benjaminpebsteel.com และโดเมนย่อย · example.co.th / benjamin.com / benjamin.co.th ไม่อนุญาต (ไม่ได้สงวน · benjamin.co.th รอบอสยืนยัน)
// ไม่นับ: ส่วนผู้ใช้ในลิงก์ (scheme://user@host เช่น Sentry DSN · pooler) · ชื่อแพ็กเกจ (@scope/name · pkg@1.2.3 — ไม่มีโดเมน)
// ข้อยกเว้น: เจาะจงไฟล์ + บรรทัด + เหตุผล เท่านั้น · บรรทัดที่ยกเว้นไว้แต่ไม่มีอะไรให้ยกเว้นแล้ว = ตก (กันรายการค้าง/บรรทัดเลื่อน)
//   ใบปรับฐานที่ลงแล้วยกเว้นเป็นรายไฟล์ตรงตัว (ไฟล์ใบเก่าแก้ไม่ได้) · ใบใหม่ต้องผ่าน
// รัน: npm run checks · ไม่พิมพ์อีเมลเต็ม (ปิดชื่อหน้า @) · PMS_EMAIL_ROOT = โฟลเดอร์จำลอง (ข้อทดสอบ tests/tools/no-real-emails.test.mjs)
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ราก = process.env.PMS_EMAIL_ROOT ? path.resolve(process.env.PMS_EMAIL_ROOT) : process.cwd();

/** โดเมนนี้ใช้ในไฟล์ได้ไหม */
export const โดเมนอนุญาต = (d) => {
  const x = d.toLowerCase();
  return /\.(test|example|invalid)$/.test(x) || /^(test|example|invalid)$/.test(x)
    || /^example\.(com|net|org)$/.test(x)
    || x === "benjaminpebsteel.com" || x.endsWith(".benjaminpebsteel.com");
};
// @ ที่มีอะไรติดอยู่ข้างหน้า (ชื่อหน้า @ · ${ตัวแปร} · <รหัส>) + โดเมนที่มีจุดและนามสกุลตัวอักษร
export const รูปอีเมล = /(?<=[^\s"'`(\[{,;=|])@([A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,})(?![A-Za-z0-9-])/g;

/** อีเมลโดเมนนอกรายการในข้อความหนึ่งบรรทัด → รายชื่อโดเมน */
export function โดเมนต้องห้ามในบรรทัด(l) {
  const ผล = [];
  for (const m of l.matchAll(รูปอีเมล)) {
    const ก่อน = l.slice(0, m.index);
    if (/[a-z][a-z0-9+.-]*:\/\/[^\s"'`<>]*$/i.test(ก่อน)) continue;   // ส่วนผู้ใช้ในลิงก์
    if (!โดเมนอนุญาต(m[1])) ผล.push(m[1].toLowerCase());
  }
  return ผล;
}

const ใบลงแล้ว = (ไฟล์) => ({ ไฟล์, ทั้งไฟล์: true, เหตุผล: "ใบปรับฐานที่ลงแล้ว (≤ 0305) — ไฟล์ใบเก่าแก้ไม่ได้ (คนรวมงานตัดสิน 30 พ.ย. 69 · ยกเว้นรายไฟล์ตรงตัว)" });
/** ข้อยกเว้น — ไฟล์ + บรรทัด (หรือใบเก่าทั้งไฟล์) + เหตุผล */
export const ยกเว้น = [
  { ไฟล์: "scripts/migrate-dealer-login-domain.mjs", บรรทัด: 3, เหตุผล: "คอมเมนต์อธิบายโดเมนเข้าระบบดีลเลอร์เดิมที่ย้ายออก" },
  ...[
    "supabase/migrations/0135_catalog_audit_detail.sql",
    "supabase/migrations/0213_block_auth_emails.sql",
  ].map(ใบลงแล้ว),
];

const ไม่ตรวจ = /\.(png|jpe?g|gif|webp|ico|pdf|xlsx|docx|pptx|zip|woff2?|ttf|lock)$|(^|\/)pnpm-lock\.yaml$|package-lock\.json$/i;
function รายชื่อไฟล์() {
  if (process.env.PMS_EMAIL_ROOT) {
    const ผล = [];
    const เดิน = d => { for (const n of readdirSync(d)) { const p = path.join(d, n); if (statSync(p).isDirectory()) เดิน(p); else ผล.push(path.relative(ราก, p).split(path.sep).join("/")); } };
    เดิน(ราก);
    return ผล;
  }
  return execFileSync("git", ["ls-files", "-z"], { cwd: ราก, encoding: "utf8", maxBuffer: 256 << 20 }).split("\0").filter(Boolean);
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) รัน();

function รัน() {
  const เจอ = [];
  const ใช้ยกเว้น = new Set();
  let ตรวจ = 0;
  const ไฟล์ทั้งหมด = รายชื่อไฟล์();
  for (const f of ไฟล์ทั้งหมด) {
    if (ไม่ตรวจ.test(f)) continue;
    let b; try { b = readFileSync(path.join(ราก, f)); } catch { continue; }
    if (b.includes(0) || b.length > 8_000_000) continue;
    ตรวจ++;
    b.toString("utf8").split(/\r?\n/).forEach((l, i) => {
      const โดเมน = โดเมนต้องห้ามในบรรทัด(l);
      if (!โดเมน.length) return;
      const y = ยกเว้น.findIndex(x => x.ไฟล์ === f && (x.ทั้งไฟล์ || x.บรรทัด === i + 1));
      if (y >= 0) { ใช้ยกเว้น.add(y); return; }
      for (const d of โดเมน) เจอ.push(`${f}:${i + 1} · อีเมลโดเมน ${d} (นอกรายการอนุญาต)`);
    });
  }
  // ข้อยกเว้นค้าง = ไฟล์ยังอยู่แต่ไม่มีอะไรให้ยกเว้นแล้ว (ไฟล์ที่ไม่อยู่ในชุดตรวจ เช่นโฟลเดอร์จำลองของข้อทดสอบ = ไม่นับ)
  const ค้าง = ยกเว้น.filter((x, i) => !ใช้ยกเว้น.has(i) && ไฟล์ทั้งหมด.includes(x.ไฟล์)).map(x => `${x.ไฟล์}${x.ทั้งไฟล์ ? "" : `:${x.บรรทัด}`} · ข้อยกเว้นไม่มีอะไรให้ยกเว้นแล้ว — เอาออกจากรายการ`);
  if (เจอ.length || ค้าง.length) {
    console.error(`⛔ check-no-real-emails: อีเมลในไฟล์ที่ git เก็บต้องเป็นโดเมนสงวน (*.test · *.example · *.invalid · example.com/.net/.org) หรือ benjaminpebsteel.com เท่านั้น (บอสสั่ง 30 พ.ย. 69)`);
    for (const x of [...เจอ, ...ค้าง]) console.error(`  ${x}`);
    console.error(`  แก้: เปลี่ยนเป็น ชื่อ@example.test (ข้อมูลตัวอย่าง/ข้อทดสอบ) หรือ name@example.com (ข้อความตัวอย่างบนจอ)`);
    process.exit(1);
  }
  console.log(`✓ check-no-real-emails: ${ตรวจ} ไฟล์ · อีเมลทุกที่เป็นโดเมนในรายการอนุญาต · ข้อยกเว้น ${ยกเว้น.length} รายการ`);
}
