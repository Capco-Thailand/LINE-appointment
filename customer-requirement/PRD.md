# Product Requirements Document (PRD)

**Product Name:** Gathering (Working Name)  
**Version:** 1.1  
**Date:** 8 December 2026  
**Status:** Finalized Product Requirements — Cloudflare Native Stack Selected; Implementation Defaults Pending Validation  
**Release:** MVP  
**Platform:** LINE LIFF / Mobile-first Web Application  
**Primary Language:** Thai  
**Currency:** THB

**Revision 1.1:** เลือก Option B — Cloudflare Native Stack สำหรับ MVP ตามการตัดสินใจของ Product Owner โดยคง Product Scope และ Business Rules จาก v1.0; รายละเอียดเชิง Implementation ใน Section 17 เป็นค่าเริ่มต้นสำหรับ Technical Design และยังต้องผ่าน POC

# 1. Executive Summary

Gathering เป็นระบบจัดการนัดหมายแบบกลุ่มที่ออกแบบมาสำหรับผู้ใช้งาน LINE โดยช่วยให้ Organizer สามารถสร้างนัดหมาย กำหนดวัน เวลา สถานที่ ร้านอาหาร และรายการอาหาร จากนั้นแชร์ลิงก์ให้ Participant เข้ามาตอบรับ ระบุจำนวนคน เลือกอาหาร และอัปเดตสถานะการจ่ายเงินของตนเอง

ทั้ง Organizer และ Participant สามารถดู Shared Event Dashboard เพื่อรับทราบข้อมูลล่าสุดของกิจกรรมได้จากแหล่งข้อมูลเดียวกัน

ระบบมุ่งเน้นความเรียบง่าย ไม่ต้องติดตั้งแอปพลิเคชันเพิ่มเติม และไม่ทำหน้าที่เป็นระบบรับชำระเงินโดยตรง

**Core Value Proposition:** ไม่ต้อง Copy & Paste ข้อความใน LINE Group อีกต่อไป ทุกคนสามารถจัดการข้อมูลของตัวเองและดูข้อมูลล่าสุดของกลุ่มผ่านลิงก์เดียวกัน

# 2. Problem Statement

## 2.1 Current Situation (As-Is)

การนัดหมายผ่าน LINE Group ในปัจจุบันมักใช้วิธีให้สมาชิกคัดลอกข้อความของคนก่อนหน้า แล้วเพิ่มรายละเอียดของตัวเองต่อท้าย

ตัวอย่าง:

- Bank: 2 คน — ข้าวผัด 2
- Jane: 1 คน — ข้าวมันไก่ 1
- Beam: 3 คน — กะเพราหมู 3

เมื่อสมาชิกหลายคนคัดลอกข้อความพร้อมกัน หรือคัดลอกข้อความที่ไม่ใช่เวอร์ชันล่าสุด จะทำให้ข้อมูลบางส่วนสูญหายหรือไม่ตรงกัน

## 2.2 Pain Points

| ID | Pain Point | Impact |
|---|---|---|
| PP-001 | ข้อมูลสูญหายจาก Copy & Paste | รายชื่อผู้เข้าร่วมไม่ครบถ้วน |
| PP-002 | ข้อมูลกระจัดกระจายใน LINE Group | ต้องย้อนอ่านข้อความ |
| PP-003 | ไม่ทราบจำนวนผู้เข้าร่วมที่แน่นอน | จองโต๊ะหรือจัดสถานที่ผิดพลาด |
| PP-004 | ต้องรวมรายการอาหารด้วยตนเอง | เสียเวลาและเกิดความผิดพลาด |
| PP-005 | การแก้ไขข้อมูลทำได้ยาก | เกิดข้อมูลหลายเวอร์ชัน |
| PP-006 | ไม่ทราบว่าใครจ่ายเงินแล้ว | ต้องติดตามและสอบถามซ้ำ |
| PP-007 | Organizer เป็นผู้รวบรวมข้อมูลเพียงคนเดียว | เพิ่มภาระในการจัดกิจกรรม |
| PP-008 | ต้องกรอกร้านอาหารและเมนูซ้ำ | เสียเวลาในการสร้างนัดหมายครั้งถัดไป |

## 2.3 Proposed Solution (To-Be)

เปลี่ยนจากการรวบรวมข้อมูลผ่านข้อความใน LINE Group เป็นระบบจัดการ Event ผ่าน Shared Link ที่เชื่อมต่อกับ LINE Authentication ผู้ใช้แต่ละคนสามารถจัดการข้อมูลของตนเองได้อย่างอิสระ โดยระบบจะรวบรวมและคำนวณข้อมูลทั้งหมดให้โดยอัตโนมัติ

# 3. Product Vision & Objectives

## 3.1 Product Vision

Make group gatherings effortless through LINE.

ทำให้การนัดหมายแบบกลุ่มเป็นเรื่องง่าย โดยใช้ LINE เป็นช่องทางเข้าสู่ระบบและแชร์กิจกรรม และใช้ Gathering เป็น Single Source of Truth สำหรับข้อมูลนัดหมาย

## 3.2 Product Objectives

- ป้องกันข้อมูลสูญหายจากการ Copy & Paste
- ลดเวลาในการจัดการนัดหมาย
- ลดภาระการรวบรวมข้อมูลของ Organizer
- ให้ Participant จัดการข้อมูลของตนเองได้
- ให้สมาชิกทุกคนเห็นข้อมูลล่าสุดของ Event
- สรุปจำนวนผู้เข้าร่วมและรายการอาหารโดยอัตโนมัติ
- ติดตามสถานะจ่ายเงินด้วยวิธีที่เรียบง่าย
- รองรับการสร้าง Event ใหม่จาก Event เดิม

## 3.3 Product Principles

1. Mobile First — ออกแบบสำหรับ Smartphone เป็นหลัก
2. LINE First — ผู้ใช้เข้าถึงระบบจาก LINE ได้โดยตรง
3. Keep It Simple — หลีกเลี่ยง Feature ที่ไม่จำเป็น
4. Single Source of Truth — ข้อมูลล่าสุดอยู่ในระบบเดียว
5. Self-service — ผู้ใช้จัดการข้อมูลของตนเอง
6. Shared Visibility — สมาชิกสามารถดู Dashboard ร่วมกัน
7. No Payment Processing — ระบบติดตามสถานะการจ่ายเงินเท่านั้น

# 4. Target Users & Roles

ระบบมีเพียง 2 Roles โดยกำหนดสิทธิ์ในระดับ Event

## 4.1 Organizer

ผู้สร้างและจัดการ Event มีหน้าที่:

- สร้างและแก้ไขนัดหมาย
- กำหนดวัน เวลา และสถานที่
- กรอกข้อมูลร้านอาหาร
- สร้างรายการอาหารและกำหนดราคา หากต้องการ
- กำหนดวันปิดรับคำตอบ
- แชร์ Event Link
- ดู Dashboard
- เปิดหรือปิดรับคำตอบ
- คัดลอก Event เดิม
- ยกเลิกหรือปิดกิจกรรม

Organizer สามารถตอบรับ เลือกอาหาร และแจ้งสถานะการจ่ายเงินของตนเองได้เช่นเดียวกับ Participant

## 4.2 Participant

ผู้ได้รับ Event Link และเข้าสู่ระบบผ่าน LINE มีหน้าที่:

- ดูรายละเอียดนัดหมาย
- ตอบรับหรือปฏิเสธการเข้าร่วม
- ระบุจำนวนคน
- เลือกอาหารจากเมนูที่ Organizer กำหนด
- ระบุจำนวนอาหาร
- แก้ไขคำตอบของตนเอง
- แจ้งสถานะจ่ายเงินหรือยังไม่จ่ายเงิน
- ดู Shared Event Dashboard
- แชร์ Event Link

## 4.3 Roles & Permissions

| Permission | Organizer | Participant |
|---|---|---|
| Create Event ใหม่ | Yes | Yes |
| Edit Event Configuration | Yes | No |
| Manage Restaurant Information | Yes | No |
| Manage Menu | Yes | No |
| Publish Event | Yes | No |
| Share Event | Yes | Yes |
| Submit Own RSVP | Yes | Yes |
| Edit Own Response | Yes | Yes |
| Edit Other Responses | No | No |
| Select Food | Yes | Yes |
| Update Own Payment Status | Yes | Yes |
| Update Other Payment Status | No | No |
| View Shared Dashboard | Yes | Yes |
| Copy Summary | Yes | Yes |
| Close / Reopen Responses | Yes | No |
| Complete / Cancel Event | Yes | No |
| Duplicate Own Event | Yes | No |

หมายเหตุ: ผู้ใช้ทุกคนสามารถสร้าง Event ใหม่ได้ และจะมี Role เป็น Organizer สำหรับ Event ที่ตนสร้าง

# 5. Product Scope

## 5.1 In Scope — MVP

**Authentication**
- LINE Login
- LINE Profile
- Session Management
- Event-level Authorization

**Event Management**
- Create Event
- Edit Event
- Draft & Preview
- Publish Event
- Duplicate Event
- Restaurant Information
- Date, Time & Location
- Response Deadline
- Close / Reopen Responses
- Complete / Cancel Event

**Participant Management**
- RSVP
- Guest Count
- Edit Own Response
- Participant List

**Food Ordering**
- Menu Configuration
- Optional Menu Price
- Food Selection
- Food Quantity
- Order Notes
- Food Summary
- Food Amount Calculation

**Payment Tracking**
- Enable / Disable Payment Tracking
- Optional Payment Instructions
- Paid / Unpaid Status
- Update Own Payment Status
- Automatic Payment Reset

**Shared Dashboard**
- Event Overview
- Participant Summary
- Food Order Summary
- Payment Summary
- Copy Summary to LINE

**Navigation**
- My Events
- Created Events
- Participated Events
- Event History

## 5.2 Post-MVP / Should Have

- Custom Questions
- Menu Images
- Event Cover Images
- CSV Export
- Advanced Dashboard Filters
- Event Templates

## 5.3 Out of Scope — MVP

- Payment Gateway
- การโอนเงินผ่านระบบ
- การแนบ Payment Slip
- Automatic Slip Verification
- Organizer Payment Confirmation
- Payment Deadline
- การแบ่งค่าอาหารแบบซับซ้อน
- การติดตามยอดชำระบางส่วน
- Restaurant & Menu Master
- Restaurant Booking Integration
- LINE Bot
- Automatic Reminder
- LINE Group Member Synchronization
- Date & Location Voting
- Native Mobile Application
- Calendar Integration
- Full Google Forms-style Form Builder

# 6. User Journey

## 6.1 Organizer Journey

1. เปิด Gathering และเข้าสู่ระบบผ่าน LINE
2. เลือก Create Event หรือ Duplicate Event
3. กรอกรายละเอียดกิจกรรม
4. กรอกข้อมูลร้านอาหารและสถานที่
5. เพิ่มเมนูอาหารและราคาตามต้องการ
6. กำหนดเงื่อนไขการเข้าร่วม
7. Preview Event
8. Publish Event
9. แชร์ Event Link ไปยัง LINE Group
10. ตรวจสอบจำนวนผู้เข้าร่วมและรายการอาหาร
11. ปิดรับคำตอบเมื่อได้ข้อมูลครบ
12. ติดตามสถานะการจ่ายเงิน
13. Complete Event

## 6.2 Participant Journey

1. เปิด Event Link จาก LINE Group
2. เข้าสู่ระบบผ่าน LINE
3. ดูรายละเอียด Event
4. เลือกสถานะ RSVP
5. ระบุจำนวนผู้เข้าร่วม
6. เลือกรายการและจำนวนอาหาร
7. บันทึกคำตอบ
8. ดู Shared Dashboard
9. กลับเข้ามาแก้ไขคำตอบได้ก่อนปิดรับคำตอบ
10. แจ้งสถานะการจ่ายเงินเมื่อชำระเงินแล้ว

