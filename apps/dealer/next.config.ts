import type { NextConfig } from "next";
import path from "node:path";
// หัวข้อความปลอดภัยชุดเดียวกันทั้งสองแอป — แก้ที่เดียวมีผลทั้งระบบ
import { securityHeaderRules } from "../../packages/shared/lib/securityHeaders.mjs";
// เว็บโหมดพัฒนาของข้อทดสอบเก็บหน้าที่อุ่นไว้ตลอดการรัน (PMS_DEV_KEEP_PAGES=1 จาก playwright.config.ts · 7 ธ.ค. 69)
import { onDemandEntriesโหมดทดสอบ } from "../../packages/shared/lib/devKeepPages.mjs";

// รุ่น build สำหรับเว็บ demo (โหมดข้อมูลตัวอย่าง) — เปลี่ยนทุก build → ตัวล้างข้อมูลเก่าในเบราว์เซอร์ (lib/data/local/demoBuildReset.ts)
//   โหมดที่มีฐาน = ค่าว่างคงที่ ไม่ทำให้แคช build ล้างทุกรอบ
const รุ่นเดโม = () => ["api", "supabase"].includes(process.env.NEXT_PUBLIC_DATA_SOURCE ?? "") ? "" : String(Date.now());

const nextConfig: NextConfig = {
  transpilePackages: ["@pms/shared"],
  // ที่เก็บไฟล์ที่ build แล้ว — ตั้งทับด้วย PMS_DIST_DIR ได้
  // ใช้ตอนอยากเปิดเซิร์ฟเวอร์ตัวที่สองพร้อมกัน (เช่น รันโหมดข้อมูลตัวอย่างไว้ทดสอบ)
  // ⚠️ สองเซิร์ฟเวอร์ที่ใช้โฟลเดอร์เดียวกันจะเขียนทับกันจนหน้าเว็บพัง 404 ทั้งเว็บ (เจอจริง 30 ส.ค. 69)
  distDir: process.env.PMS_DIST_DIR || ".next",
  // ชื่อแอป — ใช้ตั้งชื่อ cookie ใบผ่านให้แยกกันคนละแอป (ดู server/v1/_cookie.ts)
  env: { PMS_APP: "dealer", PMS_BUILD_ID: รุ่นเดโม() },
  // ไม่ประกาศชนิดเซิร์ฟเวอร์ให้คนภายนอกรู้ (ตรวจพบ 27 ส.ค. 69) — ลดข้อมูลตั้งต้นให้คนที่ไล่หาช่องโหว่
  poweredByHeader: false,
  // ไม่ตั้งตัวแปร = ค่าตั้งต้นของ Next (npm run dev ปกติ · build · เว็บจริงไม่เปลี่ยน) · มีผลเฉพาะ next dev
  ...onDemandEntriesโหมดทดสอบ(),
  // โฟลเดอร์ .local (โฟลเดอร์เซสชัน · ฐานในเครื่อง · ข้อมูลจริง/กุญแจ · git ไม่เก็บ) ห้ามติดไปกับผล build ของเซิร์ฟเวอร์ (26 พ.ย. 69)
  //   ทางเทียบจากโฟลเดอร์แอป · ข้อทดสอบ tests/tools/local-folder.test.mjs
  outputFileTracingExcludes: { "*": ["../../.local/**", ".local/**"] },
  // รากของ repo = 2 ชั้นเหนือโฟลเดอร์แอป (26 พ.ย. 69) — โฟลเดอร์เซสชันอยู่ใต้ .local/wt ของโฟลเดอร์หลักที่มี pnpm-lock.yaml อีกตัว
  //   ไม่ตั้ง = Next เลือกโฟลเดอร์หลักเป็นราก + เตือน "Detected additional lockfiles" · บน Vercel ได้รากเดิม (ราก repo ที่มี lockfile ตัวเดียว)
  outputFileTracingRoot: path.resolve(__dirname, "../.."),

  eslint: { ignoreDuringBuilds: true },
  async headers() {
    return securityHeaderRules();
  },
};

export default nextConfig;
