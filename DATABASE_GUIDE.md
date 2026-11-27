# เอกสารประกอบการนำเสนอ DIT201: Smart AutoParts ROP

---

## 1. เกี่ยวกับร้านและระบบของเรา (Business & System Overview)

- **ธุรกิจของเรา:** ร้านค้าส่งและค้าปลีก **อะไหล่ยานยนต์ (Automotive Spare Parts)** จำหน่ายอะไหล่หลากหลายรุ่นรถ เช่น ไส้กรองน้ำมันเครื่อง ผ้าเบรก หัวเทียน สายพาน แบตเตอรี่ โช้คอัพ และไดชาร์จ
- **ลักษณะระบบ:** **ระบบบริหารจัดการภายในร้าน (Internal Back-Office / POS & Inventory System)** ชื่อ **Smart Inventory & Reorder Point Alert System (Smart AutoParts ROP)** ใช้เฉพาะพนักงานภายในร้าน (เจ้าของร้าน, เจ้าหน้าที่คลัง, และพนักงานขาย)
- **ปัญหาที่ระบบเข้ามาแก้ไข:**
  1. อะไหล่ขายดีขาดสต็อกโดยไม่รู้ตัว เพราะไม่มีระบบคำนวณจุดสั่งซื้อซ้ำ (ROP)
  2. สต็อกไม่ตรงและตรวจสอบย้อนหลังไม่ได้ว่าพนักงานคนใดตัดสต็อกหรือรับของเข้าเมื่อไหร่
  3. ความเสี่ยงที่ราคาทุนของร้าน (`cost_price`) จะรั่วไหลไปยังพนักงานขาย
  4. การค้นหาอะไหล่ รุ่นรถ และตำแหน่งชั้นวางในคลังสินค้าล่าช้า
- **สิ่งที่ระบบทำได้:**
  - ตัดสต็อกขายหน้าร้านและรับสินค้าเข้าคลังแบบ Real-time ผ่านฐานข้อมูล MySQL (`smart_autoparts_db`)
  - คำนวณจุดสั่งซื้อซ้ำ (ROP) และแจ้งเตือนสีแดงอัตโนมัติทันทีที่สต็อกใกล้หมด
  - แบ่งสิทธิ์พนักงาน 3 บทบาท (RBAC) พร้อมซ่อนราคาทุนจากพนักงานที่ไม่ใช่เจ้าของร้าน
  - บันทึกประวัติการเคลื่อนไหวสต็อกทุกครั้ง (Audit Log) และวิเคราะห์สินค้าหมุนเร็ว/หมุนช้า (Fast / Slow Moving)

---

## 2. กระแสการทำงานของระบบทั้งหมด (System Workflow)

```mermaid
flowchart LR
    A[1. พนักงาน Login<br/>Username + Password Argon2id] --> B{ตรวจสิทธิ์ RBAC<br/>ออก JWT Token}
    B -->|Sales| C1[ค้นหาอะไหล่/ชั้นวาง<br/>ตัดสต็อกขายหน้าร้าน SALE]
    B -->|Inventory| C2[รับของเข้าคลัง RESTOCK<br/>อัปเดต Lead Time / ดู ROP]
    B -->|Admin| C3[จัดการอะไหล่/ราคาทุน/ผู้ใช้<br/>ดูรายงาน Fast/Slow Moving]
    C1 --> D[2. MySQL Transaction<br/>ล็อกแถว FOR UPDATE<br/>อัปเดต stock_qty + คำนวณ ROP<br/>บันทึก stock_transactions]
    C2 --> D
    C3 --> D
    D --> E{stock_qty <= rop ?}
    E -->|ใช่| F1[แจ้งเตือน ROP Alert สีแดง<br/>บนหน้า Dashboard ทันที]
    E -->|ไม่ใช่| F2[อัปเดต KPI & รายงาน<br/>Fast / Medium / Slow Moving]
```