ผู้ใช้สามารถกลับมาเปิด Event Link เดิมได้ตลอดช่วงกิจกรรม โดยไม่จำเป็นต้องสร้างคำตอบใหม่

# 7. Functional Requirements

Priority Definition:

- Must: จำเป็นสำหรับ MVP
- Should: เพิ่มเติมหลัง Core Features พร้อมใช้งาน
- Could: Feature สำหรับอนาคต

| ID | Feature | Priority |
|---|---|---|
| FR-001 | LINE Authentication | Must |
| FR-002 | User Profile | Must |
| FR-003 | Create Event | Must |
| FR-004 | Edit Event | Must |
| FR-005 | Draft & Preview Event | Must |
| FR-006 | Publish Event | Must |
| FR-007 | Cancel Event | Must |
| FR-008 | Duplicate Event | Must |
| FR-009 | Restaurant Information | Must |
| FR-010 | Menu Management | Must |
| FR-011 | Optional Menu Price | Must |
| FR-012 | Share Event Link | Must |
| FR-013 | RSVP Management | Must |
| FR-014 | Guest Count | Must |
| FR-015 | Food Selection & Quantity | Must |
| FR-016 | Order Notes | Must |
| FR-017 | Edit Own Response | Must |
| FR-018 | Shared Participant Dashboard | Must |
| FR-019 | Shared Food Dashboard | Must |
| FR-020 | Food Amount Calculation | Must |
| FR-021 | Enable Payment Tracking | Must |
| FR-022 | Toggle Payment Status | Must |
| FR-023 | Shared Payment Dashboard | Must |
| FR-024 | Automatic Payment Reset | Must |
| FR-025 | Copy Summary to LINE | Must |
| FR-026 | Response Deadline | Must |
| FR-027 | Close / Reopen Responses | Must |
| FR-028 | Complete Event | Must |
| FR-029 | My Events & History | Must |
| FR-030 | Optional Payment Instructions | Must |
| FR-031 | Custom Questions | Should |
| FR-032 | Menu & Cover Images | Should |
| FR-033 | Export CSV | Could |

# 8. Detailed Feature Requirements

## 8.1 LINE Authentication

ผู้ใช้เข้าสู่ระบบด้วย LINE Account โดยไม่ต้องสร้าง Username หรือ Password ใหม่

Requirements:

- ใช้ LINE User ID เป็น External Identity
- มี Internal User ID สำหรับจัดการข้อมูลภายในระบบ
- รองรับ LINE Display Name
- รองรับ LINE Profile Picture หากได้รับสิทธิ์
- ตรวจสอบ Token ฝั่ง Backend
- สร้าง User Record สำหรับผู้ใช้งานครั้งแรก
- ใช้ User Record เดิมเมื่อกลับมาใช้งาน
- หลัง Login ต้องกลับไปยัง Event ที่ผู้ใช้ต้องการเปิด
- รองรับกรณีผู้ใช้ปฏิเสธสิทธิ์หรือ Login ไม่สำเร็จ

## 8.2 My Events

หน้า Home แสดงกิจกรรมที่เกี่ยวข้องกับผู้ใช้ แบ่งเป็น:

- Created Events — กิจกรรมที่ผู้ใช้เป็น Organizer
- Joined Events — กิจกรรมที่ผู้ใช้เคยส่ง RSVP
- Past Events — กิจกรรมที่เสร็จสิ้นหรือถูกยกเลิก

ข้อมูลบน Event Card:

- Event Name
- Event Date & Time
- Restaurant / Location
- Event Status
- User RSVP Status
- Participant Count
- Payment Status ของผู้ใช้ หากเกี่ยวข้อง

สามารถสร้าง Event ใหม่จากหน้า Home ได้

## 8.3 Create Event

ผู้ใช้ทุกคนที่ Login แล้วสามารถสร้าง Event ด้วยแบบฟอร์มที่มีโครงสร้างชัดเจน โดย Backend กำหนดให้ผู้สร้างเป็น Organizer ของ Event ใหม่โดยอัตโนมัติ

| Field | Type | Required |
|---|---|---|
| Event Name | Text | Yes |
| Description | Long Text | No |
| Event Date | Date | Yes |
| Event Time | Time | Yes |
| Location Name | Text | No |
| Location URL | URL | No |
| Restaurant Name | Text | Conditional |
| Restaurant Address | Text | No |
| Restaurant Map URL | URL | No |
| Restaurant Contact | Text | No |
| Response Deadline | Date & Time | No |
| Maximum Participants | Integer | No |
| Allow Additional Guests | Boolean | Yes |
| Maximum Guests per Response | Integer | No |
| Enable Food Ordering | Boolean | Yes |
| Enable Payment Tracking | Boolean | Yes |
| Payment Instructions | Text | No |

Restaurant Name เป็น Required เมื่อเปิดใช้ Food Ordering

Default Configuration:

- Allow Additional Guests = true
- Enable Food Ordering = true
- Enable Payment Tracking = true
- Response Deadline = null
- Maximum Participants = null
- Event Status = DRAFT

ผู้จัดสามารถบันทึก Draft และกลับมาแก้ไขก่อน Publish ได้

## 8.4 Restaurant Information

Organizer เป็นผู้รับผิดชอบข้อมูลร้านอาหารทั้งหมด ระบบรองรับ:

- ชื่อร้านอาหาร
- ที่อยู่ร้านอาหาร
- Google Maps หรือ Location URL
- เบอร์โทรศัพท์หรือข้อมูลติดต่อร้าน
- รายละเอียดเพิ่มเติม

ข้อมูลร้านอาหารจะถูกจัดเก็บในระดับ Event ไม่ต้องสร้าง Restaurant Master ใน MVP

## 8.5 Menu Management

Organizer สามารถเพิ่ม แก้ไข จัดลำดับ และปิดการใช้งานเมนูอาหารได้

| Field | Type | Required |
|---|---|---|
| Menu Name | Text | Yes |
| Description | Text | No |
| Price | Decimal | No |
| Is Active | Boolean | Yes |
| Display Order | Integer | System |

Business Rules:

- Organizer เป็นผู้สร้างเมนูเท่านั้น
- Participant ไม่สามารถเพิ่มเมนูใหม่เองได้
- ราคาอาหารเป็น Optional
- ราคา 0 บาทและไม่ระบุราคาเป็นคนละความหมาย
- ไม่ระบุราคาให้จัดเก็บเป็น null
- ราคาต้องไม่ติดลบ
- ระบบรองรับหลายรายการอาหารต่อ Event
- หากเปิด Food Ordering ต้องมีเมนูที่ใช้งานได้อย่างน้อยหนึ่งรายการก่อน Publish
- เมนูที่มีผู้เลือกแล้วต้องไม่ถูก Hard Delete
- เมนูที่ถูกปิดใช้งานจะไม่สามารถเลือกเพิ่มได้ แต่คำสั่งอาหารเดิมยังแสดงใน Dashboard

## 8.6 Publish & Share Event

เมื่อ Organizer กด Publish ระบบจะ:

1. Validate Required Fields
2. เปลี่ยน Event Status เป็น PUBLISHED
3. สร้าง Unique Event Share Link
4. เปิดให้ Participant เข้าถึง Event

ระบบรองรับ:

- Copy Event Link
- Share to LINE
- แชร์ข้อความพร้อมชื่อ Event วัน เวลา และสถานที่

ตัวอย่างข้อความ:

> นัดกินข้าววันศุกร์ 🍽️  
> วันที่: 11 ธันวาคม 2569  
> เวลา: 18:30 น.  
> สถานที่: ร้านอาหารใกล้ออฟฟิศ  
> กดลิงก์เพื่อตอบรับ เลือกอาหาร และดูรายชื่อผู้เข้าร่วม  
> [Event Link]

ผู้ใช้ทุกคนใช้ลิงก์เดียวกัน โดยระบบตรวจสอบ Role จากผู้ใช้ที่ Login

## 8.7 Duplicate Event

Organizer สามารถสร้าง Event ใหม่จาก Event ที่ตนเคยสร้างได้

ข้อมูลที่ Copy:

- Event Name
- Description
- Restaurant Information
- Location
- Menu Items
- Menu Prices
- Guest Configuration
- Food Ordering Configuration
- Payment Tracking Configuration
- Payment Instructions

ข้อมูลที่ไม่ Copy:

- Event ID
- Event Share Link
- Event Date & Time
- Response Deadline
- Participant List
- RSVP Responses
- Food Orders
- Payment Status
- Event History

Event ใหม่ต้องอยู่ในสถานะ DRAFT และ Organizer ต้องกำหนดวันเวลาใหม่ก่อน Publish การแก้ไข Event ใหม่ต้องไม่กระทบข้อมูล Event ต้นฉบับ

## 8.8 RSVP Management

Participant สามารถเลือกสถานะ:

| Status | Display |
|---|---|
| GOING | เข้าร่วม |
| MAYBE | ยังไม่แน่ใจ |
| NOT_GOING | ไม่เข้าร่วม |

เงื่อนไข:

- GOING: แสดง Guest Count และ Food Ordering หากเปิดใช้งาน
- MAYBE: ไม่นับในยอดผู้เข้าร่วมที่ยืนยันแล้ว
- NOT_GOING: ไม่ต้องระบุจำนวนคนหรือเลือกอาหาร
- ระบบนับจำนวนผู้ตอบรับแยกจากจำนวนผู้เข้าร่วมจริง
- เมื่อเปลี่ยนจาก GOING เป็นสถานะอื่น รายการอาหารจะไม่ถูกนับในยอดสรุปและสถานะจ่ายเงินจะถูก Reset

## 8.9 Guest Count

Participant สามารถระบุจำนวนผู้เข้าร่วมทั้งหมด รวมตนเอง

ตัวอย่าง:

- มาคนเดียว = 1
- มากับเพื่อนอีก 1 คน = 2
- มากับครอบครัวอีก 3 คน = 4

Business Rules:

- จำนวนคนต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป สำหรับ GOING
- หากไม่อนุญาต Additional Guests จำนวนคนต้องเท่ากับ 1
- หากมี Maximum Guests per Response ต้องไม่เกินค่าที่กำหนด
- หากมี Maximum Participants ระบบต้องตรวจสอบจำนวนรวมก่อนบันทึก
- ระบบแสดงจำนวนบัญชีและจำนวนคนแยกกัน
- ไม่จำเป็นต้องกรอกชื่อผู้ติดตามแยกเป็นรายบุคคลใน MVP

## 8.10 Food Ordering

Participant เลือกอาหารจากเมนูที่ Organizer สร้างไว้เท่านั้น

ระบบรองรับ:

- เลือกอาหารหลายเมนู
- ระบุจำนวนของแต่ละเมนู
- เพิ่มหรือลดจำนวนอาหาร
- ระบุหมายเหตุสำหรับแต่ละเมนู
- แสดงราคาหาก Organizer ระบุไว้
- แสดงยอดค่าอาหารที่ทราบราคา
- แสดงคำเตือนหากมีรายการที่ไม่ระบุราคา

Business Rules:

- จำนวนอาหารต้องเป็นจำนวนเต็มไม่ติดลบ
- จำนวน 0 หมายถึงไม่ได้เลือกเมนูนั้น
- จำนวนอาหารไม่จำเป็นต้องเท่ากับจำนวนคน
- Participant สามารถตอบรับโดยไม่สั่งอาหารได้
- Organizer สามารถปิด Food Ordering สำหรับ Event ที่ไม่เกี่ยวข้องกับอาหาร
- Participant ไม่สามารถแก้ไขชื่อหรือราคาอาหารได้
- หมายเหตุอาหารไม่ถือเป็นการสร้างเมนูใหม่

## 8.11 Food Amount Calculation

