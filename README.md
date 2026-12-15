# Teacher Timetable — โปรแกรมจัดตารางเรียนและตารางสอนสำหรับครู (Windows Desktop Application)

โปรแกรมจัดตารางเรียนและตารางสอนสำหรับครูและฝ่ายวิชาการ ในรูปแบบ **Windows Desktop Application (.exe)** ทำงานแบบ **Offline 100%** ด้วยฐานข้อมูล SQLite ภายในเครื่อง รองรับการติดตั้งผ่านไฟล์ `Setup.exe` บน Windows 10 และ Windows 11 พร้อมระบบอัปเดตออนไลน์อัตโนมัติผ่าน GitHub Releases (`electron-updater`)

---

## 1. เทคโนโลยีที่ใช้ (Technology Stack)

- **Desktop Runtime:** Electron 34
- **Frontend UI:** Next.js 15 (Static Export), React 19, TypeScript, Tailwind CSS, shadcn/ui, Lucide React
- **Offline Database:** SQLite (`sql.js` WebAssembly SQLite 3) + Drizzle ORM
- **Validation:** Zod
- **Export:** ExcelJS (`.xlsx`) และ Electron Native Print-to-PDF (`.pdf`)
- **Installer & Auto Update:** Electron Builder (NSIS x64 `Setup.exe`) และ `electron-updater` (GitHub Releases)

---

## 2. โมดูลทั้งหมดในโปรแกรม (13 Modules)

1. **Dashboard** — ภาพรวมจำนวนครู รายวิชา ห้องเรียน คาบสอน สรุปภาระงานสอน และเมนูลัด
2. **ตารางสอน (Timetable Grid)**
   - แสดงผลตามโครงสร้างมาตรฐาน: **วันอยู่คอลัมน์ซ้ายสุด**, **คาบเรียนอยู่ด้านบน**, **เวลาอยู่ใต้ชื่อคาบ**, **รายวิชาอยู่ในช่องตัดกัน**
   - รองรับมุมมองตามห้องเรียน ตามครูผู้สอน และดูทั้งหมด
   - รองรับการเพิ่ม ลบ แก้ไข และ **ลากวาง (Drag & Drop)** เพื่อย้ายหรือสลับคาบเรียน พร้อมระบบตรวจสอบคาบชน (Conflict Detection)
3. **จัดการครู** — เพิ่ม/แก้ไข/ลบข้อมูลครู รหัสครู กลุ่มสาระฯ คาบสอนสูงสุด/สัปดาห์ และสีประจำตัว
4. **จัดการรายวิชา** — เพิ่ม/แก้ไข/ลบรายวิชา รหัสวิชา ชื่อย่อ หน่วยกิต คาบ/สัปดาห์ และสีแสดงผล
5. **จัดการห้องเรียน** — เพิ่ม/แก้ไข/ลบห้องเรียน ระดับชั้น อาคาร ความจุ และครูประจำชั้น
6. **จัดการเวลาเรียน** — กำหนดคาบเรียน ช่วงเวลา และช่วงเวลาพัก (เช่น พักกลางวัน)
7. **จัดการปีการศึกษา** — สร้างปีการศึกษาและภาคเรียน พร้อมสลับภาคเรียนปัจจุบัน
8. **รายงานภาระงานสอน** — ตารางสรุปคาบสอนรายวัน/รายสัปดาห์เทียบกับเกณฑ์สูงสุด พร้อมแจ้งเตือนครูที่สอนเกินเกณฑ์
9. **พิมพ์ PDF** — พิมพ์ตารางสอนและรายงาน หรือบันทึกเป็นไฟล์ PDF แนวนอน A4
10. **ส่งออก Excel** — สร้างไฟล์ `.xlsx` จัดรูปแบบสวยงาม พร้อมชีตตารางสอนและชีตรายงานภาระงานสอน
11. **สำรองและกู้คืนข้อมูล** — สำรองฐานข้อมูล `.db` ภายในเครื่องหรือส่งออกไปยัง USB/ไดรฟ์อื่น และกู้คืนพร้อมตรวจสอบความถูกต้องของไฟล์
12. **ตั้งค่าโปรแกรม** — ชื่อสถานศึกษา ที่อยู่ ผู้อำนวยการ วันเรียนในสัปดาห์ และการตั้งค่า GitHub Releases
13. **ตรวจสอบเวอร์ชัน (Online Auto Update)** — ตรวจสอบอัปเดต แสดง Release Notes, Progress Bar, ปุ่ม Install and Restart และทำงานได้ตามปกติเมื่อไม่มีอินเทอร์เน็ต

---

## 3. โครงสร้างโปรเจกต์ (Project Structure)

```text
├── build/
│   ├── icon.ico                     # ไอคอนโปรแกรม Windows (256x256)
│   └── icon.png
├── electron/
│   ├── main.ts                      # Electron Main Process (Offline app:// protocol, IPC, Print/PDF)
│   ├── preload.ts                   # Secure Preload Script (contextBridge whitelisted API)
│   ├── db/
│   │   ├── schema.ts                # Drizzle ORM SQLite Schema (8 Tables)
│   │   └── database.ts              # SQLite init, atomic disk persistence, backup & restore
│   └── services/
│       ├── timetableService.ts      # Business logic, Zod validation, conflict detection, workload
│       ├── excelService.ts          # ExcelJS workbook generator
│       └── updaterService.ts        # electron-updater (GitHub Releases + pre-update DB backup)
├── scripts/
│   ├── generate-icon.mjs            # สคริปต์สร้างไอคอนโปรแกรม
│   └── verify-app.mjs               # สคริปต์ทดสอบอัตโนมัติ (CRUD, Persistence, Backup/Restore, Excel)
├── src/
│   ├── app/
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx                 # Main Desktop Shell & Navigation
│   ├── components/
│   │   ├── ui/                      # shadcn/ui components
│   │   └── modules/                 # Application Modules ทั้งหมด
│   ├── lib/
│   │   ├── api.ts                   # Renderer IPC client wrapper
│   │   └── utils.ts
│   └── types/
│       └── timetable.ts             # TypeScript Interfaces & ElectronAPI types
├── drizzle.config.ts
├── electron-builder.yml             # การตั้งค่า NSIS Setup.exe (x64)
├── next.config.ts                   # Next.js Static Export (output: 'export')
└── package.json
```

