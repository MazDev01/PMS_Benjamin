"use client";

// ─── HQ · ผู้สนใจของสำนักงานใหญ่ (ผู้สนใจเป็นดีลเลอร์) ────────────────────
//
// บอสสั่ง 14 ก.ย. 69:
//   "เพิ่มโมดูลผู้สนใจของทางฝั่ง HQ และเมื่อสำเร็จจากผู้สนใจจะกลายเป็นดีลเลอร์"
//   "ทำให้ ผู้สนใจ ออกแบบการทำออกมาใช้งานให้เสร็จ" · "ให้มันทำงานแบบเดียวกับดีลเลอร์"
//
// ทำงานแบบเดียวกับลูกค้าเป้าหมายของดีลเลอร์:
//   กดแถว → แผงกลางจอ 820px หัวน้ำเงิน + ปุ่มลัด + แท็บ
//     ภาพรวม (แก้ข้อมูล) · งาน/ความคืบหน้า (ติ๊กงาน ขั้นเลื่อนเอง) · บันทึกการติดต่อ (+ ประวัติ) · ใบค่าแฟรนไชส์
//   ตารางมี "ติดต่อล่าสุด" + ตัวกรองไม่ได้ติดต่อ 7/14/30 วัน (สเปก: ตัวกรองติดตามด่วน)
//   ปิดท้าย: ตั้งเป็นดีลเลอร์ (สร้างสาขาใหม่พร้อมบัญชี / ผูกกับดีลเลอร์ที่มีอยู่) หรือ ไม่สำเร็จ
//
// ⚠️ ขั้นเปลี่ยนจากงานเท่านั้น — ฟอร์มไม่มีช่องเลือกสถานะแล้ว · ฐานข้อมูลบังคับทีละขั้น (0174)
// ⚠️ คนละเรื่องกับ "ลูกค้าเป้าหมายทั้งเครือ" (/hq/leads = ลูกค้าที่จะซื้ออาคารของดีลเลอร์) — คนละตาราง (0170)
//
// สิทธิ์: ดูได้ทุกบทบาทฝั่งสำนักงานใหญ่ · เพิ่ม/แก้/ลบ/ตั้งเป็นดีลเลอร์ = ผู้มีสิทธิ์จัดการดีลเลอร์ (dealers:manage)
//   RLS บังคับซ้ำที่ฐานข้อมูล — การซ่อนปุ่มตรงนี้เป็นแค่ความสะดวก ไม่ใช่ด่านจริง
import { DataLink } from "@pms/shared/components/ui/RecordLink";
import { useOpenFromUrl, usePanelInUrl } from "@pms/shared/lib/panelUrl";
import { ProvinceSelect } from "@pms/shared/components/ui/ProvinceSelect";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KpiRow, KpiCard } from "@pms/shared/components/ui/KpiCard";
import { useKpiCards } from "@pms/shared/lib/useKpiCards";
import { ค่า, นับ, เดือนนี้, ชุดที่กรอง } from "@pms/shared/lib/kpiCards";
import {
  UserPlus, Users, AlarmClock, Store, PhoneOff, Search, X, Trash2, Copy, Check, MapPin, Phone, User, Paperclip, LayoutList, Columns3, Sheet,
  Link2,
} from "lucide-react";
import {
  prospects as prospectsRepo, dealers as dealersRepo, proposals as proposalsRepo, prospectActivities as activitiesRepo,
  users as usersRepo, territories as territoriesRepo, metrics as metricsRepo,
} from "@pms/shared/lib/data";
import type { HqOverview } from "@pms/shared/lib/hqOverview";
import { invalidateCache } from "@pms/shared/lib/data/dedupe";
import type { DealerPackageProposal, DealerProspect, DealerProspectStatus, DealerRow, ProspectActivity, SystemUser } from "@pms/shared/lib/data/types";
import {
  PROSPECT_STATUS_ORDER, prospectStatusLabel, prospectStatusColor, ยังติดตามอยู่,
  เตรียมบันทึก, ตรวจผู้สนใจ, ถึงกำหนดติดตาม, ตรงกับคำค้น,
} from "@pms/shared/lib/dealerProspects";
import {
  ความคืบหน้า, ติดต่อล่าสุดนานเกิน, ขั้นก่อนไม่สำเร็จ, มีบันทึกการติดต่อ, เกณฑ์ไม่ได้ติดต่อ, ไม่ได้ติดต่อเกิน, ติดต่อล่าสุดอ่านง่าย, เหตุยังตั้งดีลเลอร์ไม่ได้,
  ชื่อขั้นย่อย, ข้อความยืนยันส่งข้อมูลบริษัท, type ขั้นย่อยใบ,
} from "@pms/shared/lib/prospectJourney";
import { useProspectSubStages } from "@pms/shared/lib/useProspectSubStages";
import { REGIONS, ALL_REGIONS, ALL_PROVINCES, provincesOfRegion, regionOf, ชื่อภาค } from "@pms/shared/lib/provinces";
import { createDealerAccount, linkProspectToDealer, listDealerLoginEmails } from "@pms/shared/lib/adminApi";
import { REAL_BACKEND } from "@pms/shared/lib/data/config";
import { DEMO_PASSWORD } from "@pms/shared/lib/auth";
import { ProspectProposalsPanel } from "@pms/shared/components/hq/ProspectProposalsPanel";
import { ProspectJourney } from "@pms/shared/components/hq/ProspectJourney";
import { ProspectActivityPanel } from "@pms/shared/components/hq/ProspectActivityPanel";
import { มีใบเสนอที่ส่งแล้ว, ใบหลักสำหรับตั้งดีลเลอร์, มูลค่าอ่านง่าย } from "@pms/shared/lib/dealerProposals";
import { useRole } from "@pms/shared/context/RoleContext";
import { APP_NOW_ISO, APP_NOW } from "@pms/shared/context/FilterContext";
import { ExportMenu } from "@pms/shared/components/ui/ExportMenu";
import { TopbarActions } from "@pms/shared/components/layout/TopbarActions";
import { ProspectImportModal } from "@pms/shared/components/hq/ProspectImportModal";
import { StageBoard } from "@pms/shared/components/ui/StageBoard";
import { BoardCard, StepProgressBar } from "@pms/shared/components/ui/BoardCard";
import { PersonAvatar } from "@pms/shared/components/ui/PersonPicker";
import { คอลัมน์บอร์ดผู้สนใจ, คอลัมน์ของผู้สนใจ, ทางย้ายผู้สนใจ, ขั้นที่ขาด, เหตุเป็นดีลเลอร์ไม่ได้, type คอลัมน์ผู้สนใจ, type ฟอร์มขั้นผู้สนใจ } from "@pms/shared/lib/prospectBoard";
import { ModalCard } from "@pms/shared/components/ui/ModalCard";
import { DealerPanel } from "../dealers/DealerPanel";
import { useDealerPanelActions } from "../dealers/useDealerPanelActions";
import { RowPanelShell } from "@pms/shared/components/ui/RowPanel";
import { TablePagination, pageSlice, pageCountOf, ROWS_PER_PAGE } from "@pms/shared/components/ui/TablePagination";
import { ClickableRow } from "@pms/shared/components/ui/ClickableRow";
import { ยืนยัน, ถามเหตุผล, แจ้งพลาด, แจ้งสำเร็จ } from "@pms/shared/components/ui/ConfirmToast";
import { useOptionList, ตัวเลือกกล่องเหตุผล } from "@pms/shared/lib/useOptionList";
import { formatPhone, แสดงเบอร์ } from "@pms/shared/lib/format";
import { fileToResizedDataURL } from "@pms/shared/lib/imageResize";
import { fmtISOToThai } from "@pms/shared/lib/mock";
import { ThaiDateInput } from "@pms/shared/components/ui/ThaiDateInput";
import { FieldLabel, FieldError, useRequiredFields } from "@pms/shared/components/ui/FieldLabel";
import { สรุปช่องที่ขาด, ตรวจช่องบังคับ, ข้อความช่องขีด, type ช่องบังคับ } from "@pms/shared/lib/requiredFields";
import { formatTaxId } from "@pms/shared/lib/format";
import { friendlyError } from "@pms/shared/lib/friendlyError";
import { logRepoRead } from "@pms/shared/lib/repoLog";
import { useRecruitSettings } from "@pms/shared/lib/useHQConfig";
import { ช่องทางติดต่อเริ่มต้น } from "@pms/shared/lib/recruitSettings";
import { อีเมลเข้าระบบของสาขา, ชื่อผู้ใช้ของบัญชี } from "@pms/shared/lib/dealerLogin";
import { สร้างชื่อแสดง } from "@pms/shared/lib/dealerDisplayName";
import { อีเมลซ้ำ } from "@pms/shared/lib/emailTaken";
import { FilterSelect, type FilterOption } from "@pms/shared/components/filters/FilterSelect";
import { ProspectDataTags } from "@pms/shared/components/hq/ProspectDataTags";
import { ข้อมูลไม่ครบของราย, แผนที่เบอร์ซ้ำ } from "@pms/shared/lib/prospectSheetSync";   // ช่องเลือกตัวกลาง (บอสสั่ง 11 พ.ย. 69 แทนช่องเลือกของเบราว์เซอร์)

const PRIMARY = "#003366";
const MUTED = "#6b7280";
const HQ_CODE = "HQ";

const ร่างว่าง = (): Partial<DealerProspect> => ({ name: "", status: "new", firstContact: APP_NOW_ISO });

// address/taxId = ข้อมูลบริษัทของสาขา (หัวใบเสนอราคา) ถามตั้งแต่ตอนตั้ง (รอบที่ 1 ข้อ 14 · บอสสั่ง 30 พ.ย. 69)
//   เดิมดีลเลอร์รู้ตอนส่งใบแรก "ส่งหรือพิมพ์ใบให้ลูกค้าไม่ได้ — กรอกข้อมูลบริษัทให้ครบก่อน (ยังขาด: ที่อยู่ · เลขผู้เสียภาษี)" · กฎ print-needs-company คงเดิม
type ฟอร์มดีลเลอร์ = { code: string; name: string; region: string; province: string; address: string; taxId: string; email: string; password: string; existingCode: string };
type แท็บ = "overview" | "tasks" | "contact" | "proposals";
// ขั้นหลังส่งใบแยก 3 ตัวเลือกตามสถานะย่อย (บอสสั่ง 5 พ.ย. 69 · ขั้นย่อยหลังส่งใบ)
type ตัวกรองสถานะ = "all" | "talking" | "due" | "idle7" | "idle14" | "idle30" | Exclude<DealerProspectStatus, "considering"> | `sub:${ขั้นย่อยใบ["key"]}`;
// การ์ด "กำลังคุย" (ฐาน kpi_cards ใบ 0246 → 0291): status in new · contacted · profile_sent · meeting · considering
const ขั้นกำลังคุย: ReadonlySet<DealerProspectStatus> = new Set<DealerProspectStatus>(["new", "contacted", "profile_sent", "meeting", "considering"]);
const กำลังคุย = (p: Pick<DealerProspect, "status">) => ขั้นกำลังคุย.has(p.status);

const แท็บทั้งหมด: { key: แท็บ; label: string }[] = [
  { key: "overview",  label: "ภาพรวม" },
  { key: "tasks",     label: "งาน/ความคืบหน้า" },
  { key: "contact",   label: "บันทึกการติดต่อ" },
  { key: "proposals", label: "ใบค่าแฟรนไชส์" },
];

