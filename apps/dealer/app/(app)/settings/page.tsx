"use client";

import { TopbarActions } from "@pms/shared/components/layout/TopbarActions";
import { ModalCard } from "@pms/shared/components/ui/ModalCard";
import { ModalPortal } from "@pms/shared/components/ui/ModalPortal";
import { ยืนยัน, แจ้งพลาด } from "@pms/shared/components/ui/ConfirmToast";
import { useState, useRef, useEffect, createContext, useContext, useCallback, useMemo } from "react";
import {
  Building2, Plus, Pencil, Trash2, X, Check, Save, RotateCcw,
  Upload, UserCheck, FileText, ShieldCheck, Lock, ImagePlus,
  Camera, Scale, Bell,
} from "lucide-react";
import { DealerRecipientsCard, NotifyPrefsTable } from "@pms/shared/components/ui/NotificationSettings";
import { defaultProfileEmail, PROFILE_UPDATED_EVENT, leadRulesOf, DEFAULT_LEAD_RULES, QUOTE_PREFIX, quoteNoPrefix, type UserProfile, type ResponsiblePerson, type LeadRules } from "@pms/shared/lib/mock";
import { formatPhone, formatTaxId } from "@pms/shared/lib/format";
import { useHQPolicy } from "@pms/shared/lib/useHQConfig";
import { useDealerSettings } from "@pms/shared/lib/useDealerSettings";
import { useUserProfile } from "@pms/shared/lib/useUserProfile";
import { useCurrentDealer } from "@pms/shared/lib/useCurrentDealer";
import { NumberInput } from "@pms/shared/components/ui/NumberInput";
import { FieldLabel, FieldError, useRequiredFields } from "@pms/shared/components/ui/FieldLabel";
import { ข้อความช่องขีด } from "@pms/shared/lib/requiredFields";
import { markupPctOf } from "@pms/shared/lib/boq";
import { useRouter } from "next/navigation";
import { DealerAccountSummary } from "@pms/shared/components/ui/DealerAccountCard";
import { settings as settingsRepo, persons as personsRepo, quotations as quotationsRepo } from "@pms/shared/lib/data";
import { logRepoRead } from "@pms/shared/lib/repoLog";
import { useOverlayClose } from "@pms/shared/lib/useOverlayClose";
import { friendlyError } from "@pms/shared/lib/friendlyError";
import { useRole } from "@pms/shared/context/RoleContext";
import { fileToResizedDataURL } from "@pms/shared/lib/imageResize";
import { useUnsavedGuard } from "@pms/shared/lib/useUnsavedGuard";

// ป้ายตำแหน่งตาม role (ใช้ในบัญชีดีลเลอร์)
const ROLE_LABEL: Record<string, string> = {
  HQ_MANAGEMENT: "สำนักงานใหญ่", DEALER_ADMIN: "ผู้จัดการดีลเลอร์", DEALER_SALES: "พนักงานขาย", DEALER_SITE: "พนักงานขายภาคสนาม",
};

type SettingTab = "company" | "documents" | "persons" | "leadRules" | "notifications";

// ── shared save bus — แท็บที่มีฟอร์มรายงาน {dirty,save,reset} ให้ปุ่มบันทึกกลางบนหัว
// (แนวเดียวกับหน้าตั้งค่า HQ · แท็บที่บันทึกทันที เช่น ผู้รับผิดชอบ ไม่ต้องรายงาน)
// save คืน Promise ได้ — หน้าแม่จะได้ "รอให้บันทึกเสร็จจริง" ก่อนบอกผู้ใช้ว่าบันทึกแล้ว
// save คืน false = ช่องบังคับยังไม่ครบ → ไม่บันทึก และไม่ขึ้น "บันทึกแล้ว" (ตัวกลางช่องบังคับ · บอสสั่ง 4 พ.ย. 69)
type SectionApi = { dirty: boolean; save: () => void | false | Promise<void | false>; reset: () => void };
const SettingsBus = createContext<{ report: (a: SectionApi | null) => void; toast: (m: string) => void }>({ report: () => {}, toast: () => {} });
function useReport(api: SectionApi) {
  const { report } = useContext(SettingsBus);
  useEffect(() => { report(api); return () => report(null); }, [api, report]);
}

const TABS: { key: SettingTab; label: string; icon: React.ReactNode }[] = [
  { key: "company",   label: "บัญชีดีลเลอร์",     icon: <Building2 size={15} /> },
  { key: "documents", label: "ตั้งค่าใบเสนอราคา", icon: <FileText  size={15} /> },
  { key: "persons",   label: "ผู้รับผิดชอบ",       icon: <UserCheck size={15} /> },
  { key: "leadRules", label: "กฎดูแลลูกค้าเป้าหมาย", icon: <Scale size={15} /> },
  // การแจ้งเตือน (ใบ 0274 · บอสสั่ง 3 พ.ย. 69): อีเมลผู้รับของสาขา (ยืนยันด้วยโค้ด) + ตารางรายเรื่องตาม FLOW — บันทึกทันทีที่ฐาน ไม่ใช้ปุ่มบันทึกกลาง
  { key: "notifications", label: "การแจ้งเตือน", icon: <Bell size={15} /> },
];

// ─────────────────────────────────────────────────────────────────────────────
// COMPANY PROFILE TAB
// ─────────────────────────────────────────────────────────────────────────────
const COMPANY_KEY   = "dealer_issuer_profile_v2"; // v2 = คืนค่าเดิมข้อมูลเดโมเดิม
const LOGO_KEY      = "dealer_company_logo_v2";      // โลโก้สัญลักษณ์ (ไอคอน) → แถบเมนู
type CompanyProfile = { company: string; address: string; phone: string; email: string; website: string; taxId: string };
// ⛔ ต้องว่างเสมอ ห้ามใส่ข้อมูลบริษัทของสาขาใดสาขาหนึ่ง — เหตุผลเดียวกับ DEFAULT_ISSUER ใน mock.ts
//   เดิมใส่ข้อมูลจริงของ CNX ไว้ ดีลเลอร์ที่เพิ่งสร้างใหม่จึงเปิดหน้านี้แล้วเห็นชื่อ/ที่อยู่/อีเมล/เว็บไซต์
//   ของสาขาอื่นขึ้นมาเต็มฟอร์ม เหมือนเป็นข้อมูลตัวเอง (พบ 7 ส.ค. 69)
//   ตัวอย่างการกรอกให้ใส่ที่ placeholder ของแต่ละช่องแทน — ไม่ใช่ใส่เป็นค่าจริงในฟอร์ม
const COMPANY_DEFAULT: CompanyProfile = {
  company: "", address: "", phone: "", email: "", website: "", taxId: "",
};