---

## 4. ฐานข้อมูลออฟไลน์ (Offline SQLite Database)

ฐานข้อมูลถูกจัดเก็บแยกจากโฟลเดอร์ติดตั้งโปรแกรมใน Electron `userData` directory:

- **Windows Path:** `%APPDATA%\teacher-timetable\data\teacher-timetable.db`
- **Backup Path:** `%APPDATA%\teacher-timetable\backups\`

ข้อมูลจะไม่สูญหายเมื่อปิดโปรแกรม รีสตาร์ตเครื่อง ถอนการติดตั้ง หรืออัปเดตเวอร์ชันใหม่ (`deleteAppDataOnUninstall: false`)

### ตารางฐานข้อมูล (8 Tables ใน `electron/db/schema.ts`)
1. `teachers` — ข้อมูลครูผู้สอน
2. `subjects` — ข้อมูลรายวิชา
3. `classrooms` — ข้อมูลห้องเรียน
4. `time_slots` — คาบเรียนและเวลาเรียน
5. `academic_years` — ปีการศึกษา
6. `semesters` — ภาคเรียน
7. `timetable_entries` — ข้อมูลตารางสอน
8. `settings` — การตั้งค่าโปรแกรมและข้อมูลโรงเรียน

---

## 5. ความปลอดภัย (Security)

- `contextIsolation: true`
- `nodeIntegration: false`
- `sandbox: true`
- ใช้ `preload.ts` และ `contextBridge.exposeInMainWorld('electronAPI', ...)` โดยจำกัดเฉพาะ IPC Channel ที่จำเป็นเท่านั้น
- ไม่เปิดเผยฐานข้อมูล SQLite หรือ File System โดยตรงให้ Renderer Process
- ตรวจสอบความถูกต้องของข้อมูลทุกคำขอก่อนบันทึกด้วย **Zod**
- ตรวจสอบความสมบูรณ์ของไฟล์อัปเดต (SHA-512 Verification) โดย `electron-updater` และสำรองฐานข้อมูลอัตโนมัติ (`pre-update`) ก่อนติดตั้งอัปเดต

---

## 6. วิธีติดตั้งและใช้งาน (สำหรับผู้ใช้ทั่วไป)

1. ดับเบิลคลิกไฟล์ `release/Setup.exe`
2. ทำตามขั้นตอนของตัวติดตั้ง (สามารถเลือกโฟลเดอร์ติดตั้งได้)
3. หลังติดตั้งเสร็จ จะมีทางลัด **Teacher Timetable** บน **Desktop** และ **Start Menu**
4. เปิดใช้งานได้ทันทีโดยไม่ต้องเปิด Browser และไม่ต้องเชื่อมต่ออินเทอร์เน็ต
5. สามารถถอนการติดตั้งได้ผ่าน **Settings > Apps > Installed apps > Teacher Timetable** (ฐานข้อมูลผู้ใช้จะยังคงถูกเก็บไว้อย่างปลอดภัย)

---

## 7. คำสั่งสำหรับนักพัฒนาและ Build โปรแกรม

```bash
# 1. ติดตั้ง Dependencies
npm install

# 2. รันโหมดพัฒนา (Next.js + Electron)
npm run dev

# 3. ตรวจสอบ TypeScript และ Build โปรแกรม (Next.js Static Export + Electron)
npm run build

# 4. สร้างไฟล์ติดตั้ง Windows Installer (release/Setup.exe)
npm run dist

# 5. รันสคริปต์ทดสอบฐานข้อมูล, Persistence, Backup/Restore และ Excel Export
node scripts/verify-app.mjs
```

---

## 8. การตั้งค่าระบบอัปเดตออนไลน์ (GitHub Releases)

1. แก้ไข `owner` และ `repo` ในไฟล์ `electron-builder.yml` (และในหน้า **ตั้งค่าโปรแกรม**) ให้ตรงกับ GitHub Repository ของโรงเรียน
2. ปรับหมายเลข `version` ใน `package.json` (เช่น จาก `1.0.0` เป็น `1.0.1`)
3. รัน `npm run dist` แล้วอัปโหลดไฟล์ `release/Setup.exe`, `release/Setup.exe.blockmap` และ `release/latest.yml` ขึ้น GitHub Releases
4. เมื่อผู้ใช้เปิดโปรแกรมขณะมีอินเทอร์เน็ต ระบบจะแจ้งเตือนเวอร์ชันใหม่ แสดงรายละเอียดการอัปเดต ดาวน์โหลดพร้อม Progress Bar สำรองฐานข้อมูล SQLite อัตโนมัติ และให้กด **Install and Restart**
5. หากไม่มีอินเทอร์เน็ต โปรแกรมจะแจ้งว่าไม่สามารถตรวจสอบอัปเดตได้โดยไม่ค้าง และใช้งานทุกฟังก์ชันหลักได้ตามปกติ
