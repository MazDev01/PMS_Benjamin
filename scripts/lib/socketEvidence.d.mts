// ชนิดข้อมูลของ socketEvidence.mjs (playwright.config.ts · ตัวรายงาน TypeScript tests/reporters/failure-evidence.ts)
export type SocketErrorRow = {
  เวลา: number; worker: string; pid: number; method: string; ปลายทาง: string; ทาง: string; รหัส: string | null; ข้อความ: string;
  ใช้ซ้ำ: boolean; ว่างมาms: number | null; ส่งถึงตัดms: number | null; พอร์ตเครื่อง: number | null;
  ก่อนหน้า: { method: string; ทาง: string; เริ่ม: number; เสร็จ: number; ห่างms: number | null } | null;
};
export const SOCKET_ERRORS_FILE: string;
export function isConnectionCut(e: unknown): boolean;
export function installSocketEvidence(โฟลเดอร์?: string, ตัวเลือก?: { worker?: string; เวลา?: () => number }): boolean;
export function socketErrorsBetween(โฟลเดอร์: string, worker: number | string, จาก: number, ถึง: number): SocketErrorRow[];
export function formatSocketEvidence(แถว: SocketErrorRow[]): string;
