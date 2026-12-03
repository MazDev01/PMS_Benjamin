"use client";

import { TopbarActions } from "@pms/shared/components/layout/TopbarActions";
import { ModalCard } from "@pms/shared/components/ui/ModalCard";
import { useState, useMemo, useRef, useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ยืนยัน } from "@pms/shared/components/ui/ConfirmToast";
import { useOptionList } from "@pms/shared/lib/useOptionList";
import { fmtISOToThai, นัดยังเปิด, ป้ายสถานะนัด, DEFAULT_DEALER_CODE, type AppointmentMock, type ApptType } from "@pms/shared/lib/mock";
import { APP_NOW_ISO } from "@pms/shared/context/FilterContext";
import { KpiRow, KpiCard } from "@pms/shared/components/ui/KpiCard";
import { useKpiCards } from "@pms/shared/lib/useKpiCards";
import { ค่า, นับ } from "@pms/shared/lib/kpiCards";
import { useCurrentDealer } from "@pms/shared/lib/useCurrentDealer";
import { useMyProvinces } from "@pms/shared/lib/useMyProvinces";
import { useRole } from "@pms/shared/context/RoleContext";
import { useSales } from "@pms/shared/context/SalesContext";
import { PersonPicker } from "@pms/shared/components/ui/PersonPicker";
import { FieldLabel, FieldError, useRequiredFields } from "@pms/shared/components/ui/FieldLabel";
import { ChevronLeft, ChevronRight, Clock, MapPin, CalendarDays, CalendarCheck, Plus, X, User, Phone, Building2, GitBranch, Users, Edit2, Trash2, AlarmClock, CheckCircle2 } from "lucide-react";

// ── Tokens (CI) ───────────────────────────────────────────────
const PRIMARY = "#003366";
const BORDER  = "#e5e7eb";
const MUTED   = "#6b7280";

const THAI_DAYS = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
// ชื่อปุ่มลูกศรเลื่อนช่วง (รอบที่ 2 ข้อ 30 · 2 ธ.ค. 69) — เดิมเป็นไอคอนล้วน โปรแกรมอ่านหน้าจออ่านว่า "ปุ่ม" เฉย ๆ
const ชื่อปุ่มเลื่อน = (view: string, ทาง: "ก่อน" | "ถัดไป") =>
  `${view === "month" ? "เดือน" : view === "week" ? "สัปดาห์" : "วัน"}${ทาง === "ก่อน" ? "ก่อนหน้า" : "ถัดไป"}`;
const THAI_MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
// "วันนี้ของระบบ" (APP_NOW) — แหล่งเดียวของ "วันนี้" (ไฮไลต์/นำทาง/จัดกลุ่ม) · supabase=จริง / local=ตรึง
const TODAY = APP_NOW_ISO;
const GROUP_TODAY = TODAY;

// ── Activity-type color buckets ───────────────────────────────
// Consistent color-by-type used across Month / Week / Day (dot, left-bar, badge).
type ActivityBucket = "meeting" | "call" | "followup" | "quotation";

const BUCKET_META: Record<ActivityBucket, { label: string; labelTh: string; color: string; bg: string }> = {
  meeting:   { label: "Meeting",       labelTh: "ประชุม",              color: "#003366", bg: "#eef3f8" },
  call:      { label: "Call",          labelTh: "โทร",                 color: "#0284c7", bg: "#e6f4fb" },
  followup:  { label: "Follow-up",     labelTh: "ติดตาม",              color: "#d97706", bg: "#fef6e7" },
  quotation: { label: "Quotation Due", labelTh: "ใบเสนอราคาครบกำหนด", color: "#dc2626", bg: "#fdecec" },
};

// สีของนัดตามรหัสประเภท (รายการกลาง "appointment_type" · ใบ 0296) — ชื่อที่แสดงอ่านจากรายการ ไม่ใช่ที่นี่
// follow_up / call → Follow-up · รหัสอื่นทั้งหมด (รวมตัวที่ HQ เพิ่มเอง) → Meeting
const APPT_BUCKET: Record<string, ActivityBucket> = {
  follow_up:     "followup",
  call:          "followup",
};

// a.type ที่ไม่อยู่ในตารางสี (ข้อมูลเก่า/ผิดปกติจาก DB ที่ไม่มี CHECK constraint คุม) → fallback เป็น meeting
// แทนที่จะคืน undefined แล้วพังตอนอ่าน .color (พบจาก QA sweep 30 ก.ค. 69 — หน้าปฏิทินเปิดไม่ได้)
function bucketOf(a: AppointmentMock): ActivityBucket { return APPT_BUCKET[a.type] ?? "meeting"; }
function bucketMeta(a: AppointmentMock) { return BUCKET_META[bucketOf(a)]; }

// CI colors for the quick-filter groups
const GROUP_COLORS = {
  today:    { key: PRIMARY,   bg: "#eef3f8" },
  upcoming: { key: "#f59e0b", bg: "#fef6e7" },
  overdue:  { key: "#dc2626", bg: "#fdecec" },
} as const;

type GroupFilter = "all" | "today" | "upcoming" | "overdue";
type ViewMode = "month" | "week" | "day";

function apptGroup(a: AppointmentMock): Exclude<GroupFilter, "all"> | null {
  if (a.date === GROUP_TODAY) return "today";
  if (a.date > GROUP_TODAY && a.status !== "cancelled") return "upcoming";
  if (a.date < GROUP_TODAY && นัดยังเปิด(a.status)) return "overdue";
  return null;
}