### รายละเอียดขั้นตอนการทำงานหลัก
1. **การเข้าสู่ระบบ (Authentication & RBAC):** พนักงานเข้าสู่ระบบด้วยบัญชีที่เจ้าของร้าน (`admin`) สร้างให้ ระบบตรวจสอบรหัสผ่าน (Argon2id) และแยกหน้าจอการทำงานตามบทบาท 3 กลุ่ม (`admin`, `inventory`, `sales`)
2. **การขายสินค้าหน้าร้าน (`SALE`):**
   - พนักงานขายค้นหาอะไหล่จากรหัส `sku`, ชื่ออะไหล่, รุ่นรถ หรือชั้นวาง (`rack_location`) *(ไม่เห็นราคาทุน)*
   - เมื่อกดขาย ระบบเปิด MySQL Transaction ล็อกแถวสินค้า (`SELECT ... FOR UPDATE`) ตรวจสต็อกคงเหลือ (ถ้าไม่พอจะ `ROLLBACK` ทันที) หัก `stock_qty` บันทึกประวัติลง `stock_transactions` และออกใบเสร็จ
3. **การรับสินค้าเข้าคลัง (`RESTOCK`):**
   - เจ้าหน้าที่คลังรับของเข้าคลัง เพิ่มจำนวน `stock_qty` อัปเดตระยะเวลารอสินค้าจริง (`lead_time_days`) ให้ระบบคำนวณค่า ROP ใหม่ และบันทึกประวัติลง `stock_transactions`
4. **การแจ้งเตือนและรายงานผล (ROP Alert & Analytics):**
   - หาก `stock_qty <= rop` ระบบจะแจ้งเตือนสีแดงบน Dashboard เพื่อให้สั่งซื้อซ้ำทันที
   - เจ้าของร้านสามารถดู Dashboard KPI มูลค่าคลัง ยอดขายรายวัน และรายงานวิเคราะห์สินค้าหมุนเร็ว/หมุนช้า ย้อนหลัง 30 วัน

---

## 3. กฎทางธุรกิจของร้าน (Business Rules)

### กลุ่มที่ 1: การควบคุมการเข้าถึงและสิทธิ์พนักงาน (Access Control & RBAC)
- **BR-01 (ระบบภายใน — Admin-Only User Management):** ระบบใช้งานเฉพาะพนักงานภายในร้าน **เฉพาะ `admin` (เจ้าของร้าน) เท่านั้นที่สร้าง แก้ไข หรือกำหนดบทบาทพนักงานได้** ไม่มีระบบสมัครสมาชิกสำหรับบุคคลภายนอก
- **BR-02 (แบ่งสิทธิ์ 3 บทบาท — RBAC):**
  - `admin` (เจ้าของร้าน): จัดการอะไหล่/ราคาทุน, ตั้งค่า Lead Time/Safety Stock, ดูรายงาน Fast/Slow Moving, จัดการบัญชีพนักงาน
  - `inventory` (เจ้าหน้าที่คลัง): รับของเข้าสต็อก (`RESTOCK`), อัปเดต Lead Time และชั้นวาง, ดูแจ้งเตือน ROP
  - `sales` (พนักงานขาย): ค้นหาอะไหล่/ชั้นวาง, ตัดสต็อกขายหน้าร้าน (`SALE`), ดูประวัติเฉพาะรายการขาย
- **BR-03 (การปกปิดราคาทุน — Cost Privacy):** จำกัดการมองเห็นราคาทุน (`cost_price`) **เฉพาะ `admin` เท่านั้น** ระบบจะตัด `cost_price` ออกทั้งระดับ API และ UI สำหรับ `sales` และ `inventory`
- **BR-04 (ความปลอดภัยบัญชี):** `username` ห้ามซ้ำกันในระบบ และรหัสผ่านต้องเข้ารหัสด้วย **Argon2id**

