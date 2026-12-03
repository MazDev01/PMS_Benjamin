"use client";

// ── Dealer Dashboard — สมุดงานของดีลเลอร์ที่ล็อกอิน ────────────────────────────
// ขอบเขตข้อมูล: ลูกค้าเป้าหมายของดีลเลอร์รายนี้เท่านั้น (กติกาเดียวกับหน้า /leads และ /calendar)
// S1: 4 KPI (ทั้งใบกดได้) · S2: 2 กราฟใหญ่ (แท่งคู่จำนวน + เส้นยอดขาย) · S3: ผลงาน + ขั้นตอนการขาย
// S4: 4 การ์ดรายการ (ปิดท้ายด้วยกิจกรรมล่าสุด) · stack เดิม (SVG charts, ไม่ลง Recharts)
import { useOptionList } from "@pms/shared/lib/useOptionList";
import { useMemo } from "react";
import { มูลค่าลีด, ชื่อกิจกรรมใบ } from "@pms/shared/lib/mock";
import { วันที่ขายของใบ } from "@pms/shared/lib/salesDate";   // ยอดขายตามวันลูกค้าตอบรับ (ใบ 0260)   // มูลค่าลีด = ยอดใบเสนอราคาล่าสุด (ใบ 0223)
import { useRouter } from "next/navigation";
import {
  Target, TrendingUp, PhoneCall, Activity, Building2, User,
  CalendarClock, FileText, Trophy, AlarmClock, ChevronRight,
  UserPlus, CheckCircle2, Mail, Hourglass,
} from "lucide-react";
import { อัตราปิดการขาย, ชื่ออัตราปิดการขาย, คำอธิบายอัตราปิดการขาย } from "@pms/shared/lib/winRate";
import { useSales } from "@pms/shared/context/SalesContext";
import { fmtLeadValue, ยอดใบเสนอราคา } from "@pms/shared/lib/format";
import { useFilters, APP_NOW_ISO, APP_NOW } from "@pms/shared/context/FilterContext";
import { KpiRow, KpiCard } from "@pms/shared/components/ui/KpiCard";
import { useKpiCards } from "@pms/shared/lib/useKpiCards";
import { ค่า, นับ, บาทเต็ม, วันที่ISO } from "@pms/shared/lib/kpiCards";
import { FilterBar } from "@pms/shared/components/filters/FilterBar";
import { TopbarActions } from "@pms/shared/components/layout/TopbarActions";
import { PlanVsActualBars, SalesLineChart, CategoryRows, Donut, ProgressRing } from "@pms/shared/components/ui/Charts";
import { EmptyState } from "@pms/shared/components/ui/EmptyState";
import {
  หัวกราฟรายเดือน, เดือนตามช่วง, monthKey, monthKeyOf, ป้ายเดือนปี,
} from "@pms/shared/components/ui/MonthRangeToggle";
import {
  fmtISOToThai,
  quotationStatusLabel, quotationStatusColor, DEFAULT_DEALER_CODE, QUOTED_UP,
} from "@pms/shared/lib/mock";
import { useRepoValue } from "@pms/shared/lib/useRepoState";
import { percentShare } from "@pms/shared/lib/percentShare";
import { dealers as dealersRepo } from "@pms/shared/lib/data";
import type { DealerRow } from "@pms/shared/lib/data/types";
import { useCurrentDealer } from "@pms/shared/lib/useCurrentDealer";
import {
  isLeadOpen, needsFollowUp, daysSinceContact,
  MOCK_TODAY, leadEntryDate, leadEnteredInRange,
} from "@pms/shared/lib/leadMetrics";
import { useLeadRules } from "@pms/shared/lib/useHQRules";
import { เลขขั้นของลีด, ชื่อขั้น, สีกราฟขั้น, เลขขั้นทั้งหมด, type เลขขั้น } from "@pms/shared/lib/leadStage";
import { quoteBelongsToLead } from "@pms/shared/lib/leadQuote";
import { useHQTargets } from "@pms/shared/lib/useHQConfig";

const NAVY = "#003366", SUCCESS = "#16A34A", DANGER = "#DC2626";
// แท่ง "ใบเสนอราคา" — #F59E0B เดิม contrast กับพื้นขาวแค่ 2.09:1 (ต่ำกว่าเกณฑ์ 3:1) แท่งจางจนแทบไม่เห็น
// #D97706 ผ่านครบทั้ง contrast และการแยกสีสำหรับตาบอดสี เมื่อวางคู่กับสีน้ำเงินลูกค้าเป้าหมาย
const AMBER = "#D97706";
const TEXT = "#1F2937", SUB = "#6B7280", BORDER = "#E5E7EB";
const TODAY_ISO = APP_NOW_ISO; // "วันนี้ของระบบ" (supabase=จริง / local=ตรึง) — งานวันนี้/ติดตามวันนี้เดินตามปฏิทินจริง
const CUR_M = MOCK_TODAY.getMonth();
const CUR_Y = MOCK_TODAY.getFullYear();


// วงแหวนความคืบหน้าใช้ ProgressRing จาก @pms/shared/components/ui/Charts — แหล่งเดียวร่วมกับแดชบอร์ด HQ

// จำนวนเงินเต็มจำนวน (฿10,000,000) — ใช้บนการ์ด KPI ตาม design reference
function baht(v: number): string { return `฿${Math.round(v).toLocaleString("en-US")}`; }