function ymd(y: number, m: number, d: number) { return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`; }
function parseYmd(s: string) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
function ymdOf(dt: Date) { return ymd(dt.getFullYear(), dt.getMonth(), dt.getDate()); }
function addDays(s: string, n: number) { const dt = parseYmd(s); dt.setDate(dt.getDate() + n); return ymdOf(dt); }
// Sunday-start week containing the given date
function startOfWeek(s: string) { const dt = parseYmd(s); dt.setDate(dt.getDate() - dt.getDay()); return ymdOf(dt); }

export default function CalendarPage() {
  const ประเภทนัดกลาง = useOptionList("appointment_type");   // รายการกลาง (ใบ 0296)
  const router = useRouter();
  const TODAY_DT = parseYmd(TODAY);
  const [year, setYear] = useState(TODAY_DT.getFullYear());
  const [month, setMonth] = useState(TODAY_DT.getMonth());
  const [selectedDate, setSelectedDate] = useState<string>(TODAY);
  const [groupFilter, setGroupFilter] = useState<GroupFilter>("all");
  const [view, setView] = useState<ViewMode>("month"); // หน้า "ปฏิทิน" เปิดที่มุมมองเดือนก่อน
  // นัดหมายทั้งหมดมาจาก SalesContext (ใช้ร่วมกับแดชบอร์ด/แจ้งเตือน)
  const { appointments: allAppts, updateAppointment: ctxUpdateAppt, deleteAppointment: ctxDeleteAppt, leads: ลีดทั้งหมด, salesVersion } = useSales();
  // สร้างนัดจากปฏิทิน (FLOW D7 · บอสสั่ง 3 พ.ย. 69): ปุ่ม "+ นัดหมาย" · กดวันว่าง (เดือน) · กดช่องเวลา (สัปดาห์/วัน) — วันเวลาเติมตามที่กด
  const [สร้างนัด, setสร้างนัด] = useState<{ date: string; time: string } | null>(null);
  const currentDealerCal = useCurrentDealer();
  const [detail, setDetail] = useState<AppointmentMock | null>(null);
  const [editAppt, setEditAppt] = useState<AppointmentMock | null>(null);

  // นัดหมายทั้งหมดจาก context (allAppts มาจาก useSales ด้านบน)
  // ตัวเลือก "แสดงนัดที่ยกเลิก" (บอสสั่ง 11 พ.ย. 69): ปิด = ซ่อนนัดที่ยกเลิกจากตารางเดือน/สัปดาห์/วัน รายการวันที่เลือก และรายการนัด (ชิปนับตามที่เห็น)
  //   มาจากการ์ด "งานที่ต้องทำวันนี้" ของแดชบอร์ด (?view=today) = ปิดไว้ก่อน — นิยามเดียวกับการ์ด (ไม่นับนัดที่ยกเลิก) จำนวนจึงเท่ากัน
  //   เปิดหน้าปกติ = แสดง (เหมือนเดิม) · การ์ด KPI 4 ใบด้านบนคิดที่ฐาน ไม่ขึ้นกับตัวเลือกนี้
  const [แสดงยกเลิก, setแสดงยกเลิก] = useState(true);
  const นัดที่เห็น = useMemo(() => แสดงยกเลิก ? allAppts : allAppts.filter(a => a.status !== "cancelled"), [allAppts, แสดงยกเลิก]);

  // Today / Upcoming / Overdue grouping (relative to GROUP_TODAY)
  const groups = useMemo(() => {
    const g = { today: [] as AppointmentMock[], upcoming: [] as AppointmentMock[], overdue: [] as AppointmentMock[] };
    นัดที่เห็น.forEach(a => { const key = apptGroup(a); if (key) g[key].push(a); });
    const sortFn = (a: AppointmentMock, b: AppointmentMock) => (a.date + a.time).localeCompare(b.date + b.time);
    g.today.sort(sortFn); g.upcoming.sort(sortFn); g.overdue.sort(sortFn);
    return g;
  }, [นัดที่เห็น]);

  const groupedList = useMemo(() => {
    if (groupFilter === "all") return [...groups.today, ...groups.overdue, ...groups.upcoming];
    return groups[groupFilter];
  }, [groups, groupFilter]);

  const byDate = useMemo(() => {
    const map: Record<string, AppointmentMock[]> = {};
    นัดที่เห็น.forEach(a => { (map[a.date] ??= []).push(a); });
    return map;
  }, [นัดที่เห็น]);

  const firstDow = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array(firstDow).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  function prevMonth() { let m = month - 1, y = year; if (m < 0) { m = 11; y--; } setMonth(m); setYear(y); }
  function nextMonth() { let m = month + 1, y = year; if (m > 11) { m = 0; y++; } setMonth(m); setYear(y); }

  // Keep month grid in sync when navigating by week/day
  function selectDate(date: string) {
    setSelectedDate(date);
    const dt = parseYmd(date);
    if (dt.getFullYear() !== year) setYear(dt.getFullYear());
    if (dt.getMonth() !== month) setMonth(dt.getMonth());
  }
  function goToday() { setYear(TODAY_DT.getFullYear()); setMonth(TODAY_DT.getMonth()); setSelectedDate(TODAY); }

  // Week nav (7-day step) / Day nav (1-day step)
  const weekStart = useMemo(() => startOfWeek(selectedDate), [selectedDate]);
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  function prevWeek() { selectDate(addDays(selectedDate, -7)); }
  function nextWeek() { selectDate(addDays(selectedDate, 7)); }
  function prevDay() { selectDate(addDays(selectedDate, -1)); }
  function nextDay() { selectDate(addDays(selectedDate, 1)); }

  const selectedAppts = (byDate[selectedDate] ?? []).sort((a, b) => a.time.localeCompare(b.time));

  // ?open=เลขนัด (กระดิ่ง "นัดหมายวันนี้" · ใบ 0231) — ไปวันนั้นแล้วเปิดรายละเอียดนัด · ล้างออกจาก URL
  //   อยู่หน้านี้อยู่แล้วกดกระดิ่งอีก = ฟัง bpms:open-record
  const [ขอเปิด, setขอเปิด] = useState<number | null>(null);
  // ?view=today (การ์ด "งานที่ต้องทำวันนี้" ของแดชบอร์ด · บอสตอบ 11 พ.ย. 69) = มุมมองวันของวันนี้ + รายการนัดกรอง "วันนี้"
  //   จำนวนนัดวันนี้ = กลุ่ม today (นัดที่วันที่ = วันนี้ ทุกสถานะ · นิยามเดียวกับการ์ด "นัดวันนี้" ที่ฐาน) · ล้างออกจาก URL (ย้อนกลับ = แดชบอร์ด)
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("view") !== "today") return;
    setView("day"); goToday(); setGroupFilter("today"); setแสดงยกเลิก(false);
    window.history.replaceState(null, "", "/calendar");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setขอเปิด(Number(new URLSearchParams(window.location.search).get("open")) || null);
    const on = (e: Event) => {
      const href = String((e as CustomEvent).detail ?? "");
      if (href.startsWith("/calendar?")) setขอเปิด(Number(new URLSearchParams(href.slice(href.indexOf("?"))).get("open")) || null);
    };
    window.addEventListener("bpms:open-record", on);
    return () => window.removeEventListener("bpms:open-record", on);
  }, []);
  useEffect(() => {
    if (ขอเปิด == null) return;
    const a = allAppts.find(x => x.id === ขอเปิด);
    if (!a) return;
    selectDate(a.date); setView("day"); setDetail(a); setขอเปิด(null);
    window.history.replaceState(null, "", "/calendar");
  }, [allAppts, ขอเปิด]); // eslint-disable-line react-hooks/exhaustive-deps

  // เพิ่ม/แก้ไข/ลบ นัดหมาย ผ่าน SalesContext (สะท้อนแดชบอร์ด/แจ้งเตือนทันที)
  function editAppointment(a: AppointmentMock) {
    ctxUpdateAppt(a);
    setEditAppt(null);
    setDetail(null);
    selectDate(a.date);
  }
  function deleteAppointment(id: number) {
    ctxDeleteAppt(id);
    setDetail(null);
  }
  // ── การ์ด KPI 4 ใบ (บอสสั่ง 22 ต.ค. 69 · ใบ 0246) — ตัวเลขคิดที่ฐาน (kpi_cards · สาขาของผู้ล็อกอิน) ──
  //   สัปดาห์ = จันทร์–อาทิตย์ที่มีวันนี้ · ทำเสร็จสัปดาห์นี้ = นัดของสัปดาห์นี้ที่สถานะเสร็จสิ้น (บอสตัดสิน 22 ต.ค. 69)
  //   กดการ์ด = แสดงรายการนัดที่ตรงเรื่องใต้แถวการ์ด (กติกาเดียวกับฐาน) · กดซ้ำ = ปิด
  const kpi = useKpiCards("dealer.calendar", { today: APP_NOW_ISO, รุ่น: salesVersion });
  const [การ์ดนัด, setการ์ดนัด] = useState<"today" | "week" | "overdue" | "doneWeek" | null>(null);
  const ต้นสัปดาห์ = (() => { const d = new Date(`${APP_NOW_ISO}T00:00:00`); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; })();
  const วันISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const สัปดาห์ = [วันISO(ต้นสัปดาห์), วันISO(new Date(ต้นสัปดาห์.getTime() + 6 * 86_400_000))] as const;
  const ตรงการ์ดนัด = (a: AppointmentMock, k: NonNullable<typeof การ์ดนัด>) =>
    k === "today" ? a.date === APP_NOW_ISO
    : k === "week" ? a.date >= สัปดาห์[0] && a.date <= สัปดาห์[1]
    : k === "overdue" ? a.date < APP_NOW_ISO && นัดยังเปิด(a.status)   // นัดที่ยกเลิกแล้วไม่ใช่ "ยังไม่ปิด"
    : a.date >= สัปดาห์[0] && a.date <= สัปดาห์[1] && a.status === "done";
  const นัดตามการ์ด = การ์ดนัด ? allAppts.filter(a => ตรงการ์ดนัด(a, การ์ดนัด)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)) : [];
  const การ์ดปฏิทิน = [
    { kpi: "today" as const, label: "นัดวันนี้", unit: "นัด", icon: CalendarDays, color: "#003366", bg: "#E8F0FE" },
    { kpi: "week" as const, label: "นัดสัปดาห์นี้", unit: "นัด · จันทร์–อาทิตย์", icon: CalendarCheck, color: "#7C3AED", bg: "#F3E8FF" },
    { kpi: "overdue" as const, label: "เลยกำหนดยังไม่ปิด", unit: "นัด · ยังไม่ได้บันทึกว่าเสร็จ", icon: AlarmClock, color: "#DC2626", bg: "#FEE2E2" },
    { kpi: "doneWeek" as const, label: "ทำเสร็จสัปดาห์นี้", unit: "นัด · สถานะเสร็จสิ้น", icon: CheckCircle2, color: "#16A34A", bg: "#E6F7EE" },
  ];

  return (
    <div className="erp">
      {/* Header */}
      {/* หัวหน้า/ปุ่ม → ไปอยู่บนแถบบน (ชื่อหน้ามาจาก Topbar) */}
      <TopbarActions>
        <label data-act="show-cancelled" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.8rem", fontWeight: 700, color: "#2D2D2D", cursor: "pointer", whiteSpace: "nowrap" }}>
          <input type="checkbox" checked={แสดงยกเลิก} onChange={e => setแสดงยกเลิก(e.target.checked)} style={{ cursor: "pointer" }} />
          แสดงนัดที่ยกเลิก
        </label>
        <ViewSwitcher view={view} onChange={setView} />
        {/* ปุ่ม "+ เพิ่มกิจกรรม" บนแถบบน เอาออกตามที่บอสสั่ง
            (ยังเพิ่มกิจกรรมได้ที่ปุ่ม + ในแผงนัดหมายของวันที่เลือก) */}
      </TopbarActions>
      {/* คำโปรยใต้ชื่อหน้าถูกเอาออกทุกหน้า (บอสสั่ง 14 ส.ค. 69) */}

      {/* การ์ด KPI 4 ใบ (ใบ 0246) — กดแล้วรายการนัดที่ตรงเรื่องแสดงใต้แถว */}
      <KpiRow label="สรุปนัดหมาย" style={{ marginBottom: การ์ดนัด ? 10 : undefined }}>
        {การ์ดปฏิทิน.map(k => (
          <KpiCard key={k.kpi} kpi={k.kpi} label={k.label} value={นับ(ค่า(kpi, k.kpi))} rawValue={ค่า(kpi, k.kpi)} unit={k.unit}
            danger={k.kpi === "overdue" && (ค่า(kpi, k.kpi) ?? 0) > 0} icon={k.icon} color={k.color} bg={k.bg}
            actionLabel={การ์ดนัด === k.kpi ? "กดอีกครั้งเพื่อปิดรายการ" : "ดูรายการ"} onClick={() => setการ์ดนัด(การ์ดนัด === k.kpi ? null : k.kpi)} />
        ))}
      </KpiRow>
      {การ์ดนัด && (
        <div className="card" data-panel="kpi-appointments" style={{ marginBottom: "1.25rem", padding: "12px 16px" }}>
          <div style={{ fontSize: "0.84rem", fontWeight: 800, color: "#003366", marginBottom: 8 }}>
            {การ์ดปฏิทิน.find(k => k.kpi === การ์ดนัด)!.label} · {นัดตามการ์ด.length} นัด
          </div>
          {นัดตามการ์ด.length === 0
            ? <div style={{ fontSize: "0.8rem", color: "#6b7280" }}>ไม่มีนัดในกลุ่มนี้</div>
            : <div className="table-scroll"><table className="table" style={{ width: "100%" }} aria-label="นัดหมายตามการ์ด">
                <thead><tr><th>วันที่</th><th>เวลา</th><th>ลูกค้า</th><th>ประเภท</th><th>สถานะ</th></tr></thead>
                <tbody>{นัดตามการ์ด.map(a => (
                  <tr key={a.id} data-appt-row={a.id} onClick={() => { selectDate(a.date); setView("day"); setDetail(a); }} style={{ cursor: "pointer" }}>
                    <td>{fmtISOToThai(a.date)}</td><td>{a.time || "—"}</td><td>{a.company || "—"}</td><td>{ประเภทนัดกลาง.ป้าย(a.type)}</td>
                    <td>{ป้ายสถานะนัด(a.status)}</td>
                  </tr>
                ))}</tbody>
              </table></div>}
        </div>
      )}

      {/* จอแคบ (768px) แผงปฏิทิน+agenda บีบเข้าคอลัมน์เดียวจนช่องวันเหลือ ~36px — เวลานัดหมาย "10:00" (27px)
          ไม่พอที่จะแสดงในกล่องแคบขนาดนั้นเลย ไม่ว่าจะลด padding/font แค่ไหนก็ยังโดนตัด
          ต้นเหตุจริงคือ layout กว้าง 360px ตายตัวของ agenda ไม่ยอมย้ายลงล่างที่จอแคบ (ดู .calendar-layout ใน globals.css) */}
      <div className="calendar-layout">
        {/* Calendar (Month / Week / Day) */}
        <div className="card" style={{ minWidth: 0, alignSelf: "start" }}>
          <div className="card-header" style={{ flexWrap: "wrap", gap: 12 }}>
            <div className="card-title">
              {view === "month" && `${THAI_MONTHS[month]} ${year + 543}`}
              {view === "week" && `สัปดาห์ ${parseInt(weekStart.split("-")[2])} ${THAI_MONTHS[parseYmd(weekStart).getMonth()]} – ${parseInt(weekDays[6].split("-")[2])} ${THAI_MONTHS[parseYmd(weekDays[6]).getMonth()]}`}
              {view === "day" && `${parseInt(selectedDate.split("-")[2])} ${THAI_MONTHS[parseYmd(selectedDate).getMonth()]} ${parseYmd(selectedDate).getFullYear() + 543}`}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", marginLeft: "auto" }}>
              {/* legend ย้ายมาอยู่ในหัวปฏิทิน (compact) */}
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                {(Object.keys(BUCKET_META) as ActivityBucket[]).map(k => (
                  <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: "0.65rem", color: MUTED }}>
                    <span style={{ width: 8, height: 8, borderRadius: "50%", background: BUCKET_META[k].color, flexShrink: 0 }} />
                    {BUCKET_META[k].labelTh}
                  </span>
                ))}
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <button onClick={view === "month" ? prevMonth : view === "week" ? prevWeek : prevDay} aria-label={ชื่อปุ่มเลื่อน(view, "ก่อน")} title={ชื่อปุ่มเลื่อน(view, "ก่อน")} className="btn btn-secondary btn-sm" style={{ padding: "6px 10px" }}><ChevronLeft size={16} aria-hidden /></button>
                <button onClick={goToday} className="btn btn-secondary btn-sm" style={{ color: PRIMARY }}>วันนี้</button>
                <button onClick={view === "month" ? nextMonth : view === "week" ? nextWeek : nextDay} aria-label={ชื่อปุ่มเลื่อน(view, "ถัดไป")} title={ชื่อปุ่มเลื่อน(view, "ถัดไป")} className="btn btn-secondary btn-sm" style={{ padding: "6px 10px" }}><ChevronRight size={16} aria-hidden /></button>
                <button onClick={() => setสร้างนัด({ date: selectedDate, time: "09:00" })} className="btn btn-primary btn-sm"><Plus size={14} /> นัดหมาย</button>
              </div>
            </div>
          </div>
          <div className="card-body">
            {/* ── Month view ─────────────────────────────── */}
            {view === "month" && (
              // แยก header (auto) ออกจากตารางวัน (gridAutoRows คงที่) → ปฏิทินไม่ยืด/หดตามจำนวนนัด
              <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(7,minmax(0,1fr))", gap: 5, marginBottom: 5 }}>
                {THAI_DAYS.map(d => (
                  <div key={d} style={{ textAlign: "center", fontSize: "0.65rem", fontWeight: 700, color: MUTED, padding: "2px 0" }}>{d}</div>
                ))}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(7,minmax(0,1fr))", gridAutoRows: 108, gap: 5 }}>
                {cells.map((d, i) => {
                  if (d === null) return <div key={i} />;
                  const date = ymd(year, month, d);
                  const appts = (byDate[date] ?? []).slice().sort((a, b) => a.time.localeCompare(b.time));
                  const isToday = date === TODAY;
                  const isSel = date === selectedDate;
                  return (
                    <button key={i} onClick={() => { setSelectedDate(date); if (appts.length === 0) setสร้างนัด({ date, time: "09:00" }); }}
                      data-day={date} data-empty-day={appts.length === 0 ? "1" : undefined}
                      aria-label={appts.length === 0 ? `บันทึกนัดหมายวันที่ ${d} ${THAI_MONTHS[month]}` : undefined}
                      style={{
                        height: 108, borderRadius: 10, border: isSel ? `1.5px solid ${PRIMARY}` : `1px solid ${BORDER}`,
                        background: isSel ? "#f4f8fc" : isToday ? "#eef3f8" : "#fff", cursor: "pointer", padding: "6px 6px 5px",
                        display: "flex", flexDirection: "column", alignItems: "stretch", gap: 4, transition: "background .12s", overflow: "hidden",
                      }}
                      onMouseEnter={e => { if (!isSel) (e.currentTarget as HTMLElement).style.background = "#f4f6f9"; }}
                      onMouseLeave={e => { if (!isSel) (e.currentTarget as HTMLElement).style.background = isToday ? "#eef3f8" : "#fff"; }}>
                      <span style={{ fontSize: "0.72rem", fontWeight: isToday ? 800 : 600, color: isToday ? PRIMARY : "#2D2D2D",
                        alignSelf: "flex-start", ...(isToday ? { background: PRIMARY, color: "#fff", borderRadius: 999, minWidth: 20, height: 20, display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "0 5px" } : {}) }}>{d}</span>
                      {/* event chips จริง (สูงสุด 3) แทนจุด */}
                      <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                        {appts.slice(0, 3).map(a => {
                          const bm = bucketMeta(a);
                          return (
                            <span key={a.id} title={`${a.time} ${a.company}`}
                              style={{ display: "flex", alignItems: "center", gap: 4, fontSize: "0.65rem", fontWeight: 600, color: "#2D2D2D",
                                background: bm.bg, borderLeft: `2.5px solid ${bm.color}`, borderRadius: 4, padding: "1px 4px",
                                overflow: "hidden", minWidth: 0 }}>
                              {/* เวลา = flexShrink:0 ต้องเต็มเสมอ · ชื่อบริษัท = minWidth:0 ให้ยอมหด/ตัด …
                                  เดิมไม่มี minWidth:0 ที่ชื่อบริษัท → min-width:auto ของ flex item (นับความกว้างข้อความเต็มเพราะ nowrap)
                                  ดันแถวทั้งแถวล้น กลายเป็น "เวลา" เองที่โดน ellipsis ตัดแทน (จอแคบ 768px ตารางเดือนช่องเล็ก) */}
                              <span style={{ color: bm.color, fontWeight: 800, flexShrink: 0 }}>{a.time}</span>
                              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>{a.company}</span>
                            </span>
                          );
                        })}
                        {appts.length > 3 && <span style={{ fontSize: "0.65rem", color: MUTED, fontWeight: 600, paddingLeft: 2 }}>+{appts.length - 3} เพิ่มเติม</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
              </>
            )}

            {/* ── Week view: ช่องเวลา (FLOW D7 · 3 พ.ย. 69) — กดช่องว่าง = ลงนัดวัน+เวลานั้น · กดชิป = ดูนัด ── */}
            {view === "week" && (
              <ตารางช่องเวลา วัน={weekDays} byDate={byDate} วันที่เลือก={selectedDate}
                onเลือกวัน={selectDate} onเปิด={setDetail} onลงนัด={(date, time) => setสร้างนัด({ date, time })} />
            )}

            {/* ── Day view: ช่องเวลาของวันเดียว ── */}
            {view === "day" && (
              <ตารางช่องเวลา วัน={[selectedDate]} byDate={byDate} วันที่เลือก={selectedDate}
                onเลือกวัน={selectDate} onเปิด={setDetail} onลงนัด={(date, time) => setสร้างนัด({ date, time })} />
            )}
          </div>
        </div>

        {/* Rail: วันที่เลือก + รายการนัด (กรองด้วยชิป) */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* วันที่เลือก */}
          <div className="card">
            <div className="card-header">
              <div className="card-title" style={{ display: "flex", alignItems: "center", gap: 7, fontSize: "0.92rem" }}>
                <CalendarDays size={15} color={PRIMARY} /> {selectedDate === TODAY ? "วันนี้" : `${parseInt(selectedDate.split("-")[2])} ${THAI_MONTHS[parseYmd(selectedDate).getMonth()]}`}
              </div>
              {/* สร้างนัดได้จากปฏิทินอีกทาง (FLOW D7 เปลี่ยน 3 พ.ย. 69 · ทับรอบ 4 "สร้างที่แผงลีดที่เดียว") — ใช้ตัวสร้างเดียวกับแผงลีด */}
              <button onClick={() => setสร้างนัด({ date: selectedDate, time: "09:00" })} className="btn btn-secondary btn-sm" aria-label="บันทึกนัดหมายวันที่เลือก"><Plus size={13} /></button>
            </div>
            {selectedAppts.length === 0 ? (
              <div className="card-body" style={{ fontSize: "0.8rem", color: MUTED, textAlign: "center", padding: "18px 0 22px" }}>ไม่มีนัดหมายวันนี้</div>
            ) : (
              <div data-day-list={selectedDate} data-count={selectedAppts.length}>
                {selectedAppts.map(a => <ApptRow key={a.id} a={a} onOpen={() => setDetail(a)} />)}
              </div>
            )}
          </div>

          {/* รายการนัด — ชิปกรอง (ทั้งหมด/วันนี้/กำลังจะถึง/เกินกำหนด) + list เดียว */}
          <div className="card">
            <div className="card-header" style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
              <div className="card-title" style={{ fontSize: "0.92rem" }}>รายการนัดหมาย</div>
              <div className="chip-row" role="group" aria-label="กรองรายการนัดหมาย">{/* แถวเดียว · ไม่พอ = เลื่อนแนวนอน (บอสสั่ง 28 ต.ค. 69) */}
                {([
                  { k: "all" as const,      label: "ทั้งหมด",     n: groups.today.length + groups.upcoming.length + groups.overdue.length, col: PRIMARY },
                  { k: "today" as const,    label: "วันนี้",       n: groups.today.length,    col: GROUP_COLORS.today.key },
                  { k: "upcoming" as const, label: "กำลังจะถึง",   n: groups.upcoming.length, col: GROUP_COLORS.upcoming.key },
                  { k: "overdue" as const,  label: "เกินกำหนด",    n: groups.overdue.length,  col: GROUP_COLORS.overdue.key },
                ]).map(c => {
                  const active = groupFilter === c.k;
                  return (
                    <button key={c.k} onClick={() => setGroupFilter(c.k)} data-group-chip={c.k} data-count={c.n} aria-pressed={active}
                      style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer", padding: "5px 10px", borderRadius: 99,
                        border: active ? `1.5px solid ${c.col}` : `1px solid ${BORDER}`, background: active ? c.col : "#fff",
                        color: active ? "#fff" : "#2D2D2D", fontSize: "0.72rem", fontWeight: 700 }}>
                      {c.label}
                      <span style={{ fontSize: "0.65rem", fontWeight: 800, background: active ? "rgba(255,255,255,.28)" : "#f0f4f8", color: active ? "#fff" : c.col, borderRadius: 99, padding: "0 6px" }}>{c.n}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            {groupedList.length === 0 ? (
              <div className="card-body" style={{ fontSize: "0.8rem", color: MUTED, textAlign: "center", padding: "18px 0 22px" }}>ไม่มีนัดหมาย</div>
            ) : (
              <div style={{ maxHeight: 520, overflowY: "auto" }}>
                {groupedList.map(a => {
                  const g = apptGroup(a);
                  return <ApptRow key={a.id} a={a} showDate groupColor={g ? GROUP_COLORS[g].key : undefined} onOpen={() => setDetail(a)} />;
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Appointment detail modal */}
      {detail && (
        <ApptDetailModal
          a={detail}
          onClose={() => setDetail(null)}
          onEdit={() => { const a = detail; setDetail(null); setEditAppt(a); }}
          // ทำเครื่องหมาย "เสร็จแล้ว" / "ยกเลิกนัด" ได้จากแผงนี้ (ตารางเทียบรอบ 1 · รอบ 2 ช่วง ง — เดิมไม่มีทางเปลี่ยนสถานะนัด)
          onStatus={async (status) => {
            if (status === "cancelled" && !(await ยืนยัน({ หัวข้อ: `ยกเลิกนัด "${detail.company}" ?`, ปุ่มตกลง: "ยกเลิกนัด", อันตราย: true }))) return;
            editAppointment({ ...detail, status });
          }}
          // ลีด/ลูกค้าของนัดนี้ — เปิดรายการนั้นเลย ไม่ใช่แค่ไปหน้ารายการ (ตารางเทียบรอบ 1 · รอบ 2 ช่วง ง)
          leadNum={detail.leadId}
          customerId={ลีดทั้งหมด.find(l => l.numId === detail.leadId && (l.dealerCode ?? DEFAULT_DEALER_CODE) === currentDealerCal.code)?.customerId}
          onDelete={async () => {
            if (!(await ยืนยัน({ หัวข้อ: `ลบกิจกรรม "${detail.company}" ?`, ปุ่มตกลง: "ลบกิจกรรม", อันตราย: true }))) return;
            deleteAppointment(detail.id);
          }}
          router={router}
        />
      )}


      {/* Edit appointment modal */}
      {editAppt && <AddApptModal initial={editAppt} defaultDate={editAppt.date} onSave={editAppointment} onClose={() => setEditAppt(null)} />}

      {/* New appointment (ตัวสร้างเดียวกับแผงลีด — SalesContext.addAppointment) */}
      {สร้างนัด && <NewApptModal defaultDate={สร้างนัด.date} defaultTime={สร้างนัด.time} onClose={() => setสร้างนัด(null)}
        onSaved={a => { setสร้างนัด(null); selectDate(a.date); }} />}
    </div>
  );
}

// Appointment detail modal — read-only summary + related-record links
function ApptDetailModal({ a, onClose, onEdit, onDelete, onStatus, leadNum, customerId, router }: { a: AppointmentMock; onClose: () => void; onEdit: () => void; onDelete: () => void;
  onStatus: (s: AppointmentMock["status"]) => void; leadNum?: number; customerId?: number; router: ReturnType<typeof useRouter> }) {
  const ประเภทนัดกลาง = useOptionList("appointment_type");   // รายการกลาง (ใบ 0296)
  const m = bucketMeta(a);
  const statusLabel = ป้ายสถานะนัด(a.status);
  const rows: [ReactNode, string][] = [
    [<Building2 key="b" size={13} />, a.project],
    // ไม่มีข้อมูล = ขึ้น "—" ตรงนี้ (ชั้นแสดงผล) ไม่ใช่ไปเก็บขีดลงฐาน
    [<User key="u" size={13} />, a.contact || "—"],
    [<Phone key="p" size={13} />, a.phone || "—"],
    [<MapPin key="mp" size={13} />, a.province || "—"],
    [<Clock key="c" size={13} />, `${fmtISOToThai(a.date)} · ${a.time} น.`],
    [<User key="a" size={13} />, `ผู้รับผิดชอบ: ${a.assigned}`],
  ];
  return (
    <>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(45,45,45,.45)", zIndex: 200 }} />
      <div style={{ position: "fixed", inset: 0, zIndex: 210, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, pointerEvents: "none" }}>
        <ModalCard onClose={onClose} label="รายละเอียดนัดหมาย" className="card" style={{ width: "100%", maxWidth: 440, pointerEvents: "auto", overflow: "hidden", boxShadow: "0 24px 80px rgba(0,51,102,.24)" }}>
          <div style={{ background: PRIMARY, padding: "16px 20px", display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: "0.92rem", fontWeight: 800, color: "#fff" }}>{a.company}</div>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8, marginTop: 6 }}>
                <span style={{ fontSize: "0.65rem", fontWeight: 700, color: m.color, background: "#fff", borderRadius: 999, padding: "2px 10px" }}>{ประเภทนัดกลาง.ป้าย(a.type)}</span>
                <span style={{ fontSize: "0.65rem", color: "rgba(255,255,255,.8)" }}>{statusLabel}</span>
              </div>
            </div>
            <button onClick={onClose} style={{ background: "rgba(255,255,255,.15)", border: "none", borderRadius: 7, width: 28, height: 28, cursor: "pointer", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><X size={13} /></button>
          </div>
          <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 10 }}>
            {rows.map(([icon, val], i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: "0.8rem", color: "#2D2D2D" }}>
                <span style={{ color: MUTED, flexShrink: 0, display: "flex" }}>{icon}</span>
                <span style={{ minWidth: 0 }}>{val}</span>
              </div>
            ))}
            {/* สถานที่นัด (ช่อง "สถานที่" ของฟอร์มนัดใหม่ · 19 พ.ย. 69 เดิมบันทึกแล้วไม่มีที่แสดง) · ไม่มี = ไม่แสดงบรรทัด */}
            {a.location?.trim() && (
              <div data-appt-location style={{ display: "flex", alignItems: "center", gap: 10, fontSize: "0.8rem", color: "#2D2D2D" }}>
                <span style={{ color: MUTED, flexShrink: 0, display: "flex" }}><MapPin size={13} /></span>
                <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>สถานที่: {a.location.trim()}</span>
              </div>
            )}
            {a.note && (
              <div style={{ fontSize: "0.72rem", color: MUTED, background: "#f4f6f9", border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 12px", marginTop: 2 }}>{a.note}</div>
            )}
          </div>
          <div style={{ padding: "13px 20px", borderTop: `1px solid ${BORDER}`, display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between", background: "#fafafa", flexWrap: "wrap" }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {นัดยังเปิด(a.status) && (
                <>
                  <button onClick={() => onStatus("done")} className="btn btn-primary btn-md"><CalendarCheck size={13} /> ทำเสร็จแล้ว</button>
                  <button onClick={() => onStatus("cancelled")} className="btn btn-secondary btn-md" style={{ color: "#b45309" }}><X size={13} /> ยกเลิกนัด</button>
                </>
              )}
              <button onClick={onEdit} className="btn btn-secondary btn-md" style={{ color: PRIMARY }}>
                <Edit2 size={13} /> แก้ไข
              </button>
              <button onClick={onDelete} className="btn btn-md" style={{ background: "#fff", color: "#dc2626", border: "1px solid #fecaca" }}>
                <Trash2 size={13} /> ลบ
              </button>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              {customerId ? (
                <button onClick={() => { onClose(); router.push(`/customers?open=${customerId}`); }} className="btn btn-secondary btn-md" style={{ color: PRIMARY }}>
                  <Users size={13} /> ดูลูกค้า
                </button>
              ) : null}
              {leadNum ? (
                <button onClick={() => { onClose(); router.push(`/leads?open=${leadNum}`); }} className="btn btn-secondary btn-md" style={{ color: PRIMARY }}>
                  <GitBranch size={13} /> ดูลูกค้าเป้าหมาย
                </button>
              ) : null}
            </div>
          </div>
        </ModalCard>
      </div>
    </>
  );
}

// Add / Edit appointment modal — writes to local state only (mock.ts untouched)
function AddApptModal({ initial, defaultDate, onSave, onClose }: { initial?: AppointmentMock; defaultDate: string; onSave: (a: AppointmentMock) => void; onClose: () => void }) {
  const ประเภทนัดกลาง = useOptionList("appointment_type");   // รายการกลาง (ใบ 0296)
  const isEdit = !!initial;
  const { session } = useRole(); // ผู้รับผิดชอบเริ่มต้น = ผู้ใช้ที่ล็อกอิน
  const currentDealer = useCurrentDealer(); // สาขาที่ล็อกอิน (multi-tenant)
  const { leads: allLeads, newAppointmentId } = useSales();
  // เลือกได้เฉพาะลูกค้าเป้าหมายของดีลเลอร์ที่ล็อกอิน — ไม่ให้เห็นลูกค้าเป้าหมายของดีลเลอร์รายอื่นทั้งเครือ
  const leads = useMemo(
    () => allLeads.filter(l => (l.dealerCode ?? DEFAULT_DEALER_CODE) === currentDealer.code),
    [allLeads, currentDealer.code],
  );
  const [leadId, setLeadId] = useState<number | undefined>(initial?.leadId);
  const [company, setCompany] = useState(initial?.company ?? "");
  // ⚠️ ว่าง = ยังไม่มีข้อมูล ห้ามตั้งต้นเป็น "—" (แก้ 25 ส.ค. 69)
  //    ขีดเป็นวิธี "แสดงผล" ตอนไม่มีข้อมูล ไม่ใช่ตัวข้อมูล — เดิมนัดที่ไม่กรอกผู้ติดต่อ
  //    ถูกบันทึกลงฐานว่าผู้ติดต่อชื่อ "—" จริง ๆ แล้วค้นหา/รายงานก็เจอขีดเป็นชื่อคน
  const [contact, setContact] = useState(initial?.contact ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [date, setDate] = useState(initial?.date ?? defaultDate);
  const [time, setTime] = useState(initial?.time ?? "09:00");
  const [type, setType] = useState<ApptType | "">(initial?.type ?? "");  // ยังไม่เลือก = ว่าง (ห้ามยัด "นัดพบลูกค้า" ให้เอง)
  const [province, setProvince] = useState(initial?.province ?? "");
  // ส่งค่าปัจจุบันเข้าไปด้วย — นัดหมายเก่าที่จังหวัดอยู่นอกเขต จะได้ไม่ถูกล้างทิ้งตอนเปิดมาแก้
  const จังหวัดของฉัน = useMyProvinces(province);
  const [note, setNote] = useState(initial?.note ?? "");
  const savingRef = useRef(false); // กันกดปุ่มบันทึกซ้ำระหว่างรอเลขนัดจาก DB (H8 · guard แบบ synchronous)
  const [saving, setSaving] = useState(false); // ไว้ disable ปุ่มให้เห็น (visual)
  const บังคับ = useRequiredFields();
  // นัดเก่าที่ไม่ได้ผูกลีด (ก่อนบังคับผูก · ใบ 0274) แก้ได้โดยไม่ต้องผูก · นัดใหม่/นัดที่ผูกอยู่ ต้องมีลีด (คนรวมงานตัดสิน 4 พ.ย. 69)
  const ต้องผูกลีด = !initial || initial.leadId != null;
  const [err, setErr] = useState("");           // ช่องบังคับยังไม่ครบ — ต้องฟ้องให้เห็น ห้ามบันทึกเงียบ

  // เลือกลูกค้าเป้าหมาย → ผูก leadId แล้วเติมชื่อบริษัท/ผู้ติดต่อ/เบอร์/จังหวัดอัตโนมัติ
  // เลือกด้วย numId ไม่ใช่ชื่อบริษัท — ชื่อซ้ำกันได้ และแก้ชื่อทีหลังแล้วจะขาดจากกัน
  function pickLead(v: string) {
    if (!v) { setLeadId(undefined); return; }   // "ไม่ผูกลูกค้าเป้าหมาย" — พิมพ์ชื่อเอง
    const L = leads.find(l => l.numId === Number(v));
    if (!L) return;
    setLeadId(L.numId);
    setCompany(L.company);
    setContact(L.contact ?? ""); setPhone(L.phone ?? ""); setProvince(L.province || "");
  }

  async function save() {
    // กันกดซ้ำ (H8): ระหว่างรอเลขนัดจาก DB ปุ่มยังคลิกได้ · กด 2 ครั้ง = 2 นัด/เลขหาย 1
    // ref กันเข้าซ้ำแบบ synchronous ก่อน React re-render ทัน
    if (savingRef.current) return;
    // วันที่/เวลา มีค่าตั้งต้นให้ แต่ผู้ใช้ล้างทิ้งได้ — ปล่อยผ่านแล้วจะได้นัดหมายที่ไม่มีวันเวลา
    // (โผล่ในปฏิทินไม่ได้ ตามงานต่อไม่ได้) ดาว * บนป้ายกำกับต้องตรงกับที่ตรวจตรงนี้เสมอ
    // ช่องบังคับ (ตัวกลาง · บอสสั่ง 4 พ.ย. 69): ประเภท · วันที่ · เวลา · ลูกค้าเป้าหมาย (นัดใหม่/นัดที่ผูกอยู่แล้ว — นัดเก่าที่ไม่ได้ผูกแก้ได้)
    setErr("");
    if (!บังคับ.ตรวจ([
      { key: "type", label: "ประเภท", value: type, ข้อความ: "ต้องเลือกประเภทกิจกรรม" },
      ...(ต้องผูกลีด ? [{ key: "lead", label: "ลูกค้าเป้าหมาย", value: leadId != null ? "1" : "", ข้อความ: "ต้องเลือกลูกค้าเป้าหมาย" }] : []),
      { key: "date", label: "วันที่", value: date, ข้อความ: "ต้องกรอกวันที่" },
      { key: "time", label: "เวลา", value: time, ข้อความ: "ต้องกรอกเวลา" },
    ])) return;
    if (!type) return;   // ตรวจแล้วข้างบน — ให้ TS แคบชนิด
    savingRef.current = true; setSaving(true);
    try {
    const name = company.trim() || initial?.company || "กิจกรรมใหม่";
    // เลขนัดใหม่ออกจาก DB แบบ atomic (เหมือนเลขลูกค้า/เลขที่ใบเสนอราคา)
    // เดิมใช้ Date.now() ซึ่งได้เลข 13 หลักที่ไม่ใช่ "เลขนับของสาขา" และคนละแบบกับหน้าลูกค้าเป้าหมาย
    const freshId = initial ? initial.id : await newAppointmentId();
    onSave({
      // preserve all non-edited fields when editing (assigned/status/etc.)
      ...(initial ?? {
        id: freshId,
        buildingType: "—", area: 0,
        assigned: session.name, status: "upcoming",
      }),
      leadId,
      company: name,
      contact, phone,
      project: initial?.project ?? name,
      province: province.trim() || "—",
      date, time, type,
      note: note.trim(),
    });
    } finally { savingRef.current = false; setSaving(false); } // React 19 ไม่เตือน setState หลัง unmount
  }

  return (
    <>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(45,45,45,.45)", zIndex: 200 }} />
      <div style={{ position: "fixed", inset: 0, zIndex: 210, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, pointerEvents: "none" }}>
        <ModalCard onClose={onClose} label="เพิ่ม/แก้ไขนัดหมาย" className="card modal-fit-auto" style={{ width: "100%", maxWidth: 460, pointerEvents: "auto", overflow: "hidden", boxShadow: "0 24px 80px rgba(0,51,102,.24)" }}>
          <div style={{ background: PRIMARY, padding: "16px 20px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontWeight: 800, color: "#fff", fontSize: "0.92rem" }}>{isEdit ? "แก้ไขกิจกรรม" : "เพิ่มกิจกรรม"}</span>
            <button onClick={onClose} style={{ background: "rgba(255,255,255,.15)", border: "none", borderRadius: 7, width: 28, height: 28, cursor: "pointer", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}><X size={13} /></button>
          </div>
          <div style={{ padding: 20 }}>
            <div className="form-grid">
              <div className="form-section">กิจกรรม</div>
              <div>
                <FieldLabel htmlFor="ae-type" required>ประเภท</FieldLabel>
                <select id="ae-type" aria-label="ประเภท" value={type} onChange={e => { บังคับ.ล้าง("type"); setType(e.target.value as ApptType | ""); }} className="form-select" {...บังคับ.ผูก("type")}>
                  <option value="">— ยังไม่ระบุ —</option>
                  {ประเภทนัดกลาง.ตัวเลือกฟอร์ม(type).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                <FieldError>{บังคับ.ผิด.type}</FieldError>
              </div>
              <div>
                <FieldLabel htmlFor="ae-lead" required={ต้องผูกลีด}>ลูกค้าเป้าหมาย</FieldLabel>
                <select id="ae-lead" value={leadId ?? ""} onChange={e => { บังคับ.ล้าง("lead"); pickLead(e.target.value); }} className="form-select" {...บังคับ.ผูก("lead")}>
                  <option value="">— ไม่ผูกลูกค้าเป้าหมาย —</option>
                  {leads.map(l => <option key={l.numId} value={l.numId}>{l.company}{l.contact ? ` · ${l.contact}` : ""}</option>)}
                </select>
                <FieldError>{บังคับ.ผิด.lead}</FieldError>
              </div>

              <div className="form-section">วันเวลาและสถานที่</div>
              <div>
                <FieldLabel htmlFor="ae-date" required>วันที่</FieldLabel>
                <input id="ae-date" type="date" value={date} onChange={e => { บังคับ.ล้าง("date"); setDate(e.target.value); }} className="form-input" {...บังคับ.ผูก("date")} />
                <FieldError>{บังคับ.ผิด.date}</FieldError>
              </div>
              <div>
                <FieldLabel htmlFor="ae-time" required>เวลา</FieldLabel>
                <input id="ae-time" type="time" value={time} onChange={e => { บังคับ.ล้าง("time"); setTime(e.target.value); }} className="form-input" {...บังคับ.ผูก("time")} />
                <FieldError>{บังคับ.ผิด.time}</FieldError>
              </div>
              <div className="col-full">
                <label className="form-label">จังหวัด</label>
                {/* เลือกจากจังหวัดในเขตของสาขาเท่านั้น (บอสสั่ง 20 ส.ค. 69) — เดิมเป็นช่องพิมพ์อิสระ
                    พิมพ์จังหวัดนอกเขต/สะกดคนละแบบได้ แล้วตัวกรองจังหวัดก็จับไม่ตรง */}
                <select aria-label="จังหวัด" value={province} onChange={e => setProvince(e.target.value)} className="form-select">
                  <option value="">— ยังไม่ระบุ —</option>
                  {จังหวัดของฉัน.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>

              <div className="form-section">รายละเอียด</div>
              <div className="col-full">
                <label className="form-label">บันทึก</label>
                <input value={note} onChange={e => setNote(e.target.value)} placeholder="รายละเอียดกิจกรรม" className="form-input" />
              </div>
            </div>
          </div>
          <div style={{ padding: "13px 20px", borderTop: `1px solid ${BORDER}`, display: "flex", gap: 8, justifyContent: "flex-end", alignItems: "center", background: "#fafafa" }}>
            {err && <div style={{ marginRight: "auto", color: "#dc2626", fontSize: "0.74rem", fontWeight: 600 }}>{err}</div>}
            <button onClick={onClose} className="btn btn-secondary btn-md">ยกเลิก</button>
            <button onClick={save} disabled={saving} className="btn btn-primary btn-md" style={saving ? { opacity: .6, cursor: "not-allowed" } : undefined}>{isEdit ? <><Edit2 size={13} /> บันทึก</> : <><Plus size={13} /> เพิ่มกิจกรรม</>}</button>
          </div>
        </ModalCard>
      </div>
    </>
  );
}

// View switcher: Month / Week / Day (เดือน / สัปดาห์ / วัน)
function ViewSwitcher({ view, onChange }: { view: ViewMode; onChange: (v: ViewMode) => void }) {
  const items: { v: ViewMode; label: string }[] = [
    { v: "month", label: "เดือน" },
    { v: "week", label: "สัปดาห์" },
    { v: "day", label: "วัน" },
  ];
  return (
    <div style={{ display: "inline-flex", border: `1px solid ${BORDER}`, borderRadius: 10, overflow: "hidden", background: "#fff" }}>
      {items.map((it, i) => {
        const active = view === it.v;
        return (
          <button key={it.v} onClick={() => onChange(it.v)} data-view={it.v} aria-pressed={active}
            style={{
              padding: "7px 16px", fontSize: "0.8rem", fontWeight: 700, cursor: "pointer", border: "none",
              borderLeft: i === 0 ? "none" : `1px solid ${BORDER}`,
              background: active ? PRIMARY : "#fff", color: active ? "#fff" : "#2D2D2D", transition: "background .12s",
            }}
            onMouseEnter={e => { if (!active) (e.currentTarget as HTMLElement).style.background = "#f4f6f9"; }}
            onMouseLeave={e => { if (!active) (e.currentTarget as HTMLElement).style.background = "#fff"; }}>
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

// Compact appointment chip for the Week view columns
function WeekChip({ a, onOpen }: { a: AppointmentMock; onOpen?: () => void }) {
  const m = bucketMeta(a);
  return (
    <div onClick={e => { e.stopPropagation(); onOpen?.(); }} style={{
      borderLeft: `3px solid ${m.color}`, background: m.bg, borderRadius: 6,
      padding: "3px 6px", display: "flex", flexDirection: "column", gap: 1, cursor: "pointer",
    }}>
      <span style={{ fontSize: "0.65rem", fontWeight: 800, color: m.color }}>{a.time}</span>
      <span style={{ fontSize: "0.65rem", fontWeight: 600, color: "#2D2D2D", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.company}</span>
    </div>
  );
}

function ApptRow({ a, showDate, groupColor, onOpen }: { a: AppointmentMock; showDate?: boolean; groupColor?: string; onOpen?: () => void }) {
  const ประเภทนัดกลาง = useOptionList("appointment_type");   // รายการกลาง (ใบ 0296)
  const m = bucketMeta(a);
  const c = m.color;
  return (
    <div className="activity" onClick={onOpen} style={{ ...(groupColor ? { borderLeft: `3px solid ${groupColor}`, paddingLeft: 9 } : {}), cursor: onOpen ? "pointer" : undefined }}>
      <div className="activity-icon" style={{ background: m.bg, color: c }}>
        <CalendarDays size={15} />
      </div>
      <div className="activity-text">
        <div className="activity-title" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.company}</div>
        <div className="activity-meta" style={{ marginBottom: 3 }}>
          <span style={{ color: c, fontWeight: 700 }}>{ประเภทนัดกลาง.ป้าย(a.type)}</span>
        </div>
        <div className="activity-meta" style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><Clock size={10} /> {showDate ? `${parseInt(a.date.split("-")[2])}/${parseInt(a.date.split("-")[1])} · ` : ""}{a.time} น.</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><MapPin size={10} /> {a.province}</span>
        </div>
        {a.location?.trim() && <div className="activity-meta" data-appt-location style={{ marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={a.location.trim()}>สถานที่: {a.location.trim()}</div>}
      </div>
    </div>
  );
}

// ── ตารางช่องเวลา (มุมมองสัปดาห์/วัน · FLOW D7) ─────────────────────────────────────────────────────────────
//   แถว = ชั่วโมง 07:00–19:00 (นัดก่อน/หลังช่วงอยู่แถวแรก/แถวท้าย) · คอลัมน์ = วัน · ช่องว่างกด = ลงนัดวัน+เวลานั้น
const ชั่วโมง = Array.from({ length: 13 }, (_, i) => i + 7);
const แถวของนัด = (a: AppointmentMock) => Math.min(19, Math.max(7, parseInt(a.time, 10) || 9));
function ตารางช่องเวลา({ วัน, byDate, วันที่เลือก, onเลือกวัน, onเปิด, onลงนัด }: {
  วัน: string[]; byDate: Record<string, AppointmentMock[]>; วันที่เลือก: string;
  onเลือกวัน: (d: string) => void; onเปิด: (a: AppointmentMock) => void; onลงนัด: (date: string, time: string) => void;
}) {
  const cols = `52px repeat(${วัน.length}, minmax(0, 1fr))`;
  return (
    <div role="grid" aria-label="ช่องเวลานัดหมาย" style={{ display: "grid", gridTemplateColumns: cols, border: `1px solid ${BORDER}`, borderRadius: 10, overflow: "hidden" }}>
      <div style={{ background: "#f8fafc", borderBottom: `1px solid ${BORDER}` }} />
      {วัน.map(date => {
        const dt = parseYmd(date);
        return (
          <button key={date} type="button" onClick={() => onเลือกวัน(date)}
            style={{ border: "none", borderBottom: `1px solid ${BORDER}`, borderLeft: `1px solid ${BORDER}`, padding: "6px 2px", cursor: "pointer", fontFamily: "inherit",
              background: date === วันที่เลือก ? "#f4f8fc" : date === TODAY ? "#eef3f8" : "#f8fafc", textAlign: "center" }}>
            <span style={{ display: "block", fontSize: "0.65rem", fontWeight: 700, color: MUTED }}>{THAI_DAYS[dt.getDay()]}</span>
            <span style={{ display: "block", fontSize: "0.88rem", fontWeight: date === TODAY ? 800 : 700, color: date === TODAY ? PRIMARY : "#2D2D2D" }}>{dt.getDate()}</span>
          </button>
        );
      })}
      {ชั่วโมง.map(h => {
        const hh = `${String(h).padStart(2, "0")}:00`;
        return [
          <div key={`t${h}`} style={{ fontSize: "0.66rem", fontWeight: 700, color: MUTED, padding: "6px 6px 0", borderTop: `1px solid ${BORDER}`, textAlign: "right" }}>{hh}</div>,
          ...วัน.map(date => {
            const ใน = (byDate[date] ?? []).filter(a => แถวของนัด(a) === h).sort((x, y) => x.time.localeCompare(y.time));
            return (
              <div key={`${date}-${h}`} data-slot={`${date}T${hh}`} style={{ minHeight: 40, borderTop: `1px solid ${BORDER}`, borderLeft: `1px solid ${BORDER}`, padding: 3,
                display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
                {ใน.length > 0
                  ? ใน.map(a => <WeekChip key={a.id} a={a} onOpen={() => onเปิด(a)} />)
                  : <button type="button" aria-label={`บันทึกนัดหมาย ${parseYmd(date).getDate()} ${THAI_MONTHS[parseYmd(date).getMonth()]} เวลา ${hh}`} onClick={() => onลงนัด(date, hh)}
                      className="slot-empty" style={{ flex: 1, minHeight: 32, border: "none", background: "transparent", cursor: "pointer", borderRadius: 6, color: "transparent", fontFamily: "inherit" }}
                      onMouseEnter={e => { e.currentTarget.style.background = "#f4f8fc"; e.currentTarget.style.color = PRIMARY; }}
                      onMouseLeave={e => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = "transparent"; }}>
                      <Plus size={12} />
                    </button>}
              </div>
            );
          }),
        ];
      })}
    </div>
  );
}

// ── สร้างนัดจากปฏิทิน (FLOW D7 · บอสสั่ง 3 พ.ย. 69) ─────────────────────────────────────────────────────────────
//   ต้องเลือกลีดหรือลูกค้า (ค้นได้ · สาขาตัวเองเท่านั้น · ลีดที่ปิดแล้วไม่อยู่ในรายการ) — ฐานกันซ้ำ (ใบ 0274 appointments_link_guard)
//   ประเภท 6 แบบเดิม (บอสเลือก ก) · ตัวสร้างเดียวกับแผงลีด (SalesContext.addAppointment) → ประวัติลีด + ติ๊กงาน "นัดหมาย" (ฐานทำเอง ใบ 0248)
//   นัดของลูกค้า = ผูกลูกค้าอย่างเดียว ไม่ผูกลีดล่าสุดให้เอง
type ผูกกับ = { kind: "lead"; id: number } | { kind: "customer"; id: number };
function NewApptModal({ defaultDate, defaultTime, onClose, onSaved }: { defaultDate: string; defaultTime: string; onClose: () => void; onSaved: (a: AppointmentMock) => void }) {
  const ประเภทนัดกลาง = useOptionList("appointment_type");   // รายการกลาง (ใบ 0296)
  const { session } = useRole();
  const currentDealer = useCurrentDealer();
  const { leads: allLeads, customers: allCustomers, addAppointment, newAppointmentId } = useSales();
  const ลีด = useMemo(() => allLeads.filter(l => (l.dealerCode ?? DEFAULT_DEALER_CODE) === currentDealer.code && l.status !== "PAID" && l.status !== "CANCELLED"),
    [allLeads, currentDealer.code]);
  const ลูกค้า = useMemo(() => allCustomers.filter(c => (c.dealerCode ?? DEFAULT_DEALER_CODE) === currentDealer.code), [allCustomers, currentDealer.code]);
  const [ค้น, setค้น] = useState("");
  const [เลือก, setเลือก] = useState<ผูกกับ | null>(null);
  const [type, setType] = useState<ApptType | "">("");
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState(defaultTime);
  const [location, setLocation] = useState("");
  const [note, setNote] = useState("");
  const [assigned, setAssigned] = useState(session.name);
  const บังคับ = useRequiredFields();
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const ค = ค้น.trim().toLowerCase();
  const ตรง = (...xs: (string | undefined)[]) => !ค || xs.some(x => (x ?? "").toLowerCase().includes(ค));
  const ตัวเลือก = [
    ...ลีด.filter(l => ตรง(l.company, l.contact, l.phone)).slice(0, 30).map(l => ({ k: `lead-${l.numId}`, ผูก: { kind: "lead", id: l.numId } as ผูกกับ, ชื่อ: l.company || l.name || "—", รอง: `ลูกค้าเป้าหมาย${l.contact ? ` · ${l.contact}` : ""}` })),
    ...ลูกค้า.filter(c => ตรง(c.company, c.name, c.phone)).slice(0, 30).map(c => ({ k: `cus-${c.id}`, ผูก: { kind: "customer", id: c.id } as ผูกกับ, ชื่อ: c.company || c.name || "—", รอง: `ลูกค้า${c.name ? ` · ${c.name}` : ""}` })),
  ];
  const ลีดที่เลือก = เลือก?.kind === "lead" ? ลีด.find(l => l.numId === เลือก.id) : undefined;
  const ลูกค้าที่เลือก = เลือก?.kind === "customer" ? ลูกค้า.find(c => c.id === เลือก.id) : undefined;
  const ชื่อที่เลือก = ลีดที่เลือก ? (ลีดที่เลือก.company || ลีดที่เลือก.name) : ลูกค้าที่เลือก ? (ลูกค้าที่เลือก.company || ลูกค้าที่เลือก.name) : "";
  function เลือกราย(x: ผูกกับ) {
    setเลือก(x); setErr(""); บังคับ.ล้าง("pick");
    const l = x.kind === "lead" ? ลีด.find(v => v.numId === x.id) : undefined;
    if (l?.assigned) setAssigned(l.assigned);
  }
  async function save() {
    if (savingRef.current) return;
    // ช่องบังคับ (ตัวกลาง · บอสสั่ง 4 พ.ย. 69): ลีด/ลูกค้า · ประเภท · วันที่ · เวลา — ขาด = กรอบแดง + ข้อความใต้ช่อง + โฟกัสช่องแรก
    setErr("");
    if (!บังคับ.ตรวจ([
      { key: "pick", label: "ลูกค้าเป้าหมาย / ลูกค้า", value: เลือก ? "1" : "", ข้อความ: "ต้องเลือกลูกค้าเป้าหมายหรือลูกค้า" },
      { key: "type", label: "ประเภท", value: type, ข้อความ: "ต้องเลือกประเภทนัดหมาย" },
      { key: "date", label: "วันที่", value: date, ข้อความ: "ต้องกรอกวันที่" },
      { key: "time", label: "เวลา", value: time, ข้อความ: "ต้องกรอกเวลา" },
    ])) return;
    if (!type || !เลือก) return;   // ตรวจแล้วข้างบน — ให้ TS แคบชนิด
    savingRef.current = true; setSaving(true);
    try {
      const a: AppointmentMock = {
        id: await newAppointmentId(),
        ...(ลีดที่เลือก ? { leadId: ลีดที่เลือก.numId } : { customerId: ลูกค้าที่เลือก!.id }),
        company: ชื่อที่เลือก || "—",
        contact: ลีดที่เลือก?.contact ?? ลูกค้าที่เลือก?.name ?? "", phone: ลีดที่เลือก?.phone ?? ลูกค้าที่เลือก?.phone ?? "",
        province: ลีดที่เลือก?.province ?? ลูกค้าที่เลือก?.province ?? "",
        project: ประเภทนัดกลาง.ป้าย(type), buildingType: "", area: ลีดที่เลือก?.area ?? 0,
        location: location.trim(), date, time, type, assigned: assigned || session.name, status: "upcoming", note: note.trim(),
      };
      addAppointment(a);
      onSaved(a);
    } catch (e) { setErr(`บันทึกไม่สำเร็จ: ${(e as Error)?.message ?? e}`); }
    finally { savingRef.current = false; setSaving(false); }
  }
  return (
    <>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(45,45,45,.45)", zIndex: 200 }} />
      <div style={{ position: "fixed", inset: 0, zIndex: 210, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, pointerEvents: "none" }}>
        <ModalCard onClose={onClose} label="นัดหมายใหม่" className="card modal-fit-auto" style={{ width: "100%", maxWidth: 480, pointerEvents: "auto", overflow: "hidden", boxShadow: "0 24px 80px rgba(0,51,102,.24)" }}>
          <div style={{ background: PRIMARY, padding: "16px 20px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontWeight: 800, color: "#fff", fontSize: "0.92rem" }}>นัดหมายใหม่</span>
            <button onClick={onClose} aria-label="ปิด" style={{ background: "rgba(255,255,255,.15)", border: "none", borderRadius: 7, width: 28, height: 28, cursor: "pointer", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}><X size={13} /></button>
          </div>
          <div style={{ padding: 20, maxHeight: "70vh", overflowY: "auto" }}>
            <div className="form-grid">
              <div className="col-full">
                <FieldLabel htmlFor="na-search" required>ลูกค้าเป้าหมาย / ลูกค้า</FieldLabel>
                {เลือก ? (
                  <div data-picked={เลือก.kind} style={{ display: "flex", alignItems: "center", gap: 8, border: `1px solid ${BORDER}`, borderRadius: 9, padding: "8px 11px" }}>
                    <span style={{ flex: 1, fontSize: "0.82rem", fontWeight: 700 }}>{ชื่อที่เลือก}</span>
                    <span style={{ fontSize: "0.68rem", color: MUTED }}>{เลือก.kind === "lead" ? "ลูกค้าเป้าหมาย" : "ลูกค้า"}</span>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setเลือก(null)}>เลือกใหม่</button>
                  </div>
                ) : (
                  <>
                    <input id="na-search" className="form-input" value={ค้น} onChange={e => setค้น(e.target.value)} {...บังคับ.ผูก("pick")} placeholder="พิมพ์ชื่อบริษัท ผู้ติดต่อ หรือเบอร์โทร" autoComplete="off" />
                    <ul aria-label="ผลค้นหาลูกค้าเป้าหมายและลูกค้า" style={{ listStyle: "none", margin: "6px 0 0", padding: 0, maxHeight: 180, overflowY: "auto", border: `1px solid ${BORDER}`, borderRadius: 9 }}>
                      {ตัวเลือก.length === 0 && <li style={{ padding: "10px 12px", fontSize: "0.76rem", color: MUTED }}>ไม่พบ — ลูกค้าเป้าหมายที่ปิดแล้วไม่อยู่ในรายการ</li>}
                      {ตัวเลือก.map(o => (
                        <li key={o.k}>
                          <button type="button" onClick={() => เลือกราย(o.ผูก)} style={{ width: "100%", textAlign: "left", border: "none", borderBottom: `1px solid ${BORDER}`, background: "#fff", padding: "8px 12px", cursor: "pointer", fontFamily: "inherit" }}>
                            <span style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: "#2D2D2D" }}>{o.ชื่อ}</span>
                            <span style={{ display: "block", fontSize: "0.68rem", color: MUTED }}>{o.รอง}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <FieldError>{บังคับ.ผิด.pick}</FieldError>
              </div>
              <div>
                <FieldLabel htmlFor="na-type" required>ประเภท</FieldLabel>
                <select id="na-type" value={type} onChange={e => { บังคับ.ล้าง("type"); setType(e.target.value as ApptType | ""); }} className="form-select" {...บังคับ.ผูก("type")}>
                  <option value="">— ยังไม่ระบุ —</option>
                  {ประเภทนัดกลาง.ตัวเลือกฟอร์ม(type).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                <FieldError>{บังคับ.ผิด.type}</FieldError>
              </div>
              <div>
                <label className="form-label" htmlFor="na-assigned">ผู้รับผิดชอบ</label>
                <PersonPicker value={assigned} onChange={setAssigned} />
              </div>
              <div>
                <FieldLabel htmlFor="na-date" required>วันที่</FieldLabel>
                <input id="na-date" type="date" value={date} onChange={e => { บังคับ.ล้าง("date"); setDate(e.target.value); }} className="form-input" {...บังคับ.ผูก("date")} />
                <FieldError>{บังคับ.ผิด.date}</FieldError>
              </div>
              <div>
                <FieldLabel htmlFor="na-time" required>เวลา</FieldLabel>
                <input id="na-time" type="time" value={time} onChange={e => { บังคับ.ล้าง("time"); setTime(e.target.value); }} className="form-input" {...บังคับ.ผูก("time")} />
                <FieldError>{บังคับ.ผิด.time}</FieldError>
              </div>
              <div className="col-full">
                <label className="form-label" htmlFor="na-location">สถานที่</label>
                <input id="na-location" value={location} onChange={e => setLocation(e.target.value)} maxLength={200} className="form-input" />
              </div>
              <div className="col-full">
                <label className="form-label" htmlFor="na-note">บันทึก</label>
                <input id="na-note" value={note} onChange={e => setNote(e.target.value)} maxLength={500} className="form-input" />
              </div>
            </div>
          </div>
          <div style={{ padding: "13px 20px", borderTop: `1px solid ${BORDER}`, display: "flex", gap: 8, justifyContent: "flex-end", alignItems: "center", background: "#fafafa" }}>
            {err && <div role="alert" style={{ marginRight: "auto", color: "#dc2626", fontSize: "0.74rem", fontWeight: 600 }}>{err}</div>}
            <button onClick={onClose} className="btn btn-secondary btn-md">ยกเลิก</button>
            <button onClick={() => void save()} disabled={saving} className="btn btn-primary btn-md" style={saving ? { opacity: .6, cursor: "not-allowed" } : undefined}><Plus size={13} /> บันทึกนัดหมาย</button>
          </div>
        </ModalCard>
      </div>
    </>
  );
}