### กลุ่มที่ 2: การจัดการข้อมูลหลักของอะไหล่ (Master Data)
- **BR-05 (ความไม่ซ้ำและราคาห้ามติดลบ):** อะไหล่แต่ละชิ้นต้องมีรหัสสินค้า `sku` ไม่ซ้ำกัน (`UNIQUE`), ระบุรุ่นรถและตำแหน่งชั้นวาง (`rack_location`), และบังคับ `cost_price >= 0`, `sale_price >= 0`

### กลุ่มที่ 3: การควบคุมสต็อกเข้า-ออกและจุดสั่งซื้อซ้ำ (Stock Operations & ROP)
- **BR-06 (กฎการตัดสต็อกขาย — `SALE`):** ห้ามขายสินค้าเกินจำนวนสต็อกคงเหลือจริง (`stock_qty >= 0`) โดยใช้ MySQL Transaction (`BEGIN` → `SELECT ... FOR UPDATE` → `UPDATE` → `INSERT` → `COMMIT`) หากของไม่พอต้อง `ROLLBACK` ทันที และล็อกแถวเรียงตาม `part_id` เพื่อกัน Deadlock
- **BR-07 (กฎการรับสินค้าเข้าคลัง — `RESTOCK`):** ทุกครั้งที่รับของเข้า ระบบจะบวก `stock_qty` เพิ่ม บันทึกประวัติ และให้เจ้าหน้าที่คลังอัปเดต `lead_time_days` จริงเพื่อคำนวณ ROP ใหม่ทันที
- **BR-08 (สูตรคำนวณ ROP และการแจ้งเตือน):**
  $$\text{ROP} = \lceil (\text{avg\_daily\_demand} \times \text{lead\_time\_days}) + \text{safety\_stock} \rceil$$
  - คำนวณใหม่อัตโนมัติเมื่อแก้พารามิเตอร์ รับของเข้า หรือตัดสต็อกขาย
  - ตัวอย่างจริง (`OIL-TOY-001` ไส้กรองน้ำมันเครื่อง): ขายเฉลี่ย `4.50` ชิ้น/วัน × รอของ `4` วัน + สต็อกสำรอง `10` ชิ้น = `ROP 28 ชิ้น` (หากสต็อกเหลือ `12` ชิ้น ระบบจะแจ้งเตือน ROP Alert ทันที)
  - เมื่อ `stock_qty <= rop` ระบบแจ้งเตือนสีแดงทันที และจัดลำดับความเร่งด่วนสูงสุดเมื่อ `stock_qty = 0`

### กลุ่มที่ 4: ความสัมพันธ์ของข้อมูล หลักฐานย้อนหลัง และการวิเคราะห์ (Relationship, Audit & Analytics)
- **BR-09 (กฎความสัมพันธ์สำหรับ ER Diagram):**
  - พนักงาน 1 คนทำรายการเคลื่อนไหวสต็อกได้ 0 หรือหลายรายการ แต่ 1 รายการมีผู้ทำรายการได้เพียง 1 คน (`1 : 0..N`)
  - อะไหล่ 1 ชิ้นมีประวัติเคลื่อนไหวสต็อกได้ 0 หรือหลายรายการ แต่ 1 รายการอ้างอิงอะไหล่ได้เพียง 1 ชิ้น (`1 : 0..N`)
- **BR-10 (Audit Log & ห้ามลบข้อมูลที่มีประวัติ):** ทุกการขายและรับเข้าต้องบันทึก `qty_change`, `stock_before`, `stock_after` และเวลาลง `stock_transactions` เสมอ และ **ห้ามลบอะไหล่หรือพนักงานที่มีประวัติธุรกรรมค้างอยู่** (`ON DELETE RESTRICT`)
- **BR-11 (เกณฑ์จัดกลุ่มสินค้าหมุนเวียน 30 วัน — Fast / Medium / Slow Moving):**
  - **Fast Moving:** ขายได้ `>= 25` ชิ้น หรือเฉลี่ย `>= 1.0` ชิ้น/วัน
  - **Medium Moving:** ขายได้ `>= 10` ชิ้น หรือเฉลี่ย `>= 0.4` ชิ้น/วัน
  - **Slow Moving:** ต่ำกว่าเกณฑ์ด้านบน

