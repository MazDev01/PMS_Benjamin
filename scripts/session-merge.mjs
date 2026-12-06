// ── คนรวมงาน merge งานของเซสชันลูก (บอสสั่ง 22 ต.ค. 69) ───────────────────────────────────────────────────────────
//
// ใช้ (จากโฟลเดอร์หลักเท่านั้น): npm run session:merge -- <ชื่อ>
// ไม่ยอม merge เมื่อ:
//   · commit ล่าสุดของ session/<ชื่อ> ไม่มีผลรอบตรวจเต็มผ่าน (เซสชันลูกต้องรันรอบตรวจผ่านในโฟลเดอร์ตัวเองก่อนส่งงาน)
//   · โฟลเดอร์หลักมีไฟล์ค้าง · merge แล้วชนกันในไฟล์งาน
//   · merge แล้วเลขใบปรับฐานซ้ำ/ข้ามเลข (ต้อง merge ตามลำดับเลข — เลขที่ขาดจองโดยเซสชันไหนจะบอกให้)
// ไฟล์บันทึกของรอบตรวจชนกันได้ตามธรรมชาติ (ต่างคนต่างรัน) → ใช้ของฝั่งรวมงาน แล้วรอบตรวจเต็มหลัง merge เขียนใหม่
// หลัง merge (บอสสั่ง 27 ต.ค. 69):
//   โค้ดตรงกับ commit ที่เซสชันตรวจผ่านทุกไฟล์ (ลายนิ้วมือตรง) → ใช้ผลเดิม ไม่ต้องรันรอบตรวจซ้ำ (เติมบรรทัดผลของเซสชันให้ commit ถ้าขาด
//     · รายการใบผ่านรอบตรวจ = ของเซสชันเสมอ รวมแล้วต้องไม่หายใบ — บอสสั่ง 29 ต.ค. 69)
//   ไม่ตรง → บอกงานที่รอรวมของทุกเซสชัน · รวมให้ครบก่อนแล้วรันรอบตรวจรวมทีเดียว · ห้ามข้าม (pre-push/Vercel ปฏิเสธ commit ที่ไม่มีผลผ่าน)
// ข้อทดสอบ: tests/tools/session-merge-reuse.test.mjs
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { เป็นโฟลเดอร์หลัก } from "./lib/session.mjs";
import { gitใน, ชื่อถูกแบบ } from "./lib/sessions.mjs";
import { ตรวจcommitผ่าน, ไฟล์ของรอบตรวจ, ไฟล์บันทึกโค้ด, ใช้ผลเดิมได้, งานรอรวม } from "./lib/commitGate.mjs";
import { writeFileSync } from "node:fs";

const cwd = process.cwd();
const git = gitใน(cwd);
const ชื่อ = process.argv.slice(2).find(x => !x.startsWith("--")) ?? "";
const ตาย = (m) => { console.error(`⛔ ไม่ merge — ${m}`); process.exit(1); };

if (!ชื่อถูกแบบ(ชื่อ)) ตาย("ใช้: npm run session:merge -- <ชื่อ>");
if (!เป็นโฟลเดอร์หลัก(cwd)) ตาย("merge ได้จากโฟลเดอร์หลัก (เซสชันรวมงาน) เท่านั้น");
const branch = `session/${ชื่อ}`;
let ปลาย;
try { ปลาย = git("rev-parse", "--verify", `refs/heads/${branch}`); } catch { ตาย(`ไม่มี branch ${branch}`); }
// ไฟล์ที่ทำเครื่องหมายเพิ่มไว้ (git add -N) ค้าง = git merge พัง "not uptodate. Cannot merge" แล้วลอง stash ไม่ได้ (บอสสั่ง 7 ธ.ค. 69 · เจอ 4 ธ.ค. 69)
//   บอกชื่อไฟล์ + วิธีถอดให้ชัด ไม่ถอดเอง (ไฟล์ในโฟลเดอร์หลักเป็นของคนรวมงาน)
const สถานะ = git("status", "--porcelain");
const ทำเครื่องหมาย = git("diff", "--name-only", "-z", "--diff-filter=A").split("\0").filter(Boolean);   // ไฟล์ที่ index มีแค่เครื่องหมาย = "เพิ่มใหม่" เมื่อเทียบ worktree กับ index
if (ทำเครื่องหมาย.length) ตาย(`โฟลเดอร์หลักมีไฟล์ที่ทำเครื่องหมายเพิ่มไว้ (git add -N) ค้าง ${ทำเครื่องหมาย.length} ไฟล์ — git merge จะพัง "not uptodate":
   ${ทำเครื่องหมาย.join("\n   ")}
   ถอดเครื่องหมาย (ไฟล์ไม่หาย): git reset -- <ไฟล์> · หรือ commit ให้เรียบร้อยก่อน`);