export default function HQProspectsPage() {
  const { can } = useRole();
  const จัดการได้ = can("dealers:manage");
  const ค่าตั้ง = useRecruitSettings();
  // เหตุผลที่ไม่สำเร็จ = รายการกลาง (ใบ 0296 · ตั้งค่า › รายการกลาง) — เก็บรหัส · ป้ายอ่านจากรายการ
  const เหตุผลกลาง = useOptionList("prospect_lost_reason");
  // นำเข้าจากไฟล์ทำงานจริงของทีม (ใบ 0275 · บอสสั่ง 3 พ.ย. 69)
  const [เปิดนำเข้า, setเปิดนำเข้า] = useState(false);
  // "อื่น ๆ" ต่อท้ายให้เสมอ — ช่องทางที่ไม่อยู่ในรายการยังเลือกได้
  const ตัวเลือกช่องทาง = ค่าตั้ง.channels.includes("อื่น ๆ") ? ค่าตั้ง.channels : [...ค่าตั้ง.channels, "อื่น ๆ"];

  const [list, setList] = useState<DealerProspect[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadErr, setLoadErr] = useState("");
  const [dealers, setDealers] = useState<DealerRow[]>([]);
  // การ์ดคอลัมน์ "เป็นดีลเลอร์แล้ว" (มีรูปตา) = แผงดีลเลอร์ตัวเดียวกับ /hq/dealers บนหน้าเดิม (บอสตัดสิน 18 พ.ย. 69 รูปตาไม่ออกจากหน้า)
  const [แผงดีลเลอร์, setแผงดีลเลอร์] = useState<string | null>(null);
  const ปุ่มดีลเลอร์ = useDealerPanelActions();
  const [ผู้ใช้HQ, setผู้ใช้HQ] = useState<SystemUser[]>([]);

  const [q, setQ] = useState("");
  // แถบสรุปย้ายมาจากแดชบอร์ด (บอสสั่ง 21 ต.ค. 69) — ผู้สนใจกำลังคุย · จังหวัดที่มีลูกค้าเป้าหมายแต่ยังไม่มีดีลเลอร์ (hq_overview · ใบ 0209)
  const [ภาพรวม, setภาพรวม] = useState<HqOverview["recruit"] | null>(null);
  // คิดใหม่ทุกครั้งที่รายการผู้สนใจ/ดีลเลอร์เปลี่ยน (รอบที่ 2 ข้อ 22 · 2 ธ.ค. 69) — เดิมโหลดครั้งเดียวตอนเปิดหน้า
  //   เพิ่มผู้สนใจจังหวัดใหม่ / ตั้งดีลเลอร์แล้ว แถบ "จังหวัดที่มีผู้สนใจแต่ยังไม่มีดีลเลอร์" ค้างค่าเดิมจนโหลดหน้าใหม่
  //   ตัวนับรุ่นกันผลเก่ากลับมาทีหลังทับผลใหม่
  const รุ่นภาพรวม = useRef(0);
  useEffect(() => {
    const รุ่น = ++รุ่นภาพรวม.current;
    metricsRepo.hqOverview().then(o => { if (รุ่น === รุ่นภาพรวม.current) setภาพรวม(o.recruit); }).catch(e => logRepoRead("metrics.hqOverview", e));
  }, [list, dealers]);
  useEffect(() => {
    // ?q= (กิจกรรมล่าสุดของแดชบอร์ด) = ค้นชื่อผู้สนใจ
    const คำ = new URLSearchParams(window.location.search).get("q");
    if (คำ) { setQ(คำ); window.history.replaceState(null, "", "/hq/prospects"); }
  }, []);
  const [statusFilter, setStatusFilter] = useState<ตัวกรองสถานะ>("all");
  const router = useRouter();
  const ช่วงเดือนนี้ = useMemo(() => เดือนนี้(APP_NOW.getTime()), []);
  // ข้อมูลในหน้าเปลี่ยน (เพิ่ม/แก้/ลบ/ตั้งเป็นดีลเลอร์) = โหลดการ์ดใหม่
  const รุ่นการ์ด = useMemo(() => list.map(p => `${p.id}:${p.status}:${p.followUp ?? ""}:${p.lastContactAt ?? ""}`).join(","), [list]);   // ติดต่อล่าสุด = การ์ดไม่ได้ติดต่อ 14 วัน
  const [provinceFilter, setProvinceFilter] = useState("all");
  const [page, setPage] = useState(0);

  // เพิ่มรายใหม่ (หน้าต่างเล็ก) · รายที่เปิดดู (แผงกลางจอ)
  const [เพิ่มใหม่, setเพิ่มใหม่] = useState(false);
  const [รายที่เปิด, setรายที่เปิด] = useState<DealerProspect | null>(null);
  const เปิดอยู่Ref = useRef<number | null>(null);
  const [แท็บที่เปิด, setแท็บที่เปิด] = useState<แท็บ>("overview");
  const [ร่าง, setร่าง] = useState<Partial<DealerProspect>>(ร่างว่าง());
  const [formErr, setFormErr] = useState("");
  // ช่องบังคับของฟอร์มผู้สนใจ (บอสสั่ง 4 พ.ย. 69 · ตัวกลาง) — ชื่อ + เบอร์โทร (ฐานกันอีกชั้น ใบ 0276)
  const บังคับ = useRequiredFields();
  const ชุดบังคับ = (r: Partial<DealerProspect>): ช่องบังคับ[] => [
    { key: "name", label: "ชื่อผู้ติดต่อ / ชื่อบริษัท", value: r.name, ข้อความ: "ต้องกรอกชื่อผู้สนใจ" },
    { key: "phone", label: "เบอร์โทร", value: r.phone, ข้อความ: "ต้องกรอกเบอร์โทร" },
  ];
  const [saving, setSaving] = useState(false);
  const [stageBusy, setStageBusy] = useState(false);

  // ของรายที่เปิด: ใบเสนอ · ประวัติ
  const [ใบของรายที่เปิด, setใบของรายที่เปิด] = useState<DealerPackageProposal[]>([]);
  // สถานะย่อยหลังส่งใบ (บอสสั่ง 5 พ.ย. 69): รอผู้สนใจตอบรับ · รอชำระ (จ่ายแล้ว x / y) · พร้อมตั้งเป็นดีลเลอร์ — เดินตามใบ+การชำระเอง
  //   รุ่นใบ เพิ่มทุกครั้งที่ใบ/การชำระของรายที่เปิดโหลดใหม่ → คิดใหม่ทั้งตาราง
  const [รุ่นใบ, setรุ่นใบ] = useState(0);
  const { ย่อย, โหลดแล้ว: ย่อยโหลดแล้ว } = useProspectSubStages(list, รุ่นใบ);
  const ป้ายขั้น = (p: Pick<DealerProspect, "id" | "status">) => (p.status === "considering" ? ย่อย.get(p.id)?.label : undefined) ?? prospectStatusLabel[p.status];
  const [ประวัติ, setประวัติ] = useState<ProspectActivity[]>([]);
  const [ประวัติโหลดแล้ว, setประวัติโหลดแล้ว] = useState(false);
  const [ประวัติผิด, setประวัติผิด] = useState("");
  const [ฟอร์มติดต่อเปิด, setฟอร์มติดต่อเปิด] = useState(false);
  const [สัญญาณออกใบ, setสัญญาณออกใบ] = useState(0);
  // ฟอร์มนัดคุยในแท็บบันทึกการติดต่อ (บอสตอบ P2) — ลาก/ติ๊กไป "นัดคุยแล้ว" = เปิดโหมดนี้ · บันทึกแล้วเลื่อนขั้น
  const [โหมดนัดคุย, setโหมดนัดคุย] = useState(false);
  // บอร์ด 5 คอลัมน์ (บอสสั่ง 5 พ.ย. 69): ลากเข้าคอลัมน์ = ฟอร์มของขั้นที่ขาดทีละฟอร์ม · ลำดับที่ค้าง = การ์ดไหน ไปคอลัมน์ไหน ทำฟอร์มไหนอยู่
  //   บันทึกฟอร์มแล้วสถานะเปลี่ยน → เปิดฟอร์มถัดไป (ดูที่ useEffect ของ list) · ยกเลิกฟอร์ม/ปิดแผง = หยุด ขั้นที่บันทึกแล้วคงไว้
  const ลำดับRef = useRef<{ id: DealerProspect["id"]; ไป: คอลัมน์ผู้สนใจ; ทำอยู่: ฟอร์มขั้นผู้สนใจ } | null>(null);
  const [เลือกปิด, setเลือกปิด] = useState<DealerProspect | null>(null);
  // ตาราง / บอร์ด (บอสสั่ง 5 พ.ย. 69 · ตัวกลาง StageBoard)
  const [มุมมอง, setมุมมอง] = useState<"table" | "board">("table");

  const [converting, setConverting] = useState<DealerProspect | null>(null);
  const [โหมดตั้ง, setโหมดตั้ง] = useState<"new" | "existing">("new");
  const [ฟอร์ม, setฟอร์ม] = useState<ฟอร์มดีลเลอร์>({ code: "", name: "", region: "", province: "", address: "", taxId: "", email: "", password: "", existingCode: "" });
  // ช่องบังคับของกล่องตั้งเป็นดีลเลอร์ (บอสสั่ง 4 พ.ย. 69 · ตัวกลาง) — ข้อความเดิมของแต่ละช่องอยู่ใต้ช่อง · แถบผิดพลาดสรุปชื่อช่องที่ขาด (ไม่ซ้ำข้อความใต้ช่อง)
  const บังคับแปลง = useRequiredFields();
  const ชุดแปลง = (f: ฟอร์มดีลเลอร์, โหมด: "new" | "existing"): ช่องบังคับ[] => โหมด === "existing"
    ? [{ key: "existingCode", label: "ดีลเลอร์", value: f.existingCode, ข้อความ: "ต้องเลือกดีลเลอร์" }]
    : [
        { key: "code", label: "รหัสดีลเลอร์", value: f.code, ข้อความ: "รหัสดีลเลอร์ต้องเป็นตัวอักษร A–Z 2–5 ตัว (ห้ามมีตัวเลข)" },
        { key: "name", label: "ชื่อดีลเลอร์", value: f.name, ข้อความ: "ต้องกรอกชื่อดีลเลอร์" },
        { key: "region", label: "ภาค", value: f.region, ข้อความ: "ต้องเลือกภาคก่อน — รายการจังหวัดขึ้นกับภาคที่เลือก" },
        { key: "province", label: "จังหวัดที่ตั้ง / ที่ดูแล", value: f.province, ข้อความ: "ต้องเลือกจังหวัดที่ดูแล 1 จังหวัดจากรายชื่อ" },
        { key: "address", label: "ที่อยู่บริษัท", value: f.address, ข้อความ: "ต้องกรอกที่อยู่บริษัท (ขึ้นหัวใบเสนอราคา)" },
        { key: "taxId", label: "เลขประจำตัวผู้เสียภาษี", value: f.taxId, ข้อความ: ข้อความช่องขีด("เลขประจำตัวผู้เสียภาษี") },
      ];
  /** ตรวจช่องบังคับของโหมดนั้น — ขาด = กรอบแดง + ข้อความใต้ช่อง + แถบผิดพลาดสรุปช่องที่ขาด · คืน false */
  const ครบช่องแปลง = (โหมด: "new" | "existing") => {
    const ชุด = ชุดแปลง(ฟอร์ม, โหมด);
    if (บังคับแปลง.ตรวจ(ชุด)) return true;
    setConvErr(สรุปช่องที่ขาด(ชุด, ตรวจช่องบังคับ(ชุด)));
    return false;
  };
  const แก้ช่องแปลง = (k: keyof ฟอร์มดีลเลอร์, v: string) => { setฟอร์ม(f => ({ ...f, [k]: v })); บังคับแปลง.ล้าง(k); };
  const [convErr, setConvErr] = useState("");
  const [convBusy, setConvBusy] = useState(false);
  // จังหวัดที่ดูแล (ด่าน 4 · FLOW: แปลงเป็นดีลเลอร์ · HQ กำหนดจังหวัดที่ดูแล · หนึ่งจังหวัด หนึ่งดีลเลอร์ 0195)
  //   เจ้าของพื้นที่ = null ระหว่างโหลด · โหลดไม่ได้ = บอกตรง ๆ ห้ามแสดงว่าทุกจังหวัดว่าง
  const [เจ้าของพื้นที่, setเจ้าของพื้นที่] = useState<Map<string, string[]> | null>(null);   // จังหวัด → ดีลเลอร์ที่ดูแลอยู่ (หลายรายได้ · ใบ 0214)
  const [พื้นที่ผิด, setพื้นที่ผิด] = useState("");
  // ตกลง + ชำระ (0208): ฐานข้อมูลตอบว่าพร้อมแปลงไหม — undefined = กำลังตรวจ · null = พร้อม · ข้อความ = ยังไม่พร้อมเพราะอะไร
  const [ยังไม่พร้อมแปลง, setยังไม่พร้อมแปลง] = useState<string | null | undefined>(undefined);
  // ผูกกับสาขาที่ยังไม่มีบัญชีเข้าระบบ — ผูกได้ แต่ต้องเตือนให้เห็นชัด พร้อมทางไปตั้งอีเมล/รหัสผ่าน
  const [ผูกแล้วไม่มีบัญชี, setผูกแล้วไม่มีบัญชี] = useState<{ name: string; code: string } | null>(null);
  // สาขาที่มีบัญชีเข้าระบบ (รหัส → อีเมล) — โหลดตอนเปิดหน้าต่างผูก · null = ยังไม่รู้ (ไม่เตือนมั่ว)
  const [สาขามีบัญชี, setสาขามีบัญชี] = useState<Record<string, string> | null>(null);
  const [creds, setCreds] = useState<{ name: string; code: string; email: string; password: string } | null>(null);
  const [คัดลอกแล้ว, setคัดลอกแล้ว] = useState("");
  const รูปRef = useRef<HTMLInputElement>(null);

  const โหลด = useCallback(async () => {
    try {
      setList(await prospectsRepo.list());
      setLoadErr("");
    } catch (e) {
      // ห้ามปล่อยตารางว่างเงียบ ๆ — ผู้ใช้จะนึกว่ายังไม่มีข้อมูล แล้วกรอกซ้ำ
      setLoadErr(friendlyError(e, "โหลดผู้สนใจไม่สำเร็จ"));
    } finally {
      setLoaded(true);
    }
  }, []);
  const โหลดดีลเลอร์ = useCallback(() => {
    dealersRepo.list().then(setDealers).catch(e => logRepoRead("dealers.list", e));
  }, []);
  useEffect(() => { void โหลด(); โหลดดีลเลอร์(); }, [โหลด, โหลดดีลเลอร์]);
  // เปิดหน้าต่างผูก → ถามเซิร์ฟเวอร์ว่าสาขาไหนมีบัญชีเข้าระบบ (ห้ามเดาจากรหัสสาขา)
  const เปิดผูกอยู่ = !!converting;
  useEffect(() => {
    if (!เปิดผูกอยู่) return;
    let alive = true;
    listDealerLoginEmails().then(m => { if (alive) setสาขามีบัญชี(m); }).catch(() => {});
    return () => { alive = false; };
  }, [เปิดผูกอยู่]);
  // ผู้ดูแล = ผู้ใช้งานสำนักงานใหญ่ที่เปิดใช้งานอยู่ (บอสสั่ง 14 ก.ย. 69: "ทำเป็นดรอปดาวน์ เอาจากผู้ใช้งานสำนักงานใหญ่")
  //   เก็บเป็นชื่อเหมือนเดิม (ช่อง assigned) — ไม่ต้องเปลี่ยนฐานข้อมูล · โหลดไม่ได้ = รายการว่าง ค่าเดิมยังแสดงอยู่
  useEffect(() => {
    usersRepo.list()
      .then(rows => setผู้ใช้HQ(rows
        .filter(u => !u.dealerCode && u.status === "active" && u.name.trim())
        .sort((a, b) => a.name.localeCompare(b.name, "th"))))
      .catch(e => logRepoRead("users.list", e));
  }, []);

  // ── ของรายที่เปิด: ใบเสนอ + ประวัติ (งานในแท็บต้องรู้ว่ามีใบที่ส่งแล้ว/มีบันทึกการติดต่อหรือยัง) ──
  const โหลดของราย = useCallback(async (id: number) => {
    try {
      const [ป, ใ] = await Promise.all([activitiesRepo.list(id), proposalsRepo.list(id)]);
      if (เปิดอยู่Ref.current !== id) return;   // ปิด/เปลี่ยนรายไปแล้ว — ผลที่มาช้าห้ามทับของรายใหม่
      setประวัติ(ป);
      setใบของรายที่เปิด(ใ);
      setรุ่นใบ(n => n + 1);
      setประวัติผิด("");
    } catch (e) {
      if (เปิดอยู่Ref.current === id) setประวัติผิด(friendlyError(e, "โหลดประวัติไม่สำเร็จ"));
    } finally {
      if (เปิดอยู่Ref.current === id) setประวัติโหลดแล้ว(true);
    }
  }, []);

  // ฐานข้อมูลเปลี่ยนรายนี้ให้เอง (บันทึกการติดต่อ → ติดต่อล่าสุด/นัดติดตาม/ขั้น · ส่งใบ → รอตัดสินใจ) — ดึงของจริงใหม่
  const รีเฟรชรายที่เปิด = useCallback(async () => {
    const id = เปิดอยู่Ref.current;
    if (id == null) return;
    try {
      const ทั้งหมด = await prospectsRepo.list();
      setList(ทั้งหมด);
      const สด = ทั้งหมด.find(x => x.id === id);
      if (สด && เปิดอยู่Ref.current === id) {
        setรายที่เปิด(สด);
        setร่าง(r => ({ ...r, followUp: สด.followUp, firstContact: สด.firstContact }));
      }
    } catch (e) {
      logRepoRead("prospects.list", e);
    }
    void โหลดของราย(id);
  }, [โหลดของราย]);

  // แผงใบเสนอแจ้งรายการใหม่ → ดึงรายนี้ใหม่ด้วย (ส่งใบแล้วขั้นอาจเลื่อน) · ต้องคงที่ ไม่งั้นแผงโหลดวน
  const เมื่อใบเปลี่ยน = useCallback((l: DealerPackageProposal[]) => {
    setใบของรายที่เปิด(l);
    void รีเฟรชรายที่เปิด();
  }, [รีเฟรชรายที่เปิด]);

  function เปิดแผง(p: DealerProspect, แท็บเริ่ม: แท็บ = "overview") {
    // เป็นดีลเลอร์แล้ว (การ์ดในคอลัมน์ปิดแล้วของบอร์ด) = ไม่มีแผงผู้สนใจ → แผงดีลเลอร์นั้นบนหน้าเดิม
    //   (เดิมไปหน้า /hq/dealers = "กดแล้วเด้งไปหน้าอื่น" · บอสตัดสิน 18 พ.ย. 69) · ลิงก์เก่าในที่อยู่หน้าเว็บ (ด้านล่าง) ยังพาไปหน้าดีลเลอร์
    if (p.status === "won" && p.dealerCode) { setแผงดีลเลอร์(p.dealerCode.toUpperCase()); return; }
    เปิดอยู่Ref.current = p.id;
    setรายที่เปิด(p);
    setแท็บที่เปิด(แท็บเริ่ม);
    // รายเก่าที่ยังไม่มีภาค แต่จังหวัดเป็นจังหวัดที่ระบบรู้จัก → เติมภาคให้ในฟอร์ม จะได้เลือกจังหวัดต่อได้ทันที
    setร่าง({ ...p, region: p.region || regionOf(p.province ?? "") });
    setFormErr(""); บังคับ.ล้างทั้งหมด();
    setใบของรายที่เปิด([]);
    setประวัติ([]);
    setประวัติโหลดแล้ว(false);
    setประวัติผิด("");
    setฟอร์มติดต่อเปิด(false);
    setโหมดนัดคุย(false);
    setสัญญาณออกใบ(0);
    void โหลดของราย(p.id);
  }
  function ปิดแผงทันที() {
    เปิดอยู่Ref.current = null;
    ลำดับRef.current = null;
    setรายที่เปิด(null);
  }
  function ปิดแผง() {
    if (saving || stageBusy) return;
    ปิดแผงทันที();
  }

  // ?open=ID → เปิดแผงรายนั้นหลังโหลดรายการเสร็จ (ลิงก์จากหน้าใบค่าแฟรนไชส์) · ล้างพารามิเตอร์กันเปิดซ้ำตอนรีเฟรช
  //   ไม่พบ = บอกตรง ๆ ไม่เงียบ (รายนั้นอาจถูกลบไปแล้ว)
  //   แผงอยู่ในที่อยู่หน้าเว็บ (บอสสั่ง 11 พ.ย. 69 · lib/panelUrl.ts): ไม่ล้าง ?open แล้ว · ย้อนกลับ/ไปหน้า = เปิด/ปิดแผงตามที่อยู่ · ลิงก์กลางมาที่นี่
  const listRef = useRef(list);
  listRef.current = list;
  useOpenFromUrl("/hq/prospects", รหัส => {
    if (!รหัส) { if (เปิดอยู่Ref.current != null) ปิดแผงทันที(); return; }
    if (เปิดอยู่Ref.current != null && String(เปิดอยู่Ref.current) === รหัส) return;
    const list = listRef.current;
    const ราย = list.find(x => String(x.id) === รหัส);
    // เป็นดีลเลอร์แล้ว = ไม่อยู่หน้านี้ → พาไปหน้าดีลเลอร์นั้นแทน (ลิงก์เก่าจากกระดิ่ง/บันทึกการใช้งานยังใช้ได้)
    if (ราย?.status === "won") {
      if (ราย.dealerCode) window.location.replace(`/hq/dealers?open=${encodeURIComponent(ราย.dealerCode)}`);
      else แจ้งพลาด(`“${ราย.name}” เป็นดีลเลอร์แล้ว แต่ไม่พบดีลเลอร์ที่ผูกไว้ (อาจถูกลบไปแล้ว)`);
    }
    else if (ราย) เปิดแผง(ราย);
    else if (!loadErr) แจ้งพลาด("ไม่พบผู้สนใจรายนี้ — อาจถูกลบหรือลิงก์ไม่ถูกต้อง");
  }, loaded);
  usePanelInUrl(รายที่เปิด ? String(รายที่เปิด.id) : null);

  // ชื่อแสดงของดีลเลอร์ (ตัวกลาง · ไม่มีรหัสบนจอ · ชื่อซ้ำ = "ชื่อ (รหัส)" · บอสสั่ง 6 พ.ย. 69)
  //   คงรหัส 2 จุดตามบอสตอบ: ช่องพิมพ์รหัสตอนตั้งดีลเลอร์ · กล่องบัญชีเข้าระบบดีลเลอร์ใหม่ (รหัสสาขา = ชื่อเข้าระบบ)
  const ชื่อแสดง = useMemo(() => สร้างชื่อแสดง(dealers), [dealers]);
  const ชื่อดีลเลอร์ = useMemo(() => new Map(dealers.map(d => [d.code, ชื่อแสดง(d.code, d.name)])), [dealers, ชื่อแสดง]);
  // เป็นดีลเลอร์แล้ว (ครบ 100%) = ไปอยู่หน้าดีลเลอร์ ไม่แสดงในหน้านี้ (บอสสั่ง 15 ก.ย. 69)
  //   ตาราง · ตัวกรอง · ส่งออก · การ์ดตัวเลข ใช้รายการนี้ทั้งหมด — ข้อมูลยังอยู่ครบในฐานข้อมูล (ประวัติ/ใบเสนอไม่หาย)
  const รายที่แสดงได้ = useMemo(() => list.filter(p => p.status !== "won"), [list]);
  // ป้ายข้อมูลไม่ครบ/เบอร์ซ้ำ (บอสสั่ง 23 พ.ย. 69 · นำเข้า Facebook เอาทุกข้อมูล) — เทียบเบอร์กับทุกราย (รวมที่เป็นดีลเลอร์แล้ว)
  const เบอร์ซ้ำ = useMemo(() => แผนที่เบอร์ซ้ำ(list), [list]);
  const จังหวัดในข้อมูล = useMemo(
    () => [...new Set(รายที่แสดงได้.map(p => (p.province ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "th")),
    [list],
  );

  const filtered = useMemo(() => รายที่แสดงได้.filter(p => {
    const ผ่านสถานะ =
      statusFilter === "all" ? true
      // กำลังคุย = นิยามเดียวกับการ์ด (ฐาน kpi_cards: ทุกขั้นที่ยังไม่จบ ไม่นับไม่สำเร็จ) — เดิมกดการ์ดได้ "ทุกสถานะ" 141 ขณะการ์ด 139 (ผู้ตรวจ 23 พ.ย. 69)
      : statusFilter === "talking" ? กำลังคุย(p)
      : statusFilter === "due" ? ถึงกำหนดติดตาม(p, APP_NOW_ISO)
      : statusFilter === "idle7" ? ไม่ได้ติดต่อเกิน(p, 7, APP_NOW_ISO)
      : statusFilter === "idle14" ? ไม่ได้ติดต่อเกิน(p, 14, APP_NOW_ISO)
      : statusFilter === "idle30" ? ไม่ได้ติดต่อเกิน(p, 30, APP_NOW_ISO)
      : statusFilter.startsWith("sub:") ? p.status === "considering" && ย่อย.get(p.id)?.key === statusFilter.slice(4)
      : p.status === statusFilter;
    return ผ่านสถานะ && (provinceFilter === "all" || (p.province ?? "").trim() === provinceFilter) && ตรงกับคำค้น(p, q);
  }), [รายที่แสดงได้, statusFilter, provinceFilter, q, ย่อย]);
  // บอร์ด: คอลัมน์ "ปิดแล้ว" มีผู้สนใจที่เป็นดีลเลอร์แล้วด้วย (ลิงก์ไปแผงดีลเลอร์ · ข้อ 17 ตาราง FLOW · บอสสั่ง 13 พ.ย. 69)
  //   ตาราง · ตัวกรอง · ส่งออก · การ์ดตัวเลข ยังไม่นับรายที่เป็นดีลเลอร์แล้ว (บอสสั่ง 15 ก.ย. 69) · ตัวกรองสถานะเฉพาะ (ไม่ใช่ "ทุกสถานะ") = ไม่ใส่
  const บนบอร์ด = useMemo(() => statusFilter !== "all" ? filtered : [...filtered,
    ...list.filter(p => p.status === "won" && !!p.dealerCode && (provinceFilter === "all" || (p.province ?? "").trim() === provinceFilter) && ตรงกับคำค้น(p, q))],
  [filtered, list, statusFilter, provinceFilter, q]);
  // การ์ดเดินตามตัวกรองจังหวัด/คำค้น (บอสตัดสิน 27 ต.ค. 69) — ชุดจากทุกราย รวมที่เป็นดีลเลอร์แล้ว (การ์ด "เป็นดีลเลอร์แล้วเดือนนี้")
  //   ตัวกรองสถานะ = ปุ่มเดียวกับการ์ด "ถึงกำหนดติดตาม" → ไม่ใช่ตัวกรองของการ์ด (กดการ์ดแล้วใบอื่นต้องไม่เปลี่ยน)
  const ชุดการ์ด = useMemo(() => ชุดที่กรอง(list, p => (provinceFilter === "all" || (p.province ?? "").trim() === provinceFilter) && ตรงกับคำค้น(p, q), p => p.id),
    [list, provinceFilter, q]);
  const kpi = useKpiCards("hq.prospects", { ...ช่วงเดือนนี้, today: ช่วงเดือนนี้.end, filters: ชุดการ์ด, รุ่น: รุ่นการ์ด });
  // การ์ด "เป็นดีลเลอร์แล้วเดือนนี้" กด = หน้าดีลเลอร์เฉพาะรายในการ์ด (นิยามเดียวกับฐาน: won + converted_at วันไทยอยู่ในเดือนนี้ · ตามตัวกรองจังหวัด/คำค้น)
  //   เดิมพาไป /hq/dealers ไม่กรอง (ผู้ตรวจ 23 พ.ย. 69)
  const รหัสเป็นดีลเลอร์เดือนนี้ = useMemo(() => [...new Set(list.filter(p => p.status === "won" && !!p.dealerCode && !!p.convertedAt
      && (provinceFilter === "all" || (p.province ?? "").trim() === provinceFilter) && ตรงกับคำค้น(p, q)
      && (() => { const ว = new Date(new Date(p.convertedAt!).getTime() + 7 * 3_600_000).toISOString().slice(0, 10); return ว >= ช่วงเดือนนี้.start && ว <= ช่วงเดือนนี้.end; })())
    .map(p => p.dealerCode!))].sort(), [list, provinceFilter, q, ช่วงเดือนนี้]);


  // ── เพิ่มรายใหม่ ──
  function เปิดเพิ่ม() {
    setเพิ่มใหม่(true); setร่าง(ร่างว่าง()); setFormErr(""); บังคับ.ล้างทั้งหมด();
  }
  const ตั้งค่า = <K extends keyof DealerProspect>(k: K, v: DealerProspect[K]) => { setร่าง(r => ({ ...r, [k]: v })); บังคับ.ล้าง(k); };
  // รูปประจำตัว — ย่อเหลือ 256px ก่อนเก็บ แบบเดียวกับรูปลูกค้าเป้าหมายของดีลเลอร์ (fileToResizedDataURL)
  async function อัปโหลดรูป(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";   // ให้เลือกไฟล์เดิมซ้ำได้หลังถูกปฏิเสธ
    if (!file) return;
    try { ตั้งค่า("logo", await fileToResizedDataURL(file, 256)); }
    catch (err) { แจ้งพลาด(err instanceof Error ? err.message : "ใช้ไฟล์นี้เป็นรูปไม่ได้"); }
  }
  // เปลี่ยนภาค → ล้างจังหวัดที่ไม่อยู่ในภาคใหม่ (กันภาค "ใต้" คู่จังหวัด "เชียงใหม่") · "ทุกภาค" = "ทุกจังหวัด" ให้เอง
  const เปลี่ยนภาคร่าง = (region: string) => setร่าง(r => ({
    ...r,
    region: region || null,
    province: region === ALL_REGIONS ? ALL_PROVINCES
      : region && provincesOfRegion(region).includes(r.province ?? "") ? r.province : null,
  }));

  async function บันทึก() {
    if (!เพิ่มใหม่ && !รายที่เปิด) return;
    // ขั้น/เหตุผล/ดีลเลอร์ที่ผูก มาจากของจริงล่าสุดเสมอ — ฟอร์มนี้แก้แค่ข้อมูลผู้ติดต่อ (ขั้นเปลี่ยนจากแท็บงานเท่านั้น)
    const row = เตรียมบันทึก(รายที่เปิด && !เพิ่มใหม่
      ? { ...ร่าง, status: รายที่เปิด.status, lostReason: รายที่เปิด.lostReason, dealerCode: รายที่เปิด.dealerCode, convertedAt: รายที่เปิด.convertedAt }
      : { ...ร่าง, status: "new" });
    if (!บังคับ.ตรวจ(ชุดบังคับ(ร่าง))) { setFormErr(สรุปช่องที่ขาด(ชุดบังคับ(ร่าง), ตรวจช่องบังคับ(ชุดบังคับ(ร่าง)))); return; }
    const ผิด = ตรวจผู้สนใจ(row);
    if (ผิด) { setFormErr(ผิด); return; }
    setSaving(true); setFormErr("");
    try {
      if (เพิ่มใหม่) {
        const saved = await prospectsRepo.create(row);
        setList(l => [saved, ...l]);
        แจ้งสำเร็จ(`เพิ่ม “${saved.name}” แล้ว — เริ่มจากบันทึกการติดต่อครั้งแรก`);
        setเพิ่มใหม่(false);
        เปิดแผง(saved, "tasks");   // เพิ่มเสร็จพาเข้างานทันที แบบเดียวกับฝั่งดีลเลอร์
      } else if (รายที่เปิด) {
        const saved = await prospectsRepo.update({ ...row, id: รายที่เปิด.id, createdAt: รายที่เปิด.createdAt });
        setList(l => l.map(x => x.id === saved.id ? saved : x));
        setรายที่เปิด(saved);
        แจ้งสำเร็จ("บันทึกข้อมูลแล้ว");
      }
    } catch (e) {
      setFormErr(friendlyError(e, "บันทึกไม่สำเร็จ"));
    } finally {
      setSaving(false);
    }
  }

  // ── เปลี่ยนขั้นจากแท็บงาน ──
  //   โยน = true: ผิดพลาดโยนออกไป (กล่องเหตุผลกลางแสดงในกล่อง · ไม่สำเร็จ) · ไม่ใช่ = แจ้งด้วยข้อความกลาง
  async function เปลี่ยนขั้น(next: DealerProspectStatus, lostReason?: string, โยน = false) {
    if (รายที่เปิด) await เปลี่ยนขั้นของ(รายที่เปิด, next, lostReason, โยน);
  }
  /** เปลี่ยนขั้นของรายใดก็ได้ (แผง · บอร์ด) — ฐานตัดสินซ้ำ (ทีละขั้น · ห้ามถอย) */
  async function เปลี่ยนขั้นของ(ราย: DealerProspect, next: DealerProspectStatus, lostReason?: string, โยน = false) {
    setStageBusy(true);
    try {
      const row = เตรียมบันทึก({ ...ราย, status: next, lostReason: next === "lost" ? lostReason : null });
      const saved = await prospectsRepo.update({ ...row, id: ราย.id, createdAt: ราย.createdAt });
      setList(l => l.map(x => x.id === saved.id ? saved : x));
      if (เปิดอยู่Ref.current === saved.id) setรายที่เปิด(saved);
      void โหลดของราย(saved.id);
    } catch (e) {
      if (โยน) throw e;
      แจ้งพลาด(friendlyError(e, "เปลี่ยนขั้นไม่สำเร็จ"));
    } finally {
      setStageBusy(false);
    }
  }

  // ── ย้ายไปขั้นถัดไปด้วยฟอร์มของขั้นนั้น (บอร์ดลาก · ปุ่ม "ย้ายไปขั้น…" · ติ๊กงานในแผง ใช้ทางเดียวกัน · บอสสั่ง 5 พ.ย. 69) ──
  //   การ์ดย้ายเมื่อบันทึกสำเร็จเท่านั้น (ข้อมูลเปลี่ยน) · ยกเลิกฟอร์ม = ข้อมูลไม่เปลี่ยน การ์ดอยู่ที่เดิม
  async function ไปขั้นด้วยฟอร์ม(p: DealerProspect, ฟอร์ม: Exclude<ฟอร์มขั้นผู้สนใจ, "close">) {
    if (ฟอร์ม === "contact" || ฟอร์ม === "meeting") {
      if (รายที่เปิด?.id !== p.id) เปิดแผง(p, "contact"); else setแท็บที่เปิด("contact");
      setโหมดนัดคุย(ฟอร์ม === "meeting"); setฟอร์มติดต่อเปิด(true);
    } else if (ฟอร์ม === "proposal") {
      if (รายที่เปิด?.id !== p.id) เปิดแผง(p, "proposals"); else setแท็บที่เปิด("proposals");
      setสัญญาณออกใบ(n => n + 1);
    } else if (ฟอร์ม === "profile") {
      const ตกลง = await ยืนยัน({ หัวข้อ: `ยืนยันว่าส่งข้อมูลบริษัทให้ “${p.name}” แล้ว ?`, รายละเอียด: ข้อความยืนยันส่งข้อมูลบริษัท,
        ปุ่มตกลง: "ยืนยันส่งแล้ว", ปุ่มกำลังทำ: "กำลังบันทึก…", ทำ: () => เปลี่ยนขั้นของ(p, "profile_sent", undefined, true) });
      if (!ตกลง) ลำดับRef.current = null;   // ยกเลิกกลางทาง = หยุดลำดับ การ์ดอยู่ตามสถานะจริง
    }
  }
  /** ไม่สำเร็จ = เหตุผลบังคับ (คอลัมน์ปิดแล้ว › ไม่สำเร็จ) */
  async function ปิดไม่สำเร็จ(p: DealerProspect) {
    await ถามเหตุผล({ หัวข้อ: `ปิด “${p.name}” ว่าไม่สำเร็จ ?`, รายละเอียด: "เปิดติดตามใหม่ได้ภายหลัง", ป้ายช่อง: "เหตุผลที่ไม่สำเร็จ",
      ตัวเลือกรหัส: ตัวเลือกกล่องเหตุผล(เหตุผลกลาง.items), ปุ่มตกลง: "ยืนยันไม่สำเร็จ", ปุ่มกำลังทำ: "กำลังบันทึก…", อันตราย: true,
      ทำ: เหตุผล => เปลี่ยนขั้นของ(p, "lost", เหตุผล, true) });
  }
  /** วางการ์ดในคอลัมน์ (ลาก · ปุ่ม "ย้ายไปขั้น…") — ปิดแล้ว = ให้เลือกผล · อื่น ๆ = เริ่มฟอร์มแรกที่ขาด */
  function วางในคอลัมน์(p: DealerProspect, ไป: คอลัมน์ผู้สนใจ) {
    ลำดับRef.current = null;
    if (ไป === "closed") { setเลือกปิด(p); return; }
    const ฟอร์ม = ขั้นที่ขาด(p.status, ไป);
    if (!ฟอร์ม || ฟอร์ม === "close") return;
    ลำดับRef.current = { id: p.id, ไป, ทำอยู่: ฟอร์ม };
    void ไปขั้นด้วยฟอร์ม(p, ฟอร์ม);
  }
  // บันทึกฟอร์มแล้วสถานะในรายการเปลี่ยน → เปิดฟอร์มถัดไปที่ขาด · ถึงคอลัมน์แล้ว = จบ · เดินหน้าอย่างเดียว (รายการเก่าที่โหลดมาช้าไม่เปิดฟอร์มเดิมซ้ำ)
  useEffect(() => {
    const ล = ลำดับRef.current;
    if (!ล) return;
    const p = list.find(x => x.id === ล.id);
    const ต่อ = p ? ขั้นที่ขาด(p.status, ล.ไป) : null;
    if (!p || !ต่อ || ต่อ === "close") { ลำดับRef.current = null; return; }
    const ลำดับขั้น: ฟอร์มขั้นผู้สนใจ[] = ["contact", "profile", "meeting", "proposal"];
    if (ลำดับขั้น.indexOf(ต่อ) <= ลำดับขั้น.indexOf(ล.ทำอยู่)) return;
    ลำดับRef.current = { ...ล, ทำอยู่: ต่อ };
    void ไปขั้นด้วยฟอร์ม(p, ต่อ);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list]);
  /** ยกเลิกงานล่าสุดที่ติ๊ก = ถอย 1 ขั้น (บอสตอบ 5 พ.ย. 69 · ฐานยอมทางนี้ทางเดียว prospect_undo_last_task) */
  async function ยกเลิกงานล่าสุด(p: DealerProspect) {
    setStageBusy(true);
    try {
      const saved = await prospectsRepo.undoLastTask(p.id);
      setList(l => l.map(x => x.id === saved.id ? saved : x));
      if (เปิดอยู่Ref.current === saved.id) setรายที่เปิด(saved);
      void โหลดของราย(saved.id);
    } catch (e) {
      แจ้งพลาด(friendlyError(e, "ยกเลิกงานไม่สำเร็จ"));
    } finally {
      setStageBusy(false);
    }
  }
  /** ติ๊กงานในแผง → ขั้นที่มีฟอร์ม (ส่งข้อมูลบริษัท = ยืนยัน · นัดคุย = ฟอร์มนัดคุย) ไปทางเดียวกับบอร์ด · เปิดติดตามใหม่ = เปลี่ยนตรง */
  function ไปขั้นจากงาน(p: DealerProspect, next: DealerProspectStatus) {
    if (p.status !== "lost" && next === "profile_sent") return void ไปขั้นด้วยฟอร์ม(p, "profile");
    if (p.status !== "lost" && next === "meeting") return void ไปขั้นด้วยฟอร์ม(p, "meeting");
    void เปลี่ยนขั้นของ(p, next);
  }

  async function ลบ(p: DealerProspect) {
    if (!(await ยืนยัน({
      หัวข้อ: `ลบ “${p.name}” ออกจากผู้สนใจ ?`,
      // ลบรายที่เป็นดีลเลอร์แล้ว = ลบแค่ประวัติการติดตาม ดีลเลอร์และบัญชีเข้าระบบยังอยู่ครบ — ต้องบอกให้ชัด
      รายละเอียด: p.status === "won" && p.dealerCode
        ? `ดีลเลอร์ ${ชื่อแสดง(p.dealerCode)} ที่สร้างไปแล้วจะยังอยู่ครบ — ลบเฉพาะประวัติการติดตามรายนี้ · ย้อนกลับไม่ได้`
        : "ใบค่าแฟรนไชส์และประวัติของรายนี้จะหายไปด้วย · ย้อนกลับไม่ได้",
      ปุ่มตกลง: "ลบผู้สนใจ", อันตราย: true,
    }))) return;
    try {
      await prospectsRepo.remove(p.id);
      setList(l => l.filter(x => x.id !== p.id));
      ปิดแผงทันที();
    } catch (e) {
      แจ้งพลาด(friendlyError(e, "ลบไม่สำเร็จ"));
    }
  }

  // ── ตั้งเป็นดีลเลอร์ ──
  // โหมดตั้งต้นของกล่อง: "new" = สร้างดีลเลอร์ใหม่ (ต้องพร้อม) · "existing" = ผูกกับดีลเลอร์เดิม (กดได้เสมอ · บอสตัดสิน 5 พ.ย. 69 ข้อ ด)
  function เปิดตั้งดีลเลอร์(p: DealerProspect, โหมด: "new" | "existing" = "new") {
    // เดาภาคจากจังหวัดที่บันทึกไว้ให้ก่อน — ถ้าจังหวัดสะกดไม่ตรงรายการ ปล่อยว่างให้เลือกเอง ไม่เดาต่อ
    const ภาค = p.region || regionOf(p.province ?? "") || "";
    const จังหวัดเดิม = (p.province ?? "").trim();
    const จังหวัดใช้ได้ = ภาค === ALL_REGIONS
      ? จังหวัดเดิม === ALL_PROVINCES || provincesOfRegion(ALL_REGIONS).includes(จังหวัดเดิม)
      : !!ภาค && provincesOfRegion(ภาค).includes(จังหวัดเดิม);
    setConverting(p);
    setโหมดตั้ง(โหมด);
    setฟอร์ม({
      code: "", name: p.name, region: ภาค,
      // ดีลเลอร์ 1 ราย ดูแล 1 จังหวัดพอดี (บอสสั่ง 29 ต.ค. 69) — "ทุกจังหวัด" ไม่ใช่จังหวัด ตั้งให้ไม่ได้
      province: จังหวัดใช้ได้ && จังหวัดเดิม !== ALL_PROVINCES ? จังหวัดเดิม : "",
      address: "", taxId: "",
      email: p.email ?? "", password: "", existingCode: "",
    });
    setConvErr(""); บังคับแปลง.ล้างทั้งหมด();
    setเจ้าของพื้นที่(null); setพื้นที่ผิด("");
    setยังไม่พร้อมแปลง(undefined);
    proposalsRepo.conversionReady(p.id).then(setยังไม่พร้อมแปลง)
      .catch(e => setยังไม่พร้อมแปลง(friendlyError(e, "ตรวจใบค่าแฟรนไชส์ไม่สำเร็จ — ปิดแล้วเปิดใหม่")));
    territoriesRepo.owners().then(list => {
      const m = new Map<string, string[]>();
      for (const x of list) m.set(x.province, [...(m.get(x.province) ?? []), x.dealerCode]);
      setเจ้าของพื้นที่(m);   // แสดงว่าจังหวัดที่เลือกมีดีลเลอร์รายไหนดูแลอยู่แล้ว (เลือกได้ · ใบ 0214)
    }).catch(e => { logRepoRead("territories.owners(convert)", e); setพื้นที่ผิด(friendlyError(e, "โหลดพื้นที่ของดีลเลอร์ไม่สำเร็จ")); });
  }

  function เปลี่ยนภาค(region: string) {
    setฟอร์ม(f => ({
      ...f, region,
      province: provincesOfRegion(region).includes(f.province) ? f.province : "",
    }));
  }

  async function ยืนยันตั้งดีลเลอร์() {
    if (!converting) return;
    setConvErr("");
    if (โหมดตั้ง === "existing") {
      if (!ครบช่องแปลง("existing")) return;
      const row = เตรียมบันทึก({
        ...converting, status: "won", dealerCode: ฟอร์ม.existingCode, convertedAt: new Date().toISOString(), lostReason: null,
      });
      const ผิด = ตรวจผู้สนใจ(row);
      if (ผิด) { setConvErr(ผิด); return; }
      const ผูกอยู่ = list.find(x => x.id !== converting.id && x.dealerCode === ฟอร์ม.existingCode);
      if (ผูกอยู่) { setConvErr(`ดีลเลอร์ ${ชื่อแสดง(ฟอร์ม.existingCode)} ถูกผูกกับ “${ผูกอยู่.name}” อยู่แล้ว — หนึ่งสาขาผูกได้รายเดียว`); return; }
      setConvBusy(true);
      try {
        const code = ฟอร์ม.existingCode;
        if (REAL_BACKEND) {
          // เซิร์ฟเวอร์ตรวจสาขามีจริง/เปิดใช้งาน/ยังไม่ถูกผูก และบันทึกการใช้งานให้เอง (บอสสั่ง 15 ก.ย. 69)
          const res = await linkProspectToDealer(converting.id, code);
          if (!res.ok) { setConvErr(res.error); return; }
          setList(l => l.map(x => x.id === converting.id ? { ...x, status: "won", dealerCode: code } : x));
          if (!res.hasAccount) setผูกแล้วไม่มีบัญชี({ name: converting.name, code });
        } else {
          const saved = await prospectsRepo.update({ ...row, id: converting.id, createdAt: converting.createdAt });
          setList(l => l.map(x => x.id === saved.id ? saved : x));
        }
        แจ้งสำเร็จ(`ผูก “${converting.name}” กับดีลเลอร์ ${ชื่อแสดง(code)} แล้ว — ย้ายไปอยู่หน้าดีลเลอร์`);
        setConverting(null); ปิดแผงทันที();
      } catch (e) {
        setConvErr(friendlyError(e, "บันทึกไม่สำเร็จ"));
      } finally {
        setConvBusy(false);
      }
      return;
    }

    // สร้างดีลเลอร์ใหม่ — ตรวจที่หน้าจอก่อนเพื่อบอกตรงช่องที่ผิด (เซิร์ฟเวอร์ตรวจซ้ำเสมอ)
    if (ยังไม่พร้อมแปลง !== null) { setConvErr(ยังไม่พร้อมแปลง ?? "กำลังตรวจใบค่าแฟรนไชส์ — รอสักครู่"); return; }
    if (!ครบช่องแปลง("new")) return;
    const code = ฟอร์ม.code.trim().toUpperCase();
    if (!/^[A-Z]{2,5}$/.test(code)) { setConvErr("รหัสดีลเลอร์ต้องเป็นตัวอักษร A–Z 2–5 ตัว (ห้ามมีตัวเลข)"); return; }
    if (dealers.some(d => d.code === code)) { setConvErr(`รหัส “${code}” มีอยู่แล้ว`); return; }
    if (!ฟอร์ม.name.trim()) { setConvErr("ต้องกรอกชื่อดีลเลอร์"); return; }
    if (!ฟอร์ม.region) { setConvErr("ต้องเลือกภาคก่อน — รายการจังหวัดขึ้นกับภาคที่เลือก"); return; }
    if (!ฟอร์ม.province || !provincesOfRegion(ALL_REGIONS).includes(ฟอร์ม.province)) { setConvErr("ต้องเลือกจังหวัดที่ดูแล 1 จังหวัดจากรายชื่อ"); return; }
    const อีเมล = ฟอร์ม.email.trim();
    if (อีเมล && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(อีเมล)) { setConvErr("รูปแบบอีเมลไม่ถูกต้อง เช่น name@example.com"); return; }
    if (ฟอร์ม.password && ฟอร์ม.password.length < 8) { setConvErr("รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร"); return; }

    // โหมดเดโม (ไม่มีระบบยืนยันตัวตนจริง) — สร้างทะเบียนสาขาในเครื่องแล้วผูกรายนี้ ให้เล่นครบวงได้เหมือนของจริง
    //   ⚠️ ตัวเก็บข้อมูลในเครื่อง "เขียนทับทั้งรายการ" ต้องส่งทะเบียนเดิมทั้งหมดไปด้วยเสมอ ไม่งั้นสาขาอื่นหายหมด
    if (!REAL_BACKEND) {
      setConvBusy(true);
      try {
        invalidateCache("dealers.list");
        const ทะเบียน = await dealersRepo.list();
        const อีเมลเดโม = (อีเมล || อีเมลเข้าระบบของสาขา(code)).toLowerCase();
        if (ทะเบียน.some(d => d.credentials?.email?.toLowerCase() === อีเมลเดโม)) {
          setConvErr(อีเมลซ้ำ);
          return;
        }
        const แถวใหม่: DealerRow = {
          id: code, code, name: ฟอร์ม.name.trim(), province: ฟอร์ม.province, region: ฟอร์ม.region,
          revenueTarget: ใบหลักสำหรับตั้งดีลเลอร์(ใบของรายที่เปิด)?.annualTarget ?? 0, status: "active",
          createdAt: new Date().toISOString(), // ให้ขึ้นบนสุดในตารางดีลเลอร์ (ใหม่ก่อน)
          // ต้องมีอีเมลเข้าระบบ ไม่งั้นหน้าเข้าสู่ระบบแบบตัวอย่างหาสาขานี้ไม่เจอ (เดิมสร้างแล้วเข้าระบบไม่ได้)
          //   ไม่เก็บรหัสผ่าน (ดู DealerCredentials) — โหมดตัวอย่างเข้าด้วยรหัสกลาง DEMO_PASSWORD
          credentials: { email: อีเมลเดโม },
        };
        await dealersRepo.save([...ทะเบียน, แถวใหม่]);
        const row = เตรียมบันทึก({ ...converting, status: "won", dealerCode: code, convertedAt: new Date().toISOString(), lostReason: null });
        const saved = await prospectsRepo.update({ ...row, id: converting.id, createdAt: converting.createdAt });
        setList(l => l.map(x => x.id === saved.id ? saved : x));
        invalidateCache("dealers.list");
        โหลดดีลเลอร์();
        setCreds({ name: แถวใหม่.name, code, email: อีเมลเดโม, password: DEMO_PASSWORD });
        setConverting(null); ปิดแผงทันที();
      } catch (e) {
        setConvErr(friendlyError(e, "สร้างดีลเลอร์ไม่สำเร็จ"));
      } finally {
        setConvBusy(false);
      }
      return;
    }

    setConvBusy(true);
    const res = await createDealerAccount({
      code, name: ฟอร์ม.name.trim(), province: ฟอร์ม.province, region: ฟอร์ม.region,
      // เป้ายอดขายรายปี = เป้ายอดซื้อต่อปีในใบค่าแฟรนไชส์ (บอสสั่ง 14 ก.ย. 69) · ใบไม่ระบุ = 0 (ห้ามเดา)
      //   เซิร์ฟเวอร์อ่านจากใบด้วยกติกาเดียวกันอีกชั้น — ค่าตรงนี้เป็นแค่ค่าสำรองของคำขอ
      revenueTarget: ใบหลักสำหรับตั้งดีลเลอร์(ใบของรายที่เปิด)?.annualTarget ?? 0,
      email: อีเมล || undefined, password: ฟอร์ม.password || undefined,
      address: ฟอร์ม.address.trim(), taxId: ฟอร์ม.taxId.trim(),
      prospectId: converting.id, provinces: [ฟอร์ม.province],   // จังหวัดที่ดูแล = จังหวัดที่ตั้ง 1 จังหวัดพอดี (ฐานกัน ใบ 0259)
    });
    setConvBusy(false);
    if (!res.ok) { setConvErr(res.error); return; } // ล้มเหลวต้องบอกจริง คงฟอร์มไว้ให้แก้

    // ทะเบียนดีลเลอร์ถูกแคชไว้ 30 วินาที — ต้องล้างทันที ไม่งั้นหน้าดีลเลอร์ยังไม่เห็นสาขาใหม่
    invalidateCache("dealers.list");
    โหลดดีลเลอร์();
    await โหลด();
    if (res.prospectLinked === false) {
      // สาขาถูกสร้างแล้วจริง (บัญชีใช้ได้) แต่ผูกกลับมาที่รายนี้ไม่สำเร็จ — บอกทางแก้ที่ทำได้เอง
      แจ้งพลาด(`สร้างดีลเลอร์ ${ฟอร์ม.name.trim() || ชื่อแสดง(code)} แล้ว แต่ผูกกับผู้สนใจรายนี้ไม่สำเร็จ — เปิดรายนี้แล้วเลือก “ผูกกับดีลเลอร์ที่มีอยู่แล้ว”`);
    }
    setCreds({ name: ฟอร์ม.name.trim(), code, email: res.email, password: res.password });
    setConverting(null); ปิดแผงทันที();
  }

  async function คัดลอก(ข้อความ: string, ช่อง: string) {
    try {
      await navigator.clipboard.writeText(ข้อความ);
      setคัดลอกแล้ว(ช่อง);
      setTimeout(() => setคัดลอกแล้ว(""), 1500);
    } catch {
      แจ้งพลาด("คัดลอกไม่สำเร็จ — เลือกข้อความแล้วคัดลอกเองได้");
    }
  }

  const ดูอย่างเดียว = !จัดการได้;
  // ใบที่จะใช้ตั้งดีลเลอร์ (ตอบรับล่าสุด หรือส่งแล้วล่าสุด) — บอกล่วงหน้าในกล่องว่าเป้ายอดขายจะตั้งตามใบไหน
  const ใบหลัก = ใบหลักสำหรับตั้งดีลเลอร์(ใบของรายที่เปิด);
  const มีใบส่งแล้ว = มีใบเสนอที่ส่งแล้ว(ใบของรายที่เปิด);

  // ── ช่องข้อมูลผู้ติดต่อ — ใช้ทั้งหน้าต่างเพิ่มรายใหม่ และแท็บภาพรวม ──
  const ช่องข้อมูล = (
    <fieldset disabled={ดูอย่างเดียว || saving} style={{ border: "none", margin: 0, padding: 0 }}>
      {/* รูปประจำตัวอยู่บนสุด — แบบเดียวกับการ์ดลูกค้าเป้าหมายของดีลเลอร์ (บอสสั่ง 14 ก.ย. 69 · "มีเพิ่มรูปตั้งแต่ในนี้") */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14, flexWrap: "wrap" }}>
        <span style={{ width: 56, height: 56, borderRadius: 14, flexShrink: 0, overflow: "hidden", background: ร่าง.logo ? "#fff" : "#f8fafc",
          border: `1px ${ร่าง.logo ? "solid" : "dashed"} #e5e7eb`, display: "flex", alignItems: "center", justifyContent: "center" }}>
          {ร่าง.logo ? <img src={ร่าง.logo} alt="รูปประจำตัว" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <User size={22} color="#9ca3af" />}
        </span>
        <input ref={รูปRef} type="file" accept="image/*" aria-label="แนบรูปผู้สนใจ" style={{ display: "none" }} onChange={e => void อัปโหลดรูป(e)} />
        <button type="button" onClick={() => รูปRef.current?.click()} className="btn btn-secondary btn-sm" style={{ color: "#374151" }}>
          <Paperclip size={12} /> {ร่าง.logo ? "เปลี่ยนรูป" : "แนบรูป"}
        </button>
        {ร่าง.logo && (
          <button type="button" onClick={() => ตั้งค่า("logo", null)} className="btn btn-secondary btn-sm" style={{ color: "#dc2626" }}>
            <X size={12} /> ลบรูป
          </button>
        )}
        <span style={{ fontSize: "0.68rem", color: MUTED }}>รูปคน/โลโก้ร้าน · ระบบย่อให้เอง</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
        <div style={{ gridColumn: "1 / -1" }}>
          <FieldLabel htmlFor="pr-name" required>ชื่อผู้ติดต่อ / ชื่อบริษัท</FieldLabel>
          <input id="pr-name" className="form-input" value={ร่าง.name ?? ""} onChange={e => ตั้งค่า("name", e.target.value)} placeholder="เช่น คุณสมชาย / หจก. ตัวอย่างสตีล" {...บังคับ.ผูก("name")} />
          <FieldError>{บังคับ.ผิด.name}</FieldError>
        </div>
        <div>
          <label className="form-label" htmlFor="pr-social">ชื่อบนโซเชียล</label>
          <input id="pr-social" className="form-input" value={ร่าง.social ?? ""} onChange={e => ตั้งค่า("social", e.target.value)} placeholder="ชื่อ Facebook / LINE" />
        </div>
        <div>
          <FieldLabel htmlFor="pr-phone" required>เบอร์โทร</FieldLabel>
          {/* พิมพ์ได้แต่ตัวเลข ใส่ขีดให้เอง (บอสสั่ง 14 ก.ย. 69) — ตัวจัดรูปแบบเดียวกับฟอร์มลูกค้า/ลูกค้าเป้าหมายของดีลเลอร์ */}
          <input id="pr-phone" className="form-input" inputMode="tel" value={ร่าง.phone ?? ""} onChange={e => ตั้งค่า("phone", formatPhone(e.target.value))} placeholder="0XX-XXX-XXXX" {...บังคับ.ผูก("phone")} />
          <FieldError>{บังคับ.ผิด.phone}</FieldError>
        </div>
        <div>
          <label className="form-label" htmlFor="pr-email">อีเมล</label>
          <input id="pr-email" className="form-input" type="email" value={ร่าง.email ?? ""} onChange={e => ตั้งค่า("email", e.target.value)} placeholder="name@example.com" />
        </div>
        <div>
          {/* ชื่อตาม FLOW ("ผู้สนใจ เก็บข้อมูลติดต่อ จังหวัด แหล่งที่มา ผู้ดูแลฝั่ง HQ") — เดิม "ช่องทางที่เข้ามา" */}
          <label className="form-label" htmlFor="pr-channel">แหล่งที่มา</label>
          {/* ดรอปดาวน์ (บอสสั่ง 14 ก.ย. 69: "ทำเป็นดรอปดาวน์ด้วย") — ค่าเดิมที่ไม่อยู่ในรายการ (พิมพ์เองสมัยก่อน/นำเข้า) ต้องยังเห็น ไม่หายเงียบ */}
          <select id="pr-channel" className="form-select" value={ร่าง.channel ?? ""} onChange={e => ตั้งค่า("channel", e.target.value || null)} style={{ cursor: "pointer" }}>
            <option value="">— ยังไม่ระบุ —</option>
            {ตัวเลือกช่องทาง.map(c => <option key={c} value={c}>{c}</option>)}
            {ร่าง.channel && !ตัวเลือกช่องทาง.includes(ร่าง.channel) && (
              <option value={ร่าง.channel}>{ร่าง.channel} (ตามที่บันทึกไว้)</option>
            )}
          </select>
        </div>
        {/* ภาคมาก่อนจังหวัด — จังหวัดที่เลือกได้ขึ้นกับภาคที่เลือก (บอสสั่ง 14 ก.ย. 69) · "ทุกภาค" = ทั่วประเทศ */}
        <div>
          <label className="form-label" htmlFor="pr-region">ภาค</label>
          <select id="pr-region" className="form-select" value={ร่าง.region ?? ""} onChange={e => เปลี่ยนภาคร่าง(e.target.value)} style={{ cursor: "pointer" }}>
            <option value="">— ยังไม่ระบุ —</option>
            {REGIONS.map(r => <option key={r} value={r}>{ชื่อภาค(r)}</option>)}
            <option value={ALL_REGIONS}>{ALL_REGIONS} (ทั่วประเทศ)</option>
          </select>
        </div>
        <div>
          <label className="form-label" htmlFor="pr-province">จังหวัด</label>
          {/* จังหวัดที่บันทึกไว้แต่ไม่อยู่ในรายการ (ข้อมูลเก่าพิมพ์ย่อ เช่น "ปทุม") ต้องยังเห็นค่าเดิม ไม่หายเงียบตอนเปิดมาแก้ */}
          <ProvinceSelect id="pr-province" label="จังหวัด" className="form-select" value={ร่าง.province ?? ""} onChange={v => ตั้งค่า("province", v || null)} style={{ cursor: "pointer" }}
            options={provincesOfRegion(ร่าง.region ?? "")} ว่าง={ร่าง.region ? "— ยังไม่ระบุ —" : "— เลือกภาคก่อน —"}
            ก่อน={ร่าง.region === ALL_REGIONS && <option value={ALL_PROVINCES}>{ALL_PROVINCES}</option>}
            หลัง={ร่าง.province && ร่าง.province !== ALL_PROVINCES && !provincesOfRegion(ร่าง.region ?? "").includes(ร่าง.province) && (
              <option value={ร่าง.province}>{ร่าง.province} (ตามที่บันทึกไว้)</option>
            )} />
        </div>
        <div>
          <label className="form-label" htmlFor="pr-type">ประเภทธุรกิจ</label>
          {/* พิมพ์เอง (บอสสั่ง 3 พ.ย. 69 · ตาม FLOW H2) — รายการประเภทธุรกิจในหน้าตั้งค่าเอาออกแล้ว · ค่าเดิมแสดงตามที่บันทึก */}
          <input id="pr-type" className="form-input" value={ร่าง.businessType ?? ""} onChange={e => ตั้งค่า("businessType", e.target.value)} placeholder="เช่น ผู้รับเหมา / ขายเหล็ก / สถาปนิก" />
        </div>
        <div>
          <label className="form-label" htmlFor="pr-assigned">ผู้ดูแล (สำนักงานใหญ่)</label>
          <select id="pr-assigned" className="form-select" value={ร่าง.assigned ?? ""} onChange={e => ตั้งค่า("assigned", e.target.value || null)} style={{ cursor: "pointer" }}>
            <option value="">— ยังไม่ระบุ —</option>
            {ผู้ใช้HQ.map(u => <option key={u.id} value={u.name}>{u.name}{u.department ? ` · ${u.department}` : ""}</option>)}
            {/* ชื่อที่บันทึกไว้ก่อนแต่ไม่อยู่ในรายชื่อแล้ว (พิมพ์เองสมัยก่อน / ผู้ใช้ถูกปิด) ต้องยังเห็นค่าเดิม ไม่หายเงียบ */}
            {ร่าง.assigned && !ผู้ใช้HQ.some(u => u.name === ร่าง.assigned) && (
              <option value={ร่าง.assigned}>{ร่าง.assigned} (ตามที่บันทึกไว้)</option>
            )}
          </select>
        </div>
        <div>
          {/* แสดงปี พ.ศ. (ผลตรวจเทียบ FLOW รอบ 5 แถว 5) — ช่อง type="date" ของเบราว์เซอร์ขึ้น 28/10/2026 · dd/mm/yyyy
              ใช้ช่องกลาง ThaiDateInput ตัวเดียวกับ "ยืนราคาถึง" · ค่าที่เก็บยังเป็น YYYY-MM-DD เหมือนเดิม */}
          <label className="form-label" htmlFor="pr-first">เริ่มติดต่อ</label>
          <ThaiDateInput id="pr-first" ariaLabel="เริ่มติดต่อ" width="100%" value={ร่าง.firstContact ?? ""} onChange={v => ตั้งค่า("firstContact", v || null)} />
        </div>
        <div>
          <label className="form-label" htmlFor="pr-follow">ติดตามครั้งถัดไป</label>
          <ThaiDateInput id="pr-follow" ariaLabel="ติดตามครั้งถัดไป" width="100%" value={ร่าง.followUp ?? ""} onChange={v => ตั้งค่า("followUp", v || null)} />
        </div>
        <div style={{ gridColumn: "1 / -1" }}>
          <label className="form-label" htmlFor="pr-note">หมายเหตุ</label>
          <textarea id="pr-note" className="form-input" rows={3} value={ร่าง.note ?? ""} onChange={e => ตั้งค่า("note", e.target.value)} placeholder="ข้อมูลที่ควรรู้เกี่ยวกับรายนี้ (สิ่งที่คุยแต่ละครั้ง ให้บันทึกในแท็บบันทึกการติดต่อ)" style={{ resize: "vertical" }} />
        </div>
      </div>
    </fieldset>
  );

  return (
    <div className="erp">
      <TopbarActions>
        <ExportMenu
          filename="hq-prospects"
          title="ผู้สนใจเป็นดีลเลอร์"
          headers={["ชื่อ", "ชื่อบนโซเชียล", "เบอร์โทร", "อีเมล", "ภาค", "จังหวัด", "ประเภทธุรกิจ", "แหล่งที่มา", "เริ่มติดต่อ", "ติดตามครั้งถัดไป", "สถานะ", "เหตุผลที่ไม่สำเร็จ", "ผู้ดูแล", "รหัสดีลเลอร์", "หมายเหตุ"]}
          rows={filtered.map(p => [
            p.name, p.social ?? "", p.phone ?? "", p.email ?? "", p.region ?? "", p.province ?? "", p.businessType ?? "", p.channel ?? "",
            p.firstContact ?? "", p.followUp ?? "", ป้ายขั้น(p), เหตุผลกลาง.ป้าย(p.lostReason, ""), p.assigned ?? "",
            p.dealerCode ?? "", p.note ?? "",
          ])}
        />
        {จัดการได้ && (
          // บอสสั่ง 20 พ.ย. 69 (ดู 471cf822): เอาปุ่ม "นำเข้าจากไฟล์" ออก "มี นำเข้าจาก Google Sheets แล้ว" — ไม่มีทางเลือกไฟล์บนหน้านี้
          //   แบบฟอร์มตัวอย่าง + ชุดที่นำเข้าล่าสุด/ยกเลิกชุดนี้ อยู่ในหน้าต่างนำเข้าตามเดิม
          <button type="button" className="btn btn-secondary btn-sm" style={{ gap: 6 }} onClick={() => setเปิดนำเข้า(true)}>
            <Sheet size={14} /> นำเข้าจาก Google Sheets
          </button>
        )}
        {จัดการได้ && (
          <button className="btn btn-primary btn-sm" onClick={เปิดเพิ่ม}>
            <UserPlus size={14} /> เพิ่มผู้สนใจ
          </button>
        )}
      </TopbarActions>
      <ProspectImportModal open={เปิดนำเข้า} onClose={() => setเปิดนำเข้า(false)}
        onImported={() => { void prospectsRepo.list().then(setList).catch(() => {}); }}
        เบอร์ที่มีอยู่={list.map(p => p.phone ?? "").filter(Boolean)}
        รายที่มีอยู่={list.filter(p => p.phone).map(p => ({ phone: p.phone ?? "", name: p.name ?? "" }))}
        แหล่งที่มา={ค่าตั้ง.channels} เหตุผลไม่สำเร็จ={เหตุผลกลาง.items} />

      {/* การ์ด KPI 4 ใบ (บอสสั่ง 22 ต.ค. 69 · ใบ 0246) — ตัวเลขคิดที่ฐาน (kpi_cards) · เดินตามตัวกรองจังหวัด/คำค้น (บอสตัดสิน 27 ต.ค. 69)
            หน้านี้ไม่มีตัวกรองช่วงเวลา → "เป็นดีลเลอร์แล้ว" นับเดือนนี้ (บอสตัดสิน 27 ต.ค. 69) · กดการ์ด = ไปรายการที่ตรงเรื่อง */}
      <KpiRow label="สรุปผู้สนใจเป็นดีลเลอร์" range={ช่วงเดือนนี้}>
        <KpiCard kpi="talking" testId="prospect-talking" label="กำลังคุย" value={นับ(ค่า(kpi, "talking"))} rawValue={ค่า(kpi, "talking")} unit="ราย · ทุกขั้นที่ยังไม่จบ"
          icon={Users} actionLabel={statusFilter === "talking" ? "กดอีกครั้งเพื่อแสดงทั้งหมด" : "ดูรายการ"} onClick={() => { setStatusFilter(statusFilter === "talking" ? "all" : "talking"); setPage(0); }} />
        <KpiCard kpi="followDue" label="ถึงกำหนดติดตาม" value={นับ(ค่า(kpi, "followDue"))} rawValue={ค่า(kpi, "followDue")} unit="ราย · วันนัดติดตามถึงแล้ว"
          danger={(ค่า(kpi, "followDue") ?? 0) > 0} icon={AlarmClock} color="#EA580C" bg="#FEF0E6"
          actionLabel={statusFilter === "due" ? "กดอีกครั้งเพื่อแสดงทั้งหมด" : "ดูรายการ"} onClick={() => { setStatusFilter(statusFilter === "due" ? "all" : "due"); setPage(0); }} />
        {/* ไม่ได้ติดต่อ 14 วัน (บอสสั่ง 1 พ.ย. 69 · แทน "รอตอบใบค่าแฟรนไชส์" ที่ยังดูได้ที่หน้าใบค่าแฟรนไชส์ · ใบ 0270) — สูตรเดียวกับตัวกรอง idle14 */}
        <KpiCard kpi="idle14" label="ไม่ได้ติดต่อ 14 วัน" value={นับ(ค่า(kpi, "idle14"))} rawValue={ค่า(kpi, "idle14")} unit="ราย · ยังติดตามอยู่ เงียบ 14 วันขึ้นไป"
          danger={(ค่า(kpi, "idle14") ?? 0) > 0} icon={PhoneOff} color="#7C3AED" bg="#F3E8FF"
          actionLabel={statusFilter === "idle14" ? "กดอีกครั้งเพื่อแสดงทั้งหมด" : "ดูรายการ"} onClick={() => { setStatusFilter(statusFilter === "idle14" ? "all" : "idle14"); setPage(0); }} />
        <KpiCard kpi="converted" label="เป็นดีลเลอร์แล้วเดือนนี้" value={นับ(ค่า(kpi, "converted"))} rawValue={ค่า(kpi, "converted")} unit="ราย · ตั้งเป็นดีลเลอร์ในเดือนนี้"
          icon={Store} color="#16A34A" bg="#E6F7EE" actionLabel="ดูรายการ"
          onClick={() => router.push(`/hq/dealers?codes=${encodeURIComponent(รหัสเป็นดีลเลอร์เดือนนี้.join(","))}&from=prospects-month`)} />
      </KpiRow>

      {ภาพรวม && (() => {
        return (
          <div className="card" data-testid="prospect-overview" style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap", padding: "10px 14px", marginBottom: 12, fontSize: "0.8rem", color: "#374151" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <MapPin size={13} color="#b45309" /> จังหวัดที่มีผู้สนใจแต่ยังไม่มีดีลเลอร์:
              {ภาพรวม.provincesNoDealer.length === 0
                ? <b data-testid="provinces-no-dealer" style={{ color: "#059669" }}>ไม่มี</b>
                : <b data-testid="provinces-no-dealer" style={{ color: "#b45309" }}>{ภาพรวม.provincesNoDealer.map(x => `${x.province} (${x.leads})`).join(" · ")}</b>}
            </span>
          </div>
        );
      })()}

      {/* Toolbar */}
      <div className="card" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "10px 14px", marginBottom: 16 }}>
        <div className="search-bar">
          <Search size={14} color="#9ca3af" />
          <input aria-label="ค้นหาผู้สนใจ" value={q} onChange={e => { setQ(e.target.value); setPage(0); }} placeholder="ค้นหาชื่อ / เบอร์โทร / จังหวัด / ประเภทธุรกิจ..." />
          {q && <button aria-label="ล้างคำค้น" onClick={() => { setQ(""); setPage(0); }} style={{ background: "none", border: "none", cursor: "pointer", color: "#9ca3af", display: "flex", padding: 0 }}><X size={13} /></button>}
        </div>
        <div style={{ flex: 1 }} />
          {/* ตัวกรองติดตามด่วน (สเปก: ไม่ได้ติดต่อ 7 / 14 / 30 วัน) — นับเฉพาะรายที่ยังติดตามอยู่ */}
        <FilterSelect label="กรองตามสถานะ" caption="ทุกสถานะ" all="all" value={statusFilter} onChange={v => { setStatusFilter(v as ตัวกรองสถานะ); setPage(0); }}
          options={[{ v: "talking", l: "กำลังคุย (ทุกขั้นที่ยังไม่จบ)" }, { v: "due", l: "ถึงกำหนดติดตาม" },
            ...เกณฑ์ไม่ได้ติดต่อ.map(ว => ({ v: `idle${ว}`, l: `ไม่ได้ติดต่อ ${ว} วันขึ้นไป` })),
            ...PROSPECT_STATUS_ORDER.filter(s => s !== "won").flatMap((s): FilterOption[] => s === "considering"
              ? (Object.keys(ชื่อขั้นย่อย) as ขั้นย่อยใบ["key"][]).map(k => ({ v: `sub:${k}`, l: ชื่อขั้นย่อย[k] }))
              : [{ v: s, l: prospectStatusLabel[s] }])]} />
        <FilterSelect label="กรองตามจังหวัด" caption="ทุกจังหวัด" all="all" value={provinceFilter} onChange={v => { setProvinceFilter(v); setPage(0); }}
          options={จังหวัดในข้อมูล.map(p => ({ v: p, l: p }))} />
        {/* สลับมุมมอง ตาราง/บอร์ด — แบบเดียวกับหน้าลูกค้าเป้าหมาย */}
        <div style={{ display: "flex", border: "1px solid #e5e7eb", borderRadius: 8, overflow: "hidden", height: 30, boxSizing: "border-box", flexShrink: 0 }}>
          {([["table", LayoutList, "ตาราง"], ["board", Columns3, "บอร์ด"]] as const).map(([v, Ico, tip]) => (
            <button key={v} type="button" title={tip} aria-pressed={มุมมอง === v} onClick={() => setมุมมอง(v)}
              style={{ display: "flex", alignItems: "center", gap: 4, padding: "0 8px", height: "100%", border: "none", cursor: "pointer",
                background: มุมมอง === v ? PRIMARY : "#fff", color: มุมมอง === v ? "#fff" : "#6b7280", fontFamily: "inherit", fontSize: "0.68rem", fontWeight: 600 }}>
              <Ico size={12} /> {tip}
            </button>
          ))}
        </div>
      </div>

      {loadErr && (
        <div className="card" role="alert" style={{ padding: "10px 14px", marginBottom: 12, fontSize: "0.8rem", color: "#b91c1c", background: "#fef2f2", border: "1px solid #fecaca", display: "flex", alignItems: "center", gap: 10 }}>
          {loadErr}
          <button className="btn btn-secondary btn-sm" onClick={() => void โหลด()}>ลองใหม่</button>
        </div>
      )}

      {/* บอร์ด 5 คอลัมน์ (บอสสั่ง 5 พ.ย. 69): ลากทีละ 1 คอลัมน์ไปข้างหน้า = ฟอร์มของขั้นที่ขาดตามลำดับ · การ์ดย้ายเมื่อทำครบ · ห้ามข้าม/ถอย (ฐานกันซ้ำ) */}
      {เลือกปิด && (() => {
        const p = เลือกปิด;
        const เหตุ = เหตุเป็นดีลเลอร์ไม่ได้(p, ย่อย.get(p.id), ย่อยโหลดแล้ว);
        return (
          <div onClick={() => setเลือกปิด(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.42)", zIndex: 1100, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
            <ModalCard onClose={() => setเลือกปิด(null)} label="ปิดการติดตาม" className="card" style={{ width: "100%", maxWidth: 420, padding: 20 }}>
              <div style={{ fontWeight: 800, fontSize: "0.95rem", color: "#2D2D2D", marginBottom: 4 }}>ปิดการติดตาม “{p.name}”</div>
              <div style={{ fontSize: "0.75rem", color: "#64748b", marginBottom: 14 }}>เลือกผลของรายนี้</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <button type="button" className="btn btn-primary" data-close-choice="won" disabled={!!เหตุ} title={เหตุ ?? undefined}
                  onClick={() => { setเลือกปิด(null); เปิดตั้งดีลเลอร์(p); }}>เป็นดีลเลอร์</button>
                {เหตุ && <div data-close-won-reason style={{ fontSize: "0.7rem", color: "#b45309", marginTop: -2 }}>เป็นดีลเลอร์ยังไม่ได้ — {เหตุ}</div>}
                <button type="button" className="btn btn-secondary" data-close-choice="lost" onClick={() => { setเลือกปิด(null); void ปิดไม่สำเร็จ(p); }}>ไม่สำเร็จ — ระบุเหตุผล</button>
                <button type="button" className="btn btn-secondary btn-sm" data-close-cancel onClick={() => setเลือกปิด(null)}>ยกเลิก</button>
              </div>
            </ModalCard>
          </div>
        );
      })()}
      {มุมมอง === "board" && (
        <StageBoard<DealerProspect, คอลัมน์ผู้สนใจ> ป้ายบอร์ด="บอร์ดผู้สนใจเป็นดีลเลอร์" columns={[...คอลัมน์บอร์ดผู้สนใจ]} items={บนบอร์ด}
          idOf={p => p.id} colOf={p => คอลัมน์ของผู้สนใจ(p, ย่อย.get(p.id))} onOpen={p => เปิดแผง(p)} ข้อความว่าง="ไม่มีผู้สนใจ"
          ทางย้าย={p => จัดการได้ && p.status !== "won" ? ทางย้ายผู้สนใจ(p, ย่อย.get(p.id), ย่อยโหลดแล้ว) : []}
          onMove={วางในคอลัมน์}
          renderCard={p => {
            // การ์ดตัวกลาง BoardCard (บอสสั่ง 13 พ.ย. 69 · หน้าตาเดียวกับการ์ดบอร์ดลูกค้าเป้าหมายของดีลเลอร์) — ไม่มีข้อมูล = "—"
            //   ติดต่อล่าสุด: ไม่เคยติดต่อ = "—" · นานเกิน = ติดต่อล่าสุดนานเกิน() ค่าเดียวกับคอลัมน์ตาราง (7 วัน · บอสตัดสิน 13 พ.ย. 69)
            //   แถบ % = ความคืบหน้า(ขั้นจริง) ตัวเดียวกับแผง (ช่วงละ 20% · 5 ช่อง · จบแล้ว = 100 · ไม่สำเร็จ = สีแดง)
            //   ผู้ดูแล = ผู้ใช้สำนักงานใหญ่ (รูปจากบัญชีผู้ใช้ · ไม่มีรูป = ตัวย่อชื่อ · ไม่มีผู้ดูแล = "—")
            const pct = ความคืบหน้า(p.status);
            const ผู้ดูแล = p.assigned?.trim() ? ผู้ใช้HQ.find(u => u.name === p.assigned) : undefined;
            return (
              <div data-prospect-card={p.id}>
                <ProspectDataTags ไม่ครบ={ข้อมูลไม่ครบของราย(p)} ซ้ำกับ={เบอร์ซ้ำ.get(p.id)} style={{ marginBottom: 4 }} />
                <BoardCard ชื่อ={p.name} ป้ายชื่อ={p.social} ป้ายชื่อคือ="ชื่อบนโซเชียล"
                  โทรศัพท์={p.phone ? แสดงเบอร์(p.phone) : null} อีเมล={p.email} จังหวัด={p.province}
                  เริ่มติดต่อ={p.firstContact ? fmtISOToThai(p.firstContact) : null}
                  ติดต่อล่าสุด={p.lastContactAt ? ติดต่อล่าสุดอ่านง่าย(p, APP_NOW_ISO) : null} นานเกิน={ติดต่อล่าสุดนานเกิน(p, APP_NOW_ISO)}
                  ผู้ดูแล={p.assigned?.trim()
                    ? <span title={p.assigned} data-prospect-owner style={{ display: "flex" }}><PersonAvatar name={p.assigned} avatar={ผู้ดูแล?.avatar} size={24} /></span>
                    : <span style={{ color: "#9ca3af", fontSize: "0.72rem" }}>—</span>}
                  ป้ายสถานะ={<span className="badge" data-prospect-stage={(p.status === "considering" ? ย่อย.get(p.id)?.key : undefined) ?? p.status}
                    style={{ background: prospectStatusColor[p.status].bg, color: prospectStatusColor[p.status].text, alignSelf: "flex-start" }}>{ป้ายขั้น(p)}</span>}
                  ความคืบหน้า={<StepProgressBar ขั้น={pct / 20} จำนวนขั้น={5} เปอร์เซ็นต์={pct} สีแถบ={prospectStatusColor[p.status].text}
                    สีตัวเลข={p.status === "lost" ? prospectStatusColor.lost.text : undefined} ป้าย={p.status === "lost" ? "ไม่สำเร็จ" : undefined} />}
                  ติดตามครั้งถัดไป={p.followUp ? fmtISOToThai(p.followUp) : null} เลยกำหนดติดตาม={ถึงกำหนดติดตาม(p, APP_NOW_ISO)}>
                  {/* เป็นดีลเลอร์แล้ว (คอลัมน์ปิดแล้ว) → ลิงก์ไปแผงดีลเลอร์นั้น (คำตัดสิน 15 ก.ย. 69 · ข้อ 17 ตาราง FLOW · ตัวกลาง RecordLink กดแล้วไม่เปิดแผงการ์ด) */}
                  {p.dealerCode && (
                    <div data-prospect-dealer-link style={{ fontSize: "0.7rem", margin: "0 0 6px", color: "#64748b" }}>
                      เป็นดีลเลอร์แล้ว: <DataLink เป้า={{ ชนิด: "dealer", รหัส: p.dealerCode }} title={ชื่อดีลเลอร์.get(p.dealerCode) ?? p.dealerCode}>{ชื่อดีลเลอร์.get(p.dealerCode) ?? p.dealerCode}</DataLink>
                    </div>
                  )}
                </BoardCard>
              </div>
            );
          }} />
      )}

      {/* ตาราง */}
      {มุมมอง === "table" && <div className="card">
        <div className="table-wrap" style={{ borderTop: "none" }}>
          <table>
            {/* เพิ่ม/ลบคอลัมน์ต้องแก้ colgroup ด้วย (table-layout: fixed — ใส่ความกว้างที่ th ไม่มีผล)
                minWidth รวม ~900px พอดีกรอบจอคอม · จอแคบให้เลื่อนซ้ายขวา ไม่บีบจนอ่านไม่ออก
                "ติดต่อล่าสุด" มาแทน "ช่องทาง/ประเภทธุรกิจ" (ดูได้ในแผง) — สิ่งที่ทีมต้องเห็นทุกวันคือใครไม่ได้ติดต่อนานแล้ว */}
            {/* "ช่องทาง" กลับมาอยู่ในตาราง (บอสสั่ง 14 ก.ย. 69: "แสดง ช่องทางที่เข้ามา ด้วย")
                "ชื่อบนโซเชียล" แยกเป็นคอลัมน์ (บอสสั่ง 14 ก.ย. 69: "เพิ่มชื่อ ชื่อบนโซเชียล ในตาราง") — เดิมเขียนปนกับประเภทธุรกิจใต้ชื่อ อ่านไม่ออกว่าอันไหนคืออะไร
                "ลำดับ" คอลัมน์แรก (บอสสั่ง 15 ก.ย. 69: "เพิ่มลำดับเข้าไป") — กว้างพอเลข 3 หลัก (ตอนนี้ 170 ราย) ไม่งั้นโดนตัดเป็น "1…"
                10 คอลัมน์ minWidth รวม ~1,014px · % รวมต้องได้ 100 เสมอ */}
            <colgroup>
              {/* 10 พ.ย. 69: หัว "ลำดับ" ขึ้น "ลำ..." — 5% ของตารางแคบกว่าคำ (minWidth ของ <col> ไม่มีผลใน table-layout: fixed)
                  → ลำดับกว้างตายตัว 88 · ชื่อไม่กำหนด = รับที่เหลือ · % ที่เหลือรวม 79 (ตายตัว 88 + 79% พอดีตารางตั้งแต่ ~420px) */}
              {/* ล็อกความกว้าง 10 พ.ย. 69 (บอสสั่ง): % ของตาราง รวม 100 · ไม่ขึ้นกับข้อมูล · คิดจากจอ 1366 (ตาราง ≈ 1,042px) */}
              <col style={{ width: "8.5%" }} />{/* ลำดับ — หัว "ลำดับ" + เลข 3 หลัก ห้ามตัด */}
              <col style={{ width: "12.5%" }} />{/* ชื่อ */}
              <col style={{ width: "9.5%" }} />{/* ชื่อบนโซเชียล (… + hover ดูเต็ม) — ให้เบอร์ 1.5% (รอบที่ 2 ข้อ 23) */}
              <col style={{ width: "11.5%" }} />{/* เบอร์โทร — "000-000-9301" ห้ามตัด (เดิม 10% ถูกตัดที่จอ 1366 · รอบที่ 2 ข้อ 23 · 2 ธ.ค. 69) */}
              <col style={{ width: "8%" }} />
              <col style={{ width: "9%" }} />
              <col style={{ width: "13%" }} />
              <col style={{ width: "11%" }} />
              <col style={{ width: "10%" }} />
              <col style={{ width: "7%" }} />
            </colgroup>
            <thead>
              <tr><th>ลำดับ</th><th>ชื่อ</th><th>ชื่อบนโซเชียล</th><th>เบอร์โทร</th><th>จังหวัด</th><th>แหล่งที่มา</th><th>ขั้น · ความคืบหน้า</th><th>ติดต่อล่าสุด</th><th>นัดติดตาม</th><th>ดีลเลอร์</th></tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={10} style={{ textAlign: "center", padding: "36px 14px", color: "#9ca3af", fontSize: "0.8rem" }}>
                  {!loaded ? "กำลังโหลด…" : list.length === 0 ? "ยังไม่มีผู้สนใจ" : "ไม่พบผู้สนใจตามตัวกรองที่เลือก"}
                </td></tr>
              )}
              {pageSlice(filtered, page).map((p, i) => {
                const สี = prospectStatusColor[p.status];
                const เลยกำหนด = ถึงกำหนดติดตาม(p, APP_NOW_ISO);
                const ไม่ได้ติดต่อนาน = ติดต่อล่าสุดนานเกิน(p, APP_NOW_ISO);   // ค่าเดียวกับการ์ดบอร์ด (บอสตัดสิน 13 พ.ย. 69)
                const pct = ความคืบหน้า(p.status);
                // คีย์ใช้ p.id ได้: id ไม่ซ้ำทั้งระบบ (identity เดียวทั้งตาราง · dealerCode ในแถวนี้คือดีลเลอร์ที่รายนั้นกลายมาเป็น ไม่ใช่สาขาเจ้าของ)
                return (
                  <ClickableRow key={p.id} onActivate={() => เปิดแผง(p)} label={`เปิดรายละเอียดผู้สนใจ ${p.name}`}
                    style={{ background: รายที่เปิด?.id === p.id ? "#f0f6ff" : undefined }}>
                    {/* ลำดับต่อเนื่องข้ามหน้า — สูตรเดียวกับตารางดีลเลอร์ */}
                    <td style={{ fontSize: "0.72rem", color: "#6b7280", fontWeight: 600 }}>{Math.min(page, pageCountOf(filtered.length) - 1) * ROWS_PER_PAGE + i + 1}</td>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
                        <span style={{ width: 30, height: 30, borderRadius: 8, flexShrink: 0, overflow: "hidden", background: p.logo ? "#fff" : "#eef3f8", color: PRIMARY, fontSize: "0.68rem", fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>
                          {p.logo ? <img src={p.logo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : (p.name.replace(/บจ\.|หจก\.|บริษัท|คุณ/g, "").trim().slice(0, 2) || "—")}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div title={p.name} style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</div>
                          <ProspectDataTags ไม่ครบ={ข้อมูลไม่ครบของราย(p)} ซ้ำกับ={เบอร์ซ้ำ.get(p.id)} style={{ maxWidth: "100%", overflow: "hidden" }} />
                          {p.businessType && (
                            <div title={p.businessType} style={{ fontSize: "0.7rem", color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.businessType}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td title={p.social ?? undefined} style={{ fontSize: "0.8rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.social || "—"}</td>
                    <td style={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{p.phone ? แสดงเบอร์(p.phone) : "—"}</td>
                    <td style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.province || "—"}</td>
                    <td title={p.channel ?? undefined} style={{ fontSize: "0.78rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.channel || "—"}</td>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span className="badge" data-prospect-stage={(p.status === "considering" ? ย่อย.get(p.id)?.key : undefined) ?? p.status} style={{ background: สี.bg, color: สี.text }}>{ป้ายขั้น(p)}</span>
                        {ยังติดตามอยู่(p.status) && <span style={{ fontSize: "0.7rem", fontWeight: 700, color: MUTED, fontVariantNumeric: "tabular-nums" }}>{pct}%</span>}
                      </div>
                    </td>
                    <td style={{ fontSize: "0.78rem", whiteSpace: "nowrap", color: ไม่ได้ติดต่อนาน ? "#b91c1c" : undefined, fontWeight: ไม่ได้ติดต่อนาน ? 700 : undefined }}>
                      {ติดต่อล่าสุดอ่านง่าย(p, APP_NOW_ISO)}
                    </td>
                    <td style={{ fontSize: "0.78rem", whiteSpace: "nowrap", color: เลยกำหนด ? "#b91c1c" : undefined, fontWeight: เลยกำหนด ? 700 : undefined }}>
                      {p.followUp ? fmtISOToThai(p.followUp) : "—"}
                    </td>
                    <td>
                      {p.dealerCode
                        ? <DataLink เป้า={{ ชนิด: "dealer", รหัส: p.dealerCode }} title={ชื่อดีลเลอร์.get(p.dealerCode) ?? p.dealerCode}>{ชื่อดีลเลอร์.get(p.dealerCode) ?? p.dealerCode}</DataLink>
                        : "—"}
                    </td>
                  </ClickableRow>
                );
              })}
            </tbody>
          </table>
        </div>
        <TablePagination page={page} total={filtered.length} onPage={setPage} unit="ราย" />
      </div>}

      {/* ── เพิ่มผู้สนใจ (หน้าต่างเล็ก) — เพิ่มเสร็จเปิดแผงงานของรายนั้นให้ต่อเลย ── */}
      {เพิ่มใหม่ && (
        <div onClick={() => !saving && setเพิ่มใหม่(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.42)", zIndex: 1050, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <ModalCard onClose={() => !saving && setเพิ่มใหม่(false)} label="ข้อมูลผู้สนใจ" className="modal-fit"
            style={{ background: "#fff", borderRadius: 16, width: 620, maxWidth: "100%", boxShadow: "0 24px 80px rgba(0,0,0,.28)" }}>
            <div style={{ padding: "16px 20px", borderBottom: "1px solid #e5e7eb", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 800, color: "#2D2D2D" }}>เพิ่มผู้สนใจ</h2>
              <button aria-label="ปิด" onClick={() => !saving && setเพิ่มใหม่(false)} style={{ background: "none", border: "none", cursor: "pointer", color: MUTED, display: "flex" }}><X size={18} /></button>
            </div>
            <div className="modal-fit-body" style={{ padding: "16px 20px" }}>
              {formErr && <div role="alert" style={{ background: "#fee2e2", border: "1px solid #dc262630", borderRadius: 8, padding: "8px 12px", marginBottom: 12, fontSize: "0.8rem", color: "#dc2626", fontWeight: 600 }}>{formErr}</div>}
              {ช่องข้อมูล}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
                <button className="btn btn-secondary btn-md" disabled={saving} onClick={() => setเพิ่มใหม่(false)}>ยกเลิก</button>
                <button className="btn btn-primary btn-md" disabled={saving} onClick={() => void บันทึก()}
                  style={saving ? { opacity: .6, cursor: "not-allowed" } : undefined}>
                  {saving ? "กำลังบันทึก…" : "เพิ่มผู้สนใจ"}
                </button>
              </div>
            </div>
          </ModalCard>
        </div>
      )}

      {/* ══ แผงลูกค้าเป้าหมาย — กลางจอ 820px หัวน้ำเงิน + แท็บ (แบบเดียวกับลูกค้าเป้าหมายของดีลเลอร์) ══ */}
      {รายที่เปิด && (() => {
        const ราย = รายที่เปิด;
        const sc = prospectStatusColor[ราย.status];
        const pct = ความคืบหน้า(ราย.status);
        const เลยกำหนด = ถึงกำหนดติดตาม(ราย, APP_NOW_ISO);
        const ติดตามอยู่ = ยังติดตามอยู่(ราย.status);
        const qa: React.CSSProperties = { background: "rgba(255,255,255,.15)", border: "none", borderRadius: 8, height: 30, padding: "0 11px", cursor: "pointer", color: "#fff", display: "flex", alignItems: "center", gap: 6, fontSize: "0.72rem", fontWeight: 600, fontFamily: "inherit", whiteSpace: "nowrap", textDecoration: "none" };
        const ป้าย: React.CSSProperties = { display: "flex", alignItems: "center", gap: 4, padding: "2px 10px", borderRadius: 99, fontSize: "0.65rem", fontWeight: 700, background: "rgba(255,255,255,.18)", color: "#fff" };
        const อักษรย่อ = ราย.name.replace(/บจ\.|หจก\.|บริษัท|คุณ/g, "").trim().slice(0, 2) || "—";
        return (
          // แผงจากแถว = กรอบกลาง RowPanelShell (กลางจอ กว้าง 640 · จอ < 1024 เต็มจอ · 10 พ.ย. 69 · กลางจอ 12 พ.ย. 69) — หัวน้ำเงิน + แท็บของแผงนี้คงเดิม
          <RowPanelShell label="ข้อมูลผู้สนใจ" onClose={ปิดแผง} zIndex={1050} asideAttrs={{ style: { background: "#fff" } }}>
              {/* หัวน้ำเงิน + ปุ่มลัด */}
              <div style={{ background: PRIMARY, padding: "14px 20px", flexShrink: 0 }}>
                <div data-panel-head style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 14, flexWrap: "nowrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                    <div style={{ width: 46, height: 46, borderRadius: 13, background: ราย.logo ? "#fff" : "rgba(255,255,255,.18)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontWeight: 800, border: "2px solid rgba(255,255,255,.25)", flexShrink: 0, overflow: "hidden" }}>
                      {ราย.logo ? <img src={ราย.logo} alt="รูปประจำตัว" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : อักษรย่อ}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <h2 style={{ margin: 0, fontSize: "1.08rem", fontWeight: 800, color: "#fff", lineHeight: 1.2 }}>{ราย.name}</h2>
                      <ProspectDataTags ไม่ครบ={ข้อมูลไม่ครบของราย(ราย)} ซ้ำกับ={เบอร์ซ้ำ.get(ราย.id)} บนพื้นเข้ม style={{ marginTop: 4 }} />
                      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: "0.72rem", color: "rgba(255,255,255,.72)", marginTop: 4 }}>
                        {ราย.phone && <a href={`tel:${ราย.phone.replace(/[^\d+]/g, "")}`} style={{ color: "inherit", display: "flex", alignItems: "center", gap: 3 }}><Phone size={11} /> {แสดงเบอร์(ราย.phone)}</a>}
                        {ราย.province && <span style={{ display: "flex", alignItems: "center", gap: 3 }}><MapPin size={11} /> {ราย.province}</span>}
                        {ราย.assigned && <span>ผู้ดูแล {ราย.assigned}</span>}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                    {/* ปุ่มลัด "บันทึกการติดต่อ" / "ออกใบค่าแฟรนไชส์" บนหัวแผง บอสสั่งเอาออก (14 ก.ย. 69) — ทำในแท็บของมันแทน ห้ามใส่กลับ */}
                    {จัดการได้ && ติดตามอยู่ && (() => {
                      // ก่อนพร้อม (ตอบรับ + ชำระครบ) กดไม่ได้ + บอกเหตุผลที่ป้ายลอย (บอสสั่ง 5 พ.ย. 69) · เหตุผลเต็มอยู่ในแท็บงาน
                      const เหตุ = ย่อยโหลดแล้ว ? เหตุยังตั้งดีลเลอร์ไม่ได้(ราย.status, ย่อย.get(ราย.id)) : "กำลังตรวจใบค่าแฟรนไชส์…";
                      return <button style={{ ...qa, ...(เหตุ ? { opacity: 0.55, cursor: "not-allowed" } : { background: "#059669" }) }} disabled={!!เหตุ} title={เหตุ ?? undefined}
                        data-convert-ready={เหตุ ? "0" : "1"} onClick={() => เปิดตั้งดีลเลอร์(ราย)}><Store size={13} /> ตั้งเป็นดีลเลอร์</button>;
                    })()}
                    {จัดการได้ && ติดตามอยู่ && (
                      <button style={qa} data-link-existing onClick={() => เปิดตั้งดีลเลอร์(ราย, "existing")}><Link2 size={13} /> ผูกกับดีลเลอร์เดิม</button>
                    )}
                    {ราย.status === "won" && ราย.dealerCode && (
                      <Link href={`/hq/dealers/${ราย.dealerCode}`} style={qa}><Store size={13} /> ดีลเลอร์ {ชื่อดีลเลอร์.get(ราย.dealerCode) ?? ราย.dealerCode}</Link>
                    )}
                    {จัดการได้ && (
                      <button onClick={() => void ลบ(ราย)} title="ลบผู้สนใจ" aria-label="ลบผู้สนใจ" style={{ ...qa, width: 30, padding: 0, justifyContent: "center", color: "#fecaca" }}><Trash2 size={14} /></button>
                    )}
                    <button onClick={ปิดแผง} title="ปิด" aria-label="ปิด" style={{ ...qa, width: 30, padding: 0, justifyContent: "center" }}><X size={15} /></button>
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 12 }}>
                  <span style={{ padding: "2px 10px", borderRadius: 99, fontSize: "0.65rem", fontWeight: 700, background: sc.bg, color: sc.text }}>{ป้ายขั้น(ราย)}</span>
                  <span style={{ ...ป้าย, background: "#fff", color: PRIMARY, fontWeight: 800 }}>ความคืบหน้า {pct}%</span>
                  <span style={ป้าย}>ติดต่อล่าสุด: {ติดต่อล่าสุดอ่านง่าย(ราย, APP_NOW_ISO)}</span>
                  {ราย.followUp && ติดตามอยู่ && (
                    <span style={{ ...ป้าย, ...(เลยกำหนด ? { background: "#fee2e2", color: "#b91c1c" } : {}) }}>
                      นัดติดตาม {fmtISOToThai(ราย.followUp)}{เลยกำหนด ? " · ถึงกำหนดแล้ว" : ""}
                    </span>
                  )}
                </div>
              </div>

              {/* แท็บ */}
              <div className="tab-bar" role="tablist" aria-label="ส่วนของผู้สนใจ" style={{ padding: "0 12px", flexShrink: 0, background: "#fff" }}>
                {แท็บทั้งหมด.map(t => (
                  <button key={t.key} type="button" role="tab" aria-selected={แท็บที่เปิด === t.key}
                    className={`tab-item${แท็บที่เปิด === t.key ? " active" : ""}`} onClick={() => setแท็บที่เปิด(t.key)}>
                    {t.label}
                    {t.key === "proposals" && ใบของรายที่เปิด.length > 0 && ` (${ใบของรายที่เปิด.length})`}
                  </button>
                ))}
              </div>

              <div style={{ flex: 1, overflowY: "auto", background: "#f5f7fa", padding: 16 }}>
                <div style={{ background: "#fff", border: "1px solid #eef1f5", borderRadius: 14, padding: 16 }}>
                  {แท็บที่เปิด === "overview" && (
                    <>
                      {ราย.status === "won" && ราย.dealerCode && (
                        <div style={{ background: "#dcfce7", border: "1px solid #86efac", borderRadius: 8, padding: "8px 12px", marginBottom: 12, fontSize: "0.78rem", color: "#15803d", fontWeight: 600 }}>
                          เป็นดีลเลอร์แล้ว — <Link href={`/hq/dealers/${ราย.dealerCode}`} style={{ color: "#15803d", textDecoration: "underline" }}>
                            {ชื่อดีลเลอร์.get(ราย.dealerCode) ?? ราย.dealerCode}
                          </Link>
                          {ราย.convertedAt && ` (ตั้งเมื่อ ${fmtISOToThai(ราย.convertedAt)})`}
                        </div>
                      )}
                      {formErr && <div role="alert" style={{ background: "#fee2e2", border: "1px solid #dc262630", borderRadius: 8, padding: "8px 12px", marginBottom: 12, fontSize: "0.8rem", color: "#dc2626", fontWeight: 600 }}>{formErr}</div>}
                      {ช่องข้อมูล}
                      {จัดการได้ && (
                        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
                          <button className="btn btn-primary btn-md" disabled={saving} onClick={() => void บันทึก()}
                            style={saving ? { opacity: .6, cursor: "not-allowed" } : undefined}>
                            {saving ? "กำลังบันทึก…" : "บันทึก"}
                          </button>
                        </div>
                      )}
                    </>
                  )}

                  {แท็บที่เปิด === "tasks" && (
                    <ProspectJourney
                      prospect={ราย}
                      ขั้นก่อนปิด={ขั้นก่อนไม่สำเร็จ(ประวัติ, มีใบส่งแล้ว)}
                      มีบันทึกการติดต่อ={มีบันทึกการติดต่อ(ประวัติ)}
                      มีใบส่งแล้ว={มีใบส่งแล้ว}
                      editable={จัดการได้ && ประวัติโหลดแล้ว && !ประวัติผิด}
                      busy={stageBusy}
                      ป้ายสถานะ={ป้ายขั้น(ราย)}
                      onLinkExisting={() => เปิดตั้งดีลเลอร์(ราย, "existing")}
                      ตั้งไม่ได้เพราะ={ย่อยโหลดแล้ว ? เหตุยังตั้งดีลเลอร์ไม่ได้(ราย.status, ย่อย.get(ราย.id)) : undefined}
                      onStage={next => ไปขั้นจากงาน(ราย, next)}
                      onUndo={() => void ยกเลิกงานล่าสุด(ราย)}
                      // งานที่ติ๊กแล้ว = เปิดดูรายละเอียด (บอสสั่ง 6 พ.ย. 69) · ใบค่าแฟรนไชส์ = แท็บใบ · อื่น ๆ = บันทึกการติดต่อ/ประวัติ
                      onOpenDone={key => { setฟอร์มติดต่อเปิด(false); setแท็บที่เปิด(key === "proposal" ? "proposals" : "contact"); }}
                      onLost={reason => เปลี่ยนขั้น("lost", reason, true)}
                      onNeedContact={() => {
                        setแท็บที่เปิด("contact"); setโหมดนัดคุย(false); setฟอร์มติดต่อเปิด(true);
                        แจ้งสำเร็จ("บันทึกการติดต่อครั้งแรก — บันทึกแล้วระบบทำให้เอง");
                      }}
                      onNeedProposal={() => {
                        setแท็บที่เปิด("proposals");
                        if (!ใบของรายที่เปิด.length) setสัญญาณออกใบ(n => n + 1);
                        แจ้งสำเร็จ(ใบของรายที่เปิด.length
                          ? "เปลี่ยนสถานะใบเป็น “ส่งแล้ว” แล้วระบบจะทำให้เอง"
                          : "ออกใบค่าแฟรนไชส์แล้วเปลี่ยนเป็น “ส่งแล้ว” ระบบจะทำให้เอง");
                      }}
                      onConvert={() => เปิดตั้งดีลเลอร์(ราย)}
                    />
                  )}

                  {แท็บที่เปิด === "contact" && (
                    <ProspectActivityPanel
                      prospect={ราย}
                      activities={ประวัติ}
                      loaded={ประวัติโหลดแล้ว}
                      loadErr={ประวัติผิด}
                      editable={จัดการได้}
                      formOpen={ฟอร์มติดต่อเปิด}
                      setFormOpen={setฟอร์มติดต่อเปิด}
                      onReload={() => void โหลดของราย(ราย.id)}
                      onAdded={() => void รีเฟรชรายที่เปิด()}
                      ช่องทาง={ช่องทางติดต่อเริ่มต้น}
                      โหมดนัดคุย={โหมดนัดคุย}
                      onนัดคุยแล้ว={async () => { setโหมดนัดคุย(false); if (ราย.status === "profile_sent") await เปลี่ยนขั้นของ(ราย, "meeting"); }}
                      onยกเลิก={() => { ลำดับRef.current = null; }}
                    />
                  )}

                  {แท็บที่เปิด === "proposals" && (
                    // key พ่วงสัญญาณ: กดปุ่มลัด "ออกใบค่าแฟรนไชส์" ซ้ำ → แผงสร้างใหม่แล้วเปิดฟอร์มให้อีกครั้ง
                    <ProspectProposalsPanel key={`${ราย.id}-${สัญญาณออกใบ}`} prospect={ราย} editable={จัดการได้ && ติดตามอยู่}
                      onChange={เมื่อใบเปลี่ยน} เปิดฟอร์มทันที={สัญญาณออกใบ > 0} />
                  )}
                </div>
              </div>
          </RowPanelShell>
        );
      })()}

      {/* ── ตั้งเป็นดีลเลอร์ ── */}
      {converting && (
        <div onClick={() => !convBusy && setConverting(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 1100, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <ModalCard onClose={() => !convBusy && setConverting(null)} label="ตั้งเป็นดีลเลอร์" className="modal-fit"
            style={{ background: "#fff", borderRadius: 16, width: 520, maxWidth: "100%", boxShadow: "0 24px 80px rgba(0,0,0,.3)" }}>
            <div style={{ background: PRIMARY, color: "#fff", padding: "14px 20px", fontWeight: 800, borderRadius: "16px 16px 0 0" }}>
              ตั้ง “{converting.name}” เป็นดีลเลอร์
            </div>
            <div className="modal-fit-body" style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 12 }}>
              {convErr && <div role="alert" style={{ background: "#fee2e2", border: "1px solid #dc262630", borderRadius: 8, padding: "8px 12px", fontSize: "0.8rem", color: "#dc2626", fontWeight: 600 }}>{convErr}</div>}

              <div role="radiogroup" aria-label="วิธีตั้งเป็นดีลเลอร์" style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: "0.82rem" }}>
                <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer" }}>
                  <input type="radio" name="convert-mode" checked={โหมดตั้ง === "new"} onChange={() => { setโหมดตั้ง("new"); setConvErr(""); }} disabled={convBusy} />
                  สร้างดีลเลอร์ใหม่ พร้อมบัญชีเข้าระบบ
                </label>
                <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer" }}>
                  <input type="radio" name="convert-mode" checked={โหมดตั้ง === "existing"} onChange={() => { setโหมดตั้ง("existing"); setConvErr(""); }} disabled={convBusy} />
                  ผูกกับดีลเลอร์ที่มีอยู่แล้ว
                </label>
              </div>

              {/* ด่านเดียวกับที่เซิร์ฟเวอร์บังคับ — บอกก่อนกด ไม่ต้องให้ผู้ใช้กรอกครบแล้วค่อยโดนปฏิเสธ
                  ผูกกับดีลเลอร์ที่มีอยู่แล้วไม่ต้องมีใบ (บันทึกประวัติรายที่เป็นดีลเลอร์มาก่อนระบบนี้) */}
              {โหมดตั้ง === "new" && ยังไม่พร้อมแปลง !== null && (
                <div role="note" style={{ background: "#fff8e6", border: "1px solid #fde68a", borderRadius: 8, padding: "8px 12px", fontSize: "0.78rem", color: "#92400e", fontWeight: 600, lineHeight: 1.6 }}>
                  {ยังไม่พร้อมแปลง === undefined ? "กำลังตรวจใบค่าแฟรนไชส์…" : <>
                    ยังสร้างดีลเลอร์ใหม่ไม่ได้ — {ยังไม่พร้อมแปลง}
                    <br />ต้องตอบรับใบค่าแฟรนไชส์และชำระครบตามใบก่อน · เป็นดีลเลอร์อยู่แล้ว = เลือก “ผูกกับดีลเลอร์ที่มีอยู่แล้ว”
                  </>}
                </div>
              )}

              {โหมดตั้ง === "existing" ? (
                <div>
                  <FieldLabel htmlFor="cv-existing" required>ดีลเลอร์</FieldLabel>
                  <select id="cv-existing" className="form-select" value={ฟอร์ม.existingCode} disabled={convBusy}
                    onChange={e => { แก้ช่องแปลง("existingCode", e.target.value); setConvErr(""); }} {...บังคับแปลง.ผูก("existingCode")} style={{ cursor: "pointer", ...บังคับแปลง.ผูก("existingCode").style }}>
                    <option value="">— เลือกดีลเลอร์ —</option>
                    {/* ปิดใช้งาน / ผูกกับรายอื่นแล้ว = เลือกไม่ได้ (เซิร์ฟเวอร์ตรวจซ้ำเสมอ) */}
                    {dealers.filter(d => d.code !== HQ_CODE && d.code !== "HQD").map(d => {   /* HQD ขายตรง (ใบ 0287) ไม่ผูกผู้สนใจ */
                      const ผูกกับ = list.find(x => x.id !== converting.id && x.dealerCode === d.code);
                      const ปิด = d.status === "inactive";
                      return (
                        <option key={d.code} value={d.code} disabled={ปิด || !!ผูกกับ}>
                          {ชื่อแสดง(d.code, d.name)}{d.province ? ` (${d.province})` : ""}{ปิด ? " · ปิดใช้งาน" : ผูกกับ ? " · ผูกกับรายอื่นแล้ว" : ""}
                        </option>
                      );
                    })}
                  </select>
                  <FieldError>{บังคับแปลง.ผิด.existingCode}</FieldError>
                  {ฟอร์ม.existingCode && สาขามีบัญชี && !สาขามีบัญชี[ฟอร์ม.existingCode] && (
                    <div role="note" style={{ marginTop: 8, background: "#fff8e6", border: "1px solid #fde68a", borderRadius: 8, padding: "8px 12px", fontSize: "0.78rem", color: "#92400e", fontWeight: 600, lineHeight: 1.6 }}>
                      ดีลเลอร์ {ชื่อแสดง(ฟอร์ม.existingCode)} ยังไม่มีบัญชีเข้าระบบ — ผูกได้ แต่ดีลเลอร์จะยังเข้าระบบไม่ได้
                      จนกว่าจะตั้งอีเมล/รหัสผ่านที่หน้าดีลเลอร์
                    </div>
                  )}
                </div>
              ) : (
                <fieldset disabled={convBusy} style={{ border: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "1fr 2fr", gap: 12 }}>
                  <div>
                    <FieldLabel htmlFor="cv-code" required>รหัสดีลเลอร์</FieldLabel>
                    <input id="cv-code" className="form-input" value={ฟอร์ม.code} placeholder="เช่น CNXB"
                      onChange={e => แก้ช่องแปลง("code", e.target.value.replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 5))}
                      {...บังคับแปลง.ผูก("code")} style={{ textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.06em", ...บังคับแปลง.ผูก("code").style }} />
                    <FieldError>{บังคับแปลง.ผิด.code}</FieldError>
                  </div>
                  <div>
                    <FieldLabel htmlFor="cv-name" required>ชื่อดีลเลอร์</FieldLabel>
                    <input id="cv-name" className="form-input" value={ฟอร์ม.name} onChange={e => แก้ช่องแปลง("name", e.target.value)} placeholder="ชื่อที่จะใช้ในระบบ" {...บังคับแปลง.ผูก("name")} />
                    <FieldError>{บังคับแปลง.ผิด.name}</FieldError>
                  </div>
                  <div>
                    <FieldLabel htmlFor="cv-region" required>ภาค</FieldLabel>
                    <select id="cv-region" className="form-select" value={ฟอร์ม.region} onChange={e => { เปลี่ยนภาค(e.target.value); บังคับแปลง.ล้าง("region"); }}
                      {...บังคับแปลง.ผูก("region")} style={{ cursor: "pointer", ...บังคับแปลง.ผูก("region").style }}>
                      <option value="">— ยังไม่ระบุ —</option>
                      {REGIONS.map(r => <option key={r} value={r}>{ชื่อภาค(r)}</option>)}
                      {/* ทุกภาค = เลือกจังหวัดได้จาก 77 จังหวัด (ดีลเลอร์ต้องดูแล 1 จังหวัดพอดี · ไม่มี "ทุกจังหวัด") */}
                      <option value={ALL_REGIONS}>{ALL_REGIONS} (ทั่วประเทศ)</option>
                    </select>
                    <FieldError>{บังคับแปลง.ผิด.region}</FieldError>
                  </div>
                  <div>
                    <FieldLabel htmlFor="cv-province" required>จังหวัดที่ตั้ง / ที่ดูแล</FieldLabel>
                    <ProvinceSelect id="cv-province" label="จังหวัดที่ตั้ง" className="form-select" value={ฟอร์ม.province} onChange={v => แก้ช่องแปลง("province", v)}
                      options={provincesOfRegion(ฟอร์ม.region)} ว่าง={ฟอร์ม.region ? "— ยังไม่ระบุ —" : "— เลือกภาคก่อน —"} style={{ cursor: "pointer" }}
                      selectRef={บังคับแปลง.ผูก("province").ref} invalid={!!บังคับแปลง.ผิด.province} />
                    <FieldError>{บังคับแปลง.ผิด.province}</FieldError>
                  </div>
                  {/* จังหวัดที่ดูแล = จังหวัดที่ตั้ง 1 จังหวัดพอดี (บอสสั่ง 29 ต.ค. 69 · ฐานกัน ใบ 0259) · จังหวัดเดียวมีหลายสาขาได้ (ใบ 0214) */}
                  <div style={{ gridColumn: "1 / -1", fontSize: "0.75rem", color: MUTED }} data-territory-note>
                    {พื้นที่ผิด ? <span role="alert" style={{ color: "#b91c1c" }}>{พื้นที่ผิด}</span>
                      : !เจ้าของพื้นที่ ? "กำลังโหลดพื้นที่…"
                      : !ฟอร์ม.province ? "ดีลเลอร์ดูแล 1 จังหวัด = จังหวัดที่ตั้งที่เลือก"
                      : `ดูแลจังหวัด ${ฟอร์ม.province}${(เจ้าของพื้นที่.get(ฟอร์ม.province) ?? []).length ? ` · มี ${(เจ้าของพื้นที่.get(ฟอร์ม.province) ?? []).join(", ")} ดูแลอยู่แล้ว (เลือกได้)` : ""}`}
                  </div>
                  {/* ข้อมูลบริษัทของสาขา (หัวใบเสนอราคา) — ถามตั้งแต่ตอนตั้ง (รอบที่ 1 ข้อ 14) · ลงตั้งค่าสาขา ดีลเลอร์แก้ทีหลังได้ */}
                  <div style={{ gridColumn: "1 / -1" }}>
                    <FieldLabel htmlFor="cv-address" required>ที่อยู่บริษัท</FieldLabel>
                    <textarea id="cv-address" className="form-textarea" rows={2} value={ฟอร์ม.address} maxLength={500}
                      onChange={e => แก้ช่องแปลง("address", e.target.value)} placeholder="ที่อยู่ที่จะขึ้นหัวใบเสนอราคา"
                      {...บังคับแปลง.ผูก("address")} style={{ resize: "vertical", ...บังคับแปลง.ผูก("address").style }} />
                    <FieldError>{บังคับแปลง.ผิด.address}</FieldError>
                  </div>
                  <div style={{ gridColumn: "1 / -1" }}>
                    <FieldLabel htmlFor="cv-taxid" required>เลขประจำตัวผู้เสียภาษี</FieldLabel>
                    <input id="cv-taxid" className="form-input" inputMode="numeric" value={ฟอร์ม.taxId}
                      onChange={e => แก้ช่องแปลง("taxId", formatTaxId(e.target.value))} placeholder="X-XXXX-XXXXX-XX-X (ไม่มี ใส่ -)"
                      {...บังคับแปลง.ผูก("taxId")} />
                    <FieldError>{บังคับแปลง.ผิด.taxId}</FieldError>
                  </div>
                  <div style={{ gridColumn: "1 / -1" }}>
                    <label className="form-label" htmlFor="cv-email">อีเมลเข้าระบบ</label>
                    <input id="cv-email" className="form-input" type="email" value={ฟอร์ม.email}
                      onChange={e => setฟอร์ม(f => ({ ...f, email: e.target.value.replace(/\s/g, "") }))}
                      placeholder={ฟอร์ม.code ? อีเมลเข้าระบบของสาขา(ฟอร์ม.code) : "เว้นว่าง = ระบบตั้งให้"} />
                    <div data-testid="cv-email-hint" style={{ fontSize: "0.7rem", color: MUTED, marginTop: 4, lineHeight: 1.5 }}>
                      {ฟอร์ม.email.trim() && ฟอร์ม.email.trim().toLowerCase() !== อีเมลเข้าระบบของสาขา(ฟอร์ม.code || "x")
                        ? "ใช้อีเมลอื่น = ดีลเลอร์ต้องพิมพ์อีเมลนี้เต็ม ๆ ตอนเข้าระบบ (พิมพ์รหัสสาขาเข้าไม่ได้)"
                        : "เว้นว่าง = ดีลเลอร์เข้าระบบด้วยรหัสสาขา"}
                    </div>
                  </div>
                  <div style={{ gridColumn: "1 / -1" }}>
                    <label className="form-label" htmlFor="cv-password">รหัสผ่าน</label>
                    <input id="cv-password" className="form-input" type="text" value={ฟอร์ม.password}
                      onChange={e => setฟอร์ม(f => ({ ...f, password: e.target.value.replace(/\s/g, "") }))}
                      placeholder="เว้นว่าง = ระบบสุ่มให้ (อย่างน้อย 8 ตัวอักษร)" />
                  </div>
                  <div style={{ gridColumn: "1 / -1", fontSize: "0.7rem", color: MUTED, lineHeight: 1.6 }}>
                    {ใบหลัก?.annualTarget != null
                      ? `เป้ายอดขายรายปีของสาขาจะตั้งตามใบเสนอ ${ใบหลัก.proposalNo ?? ""}: ${มูลค่าอ่านง่าย(ใบหลัก.annualTarget)}`
                      : "ใบเสนอยังไม่ได้ระบุเป้ายอดซื้อต่อปี — เป้ายอดขายตั้งเป็น 0 ไว้ก่อน แก้ได้ที่หน้าดีลเลอร์"}
                  </div>
                </fieldset>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                <button className="btn btn-secondary btn-md" disabled={convBusy} onClick={() => setConverting(null)}>ยกเลิก</button>
                <button className="btn btn-primary btn-md" disabled={convBusy || (โหมดตั้ง === "new" && ยังไม่พร้อมแปลง !== null)} onClick={() => void ยืนยันตั้งดีลเลอร์()}
                  style={convBusy ? { opacity: .6, cursor: "not-allowed" } : undefined}>
                  {convBusy ? "กำลังดำเนินการ…" : โหมดตั้ง === "new" ? "สร้างดีลเลอร์" : "ผูกกับดีลเลอร์นี้"}
                </button>
              </div>
            </div>
          </ModalCard>
        </div>
      )}

      {/* ── ผูกแล้ว แต่สาขายังไม่มีบัญชีเข้าระบบ — เตือนให้เห็นชัด พร้อมทางไปตั้งอีเมล/รหัสผ่าน ── */}
      {ผูกแล้วไม่มีบัญชี && (
        <div onClick={() => setผูกแล้วไม่มีบัญชี(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 1100, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <ModalCard onClose={() => setผูกแล้วไม่มีบัญชี(null)} label="ดีลเลอร์ยังไม่มีบัญชีเข้าระบบ"
            style={{ background: "#fff", borderRadius: 16, width: 440, maxWidth: "100%", boxShadow: "0 24px 80px rgba(0,0,0,.3)" }}>
            <div style={{ background: "#b45309", color: "#fff", padding: "14px 20px", fontWeight: 800, borderRadius: "16px 16px 0 0" }}>
              ดีลเลอร์ {ชื่อแสดง(ผูกแล้วไม่มีบัญชี.code)} ยังไม่มีบัญชีเข้าระบบ
            </div>
            <div style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
              <p style={{ margin: 0, fontSize: "0.84rem", color: "#374151", lineHeight: 1.7 }}>
                ผูก “{ผูกแล้วไม่มีบัญชี.name}” กับดีลเลอร์ {ชื่อแสดง(ผูกแล้วไม่มีบัญชี.code)} แล้ว
                แต่สาขานี้ยังเข้าระบบไม่ได้ — ต้องตั้งอีเมลและรหัสผ่านให้ก่อน
              </p>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button className="btn btn-secondary btn-md" onClick={() => setผูกแล้วไม่มีบัญชี(null)}>ไว้ทีหลัง</button>
                <Link className="btn btn-primary btn-md" href={`/hq/dealers/${encodeURIComponent(ผูกแล้วไม่มีบัญชี.code)}`}
                  onClick={() => setผูกแล้วไม่มีบัญชี(null)}>
                  ไปตั้งอีเมล/รหัสผ่าน
                </Link>
              </div>
            </div>
          </ModalCard>
        </div>
      )}

      {/* ── บัญชีเข้าระบบของดีลเลอร์ใหม่ (โชว์ครั้งเดียวให้คัดลอกไปแจ้ง) ── */}
      {creds && (
        <div onClick={() => setCreds(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 1150, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <ModalCard onClose={() => setCreds(null)} label="บัญชีเข้าระบบของดีลเลอร์ใหม่"
            style={{ background: "#fff", borderRadius: 16, width: 440, maxWidth: "100%", boxShadow: "0 24px 80px rgba(0,0,0,.3)", padding: 22 }}>
            <div style={{ fontWeight: 800, fontSize: "1rem", color: "#15803d", marginBottom: 4 }}>สร้างดีลเลอร์สำเร็จ</div>
            <div style={{ fontSize: "0.8rem", color: MUTED, marginBottom: 14 }}>{creds.code} · {creds.name} — คัดลอกบัญชีไปแจ้งดีลเลอร์</div>
            {/* ชื่อผู้ใช้ = รหัสสาขา · ตั้งด้วยอีเมลอื่น = อีเมลนั้น (FLOW · รอบที่ 1 ข้อ 2 · 30 พ.ย. 69)
                เดิมบอกแค่ "อีเมลเข้าระบบ" → HQ แจ้งรหัสสาขาไป ดีลเลอร์ที่ตั้งด้วยอีเมลอื่นพิมพ์รหัสสาขาแล้วเข้าไม่ได้ */}
            {[["ชื่อผู้ใช้", ชื่อผู้ใช้ของบัญชี(creds.code, creds.email), "username"], ["รหัสผ่าน", creds.password, "password"]].map(([ป้ายช่อง, ค่า, ช่อง]) => (
              <div key={ช่อง} style={{ marginBottom: 10 }}>
                <div className="form-label">{ป้ายช่อง}</div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <code style={{ flex: 1, background: "#f3f4f6", borderRadius: 8, padding: "8px 10px", fontSize: "0.82rem", wordBreak: "break-all" }}>{ค่า}</code>
                  <button className="btn btn-secondary btn-sm" aria-label={`คัดลอก${ป้ายช่อง}`} onClick={() => void คัดลอก(ค่า, ช่อง)}>
                    {คัดลอกแล้ว === ช่อง ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                </div>
              </div>
            ))}
            <div data-testid="new-dealer-login-hint" style={{ fontSize: "0.74rem", color: "#374151", marginBottom: 8, lineHeight: 1.6 }}>
              {ชื่อผู้ใช้ของบัญชี(creds.code, creds.email).includes("@")
                ? <>บัญชีนี้ตั้งด้วยอีเมล {creds.email} — ดีลเลอร์ต้องพิมพ์อีเมลนี้เต็ม ๆ ในช่อง &quot;รหัสสาขา&quot; ที่หน้าเข้าระบบ (พิมพ์รหัสสาขา {creds.code} เข้าไม่ได้)</>
                : <>ดีลเลอร์พิมพ์รหัสสาขา <b>{creds.code}</b> + รหัสผ่าน ที่หน้าเข้าระบบของดีลเลอร์</>}
            </div>
            {!REAL_BACKEND && (
              <div role="note" style={{ background: "#fff8e6", border: "1px solid #fde68a", borderRadius: 8, padding: "8px 12px", fontSize: "0.76rem", color: "#92400e", fontWeight: 600, lineHeight: 1.6 }}>
                โหมดข้อมูลตัวอย่าง — ใช้อีเมลนี้กับรหัสกลางของชุดตัวอย่างเข้าระบบฝั่งดีลเลอร์ได้ ไม่ใช่บัญชีจริง
              </div>
            )}
            <div style={{ fontSize: "0.72rem", color: MUTED, margin: "8px 0 14px", lineHeight: 1.6 }}>
              เปิดดูรหัสย้อนหลัง หรือแก้อีเมล/รหัสผ่านได้ที่หน้ารายละเอียดดีลเลอร์ {creds.code} · ดีลเลอร์เปลี่ยนเองได้ 2 ครั้ง ครั้งต่อไปต้องขออนุมัติ
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Link href={`/hq/dealers/${creds.code}`} className="btn btn-secondary btn-md">ไปที่ดีลเลอร์ {creds.code}</Link>
              <button className="btn btn-primary btn-md" onClick={() => setCreds(null)}>เสร็จแล้ว</button>
            </div>
          </ModalCard>
        </div>
      )}
      {(() => {
        const d = แผงดีลเลอร์ ? dealers.map(ปุ่มดีลเลอร์.แถวจริง).find(x => x.code === แผงดีลเลอร์) : undefined;
        if (!แผงดีลเลอร์) return null;
        if (!d) return (
          <div role="alert" className="card" style={{ position: "fixed", right: 24, bottom: 24, zIndex: 241, padding: "12px 16px", fontSize: "0.82rem", display: "flex", gap: 10, alignItems: "center" }}>
            ไม่พบดีลเลอร์รหัส &quot;{แผงดีลเลอร์}&quot; <button className="btn btn-secondary btn-sm" onClick={() => setแผงดีลเลอร์(null)}>ปิด</button>
          </div>
        );
        return <DealerPanel dealer={d} onClose={() => setแผงดีลเลอร์(null)} {...ปุ่มดีลเลอร์.ปุ่มแผง(d)} />;
      })()}
      {ปุ่มดีลเลอร์.หน้าต่างแก้}
    </div>
  );
}