กรณีเมนูมีราคา: ยอดค่าอาหาร = ผลรวมของราคาอาหารแต่ละเมนู × จำนวนที่สั่ง

| Menu | Price | Quantity | Subtotal |
|---|---:|---:|---:|
| ข้าวผัด | 80 | 2 | 160 |
| น้ำเปล่า | 15 | 2 | 30 |
| Total | | | 190 |

กรณีมีเมนูที่ไม่ระบุราคา:

| Menu | Price | Quantity | Subtotal |
|---|---|---:|---|
| ข้าวผัด | 80 | 2 | 160 |
| ต้มยำกุ้ง | ไม่ระบุ | 1 | ไม่ทราบ |
| Known Subtotal | | | 160 |

ระบบต้องแสดงว่า 160 บาทเป็นยอดเฉพาะรายการที่ทราบราคา ไม่ใช่ยอดที่ต้องจ่ายทั้งหมด

Business Rules:

- ราคา null ต้องไม่ถูกตีความเป็นราคา 0 บาท
- หากทุกรายการมีราคา ให้แสดง Total Amount
- หากบางรายการไม่มีราคา ให้แสดง Known Subtotal และข้อความเตือน
- หากไม่มีรายการที่ทราบราคา ให้แสดง "ยังไม่ระบุราคา"
- Participant สามารถ Mark as Paid ได้แม้ระบบไม่ทราบยอดค่าอาหารทั้งหมด
- ไม่มีการคำนวณ VAT, Service Charge, Discount หรือการหารค่าอาหารใน MVP

## 8.12 Response Management

Participant สามารถแก้ไขคำตอบเดิมของตนเองได้

Requirements:

- หนึ่ง User มีหนึ่ง Response ต่อหนึ่ง Event
- การ Submit ซ้ำเป็นการ Update Response เดิม
- การแก้ไขข้อมูลของ User หนึ่งต้องไม่กระทบ User อื่น
- บันทึกเวลาที่ส่งคำตอบครั้งแรก
- บันทึกเวลาที่แก้ไขล่าสุด
- หลังบันทึกสำเร็จ Dashboard ต้องแสดงข้อมูลล่าสุด
- เมื่อปิดรับคำตอบ ผู้ใช้ไม่สามารถแก้ไข RSVP, Guest Count หรือ Food Orders ได้
- Payment Status ยังสามารถแก้ไขได้ใน Event สถานะ CLOSED

# 9. Payment Tracking

## 9.1 Overview

Payment Tracking เป็นระบบติดตามสถานะการจ่ายเงินแบบ Self-reported เท่านั้น ระบบไม่มีหน้าที่รับเงิน โอนเงิน หรือยืนยันธุรกรรมทางการเงิน

Organizer สามารถเปิดหรือปิด Payment Tracking ในแต่ละ Event และระบุ Payment Instructions เป็นข้อความได้ตามต้องการ

## 9.2 Payment Status

มีเพียง 2 สถานะ

| Status | Boolean | Display |
|---|---|---|
| UNPAID | false | ยังไม่จ่าย |
| PAID | true | จ่ายแล้ว |

Default: UNPAID

ไม่จำเป็นต้องมี Payment Entity แยกใน MVP สามารถจัดเก็บสถานะใน Event Response ได้

## 9.3 Payment Status Update

Participant สามารถ:

- เปลี่ยนสถานะเป็นจ่ายแล้ว
- เปลี่ยนสถานะกลับเป็นยังไม่จ่าย
- ดูสถานะการจ่ายเงินของตนเอง
- ดูสถานะการจ่ายเงินของ Participant คนอื่นใน Dashboard

Organizer สามารถทำรายการดังกล่าวกับ Response ของตนเองได้เช่นเดียวกัน แต่ไม่มีสิทธิ์แก้ไข Payment Status ของผู้อื่น ไม่ต้องมีการอนุมัติหรือยืนยันจาก Organizer

## 9.4 Automatic Payment Reset

หาก Participant มีสถานะ PAID และยอดค่าอาหารเปลี่ยนแปลง ระบบต้อง Reset สถานะเป็น UNPAID

การตรวจสอบและ Reset ต้องดำเนินการฝั่ง Backend และบันทึกพร้อมกับการเปลี่ยนแปลงรายการอาหาร

| Scenario | Expected Behavior |
|---|---|
| เพิ่มอาหารทำให้ยอดเพิ่ม | Reset เป็น UNPAID |
| ลดอาหารทำให้ยอดลด | Reset เป็น UNPAID |
| Organizer เปลี่ยนราคาและยอดรวมเปลี่ยน | Reset ผู้ที่ได้รับผลกระทบ |
| เปลี่ยนอาหารแต่ยอดรวมที่ทราบครบถ้วนเท่าเดิม | คงสถานะเดิม |
| แก้ไขหมายเหตุอาหารเท่านั้น | คงสถานะเดิม |
| แก้ไขจำนวนคนแต่ไม่กระทบค่าอาหาร | คงสถานะเดิม |
| เปลี่ยน RSVP จาก GOING เป็น MAYBE | Reset เป็น UNPAID |
| เปลี่ยน RSVP จาก GOING เป็น NOT_GOING | Reset เป็น UNPAID |
| เพิ่มหรือลดเมนูที่ไม่ระบุราคา | Reset เป็น UNPAID |
| เปลี่ยนราคา null เป็นตัวเลข หรือกลับกัน ในรายการที่สั่ง | Reset เป็น UNPAID |

กรณีมีเมนูที่ไม่ระบุราคา ระบบใช้แนวทาง Conservative Reset คือ Reset เมื่อรายการหรือจำนวนอาหารที่ไม่ทราบราคาเปลี่ยน หรือความครบถ้วนของข้อมูลราคาเปลี่ยน แม้ยอดเฉพาะรายการที่ทราบราคาจะเท่าเดิม

เหตุผล: ระบบไม่สามารถยืนยันได้ว่ายอดเงินจริงยังเท่าเดิม

## 9.5 Payment Reset Notification

ก่อนบันทึกการแก้ไขรายการอาหารที่ทำให้ Payment Status เปลี่ยน ระบบต้องแจ้ง Participant ให้ทราบ

ตัวอย่าง:

> รายการอาหารหรือยอดค่าอาหารมีการเปลี่ยนแปลง สถานะการจ่ายเงินของคุณจะถูกเปลี่ยนเป็นยังไม่จ่าย กรุณาตรวจสอบและอัปเดตสถานะอีกครั้ง

กรณี Organizer แก้ไขราคาอาหาร:

- แสดงจำนวนผู้ที่ได้รับผลกระทบก่อนยืนยัน
- Reset เฉพาะ Response ที่ยอดเปลี่ยนหรือข้อมูลราคาไม่สามารถยืนยันได้ตามกฎ
- แสดงข้อความแจ้งใน Event เมื่อ Participant กลับมาใช้งาน
- ไม่ส่ง LINE Notification อัตโนมัติใน MVP

## 9.6 Payment Business Rules

- Payment Status มีเพียง PAID และ UNPAID
- ผู้ใช้แก้ไขได้เฉพาะสถานะของตนเอง
- สถานะเป็นข้อมูลที่ผู้เข้าร่วมแจ้งด้วยตนเอง
- ไม่ต้องแนบสลิป
- ไม่ต้องให้ Organizer ยืนยัน
- ไม่ต้องทราบยอดเงินก่อน Mark as Paid
- Payment Summary นับเฉพาะผู้ที่มี RSVP เป็น GOING
- เมื่อปิดรับ RSVP และ Food Orders ยังสามารถแก้ไข Payment Status ได้
- เมื่อ Event เป็น COMPLETED หรือ CANCELLED จะไม่สามารถแก้ไข Payment Status ได้
- บันทึกเวลาที่เปลี่ยนสถานะล่าสุด
- หากปิด Payment Tracking ให้ซ่อนส่วน Payment โดยไม่ลบข้อมูลเดิม
- การ Reset เป็น UNPAID ไม่ได้หมายถึงการคืนเงินหรือยกเลิกธุรกรรมเดิม

# 10. Shared Event Dashboard

## 10.1 Overview

Organizer และ Participant สามารถดู Dashboard เดียวกันได้ โดย Organizer มีปุ่มจัดการ Event เพิ่มเติม

Dashboard แบ่งเป็น 3 Sections:

1. Participants
2. Food Orders
3. Payments

แสดงข้อมูล Event ด้านบน ได้แก่:

- Event Name
- Date & Time
- Restaurant
- Location
- Event Status
- Response Deadline
- จำนวนผู้ตอบรับ
- จำนวนผู้เข้าร่วมจริง
- จำนวนรายการอาหาร

## 10.2 Participant Dashboard

แสดง:

- LINE Display Name
- Profile Picture
- RSVP Status
- Guest Count
- Food Orders
- Last Updated Time

Summary:

- จำนวนบัญชีที่ส่งคำตอบ
- จำนวนบัญชีที่ตอบรับ GOING
- จำนวนบัญชีที่ตอบ MAYBE
- จำนวนบัญชีที่ตอบ NOT_GOING
- จำนวนผู้เข้าร่วมจริงทั้งหมด

ระบบไม่สามารถทราบจำนวนสมาชิก LINE Group ที่ยังไม่ได้ตอบโดยอัตโนมัติ เนื่องจากไม่มีการ Sync รายชื่อสมาชิกกลุ่มใน MVP

## 10.3 Food Order Dashboard

แสดงรายการอาหารแบบ Aggregated Summary

| Menu | Quantity | Known Amount |
|---|---:|---|
| ข้าวผัด | 5 | 400 บาท |
| ข้าวมันไก่ | 3 | 195 บาท |
| ต้มยำกุ้ง | 2 | ไม่ระบุราคา |

Summary:

- Total Food Quantity
- Quantity per Menu
- Known Total Amount
- จำนวนรายการที่ไม่ทราบราคา
- Order Details by Participant

หากมีรายการที่ไม่ทราบราคา ต้องแสดงข้อความว่า Known Total ไม่ใช่ยอดค่าอาหารทั้งหมด

หมายเหตุอาหารที่อาจมีข้อมูลส่วนบุคคลหรือข้อมูลสุขภาพให้แสดงเฉพาะเจ้าของคำตอบและ Organizer เป็นค่าเริ่มต้น

## 10.4 Payment Dashboard

แสดงเฉพาะเมื่อเปิด Payment Tracking

| Participant | Guest Count | Food Amount | Payment Status |
|---|---:|---|---|
| Bank | 2 | 190 บาท | Paid |
| Jane | 1 | 65 บาท | Paid |
| Beam | 3 | ไม่ทราบยอดเต็ม | Unpaid |

Summary:

- จำนวนบัญชีที่จ่ายแล้ว
- จำนวนบัญชีที่ยังไม่จ่าย
- Payment Completion Percentage

Payment Completion Percentage = จำนวนบัญชี GOING ที่มีสถานะ PAID ÷ จำนวนบัญชี GOING ทั้งหมด × 100

หากไม่มีผู้ตอบรับ GOING ให้แสดงว่าไม่มีข้อมูลการชำระเงิน

Payment Status นับตามบัญชี ไม่ใช่จำนวนผู้ติดตาม ไม่จำเป็นต้องแสดงยอดเงินที่ได้รับจริง เพราะระบบไม่สามารถตรวจสอบธุรกรรมได้

## 10.5 Copy Summary

Organizer และ Participant สามารถคัดลอกข้อความสรุปเพื่อนำไปส่งใน LINE Group ได้ รองรับ:

- Copy Event Summary
- Copy Participant List
- Copy Food Summary
- Copy Payment Summary

ข้อความต้องสร้างจากข้อมูลล่าสุด ณ เวลาที่กด Copy และไม่รวมข้อมูลส่วนบุคคลที่ถูกจำกัดสิทธิ์