if (สถานะ) ตาย("โฟลเดอร์หลักมีไฟล์ที่ยังไม่ commit — เก็บให้เรียบร้อยก่อน");

// ── ตัวรวมงาน/ตัวตรวจรุ่นเดียวกับโค้ดที่ผ่านรอบ (งาน rmwbytl2x0d1 · deploy20 11 พ.ย. 69) ──
//   เดิมรันสคริปต์ของโฟลเดอร์หลักเสมอ → งานที่เปลี่ยนรูปแบบบันทึกผลรอบ (บรรทัดรอรับทราบของ deploy20) ถูกตัวรุ่นเก่าอ่านผิด
//   ต้องไปรันตัวของ deploy20 เอง · ตอนนี้: โฟลเดอร์ scripts ของ commit ที่ผ่านรอบต่างจากโฟลเดอร์หลัก → ดึง scripts ของ commit นั้น
//   ไปไว้ชั่วคราว (node_modules/.cache) แล้วรันตัวนั้นแทน (cwd = โฟลเดอร์หลักเหมือนเดิม) · PMS_MERGE_TOOL_FROM กันวนซ้ำ
if (!process.env.PMS_MERGE_TOOL_FROM) {
  const ต้นไม้ = (sha) => { try { return git("rev-parse", `${sha}:scripts`); } catch { return ""; } };
  if (ต้นไม้(ปลาย) && ต้นไม้(ปลาย) !== ต้นไม้("HEAD")) {
    const ชั่วคราว = path.join(cwd, "node_modules/.cache", `session-merge-${ปลาย.slice(0, 12)}-${process.pid}`);
    try {
      for (const f of git("ls-tree", "-r", "-z", "--name-only", ปลาย, "scripts").split("\0").filter(Boolean)) {
        const ปลายทาง = path.join(ชั่วคราว, f);
        mkdirSync(path.dirname(ปลายทาง), { recursive: true });
        writeFileSync(ปลายทาง, execFileSync("git", ["show", `${ปลาย}:${f}`], { cwd, maxBuffer: 64 << 20 }));
      }
      console.log(`▶ scripts ของ ${branch} (${ปลาย.slice(0, 7)}) ต่างจากโฟลเดอร์หลัก — ใช้ตัวรวมงาน/ตัวตรวจรุ่นของ commit ที่ผ่านรอบ`);
      const r = spawnSync(process.execPath, [path.join(ชั่วคราว, "scripts/session-merge.mjs"), ...process.argv.slice(2)],
        { cwd, stdio: "inherit", env: { ...process.env, PMS_MERGE_TOOL_FROM: ปลาย } });
      process.exitCode = r.status ?? 1;
    } finally { rmSync(ชั่วคราว, { recursive: true, force: true }); }
    process.exit(process.exitCode);
  }
}

const ผล = ตรวจcommitผ่าน(ปลาย, cwd);
if (!ผล.ผ่าน) ตาย(`${ผล.เหตุ}\n   (commit ล่าสุดของ ${branch} · ให้เซสชัน ${ชื่อ} รันรอบตรวจเต็มให้ผ่านในโฟลเดอร์ของตัวเอง แล้ว commit ไฟล์บันทึก)`);
console.log(`✓ ${branch} (${ปลาย.slice(0, 7)}) ผ่านรอบตรวจเต็มแล้ว (ลายนิ้วมือ ${ผล.ลายนิ้วมือ.slice(0, 12)})`);

const m = spawnSync("git", ["merge", "--no-ff", "--no-commit", branch], { cwd, encoding: "utf8" });
const ชน = git("diff", "--name-only", "--diff-filter=U").split("\n").filter(Boolean);
const ยกเลิก = (m2) => { spawnSync("git", ["merge", "--abort"], { cwd }); ตาย(m2); };
if (m.status !== 0 && !ชน.length) ยกเลิก(`git merge ไม่สำเร็จ: ${(m.stderr || m.stdout).trim()}`);
const ชนในงาน = ชน.filter(f => !ไฟล์ของรอบตรวจ.includes(f));
if (ชนในงาน.length) ยกเลิก(`ชนกันในไฟล์งาน ${ชนในงาน.length} ไฟล์ — ให้เซสชัน ${ชื่อ} ดึง wip/integration ล่าสุดไปแก้ในโฟลเดอร์ตัวเอง แล้วรันรอบตรวจใหม่:\n   ${ชนในงาน.join("\n   ")}`);
for (const f of ชน) { git("checkout", "--ours", "--", f); git("add", "--", f); }   // ไฟล์บันทึกของรอบตรวจ — รอบตรวจหลัง merge เขียนใหม่