---

## 4. โครงสร้างฐานข้อมูลของระบบ (ER Diagram)

- **ชื่อฐานข้อมูล:** `smart_autoparts_db` (MySQL 8.4, Engine **`InnoDB`**, Charset **`utf8mb4`**)
- **จำนวนตารางหลัก:** **3 ตาราง** ออกแบบตามมาตรฐาน **3NF (Third Normal Form)**

```mermaid
erDiagram
    USERS {
        int id PK
        varchar username UK
        varchar password_hash
        enum role
        varchar full_name
        timestamp created_at
    }

    PARTS {
        int id PK
        varchar sku UK
        varchar part_name
        varchar car_model
        varchar rack_location
        decimal cost_price
        decimal sale_price
        int stock_qty
        decimal avg_daily_demand
        int lead_time_days
        int safety_stock
        int rop
        timestamp updated_at
    }

    STOCK_TRANSACTIONS {
        bigint id PK
        int part_id FK
        int user_id FK
        enum tx_type
        int qty_change
        int stock_before
        int stock_after
        timestamp created_at
    }

    USERS ||--o{ STOCK_TRANSACTIONS : performs
    PARTS ||--o{ STOCK_TRANSACTIONS : records
```

### สรุปประเภทความสัมพันธ์ (`1:1`, `1:N`, `M:N`) ในระบบ

| ประเภท | ชื่อเต็ม | ความหมาย | มีในโปรเจกต์เราไหม? |
| :--- | :--- | :--- | :---: |
| **`1 : 1`** | One-to-One | 1 แถวของ A จับคู่ได้ไม่เกิน 1 แถวของ B และกลับกัน | ❌ ไม่มี *(ข้อมูลพนักงานเก็บครบใน `users` แล้ว)* |
| **`1 : N`** | One-to-Many | 1 แถวของตารางแม่ เชื่อมกับหลายแถวของตารางลูกได้ แต่ตารางลูก 1 แถวอ้างอิงกลับหาแม่ได้แค่ 1 แถว | ✅ **มี 2 เส้น** (`USERS → STOCK_TRANSACTIONS` และ `PARTS → STOCK_TRANSACTIONS`) |
| **`M : N`** | Many-to-Many | หลายแถวของ A เชื่อมกับหลายแถวของ B ได้ *(ต้องแตกด้วยตารางกลาง)* | 🔄 **ถูกแปลงเป็น `1:N` สองเส้นแล้ว** ผ่านตารางกลาง `STOCK_TRANSACTIONS` |

### รายละเอียดแต่ละตาราง (Data Dictionary)

#### ตารางที่ 1: `users` — บัญชีพนักงานและสิทธิ์ (RBAC)
| คอลัมน์ | ชนิดข้อมูล | Key / Constraint | คำอธิบาย |
| :--- | :--- | :--- | :--- |
| `id` | `INT UNSIGNED` | **PK**, `AUTO_INCREMENT` | รหัสประจำตัวพนักงาน (รันเลขอัตโนมัติ ห้ามซ้ำ) |
| `username` | `VARCHAR(64)` | **UK**, `NOT NULL` | ชื่อผู้ใช้สำหรับเข้าสู่ระบบ (ห้ามซ้ำ) |
| `password_hash` | `VARCHAR(255)` | `NOT NULL` | รหัสผ่านที่เข้ารหัสด้วย **Argon2id** |
| `role` | `ENUM('admin','inventory','sales')` | `NOT NULL`, Default `'sales'`, Index | บทบาทและสิทธิ์การใช้งาน |
| `full_name` | `VARCHAR(120)` | `NOT NULL` | ชื่อ-นามสกุลจริงของพนักงาน |
| `created_at` | `TIMESTAMP` | `NOT NULL`, Default `CURRENT_TIMESTAMP` | วันเวลาที่สร้างบัญชี |