// บัญชีดีลเลอร์ = โปรไฟล์ผู้ใช้ (รูป/ชื่อ) + ข้อมูลบริษัท + ข้อมูลบัญชี (อีเมลล็อกอิน/รหัสผ่าน) รวมเป็นบัญชีเดียว
function CompanyTab() {
  const router = useRouter();
  const { session } = useRole();
  const [form, setForm] = useState<CompanyProfile>(COMPANY_DEFAULT);
  const [logo, setLogo] = useState<string>("");
  const [prof, setProf] = useState<UserProfile>({ name: session.name, email: defaultProfileEmail(session.dealerCode), phone: "" });
  const [baseline, setBaseline] = useState("");
  const avatarRef = useRef<HTMLInputElement>(null);
  const dealerCfg = useDealerSettings(); // ข้อมูลบริษัท/โลโก้/เอกสารของสาขา (ผ่าน repo)
  const userProfile = useUserProfile();  // โปรไฟล์ผู้ใช้ (ผ่าน repo)

  // ข้อมูลบริษัท/โลโก้ของสาขา อ่านผ่าน repo (โหมด supabase = DB) — เดิมอยู่ใน localStorage เครื่องเดียว
  useEffect(() => {
    if (!dealerCfg.loaded) return;
    const f = { ...COMPANY_DEFAULT, ...dealerCfg.settings.issuer } as CompanyProfile;
    const l = dealerCfg.settings.logo;
    const p = userProfile.loaded ? userProfile.profile : prof;
    setForm(f); setLogo(l); setProf(p);
    setBaseline(JSON.stringify({ form: f, logo: l, prof: p }));
  }, [dealerCfg.loaded, dealerCfg.settings, userProfile.loaded, userProfile.profile, session.dealerCode, session.name]);

  // ข้อมูลผู้ออกใบ (หัวใบเสนอราคา · ใบ 0247 ส่ง/พิมพ์ไม่ได้ถ้าขาด): ชื่อบริษัท · ที่อยู่ · โทร · เลขผู้เสียภาษี ("-" ได้)
  const บังคับ = useRequiredFields();
  const ตรวจบังคับ = บังคับ.ตรวจ;
  function set<K extends keyof CompanyProfile>(k: K, v: CompanyProfile[K]) {
    setForm(p => ({ ...p, [k]: v }));
    บังคับ.ล้าง(k as string);
  }
  const save = useCallback(async (): Promise<void | false> => {
    if (!ตรวจบังคับ([
      { key: "company", label: "ชื่อบริษัท", value: form.company },
      { key: "taxId", label: "เลขประจำตัวผู้เสียภาษี", value: form.taxId, ข้อความ: ข้อความช่องขีด("เลขประจำตัวผู้เสียภาษี") },
      { key: "phone", label: "โทรศัพท์บริษัท", value: form.phone },
      { key: "address", label: "ที่อยู่", value: form.address },
    ])) return false;
    const cleanProf: UserProfile = { name: prof.name.trim() || session.name, email: prof.email.trim() || defaultProfileEmail(session.dealerCode), phone: prof.phone.trim(), avatar: prof.avatar };
    // รอให้เขียนเสร็จจริงทั้งคู่ — ไม่ยิงทิ้งแบบเดิม (ผู้ใช้กดเมนูอื่นต่อแล้วคำขอถูกยกเลิกกลางทาง)
    const งานโปรไฟล์ = userProfile.save(cleanProf)
      .catch(() => แจ้งพลาด("บันทึกข้อมูลไม่สำเร็จ — รูปอาจมีขนาดใหญ่เกินไป"));
    // ข้อมูลบริษัท/โลโก้ = ของสาขา เขียนผ่าน repo · ล้มเหลวต้องบอก ไม่ใช่เงียบแล้วจอขึ้นว่าบันทึกแล้ว
    const งานบริษัท = dealerCfg.save({ issuer: form, logo })
      .catch(e => แจ้งพลาด("บันทึกข้อมูลบริษัทไม่สำเร็จ: " + friendlyError(e)));
    // (สัญญาณ "bpms-company-updated" ถูกเอาออก 11 ส.ค. 69 — ไม่เคยมีใครรับฟังเลยทั้งโปรเจกต์
    //  ส่งไปก็ไม่เกิดอะไรขึ้น · PROFILE_UPDATED_EVENT ข้างล่างมีคนฟังจริง จึงเก็บไว้)
    await Promise.all([งานโปรไฟล์, งานบริษัท]);
    window.dispatchEvent(new Event(PROFILE_UPDATED_EVENT));
    setBaseline(JSON.stringify({ form, logo, prof }));
  }, [form, logo, prof, session.dealerCode, session.name, ตรวจบังคับ]);
  async function uploadAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // ให้เลือกไฟล์เดิมซ้ำได้หลังถูกปฏิเสธ
    if (!file) return;
    try {
      const url = await fileToResizedDataURL(file, 256);
      setProf(p => ({ ...p, avatar: url }));
    } catch (err) { แจ้งพลาด(err instanceof Error ? err.message : "ใช้ไฟล์นี้เป็นรูปประจำตัวไม่ได้"); }
  }
  const dirty = baseline !== "" && JSON.stringify({ form, logo, prof }) !== baseline;
  const reset = useCallback(() => {
    if (!baseline) return;
    try { const b = JSON.parse(baseline); setForm(b.form); setLogo(b.logo); setProf(b.prof); } catch {}
  }, [baseline]);
  useReport(useMemo(() => ({ dirty, save, reset }), [dirty, save, reset]));

  const roleLabel = ROLE_LABEL[session.role] ?? "ผู้ใช้งาน";
  // ชื่อบัญชีต้องตรงกับ "ชื่อบริษัท" ที่กรอกไว้ในหน้าเดียวกันเสมอ (บอสสั่ง 13 ส.ค. 69)
  //   เดิมเอาชื่อสาขาจากระบบมาก่อน → หัวการ์ดขึ้นชื่อหนึ่ง แต่ช่องชื่อบริษัทข้างล่างเป็นอีกชื่อ
  //   ทั้งที่เป็นบริษัทเดียวกัน · ดีลเลอร์แก้ชื่อบริษัทแล้วหัวการ์ดไม่ขยับตาม เหมือนแก้ไม่ติด
  //   ยังไม่ได้กรอกชื่อบริษัท ค่อยตกไปใช้ชื่อสาขาที่สำนักงานใหญ่ตั้งไว้
  const accountName = form.company.trim() || session.dealerName || session.dealerCode;
  const initial = accountName.charAt(0).toUpperCase();
  const sec: React.CSSProperties = { display: "flex", alignItems: "center", gap: 7, fontSize: "0.72rem", fontWeight: 800, color: "#003366", letterSpacing: "0.05em", marginBottom: 14, textTransform: "uppercase" };

  return (
    <>
      <div className="card-header">
        <div>
          <div className="card-title">บัญชีดีลเลอร์</div>
          {/* คำอธิบายกำกับใต้หัวข้อถูกเอาออกทั้งระบบ (บอสสั่ง 27 ส.ค. 69) */}
        </div>
      </div>
      <div className="card-body">
        {/* ── ตัวตนบัญชี: รูป + ชื่อ + ตำแหน่ง (ชิดซ้าย) ── */}
        <div style={{ display: "flex", alignItems: "center", gap: 18, marginBottom: 22, paddingBottom: 20, borderBottom: "1px solid #f1f5f9" }}>
          <div style={{ position: "relative", flexShrink: 0 }}>
            {prof.avatar
              ? <img src={prof.avatar} alt="" style={{ width: 84, height: 84, borderRadius: "50%", objectFit: "cover", boxShadow: "0 3px 10px rgba(0,51,102,.22)" }} />
              : <div style={{ width: 84, height: 84, borderRadius: "50%", background: "linear-gradient(135deg,#003366,#0a4d8c)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "1.9rem", fontWeight: 900, boxShadow: "0 3px 10px rgba(0,51,102,.22)" }}>{initial}</div>}
            <button onClick={() => avatarRef.current?.click()} title="เปลี่ยนรูปถ่าย"
              style={{ position: "absolute", bottom: -1, right: -1, width: 28, height: 28, borderRadius: "50%", background: "#fff", border: "1px solid #e5e7eb", boxShadow: "0 2px 6px rgba(0,0,0,.15)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "#003366" }}>
              <Camera size={14} />
            </button>
            <input ref={avatarRef} type="file" accept="image/*" aria-label="แนบรูปประจำตัว" onChange={uploadAvatar} style={{ display: "none" }} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={{ fontSize: "1.15rem", fontWeight: 800, color: "#2D2D2D" }}>{accountName}</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: "0.65rem", fontWeight: 700, color: "#003366", background: "#eef3f8", border: "1px solid #dce5f0", borderRadius: 999, padding: "3px 10px" }}>
                <ShieldCheck size={11} /> {roleLabel}
              </span>
            </div>
            <div style={{ fontSize: "0.72rem", color: "#8a929c", marginTop: 3 }}>ผู้ดูแลบัญชี: {prof.name || session.name}{session.dealerCode ? ` · รหัสดีลเลอร์ ${session.dealerCode}` : ""}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 10 }}>
              <button onClick={() => avatarRef.current?.click()} style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", cursor: "pointer", color: "#003366", fontSize: "0.74rem", fontWeight: 700, padding: 0, fontFamily: "inherit" }}>
                <RotateCcw size={13} /> เปลี่ยนรูปถ่าย
              </button>
              {prof.avatar && (
                <button onClick={() => setProf(p => ({ ...p, avatar: "" }))} style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", cursor: "pointer", color: "#dc2626", fontSize: "0.74rem", fontWeight: 700, padding: 0, fontFamily: "inherit" }}>
                  <Trash2 size={13} /> ลบรูป
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ── ข้อมูลบริษัท ── */}
        <div style={sec}><Building2 size={14} /> ข้อมูลบริษัท (ออกในนามดีลเลอร์)</div>
        <div className="form-2col" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 14, marginBottom: 14 }}>
          <div>
            <FieldLabel htmlFor="is-company" required>ชื่อบริษัท</FieldLabel>
            <input id="is-company" className="form-input" value={form.company} onChange={e => set("company", e.target.value)} placeholder="บริษัท ตัวอย่าง จำกัด" {...บังคับ.ผูก("company")} />
            <FieldError>{บังคับ.ผิด.company}</FieldError>
          </div>
          <div>
            <FieldLabel htmlFor="is-tax" required>เลขประจำตัวผู้เสียภาษี</FieldLabel>
            {/* ⚠️ ตัวอย่างเลขต้องมี X (แก้ 10 ส.ค. 69) — เดิมเป็น "0105555000000" ซึ่งเป็นตัวเลข 13 หลัก
                ครบรูปแบบ อ่านผ่าน ๆ แล้วแยกไม่ออกว่าเป็นค่าตัวอย่างหรือเลขที่กรอกไว้แล้ว
                และต้องเขียนเหมือนฝั่งสำนักงานใหญ่ (CompanyPanel) — ช่องเดียวกันห้ามมี 2 รูปแบบ */}
            {/* ไม่มีเลข (บุคคลธรรมดา/ยังไม่จด) ใส่ "-" ได้ — formatTaxId กลืนขีดทิ้ง จึงรับ "-" ตรง ๆ ก่อน (บอสสั่ง 4 พ.ย. 69) */}
            <input id="is-tax" className="form-input" inputMode="numeric" value={form.taxId} onChange={e => set("taxId", e.target.value.trim() === "-" ? "-" : formatTaxId(e.target.value))} placeholder="0-1055-XXXXX-XX-X" {...บังคับ.ผูก("taxId")} />
            <FieldError>{บังคับ.ผิด.taxId}</FieldError>
          </div>
          <div>
            <label className="form-label">อีเมลบริษัท</label>
            <input className="form-input" type="email" value={form.email} onChange={e => set("email", e.target.value)} placeholder="info@example.test" />
          </div>
          <div>
            <FieldLabel htmlFor="is-phone" required>โทรศัพท์บริษัท</FieldLabel>
            {/* เติมขีดให้เองระหว่างพิมพ์ — เดิมพิมพ์ 222555205 แล้วเก็บติดกันแบบนั้น
                หน้าอื่นที่แสดงเบอร์ทั้งระบบใช้รูปแบบมีขีด สองแบบปนกันแล้วอ่านยากและค้นไม่เจอ */}
            <input id="is-phone" className="form-input" inputMode="tel" value={form.phone} onChange={e => set("phone", formatPhone(e.target.value))} placeholder="0XX-XXX-XXXX" {...บังคับ.ผูก("phone")} />
            <FieldError>{บังคับ.ผิด.phone}</FieldError>
          </div>
          <div style={{ gridColumn: "1/-1" }}>
            <label className="form-label">เว็บไซต์</label>
            <input className="form-input" value={form.website} onChange={e => set("website", e.target.value)} placeholder="www.example.co.th" />
          </div>
        </div>
        <div style={{ marginBottom: 20 }}>
          <FieldLabel htmlFor="is-address" required>ที่อยู่</FieldLabel>
          {(() => { const ผ = บังคับ.ผูก("address"); return (
          <textarea id="is-address" className="form-textarea" value={form.address} rows={3}
            onChange={e => set("address", e.target.value)}
            placeholder="ที่อยู่เต็ม รวมจังหวัดและรหัสไปรษณีย์" {...ผ} style={{ resize: "vertical", ...(ผ.style ?? {}) }} />); })()}
          <FieldError>{บังคับ.ผิด.address}</FieldError>
        </div>

        {/* ── ข้อมูลบัญชี — ดีลเลอร์แก้อีเมล/รหัสผ่านเองได้ (บอสสั่ง 28 ส.ค. 69) ──
             เดิมล็อกไว้ให้สำนักงานใหญ่จัดการอย่างเดียว · กติกาโควตา/การขออนุมัติอยู่ใน DealerAccountCard
             และถูกบังคับจริงที่เซิร์ฟเวอร์ (ไม่ใช่แค่ซ่อนปุ่ม) */}
        {/* หน้าตั้งค่าโชว์แค่ "บัญชีที่ใช้อยู่" (อีเมลเท่านั้น) — การแก้ไปทำที่หน้าบัญชีแยก */}
        <DealerAccountSummary dealerCode={session.dealerCode} currentEmail={prof.email}
          onOpen={() => router.push("/settings/account")} />
      </div>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// DOCUMENT SETTINGS TAB
// ─────────────────────────────────────────────────────────────────────────────
const DOCUMENT_KEY = "dealer_document_settings";
type DocumentSettings = {
  quotePrefix: string;
  autoYear: boolean;   // ออกปีในเลขที่อัตโนมัติ (Q-{ปีปัจจุบัน}-) แทนการพิมพ์เอง
  runningNumber: number;
  vatPercent: number;
  /** อัตราภาษีหัก ณ ที่จ่ายตั้งต้นของสาขา (%) — ใช้เป็นค่าเริ่มต้นตอนออกใบ
   *  ดีลเลอร์ยังเปิด/ปิดและแก้อัตรารายใบได้เสมอ (บอสสั่ง 28 ส.ค. 69) */
  whtPercent: number;
  validityDays: number;    // อายุใบเสนอราคา (วัน) → วันหมดอายุเริ่มต้น
  termsAndConditions: string;
  header: string;
  footer: string;
  stamp: string;
  signature: string;
};
const DOC_DEFAULT: DocumentSettings = {
  quotePrefix:         "Q-", // รหัสสาขา+ปี+เลขรันต่อท้ายเสมอที่ฝั่งสร้างใบ (ไม่ใช่ค่าที่พิมพ์ตรงๆ อีกต่อไป)
  autoYear:            true,
  runningNumber:       1101,
  vatPercent:          7,
  whtPercent:          3,
  validityDays:        30,
  termsAndConditions:
    "ยืนราคา 30 วัน นับจากวันที่ออกใบเสนอราคา\n" +
    "บริษัทขอสงวนสิทธิ์เปลี่ยนแปลงราคาโดยไม่แจ้งล่วงหน้า\n" +
    "การยืนยันการสั่งซื้อจะมีผลเมื่อได้รับเงินมัดจำเท่านั้น",
  header:    "",
  footer:    "ขอบคุณที่ไว้วางใจบริษัทของเรา",
  stamp:     "",
  signature: "",
};

function ImageUploadBox({
  label, hint, value, onChange,
}: { label: string; hint: string; value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // ให้เลือกไฟล์เดิมซ้ำได้หลังถูกปฏิเสธ
    if (!file) return;
    try { onChange(await fileToResizedDataURL(file, 320)); } // ย่อก่อนเก็บ กัน quota เต็ม
    catch (err) { แจ้งพลาด(err instanceof Error ? err.message : "ใช้ไฟล์นี้เป็นรูปไม่ได้"); }
  }
  return (
    <div>
      <label className="form-label">{label}</label>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ width: 80, height: 80, border: "2px dashed #e5e7eb", borderRadius: 10,
          background: "#f8fafc", display: "flex", alignItems: "center", justifyContent: "center",
          overflow: "hidden", flexShrink: 0 }}>
          {value
            ? <img src={value} alt={label} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
            : <span style={{ fontSize: "0.65rem", color: "#9ca3af", textAlign: "center", lineHeight: 1.4, padding: "0 6px" }}>{hint}</span>}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <button className="btn btn-secondary btn-sm" onClick={() => ref.current?.click()}>
            <Upload size={13} /> แนบรูป
          </button>
          {value && (
            <button className="btn btn-ghost btn-sm" onClick={() => onChange("")}>ลบ</button>
          )}
          <span style={{ fontSize: "0.65rem", color: "#9ca3af" }}>PNG, JPG · โปร่งใสได้</span>
        </div>
      </div>
      <input ref={ref} type="file" accept="image/*" aria-label="แนบรูป" style={{ display: "none" }} onChange={upload} />
    </div>
  );
}