# 11. Event Lifecycle

| Status | Description |
|---|---|
| DRAFT | ยังไม่เผยแพร่ |
| PUBLISHED | เปิดรับคำตอบ |
| CLOSED | ปิดรับ RSVP และ Food Orders |
| COMPLETED | กิจกรรมเสร็จสิ้น |
| CANCELLED | กิจกรรมถูกยกเลิก |

## 11.1 Allowed Transitions

- DRAFT → PUBLISHED
- PUBLISHED → CLOSED
- CLOSED → PUBLISHED
- CLOSED → COMPLETED
- DRAFT / PUBLISHED / CLOSED → CANCELLED

COMPLETED และ CANCELLED เป็น Terminal Status ใน MVP

## 11.2 Response Deadline

- Organizer สามารถกำหนดวันเวลาปิดรับคำตอบได้
- ระบบต้องปฏิเสธการส่งหรือแก้ไข RSVP และ Food Orders เมื่อถึง Deadline
- Event ต้องแสดงสถานะ CLOSED เมื่อหมดเวลารับคำตอบ
- หากต้องการเปิดรับคำตอบอีกครั้ง ต้องแก้ไข Deadline หรือยกเลิก Deadline เดิม
- Deadline ไม่จำกัดการแก้ไข Payment Status

## 11.3 Event Completion

Organizer สามารถ Complete Event ที่อยู่ในสถานะ CLOSED ได้

หากยังมี Participant ที่มีสถานะ UNPAID ระบบควรแจ้งเตือนก่อน Complete แต่ไม่บังคับว่าทุกคนต้อง Mark as Paid

Event ที่ Complete แล้วจะเป็น Read-only และยังสามารถเปิดดูย้อนหลังหรือ Duplicate ได้

## 11.4 Status & Permissions Matrix

| Action | Draft | Published | Closed | Completed | Cancelled |
|---|---|---|---|---|---|
| Edit Event | Yes | Yes | Limited | No | No |
| Submit RSVP | No | Yes | No | No | No |
| Edit Food Order | No | Yes | No | No | No |
| Update Payment Status | No | Yes | Yes | No | No |
| View Dashboard | Organizer | Yes | Yes | Yes | Yes |
| Duplicate by Organizer | Yes | Yes | Yes | Yes | Yes |

ใน CLOSED สามารถแก้ไขข้อมูลทั่วไปหรือ Deadline ได้ แต่ต้อง Reopen ก่อนเปลี่ยนเมนูหรือราคาที่กระทบ Food Orders

# 12. Consolidated Business Rules

| ID | Business Rule |
|---|---|
| BR-001 | ผู้ใช้ต้อง Login ผ่าน LINE ก่อนเข้าถึงข้อมูล Event |
| BR-002 | หนึ่ง User มีหนึ่ง Response ต่อ Event |
| BR-003 | Role ถูกกำหนดในระดับ Event |
| BR-004 | เฉพาะ Organizer สามารถแก้ไข Event Configuration |
| BR-005 | ผู้ใช้แก้ไขเฉพาะ Response ของตัวเอง |
| BR-006 | Organizer เป็นผู้สร้างเมนูอาหารเท่านั้น |
| BR-007 | Participant เลือกจากเมนูที่กำหนดเท่านั้น |
| BR-008 | ราคาอาหารเป็น Optional |
| BR-009 | ราคา null ไม่เท่ากับราคา 0 |
| BR-010 | จำนวนผู้เข้าร่วมรวมจาก RSVP ที่เป็น GOING เท่านั้น |
| BR-011 | Food Summary รวมเฉพาะ RSVP ที่เป็น GOING |
| BR-012 | จำนวนอาหารไม่จำเป็นต้องเท่ากับจำนวนคน |
| BR-013 | Payment Status มีเพียง Paid และ Unpaid |
| BR-014 | Payment Status เป็น Self-reported |
| BR-015 | Payment Status แก้ไขได้เฉพาะเจ้าของ Response |
| BR-016 | หากยอดค่าอาหารเปลี่ยน ต้อง Reset Payment Status |
| BR-017 | หากรายการที่ไม่ทราบราคาเปลี่ยน ให้ Reset Payment Status |
| BR-018 | ไม่ต้องระบุราคาอาหารก่อน Mark as Paid |
| BR-019 | Organizer และ Participant ดู Shared Dashboard ได้ |
| BR-020 | การปิดรับคำตอบไม่ปิด Payment Tracking |
| BR-021 | Event ที่ Duplicate ต้องไม่มี Response เดิม |
| BR-022 | การแก้ไข Event ที่ Duplicate ไม่กระทบต้นฉบับ |
| BR-023 | ป้องกันการตอบรับเกิน Maximum Participants |
| BR-024 | ป้องกันการสูญหายของข้อมูลจาก Concurrent Updates |
| BR-025 | เมนูที่มี Food Orders ต้องไม่ถูก Hard Delete |
| BR-026 | Completed และ Cancelled Events เป็น Read-only |
| BR-027 | หากปิด Payment Tracking ให้ซ่อน Payment Dashboard |
| BR-028 | Shared Event Link ไม่ได้ยืนยันสมาชิก LINE Group |

# 13. Information Architecture & Screens

| Screen ID | Screen Name | User |
|---|---|---|
| UI-001 | Authentication | All |
| UI-002 | My Events / Home | All |
| UI-003A | Create Event | All Authenticated Users |
| UI-003B | Edit Event | Event Organizer Only |
| UI-004 | Restaurant Configuration | Organizer |
| UI-005 | Menu Configuration | Organizer |
| UI-006 | Event Preview | Organizer |
| UI-007 | Event Published / Share | Organizer |
| UI-008 | Event Details | All |
| UI-009 | RSVP & Guest Count | All |
| UI-010 | Food Ordering | All |
| UI-011 | My Response Summary | All |
| UI-012 | Shared Participant Dashboard | All |
| UI-013 | Shared Food Dashboard | All |
| UI-014 | Shared Payment Dashboard | All |
| UI-015 | Event Management | Organizer |
| UI-016 | Event History | All |
| UI-017 | Error / Closed / Cancelled State | All |

หน้าจอสามารถรวมเป็นหน้าเดียวหรือแบ่งเป็น Steps ได้ตามผลการออกแบบ UX/UI

# 14. Conceptual Data Model

## 14.1 users

| Field | Type | Constraint |
|---|---|---|
| id | UUID | PK |
| line_user_id | String | Unique |
| display_name | String | Required |
| picture_url | String | Nullable |
| created_at | Timestamp | Required |
| updated_at | Timestamp | Required |

## 14.2 events

| Field | Type | Constraint |
|---|---|---|
| id | UUID | PK |
| organizer_id | UUID | FK users |
| source_event_id | UUID | Nullable FK events |
| share_token | String | Unique, Nullable before Publish |
| title | String | Required |
| description | Text | Nullable |
| event_datetime | Timestamp | Required before Publish |
| location_name | String | Nullable |
| location_url | String | Nullable |
| restaurant_name | String | Conditional |
| restaurant_address | Text | Nullable |
| restaurant_map_url | String | Nullable |
| restaurant_contact | String | Nullable |
| response_deadline | Timestamp | Nullable |
| max_participants | Integer | Nullable |
| allow_additional_guests | Boolean | Default true |
| max_guests_per_response | Integer | Nullable |
| enable_food_ordering | Boolean | Default true |
| enable_payment_tracking | Boolean | Default true |
| payment_instructions | Text | Nullable |
| status | Enum | Default DRAFT |
| created_at | Timestamp | Required |
| updated_at | Timestamp | Required |
| published_at | Timestamp | Nullable |
| completed_at | Timestamp | Nullable |
| cancelled_at | Timestamp | Nullable |

## 14.3 menu_items

| Field | Type | Constraint |
|---|---|---|
| id | UUID | PK |
| event_id | UUID | FK events |
| name | String | Required |
| description | Text | Nullable |
| price | Decimal(12,2) | Nullable |
| is_active | Boolean | Default true |
| display_order | Integer | Required |
| created_at | Timestamp | Required |
| updated_at | Timestamp | Required |

## 14.4 event_responses

| Field | Type | Constraint |
|---|---|---|
| id | UUID | PK |
| event_id | UUID | FK events |
| user_id | UUID | FK users |
| rsvp_status | Enum | Required |
| guest_count | Integer | Default 0 |
| is_paid | Boolean | Default false |
| payment_updated_at | Timestamp | Nullable |
| payment_reset_at | Timestamp | Nullable |
| created_at | Timestamp | Required |
| updated_at | Timestamp | Required |

Unique Constraint: `event_id + user_id`

## 14.5 food_orders

| Field | Type | Constraint |
|---|---|---|
| id | UUID | PK |
| response_id | UUID | FK event_responses |
| menu_item_id | UUID | FK menu_items |
| quantity | Integer | Greater than 0 |
| notes | Text | Nullable |
| created_at | Timestamp | Required |
| updated_at | Timestamp | Required |

Unique Constraint: `response_id + menu_item_id`

## 14.6 Relationship Summary

- users 1:N events
- users 1:N event_responses
- events 1:N event_responses
- events 1:N menu_items
- event_responses 1:N food_orders
- menu_items 1:N food_orders

Food Amount คำนวณจากราคาเมนูและจำนวนอาหาร

เมื่อมีการเปลี่ยนราคา Backend ต้องเปรียบเทียบยอดก่อนและหลังเปลี่ยนแปลง และดำเนินการ Payment Reset ภายใน Database Transaction เดียวกัน

## 14.7 Physical Data Mapping — Cloudflare D1

Section 14.1–14.6 เป็น Conceptual Data Model; Physical Schema บน D1 (SQLite) ใช้ Drizzle ORM และ SQL Migrations ดังนี้:

| Logical Type | D1 Physical Type / Constraint |
|---|---|
| UUID / String | TEXT; UUID สร้างฝั่ง Backend; Foreign Key และ Unique Constraint ตาม Model |
| Timestamp | INTEGER (UTC Unix epoch milliseconds) และแปลงเมื่อแสดงผล |
| Boolean | INTEGER (0/1) พร้อม CHECK Constraint |
| Enum | TEXT พร้อม CHECK Constraint ตามค่าที่อนุญาต |
| Decimal Price | INTEGER `price_satang` แบบ Nullable; 1 บาท = 100 สตางค์; CHECK ไม่ติดลบ |
| Integer / Guest Count / Quantity | INTEGER พร้อม CHECK Constraint ตาม Business Rules |

- รักษาความแตกต่างระหว่างราคา null และ 0; API แปลงราคาเป็นหน่วยบาทแบบ exact decimal (รูปแบบ serialization ให้กำหนดใน API Specification) และ Backend คำนวณด้วย Integer Satang เท่านั้น พร้อมตรวจสอบช่วงค่าที่ปลอดภัย
- Index อย่างน้อยสำหรับ `events.organizer_id`, `menu_items.event_id`, `event_responses.event_id`, `event_responses.user_id`, `food_orders.menu_item_id` และ Unique Constraints ที่กำหนดแล้ว; ตรวจสอบ Query Plan สำหรับ Dashboard และ My Events
- เพิ่ม Technical Metadata สำหรับ Optimistic Concurrency เช่น `events.revision` และ `event_responses.payment_revision` (INTEGER) เพื่อใช้ตรวจจับข้อมูลล้าสมัยตาม Section 17.6; ไม่ใช่การเพิ่ม Feature ให้ผู้ใช้
- Session Store หากจำเป็นเป็น Technical Table แยกจาก 5 Core Business Tables; รายละเอียด Session Lifecycle และ Physical Schema ยืนยันใน TDD

