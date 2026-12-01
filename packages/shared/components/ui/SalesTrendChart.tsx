"use client";

import { useMemo, type ReactNode } from "react";
import { LineTrendChart } from "@pms/shared/components/ui/Charts";
import { หัวกราฟรายเดือน } from "@pms/shared/components/ui/MonthRangeToggle";

// ── กราฟแนวโน้มยอดขายที่ "กำหนดช่วงเวลาได้" ในตัว (ปุ่ม inline) ──
// ใช้ซ้ำได้ทุกหน้าที่มีกราฟแนวโน้ม (dashboard / reports / hq dashboard)
// monthly: ข้อมูลรายเดือนหน่วย "ล้านบาท" เรียงตามปฏิทิน (index 0 = ม.ค.)
//
// เคยมีโหมด "รายวัน" (ปั้นยอดรายวันจากยอดรายเดือนด้วยคลื่นไซน์) ค้างอยู่ในไฟล์นี้ทั้งชุด
// แต่ไม่เคยถูกเรียกใช้เลย — และเป็นตัวเลขที่ปั้นขึ้นเอง ไม่ใช่ยอดขายจริงรายวัน จึงเอาออกทั้งหมด

// ⚠️ เคยมีปุ่ม 3/6/12 เดือนบนกราฟใบนี้ — ตัดทิ้งแล้ว (บอสทัก 25 ส.ค. 69)
//    มันเป็นตัวคุมช่วงเวลาตัวที่สองบนหน้าเดียวกัน แล้วขัดกับแถบกรองด้านบน:
//    เลือก "ปีนี้" (8 เดือน) แต่ปุ่มค้างที่ 6 เดือน → กราฟโชว์ 6 เดือน ไม่ตรงกับช่วงที่เลือก
//    และผู้ใช้ก็งงว่าตกลงอันไหนคุมอยู่ · ตอนนี้เหลือตัวคุมเดียวคือแถบกรองด้านบน

// ⚠️ 11 พ.ย. 69 บอสสั่งกลับ: กราฟรายเดือนทุกใบมีปุ่มของตัวเอง 3 เดือน · 6 เดือน · 9 เดือน · 1 ปี และ "เลิกเดินตามช่วงเวลาของหน้า"
//    (ทับคำตัดสิน 25 ส.ค. 69 ข้างบน) → ผู้เรียกส่งปุ่มมาทาง prop "ปุ่ม" แล้วส่งข้อมูลเฉพาะเดือนที่ปุ่มเลือก

export type MonthlyPoint = { month: string; value: number };