function DocumentsTab() {
  const [doc, setDoc] = useState<DocumentSettings>(DOC_DEFAULT);
  // % บวกตั้งต้นของสาขา (ย้ายมาจากหน้าแม่แบบ — เอาแม่แบบออกทั้งระบบ 16 ต.ค. 69)
  //   อ่านผ่าน markupPctOf → ค่าเดิมที่เคยตั้งรายแม่แบบไม่หาย · บันทึกเป็น pricing.defaultPct (byTemplate เดิมคงไว้ในฐาน)
  const [pct, setPct] = useState(0);
  const [baseline, setBaseline] = useState(""); // สแนปช็อตค่าที่บันทึกล่าสุด → ใช้เทียบ dirty
  const dealerCfg = useDealerSettings(); // ตั้งค่าเอกสารของสาขา รวม % VAT (ผ่าน repo)
  const currentDealer = useCurrentDealer(); // รหัสสาขาที่ล็อกอิน — ใช้ประกอบคำนำหน้าเลขที่

  // ตั้งค่าเอกสารของสาขา อ่านผ่าน repo — เดิมอยู่ใน localStorage เครื่องเดียว
  useEffect(() => {
    if (!dealerCfg.loaded) return;
    // quotePrefix บังคับกลับเป็นค่าคงที่ของระบบเสมอ — ช่องนี้ล็อกแล้ว ค่าที่เคยพิมพ์ทับไว้ใน DB
    // (เช่น "Q-CNX-2026-") ต้องไม่ถูกอ่านกลับมาใช้ ไม่งั้นบันทึกครั้งถัดไปจะพาค่าเสียกลับลงไปอีก
    const d = { ...DOC_DEFAULT, ...dealerCfg.settings.document, quotePrefix: QUOTE_PREFIX } as DocumentSettings;
    const p = markupPctOf(dealerCfg.settings.pricing);
    setDoc(d);
    setPct(p);
    setBaseline(JSON.stringify({ d, p }));
  }, [dealerCfg.loaded, dealerCfg.settings]);

  function set<K extends keyof DocumentSettings>(k: K, v: DocumentSettings[K]) {
    setDoc(p => ({ ...p, [k]: v }));
  }

  const pricingเดิม = dealerCfg.settings.pricing;
  // % ภาษีต้องอยู่ 0–100 (รอบที่ 1 ข้อ 1 · 30 พ.ย. 69 บอส: "หน้าเว็บต้องเตือน ห้ามแก้ค่าเองเงียบ ๆ" · ฐานกันซ้ำ ใบ 0306)
  //   เดิมช่องบีบ -5 → 0 เงียบ ๆ แล้วบันทึกได้ · ตอนนี้ค่าที่พิมพ์คงตามจริง ขึ้นข้อความใต้ช่อง และปุ่มบันทึกไม่บันทึก
  const ภาษีผิด = (n: number, ชื่อ: string) => Number.isFinite(n) && n >= 0 && n <= 100 ? null : `${ชื่อ}ต้องอยู่ระหว่าง 0–100%`;
  const vatผิด = ภาษีผิด(doc.vatPercent, "VAT ");
  const whtผิด = ภาษีผิด(doc.whtPercent, "ภาษีหัก ณ ที่จ่าย ");
  const save = useCallback(async (): Promise<void | false> => {
    if (vatผิด || whtผิด) {
      document.querySelector<HTMLInputElement>(vatผิด ? "#doc-vat" : "#doc-wht")?.focus();
      return false;
    }
    try {
      await dealerCfg.save({ document: doc, pricing: { ...pricingเดิม, defaultPct: pct } });
    } catch (e) {
      // ฐานปฏิเสธ = ยังไม่บันทึก — ไม่ขึ้น "บันทึกแล้ว" และคงค่าที่แก้ไว้ให้แก้ต่อ (เดิมยิงทิ้งแล้วตั้ง baseline ทันที)
      แจ้งพลาด("บันทึกตั้งค่าเอกสารไม่สำเร็จ: " + friendlyError(e));
      return false;
    }
    setBaseline(JSON.stringify({ d: doc, p: pct }));
    // dep ต้องเป็น dealerCfg.save (useCallback ที่เสถียร) ไม่ใช่ dealerCfg ทั้งก้อน
    // เพราะ hook คืน object ใหม่ทุกเรนเดอร์ → save ใหม่ทุกเรนเดอร์ → useMemo/useReport ยิงซ้ำ = เรนเดอร์วนไม่จบ
  }, [doc, pct, pricingเดิม, dealerCfg.save, vatผิด, whtผิด]);
  const dirty = baseline !== "" && JSON.stringify({ d: doc, p: pct }) !== baseline;
  const reset = useCallback(() => {
    if (!baseline) return;
    try { const b = JSON.parse(baseline) as { d: DocumentSettings; p: number }; setDoc(b.d); setPct(b.p); } catch {}
  }, [baseline]);
  useReport(useMemo(() => ({ dirty, save, reset }), [dirty, save, reset]));

  // คำนำหน้าที่ระบบล็อกไว้ = Q-{รหัสสาขา}-{ปีปัจจุบัน}- (แหล่งเดียวกับตอนออกเลขจริงที่ RPC/LocalAdapter)
  // ตัวอย่างเลขที่ = คำนำหน้าล็อก + เลขรัน 4 หลัก — ต้องหน้าตาเหมือนใบที่ออกจริงเป๊ะ
  // เดิมโชว์ doc.quotePrefix + เลขรันเฉย ๆ → สาขาที่พิมพ์คำนำหน้าเองเห็นตัวอย่างไม่ตรงกับเลขที่ได้จริง
  const lockedPrefix = quoteNoPrefix(currentDealer.code);
  // เลขที่ถัดไป = เลขจริงจากตัวนับของสาขาที่ฐาน (ใบ 0307 · รอบที่ 1 ข้อ 10 · 30 พ.ย. 69) — ยังไม่ได้/อ่านไม่ได้ = "—"
  //   เดิมเอา doc.runningNumber (ค่าตั้งต้น 1001/1101 ที่ระบบไม่เคยใช้ออกเลข) มาต่อ → ขึ้น Q-SKN-2026-1001 ทั้งที่ใบถัดไปจริงคือ 0002
  const [previewNo, setPreviewNo] = useState<string | null>(null);
  useEffect(() => {
    let ยังอยู่ = true;
    setPreviewNo(null);
    quotationsRepo.nextNumberPreview(currentDealer.code)
      .then(n => { if (ยังอยู่) setPreviewNo(n); }, () => { if (ยังอยู่) setPreviewNo(null); });
    return () => { ยังอยู่ = false; };
  }, [currentDealer.code]);

  return (
    <>
      <div className="card-header">
        <div>
          <div className="card-title">ตั้งค่าใบเสนอราคา</div>
          {/* คำอธิบายกำกับใต้หัวข้อถูกเอาออกทั้งระบบ (บอสสั่ง 27 ส.ค. 69) */}
        </div>
      </div>
      <div className="card-body" style={{ display: "flex", flexDirection: "column", gap: 22 }}>

        {/* ฟอร์มตั้งค่าใบเสนอราคา (บอสสั่ง 19 พ.ย. 69 "แก้หน้าฟอร์มก่อน" · "ช่องให้ดี"): 2 กลุ่ม กริดเดียวกันทั้งฟอร์ม (auto-fill ขั้นต่ำ 170px)
              · เลขที่ใบเสนอราคา: คำนำหน้าเลขที่ (ล็อก · ระบบออกให้) | ตัวอย่างเลขที่ถัดไป (กล่องสูงเท่าช่อง แถวเดียวกัน)
              · ราคาและภาษี: VAT · หัก ณ ที่จ่าย · % บวกตั้งต้น · อายุใบเสนอราคา — 4 ช่องกว้างเท่ากัน แถวเดียว (จอแคบ 2×2 / เรียงลง)
              ป้ายบรรทัดเดียวทุกช่อง (ข้อความป้ายเดิม ไม่ย่อ — รอบตรวจ deploy29 dealer-required-fields: ป้ายเดิมต้องคงถ้าบอสไม่ได้สั่ง) · ช่องตัวเลขตัวกลางไม่มีลูกศร มีหน่วยท้ายช่อง (% / วัน)
              เดิม: คำนำหน้า + VAT + หัก ณ ที่จ่าย + % บวก ปนแถวเดียว (VAT/หัก ณ ที่จ่ายแคบ ป้ายตกบรรทัด · % บวกยืดเต็ม) · ตัวอย่างเลขที่ห้อยใต้ · อายุใบลอยแถวถัดไป */}
        {(() => {
          const กริด: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 12, alignItems: "end" };
          const หัวกลุ่ม = (t: string) => <div style={{ fontSize: "0.72rem", fontWeight: 800, color: "#003366", letterSpacing: "0.05em", marginBottom: 10, textTransform: "uppercase" }}>{t}</div>;
          const ป้าย: React.CSSProperties = { whiteSpace: "nowrap" };
          return (
            <>
              <div data-doc-group="numbering">
                {หัวกลุ่ม("เลขที่ใบเสนอราคา")}
                <div style={กริด}>
                  <div>
                    <label className="form-label" style={{ ...ป้าย, display: "flex", alignItems: "center", gap: 5 }}>
                      คำนำหน้าเลขที่ <Lock size={11} style={{ color: "#9ca3af" }} />
                    </label>
                    <div className="form-input" data-testid="quote-prefix" style={{ fontFamily: "monospace", background: "#f8fafc", color: "#6b7280",
                      display: "flex", alignItems: "center", cursor: "not-allowed", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                      title="รูปแบบเลขที่กำหนดโดยระบบ — แก้ไม่ได้">
                      {lockedPrefix}
                    </div>
                  </div>
                  <div>
                    <div className="form-label" style={ป้าย}>ตัวอย่างเลขที่ถัดไป</div>
                    <div className="form-input" data-testid="quote-next-no" style={{ fontFamily: "monospace", fontWeight: 800, color: "#003366", background: "#f0f4fa",
                      borderColor: "#dce5f0", display: "flex", alignItems: "center", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{previewNo ?? "—"}</div>
                  </div>
                </div>
              </div>
              <div data-doc-group="pricing" className="doc-rate-wrap">
                {หัวกลุ่ม("ราคาและภาษี")}
                {/* 4 / 2 / 1 ช่องต่อแถวตามความกว้างกล่อง (globals.css .doc-rate-grid) — เดิม auto-fill ได้ 3 + 1 ค้าง (deploy29) */}
                <div data-doc-rates className="doc-rate-grid">
                  <div data-doc-rate="vat">
                    {/* เดิมล็อกไว้ให้สำนักงานใหญ่กำหนดทั้งเครือ · บอสสั่งเปิดให้ดีลเลอร์ตั้งเอง (7 ส.ค. 69) · ใบที่ออกไปแล้วไม่กระทบ (ทุกใบตรึง % VAT ไว้ตั้งแต่ตอนสร้าง) */}
                    <FieldLabel htmlFor="doc-vat" required style={ป้าย}>ภาษีมูลค่าเพิ่ม (VAT) %</FieldLabel>
                    <NumberInput id="doc-vat" ariaLabel="ภาษีมูลค่าเพิ่ม (VAT) %" min={0} max={100} step="0.01" หน่วย="%" ไม่บีบค่า ผิด={!!vatผิด}
                      value={doc.vatPercent} onChange={n => set("vatPercent", n)} />
                    <FieldError id="doc-vat-err">{vatผิด}</FieldError>
                  </div>
                  <div data-doc-rate="wht">
                    {/* ภาษีหัก ณ ที่จ่าย — ค่าตั้งต้นของสาขาเท่านั้น (บอสสั่ง 28 ส.ค. 69) · ตอนออกใบยังเปิด/ปิดและแก้อัตรารายใบได้ */}
                    <label className="form-label" htmlFor="doc-wht" style={ป้าย}>ภาษีหัก ณ ที่จ่าย %</label>
                    <NumberInput id="doc-wht" ariaLabel="ภาษีหัก ณ ที่จ่าย %" min={0} max={100} step={0.5} หน่วย="%" ไม่บีบค่า ผิด={!!whtผิด}
                      value={doc.whtPercent} onChange={n => set("whtPercent", n)} />
                    <FieldError id="doc-wht-err">{whtผิด}</FieldError>
                  </div>
                  <div data-doc-rate="markup">
                    {/* % บวกตั้งต้น — ตั้งต้น % ของทุกบรรทัดตอนทำใบให้ลูกค้าจากใบ HQ (แก้รายบรรทัดได้) · ไม่มีเพดาน ไม่มีขั้นต่ำ (ห้ามใส่ตัวตรวจเทียบต้นทุน) */}
                    <label className="form-label" htmlFor="doc-markup" style={ป้าย}>% บวกตั้งต้น</label>
                    <NumberInput id="doc-markup" ariaLabel="% บวกตั้งต้น" step={0.5} หน่วย="%"
                      value={pct} onChange={n => setPct(n)} />
                  </div>
                  <div data-doc-rate="validity">
                    {/* อายุใบเสนอราคา (ดีลเลอร์ตั้งได้เอง) · ช่อง "เตือนก่อนหมดอายุ (วัน)" เอาออก 21 ต.ค. 69 — กระดิ่งเตือนเหลือ 3 วันตายตัว (ใบ 0231) */}
                    <FieldLabel htmlFor="doc-validity" required style={ป้าย}>อายุใบเสนอราคา (วัน)</FieldLabel>
                    <NumberInput id="doc-validity" ariaLabel="อายุใบเสนอราคา (วัน)" min={1} หน่วย="วัน"
                      value={doc.validityDays} onChange={n => set("validityDays", n)} />
                  </div>
                </div>
              </div>
            </>
          );
        })()}

        <div style={{ borderTop: "1px solid #f1f5f9", paddingTop: 18 }}>
          <div style={{ fontSize: "0.72rem", fontWeight: 800, color: "#003366", letterSpacing: "0.05em", marginBottom: 12,
            textTransform: "uppercase" }}>
            หัว / ท้าย เอกสาร
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div>
              <label className="form-label">หัวเอกสาร</label>
              <textarea className="form-textarea" value={doc.header} rows={2}
                onChange={e => set("header", e.target.value)}
                placeholder="ข้อความหัวเอกสาร (ถ้ามี)" style={{ resize: "vertical" }} />
            </div>
            <div>
              <label className="form-label">ท้ายเอกสาร</label>
              <textarea className="form-textarea" value={doc.footer} rows={2}
                onChange={e => set("footer", e.target.value)}
                placeholder="ข้อความท้ายเอกสาร" style={{ resize: "vertical" }} />
            </div>
          </div>
        </div>

        <div style={{ borderTop: "1px solid #f1f5f9", paddingTop: 18 }}>
          <div style={{ fontSize: "0.72rem", fontWeight: 800, color: "#003366", letterSpacing: "0.05em", marginBottom: 12,
            textTransform: "uppercase" }}>
            เงื่อนไขและข้อกำหนด
          </div>
          <textarea className="form-textarea" value={doc.termsAndConditions} rows={5}
            onChange={e => set("termsAndConditions", e.target.value)}
            placeholder="เงื่อนไขการชำระเงิน อายุใบเสนอราคา ข้อกำหนดอื่นๆ"
            style={{ resize: "vertical" }} />
        </div>

        <div style={{ borderTop: "1px solid #f1f5f9", paddingTop: 18 }}>
          <div style={{ fontSize: "0.72rem", fontWeight: 800, color: "#003366", letterSpacing: "0.05em", marginBottom: 12,
            textTransform: "uppercase" }}>
            ตราประทับและลายเซ็นดิจิทัล
          </div>
          <div className="form-2col" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 20 }}>
            <ImageUploadBox
              label="ตราประทับบริษัท"
              hint="แนบรูปตราประทับ"
              value={doc.stamp}
              onChange={v => set("stamp", v)}
            />
            <ImageUploadBox
              label="ลายเซ็นดิจิทัล"
              hint="แนบรูปลายเซ็น"
              value={doc.signature}
              onChange={v => set("signature", v)}
            />
          </div>
        </div>

      </div>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// RESPONSIBLE PERSONS TAB
// ─────────────────────────────────────────────────────────────────────────────
// รับ persons จาก localStorage แล้ว "จัด id ใหม่ให้ไม่ซ้ำ" (index+1) — กัน key ซ้ำจากข้อมูลเก่าที่เคยบันทึกผิด
// RP id ใช้เป็น React key/แก้-ลบภายในหน้านี้เท่านั้น (ลูกค้าเป้าหมาย/ลูกค้าอ้างด้วย "ชื่อ" ไม่ใช่ id) จึง reindex ได้ปลอดภัย
function reindexPersons(arr: unknown): ResponsiblePerson[] {
  if (!Array.isArray(arr)) return []; // ไม่มีข้อมูล = ว่าง (เดิมคืนพนักงานตัวอย่าง 5 คน)
  return arr.map((p: ResponsiblePerson, i) => ({ ...p, id: i + 1 }));
}

function PersonsTab() {
  const currentDealer = useCurrentDealer(); // พนักงานขายเป็นของสาขานี้ (multi-tenant)
  const คนบังคับ = useRequiredFields();   // ชื่อ-นามสกุล บังคับ (ตัวกลางช่องบังคับ · บอสสั่ง 4 พ.ย. 69) — ทั้งเพิ่มและแก้
  // เริ่มว่างเสมอ — เดิมตั้งต้นด้วยพนักงานตัวอย่าง 5 คน ถ้าโหลดพลาดแล้วผู้ใช้กดแก้/เพิ่ม
  // save() จะเขียนคนปลอมทั้ง 5 ลง DB จริง
  const [persons, setPersons] = useState<ResponsiblePerson[]>([]);
  const [editId,    setEditId]    = useState<number | null>(null);
  const [editName,  setEditName]  = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editAvatar, setEditAvatar] = useState<string | undefined>(undefined);
  const [adding,    setAdding]    = useState(false);
  const [newName,   setNewName]   = useState("");
  const [newTitle,  setNewTitle]  = useState("");
  const [newPhone,  setNewPhone]  = useState("");
  const [newEmail,  setNewEmail]  = useState("");
  const [newAvatar, setNewAvatar] = useState<string | undefined>(undefined);
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);

  // อ่านไฟล์รูป → ย่อขนาด (มาตรฐานกลาง imageResize) กัน localStorage เต็ม
  async function readAvatar(file: File | undefined, cb: (url: string) => void) {
    if (!file) return;
    try { cb(await fileToResizedDataURL(file, 128)); }
    catch (err) { แจ้งพลาด(err instanceof Error ? err.message : "ใช้ไฟล์นี้เป็นรูปไม่ได้"); }
  }

  useEffect(() => {
    // พนักงานขายของสาขานี้ — อ่านผ่าน repository (local: localStorage · supabase: DB · RLS สาขาตัวเอง)
    let alive = true;
    personsRepo.list({ dealerCode: currentDealer.code, isHQ: false })
      .then(list => { if (alive) setPersons(reindexPersons(list)); }).catch(e => logRepoRead("persons.list", e));
    return () => { alive = false; };
  }, [currentDealer.code]);

  function save(updated: ResponsiblePerson[]) {
    setPersons(updated);
    void personsRepo.save(updated, currentDealer.code); // แทนที่ทั้งชุดของสาขานี้
  }
  function startEdit(p: ResponsiblePerson) {
    setEditId(p.id); setEditName(p.name ?? ""); setEditTitle(p.title ?? "");
    setEditPhone(p.phone ?? ""); setEditEmail(p.email ?? ""); setEditAvatar(p.avatar);
  }
  function saveEdit() {
    if (!คนบังคับ.ตรวจ([{ key: "name", label: "ชื่อ-นามสกุล", value: editName }])) return;   // เดิมแก้ชื่อเป็นว่างแล้วบันทึกได้
    save(persons.map(p => p.id === editId
      ? { ...p, name: editName.trim(), title: editTitle, phone: editPhone, email: editEmail, avatar: editAvatar }
      : p));
    setEditId(null);
  }
  function toggleActive(id: number) { save(persons.map(p => p.id === id ? { ...p, active: !p.active } : p)); }
  function deletePerson(id: number) { save(persons.filter(p => p.id !== id)); setDeleteConfirmId(null); }
  function addPerson() {
    if (!คนบังคับ.ตรวจ([{ key: "name", label: "ชื่อ-นามสกุล", value: newName }])) return;
    const p: ResponsiblePerson = {
      id: Math.max(0, ...persons.map(x => x.id)) + 1, name: newName.trim(), title: newTitle.trim() || "เจ้าหน้าที่ขาย",
      phone: newPhone.trim(), email: newEmail.trim(), active: true, avatar: newAvatar,
    };
    save([p, ...persons]); // คนที่เพิ่มล่าสุดขึ้นบนสุด (บอสสั่ง 21 ก.ย. 69) — ลำดับที่บันทึก = ลำดับที่โหลดกลับมา
    setNewName(""); setNewTitle(""); setNewPhone(""); setNewEmail(""); setNewAvatar(undefined); setAdding(false);
  }

  // ปิดฟอร์ม (ทั้งโหมดเพิ่มและโหมดแก้ไข) — ต้องอยู่ระดับนี้เพื่อให้ตัวคุมการคลิกฉากหลังใช้ได้
  const ล้างผิดชื่อ = คนบังคับ.ล้าง;
  const closeForm = useCallback(() => {
    ล้างผิดชื่อ("name");
    if (editId !== null) { setEditId(null); return; }
    setAdding(false); setNewName(""); setNewTitle(""); setNewPhone(""); setNewEmail(""); setNewAvatar(undefined);
  }, [editId, ล้างผิดชื่อ]);
  // คลิกฉากหลังเพื่อปิด — แต่กันคลิกที่สองของดับเบิลคลิก และกันการลากข้อความออกนอกกล่อง
  const overlayProps = useOverlayClose(closeForm, adding || editId !== null);

  return (
    <>
      <div className="card-header">
        <div>
          <div className="card-title">ผู้รับผิดชอบ</div>
          {/* คำอธิบายกำกับใต้หัวข้อถูกเอาออกทั้งระบบ (บอสสั่ง 27 ส.ค. 69) */}
        </div>
        <button className="btn btn-primary btn-sm" onClick={() => setAdding(true)}><Plus size={14} /> เพิ่ม</button>
      </div>
      <div className="card-body" style={{ paddingTop: 0 }}>
        {/* ── ป๊อปอัพเพิ่ม/แก้ไขผู้รับผิดชอบ (ใช้ modal เดียวกัน) ── */}
        {(adding || editId !== null) && (() => {
          const isEdit = editId !== null;
          // coerce เป็นสตริงเสมอ — กัน input controlled/uncontrolled สลับกัน
          const name = (isEdit ? editName : newName) ?? "";
          const title = (isEdit ? editTitle : newTitle) ?? "";
          const phone = (isEdit ? editPhone : newPhone) ?? "";
          const email = (isEdit ? editEmail : newEmail) ?? "";
          const avatar = isEdit ? editAvatar : newAvatar;
          const setName = isEdit ? setEditName : setNewName;
          const setTitle = isEdit ? setEditTitle : setNewTitle;
          const setPhone = isEdit ? setEditPhone : setNewPhone;
          const setEmail = isEdit ? setEditEmail : setNewEmail;
          const setAvatar = isEdit ? setEditAvatar : setNewAvatar;
          const submit = isEdit ? saveEdit : addPerson;
          const close = closeForm;
          const onEnter = (e: React.KeyboardEvent) => { if (e.key === "Enter") submit(); };
          return (
            // แขวนที่ระดับหน้าเว็บ ไม่ฝังในการ์ด — ไม่งั้นอนิเมชันของการ์ดจะดึงตำแหน่งป๊อปอัพไปด้วย
            <ModalPortal>
            <div {...overlayProps} style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(45,45,45,.45)",
              display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
              <ModalCard onClose={close} label="ฟอร์มผู้รับผิดชอบ" className="modal-fit-auto" style={{ width: "100%", maxWidth: 460, background: "#fff", borderRadius: 18,
                overflow: "hidden", boxShadow: "0 24px 80px rgba(0,0,0,.28)" }}>
                {/* header */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 22px", background: "#003366" }}>
                  <div style={{ fontSize: "1rem", fontWeight: 800, color: "#fff", display: "flex", alignItems: "center", gap: 8 }}>
                    {isEdit ? <><Pencil size={16} strokeWidth={2.5} /> แก้ไขผู้รับผิดชอบ</> : <><Plus size={17} strokeWidth={2.5} /> เพิ่มผู้รับผิดชอบ</>}
                  </div>
                  <button onClick={close} style={{ width: 32, height: 32, borderRadius: 9, border: "1px solid rgba(255,255,255,.2)",
                    background: "rgba(255,255,255,.1)", color: "#fff", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}><X size={15} /></button>
                </div>
                {/* body */}
                <div style={{ padding: "24px 22px" }}>
                  {/* avatar upload — กลาง · แบบเดียวกับกล่อง "เพิ่มผู้ใช้งาน HQ" (UsersPanel > UserDialog)
                      วงกลมทึบตัวอักษรแรกของชื่อ (ยังไม่พิมพ์ชื่อ = ไอคอนเพิ่มรูป) ไม่ใช่วงเส้นประ — เส้นประวงกลมเรนเดอร์เป็นจุด ๆ
                      ที่สั่นไหวตามระดับซูม/สเกลจอ ดูเหมือนภาพกระพริบ */}
                  <div style={{ display: "flex", justifyContent: "center", marginBottom: 20 }}>
                    <label title="เพิ่ม/เปลี่ยนรูปประจำตัว" style={{ cursor: "pointer", position: "relative", display: "inline-block" }}>
                      <input type="file" accept="image/*" style={{ display: "none" }}
                        onChange={e => { readAvatar(e.target.files?.[0], url => setAvatar(url)); e.target.value = ""; }} />
                      {avatar
                        ? <img src={avatar} alt="" style={{ width: 84, height: 84, borderRadius: "50%", objectFit: "cover", border: "3px solid #003366" }} />
                        : name.trim()
                        ? <span style={{ width: 84, height: 84, borderRadius: "50%", background: "#003366", color: "#fff",
                            display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: "2rem" }}>
                            {name.trim().charAt(0)}
                          </span>
                        // ยังไม่ได้พิมพ์ชื่อ = ยังไม่มีตัวอักษรให้แสดง — ใช้ไอคอน "เพิ่มรูป" ไม่ใช่ "?"
                        //   เดิมแสดงเครื่องหมายคำถามตัวโต ๆ บนวงกลมทึบ ซึ่งอ่านได้ว่า "รูปเสีย/โหลดไม่ขึ้น"
                        //   ทั้งที่เป็นแค่ฟอร์มเปล่า (ผู้ใช้แจ้ง 7 ส.ค. 69 · เห็นทั้งบนเครื่องและบนเว็บจริง)
                        : <span style={{ width: 84, height: 84, borderRadius: "50%", background: "#eef3f8", border: "2px solid #dce5f0",
                            display: "flex", alignItems: "center", justifyContent: "center", color: "#003366" }}>
                            <ImagePlus size={30} strokeWidth={1.8} />
                          </span>}
                      <span style={{ position: "absolute", right: 0, bottom: 2, width: 26, height: 26, borderRadius: "50%", background: "#003366",
                        border: "2px solid #fff", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff" }}><ImagePlus size={13} /></span>
                      {avatar && (
                        <button type="button" title="ลบรูป" aria-label="ลบรูป"
                          onClick={e => { e.preventDefault(); setAvatar(undefined); }}
                          style={{ position: "absolute", left: 0, bottom: 2, width: 24, height: 24, borderRadius: "50%", background: "#fff",
                            border: "1px solid #e5e7eb", display: "flex", alignItems: "center", justifyContent: "center", color: "#dc2626", cursor: "pointer" }}>
                          <X size={12} />
                        </button>
                      )}
                    </label>
                  </div>
                  <div className="form-2col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                    <div style={{ gridColumn: "1/-1" }}>
                      <FieldLabel htmlFor="ps-name" required>ชื่อ-นามสกุล</FieldLabel>
                      <input id="ps-name" className="form-input" value={name} autoFocus onChange={e => { คนบังคับ.ล้าง("name"); setName(e.target.value); }} {...คนบังคับ.ผูก("name")}
                        placeholder="เช่น สมชาย เชียงใหม่" onKeyDown={onEnter} />
                      <FieldError>{คนบังคับ.ผิด.name}</FieldError>
                    </div>
                    <div>
                      <label className="form-label">ตำแหน่ง</label>
                      <input className="form-input" value={title} onChange={e => setTitle(e.target.value)}
                        placeholder="เจ้าหน้าที่ขาย" onKeyDown={onEnter} />
                    </div>
                    <div>
                      <label className="form-label">โทรศัพท์</label>
                      <input className="form-input" inputMode="tel" value={phone} onChange={e => setPhone(formatPhone(e.target.value))}
                        placeholder="0XX-XXX-XXXX" onKeyDown={onEnter} />
                    </div>
                    <div style={{ gridColumn: "1/-1" }}>
                      <label className="form-label">อีเมล</label>
                      <input className="form-input" type="email" value={email} onChange={e => setEmail(e.target.value)}
                        placeholder="name@dealer.example" onKeyDown={onEnter} />
                    </div>
                  </div>
                </div>
                {/* footer */}
                <div style={{ padding: "14px 22px", borderTop: "1px solid #e5e7eb", background: "#fafafa",
                  display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <button className="btn btn-secondary btn-md" onClick={close}>ยกเลิก</button>
                  {/* กดได้เสมอ — ชื่อว่าง = ฟ้องที่ช่อง (ไม่ใช่ปุ่มเทาเงียบ ๆ) */}
                  <button className="btn btn-primary btn-md"
                    onClick={submit}><Check size={14} strokeWidth={2.5} /> บันทึก</button>
                </div>
              </ModalCard>
            </div>
            </ModalPortal>
          );
        })()}

        <div className="table-wrap" style={{ border: "1px solid #e5e7eb", borderRadius: 12, overflow: "hidden" }}>
          <table>
            <colgroup>
              <col style={{ width: "24%" }} />
              <col style={{ width: "16%" }} />
              <col style={{ width: "14%" }} />
              <col style={{ width: "20%" }} />
              <col style={{ width: "10%" }} />
              <col style={{ width: "16%" }} />
            </colgroup>
            <thead>
              <tr>
                <th>ชื่อ-นามสกุล</th>
                <th>ตำแหน่ง</th>
                <th>โทรศัพท์</th>
                <th>อีเมล</th>
                <th style={{ width: 110 }}>สถานะ</th>
                <th className="num" style={{ width: 160 }}>จัดการ</th>
              </tr>
            </thead>
            <tbody>
              {persons.map(p => (
                <tr key={p.id}>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      {p.avatar
                        ? <img src={p.avatar} alt="" style={{ width: 34, height: 34, borderRadius: "50%", objectFit: "cover", flexShrink: 0, opacity: p.active ? 1 : 0.5 }} />
                        : <div style={{ width: 34, height: 34, borderRadius: "50%", background: p.active ? "#003366" : "#9ca3af",
                            flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <span style={{ color: "#fff", fontSize: "0.72rem", fontWeight: 800 }}>{p.name.charAt(0)}</span>
                          </div>}
                      <span style={{ fontWeight: 600, color: p.active ? "#2D2D2D" : "#9ca3af" }}>{p.name}</span>
                    </div>
                  </td>
                  <td><span style={{ fontSize: "0.8rem", color: "#6b7280" }}>{p.title}</span></td>
                  <td><span style={{ fontSize: "0.8rem", color: "#6b7280" }}>{p.phone || "—"}</span></td>
                  <td><span style={{ fontSize: "0.8rem", color: "#6b7280" }}>{p.email || "—"}</span></td>
                  <td>
                    <button onClick={() => toggleActive(p.id)} className="badge"
                      style={{ border: "none", cursor: "pointer", fontFamily: "inherit",
                        background: p.active ? "#e5faf0" : "#f0f0f5",
                        color: p.active ? "#059669" : "#9ca3af" }}>
                      <span style={{ width: 7, height: 7, borderRadius: "50%", display: "inline-block",
                        background: p.active ? "#059669" : "#C0C0C0" }} />
                      {p.active ? "เปิดใช้งาน" : "ปิดใช้งาน"}
                    </button>
                  </td>
                  <td className="num">
                    {deleteConfirmId === p.id ? (
                      <div style={{ display: "flex", gap: 4, justifyContent: "flex-end", alignItems: "center" }}>
                        <span style={{ fontSize: "0.65rem", color: "#dc2626", fontWeight: 600 }}>ยืนยันลบ?</span>
                        <button className="btn btn-danger btn-sm" onClick={() => deletePerson(p.id)}>ลบ</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => setDeleteConfirmId(null)}><X size={13} /></button>
                      </div>
                    ) : (
                      <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => startEdit(p)}><Pencil size={13} /> แก้ไข</button>
                        <button className="btn btn-danger btn-sm" onClick={() => setDeleteConfirmId(p.id)}><Trash2 size={13} /></button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {persons.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ padding: "28px", textAlign: "center", color: "#9ca3af", fontSize: "0.8rem" }}>
                    ยังไม่มีผู้รับผิดชอบ — กด &quot;+ เพิ่ม&quot; เพื่อเริ่มต้น
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p style={{ fontSize: "0.72rem", color: "#9ca3af", marginTop: 10 }}>
          ผู้รับผิดชอบ <strong>ไม่ใช่ผู้ใช้ระบบ · เข้าระบบไม่ได้</strong> — ใช้สำหรับเลือกตอนสร้างลูกค้าเป้าหมายเท่านั้น
        </p>
      </div>
    </>
  );
}


// ─────────────────────────────────────────────────────────────────────────────
// กฎดูแลลูกค้าเป้าหมาย — เดิมอยู่ในแท็บ "การแจ้งเตือน" คู่กับสวิตช์เปิด/ปิดแจ้งเตือนรายหมวด
// 21 ต.ค. 69 (รอบ 4) สวิตช์เอาออก: แจ้งเตือนมาจากตารางกลางที่ฐาน กระดิ่ง/อีเมลตายตัวตามเรื่อง (ใบ 0231)
// การ์ดนี้ยังใช้อยู่ (การ์ด "ต้องติดตามด่วน" ของดีลเลอร์ + เกณฑ์รายสาขาที่ HQ อ่าน) จึงย้ายมาเป็นแท็บของตัวเอง
// ─────────────────────────────────────────────────────────────────────────────
function LeadRulesTab() {
  const [savedRules, setSavedRules] = useState<LeadRules>(DEFAULT_LEAD_RULES);
  const [rulesDraft, setRulesDraft] = useState<LeadRules>(DEFAULT_LEAD_RULES);
  const editedRef = useRef(false);
  const rulesDraftRef = useRef(rulesDraft); rulesDraftRef.current = rulesDraft;
  const savedRulesRef = useRef(savedRules); savedRulesRef.current = savedRules;
  const currentDealer = useCurrentDealer(); // สาขาที่ล็อกอิน — กฎเป็นของสาขานี้
  useEffect(() => {
    // กฎดูแลลูกค้าเป้าหมาย — อ่านผ่าน repository (local: localStorage · supabase: DB) · ผู้ใช้เริ่มแก้แล้ว อย่าทับ
    settingsRepo.getLeadRulesMap().then(map => {
      const r = leadRulesOf(map, currentDealer.code);
      setSavedRules(r);
      if (!editedRef.current) setRulesDraft(r);
    }).catch(e => logRepoRead("settings.getLeadRulesMap", e));
  }, [currentDealer.code]);

  const dirty = JSON.stringify(rulesDraft) !== JSON.stringify(savedRules);
  const save = useCallback(() => {
    const nextRules = rulesDraftRef.current;
    void settingsRepo.saveLeadRules(currentDealer.code, nextRules); // local: ยิง event ให้หน้าอื่นอัปเดตทันที · supabase: RLS dealer-own
    editedRef.current = false;
    setSavedRules(nextRules);
  }, [currentDealer.code]);
  const reset = useCallback(() => {
    editedRef.current = false;
    setRulesDraft(savedRulesRef.current);
  }, []);
  useReport(useMemo(() => ({ dirty, save, reset }), [dirty, save, reset]));

  const setRule = useCallback((k: keyof LeadRules, n: number) => {
    editedRef.current = true;
    setRulesDraft(p => ({ ...p, [k]: n }));
  }, []);

  return <LeadRulesCard draft={rulesDraft} set={setRule} />;
}

// ─── กฎการดูแลลูกค้าเป้าหมายของสาขานี้ ────────────────────────────────────────
// ย้ายมาจาก /hq/settings ตามคำสั่ง — เดิม HQ ตั้งค่าเดียวบังคับทุกสาขา ("ดีลเลอร์แก้เองไม่ได้")
// ตอนนี้ดีลเลอร์แต่ละสาขาตั้งเอง เก็บแยกด้วยรหัสสาขา (key: dealer_lead_rules)
// ⚠️ ค่านี้กระทบหน้า HQ ด้วย — HQ อ่านเกณฑ์ของแต่ละสาขามาคิดทีละใบ (useLeadRulesOf)
function LeadRulesCard({ draft, set }: { draft: LeadRules; set: (k: keyof LeadRules, n: number) => void }) {
  const currentDealer = useCurrentDealer(); // ชื่อ/รหัสสาขาที่ล็อกอิน (แสดงบนหัวการ์ด)
  const num = (value: number, on: (n: number) => void, unit: string) => (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <NumberInput min={1} ariaLabel="จำนวนวัน" style={{ textAlign: "right", fontWeight: 700 }}
        value={value} onChange={on} />
      <span style={{ fontSize: "0.72rem", color: "#6b7280", whiteSpace: "nowrap" }}>{unit}</span>
    </div>
  );
  const row = (label: string, desc: string, node: React.ReactNode) => (
    <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap", padding: "13px 0", borderTop: "1px solid var(--border,#f1f5f9)" }}>
      <div style={{ flex: "1 1 220px", minWidth: 0 }}>
        <div style={{ fontSize: "0.84rem", fontWeight: 700, color: "#2D2D2D" }}>{label}</div>
        <div style={{ fontSize: "0.72rem", color: "#6b7280", marginTop: 2 }}>{desc}</div>
      </div>
      <div style={{ flex: "0 0 340px", maxWidth: "100%" }}>{node}</div>
    </div>
  );

  return (
    <div>
      <div className="card-header">
        <div>
          <div className="card-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ color: "var(--primary)", display: "flex" }}><Scale size={19} /></span>กฎการดูแลลูกค้าเป้าหมาย
          </div>
          {/* คำอธิบายกำกับใต้หัวข้อถูกเอาออกทั้งระบบ (บอสสั่ง 27 ส.ค. 69) */}
        </div>
      </div>
      <div className="card-body">
        {row("ต้องมีผู้รับผิดชอบภายใน", "ลูกค้าเป้าหมายใหม่ที่ยังไม่มีผู้รับผิดชอบเกินกำหนด → ขึ้นการ์ดเตือน",
          num(draft.unassignedAlertHours, n => set("unassignedAlertHours", n), "ชั่วโมง"))}
        {row("เตือนเมื่อลูกค้าเป้าหมายไม่มีการติดต่อเกิน", "รายการที่ยังไม่ปิดและเงียบเกินกำหนด → ขึ้นป้าย “ต้องติดตามด่วน”",
          num(draft.followUpAlertDays, n => set("followUpAlertDays", n), "วัน"))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// NOTIFICATIONS TAB (ใบ 0274) — ตั้งได้เฉพาะสาขาตัวเอง (ฐานกัน) · ผู้ดูแลสาขาเท่านั้นที่แก้ได้
// ─────────────────────────────────────────────────────────────────────────────
function NotificationsTab() {
  return (
    <div style={{ display: "grid", gap: 16, padding: 4 }}>
      <DealerRecipientsCard />
      <NotifyPrefsTable />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ROOT PAGE
// ─────────────────────────────────────────────────────────────────────────────
export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState<SettingTab>("company");
  const [api, setApi] = useState<SectionApi | null>(null);
  const [toast, setToastMsg] = useState<string | null>(null);
  const report = useCallback((a: SectionApi | null) => setApi(a), []);
  const showToast = useCallback((m: string) => { setToastMsg(m); setTimeout(() => setToastMsg(null), 2400); }, []);
  const dirty = !!api?.dirty;
  // เตือนตอนออกจากหน้า/ปิดแท็บด้วย — เดิมเตือนแค่ตอนสลับแท็บ กดเมนู sidebar ออกไปงานหายเงียบ
  useUnsavedGuard(dirty);

  // เตือนก่อนออกจากแท็บถ้ายังไม่บันทึก (แนวเดียวกับหน้าตั้งค่า HQ)
  async function switchTab(next: SettingTab) {
    if (next === activeTab) return;
    if (dirty && !(await ยืนยัน({
      หัวข้อ: "ส่วนนี้ยังไม่บันทึก",
      รายละเอียด: "เปลี่ยนหัวข้อแล้วสิ่งที่แก้ไว้จะหาย",
      ปุ่มตกลง: "ทิ้งที่แก้ไว้", ปุ่มยกเลิก: "อยู่หัวข้อเดิม", อันตราย: true,
    }))) return;
    setActiveTab(next);
  }
  // ── ต้องรอให้บันทึกเสร็จจริงก่อนบอกว่า "บันทึกแล้ว" (แก้ 27 ส.ค. 69) ──────────────
  // เดิมสั่งบันทึกแบบไม่รอผล แล้วขึ้นข้อความสำเร็จทันที — ผู้ใช้กดบันทึกเสร็จแล้วกดเมนูอื่นต่อ
  // ทันที คำขอที่ยังไม่จบจะถูกยกเลิกกลางทาง (ยืนยันจากการยิงจริง: net::ERR_ABORTED)
  // ผลคือ "ข้อมูลบริษัทที่เพิ่งตั้งหายไปเงียบ ๆ" แล้วไปโผล่ตอนพิมพ์ใบเสนอราคาไม่ได้
  const [กำลังบันทึก, setกำลังบันทึก] = useState(false);
  async function saveAll() {
    if (!dirty || !api || กำลังบันทึก) return;
    setกำลังบันทึก(true);
    try {
      if ((await api.save()) === false) return;   // ช่องบังคับยังไม่ครบ — ช่องที่ขาดฟ้องเองแล้ว
      showToast("บันทึกการตั้งค่าแล้ว");
    } catch (e) {
      showToast("บันทึกไม่สำเร็จ: " + friendlyError(e));
    } finally {
      setกำลังบันทึก(false);
    }
  }
  function resetAll() { if (dirty && api) api.reset(); }

  return (
    <SettingsBus.Provider value={{ report, toast: showToast }}>
      <div className="erp">
        {/* หัวหน้า/ปุ่มบันทึก → ไปอยู่บนแถบบน (ชื่อหน้ามาจาก Topbar) */}
        <TopbarActions>
          {dirty && <span style={{ fontSize: "0.72rem", color: "#d97706", fontWeight: 600 }}>ยังไม่บันทึก</span>}
          <button className="btn btn-secondary btn-sm" onClick={resetAll} disabled={!dirty} style={!dirty ? { opacity: .5, cursor: "not-allowed" } : undefined}><RotateCcw size={14} /> คืนค่าเดิม</button>
          <button className="btn btn-primary btn-sm" onClick={() => void saveAll()} disabled={!dirty || กำลังบันทึก}
            style={!dirty || กำลังบันทึก ? { opacity: .5, cursor: กำลังบันทึก ? "wait" : "not-allowed" } : undefined}>
            <Save size={14} /> {กำลังบันทึก ? "กำลังบันทึก…" : "บันทึก"}</button>
        </TopbarActions>
        {/* คำโปรยใต้ชื่อหน้าถูกเอาออกทุกหน้า (บอสสั่ง 14 ส.ค. 69) */}

        {/* Tab bar */}
        <div className="card" style={{ marginBottom: 18 }}>
          <div className="tab-bar" style={{ overflowX: "auto" }}>
            {TABS.map(t => (
              <button key={t.key} onClick={() => switchTab(t.key)}
                className={`tab-item${activeTab === t.key ? " active" : ""}`}
                style={{ display: "flex", alignItems: "center", gap: 7, whiteSpace: "nowrap" }}>
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Content */}
        <div className="card">
          {activeTab === "company"   && <CompanyTab />}
          {activeTab === "documents" && <DocumentsTab />}
          {activeTab === "persons"   && <PersonsTab />}
          {activeTab === "leadRules" && <LeadRulesTab />}
          {activeTab === "notifications" && <NotificationsTab />}
        </div>

        {/* Toast */}
        {toast && (
          <div style={{ position: "fixed", bottom: 24, right: 24, zIndex: 9999, background: "#111827", color: "#fff", padding: "12px 18px", borderRadius: 12, fontSize: "0.82rem", fontWeight: 600, boxShadow: "0 12px 32px rgba(0,0,0,.28)", display: "flex", alignItems: "center", gap: 9 }}>
            <Check size={15} color="#7ee2b8" /> {toast}
          </div>
        )}
      </div>
    </SettingsBus.Provider>
  );
}