#### ตารางที่ 2: `parts` — ข้อมูลอะไหล่ ราคา สต็อก และค่าคำนวณ ROP
| คอลัมน์ | ชนิดข้อมูล | Key / Constraint | คำอธิบาย |
| :--- | :--- | :--- | :--- |
| `id` | `INT UNSIGNED` | **PK**, `AUTO_INCREMENT` | รหัสประจำตัวอะไหล่ภายในระบบ |
| `sku` | `VARCHAR(64)` | **UK**, `NOT NULL` | รหัสสินค้ามาตรฐาน เช่น `OIL-TOY-001` (ห้ามซ้ำ) |
| `part_name` | `VARCHAR(180)` | `NOT NULL`, Index | ชื่ออะไหล่ |
| `car_model` | `VARCHAR(150)` | `NOT NULL`, Index | รุ่นรถที่รองรับ |
| `rack_location` | `VARCHAR(50)` | `NOT NULL`, Index | ตำแหน่งชั้นวางในคลัง เช่น `A1-01` |
| `cost_price` | `DECIMAL(12, 2)` | `NOT NULL`, `CHECK >= 0` | ราคาทุน (**เห็นได้เฉพาะ `admin`** ซ่อนจาก `sales` และ `inventory`) |
| `sale_price` | `DECIMAL(12, 2)` | `NOT NULL`, `CHECK >= 0` | ราคาขายหน้าร้าน |
| `stock_qty` | `INT` | `NOT NULL`, `CHECK >= 0` | จำนวนสินค้าคงเหลือปัจจุบัน (ห้ามติดลบ) |
| `avg_daily_demand` | `DECIMAL(10, 2)` | `NOT NULL`, Default `0.00` | ยอดขายเฉลี่ยต่อวัน |
| `lead_time_days` | `INT UNSIGNED` | `NOT NULL`, Default `1` | ระยะเวลารอสินค้าจากผู้ขาย (วัน) |
| `safety_stock` | `INT UNSIGNED` | `NOT NULL`, Default `0` | สต็อกสำรองเผื่อฉุกเฉิน |
| `rop` | `INT UNSIGNED` | `NOT NULL`, Default `0` | จุดสั่งซื้อซ้ำ (Reorder Point) |
| `updated_at` | `TIMESTAMP` | `ON UPDATE CURRENT_TIMESTAMP` | วันเวลาที่อัปเดตข้อมูลล่าสุดอัตโนมัติ |

#### ตารางที่ 3: `stock_transactions` — ประวัติการเคลื่อนไหวสต็อก (Audit Log)
| คอลัมน์ | ชนิดข้อมูล | Key / Constraint | คำอธิบาย |
| :--- | :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED` | **PK**, `AUTO_INCREMENT` | รหัสธุรกรรม (ใช้ `BIGINT` รองรับข้อมูลโตเร็ว) |
| `part_id` | `INT UNSIGNED` | **FK** → `parts.id` (`ON DELETE RESTRICT`) | อ้างอิงอะไหล่ที่มีการเคลื่อนไหว |
| `user_id` | `INT UNSIGNED` | **FK** → `users.id` (`ON DELETE RESTRICT`) | อ้างอิงพนักงานผู้ทำรายการ |
| `tx_type` | `ENUM('SALE','RESTOCK')` | `NOT NULL`, Index | ประเภทรายการ: ขาย (`SALE`) หรือ รับเข้า (`RESTOCK`) |
| `qty_change` | `INT` | `NOT NULL` | จำนวนที่เปลี่ยนแปลง (ขายติดลบ, รับเข้าเป็นบวก) |
| `stock_before` | `INT` | `NOT NULL` | ยอดสต็อกคงเหลือก่อนทำรายการ |
| `stock_after` | `INT` | `NOT NULL` | ยอดสต็อกคงเหลือหลังทำรายการ |
| `created_at` | `TIMESTAMP` | `NOT NULL`, Index | วันเวลาที่เกิดรายการ |