# 15. Proposed API Requirements

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /api/auth/line | LINE Authentication |
| GET | /api/me | Current User |
| GET | /api/events | My Events |
| POST | /api/events | Create Event |
| GET | /api/events/:id | Event Details |
| PATCH | /api/events/:id | Update Event |
| POST | /api/events/:id/publish | Publish |
| POST | /api/events/:id/duplicate | Duplicate |
| POST | /api/events/:id/close | Close Responses |
| POST | /api/events/:id/reopen | Reopen Responses |
| POST | /api/events/:id/complete | Complete Event |
| POST | /api/events/:id/cancel | Cancel Event |
| GET | /api/events/:id/menu | Get Menu |
| POST | /api/events/:id/menu | Create Menu Item |
| PATCH | /api/events/:id/menu/:menuId | Update Menu |
| GET | /api/events/:id/my-response | Get Own Response |
| PUT | /api/events/:id/my-response | Create / Update Own Response |
| PATCH | /api/events/:id/my-payment | Update Own Payment Status |
| GET | /api/events/:id/dashboard | Shared Dashboard |
| GET | /api/events/:id/summary | Summary for Sharing |
| GET | /api/events/share/:token | Resolve Event Share Link |

API เป็น Proposed Contract สำหรับใช้ประกอบ Technical Design โดยทุก Endpoint ที่เกี่ยวข้องกับข้อมูล Event ต้องตรวจสอบ Authentication และ Authorization ฝั่ง Server

# 16. Non-Functional Requirements

## 16.1 Performance

- Mobile-first และลดเวลาโหลดหน้า
- เป้าหมายหน้า Event โหลดภายใน 3 วินาทีภายใต้เครือข่ายปกติ
- เป้าหมายการบันทึก Response ภายใน 2 วินาทีที่ Backend ภายใต้โหลดทดสอบที่กำหนด
- รองรับผู้ใช้หลายคน Submit พร้อมกัน
- Dashboard แสดงข้อมูลล่าสุดเมื่อ Reload, Refresh หรือกลับเข้าหน้า
- ไม่จำเป็นต้องใช้ WebSocket ใน MVP

## 16.2 Reliability

- ใช้ Database Unique Constraint ป้องกัน Duplicate Response
- ใช้ D1 Atomic Batch / SQL Constraints สำหรับ Response และ Food Orders ตาม Section 17.6
- ใช้ Transactional Capacity Check ป้องกันจำนวนคนเกิน Limit
- Payment Reset ต้อง Atomic กับการแก้ไขยอดอาหาร
- ป้องกัน Stale Payment Update กรณีค่าอาหารเปลี่ยนพร้อมกับการ Mark as Paid
- มี Error Handling และ Retry ที่เหมาะสม
- ไม่แสดงข้อความบันทึกสำเร็จก่อน Backend ยืนยัน
- ใช้ D1 Time Travel และทดสอบ Database Recovery ตาม Section 17.7

## 16.3 Security

- HTTPS Only
- Verify LINE Token ฝั่ง Backend
- ไม่เชื่อ User ID ที่ส่งจาก Frontend โดยตรง
- Server-side Authorization
- ป้องกันการแก้ไข Response ของผู้อื่น
- ป้องกันการแก้ไข Event โดยผู้ไม่มีสิทธิ์
- Validate Input
- ป้องกัน SQL Injection และ XSS
- ใช้ Share Token ที่คาดเดาได้ยาก
- Rate Limiting สำหรับ API ที่สำคัญ
- ไม่เปิดเผย LINE User ID บน Shared Dashboard

## 16.4 Privacy

- เก็บข้อมูลผู้ใช้เท่าที่จำเป็น
- ไม่เก็บรหัสผ่าน LINE
- ไม่เก็บข้อมูลบัตรเครดิตหรือธุรกรรมการโอนเงิน
- แจ้งผู้ใช้ว่าชื่อ รูปโปรไฟล์ RSVP รายการอาหาร และ Payment Status สามารถแสดงให้สมาชิกที่เข้าถึง Event เห็นได้
- จำกัดการแสดงข้อมูลเกี่ยวกับการแพ้อาหารหรือหมายเหตุละเอียดอ่อน
- มี Privacy Notice
- กำหนด Data Retention และกระบวนการลบข้อมูลก่อน Public Release

## 16.5 Usability

- รองรับภาษาไทย
- รองรับ LINE LIFF Browser
- รองรับ Smartphone ทั้ง iOS และ Android
- รองรับ External Browser ตามความสามารถของ Platform
- ไม่ต้องติดตั้งแอปพลิเคชันเพิ่ม
- ใช้ UI Components ที่เข้าใจง่าย
- รองรับ Loading, Empty, Error และ Success States
- แสดงสถานะ Paid / Unpaid ด้วยข้อความ ไม่ใช้สีเพียงอย่างเดียว

## 16.6 Accessibility

- Touch Targets เหมาะสมกับ Mobile
- ข้อความอ่านง่าย
- Contrast เพียงพอ
- Form Fields มี Label
- แสดง Validation Error ชัดเจน

## 16.7 Date & Currency

- ใช้ Asia/Bangkok เป็น Default Timezone
- จัดเก็บ Timestamp ใน UTC
- แสดงวันเวลาใน Timezone ของ Event
- รองรับ THB ใน MVP
- ใช้ Integer Satang สำหรับจัดเก็บและคำนวณเงินใน D1; แปลงหน่วยบาทที่ API / UI โดยรักษาความแม่นยำ
- หลีกเลี่ยง Floating-point Arithmetic สำหรับราคาอาหาร

# 17. Technical Architecture — Cloudflare Native Stack (Selected)

## 17.1 Platform

ใช้ LINE LIFF ร่วมกับ Mobile-first Web Application

เริ่มต้นด้วย LINE Login Channel สำหรับ MVP หากยังไม่ได้รับอนุมัติให้สร้าง LINE MINI App Channel ในประเทศไทย

แยก LINE Integration ออกจาก Core Business Logic เพื่อรองรับ LINE MINI App ในอนาคต

## 17.2 Selected Technology Stack — Option B

| Layer | Technology |
|---|---|
| Frontend | React + Vite + TypeScript (Mobile-first SPA) |
| UI | Tailwind CSS + shadcn/ui |
| LINE Integration | LIFF SDK |
| Authentication | LINE Login + Backend Session |
| Backend | Hono + TypeScript |
| Runtime & Hosting | Cloudflare Workers |
| Frontend Hosting | Cloudflare Workers Static Assets |
| Database | Cloudflare D1 (SQLite-based relational database) |
| ORM | Drizzle ORM (D1 driver) |
| Schema & Migrations | Drizzle Kit + Wrangler D1 SQL Migrations |
| Deployment CLI | Wrangler |
| Source Code | GitHub Private Repository |
| CI/CD | Cloudflare Workers Builds + GitHub PR Quality Checks |
| DNS / HTTPS | Cloudflare DNS + Workers Custom Domain / Managed HTTPS |
| Secret Management | Cloudflare Workers Secrets |
| Monitoring | Workers Observability / Logs + D1 Metrics |
| Object Storage | Cloudflare R2 — Post-MVP เมื่อมีการอัปโหลดรูปภาพ |

Cloudflare Native Stack เป็น Technical Stack ที่เลือกสำหรับ MVP แทน Next.js / Vercel / PostgreSQL / Supabase / Prisma จาก v1.0 ไม่ต้องจัดหา VPS หรือ Database Hosting แยกต่างหาก โดย React + Vite เหมาะกับ LINE-first SPA ที่ไม่ต้องพึ่ง SSR/SEO สำหรับ Core Workflow และ Hono ทำงานบน Workers Runtime โดยตรง

## 17.3 Architecture Principles

- Modular Monolith, Single Repository และหนึ่ง Full-stack Worker ต่อ Environment
- React SPA และ Hono API ให้บริการผ่าน Origin เดียวกัน; Static Assets ใช้ Cloudflare CDN
- แยก Core Business Logic ออกจาก UI, Hono Routes, D1 Repository และ LINE Integration Adapter
- Relational Database, Server-side Business Rules และ Atomic Writes สำหรับ Critical Operations
- Backend ไม่พึ่งพา In-memory Session / Lock ข้าม Requests เพราะ Worker Instances กระจายตัว
- ไม่ต้องใช้ Microservices, Redis, KV, Queues, Durable Objects, Containers หรือ Cron Triggers ใน Core MVP; พิจารณาเพิ่มเมื่อมี Use Case ที่พิสูจน์แล้ว

## 17.4 Deployment & Infrastructure Strategy

### Deployment Mapping

| Component | Deploy / Configure At |
|---|---|
| React SPA + LIFF SDK | Workers Static Assets ใน Worker เดียวกับ Backend |
| Hono API (`/api/*`) | Cloudflare Workers |
| Database | Cloudflare D1 ผ่าน `DB` Binding จาก Worker เท่านั้น |
| Source Code & Pull Requests | GitHub Private Repository |
| LINE Login / LIFF App | LINE Developers Console (แยก Test / Production) |
| DNS & TLS | Cloudflare; ใช้ HTTPS Endpoint แบบคงที่ต่อ Environment |

ตั้งค่า Wrangler ให้ SPA รองรับ Deep Link และ Refresh ผ่าน `not_found_handling = "single-page-application"` และให้ `/api/*` เข้า Worker ก่อน Static Asset Fallback (`run_worker_first`) เพื่อให้ API Errors ไม่ถูกแทนที่ด้วย HTML หน้า SPA

Worker ตรวจสอบ LINE ID Token กับ LINE ฝั่ง Backend และออก Session ของระบบเอง เช่น Secure, HttpOnly Cookie พร้อม CSRF Protection สำหรับ State-changing Requests; ไม่เก็บ LINE Channel Secret หรือ Session Signing Secret ใน Frontend Bundle

Public LIFF ID สามารถอยู่ใน Frontend Configuration ได้; Secrets และ Credentials เก็บแยกตาม Environment ผ่าน Workers Secrets และ CI Secret Store โดยใช้ Least-privilege API Token สำหรับ Deployment / Migration เท่านั้น

### Environment Strategy

