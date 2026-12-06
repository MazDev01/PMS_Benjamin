// ── ข้อทดสอบ: โฟลเดอร์พิสูจน์บนโค้ดเดิม (scripts/proof-folder.mjs · บอสสั่ง 11 พ.ย. 69) ─────────────────────────
//   เหตุ: ลิงก์ "ef-proof-old${d}node_modules" ค้างในเครื่อง (ตัวแปรไม่ถูกแทนค่าในคำสั่งที่พิมพ์เอง) · เคยถอยไฟล์ในโฟลเดอร์ทำงาน
//   ตก: ชื่อมี $ { } % ` หรือตัวแบ่งพาธ · ปลายทางอยู่ใน/เป็นโฟลเดอร์ทำงานหรือโฟลเดอร์หลัก · ปลายทางลิงก์มีตัวแปรค้าง/ไม่มีจริง
//   ลบ: ถอดลิงก์ก่อน ไฟล์ปลายทางของลิงก์ต้องยังอยู่ครบ
//   ตกบนโค้ดเดิม: ไม่มีสคริปต์ (ทุกข้อตก)
// รัน: node tests/tools/proof-folder.test.mjs (ไม่แตะฐาน)
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const ราก = process.cwd();
let ตก = 0;
const ผล = (ถูก, ชื่อ, เพิ่ม = "") => { if (!ถูก) ตก++; console.log(`${ถูก ? "✓" : "✗"} ${ชื่อ}${ถูก ? "" : `\n   ${String(เพิ่ม).slice(-600)}`}`); };
const สคริปต์ = join(ราก, "scripts/proof-folder.mjs");
ผล(existsSync(สคริปต์), "มีสคริปต์ scripts/proof-folder.mjs");
if (!existsSync(สคริปต์)) { console.log(`\n✗ ตก ${ตก} ข้อ`); process.exit(1); }   // ไม่ใช่การข้าม: ไม่มีสคริปต์ = ตกแล้ว

const m = await import(pathToFileURL(สคริปต์).href);
const โยน = (fn) => { try { fn(); return ""; } catch (e) { return String(e.message); } };

// 1) ชื่อโฟลเดอร์
for (const ชื่อ of ["ef-proof-old${d}node_modules", "ef-proof-{x}", "ef-%D%", "ef-`x`", "a/b", "a\\b", "", ".."])
  ผล(/หยุด|ชื่อเดียว|ใช้ได้เฉพาะ|ไม่ได้ระบุ/.test(โยน(() => m.ตรวจชื่อโฟลเดอร์(ชื่อ))), `ชื่อ "${ชื่อ}" ถูกปฏิเสธ`);
ผล(โยน(() => m.ตรวจชื่อโฟลเดอร์("ef-proof-charts")) === "", "ชื่อปกติ ef-proof-charts ผ่าน");
ผล(/ตัวแปรไม่ถูกแทนค่า/.test(โยน(() => m.ตรวจชื่อโฟลเดอร์("ef-proof-old${d}node_modules"))), "ข้อความบอกว่าตัวแปรไม่ถูกแทนค่า");

// 2) ที่ตั้ง: ห้ามอยู่ใน/เป็น โฟลเดอร์ทำงานหรือโฟลเดอร์หลัก
const ทำงาน = "C:/.claude/pms-wt/ef", หลัก = "C:/.claude/Benjamin-HQ-main";
for (const [เป้า, ชื่อ] of [[ทำงาน, "เป็นโฟลเดอร์ทำงาน"], [`${ทำงาน}/proof`, "อยู่ในโฟลเดอร์ทำงาน"], [หลัก, "เป็นโฟลเดอร์หลัก"],
  ["C:\\.claude\\Benjamin-HQ-main\\x", "อยู่ในโฟลเดอร์หลัก (ตัวแบ่ง \\)"], ["C:/.claude", "ครอบโฟลเดอร์ทำงาน"]])
  ผล(/ห้ามพิสูจน์/.test(โยน(() => m.ตรวจที่ตั้ง(เป้า, ทำงาน, หลัก))), `ที่ตั้งถูกปฏิเสธ: ${ชื่อ}`);
