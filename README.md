# Teacher Timetable 2.0.1

โปรแกรม Windows x64 สำหรับจัดตารางสอนแบบออฟไลน์ ใช้ Tauri 2 และ WebView2

- `src-tauri/src` เป็นตัวโปรแกรม Rust จัดการหน้าต่าง ไฟล์ SQLite การย้ายข้อมูล สำรองข้อมูล และควบคุมโปรเซสจัดตาราง
- `src/app` และ `src/components` เป็น UI React ที่ Next.js สร้างเป็นไฟล์ static ฝังในโปรแกรม
- `src/desktop` เป็น TypeScript สำหรับกฎตารางเรียน ตรวจคาบชน Drizzle/SQL.js และส่งออกเอกสาร Rust ตรวจฐานข้อมูลก่อนเขียนแทนไฟล์เดิม
- `solver/scheduler.py` ใช้ Python OR-Tools ที่รวมเป็นโปรแกรมย่อยด้วย PyInstaller เครื่องผู้ใช้ไม่ต้องติดตั้ง Python หรือ Node.js

## เริ่มพัฒนา

ใช้ Windows, WebView2, Node.js 22, Rust stable (MSVC พร้อม Visual Studio C++ Build Tools และ Windows SDK) และ Python 3.12 หากมี Rust GNU กับ MinGW ใน `.toolchain` สคริปต์จะเลือกใช้ชุดนั้น

```powershell
npm ci
python -m venv .venv-solver
.venv-solver\Scripts\python.exe -m pip install ortools==9.15.6755 pyinstaller==6.22.3
npm run build:solver
npm run dev
```

- `npm test` สร้าง UI ทดสอบ Rust และเปิดแอปแบบซ่อนหน้าต่างด้วยฐานข้อมูลชั่วคราว
- `npm run build` หรือ `npm run dist:dir` สร้าง `release/win-unpacked/Teacher Timetable.exe` ให้ย้ายทั้งโฟลเดอร์พร้อม solver และ DLL ที่อยู่ข้างไฟล์โปรแกรม
- `npm run dist` สร้างตัวติดตั้ง NSIS ที่ `src-tauri/target/release/bundle/nsis`
- การพิมพ์หน้าปัจจุบันเป็น PDF ให้เลือก Microsoft Print to PDF ในหน้าต่างพิมพ์ การส่งออก PDF รวมสร้างไฟล์โดยตรง

## ย้ายจากรุ่น 1.x

ปิดรุ่นเดิมก่อนเปิดรุ่นใหม่ เมื่อยังไม่มีฐานข้อมูลปลายทาง โปรแกรมจะเลือกไฟล์ data/teacher-timetable.db ที่แก้ไขล่าสุดจาก Teacher Timetable หรือ teacher-timetable ใน %APPDATA% ตรวจสอบและคัดลอกไปยัง %APPDATA%/th.school.teacher-timetable โดยเก็บสำเนาก่อนย้ายไว้ใน backups/migration-original.db และคงไฟล์ต้นฉบับไว้ ข้อมูลที่เพิ่มหลังย้ายในแต่ละรุ่นจะแยกกัน ประวัติสำรองเก่าและค่าที่เคยอยู่ภายนอก SQLite ไม่ได้ย้ายอัตโนมัติ

## เผยแพร่

ตั้ง GitHub Actions variable `TIMETABLE_PUBLIC_KEY` และ secrets `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` สำหรับ Tauri updater ให้ตรงกัน ห้ามเก็บ private key ใน Git คีย์สาธารณะใน src-tauri/tauri.conf.json ต้องตรงกับคีย์ที่ใช้ลงนาม รุ่น 1.x และ 2.0.0 ต้องติดตั้ง 2.0.1 ด้วยตนเองหนึ่งครั้งก่อนใช้งานระบบอัปเดตนี้ การสร้าง tag vX.Y.Z ที่ตรงกับเวอร์ชันจะทดสอบและเผยแพร่ตัวติดตั้งพร้อม latest.json ผ่าน workflow ส่วน workflow_dispatch ใช้สร้าง artifact ทดสอบ