// วันที่ท้องถิ่นเป็น ISO (YYYY-MM-DD) — ห้ามใช้ Date.toISOString() เพราะมันแปลงเป็น UTC ก่อน
// โซนไทย (UTC+7) จะทำให้ midnight local ถอยไปเป็นวันก่อนหน้า (30 มิ.ย. → 29 มิ.ย.) = off-by-one
function localISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function DealerDashboard() {
  const ประเภทนัดกลาง = useOptionList("appointment_type");   // รายการกลาง (ใบ 0296)
  const router = useRouter();
  const { leads: allLeads, quotations, appointments, salesVersion } = useSales();
  const { timeRange, passes } = useFilters();
  const targets = useHQTargets(); // เป้าจาก HQ ผ่าน repo (โหมด supabase = ค่าจริงใน DB ไม่ใช่ default)
  const currentDealer = useCurrentDealer(); // สาขาที่ล็อกอิน (multi-tenant)
  const { followUpAlertDays } = useLeadRules(currentDealer.code); // กฎของสาขานี้ — ตั้งเองที่ ตั้งค่า › การแจ้งเตือน

  // ── ขอบเขตข้อมูล ─────────────────────────────────────────────────────────
  // สมุดงานของดีลเลอร์ที่ล็อกอินเท่านั้น — กติกาเดียวกับหน้าลูกค้าเป้าหมาย/ปฏิทิน
  // (ลูกค้าเป้าหมายที่ดีลเลอร์สร้างเองไม่มี dealerCode → ถือเป็นของสาขาตัวเอง)
  // เดิมอ่าน leads จาก context ตรง ๆ → แดชบอร์ดนับของทั้งเครือ 10 สาขา ตัวเลขเลยไม่ตรงหน้า /leads
  // ใบเสนอราคา/นัดหมายไม่มี dealerCode ในข้อมูล → เป็นของสาขาตัวเองอยู่แล้ว (ตรงกับหน้า /quotations)
  const myLeads = useMemo(
    () => allLeads.filter(l => (l.dealerCode ?? DEFAULT_DEALER_CODE) === currentDealer.code),
    [allLeads, currentDealer.code],
  );

  // ── ช่วงเวลา (ตัวเลือกบนแถบบน) ────────────────────────────────────────────
  // ลูกค้าเป้าหมายในช่วง = นับตามวันที่ลูกค้าเข้ามา เกณฑ์เดียวกับหน้า /leads และฝั่งสำนักงานใหญ่ (บอสเลือก 15 ก.ย. 69)
  //   (รายที่ไม่มีวันเข้ามาไม่ถูกตัดออก) · ใบเสนอราคา/นัดหมาย: ใช้ passes() ตัวเดียวกับหน้า /quotations
  const leadsIn = useMemo(() => myLeads.filter(l => leadEnteredInRange(l, timeRange.start, timeRange.end)), [myLeads, timeRange]);
  const quotesIn = useMemo(() => quotations.filter(q => passes({ date: q.date })), [quotations, passes]);
  const apptsIn = useMemo(() => appointments.filter(a => passes({ date: a.date })), [appointments, passes]);

  // ยอดปิดการขายรายเดือน — ทุกปี เก็บเป็นคีย์ "YYYY-MM" (ช่วงย้อนหลัง 12 เดือนคาบเกี่ยว 2 ปี)
  // ไม่ตัดตามช่วงเวลาบนแถบบน — กราฟรายเดือนมีปุ่มช่วงของตัวเอง และเป้าเทียบทั้งปีเสมอ
  const wonByKey = useMemo(() => {
    const m = new Map<string, number>();
    // ยอดขายนับตามเดือนที่ลูกค้าตอบรับ (บอสตัดสิน 29 ต.ค. 69 · ใบ 0260) — ไม่ใช่เดือนที่ออกใบ
    quotations.filter(q => q.status === "won")
      .forEach(q => { const k = วันที่ขายของใบ(q)?.slice(0, 7); if (k) m.set(k, (m.get(k) ?? 0) + q.totalValue); });
    return m;
  }, [quotations]);

  // ── KPI ── เป้าหมาย = รายปีของดีลเลอร์รายนี้ (HQ ตั้งที่ /hq/dealers) · ยอดขาย = สะสมตั้งแต่ต้นปี (YTD)
  // ไม่เฉลี่ย/ไม่หารตามช่วงตัวกรอง — เทียบ YTD กับเป้าทั้งปีเสมอ
  // เป้าของสาขานี้ต้องมาจากทะเบียนดีลเลอร์จริงที่ HQ ตั้งไว้ (เดิมอ่านจากชุด seed
  // โหมด supabase เลยเทียบ YTD กับเป้าปลอม → เปอร์เซ็นต์ความคืบหน้าผิดทั้งแดชบอร์ด)
  const allDealers = useRepoValue<DealerRow[]>(() => dealersRepo.list(), []);
  const annualTarget = useMemo(() => {
    const me = allDealers.find(d => d.code === currentDealer.code);
    return me?.revenueTarget ?? targets.annualTarget ?? 0;
  }, [allDealers, targets.annualTarget, currentDealer.code]);
  const monthTarget = annualTarget / 12; // เส้นเป้าหมายรายเดือนในกราฟยอดขาย
  // สะสมตั้งแต่ต้นปีถึงเดือนปัจจุบัน (ม.ค. → เดือนนี้ ของปีนี้เท่านั้น) — ไม่เกี่ยวกับปุ่มช่วงของกราฟ
  const ytdSales = useMemo(
    () => Array.from({ length: CUR_M + 1 }, (_, i) => wonByKey.get(monthKey(CUR_Y, i)) ?? 0).reduce((s, v) => s + v, 0),
    [wonByKey],
  );
  // ยังไม่ตั้งเป้า = null → วงแหวนขึ้น "—" ไม่ใช่ 0% (บอสตัดสิน 19 ต.ค. 69 ข้อ 8)
  const achievePct = annualTarget > 0 ? Math.round((ytdSales / annualTarget) * 100) : null;
  // ⚠️ "งานที่ยังเปิดอยู่" คือสถานะ ณ ตอนนี้ ไม่ใช่ตัวเลขที่เกิดในช่วงเวลา (บอสสั่ง 26 ส.ค. 69
  //    ให้ตัวกรองคุมแค่บางส่วน · กติกาเดียวกับฝั่งสำนักงานใหญ่)
  //    เดิมกรองด้วยช่วงเวลาด้วย → เลือก "วันนี้" แล้วโอกาสการขายเหลือ ฿0 ทั้งที่งานยังค้างอยู่จริงหลายสิบดีล
  const openLeads = useMemo(() => myLeads.filter(isLeadOpen), [myLeads]);
  // มูลค่า = ยอดใบเสนอราคาล่าสุดของแต่ละงาน (บอสตัดสิน 20 ต.ค. 69 · ข้อ 5 · ใบ 0223) — งานที่ยังไม่มีใบไม่นับ
  const openValue = useMemo(() => openLeads.reduce((s, l) => s + (มูลค่าลีด(l) ?? 0), 0), [openLeads]);
  // ปิดการขายได้ = ลูกค้าเป้าหมายที่ปิดสำเร็จ (ในช่วงที่เลือก · นับตามวันที่ลีดเข้ามา) · อัตราปิดการขาย = สูตรกลาง lib/winRate.ts
  //   รอบ 4 (บอสตัดสิน 21 ต.ค. 69): นับจากลีด ไม่ใช่จากใบ — สูตรเดียวกับหน้าลูกค้าเป้าหมายและภาพรวมยอดขายของ HQ
  const wonCount = useMemo(() => leadsIn.filter(l => l.status === "PAID").length, [leadsIn]);
  const lostCount = useMemo(() => leadsIn.filter(l => l.status === "CANCELLED").length, [leadsIn]);
  const winRate = อัตราปิดการขาย(wonCount, lostCount);

  // ── กราฟใหญ่ 2 ใบ (รายเดือน) ── ทุกเดือนตามช่วงเวลาด้านบน ไม่มีปุ่มของกราฟ
  //   ⚠️ บอสสั่ง 13 พ.ย. 69 ทับ 11 พ.ย. "ปุ่มของกราฟเอง 3/6/9 เดือน/1 ปี": หน้านี้มีตัวเลือกช่วงเวลาด้านบน → กราฟเดินตามช่วงด้านบน
  //      ช่วงสั้นกว่าเดือน (วันนี้ / 7 วัน) = เดือนที่ช่วงแตะ 1–2 แท่ง ไม่เปลี่ยนเป็นรายวัน · ยอดขายยังนับตามวันลูกค้าตอบรับ (ใบ 0260)
  const เดือนของกราฟ = useMemo(() => เดือนตามช่วง(timeRange.start, timeRange.end), [timeRange.start, timeRange.end]);
  //   ค่าในแต่ละเดือน = เฉพาะที่อยู่ในช่วงด้านบน (ช่วงเริ่ม/จบกลางเดือน = เดือนหัว/ท้ายนับไม่เต็มเดือน)
  const วันต้นช่วง = useMemo(() => new Date(timeRange.start.getFullYear(), timeRange.start.getMonth(), timeRange.start.getDate()), [timeRange.start]);
  const วันท้ายช่วง = useMemo(() => new Date(timeRange.end.getFullYear(), timeRange.end.getMonth(), timeRange.end.getDate()), [timeRange.end]);
  // q.date เก็บเป็น "YYYY-MM-DD" — แปลงเป็นวันที่แบบไม่ผ่าน timezone (new Date("2026-08-01") ได้ UTC แล้วเพี้ยนวัน)
  const parseISO = (v: string): Date | null => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v ?? "");   // ⚠️ 13 พ.ย. 69: dbf5e33d ทำ \d หาย (แทนข้อความผ่าน shell) → ยอดขายรายเดือนเป็น 0 ทุกเดือน
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  };
  const salesData = useMemo(() => {
    const ยอด = new Map<string, number>();
    quotations.forEach(q => {
      if (q.status !== "won") return;
      const d = parseISO(วันที่ขายของใบ(q) ?? ""); if (!d) return;   // ตามวันตอบรับ (0260)
      if (d < วันต้นช่วง || d > วันท้ายช่วง) return;   // นับเฉพาะในช่วงด้านบน (รวมกราฟ = การ์ด · 13 พ.ย. 69)
      const k = monthKeyOf(d);
      ยอด.set(k, (ยอด.get(k) ?? 0) + q.totalValue);
    });
    return เดือนของกราฟ.map(b => ({
      label: ป้ายเดือนปี(b.year, Number(b.key.slice(5)) - 1),
      value: Math.round(((ยอด.get(b.key) ?? 0) / 1e6) * 10) / 10,
    }));
  }, [quotations, เดือนของกราฟ, วันต้นช่วง, วันท้ายช่วง]);
  const monthTargetM = Math.round((monthTarget / 1e6) * 10) / 10;
  // ── ลูกค้าเป้าหมาย เทียบ ที่ออกใบเสนอราคาแล้ว: แท่งคู่รายเดือน หน่วย "ราย" ทั้งคู่ ──
  //
  // ⚠️ ของเดิมแท่งหลังนับ "จำนวนใบเสนอราคา" ซึ่งเป็นคนละหน่วยกับแท่งหน้าที่นับ "จำนวนราย"
  //    ลูกค้าหนึ่งรายออกได้หลายใบ · ใบของลูกค้าเก่าก็ถูกนับทั้งที่เจ้าตัวไม่อยู่ในแท่งหน้า
  //    แท่งหลังจึงยาวเกินแท่งหน้าได้ ทั้งที่ควรเป็นส่วนย่อยของกัน (บอสทักอาการเดียวกันฝั่ง HQ 21 ส.ค. 69)
  //    ตอนนี้แท่งหลัง = ลูกค้าเป้าหมาย "รุ่นเดือนนั้น" ที่ไปถึงขั้นออกใบเสนอราคาแล้ว
  //
  // ⚠️ ที่นี่ "ไม่ตัด" รายที่ปิดการขายได้ออก (ต่างจากการ์ดของสำนักงานใหญ่ที่บอสสั่งให้ตัด)
  //    เพราะการ์ดนี้อ่านว่า "ที่รับเข้ามาเดือนนั้น ได้เสนอราคากี่ราย" — รายที่ปิดได้ก็ผ่านการเสนอราคามาแล้ว
  //    ถ้าตัดออก เดือนที่ขายดีจะดูเหมือนเสนอราคาได้น้อย ซึ่งกลับหัวกลับหางกับความจริง
  // นับลงถังตามคีย์ปี-เดือน → ข้อมูลข้ามปีไม่ทับกัน ไม่ต้องกรองปีทิ้งอีก
  const leadQuoteData = useMemo(() => {
    const lC = new Map<string, number>(), qC = new Map<string, number>();
    leadsIn.forEach(l => {   // ลูกค้าเป้าหมายที่เข้ามาในช่วงด้านบน (ชุดเดียวกับการ์ด · 13 พ.ย. 69)
      // วันที่เข้ามาจริงเท่านั้น (13 พ.ย. 69 · เดิม leadCreatedDate สังเคราะห์วันจาก numId เมื่อไม่มีวัน = กราฟแสดงเดือนที่ไม่จริง) · ไม่มีวัน = ไม่ลงเดือนไหน
      const d = leadEntryDate(l); if (!d) return;
      const k = monthKey(d.getFullYear(), d.getMonth());
      lC.set(k, (lC.get(k) ?? 0) + 1);
      // ออกใบแล้ว = ส่งแล้วขึ้นไป (QUOTED_UP) หรือมีใบเสนอราคาของงานนี้แล้ว (รวมใบร่างที่ยังไม่ส่ง = ขั้น 4 "ยังไม่ส่ง" · รวมรายที่ส่งใบแล้วปิดไม่สำเร็จ)
      //   รอบที่ 1 ข้อ 7 (30 พ.ย. 69): เดิมนับแค่ QUOTED_UP → รายที่ทำใบแล้วยังไม่ส่งหายจากแท่ง (กราฟ "ออกใบ 1 ราย" · การ์ด "เสนอ 2 ใบ")
      if (QUOTED_UP.includes(l.status) || quotations.some(q => q.status !== "superseded" && quoteBelongsToLead(q, l))) qC.set(k, (qC.get(k) ?? 0) + 1);
    });
    return เดือนของกราฟ.map(b => ({ label: ป้ายเดือนปี(b.year, Number(b.key.slice(5)) - 1), actual: lC.get(b.key) ?? 0, plan: qC.get(b.key) ?? 0 }));
  }, [leadsIn, เดือนของกราฟ, quotations]);

  // สัดส่วนดีลตามขั้น — ชื่อขั้นจากตัวกลาง leadStage.ts (บอสสั่ง 27 ต.ค. 69 · เดิมแยกตามชื่อสถานะภายใน)
  const dealStatus = useMemo(() => {
    const m = new Map<เลขขั้น, number>();
    leadsIn.forEach(l => {
      const n = เลขขั้นของลีด(l.status, quotations.some(q => q.status === "draft" && quoteBelongsToLead(q, l)));
      m.set(n, (m.get(n) ?? 0) + 1);
    });
    // ⚠️ ปัด % ทีละขั้นแล้วบวกกัน = รวมเกิน 100 (เจอจริง 103% · ผลตรวจภายนอก DL-08)
    //    ใช้ percentShare ที่แจกเศษให้รวมได้ 100 พอดีเสมอ
    const ขั้นที่มี = เลขขั้นทั้งหมด.filter(n => m.get(n));
    const เปอร์เซ็นต์ = percentShare(ขั้นที่มี.map(n => m.get(n)!));
    return ขั้นที่มี.map((n, i) => ({
      n, label: ชื่อขั้น(n), value: m.get(n)!, color: สีกราฟขั้น[n],
      pct: เปอร์เซ็นต์[i],
    }));
  }, [leadsIn, quotations]);

  // ── ผลงานผู้รับผิดชอบ ───────────────────────────────────
  const teamPerf = useMemo(() => {
    const owner = (l: (typeof leadsIn)[number]) => l.assigned || "ไม่ระบุ";
    const m = new Map<string, { deals: number; won: number; quotes: number; quotesWon: number }>();
    leadsIn.forEach(l => {
      const key = owner(l);
      const e = m.get(key) ?? { deals: 0, won: 0, quotes: 0, quotesWon: 0 };
      e.deals++;
      m.set(key, e);
    });
    // ใบเสนอราคาไม่มีช่องผู้รับผิดชอบของตัวเอง → ยึดผู้รับผิดชอบของดีลที่ใบนั้นผูกอยู่
    // (กติกาเดียวกับ useNetworkQuotations: ผูกด้วย dealId ก่อน ไม่มีค่อยเทียบ customerId)
    // ใบที่ผูกกับดีลนอกช่วงเวลาที่เลือกไม่ถูกนับ — ขอบเขตเดียวกับจำนวนดีลในแถวเดียวกัน
    quotesIn.forEach(q => {
      const lead = leadsIn.find(l => q.dealId != null
        ? l.numId === q.dealId
        : q.customerId > 0 && l.customerId === q.customerId);
      const e = lead && m.get(owner(lead));
      if (!e) return;
      e.quotes++;
    });
    // ยอดปิดการขายของแต่ละคน = ใบที่ลูกค้าตอบรับ "ในช่วง" ตามวันตอบรับ (ใบ 0260) — ไม่ใช่วันออกใบ
    quotations.filter(q => q.status === "won" && passes({ date: วันที่ขายของใบ(q) ?? "" })).forEach(q => {
      const lead = leadsIn.find(l => q.dealId != null
        ? l.numId === q.dealId
        : q.customerId > 0 && l.customerId === q.customerId);
      const e = lead && m.get(owner(lead));
      if (!e) return;
      // ⚠️ "ยอดปิดการขาย" ต้องมาจากใบที่ชนะจริง ไม่ใช่มูลค่าประเมินของลูกค้าเป้าหมาย (แก้ 10 ส.ค. 69)
      //   เดิมบวกจาก l.value ของลูกค้าเป้าหมายสถานะ PAID ซึ่งเป็น "ตัวเลขที่เซลส์เดาไว้ตอนเปิดลูกค้าเป้าหมาย"
      //   ผลที่เห็นจริง: การ์ดนี้ขึ้น ฿3.2M ขณะที่ยอดขายสะสมทั้งปีและใบที่ชนะขึ้น ฿10.2M
      //   ทั้งที่การ์ดเขียนกำกับตัวเองว่า "ยอดปิดการขายของแต่ละคน"
      //   เป็นบทเรียนเดียวกับการ์ด "ยอดขายตามแม่แบบ" ที่แก้ไปแล้ว — ทั้งแดชบอร์ดต้องนิยาม "ยอดขาย" เหมือนกัน
      e.quotesWon++; e.won += q.totalValue;
    });
    // โชว์ 5 อันดับแรก — การ์ดนี้ตอบว่า "ใครทำได้ดี/ใครต้องช่วย" ไม่ได้ให้ไล่อ่านทุกคน
    // (รายชื่อครบอยู่ที่หน้าลูกค้าเป้าหมาย — กด "ดูทั้งหมด" ที่หัวการ์ด)
    // ข้อความบอกส่วนที่เหลือถูกลบทั้งหมดตามที่บอสสั่ง (25 ส.ค. 69)
    return [...m.entries()].map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.won - a.won || b.deals - a.deals)
      .slice(0, 5);
  }, [leadsIn, quotesIn, quotations, passes]);

  // ตัวย่อยอดเงินของการ์ดผลงาน (฿1.2M · ฿350K)
  const cmpBaht = (v: number) => v >= 1e6 ? `฿${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `฿${Math.round(v / 1e3)}K` : `฿${v}`;

  // ── การ์ดรายการ ──────────────────────────────────────────────────────────
  // เรียงจากวันน้อยไปมาก (บอสสั่ง 21 ส.ค. 69) — รายที่เพิ่งเลยกำหนดอยู่บนสุด
  //   เหตุผล: รายที่เงียบไป 2-3 เดือนมักเย็นไปแล้ว ส่วนรายที่เพิ่งเลยกำหนดไม่กี่วันคือรายที่โทรกลับแล้วได้ผลจริง
  //   ⚠️ ตัดเหลือ 4 รายการ "หลังเรียง" เสมอ — สลับลำดับแล้วรายการที่โชว์จะเปลี่ยนชุดไปด้วย
  // ⚠️ "ค้างติดต่อ" คือสถานะ ณ ตอนนี้ เหมือน "งานที่ยังเปิดอยู่" — ไม่กรองด้วยช่วงเวลา
  //    เดิมเลือก "วันนี้" แล้วรายการนี้ว่างเปล่า ทั้งที่ยังมีงานค้างจริง (บอสสั่ง 26 ส.ค. 69)
  const urgentLeads = useMemo(
    () => myLeads.filter(l => needsFollowUp(l, followUpAlertDays))
      .sort((a, b) => (daysSinceContact(a) ?? 0) - (daysSinceContact(b) ?? 0))
      .slice(0, 4),
    [myLeads, followUpAlertDays]);
  const todayTasks = useMemo(() => appointments.filter(a => a.date === TODAY_ISO && a.status !== "cancelled").sort((a, b) => a.time.localeCompare(b.time)).slice(0, 4), [appointments]);
  const latestQuotes = useMemo(() => [...quotesIn].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4), [quotesIn]);

  // ── กิจกรรมล่าสุด ────────────────────────────────────────────────────────
  const recent = useMemo(() => {
    type Ev = { kind: string; icon: typeof FileText; title: string; customer: string; date: string; time?: string; color: string; bg: string; href: string };
    const ev: Ev[] = [];
    // ไม่มีวันเข้าจริง = ไม่ขึ้นในกิจกรรมล่าสุด (13 พ.ย. 69 · เดิมวันสังเคราะห์จาก numId = กุข้อมูล)
    leadsIn.forEach(l => { const d = leadEntryDate(l); if (d) ev.push({ kind: "lead", icon: UserPlus, title: "สร้างลูกค้าเป้าหมายใหม่", customer: l.company, date: localISO(d), color: "#2563EB", bg: "#E8F0FE", href: `/leads?open=${l.numId}` }); });
    // นัดหมายต้องอยู่ในช่วงเวลาที่เลือกด้วย — ไม่งั้นการ์ด "ล่าสุด" โผล่นัดของเดือนหน้าทั้งที่เลือกดูถึงแค่ มิ.ย.
    apptsIn.forEach(a => ev.push({ kind: "appt", icon: CalendarClock, title: "นัดหมาย", customer: a.company, date: a.date, time: a.time, color: "#7C3AED", bg: "#F0EBFB", href: "/calendar" }));
    quotesIn.forEach(q => {
      // ใบร่างยังไม่ได้ส่งลูกค้า — เรียกว่า "สร้างใบเสนอราคา (ร่าง)" ไม่ใช่ "ส่ง" (ตารางเทียบรอบ 1 · รอบ 2 ช่วง ง)
      ev.push({ kind: "quote", icon: Mail, title: ชื่อกิจกรรมใบ(q), customer: q.customer, date: q.date, color: "#EA580C", bg: "#FEF0E6", href: "/quotations" });
    });
    // ปิดการขายสำเร็จ = วันที่ลูกค้าตอบรับ (ใบ 0260) · อยู่ในช่วงตามวันตอบรับ
    quotations.filter(q => q.status === "won" && passes({ date: วันที่ขายของใบ(q) ?? "" })).forEach(q => {
      ev.push({ kind: "won", icon: CheckCircle2, title: "ปิดการขายสำเร็จ", customer: q.customer, date: วันที่ขายของใบ(q) ?? q.date, color: SUCCESS, bg: "#E6F7EE", href: "/customers" });
    });
    // แสดง "ล่าสุดของแต่ละประเภท" → ไทม์ไลน์หลากหลาย (ไม่ซ้ำชนิดเดียว) แล้วเรียงตามวัน
    const byKind = new Map<string, Ev>();
    ev.sort((a, b) => b.date.localeCompare(a.date)).forEach(e => { if (!byKind.has(e.kind)) byKind.set(e.kind, e); });
    const picked = [...byKind.values()];
    // เติมด้วยรายการล่าสุดที่เหลือให้ครบ 6
    ev.forEach(e => { if (picked.length < 6 && !picked.includes(e)) picked.push(e); });
    return picked.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  }, [leadsIn, apptsIn, quotesIn, quotations, passes]);

  // ── styles ──
  // การ์ดเนื้อหาบนแดชบอร์ด — พื้น/ขอบ/มุม/เงา + hover ยกลอย มาจากคลาส .card ใน globals.css (มาตรฐานเดียวทั้งแอป)
  // ห้ามกลับไปตั้ง background/border/borderRadius/boxShadow เป็น inline: inline ชนะ CSS → hover จะไม่ทำงาน
  // (นี่คือเหตุผลที่การ์ดกลุ่มนี้เคยไม่ยกลอยตอนชี้ ทั้งที่ทั้งแอปยกหมดแล้ว)
  const card: React.CSSProperties = { padding: 24 };
  const hd: React.CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 16, flexWrap: "nowrap" };
  const title: React.CSSProperties = { fontSize: "0.92rem", fontWeight: 700, color: TEXT, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
  const sub: React.CSSProperties = { fontSize: "0.8rem", color: SUB };
  // ตัวเลขบนการ์ด KPI — ค่าเดียวกับ kNum ของ /hq/pipeline เป๊ะ ๆ (การ์ด KPI ต้องหน้าตาเหมือนกันทุกหน้า)
  const num: React.CSSProperties = { fontSize: "1.25rem", fontWeight: 800, color: TEXT, lineHeight: 1.15, fontVariantNumeric: "tabular-nums", letterSpacing: "-0.015em", whiteSpace: "nowrap" };
  // กรอบการ์ด KPI — ใช้คลาส .card ร่วมกับหน้าอื่น (พื้น/ขอบ/มุม/เงา/ยกตอนชี้) แทน inline style เดิม
  // .dash-tile ติดไว้เพื่อกรอบโฟกัสตอนกดด้วยคีย์บอร์ด (.card ไม่มี) — transform ตรงกันทั้งคู่ ไม่ตีกัน
  const kpiCard: React.CSSProperties = {
    marginBottom: 0, padding: "18px 18px 15px",
    display: "flex", flexDirection: "column", gap: 10,
    textAlign: "left", cursor: "pointer", fontFamily: "inherit", width: "100%",
  };
  // แถวในรายการ = ปุ่มเต็มความกว้าง (กดได้ทุกแถว)
  // กว้างกว่ากล่อง 16px + ถอยขอบข้างละ 8px → ไฮไลต์ตอนชี้ล้นเข้าไปในขอบการ์ด ไม่ลอยกลางอากาศ
  const rowBtn: React.CSSProperties = { display: "flex", gap: 10, alignItems: "center", textAlign: "left", background: "none", border: "none", padding: "6px 8px", margin: "0 -8px", cursor: "pointer", fontFamily: "inherit", width: "calc(100% + 16px)", borderRadius: 10 };
  // กล่องรายการที่เลื่อนได้ — ใช้ร่วมกันทุกการ์ด
  // กับดัก: ตั้ง overflow-y: auto อย่างเดียว สเปก CSS จะบังคับ overflow-x เป็น auto ตามไปด้วย
  // แถว (rowBtn) กว้างกว่ากล่อง 16px จึงล้นขวา → แถบเลื่อนแนวนอนโผล่ใต้ทุกการ์ด
  // แก้ด้วยการถ่างกล่องออกข้างละ 8px แล้วดันเนื้อในกลับเข้าที่เดิม → แถวพอดีกล่องเป๊ะ ไม่มีอะไรล้น
  // (overflowX: hidden เป็นตัวกันเศษทศนิยม ไม่ได้บังไฮไลต์ เพราะแถวไม่ล้นแล้ว)
  const listWrap: React.CSSProperties = {
    display: "flex", flexDirection: "column", gap: 6,
    maxHeight: 320, overflowY: "auto", overflowX: "hidden",
    marginLeft: -8, marginRight: -8, paddingLeft: 8, paddingRight: 8,
  };
  const more = (href: string) => (
    <button onClick={() => router.push(href)} style={{ display: "inline-flex", alignItems: "center", gap: 2, fontSize: "0.78rem", fontWeight: 700, color: SUB, background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap", flexShrink: 0 }}>
      ดูทั้งหมด <ChevronRight size={13} />
    </button>
  );
  const IconBox = ({ Icon, color, bg }: { Icon: typeof Target; color: string; bg: string }) => (
    <span style={{ width: 42, height: 42, borderRadius: 12, background: bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      <Icon size={20} color={color} strokeWidth={2.1} />
    </span>
  );
  const Thumb = ({ logo }: { logo?: string }) => (
    <span style={{ width: 40, height: 40, borderRadius: 9, background: "#F1F5F9", border: `1px solid ${BORDER}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, overflow: "hidden" }}>
      {logo ? <img src={logo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Building2 size={18} color="#94A3B8" />}
    </span>
  );

  // ── การ์ด KPI 4 ใบ (บอสสั่ง 22 ต.ค. 69 · ใบ 0246) — ตัวเลขทุกใบคิดที่ฐาน (kpi_cards · สาขาของผู้ล็อกอิน) ──
  //   เป้าหมายยอดขาย = เป้าทั้งปีเทียบยอดตั้งแต่ต้นปี (ไม่ขึ้นกับตัวกรอง · ความจำ sales-goal-annual-ytd) · โอกาสการขาย/รอลูกค้าตอบ = ณ ตอนนี้
  //   ปิดการขายได้ + อัตราปิด = ลีดที่เข้ามาในช่วงที่เลือก (สูตรกลาง lib/winRate.ts เดียวกับฐาน)
  const ช่วงการ์ด = { start: วันที่ISO(timeRange.start), end: วันที่ISO(timeRange.end) };
  const kpi = useKpiCards("dealer.dashboard", { ...ช่วงการ์ด, today: วันที่ISO(APP_NOW), รุ่น: salesVersion });
  const เป้าปี = ค่า(kpi, "target.annual"), ยอดปี = ค่า(kpi, "target.ytd"), อัตราปิด = ค่า(kpi, "won.rate");
  const kpiCards = [
    // ยอดขายปีนี้เทียบเป้า (บอสเลือก 19 พ.ย. 69): ตัวเลขใหญ่ = ยอดขายสะสมตั้งแต่ต้นปี · บรรทัดล่าง = "จากเป้าทั้งปี ฿…" · วง % เดิม
    //   ⓘ = YTD เทียบเป้าทั้งปี ไม่เฉลี่ยตามช่วง (ความจำ sales-goal-annual-ytd) · เดิมตัวเลขใหญ่ = เป้าทั้งปี ยอดสะสมเป็นบรรทัดรอง
    { kpi: "target", label: "ยอดขายปีนี้เทียบเป้า", value: บาทเต็ม(ยอดปี), rawValue: ยอดปี, empty: kpi ? "ยังไม่มีข้อมูลยอดขายปีนี้" : "กำลังโหลด…",
      บรรทัดล่าง: เป้าปี == null ? "ยังไม่ได้ตั้งเป้าทั้งปี" : `จากเป้าทั้งปี ${บาทเต็ม(เป้าปี)}`,
      unit: "ยอดขายสะสมตั้งแต่ต้นปีถึงวันนี้ (ใบที่ลูกค้าตอบรับ) เทียบเป้าทั้งปี · ไม่เฉลี่ยตามช่วงเวลา · ไม่ขึ้นกับตัวกรองช่วงเวลา",
      ring: ค่า(kpi, "target.pct"), icon: Target, href: "/quotations" },
    { kpi: "pipeline", label: "โอกาสการขาย", value: บาทเต็ม(ค่า(kpi, "pipeline.value")), rawValue: ค่า(kpi, "pipeline.value"),
      unit: `${นับ(ค่า(kpi, "pipeline.count")) ?? "—"} งานขาย · รวมยอดใบเสนอราคาล่าสุดของงานที่ยังเปิดอยู่`, icon: TrendingUp, color: SUCCESS, bg: "#E6F7EE", href: "/leads" },
    { kpi: "awaiting", label: "รอลูกค้าตอบ", value: นับ(ค่า(kpi, "awaiting.count")), rawValue: ค่า(kpi, "awaiting.count"),
      unit: "ใบ · ส่งให้ลูกค้าแล้ว", sub: ค่า(kpi, "awaiting.value") == null ? undefined : `มูลค่า ${บาทเต็ม(ค่า(kpi, "awaiting.value"))}`, icon: Hourglass, color: "#EA580C", bg: "#FEF0E6", href: "/quotations?kpi=awaiting" },
    // ชื่อการ์ดต้องตรงกับหน่วยของตัวเลข — ตัวเลขหลัก = จำนวนดีล · อัตราปิด (%) เป็นบรรทัดรอง
    { kpi: "won", label: "ปิดการขายสำเร็จ", value: นับ(ค่า(kpi, "won.count")), rawValue: ค่า(kpi, "won.count"), unit: "งานขาย · ลูกค้าเป้าหมายที่เข้ามาในช่วงที่เลือก",
      sub: อัตราปิด == null ? "ยังไม่มีงานขายที่ปิด" : `${ชื่ออัตราปิดการขาย} ${อัตราปิด}% (${คำอธิบายอัตราปิดการขาย})`, icon: Activity, color: "#0D9488", bg: "#E6F7F5", href: "/customers" },
  ];
  // ไอคอน (i) ท้ายชื่อการ์ดถูกเอาออกตามที่บอสสั่ง (25 ส.ค. 69) — เหตุผลเดียวกับแดชบอร์ดสำนักงานใหญ่
  const KpiLabel = ({ label }: { label: string; tip?: string }) => (
    <span style={{ ...sub, display: "inline-flex", alignItems: "center", gap: 4 }}>
      {label}
    </span>
  );
  // ข้อความชวนกดท้ายการ์ด KPI — ทั้งใบเป็นปุ่มแล้ว จึงเป็นแค่ป้าย ไม่ใช่ปุ่มซ้อนปุ่ม
  const detailHint = (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: "0.8rem", fontWeight: 700, color: NAVY, marginTop: "auto" }}>
      ดูรายละเอียด <ChevronRight size={13} />
    </span>
  );

  return (
    <div className="dash-anim">
      {/* ปุ่มหัวหน้า — ช่วงเวลา (มีผลกับทุกการ์ด ยกเว้นเป้าหมายทั้งปี/กราฟรายเดือนที่เทียบทั้งปี) */}
      <TopbarActions>
        <FilterBar dims={[]} />
      </TopbarActions>
      {/* คำโปรยใต้ชื่อหน้าถูกเอาออกทุกหน้าทั้ง HQ และดีลเลอร์ (บอสสั่ง 14 ส.ค. 69)
          ชื่อสาขาและช่วงเวลายังอ่านได้จากแถบบน/ตัวกรอง — ไม่ต้องเขียนซ้ำใต้ชื่อหน้า */}

      {/* SECTION 1 — การ์ด KPI 4 ใบ (คอมโพเนนต์กลาง · ทั้งใบกดได้ ไปรายการที่ตรงเรื่อง) */}
      <KpiRow label="สรุปงานขายของสาขา" range={ช่วงการ์ด} style={{ marginBottom: 24 }}>
        {kpiCards.map(k => (
          <KpiCard key={k.kpi} kpi={k.kpi} label={k.label} value={k.value} rawValue={k.rawValue} unit={k.unit} empty={k.empty} sub={"sub" in k ? k.sub : undefined}
            บรรทัดล่าง={"บรรทัดล่าง" in k ? k.บรรทัดล่าง : undefined}
            ring={"ring" in k ? k.ring : undefined} icon={k.icon} color={k.color} bg={k.bg} actionLabel="ดูรายละเอียด" onClick={() => router.push(k.href)} />
        ))}
      </KpiRow>

      {/* SECTION 2 — 2 กราฟใหญ่ (รายเดือน)
          ทุกเดือนตามช่วงเวลาด้านบน (บอสสั่ง 13 พ.ย. 69 · ทับ 11 พ.ย. ปุ่มของกราฟ)
          แยกการ์ดเพราะคนละหน่วย: จำนวนรายการ (แท่งคู่) กับ บาท (เส้น) */}
      <div className="dash-charts-2" style={{ marginBottom: 24 }}>
        {/* ลูกค้าเป้าหมาย เทียบ ใบเสนอราคา — จำนวนรายการ */}
        <div className="card" style={card}>
          {/* หัวกราฟรายเดือนตัวกลาง: ชื่อ + ลิงก์ดูทั้งหมด · ไม่มีปุ่ม (ตามช่วงด้านบน · บอสสั่ง 13 พ.ย. 69) */}
          <หัวกราฟรายเดือน className="" style={{ marginBottom: 16 }} สไตล์ชื่อ={title} ชื่อ="ลูกค้าเป้าหมาย เทียบ ที่ออกใบเสนอราคาแล้ว" ขวา={more("/leads")} />
          <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center" }}>
            {/* คำอธิบายสีอยู่ใน PlanVsActualBars แล้ว — เดิมเขียนมือซ้ำไว้ใต้การ์ดนี้ใบเดียว
                (อีก 2 การ์ดที่ใช้กราฟตัวเดียวกันเลยไม่มีคำอธิบายสีมาตลอด) */}
            <PlanVsActualBars data={leadQuoteData} height={260} aLabel="ลูกค้าเป้าหมายใหม่" bLabel="ออกใบเสนอราคาแล้ว"
              fmt={v => `${Math.round(v)} ราย`} highlightExceeded={false} aFill="#2563EB" bFill={AMBER} />
          </div>
        </div>

        {/* ยอดขายรายเดือน — กราฟเส้น + เส้นประเป้าหมาย · ทุกเดือนตามช่วงด้านบน (บอสสั่ง 13 พ.ย. 69 · ทับ 11 พ.ย. ปุ่มของกราฟ) */}
        <div className="card" style={card}>
          <หัวกราฟรายเดือน className="" style={{ marginBottom: 16 }} สไตล์ชื่อ={title} ชื่อ="ยอดขายรายเดือน" ขวา={more("/quotations")} />
          <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center" }}>
            <SalesLineChart data={salesData} target={monthTargetM} height={260}
              fmt={v => `฿${v.toFixed(1)}M`} targetLabel="เป้า/เดือน" />
          </div>
          <div style={{ display: "flex", gap: 16, justifyContent: "flex-start", marginTop: 12, paddingTop: 12, borderTop: `1px solid ${BORDER}`, fontSize: "0.8rem", color: SUB, flexWrap: "wrap" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ width: 14, height: 2, background: NAVY }} /> ยอดขาย</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ width: 9, height: 9, borderRadius: "50%", background: SUCCESS }} /> เดือนที่ถึงเป้า</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ width: 14, height: 2, background: "#EA580C" }} /> เป้าหมายรายเดือน {baht(monthTarget)}</span>
          </div>
        </div>
      </div>

      {/* SECTION 3 — ผลงานผู้รับผิดชอบ · ขั้นตอนการขาย (การ์ด "ยอดขายตามแม่แบบ" ลบแล้ว — เอาแม่แบบออกทั้งระบบ 16 ต.ค. 69 → คู่ 2 คอลัมน์) */}
      <div className="dash-charts-2" style={{ marginBottom: 24 }}>
        {/* ผลงานผู้รับผิดชอบ */}
        <div className="card" style={card}>
          <div style={hd}><span style={title}>ผลงานผู้รับผิดชอบ</span>{more("/leads")}</div>
          {teamPerf.length === 0 ? <EmptyState icon={<Trophy size={26} />} title="ไม่มีข้อมูลในช่วงนี้" description="ลองขยายช่วงเวลาด้านบน" compact /> : (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center" }}>
              <CategoryRows
                data={teamPerf.map(t => ({ label: t.name, value: t.won, note: `${t.deals} งานขาย · เสนอ ${t.quotes} ใบ` }))}
                fmt={cmpBaht} icon={<User size={11} />} onSelect={() => router.push("/leads")}
                ariaLabel="ยอดปิดการขายของผู้รับผิดชอบแต่ละคน" />
            </div>
          )}
        </div>


        {/* ขั้นตอนการขาย (โดนัท) */}
        <div className="card" style={card} data-deal-stage-chart>
          <div style={hd}><span style={title}>สัดส่วนตามขั้นการขาย</span>{more("/leads")}</div>
          {dealStatus.length === 0 ? <EmptyState icon={<Target size={26} />} title="ไม่มีงานขายในช่วงนี้" description="ลองขยายช่วงเวลาด้านบน" compact /> : (
            <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", justifyContent: "center" }}>
              <Donut segments={dealStatus} centerLabel="งานขายทั้งหมด" centerValue={`${leadsIn.length}`} size={118} />
              <div style={{ display: "flex", flexDirection: "column", gap: 2, flex: 1, minWidth: 168 }}>
                {dealStatus.map(s => (
                  <button key={s.label} className="dash-row" onClick={() => router.push(`/leads?stage=${s.n}`)} title={`ดูลูกค้าเป้าหมายขั้น ${s.label}`}
                    style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.8rem", whiteSpace: "nowrap", background: "none", border: "none", padding: "5px 8px", margin: "0 -8px", cursor: "pointer", fontFamily: "inherit", borderRadius: 8, textAlign: "left" }}>
                    <span style={{ width: 9, height: 9, borderRadius: "50%", background: s.color, flexShrink: 0 }} />
                    <span style={{ flex: 1, color: TEXT, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{s.label}</span>
                    <span style={{ fontWeight: 800, color: TEXT, fontVariantNumeric: "tabular-nums" }}>{s.value}</span>
                    <span style={{ color: SUB, fontVariantNumeric: "tabular-nums" }}>({s.pct}%)</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* SECTION 4 — 4 การ์ดรายการ (แถวเดียว) */}
      <div className="dash-cards" style={{ marginBottom: 24 }}>
        {/* ต้องติดตามด่วน — เกณฑ์วันมาจากกฎ HQ ไม่ใช่เลขตายตัว */}
        <div className="card" style={card}>
          <div style={hd}><span style={{ ...title, display: "flex", alignItems: "center", gap: 6, flexShrink: 1 }}><AlarmClock size={15} color={DANGER} style={{ flexShrink: 0 }} /> <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>ต้องติดตามด่วน (เกิน {followUpAlertDays} วัน)</span></span>{more("/leads")}</div>
          {urgentLeads.length === 0 ? <EmptyState icon={<PhoneCall size={26} />} title="ไม่มีรายการค้าง" description={`ทุกรายติดต่อใน ${followUpAlertDays} วัน`} compact /> : (
            <div style={listWrap}>
              {urgentLeads.map(l => (
                <button key={l.id} className="dash-row" onClick={() => router.push(`/leads?open=${l.numId}`)} title={`เปิด ${l.company}`} style={rowBtn}>
                  <Thumb logo={l.logo} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: "0.86rem", fontWeight: 700, color: TEXT, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.company}</span>
                    {/* "สนใจ: <แม่แบบ>" เอาออก — เอาแม่แบบออกทั้งระบบ 16 ต.ค. 69 (ข้อมูลเก่าเก็บไว้ ไม่แสดง) */}
                    <span style={{ display: "block", fontSize: "0.76rem", color: DANGER, fontWeight: 700 }}>ไม่ได้ติดต่อ {daysSinceContact(l)} วัน</span>
                  </span>
                  <span style={{ textAlign: "right", flexShrink: 0 }}>
                    <span style={{ display: "block", fontSize: "0.72rem", color: SUB }}>ใบเสนอราคาล่าสุด</span>
                    <span style={{ display: "block", fontSize: "0.88rem", fontWeight: 800, color: NAVY }}>{fmtLeadValue(มูลค่าลีด(l))}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* งานที่ต้องทำวันนี้ */}
        {/* กดหัวการ์ด (ชื่อ · ดูทั้งหมด) หรือแถวใดก็ได้ → ปฏิทินมุมมองวันนี้ กรอง "วันนี้" ทันที · ย้อนกลับ = แดชบอร์ด (บอสตอบ 11 พ.ย. 69 · ไม่เพิ่มกล่องตัวเลข)
            การ์ดโชว์สูงสุด 4 แถว (ไม่นับนัดที่ยกเลิก) — จำนวนเต็มอยู่ที่ปฏิทิน */}
        <div className="card" style={card} data-card="today-tasks">
          <div style={hd}><button type="button" data-act="today-tasks-head" onClick={() => router.push("/calendar?view=today")} title="เปิดปฏิทินวันนี้"
            style={{ ...title, display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}><CalendarClock size={15} color={NAVY} /> งานที่ต้องทำวันนี้</button>{more("/calendar?view=today")}</div>
          {todayTasks.length === 0 ? <EmptyState icon={<CheckCircle2 size={26} />} title="ไม่มีงานวันนี้" description="—" compact /> : (
            <div style={listWrap}>
              {todayTasks.map(a => (
                <button key={a.id} className="dash-row" onClick={() => router.push("/calendar?view=today")} title={`เปิดปฏิทินวันนี้ · ${a.company}`} data-today-task={a.id} style={rowBtn}>
                  <IconBox Icon={(a.type === "follow_up" || a.type === "call") ? PhoneCall : a.type === "presentation" ? Mail : CalendarClock}
                    color={(a.type === "follow_up" || a.type === "call") ? "#2563EB" : a.type === "presentation" ? "#EA580C" : "#7C3AED"}
                    bg={(a.type === "follow_up" || a.type === "call") ? "#E8F0FE" : a.type === "presentation" ? "#FEF0E6" : "#F0EBFB"} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: "0.86rem", fontWeight: 700, color: TEXT, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ประเภทนัดกลาง.ป้าย(a.type)} {a.company}</span>
                    <span style={{ display: "block", fontSize: "0.76rem", color: SUB, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.project}</span>
                  </span>
                  <span style={{ fontSize: "0.82rem", fontWeight: 700, color: SUB, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{a.time}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* ใบเสนอราคาล่าสุด */}
        <div className="card" style={card}>
          <div style={hd}><span style={{ ...title, display: "flex", alignItems: "center", gap: 6 }}><FileText size={15} color={NAVY} /> ใบเสนอราคาล่าสุด</span>{more("/quotations")}</div>
          {latestQuotes.length === 0 ? <EmptyState icon={<FileText size={26} />} title="ไม่มีใบเสนอราคาในช่วงนี้" description="ลองขยายช่วงเวลาด้านบน" compact /> : (
            <div style={listWrap}>
              {latestQuotes.map(q => { const sc = quotationStatusColor[q.status]; return (
                <button key={q.id} className="dash-row" data-latest-quote={q.id} onClick={() => router.push(`/quotations?open=${encodeURIComponent(q.id)}`)} title={`เปิดใบเสนอราคา ${q.id}`} style={rowBtn}>
                  <IconBox Icon={FileText} color={NAVY} bg="#F1F5F9" />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: "0.84rem", fontWeight: 700, color: TEXT, fontFamily: "monospace" }}>{q.id}</span>
                    <span style={{ display: "block", fontSize: "0.76rem", color: SUB, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{q.customer}</span>
                    <span style={{ display: "block", fontSize: "0.86rem", fontWeight: 800, color: NAVY }}>{ยอดใบเสนอราคา(q)}</span>
                  </span>
                  <span style={{ textAlign: "right", flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                    <span className="badge" style={{ background: sc.bg, color: sc.text }}>{quotationStatusLabel[q.status]}</span>
                    <span style={{ fontSize: "0.72rem", color: SUB }}>{fmtISOToThai(q.date)}</span>
                  </span>
                </button>
              ); })}
            </div>
          )}
        </div>

        {/* กิจกรรมล่าสุด — ย้ายจากการ์ดเต็มความกว้างมาเป็นใบที่ 4 ของแถวนี้ (แทน "ดีลที่มูลค่าสูงสุด")
            ใช้แถวแบบเดียวกับการ์ดพี่น้องในแถว (ไม่ตีกรอบรายบรรทัด) ให้จังหวะสายตาเสมอกัน */}
        <div className="card" style={card}>
          <div style={hd}><span style={{ ...title, display: "flex", alignItems: "center", gap: 6 }}><Activity size={15} color={NAVY} /> กิจกรรมล่าสุด</span>{more("/leads")}</div>
          {recent.length === 0 ? <EmptyState icon={<Activity size={26} />} title="ไม่มีกิจกรรมในช่วงนี้" description="ลองขยายช่วงเวลาด้านบน" compact /> : (
            <div style={listWrap}>
              {recent.map((e, i) => (
                <button key={i} className="dash-row" onClick={() => router.push(e.href)} title={`ไปที่ ${e.customer}`} style={rowBtn}>
                  <IconBox Icon={e.icon} color={e.color} bg={e.bg} />
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <span style={{ display: "block", fontSize: "0.84rem", fontWeight: 700, color: TEXT, lineHeight: 1.3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.title}</span>
                    <span style={{ display: "block", fontSize: "0.76rem", color: SUB, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.customer}</span>
                    <span style={{ display: "block", fontSize: "0.72rem", color: "#94A3B8", marginTop: 2 }}>{fmtISOToThai(e.date)}{e.time ? ` ${e.time}` : ""}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

    </div>
  );
}