ผล(โยน(() => m.ตรวจที่ตั้ง("C:/.claude/pms-wt/ef-proof-charts", ทำงาน, หลัก)) === "", "ที่ตั้งโฟลเดอร์แยกข้าง ๆ ผ่าน");

// 2ข) ที่ใหม่หลังย้าย (26 พ.ย. 69): โฟลเดอร์เซสชันอยู่ใต้ <หลัก>/.local/wt — โฟลเดอร์พิสูจน์ข้าง ๆ ใน .local/wt ผ่าน
//     แต่ .local/wt เอง · .local นอก wt · โฟลเดอร์ทำงานที่ย้ายแล้ว ยังห้าม
const ทำงานใหม่ = `${หลัก}/.local/wt/ef`;
ผล(โยน(() => m.ตรวจที่ตั้ง(`${หลัก}/.local/wt/ef-proof-charts`, ทำงานใหม่, หลัก)) === "", "ที่ตั้งโฟลเดอร์แยกใน .local/wt ผ่าน (ที่ใหม่หลังย้าย)");
for (const [เป้า, ชื่อ] of [[`${หลัก}/.local/wt`, ".local/wt เอง"], [`${หลัก}/.local/dev/x`, ".local นอก wt"], [`${ทำงานใหม่}/proof`, "ในโฟลเดอร์ทำงานที่ย้ายแล้ว"], [`${หลัก}/apps`, "ในโฟลเดอร์หลักนอก .local"]])
  ผล(/ห้ามพิสูจน์/.test(โยน(() => m.ตรวจที่ตั้ง(เป้า, ทำงานใหม่, หลัก))), `ที่ตั้งถูกปฏิเสธ (ที่ใหม่): ${ชื่อ}`);

// 3) แผนลิงก์: ปลายทางมีตัวแปรค้าง / ไม่มีจริง = หยุด
ผล(/ตัวแปรไม่ถูกแทนค่า/.test(โยน(() => m.แผนลิงก์("C:/.claude/pms-wt/ef-proof-x", "C:/.claude/pms-wt/ef${d}", () => true))), "ต้นทางมี ${d} = หยุด");
ผล(/ไม่มีอยู่จริง/.test(โยน(() => m.แผนลิงก์("C:/.claude/pms-wt/ef-proof-x", ทำงาน, () => false))), "ปลายทางลิงก์ไม่มีจริง = หยุด");
ผล(โยน(() => m.แผนลิงก์("C:/.claude/pms-wt/ef-proof-x", ทำงาน, () => true)) === "", "แผนลิงก์ปกติผ่าน");

// 4) คำสั่ง สร้าง ชื่อแปลก → ออก 1 และไม่สร้างอะไร
const r = spawnSync(process.execPath, [สคริปต์, "สร้าง", "--ชื่อ", "ef-proof-old${d}node_modules", "--commit", "a9458ceb"], { encoding: "utf8" });
ผล(r.status === 1 && /ตัวแปรไม่ถูกแทนค่า/.test(r.stderr), "คำสั่งสร้างชื่อแปลก = ออก 1 พร้อมเหตุผล", `${r.status} ${r.stdout}${r.stderr}`);
ผล(!existsSync(join(m.ที่เก็บเริ่มต้น, "ef-proof-old${d}node_modules")), "ไม่มีโฟลเดอร์ชื่อแปลกเกิดขึ้น");

