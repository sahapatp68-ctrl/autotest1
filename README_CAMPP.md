# คู่มือติดตั้งและรันบน CAMPP (PHP 8.5.1 + MySQL 8.4.0 Port 3307 + Caddy / PHP-FPM)

เวอร์ชันนี้ออกแบบให้ทำงานบน **CAMPP** ได้ทันทีโดยไม่ต้องติดตั้ง Composer เพิ่มเติม (Pure PHP 8.5 PDO + Argon2id + HS256 JWT + Argon Dashboard Navy UI)

## โครงสร้างไฟล์สำหรับ CAMPP

```text
autotest1/
├── database/
│   ├── schema.sql               # 1) Import ก่อน: สร้างฐานข้อมูล smart_autoparts_db และตาราง users, parts, stock_transactions
│   └── seed.sql                 # 2) Import ตาม: บัญชี Argon2id 3 บทบาท + อะไหล่ 12 รายการ + ยอดขายย้อนหลัง 30 วัน
└── php-campp/                   # คัดลอกโฟลเดอร์นี้ไปไว้ในโฟลเดอร์ www/ ของ CAMPP (เช่น www/smart-autoparts)
    ├── config/
    │   ├── config.php           # ตั้งค่า DB_HOST=127.0.0.1, DB_PORT=3307, DB_USER, DB_PASSWORD, JWT_SECRET
    │   └── db.php               # PDO Connection (MySQL 8.4.0 Port 3307)
    ├── lib/
    │   ├── jwt.php              # HS256 JWT Encode/Decode
    │   ├── auth_middleware.php  # requireAuth(), authorizeRoles(), stripCostPriceDeep()
    │   └── rop.php              # calculateROP() = ceil((avg_daily_demand * lead_time_days) + safety_stock)
    ├── api/
    │   ├── health.php           # ตรวจการเชื่อมต่อ PHP 8.5 + MySQL Port 3307
    │   ├── auth.php             # POST ?action=login / ?action=register, GET ?action=me
    │   ├── parts.php            # GET / POST / PUT / PATCH / DELETE (กรอง cost_price ออกเมื่อไม่ใช่ admin)
    │   ├── transactions.php     # POST ?action=sale (PDO Transaction), POST ?action=restock, GET
    │   ├── analytics.php        # GET ?action=dashboard, GET ?action=movement (Fast/Slow Moving 30 วัน)
    │   └── users.php            # จัดการผู้ใช้ (admin only)
    ├── login.html               # หน้า Login (Argon Navy Style)
    ├── index.html               # หน้า Dashboard, POS, คลังสินค้า, Fast/Slow Moving, Users
    ├── css/argon-campp.css
    └── js/{api.js, auth.js, app.js}
```

---

## ขั้นตอนการสร้างฐานข้อมูลใน phpMyAdmin ของ CAMPP (Port 3307)

1. เปิด **CAMPP Control Panel** แล้วกด Start บริการทั้งหมด: **MySQL (Port 3307)**, **PHP-FPM (8.5.1)**, และ **Caddy**
2. เปิด **phpMyAdmin** จากปุ่มใน CAMPP (ตรวจสอบว่าเชื่อมต่อ MySQL พอร์ต `3307`)
3. คลิกแท็บ **Import (นำเข้า)** ด้านบน → กด **Choose File** เลือกไฟล์ `database/schema.sql` → กด **Import**
   - ระบบจะสร้างฐานข้อมูล `smart_autoparts_db` พร้อมตาราง `users`, `parts`, `stock_transactions` ให้อัตโนมัติ
4. คลิกที่ฐานข้อมูล `smart_autoparts_db` ทางแถบซ้าย → ไปที่แท็บ **Import** อีกครั้ง → เลือกไฟล์ `database/seed.sql` → กด **Import**
   - ระบบจะเพิ่มบัญชีทดสอบ 3 บทบาท (เข้ารหัส Argon2id จริง), อะไหล่ 12 รายการ และประวัติขาย 30 วัน

---

## ขั้นตอนการรันและทดสอบบน CAMPP (Caddy / PHP-FPM)

1. คัดลอกโฟลเดอร์ `php-campp/` ไปวางใน Web Root ของ CAMPP (เช่น `C:\campp\www\smart-autoparts\`)
2. เปิดไฟล์ `config/config.php` ตรวจสอบค่าเชื่อมต่อ MySQL:
   - `host`: `'127.0.0.1'` (หรือ `'localhost'`)
   - `port`: `3307`
   - `user`: `'root'`
   - `pass`: `''` *(หากตั้งรหัสผ่าน root ใน CAMPP ให้กรอกให้ตรง)*
3. ทดสอบการเชื่อมต่อฐานข้อมูลก่อนโดยเปิดเบราว์เซอร์ไปที่:
   - `http://localhost/smart-autoparts/api/health.php`
   - ต้องเห็น `"success": true`, `"mysql_version": "8.4.0"`, `"users": 3`, `"parts": 12`
4. เปิดใช้งานเว็บแอปพลิเคชัน:
   - ไปที่ `http://localhost/smart-autoparts/login.html`
   - ทดสอบล็อกอินทั้ง 3 บทบาท:
     - **Admin (เจ้าของร้าน)**: `admin` / `admin1234` → เห็นราคาทุน, กำไรขั้นต้น, รายงาน Fast/Slow Moving, จัดการผู้ใช้
     - **Inventory (เจ้าหน้าที่คลัง)**: `inventory` / `inv1234` → ดูแจ้งเตือน ROP, รับของเข้าคลัง, อัปเดต Lead Time
     - **Sales (พนักงานขาย)**: `sales` / `sales1234` → ค้นหาอะไหล่/ชั้นวาง, ตัดสต็อกขายหน้าร้าน Real-time (**ซ่อน `cost_price` ทั้งใน API JSON และ UI**)
