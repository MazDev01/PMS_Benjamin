"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useRole } from "@pms/shared/context/RoleContext";
import { REAL_BACKEND } from "@pms/shared/lib/data/config";
import { DEMO_PASSWORD, DEMO_LOGINS } from "@pms/shared/lib/auth";
import { ชื่อผู้ใช้เป็นอีเมล, ข้อความเข้าระบบดีลเลอร์ } from "@pms/shared/lib/dealerLogin";
import { FieldLabel, FieldError, useRequiredFields, กรอบผิด } from "@pms/shared/components/ui/FieldLabel";

// ── ทางเข้าเดโมของอีกฝั่ง (ตั้งที่ Vercel ของโปรเจกต์เดโมเท่านั้น) ──
// ว่าง = ไม่มีปุ่ม · ระบบจริงไม่ตั้งค่านี้
// ⚠️ เก็บเฉพาะ "ที่อยู่" ในค่าตั้งค่า — ข้อความไทยอยู่ในโค้ด
//    (เคยเอาข้อความไปไว้ในค่าตั้งค่าแล้วภาษาไทยเพี้ยนเป็น ????? บนหน้าเว็บจริง · 18 ส.ค. 69)
//    และผูกชื่อปุ่มกับฝั่งที่เปิดอยู่ — ชื่อกับปลายทางจึงสลับกันไม่ได้
const OTHER_DEMO_URL = process.env.NEXT_PUBLIC_DEMO_OTHER_URL ?? "";

// ── inline SVG (feather/lucide style) — ไม่พึ่ง icon library ──
const IconMail = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" />
  </svg>
);
const IconLock = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);
const IconEye = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" />
  </svg>
);
const IconEyeOff = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10.7 5.1A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3 3.8M6.6 6.6A17.6 17.6 0 0 0 2 12s3.5 7 10 7a10.6 10.6 0 0 0 4.4-.9" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M2 2l20 20" />
  </svg>
);