const ตรวจเลข = spawnSync(process.execPath, [path.join(import.meta.dirname, "check-migration-numbers.mjs")], { cwd, encoding: "utf8" });
if (ตรวจเลข.status !== 0) {
  let จอง = [];
  try { จอง = JSON.parse(readFileSync(path.resolve(cwd, git("rev-parse", "--git-common-dir"), "pms-migration-reservations.json"), "utf8")); } catch { /* ไม่มีบันทึก */ }
  const ขาด = [...(ตรวจเลข.stderr.matchAll(/ข้ามเลข (\d{4})/g))].map(x => x[1]);
  const ของใคร = ขาด.map(n => `${n} (จองโดย ${จอง.find(j => j.เลข === n)?.เซสชัน ?? "ไม่ทราบ"})`);
  ยกเลิก(`เลขใบปรับฐานหลัง merge ผิด — ${ขาด.length ? `ต้อง merge งานที่มีใบ ${ของใคร.join(", ")} ก่อน (ใบต้องลงฐานจริงตามลำดับเลข)` : ตรวจเลข.stderr.trim()}`);
}

git("commit", "-q", "--no-edit", "-m", `merge: ${branch} (${ปลาย.slice(0, 7)} ผ่านรอบตรวจเต็มในโฟลเดอร์เซสชัน)`);
console.log(`✓ merge ${branch} เข้าแล้ว (${git("rev-parse", "--short", "HEAD")})`);

if (ใช้ผลเดิมได้(ปลาย, "HEAD", cwd)) {
  // ไฟล์บันทึกชนกันแล้วเลือกฝั่งรวมงาน → บรรทัดผลของเซสชันอาจหาย: เติมกลับ (ไฟล์ใบที่ผ่าน = ของเซสชัน เพราะโค้ดตรงกันทุกไฟล์)
  //   รายการใบผ่านรอบตรวจก็ต้องเป็นของเซสชันเสมอ แม้บรรทัดผลไม่หาย (29 ต.ค. 69: ถอยเป็นฉบับรอบก่อน ใบ 0258 หาย → db:push ไม่รับ)
  const รายการใบ = (sha) => { try { return git("show", `${sha}:supabase/gate-passed-migrations.json`); } catch { return ""; } };
  if (!ตรวจcommitผ่าน("HEAD", cwd).ผ่าน || รายการใบ("HEAD") !== รายการใบ(ปลาย)) {
    const แถว = (sha) => git("show", `${sha}:${ไฟล์บันทึกโค้ด}`).split("\n");
    const รวม = [...new Set([...แถว("HEAD"), ...แถว(ปลาย)].filter(Boolean))];
    writeFileSync(path.join(cwd, ไฟล์บันทึกโค้ด), รวม.join("\n") + "\n");
    writeFileSync(path.join(cwd, "supabase/gate-passed-migrations.json"), git("show", `${ปลาย}:supabase/gate-passed-migrations.json`) + "\n");
    git("add", "--", ไฟล์บันทึกโค้ด, "supabase/gate-passed-migrations.json");
    git("commit", "-q", "-m", `chore(gate): ใช้ผลรอบตรวจของ ${branch} (ลายนิ้วมือตรงกันทุกไฟล์)`);
  }
  if (!ตรวจcommitผ่าน("HEAD", cwd).ผ่าน) ตาย("ลายนิ้วมือตรงแต่บันทึกผลไม่ครบ — รันรอบตรวจเต็มในโฟลเดอร์หลัก");
  const ใบใน = (sha) => { try { return Object.keys(JSON.parse(รายการใบ(sha) || "{}").ใบ ?? {}); } catch { return []; } };
  const หาย = ใบใน(ปลาย).filter(f => !ใบใน("HEAD").includes(f));
  if (หาย.length) ตาย(`รวมแล้วรายการใบผ่านรอบตรวจหาย ${หาย.length} ใบ: ${หาย.join(", ")} — db:push จะไม่รับใบเหล่านี้ · ให้คืน supabase/gate-passed-migrations.json เป็นฉบับของ ${branch} (git checkout ${ปลาย.slice(0, 7)} -- supabase/gate-passed-migrations.json แล้ว commit)`);
  console.log(`✓ ลายนิ้วมือโค้ดหลังรวมตรงกับที่ ${branch} ตรวจผ่าน — ใช้ผลเดิม ไม่ต้องรันรอบตรวจซ้ำ
   ต่อไป: push ได้ (ตัวกั้น pre-push/Vercel ตรวจลายนิ้วมือซ้ำเอง)`);
} else {
  const รอ = งานรอรวม("HEAD", cwd);
  console.log(`⚠️ ลายนิ้วมือโค้ดหลังรวมไม่ตรงกับที่ ${branch} ตรวจ (สาขาหลักมีงานอื่นปน) — ต้องรันรอบตรวจรวม ห้ามข้าม
   ${รอ.length ? `งานที่ตรวจผ่านแล้วรอรวม: ${รอ.join(", ")} → รวมให้ครบก่อน แล้ว` : ""}รันรอบตรวจเต็มทีเดียว (npm run test:prodbuild) → ผ่าน → commit ไฟล์บันทึก → push`);
}