| Component | Development | Staging / UAT | Production |
|---|---|---|---|
| Worker | Local Vite / Wrangler | gathering-staging | gathering-prod |
| Database | Local D1 | gathering-db-staging | gathering-db-prod |
| Git Branch | feature/* | develop | main |
| LINE Login / LIFF | Test (HTTPS Tunnel หากจำเป็น) | Test Channel / LIFF | Production Channel / LIFF |
| Data | Mock / Synthetic | Test Data | Real User Data |
| URL (ตัวอย่าง) | localhost:5173 | staging.gathering.example.com | gathering.example.com |

- ชื่อ Resource, Branch และ Domain เป็น Implementation Defaults; URL ข้างต้นเป็นตัวอย่าง ไม่ใช่ Domain ที่จดทะเบียนแล้ว
- แยก D1 Database, Worker Bindings และ Runtime Secrets ของ Staging กับ Production อย่างเด็ดขาด; Preview Builds ต้องไม่เชื่อม Production D1 และไม่ใช้ Production Credentials
- ใช้ Stable HTTPS Endpoint สำหรับ LIFF; สามารถใช้ `workers.dev` ในช่วงเริ่มต้น และกำหนด Custom Domain ก่อน Public Release ตามความเหมาะสม
- Worker ทำงานบน Cloudflare Global Network; D1 ใช้ Location Hint `apac` สำหรับกลุ่มผู้ใช้หลักในประเทศไทย ทั้งนี้ Hint ไม่รับประกันประเทศหรือ Data Center ที่จัดเก็บข้อมูล ต้องตรวจสอบ Data Location และ Privacy Requirements ก่อน Public Release
- ปิด Read Replication ใน MVP และไม่ Cache ข้อมูล Event, RSVP, Food Order หรือ Payment ที่ต้องแสดงข้อมูลล่าสุด; API ที่มีข้อมูลผู้ใช้ใช้ `Cache-Control: private, no-store`

## 17.5 CI/CD & Database Migration

1. Developer สร้าง Feature Branch และ Pull Request บน GitHub
2. CI ตรวจ Lint, Type Check, Unit Tests, Integration Tests และ Production Build
3. Merge เข้า `develop` เพื่อ Build / Deploy Staging ผ่าน Workers Builds และรัน Migration ของ Staging ก่อนทดสอบ UAT
4. ก่อน Merge เข้า `main` ต้องผ่าน UAT, Security Tests, Concurrency Tests และ Release Approval ผ่าน Branch Protection หรือ Release Checklist ตามความสามารถของ GitHub Plan
5. Release Pipeline ตรวจ Target D1 Database และใช้ Migration ที่ผ่านการทดสอบแล้วกับ Production ก่อน Deploy Worker รุ่นใหม่ (ควบคุมสิทธิ์และไม่รัน Migration จาก Preview)
6. Deploy ผ่าน Workers Builds / Wrangler; ทำ Smoke Test สำหรับ LINE Login, Create / Share Event, RSVP และ Dashboard พร้อมตรวจ Error Logs
7. หาก Release มีปัญหา ให้ Rollback Worker Version เมื่อ Schema ยัง Compatible; หาก Schema / Data เสียหาย ให้ใช้ Recovery Procedure ใน Section 17.7

Database Migration Rules:

- ใช้ Drizzle Kit Generate SQL Migrations, Review และ Commit เข้า Repository; กำหนด `migrations_dir` / `migrations_pattern` ใน Wrangler ให้ตรงกับโครงสร้างไฟล์
- ใช้ Wrangler เป็นช่องทาง Apply Migration เดียว เช่น `npx wrangler d1 migrations apply gathering-db-staging --remote --env staging` และคำสั่งที่ระบุ Production Database / Environment อย่างชัดเจนสำหรับ Production
- ทดสอบ Local D1 และ Staging ก่อนทุก Production Migration; ห้ามใช้ Schema Push ที่ไม่ได้ Review หรือรัน Migration จาก Application Requests
- ใช้ Backward-compatible Migration (Expand / Contract) เมื่อทำได้ เพื่อให้ Worker รุ่นก่อนหน้าและรุ่นใหม่ทำงานร่วมกับ Schema ระหว่าง Release และ Rollback ได้

## 17.6 D1 Transaction & Concurrent Update Strategy

D1 ใช้ SQLite และรองรับ Atomic Batch ผ่าน `env.DB.batch()`; ทุก Statement ใน Batch เดียวกันต้อง Commit หรือ Rollback ร่วมกัน ไม่ใช้ Interactive Transaction ที่พึ่ง `BEGIN` / `COMMIT` จาก Application หรือ PostgreSQL-specific Row Locks

Implementation Requirements:

- ใช้ Unique Constraint (`event_id`, `user_id`) และ Atomic Upsert สำหรับ RSVP; การเปลี่ยน Response และ Food Orders ที่เกี่ยวข้องต้องอยู่ใน Atomic Batch เดียวกัน
- การตรวจ Maximum Participants, Deadline, Event Status, Ownership และ Menu Validity ที่มีผลต่อการเขียน ต้องตรวจจากสถานะล่าสุดใน Atomic Operation; ใช้ Conditional SQL / Constraints / Triggers ตาม Technical Design และต้อง Abort ทั้ง Batch เมื่อ Guard ไม่ผ่าน (การ UPDATE ได้ 0 Rows อย่างเดียวไม่ถือเป็น Rollback)
- หากต้องอ่านข้อมูลเพื่อคำนวณก่อน Write Batch ให้ใช้ Event Revision / Optimistic Concurrency Guard ที่ตรวจใน Batch; Critical Writes ที่เปลี่ยนสถานะที่เกี่ยวข้องต้องเพิ่ม Revision ด้วย เพื่อป้องกันการใช้ Snapshot เก่า
- การเปลี่ยนราคา / Food Orders ต้องคำนวณยอดก่อนและหลัง และ Reset Payment ตาม Section 9 ภายใน Atomic Operation เดียวกัน รวมถึง Conservative Reset เมื่อรายการที่ไม่ทราบราคาเปลี่ยน; ไม่แบ่งงานเป็นหลาย Batch ที่ Commit บางส่วนได้
- Mark as Paid ต้องใช้ Payment Revision ที่ Client เห็นล่าสุด และตรวจสอบแบบ Atomic กับการบันทึก Payment; หากข้อมูลยอดหรือเงื่อนไขที่ทำให้ Payment Reset เปลี่ยน ให้ปฏิเสธ Stale Update และให้ผู้ใช้ Refresh / ยืนยันใหม่
- หลีกเลี่ยง In-memory Locks ใน Worker; ใช้ Database Constraints และ Atomic Operations เป็นแหล่งควบคุม Consistency
- หากพบ Conflict ให้แสดง Error ที่เข้าใจง่ายและโหลดข้อมูลล่าสุด; Retry เฉพาะกรณีปลอดภัยและไม่สร้างผลข้างเคียงซ้ำ
- ทดสอบ Batch Size, Query Limits, CPU Time และกรณี Organizer เปลี่ยนราคาเมนูที่มีผู้สั่งหลายคน; หากไม่สามารถคง Atomicity ภายใต้ Limits ได้ ต้องปรับ Technical Design หรือทบทวน Stack ก่อน Release โดยไม่ลด Business Rules เดิม
- Response Deadline ใช้ Effective Status จากเวลา Backend และตรวจในทุก Read / Write ที่เกี่ยวข้อง; ไม่ต้องมี Cron Job ใน MVP และต้องแสดง CLOSED เมื่อเลย Deadline ตาม Section 11.2

## 17.7 Monitoring, Backup & Recovery

- เปิด Workers Observability และติดตาม Request Errors, Latency, CPU Usage, D1 Rows Read / Written, Storage และ Usage Limits; ห้าม Log LINE Token, Session Secret, Payment Instructions หรือข้อมูลส่วนบุคคลละเอียดอ่อนโดยไม่จำเป็น
- เปิดการแจ้งเตือนด้าน Usage / Error ตามความสามารถของ Plan และกำหนดผู้รับผิดชอบตรวจสอบก่อน Public Release
- ใช้ D1 Time Travel สำหรับ Point-in-time Recovery (7 วันบน Free / 30 วันบน Paid ตามเอกสาร ณ วันที่อัปเดต) และบันทึก Recovery Bookmark ก่อน Migration ที่มีความเสี่ยง
- กำหนด Recovery Procedure: ระงับ Writes, ระบุจุด Recovery, Restore D1, ตรวจ Schema / Data Integrity, ตรวจ Worker Compatibility และเปิดระบบเมื่อ Smoke Test ผ่าน
- Worker Rollback ไม่ย้อน Database Schema หรือ Data โดยอัตโนมัติ; การ Restore อาจสูญเสีย Writes หลังจุด Recovery ต้องประเมินและแจ้งผู้ได้รับผลกระทบ
- ทดสอบ Restore บน Non-production ก่อน Public Release; กำหนด RPO / RTO, Data Retention และความจำเป็นของ Encrypted Export เพิ่มเติมใน TDD

## 17.8 Infrastructure Cost & Scaling

| Service | Development / Prototype | Production Baseline |
|---|---|---|
| Workers + Static Assets | Workers Free | Workers Paid (เริ่มต้น USD 5/เดือน) |
| D1 | Included ภายใน Free Quota | Included ภายใน Paid Quota |
| GitHub | Free ตามเงื่อนไข Plan | Free ตามเงื่อนไข Plan |
| Domain | workers.dev / Existing Domain | Custom Domain ตามราคาจริง (ถ้ามี) |
| R2 / Queues / KV / Durable Objects | ไม่ใช้ | ไม่ใช้ใน Core MVP |

- เริ่มพัฒนาด้วย Free Plan; แนะนำ Workers Paid สำหรับ Public Production เพื่อเพิ่ม Resource Limits และระยะ Recovery โดย D1 อยู่ใน Plan เดียวกัน ไม่ต้องสมัคร Database Provider แยก
- ประมาณการ Baseline USD 5/เดือน (ประมาณ 170 บาท/เดือนที่อัตราสมมติ 34 บาท/USD); ไม่รวมภาษี Domain ค่า LINE Services หากมี ค่าใช้เกิน Quota หรือบริการเสริม และไม่ใช่การรับประกันค่าใช้จ่ายจริง
- ตรวจ Quotas / Pricing ล่าสุดก่อน Release; ใช้ Indexes, Pagination และ Query Aggregation เพื่อลด Rows Read; ตรวจสอบ Per-database Limits และ CPU Limits จาก Load Test

## 17.9 Technical Proof of Concept — Release Gates

ก่อนเริ่มพัฒนาเต็มรูปแบบให้ Validate บน Cloudflare Staging อย่างน้อย:

1. LINE Authentication และ LIFF Deep Link / Share Link บน LINE Browser iOS / Android และ External Browser ที่รองรับ
2. Concurrent RSVP / Guest Count: ผู้ใช้หลายคน Submit พร้อมกัน โดยไม่สร้าง Duplicate Response, ไม่เกิน Capacity และไม่มีข้อมูลสูญหาย
3. Automatic Payment Reset: เปลี่ยน Food Order / Menu Price พร้อม Mark as Paid รวมถึงกรณีราคา null และ Batch Failure ต้องไม่เกิด Partial Update
4. D1 Migration, Worker Rollback, Recovery และ Environment Isolation

หาก POC ไม่ผ่าน ต้องปรับ Technical Design และทดสอบซ้ำก่อน Release; Cloudflare Native เป็น Stack ที่เลือกแล้ว แต่ผลการทดสอบจริงยังไม่ทราบ

## 17.10 Technical References

เอกสารอ้างอิงสำหรับ Technical Design และตรวจสอบข้อจำกัดของ Platform (ตรวจสอบ 8 December 2026):

- [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/) / [SPA Routing](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/)
- [D1 Database API — Batch / Sessions](https://developers.cloudflare.com/d1/worker-api/d1-database/)
- [D1 Limits](https://developers.cloudflare.com/d1/platform/limits/) / [Data Location](https://developers.cloudflare.com/d1/configuration/data-location/)
- [D1 Time Travel and Backups](https://developers.cloudflare.com/d1/reference/time-travel/)
- [Drizzle ORM — Cloudflare D1](https://orm.drizzle.team/docs/sqlite/connect-cloudflare-d1) / [D1 Migrations](https://developers.cloudflare.com/d1/reference/migrations/)
- [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) / [Workers Pricing](https://developers.cloudflare.com/workers/platform/pricing/) / [D1 Pricing](https://developers.cloudflare.com/d1/platform/pricing/)

# 18. Acceptance Criteria

| ID | Scenario | Expected Result |
|---|---|---|
| AC-001 | Login ผ่าน LINE สำเร็จ | เข้าสู่ Event หรือ Home ได้ |
| AC-002 | User เดิม Login อีกครั้ง | ไม่สร้าง User ซ้ำ |
| AC-003 | ผู้ใช้ที่ Login แล้วสร้าง Event (รวมถึง Participant ของ Event อื่น) | บันทึก Draft ได้และผู้สร้างเป็น Organizer ของ Event ใหม่ |
| AC-004 | Publish ข้อมูลไม่ครบ | แสดง Validation Error |
| AC-005 | Publish สำเร็จ | ได้ Unique Event Link |
| AC-006 | แชร์ Event Link | Participant เปิดและตอบรับได้ |
| AC-007 | เพิ่มเมนูโดยไม่ใส่ราคา | บันทึกได้ |
| AC-008 | เพิ่มเมนูราคา 0 บาท | แสดง 0 บาทอย่างถูกต้อง |
| AC-009 | Participant เลือกอาหาร | บันทึกเมนูและจำนวนได้ |
| AC-010 | Participant เพิ่มเมนูเอง | ระบบไม่อนุญาต |
| AC-011 | User หลายคน Submit พร้อมกัน | ข้อมูลทุกคนถูกบันทึก |
| AC-012 | User Submit ซ้ำ | Update Response เดิม |
| AC-013 | แก้ไข Response ผู้อื่น | ระบบปฏิเสธ |
| AC-014 | ตอบรับ 2 คนและ 3 คน | Dashboard แสดง 5 คนจาก 2 บัญชี |
| AC-015 | จำนวนคนเกิน Limit | ระบบไม่อนุญาต |
| AC-016 | เลือกอาหารที่มีราคาครบ | คำนวณยอดรวมถูกต้อง |
| AC-017 | เลือกอาหารที่ไม่มีราคา | แสดงยอดไม่ครบถ้วนอย่างถูกต้อง |
| AC-018 | Participant เปิด Dashboard | ดูข้อมูลของกลุ่มได้ |
| AC-019 | Mark as Paid | สถานะเปลี่ยนเป็น PAID |
| AC-020 | Mark as Unpaid | สถานะเปลี่ยนเป็น UNPAID |
| AC-021 | Mark as Paid โดยไม่มีราคา | ทำรายการได้ |
| AC-022 | เพิ่มอาหารหลัง PAID จนยอดเปลี่ยน | Reset เป็น UNPAID |
| AC-023 | ลดอาหารหลัง PAID จนยอดเปลี่ยน | Reset เป็น UNPAID |
| AC-024 | แก้ไขหมายเหตุหลัง PAID | สถานะยังเป็น PAID |
| AC-025 | เปลี่ยนเมนูที่มีราคาครบแต่ยอดเท่าเดิม | สถานะยังเป็น PAID |
| AC-026 | เปลี่ยนจำนวนเมนูที่ไม่มีราคา | Reset เป็น UNPAID |
| AC-027 | Organizer เปลี่ยนราคาเมนู | Reset เฉพาะ Response ที่ได้รับผลกระทบ |
| AC-028 | แก้ไข Payment Status ของคนอื่น | ระบบปฏิเสธ |
| AC-029 | เปลี่ยน RSVP เป็น NOT_GOING | ไม่นับคน อาหาร และ Payment ใน Summary |
| AC-030 | ปิดรับคำตอบ | ไม่สามารถแก้ไข RSVP และ Food Orders |
| AC-031 | Mark as Paid หลัง CLOSED | ทำรายการได้ |
| AC-032 | หมด Response Deadline | Backend ปฏิเสธ Response Update |
| AC-033 | Reopen Event | Participant กลับมาแก้ไขคำตอบได้ |
| AC-034 | Duplicate Event | Copy ร้านและเมนูโดยไม่มี Participant เดิม |
| AC-035 | แก้ไข Event ที่ Duplicate | Event ต้นฉบับไม่เปลี่ยน |
| AC-036 | Copy Summary | ได้ข้อมูลล่าสุดตามสิทธิ์ |
| AC-037 | Complete Event | Event กลายเป็น Read-only |
| AC-038 | Cancel Event | แสดงสถานะ Cancelled และปิดการแก้ไข |
| AC-039 | ปิด Payment Tracking | ไม่แสดง Payment Dashboard |
| AC-040 | ปิดใช้งานเมนูที่มีผู้สั่ง | รายการเดิมไม่สูญหาย |
| AC-041 | ราคาเปลี่ยนพร้อม Mark as Paid | ระบบไม่บันทึกสถานะจ่ายแล้วจากยอดเก่า |
| AC-042 | ผู้ใช้ไม่มี Event Access | ไม่สามารถเข้าถึง Dashboard |
| AC-043 | Duplicate Event | ได้ Event ID และ Share Link ใหม่เมื่อ Publish |
| AC-044 | เปิด / Refresh Event Deep Link บน Cloudflare | SPA โหลดหน้าที่ถูกต้องและ API ไม่ถูก SPA Fallback |
| AC-045 | Concurrent RSVP จนถึง Maximum Participants | ยอดรวมไม่เกิน Limit และ Response ที่ไม่ผ่านไม่เกิด Partial Write |
| AC-046 | D1 Batch ล้มเหลวระหว่างเปลี่ยนราคาและ Reset Payment | ราคาและสถานะ Payment ทั้งหมด Rollback ร่วมกัน |
| AC-047 | Mark as Paid ด้วย Payment Revision เก่า | Backend ปฏิเสธและให้ผู้ใช้ตรวจสอบข้อมูลล่าสุด |
| AC-048 | Deploy / Migration Staging หรือ Preview | ไม่เข้าถึงหรือแก้ไข Production Database |
| AC-049 | Worker Rollback / D1 Recovery Drill | กู้คืนตามขั้นตอนที่กำหนดและผ่าน Data Integrity / Smoke Tests |
| AC-050 | เปลี่ยนราคา null / 0 หรือราคาที่มีเศษสตางค์ | เก็บและคำนวณค่าได้ถูกต้องโดยไม่ใช้ Floating-point Arithmetic |

# 19. Success Metrics

| Metric | Proposed Target |
|---|---|
| Event Creation Time | ไม่เกิน 2 นาที สำหรับ Event พื้นฐาน |
| RSVP Completion Time | ไม่เกิน 1 นาที |
| RSVP Form Completion Rate | อย่างน้อย 80% ของผู้ที่เริ่มตอบ |
| Data Loss from Concurrent Updates | 0 Cases |
| Duplicate Responses | 0 Cases |
| Unauthorized Response Modification | 0 Cases |
| Food Summary Accuracy | 100% ตามข้อมูลที่บันทึก |
| Payment Reset Accuracy | 100% ตาม Business Rules |
| Manual Summary Time Reduction | อย่างน้อย 80% |
| Organizer Repeat Usage | อย่างน้อย 50% ภายใน 30 วัน |

ตัวเลขทั้งหมดเป็น Proposed Targets สำหรับทดสอบกับผู้ใช้งานจริง ไม่ใช่ผลลัพธ์ที่วัดได้แล้ว

# 20. Product Analytics

ระบบควรเก็บ Product Events ขั้นพื้นฐาน ได้แก่:

- login_success
- event_created
- event_published
- event_duplicated
- event_link_shared
- event_opened
- rsvp_submitted
- response_updated
- food_order_updated
- payment_status_updated
- payment_status_reset
- dashboard_viewed
- summary_copied
- event_closed
- event_reopened
- event_completed

ไม่ควรส่งรายละเอียดอาหาร ข้อมูลสุขภาพ ข้อมูลบัญชีธนาคาร หรือ LINE User ID ไปยัง Third-party Analytics โดยไม่จำเป็น

# 21. Risks & Dependencies

| Risk | Mitigation |
|---|---|
| LINE Platform Policy เปลี่ยนแปลง | แยก LINE Integration ออกจาก Business Logic |
| LINE MINI App Approval | ใช้ LINE Login + LIFF สำหรับ MVP หากยังไม่ได้รับอนุมัติ |
| Event Link ถูกส่งต่อ | ใช้ Share Token และแจ้ง Shared Visibility ชัดเจน |
| ผู้ใช้ Submit พร้อมกัน | Unique Constraint และ Transaction |
| ราคาอาหารไม่ครบ | แสดง Known Subtotal แยกจากยอดเต็ม |
| Paid Status ไม่ตรงกับเงินจริง | แสดงว่าเป็น Self-reported |
| ราคาเปลี่ยนหลังผู้ใช้จ่าย | Automatic Payment Reset |
| เมนูถูกลบหลังมีผู้สั่ง | Soft Disable แทน Hard Delete |
| Organizer แก้ราคาโดยไม่ตั้งใจ | Preview ผลกระทบก่อนบันทึก |
| ข้อมูลสมาชิก LINE Group ไม่ครบ | แสดงเฉพาะผู้ที่ส่ง RSVP จริง |
| Scope Creep | แยก Core MVP ออกจาก Future Features |
| D1 / Workers Resource Limits และ Concurrent Writes | Atomic Batch, Constraints, Indexes, POC และ Load Test ตาม Section 17 |
| Migration / Rollback กระทบ Production Data | แยก Environment, Review Migration, Backward-compatible Schema และ Time Travel Recovery Drill |
| Cloudflare Data Location ไม่รับประกันประเทศจาก Location Hint | ตรวจสอบ Data Location, Privacy และ Cross-border Data Requirements ก่อน Public Release |
| Usage เกิน Quota / ค่าใช้จ่ายสูงขึ้น | ตรวจ Metrics, Usage Alerts และปรับ Query / Plan ตามการใช้งานจริง |

# 22. Release Roadmap

## Milestone 1 — Foundation

- GitHub Repository, React + Vite + Hono Project Setup
- Cloudflare Workers / D1 / Drizzle / Wrangler Setup
- Database Schema & SQL Migrations
- Dev / Staging / Production Configuration
- Technical POC — LINE Login, Concurrent RSVP, Payment Reset
- LINE Authentication
- User Profile
- Session Management
- Event Authorization

## Milestone 2 — Organizer Experience

- My Events
- Create / Edit Event
- Restaurant Configuration
- Menu Management
- Preview & Publish
- Event Sharing
- Duplicate Event

## Milestone 3 — Participant Experience

- Event Details
- RSVP
- Guest Count
- Food Selection
- Food Amount Calculation
- Response Management

## Milestone 4 — Shared Dashboard & Payment

- Participant Dashboard
- Food Dashboard
- Paid / Unpaid Status
- Payment Dashboard
- Automatic Payment Reset
- Copy Summary

## Milestone 5 — Release Readiness

- Event Lifecycle
- Deadline Management
- Event History
- Security Testing
- Concurrent Update Testing
- Mobile Compatibility Testing
- User Acceptance Testing
- Cloudflare Migration / Rollback & Recovery Drill
- Production Deployment via Workers Builds

# 23. Definition of Done — MVP

MVP ถือว่าพร้อม Release เมื่อ:

- Must Have Features ทั้งหมดพร้อมใช้งาน
- Acceptance Criteria ที่เกี่ยวข้องผ่านการทดสอบ
- Organizer สามารถสร้างและแชร์ Event ผ่าน LINE ได้
- Participant สามารถตอบรับและเลือกอาหารได้
- ไม่มีข้อมูลสูญหายจากการ Submit พร้อมกัน
- Dashboard แสดงจำนวนคนและอาหารอย่างถูกต้อง
- Organizer และ Participant สามารถดู Dashboard ร่วมกันได้
- Participant สามารถ Mark as Paid ได้โดยไม่ต้องระบุราคา
- Payment Reset ทำงานถูกต้อง
- Duplicate Event ไม่คัดลอกข้อมูล Participant เดิม
- ผ่าน Authorization และ Security Testing
- ผ่านการทดสอบบน LINE Browser สำหรับ iOS และ Android
- มี Privacy Notice และกระบวนการจัดการข้อมูลก่อนเปิดใช้งานจริง
- ผ่าน Cloudflare Technical POC, D1 Concurrency / Atomicity Tests, Environment Isolation และ Recovery Drill ตาม Section 17
- Production Worker, D1, LINE LIFF, Monitoring และ Release Pipeline พร้อมใช้งาน

# 24. Future Roadmap

## Phase 2 — Event Convenience

- Custom Questions
- Event Templates
- Menu Images
- Event Cover Image
- CSV Export
- Automatic Reminders

## Phase 3 — Collaborative Planning

- Date Voting
- Location Voting
- Multiple Organizers
- Restaurant & Menu Master

## Phase 4 — Advanced Expense Management

- Shared Expense Calculation
- Custom Split Bill
- PromptPay QR
- Payment Slip Upload
- Payment Verification

## Phase 5 — Ecosystem Integration

- LINE MINI App Migration
- LINE Bot
- Calendar Integration
- Restaurant Integration

Future Features จะพัฒนาต่อเมื่อผ่านการ Validate จากพฤติกรรมผู้ใช้งานจริง

# 25. Assumptions & Implementation Defaults

สมมติฐานเพิ่มเติมสำหรับการพัฒนา MVP ที่ยังไม่ได้รับการยืนยันโดยตรง:

1. ผู้ใช้ที่ Login และมี Event Share Link ที่ถูกต้องสามารถเข้าถึง Shared Dashboard ได้ โดยไม่จำเป็นต้องตอบรับ GOING ก่อน
2. Event Share Link อาจถูกส่งต่อได้ ไม่มีการตรวจสอบ LINE Group Membership
3. รองรับ RSVP สามสถานะ ได้แก่ Going, Maybe และ Not Going
4. ผู้ติดตามระบุเป็นจำนวนคน ไม่ต้องสร้าง Profile แยก
5. Organizer สามารถเปิดหรือปิด Food Ordering และ Payment Tracking ได้
6. หากข้อมูลราคาไม่ครบและรายการอาหารที่ไม่ทราบราคาเปลี่ยน ให้ใช้ Conservative Payment Reset
7. การเปลี่ยนรายการอาหารที่มีราคาครบแต่ยอดรวมเท่าเดิมไม่ Reset Payment Status
8. Completed และ Cancelled Events เป็น Read-only
9. My Events และ Duplicate Event เป็นส่วนหนึ่งของ MVP
10. Custom Questions และการอัปโหลดรูปภาพถูกเลื่อนไปหลัง MVP
11. ใช้ภาษาไทย สกุลเงินบาท และ Asia/Bangkok เป็นค่าเริ่มต้น
12. ข้อมูลเกี่ยวกับการแพ้อาหารและหมายเหตุละเอียดอ่อนจำกัดการมองเห็น
13. Access Control สำหรับกิจกรรมส่วนตัวแบบ Invite-only ยังไม่อยู่ใน MVP
14. Cloudflare Native Stack (Option B) ได้รับการเลือกแล้วใน v1.1; Resource Names, Branch Strategy, Paid Plan, APAC Location Hint และรายละเอียด Implementation เป็นค่าเริ่มต้นที่เสนอสำหรับ Technical Design; Performance Targets และ API Contracts ยังเป็นข้อเสนอ
15. ค่าใช้จ่ายและ Quotas ของ Cloudflare ต้องตรวจสอบก่อน Release; ผล POC, Load Test, RPO / RTO และ Privacy / Data Location Review ยังไม่ยืนยัน

# 26. Final Product Definition

Gathering is a LINE-first group event management application that enables organizers to create and share gatherings, allows participants to manage their own attendance, food orders and payment status, and provides a shared dashboard as the single source of truth for everyone involved.

Core Workflow:

**Create → Share → RSVP → Order → Track Payment → Complete**

ระบบนี้ไม่ใช่ Google Forms Clone ไม่ใช่ Restaurant Ordering Platform และไม่ใช่ Payment Gateway แต่เป็นเครื่องมือจัดการนัดหมายแบบกลุ่มที่ลดความยุ่งยากจากการรวบรวมข้อมูลผ่าน LINE Chat

---

# Appendix A. Product Design Overview

## A.1 End-to-End User Flow

```mermaid
flowchart TD
    A[Organizer] --> B[LINE Authentication]
    C[Participant] --> B
    B --> D[Create / Duplicate Event]
    B --> E[Open Event Link]
    D --> F[Configure Restaurant and Menu]
    F --> G[Publish and Share Event]
    G --> E
    E --> H[View Event Details]
    H --> I[RSVP and Guest Count]
    I --> J[Select Food]
    J --> K[Mark as Paid / Unpaid]
    J --> L[Shared Event Dashboard]
    K --> L
    G --> L
    L --> M[Organizer: Complete Event]
```

## A.2 Entity Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ EVENTS : organizes
    USERS ||--o{ EVENT_RESPONSES : submits
    EVENTS ||--o{ EVENT_RESPONSES : receives
    EVENTS ||--o{ MENU_ITEMS : contains
    EVENT_RESPONSES ||--o{ FOOD_ORDERS : includes
    MENU_ITEMS ||--o{ FOOD_ORDERS : selected_in
    USERS {
        uuid id PK
        string line_user_id UK
        string display_name
        string picture_url
    }
    EVENTS {
        uuid id PK
        uuid organizer_id FK
        uuid source_event_id FK
        string share_token UK
        timestamp event_datetime
        string restaurant_name
        string status
    }
    EVENT_RESPONSES {
        uuid id PK
        uuid event_id FK
        uuid user_id FK
        string rsvp_status
        int guest_count
        boolean is_paid
        timestamp payment_updated_at
        timestamp payment_reset_at
    }
    MENU_ITEMS {
        uuid id PK
        uuid event_id FK
        string name
        decimal price "nullable"
        boolean is_active
        int display_order
    }
    FOOD_ORDERS {
        uuid id PK
        uuid response_id FK
        uuid menu_item_id FK
        int quantity
        string notes
    }
```

ดูรายละเอียด Field และ Composite Unique Constraints ใน Section 14

## A.3 Event Lifecycle

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> PUBLISHED: Publish
    PUBLISHED --> CLOSED: Close / Deadline
    CLOSED --> PUBLISHED: Reopen
    CLOSED --> COMPLETED: Complete
    DRAFT --> CANCELLED: Cancel
    PUBLISHED --> CANCELLED: Cancel
    CLOSED --> CANCELLED: Cancel
    COMPLETED --> [*]
    CANCELLED --> [*]
```

## A.4 Solution Architecture

```mermaid
flowchart TD
    A[LINE App / Group Chat] --> B[React SPA + LIFF SDK]
    L[LINE Developers / Login] <--> B
    subgraph W[Cloudflare Workers - One Full-stack Worker per Environment]
        S[Workers Static Assets] --> B
        B --> C[Organizer UI]
        B --> D[Participant UI]
        C --> E[Hono API / Modular Monolith]
        D --> E
        E --> F[Authentication and Authorization]
        E --> G[Events and Menu Management]
        E --> H[Responses and Food Orders]
        E --> I[Payment Status and Dashboard]
        E --> J[Event Lifecycle]
        E --> R[Drizzle ORM / D1 Atomic Batch]
    end
    F <--> L
    R --> K[(Cloudflare D1)]
    GH[GitHub Repository] --> CI[Workers Builds / Wrangler]
    CI --> W
```

สำหรับการแชร์ Event สามารถใช้ `liff.shareTargetPicker()` เมื่อ Environment รองรับ และมี Copy Link เป็น Fallback ส่วน Authentication ให้ส่ง ID Token ไปตรวจสอบที่ Backend แทนการเชื่อข้อมูล Profile จาก Frontend โดยตรง

# Appendix B. Development Backlog

## EPIC 01 — Foundation

- [ ] Initialize GitHub Private Repository, React + Vite + Hono + TypeScript
- [ ] Configure Cloudflare Workers Static Assets / SPA and API Routing
- [ ] Setup Cloudflare D1 & Drizzle ORM / Drizzle Kit
- [ ] Configure Wrangler Environments, D1 Bindings and Secrets
- [ ] Create Physical Schema, Indexes, Constraints and SQL Migrations
- [ ] POC: LINE Authentication, Concurrent RSVP and Atomic Payment Reset
- [ ] Configure GitHub CI Checks and Workers Builds
- [ ] Setup LINE Login Channel
- [ ] Implement LIFF SDK
- [ ] Implement Backend Authentication
- [ ] Implement Event Authorization

## EPIC 02 — Organizer

- [ ] My Events Page
- [ ] Create / Edit Event
- [ ] Restaurant Configuration
- [ ] Menu Management
- [ ] Preview & Publish Event
- [ ] Share Event Link
- [ ] Duplicate Event

## EPIC 03 — Participant

- [ ] Event Details Page
- [ ] RSVP Management
- [ ] Guest Count
- [ ] Food Selection & Quantity
- [ ] Optional Price Calculation
- [ ] Edit Own Response
- [ ] Concurrent Response Handling (D1 Atomic Batch / Capacity Guard / Revision Check)

## EPIC 04 — Shared Dashboard

- [ ] Participant Dashboard
- [ ] Food Order Dashboard
- [ ] Paid / Unpaid Toggle
- [ ] Payment Dashboard
- [ ] Automatic Payment Reset (D1 Atomic Batch / Payment Revision)
- [ ] Copy Summary to LINE

## EPIC 05 — Release

- [ ] Response Deadline
- [ ] Close & Reopen Event
- [ ] Complete & Cancel Event
- [ ] Event History
- [ ] Security Testing
- [ ] Mobile & LIFF Testing
- [ ] User Acceptance Testing
- [ ] Verify Staging / Preview and Production Isolation
- [ ] Test D1 Migration, Worker Rollback and Time Travel Recovery
- [ ] Configure Monitoring, Usage Alerts and Privacy / Data Location Review
- [ ] Production Deployment via Workers Builds

# Appendix C. Final Scope Decisions

| Topic | Final Decision |
|---|---|
| Target Users | Organizer และ Participant เท่านั้น |
| Authentication | LINE |
| Platform | LINE LIFF สำหรับ MVP (Proposed) |
| Create Event | ผู้ใช้ทุกคนที่ Login แล้ว; ผู้สร้างเป็น Organizer ของ Event นั้น |
| Deployment Architecture | Option B — Cloudflare Native Stack (Selected) |
| Frontend / Backend | React + Vite / Hono + TypeScript |
| Hosting / Database / ORM | Cloudflare Workers + Static Assets / D1 / Drizzle |
| CI/CD | GitHub + Workers Builds + Wrangler |
| Object Storage | R2 ในอนาคต; ไม่ใช้ใน Core MVP |
| Menu Creation | Organizer เท่านั้น |
| Food Selection | เลือกจากเมนูที่กำหนด |
| Restaurant Master | ไม่มีใน MVP |
| Duplicate Event | รองรับ |
| Food Price | Optional |
| Payment Status | Paid / Unpaid |
| Payment Confirmation | ไม่ต้องมี |
| Payment Slip | ไม่ต้องมี |
| Payment Reset | Reset เมื่อยอดค่าอาหารเปลี่ยน |
| Shared Dashboard | ทั้งสอง Roles สามารถดูได้ |
| Payment Gateway | ไม่ทำใน MVP |

กรณีเปลี่ยนอาหารที่ไม่ระบุราคาให้ Reset Payment Status ด้วย เป็น Implementation Default ที่เสนอเพิ่มเติม เนื่องจากไม่สามารถทราบได้ว่ายอดเงินจริงเปลี่ยนหรือไม่ รวมถึง Event Lifecycle, Shared Link Access, การเลื่อน Custom Questions ไปหลัง MVP ตาม Assumptions ใน Section 25 ส่วน Cloudflare Native Stack เป็น Technical Decision ที่เลือกแล้ว โดยรายละเอียด Implementation ยังต้อง Validate

**Product Positioning:** Gathering — นัดง่าย รวมคนง่าย สั่งอาหารง่าย รู้ว่าใครจ่ายแล้ว ผ่าน LINE ลิงก์เดียว

**Next Steps:** Cloudflare Technical POC, Technical Design Document (TDD), D1 Physical Database Schema, API Specification และ UX/UI Design

> Export note: เอกสาร Markdown นี้คือ PRD v1.1 ที่อัปเดตจาก v1.0 พร้อมภาคผนวกเดิม โดยแปลง Diagram เป็น Mermaid และ Development Backlog เป็น Markdown Checklist ส่วน Interactive UI Prototype ไม่สามารถทำงานในไฟล์ Markdown ได้ จึงไม่ได้รวมเป็น Widget แบบโต้ตอบ