export function SalesTrendChart({
  title,
  desc,
  monthly,
  prevRatio = 0.86,
  height,
  granularity = "month",
  ปุ่ม,
}: {
  title: string;
  desc?: string;
  monthly: MonthlyPoint[];
  prevRatio?: number;
  height?: number;
  /** "month" = จุดละเดือน (มีปุ่ม 3/6/12 เดือนให้เลือก)
   *  "day"   = จุดละวัน — ใช้เมื่อผู้ใช้เลือกช่วงเวลาสั้น ๆ จากแถบกรองด้านบน
   *            โหมดนี้ซ่อนปุ่ม 3/6/12 เดือน เพราะช่วงถูกกำหนดจากแถบกรองแล้ว
   *            (ปุ่มเดือนกับตัวกรองวันจะขัดกันเอง ผู้ใช้ไม่รู้ว่าอันไหนคุมอยู่) */
  granularity?: "month" | "day" | "hour";
  /** ปุ่มช่วงเดือนของกราฟ (MonthRangeToggle) — วางมุมขวาบน */
  ปุ่ม?: ReactNode;
}) {
  const เป็นรายชั่วโมง = granularity === "hour";
  const เป็นรายวัน = granularity === "day" || เป็นรายชั่วโมง;
  const รายเดือน = Boolean(ปุ่ม) || granularity === "month";

  const data = useMemo(() => {
    // ⚠️ ใช้ "ทุกจุดที่ส่งมา" เสมอ ไม่ว่าจะรายชั่วโมง/รายวัน/รายเดือน (บอสทัก 25 ส.ค. 69)
    //    ช่วงถูกตัดมาจากแถบกรองด้านบนแล้ว — ถ้ามาหั่นซ้ำด้วยปุ่ม 3/6/12 เดือน
    //    เลือก "ปีนี้" (8 เดือน) จะเห็นแค่ 6 เดือน แล้วเลขบนหัวการ์ดกับแกนล่างไม่ตรงกัน
    // ⚠️ เก็บค่าเต็มความละเอียดไว้ ปัดเฉพาะตอนแสดงผล (ยอดรวมบนหัวการ์ดคิดจากค่าพวกนี้)
    //    ปัดทีละจุดก่อนบวก = ยอดรวมเพี้ยนจากความจริง (ผลตรวจภายนอก HQ-07)
    return monthly.map(d => ({ month: d.month, value: d.value, prevValue: d.value * prevRatio }));
  }, [monthly, prevRatio]);

  // ⚠️ ต้องบอกตามจำนวนเดือนที่มีข้อมูลจริง (แก้ 10 ส.ค. 69)
  //   เดิมกด "12 เดือน" แล้วคำบรรยายเขียน "12 เดือนที่ผ่านมา" เสมอ
  //   แต่ถ้าผู้เรียกส่งข้อมูลมาแค่ 8 เดือน slice(-12) ก็ได้ 8 เดือน → คำบรรยายไม่ตรงกับกราฟ
  //   ผู้บริหารอ่านแล้วเข้าใจว่าย้อนหลังครบปี ทั้งที่เห็นแค่ 8 เดือน
  // คำบรรยายบอกตามจุดที่วาดจริงเสมอ — ช่วงมาจากแถบกรองด้านบนทางเดียวแล้ว
  const rangeDesc = เป็นรายชั่วโมง
    ? "24 ชั่วโมงของวันที่เลือก (รายชั่วโมง)"
    : เป็นรายวัน
    ? `${data.length} วันในช่วงที่เลือก (รายวัน)`
    : `${data.length} เดือนในช่วงที่เลือก (รายเดือน)`;

  // ตัวเลขรวม + การเติบโต (จุดแรก → จุดสุดท้ายของช่วงที่เลือก) — สไตล์การ์ดสถิติ
  const total = data.reduce((s, d) => s + d.value, 0);
  // ⚠️ เดือนตั้งต้นเป็น 0 = คิดเป็นเปอร์เซ็นต์ไม่ได้ ต้องขึ้น "—" (แก้ 10 ส.ค. 69)
  //   เดิมคืน 0 แล้วไปแสดงเป็น "▲ 0%" ลูกศรเขียวขึ้น ทั้งที่ความจริงคือ "เทียบไม่ได้"
  //   เจอจริงตอนยอดขึ้นจาก ฿0 เป็น ฿10.2M แต่การ์ดยังขึ้น "▲ 0%" เหมือนไม่มีอะไรเปลี่ยน
  const growth = data.length >= 2 && data[0].value
    ? Math.round(((data[data.length - 1].value - data[0].value) / data[0].value) * 100)
    : null;


  return (
    <div style={{ width: "100%" }}>
      {/* กราฟรายเดือน → หัวกราฟตัวกลาง: ชื่อ (· ปุ่มชิดขวาใต้ชื่อ เฉพาะหน้าที่ไม่มีตัวกรองช่วงด้านบน · บอสสั่ง 13 พ.ย. 69) */}
      {รายเดือน && <หัวกราฟรายเดือน className="" ชื่อ={title} ปุ่ม={ปุ่ม} สไตล์ชื่อ={{ fontWeight: 800, fontSize: "1rem", color: "var(--text, #2D2D2D)" }} />}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
        <div>
          {!รายเดือน && <div style={{ fontWeight: 800, fontSize: "1rem", color: "var(--text, #2D2D2D)" }}>{title}</div>}
          {/* ตัวเลขเด่น + trend (เหมือนการ์ดสถิติ) */}
          {/* ยอดรวมทั้งช่วง กับ % คนละเรื่อง — แยกบรรทัดและบอกชัดว่าแต่ละตัวคืออะไร (รอบที่ 1 ข้อ 11 · 30 พ.ย. 69)
                เดิม "฿371.3M ▲ 1783% พ.ย. 69 เทียบ ธ.ค. 68" แถวเดียว = ยอด 12 เดือนคู่กับ % ของเดือนสุดท้ายเทียบเดือนแรก
                สูตรเดิมทั้งคู่ (FLOW ไม่ได้กำหนดฐานเทียบ) · บรรทัด % ใส่ยอดของสองเดือนที่เทียบให้เห็นที่มา */}
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, margin: "4px 0 2px" }}>
            <span data-trend-total style={{ fontSize: "1.5rem", fontWeight: 800, color: "#003366", lineHeight: 1 }}>฿{(total).toFixed(1)}M</span>
            <span data-trend-total-label style={{ fontSize: "0.7rem", color: "#6b7280", fontWeight: 600 }}>
              รวม {data.length} {เป็นรายวัน ? "วัน" : "เดือน"}
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 2, fontSize: "0.72rem", fontWeight: 800,
              color: growth === null ? "#8a94a3" : growth >= 0 ? "#059669" : "#dc2626" }}
              title={growth === null ? "ช่วงตั้งต้นยังไม่มียอด จึงคิดเป็น % ไม่ได้" : undefined}>
              {/* ขีดเปล่า ๆ ผู้ใช้แยกไม่ออกว่า "ไม่มีข้อมูล" หรือ "จอเพี้ยน" — เขียนเป็นคำไปเลย (บอสสั่ง 26 ส.ค. 69) */}
              {growth === null ? "เทียบไม่ได้" : <>{growth >= 0 ? "▲" : "▼"} {Math.abs(growth)}%</>}
            </span>
            {growth !== null && (
              <span data-growth-basis style={{ fontSize: "0.7rem", color: "#6b7280", fontWeight: 600 }}>
                {data[data.length - 1].month} ฿{data[data.length - 1].value.toFixed(1)}M เทียบ {data[0].month} ฿{data[0].value.toFixed(1)}M
              </span>
            )}
          </div>
          {/* คำอธิบายใต้หัวข้อกราฟถูกเอาออกทั้งระบบ (บอสสั่ง 27 ส.ค. 69) — เหลือเฉพาะหัวข้อกับตัวเลข */}
        </div>
      </div>

      <LineTrendChart key={`${granularity}-${data.length}`} data={data} height={height} />

    </div>
  );
}
