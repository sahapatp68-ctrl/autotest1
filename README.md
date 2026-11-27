# Smart Inventory & Reorder Point Alert System (Automotive Spare Parts)

ระบบจัดการคลังสินค้าและแจ้งเตือนจุดสั่งซื้อซ้ำอัจฉริยะ (ROP) สำหรับธุรกิจค้าส่งและค้าปลีกอะไหล่ยานยนต์ พัฒนาด้วย **Node.js + Express + MySQL + Argon2id + JWT RBAC** และหน้าเว็บสไตล์ **Argon Dashboard UI**

## โครงสร้างโฟลเดอร์ (VS Code Workspace)

```text
autotest1/
├── database/
│   └── schema.sql                # MySQL Schema (users, parts, stock_transactions) + ตัวอย่างอะไหล่
├── backend/
│   ├── .env.example              # ตัวอย่างค่าเชื่อมต่อ MySQL และ JWT Secret
│   ├── package.json
│   ├── src/
│   │   ├── server.js             # Entry point รัน Express Server
│   │   ├── app.js                # ตั้งค่า Express, Routes และ Static Frontend
│   │   ├── config/db.js          # MySQL Connection Pool (mysql2/promise)
│   │   ├── middleware/
│   │   │   ├── auth.js           # JWT Verify & RBAC (admin / inventory / sales)
│   │   │   └── errorHandler.js
│   │   ├── utils/
│   │   │   ├── password.js       # Argon2id Hash & Verify
│   │   │   └── rop.js            # คำนวณ ROP และซ่อน cost_price ตามสิทธิ์
│   │   ├── routes/
│   │   │   ├── auth.routes.js
│   │   │   ├── parts.routes.js
│   │   │   ├── transactions.routes.js  # DB Transaction (BEGIN/COMMIT/ROLLBACK)
│   │   │   ├── reports.routes.js       # Dashboard KPI & Fast/Slow Moving
│   │   │   └── users.routes.js
│   │   └── scripts/seed.js       # สร้างบัญชี Argon2id และข้อมูลทดสอบ 30 วัน
│   └── tests/core.test.js        # Unit Tests (ROP, Argon2id, RBAC)
└── frontend/
    ├── login.html                # หน้า Login (Argon Style)
    ├── index.html                # หน้า Dashboard, POS, Inventory, Reports, Users
    ├── css/argon-style.css
    └── js/
        ├── api.js
        ├── auth.js
        └── app.js
```

## วิธีติดตั้งและรันใน Terminal ของ VS Code

### 1. สร้างฐานข้อมูล MySQL
เปิด MySQL Terminal / Workbench หรือรันใน VS Code Terminal:
```bash
mysql -u root -p < database/schema.sql
```

### 2. ติดตั้ง Dependencies และตั้งค่า `.env`
```bash
cd backend
npm install
copy .env.example .env
```
> จากนั้นแก้ไขไฟล์ `backend/.env` ให้ตรงกับ `DB_USER`, `DB_PASSWORD`, และตั้งค่า `JWT_SECRET`

### 3. Seed บัญชีผู้ใช้งาน (Argon2id) และข้อมูลยอดขายตัวอย่าง
```bash
npm run seed
```

### 4. รันระบบ (Development / Production)
```bash
npm run dev
```
เปิดเบราว์เซอร์ไปที่: **http://localhost:4000/login.html**

## บัญชีทดสอบเริ่มต้น (หลังจากรัน `npm run seed`)

| Role | Username | Password | สิทธิ์การใช้งาน |
| :--- | :--- | :--- | :--- |
| `admin` | `admin` | `admin1234` | จัดการสินค้า/ราคาทุน, ตั้งค่า Lead Time/Safety Stock, ดูรายงาน Fast/Slow Moving, จัดการผู้ใช้ |
| `inventory` | `inventory` | `inv1234` | รับของเข้าสต็อก, อัปเดต Lead Time จริง, ดูแจ้งเตือนจุดสั่งซื้อซ้ำ (ROP) |
| `sales` | `sales` | `sales1234` | ค้นหาอะไหล่/ชั้นวาง, ตัดสต็อกขายหน้าร้าน Real-time (**ซ่อน `cost_price` ทั้ง API และ UI**) |

## สูตรคำนวณ Reorder Point (ROP)
```js
ROP = Math.ceil((avgDailyDemand * leadTime) + safetyStock)
```
ระบบจะแจ้งเตือนและไฮไลต์แถวสีแดงทันทีเมื่อ `stock_qty <= rop`