// 5) ลบ: ถอดลิงก์ก่อน ปลายทางไม่ถูกแตะ
const ที่ = mkdtempSync(join(tmpdir(), "proof-folder-"));
try {
  const ปลาย = join(ที่, "ของจริง"); mkdirSync(ปลาย); writeFileSync(join(ปลาย, "สำคัญ.txt"), "ห้ามหาย");
  const ที่เก็บ = join(ที่, "wt"); const เป้า = join(ที่เก็บ, "ef-proof-t"); mkdirSync(join(เป้า, "apps"), { recursive: true });
  writeFileSync(join(เป้า, "a.txt"), "x");
  symlinkSync(ปลาย, join(เป้า, "node_modules"), "junction");
  symlinkSync(ปลาย, join(เป้า, "apps", "node_modules"), "junction");
  const พลาด = โยน(() => m.ลบ({ ชื่อ: "ef-proof-t", ต้นทาง: join(ที่, "ef"), ที่เก็บ }));
  ผล(พลาด === "", "ลบโฟลเดอร์พิสูจน์ที่มีลิงก์ได้", พลาด);
  ผล(!existsSync(เป้า), "โฟลเดอร์พิสูจน์หายแล้ว");
  ผล(existsSync(join(ปลาย, "สำคัญ.txt")), "ไฟล์ปลายทางของลิงก์ยังอยู่ (ไม่ตามเข้าไปลบ)");
} finally {
  // ลิงก์ที่อาจค้าง (ถ้าข้อลบตก) ถอดด้วย rmdir ก่อนล้างโฟลเดอร์ชั่วคราว — ไม่ตามเข้าไปลบปลายทาง
  for (const l of [join(ที่, "wt", "ef-proof-t", "node_modules"), join(ที่, "wt", "ef-proof-t", "apps", "node_modules")])
    if (existsSync(l)) spawnSync("cmd", ["/c", "rmdir", l]);
  rmSync(ที่, { recursive: true, force: true });
}

// 6) --ไฟล์ หลายไฟล์ คัดครบ (บอสสั่ง 7 ธ.ค. 69 · เดิมรับแค่พาธแรก ที่เหลือหายเงียบ — เจอ 4 ธ.ค. 69 ตอนพิสูจน์งานทศนิยม)
//    ตกบนโค้ดเดิม: ไม่มี อ่านคำสั่ง (ตัวอ่านอาร์กิวเมนต์อยู่ในบล็อกคำสั่ง รับแค่พาธแรก)
const อ่าน = typeof m.อ่านคำสั่ง === "function" ? m.อ่านคำสั่ง : null;
ผล(!!อ่าน, "มีตัวอ่านอาร์กิวเมนต์ อ่านคำสั่ง (ทดสอบแยกได้)");
if (อ่าน) {
  const ก = อ่าน(["สร้าง", "--ชื่อ", "ef-proof-x", "--commit", "a9458ceb", "--ไฟล์", "tests/unit/a.test.ts", "tests/unit/b.test.ts", "tests/scenario/c.spec.ts"]);
  ผล(JSON.stringify(ก.ไฟล์) === JSON.stringify(["tests/unit/a.test.ts", "tests/unit/b.test.ts", "tests/scenario/c.spec.ts"]),
    "--ไฟล์ a b c = คัดครบ 3 ไฟล์", JSON.stringify(ก));
  ผล(ก.ชื่อ === "ef-proof-x" && ก.commit === "a9458ceb", "ชื่อ/commit อ่านถูกเมื่อมี --ไฟล์ หลายไฟล์", JSON.stringify(ก));
  const ข = อ่าน(["สร้าง", "--ไฟล์", "a.ts", "--ชื่อ", "ef-proof-x", "--ไฟล์", "b.ts", "c.ts", "--commit", "a9458ceb"]);
  ผล(JSON.stringify(ข.ไฟล์) === JSON.stringify(["a.ts", "b.ts", "c.ts"]) && ข.ชื่อ === "ef-proof-x" && ข.commit === "a9458ceb",
    "--ไฟล์ ซ้ำหลายครั้ง + สลับลำดับกับตัวเลือกอื่น = คัดครบ ไม่กินค่าของตัวเลือกอื่น", JSON.stringify(ข));
  ผล(/อย่างน้อย 1 ไฟล์/.test(โยน(() => อ่าน(["สร้าง", "--ไฟล์", "--ชื่อ", "x"]))), "--ไฟล์ ไม่มีพาธตาม = หยุดพร้อมเหตุผล (ไม่เงียบ)");
  ผล(JSON.stringify(อ่าน(["ลบ", "--ชื่อ", "ef-proof-x"]).ไฟล์) === "[]", "ไม่มี --ไฟล์ = รายการว่าง");
}

console.log(ตก ? `\n✗ ตก ${ตก} ข้อ` : "\nALL PASS");
process.exit(ตก ? 1 : 0);