export default function LoginCard({ variant = "dealer" }: { variant?: "dealer" | "hq" }) {
  const { signIn, logout } = useRole();
  const router = useRouter();
  const isHQ = variant === "hq";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const บังคับ = useRequiredFields();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // "ลืมรหัสผ่าน?" (ส่งลิงก์/เลขยืนยันทางอีเมล) ปิดแล้ว — บอสสั่ง 16 ต.ค. 69 · ลืมรหัสผ่าน = ติดต่อ HQ
  //   อีเมลล็อกอินของทุกบัญชีเป็นโดเมนที่เราไม่ได้คุม → ใครคุมโดเมนได้ = ขอลิงก์แล้วยึดบัญชีได้
  //   ตัวกันจริงอยู่ที่ Supabase (Send Email Hook · ใบ 0213) ไม่ใช่การซ่อนปุ่ม · ข้อทดสอบ auth-email-blocked.spec.ts

  const busy = loading;

  // ── บัญชีต้องตรงกับแอปที่กำลังเข้า ──────────────────────────────────────────
  //
  // ⚠️ บั๊กจริง (ผู้ใช้แจ้ง 18 ส.ค. 69): เอารหัสสำนักงานใหญ่ไปกรอกที่หน้าเข้าสู่ระบบของดีลเลอร์
  //    แล้ว "เข้าได้" แถมถูกพาไป /hq/dashboard ซึ่งไม่มีอยู่ในแอปดีลเลอร์ → เจอหน้า 404
  //    ต้นเหตุ: หลังล็อกอินสำเร็จโค้ดดูแค่ "บัญชีนี้เป็น HQ หรือดีลเลอร์" แล้วส่งไปตามนั้น
  //    ไม่เคยถามว่า "แอปที่เขายืนอยู่ตอนนี้ใช่ที่ของเขาหรือเปล่า"
  //    (สองแอปคนละที่อยู่ ทางที่ถูกคือปฏิเสธแล้วบอกให้ไปเข้าที่ถูก ไม่ใช่พาข้ามแอปให้)
  //
  // ⚠️ ต้องออกจากระบบให้ด้วย — ตอนเช็คเจอ ใบผ่านถูกออกให้ไปแล้ว
  //    ถ้าปล่อยไว้ = มีใบผ่านของคนสำนักงานใหญ่ค้างอยู่บนโดเมนของดีลเลอร์
  const WRONG_APP = isHQ
    ? "บัญชีนี้เป็นของดีลเลอร์ — กรุณาเข้าระบบที่หน้าของดีลเลอร์"
    : "บัญชีนี้เป็นของสำนักงานใหญ่ — กรุณาเข้าระบบที่หน้าของสำนักงานใหญ่";

  /** เข้าได้จริงหรือไม่ · คืน true = พาเข้าแล้ว · false = ปฏิเสธและแสดงเหตุผลแล้ว */
  const enter = (scopeAll: boolean): boolean => {
    if (scopeAll !== isHQ) {
      logout();
      setError(WRONG_APP);
      setLoading(false);
      return false;
    }
    router.push(scopeAll ? "/hq/dashboard" : "/dashboard");
    return true;
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    // ช่องบังคับ (บอสสั่ง 4 พ.ย. 69 · ตัวกลาง) — ว่าง = ไม่ส่งเข้าระบบ · กรอบแดง + ข้อความใต้ช่อง + โฟกัสช่องแรกที่ขาด (เซิร์ฟเวอร์กันอีกชั้น)
    if (!บังคับ.ตรวจ([
      { key: "email", label: isHQ ? "อีเมล" : "รหัสสาขา", value: email, ข้อความ: isHQ ? "ต้องกรอกอีเมล" : "ต้องกรอกรหัสสาขา" },
      { key: "password", label: "รหัสผ่าน", value: password, ข้อความ: "ต้องกรอกรหัสผ่าน" },
    ])) return;
    setLoading(true);
    // signIn เป็น async แล้ว — โหมด supabase รอ signInWithPassword จริง · โหมด local เร็วทันที
    // ดีลเลอร์พิมพ์รหัสสาขา → เติมโดเมนให้ (บอสสั่ง 19 ต.ค. 69 · lib/dealerLogin.ts) · HQ พิมพ์อีเมลเต็มเหมือนเดิม
    const r = await signIn(isHQ ? email.trim() : ชื่อผู้ใช้เป็นอีเมล(email), password.trim());
    if (r.ok) enter(r.session.scopeAll);
    else { setError(isHQ ? r.error : ข้อความเข้าระบบดีลเลอร์(r.error)); setLoading(false); }   // ช่องดีลเลอร์ = "รหัสสาขา" (รอบที่ 1 ข้อ 13)
  }

  // ── เข้าระบบทันที (เฉพาะโหมดเดโม) ─────────────────────────────────────────────
  // ⚠️ ต้องผูกกับ !REAL_BACKEND เท่านั้น ห้ามใช้ธงอื่น (เช่น NODE_ENV) เด็ดขาด
  //    ระบบจริงตั้ง NEXT_PUBLIC_DATA_SOURCE=supabase → REAL_BACKEND=true → ปุ่มนี้ไม่ถูกเรนเดอร์เลย
  //    ถ้าหลุดไปโผล่บนระบบจริง = ใครก็กดเข้าเป็นผู้ดูแลได้โดยไม่ต้องรู้รหัสผ่าน
  async function quickLogin(demoEmail: string) {
    setError(null);
    setLoading(true);
    const r = await signIn(demoEmail, DEMO_PASSWORD);
    if (r.ok) enter(r.session.scopeAll);
    else { setError(r.error); setLoading(false); }
  }

  // ── มาจากปุ่มข้ามเดโม (?autologin=1) → เข้าให้เลย ไม่ต้องกดซ้ำที่หน้านี้ ──
  // บอสสั่ง 18 ส.ค. 69: "กดเข้าใช้ให้เข้าไปเลย ไม่ต้องเด้งมาหน้า login อีกฝั่ง"
  // ⚠️ อยู่ใต้ !REAL_BACKEND เหมือนปุ่มเดโม — ระบบจริงต่อฐานข้อมูลจริงเสมอ จึงเข้าเงื่อนไขนี้ไม่ได้เลย
  //    (ต่อให้ใครเดาลิงก์ ?autologin=1 ยิงใส่ระบบจริง ก็ไม่มีผลอะไร)
  const autoRan = useRef(false);   // กันยิงซ้ำตอน React เรนเดอร์รอบสอง (StrictMode/dev)
  useEffect(() => {
    if (REAL_BACKEND || autoRan.current) return;
    if (new URLSearchParams(window.location.search).get("autologin") !== "1") return;
    const acct = DEMO_LOGINS.find(d => (isHQ ? d.scopeAll : !d.scopeAll));
    if (!acct) return;
    autoRan.current = true;
    void quickLogin(acct.email);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  const inputWrap =
    "login-field flex h-11 items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-slate-500 " +
    "transition focus-within:bg-white";
  const inputEl = "w-full bg-transparent text-[0.92rem] text-slate-800 outline-none placeholder:text-slate-400";
  // globals.css มี global `input:focus-visible { outline }` แบบ unlayered → utility ใน @layer แพ้เสมอ
  // ใช้ inline style (ชนะทุก layer) กันกรอบซ้อนเล็กๆ รอบ input · คลิกไม่มีกรอบ · กด Tab = กรอบที่กรอบนอก (.login-field ใน globals.css · บอสสั่ง 2 พ.ย. 69)
  const noOutline: React.CSSProperties = { outline: "none" };

  return (
    <div className="flex min-h-[600px] flex-col bg-white px-8 py-8 sm:px-12">
      <div className="flex flex-1 items-center justify-center">
        <div className="w-full max-w-sm">
          {/* Heading */}
          <h2 className="text-[2rem] font-extrabold tracking-tight text-[#0e2a5c]">เข้าระบบ</h2>
          <p className="mt-1.5 text-sm text-slate-500">{isHQ ? "เข้าระบบสำนักงานใหญ่" : "เข้าระบบเพื่อใช้งานระบบ"}</p>

          {/* Form */}
          <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4" noValidate>
            {/* Email */}
            <div>
              {/* ⚠️ ตัดช่องว่างทิ้งตั้งแต่ตอนพิมพ์ (ผู้ใช้แจ้ง 25 ส.ค. 69) — เดิมตัดตอนกดเข้าระบบเท่านั้น
                  ผู้ใช้เห็นช่องว่างนำหน้าค้างอยู่ในช่อง เลยไม่แน่ใจว่าที่เข้าไม่ได้เพราะอะไร
                  อีเมลไม่มีช่องว่างอยู่แล้วโดยธรรมชาติ ตัดทิ้งได้เลยไม่ต้องถาม */}
              {/* ดีลเลอร์ = รหัสสาขา (19 ต.ค. 69) — อีเมลเข้าระบบของสาขาไม่มีกล่องจดหมายจริง ดีลเลอร์ไม่ต้องรู้ */}
              <FieldLabel htmlFor="login-email" required className="mb-1 block text-[0.78rem] font-bold text-[#0e2a5c]">{isHQ ? "อีเมล" : "รหัสสาขา"}</FieldLabel>
              <div className={inputWrap} style={บังคับ.ผิด.email ? กรอบผิด : undefined}>
                <IconMail />
                <input id="login-email" type="text" inputMode={isHQ ? "email" : "text"} autoCapitalize="none" autoComplete="username" value={email}
                  ref={บังคับ.ผูก("email").ref} aria-invalid={บังคับ.ผิด.email ? true : undefined}
                  onChange={(e) => { setEmail(e.target.value.replace(/\s/g, "")); บังคับ.ล้าง("email"); }} placeholder={isHQ ? "name@benjaminpebsteel.com" : "เช่น ZZT"} required className={inputEl} style={noOutline} />
              </div>
              <FieldError>{บังคับ.ผิด.email}</FieldError>
            </div>

            {/* Password */}
            <div>
              {/* ตัดช่องว่างเหมือนช่องอีเมล (บอสสั่ง 25 ส.ค. 69) — ใช้กับทั้งสำนักงานใหญ่และดีลเลอร์
                  เพราะไฟล์นี้เป็นหน้าเข้าระบบตัวเดียวกันของทั้งสองแอป (variant hq/dealer)
                  ⚠️ ผลข้างเคียงที่ต้องรู้: ถ้าวันหนึ่งมีรหัสผ่านที่ตั้งใจให้มีเว้นวรรคจริง จะพิมพ์ไม่ได้
                  ตอนนี้ไม่มีบัญชีแบบนั้น และช่องว่างติดมากับการ copy-paste เป็นปัญหาที่เจอจริงมากกว่า */}
              <FieldLabel htmlFor="login-password" required className="mb-1 block text-[0.78rem] font-bold text-[#0e2a5c]">รหัสผ่าน</FieldLabel>
              <div className={inputWrap} style={บังคับ.ผิด.password ? กรอบผิด : undefined}>
                <IconLock />
                <input id="login-password" type={showPass ? "text" : "password"} autoComplete="current-password" value={password}
                  ref={บังคับ.ผูก("password").ref} aria-invalid={บังคับ.ผิด.password ? true : undefined}
                  onChange={(e) => { setPassword(e.target.value.replace(/\s/g, "")); บังคับ.ล้าง("password"); }} placeholder="••••••••" required className={inputEl} style={noOutline} />
                <button type="button" onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"} aria-pressed={showPass}
                  className="shrink-0 rounded-md p-1 text-slate-400 transition hover:text-slate-600 focus-visible:outline-none">
                  {showPass ? <IconEyeOff /> : <IconEye />}
                </button>
              </div>
              <FieldError>{บังคับ.ผิด.password}</FieldError>
            </div>

            {/* ลืมรหัสผ่าน = ติดต่อ HQ (ปุ่มส่งอีเมลปิดแล้ว 16 ต.ค. 69 — ดูหมายเหตุบนสุดของคอมโพเนนต์) */}
            <p className="text-right text-[0.85rem] font-bold text-slate-500">ลืมรหัสผ่าน ติดต่อสำนักงานใหญ่</p>

            {error && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-600">{error}</p>
            )}

            {/* Submit */}
            <button type="submit" disabled={busy}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0e2a5c] text-[0.95rem] font-bold text-white shadow-[0_10px_30px_-12px_rgba(14,42,92,0.55)] transition hover:bg-[#12326e] active:scale-[0.99] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-70">
              {loading
                ? <span className="h-5 w-5 animate-spin rounded-full border-[2.5px] border-white/30 border-t-white" aria-hidden="true" />
                : "เข้าระบบ"}
            </button>
          </form>

          {/* ── โหมดเดโม: กดเข้าใช้งานได้เลย ไม่ต้องจำอีเมล/รหัส ──
              ไม่มีในระบบจริง (REAL_BACKEND=true) — ดูเหตุผลที่ quickLogin */}
          {!REAL_BACKEND && (
            <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3.5">
              <p className="mb-2.5 text-center text-[0.72rem] font-bold uppercase tracking-wide text-slate-500">
                โหมดข้อมูลตัวอย่าง — เข้าใช้งานได้เลย
              </p>
              <div className="flex flex-col gap-2">
                {DEMO_LOGINS.filter(d => (isHQ ? d.scopeAll : !d.scopeAll)).map(d => (
                  <button key={d.email} type="button" disabled={busy} onClick={() => void quickLogin(d.email)}
                    className="flex h-10 w-full items-center justify-center rounded-lg border border-[#0e2a5c]/25 bg-white text-[0.85rem] font-bold text-[#0e2a5c] transition hover:bg-[#0e2a5c]/5 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60">
                    {d.label}
                  </button>
                ))}
                {/* ── ข้ามไปเดโมของอีกฝั่ง (บอสสั่ง 18 ส.ค. 69: รวมทางเข้าไว้ที่เดียว) ──
                    ฝั่งดีลเลอร์กับสำนักงานใหญ่เป็นคนละแอป จึงคนละที่อยู่เว็บ — เชื่อมด้วยลิงก์
                    ⚠️ ปลายทางมาจากค่าตั้งค่า ไม่ฝังในโค้ด · ระบบจริงไม่ตั้งค่านี้ = ไม่มีปุ่มนี้เลย
                       (และถึงตั้ง ก็อยู่ในบล็อก !REAL_BACKEND ซึ่งระบบจริงไม่เรนเดอร์อยู่แล้ว) */}
                {OTHER_DEMO_URL && (
                  <a href={OTHER_DEMO_URL}
                    className="flex h-10 w-full items-center justify-center rounded-lg border border-dashed border-[#0e2a5c]/30 bg-white text-[0.85rem] font-bold text-[#0e2a5c] transition hover:bg-[#0e2a5c]/5">
                    {isHQ ? "เข้าใช้งานเป็น ดีลเลอร์" : "เข้าใช้งานเป็น สำนักงานใหญ่"}
                  </a>
                )}
              </div>
              <p className="mt-2.5 text-center text-[0.68rem] text-slate-400">ข้อมูลทั้งหมดเป็นข้อมูลตัวอย่าง</p>
            </div>
          )}

        </div>
      </div>

      {/* Footer — ล่างสุดของคอลัมน์ */}
      <footer className="pt-5 text-center text-[0.7rem] text-slate-400">
        © 2569 Benjamin PEB Steel สงวนลิขสิทธิ์
      </footer>
    </div>
  );
}
