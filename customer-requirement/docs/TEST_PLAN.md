# Test plan and acceptance traceability

Source PRD v1.1 §18. All tests NOT RUN; no code or environments exist in this kit. Proposed tools: Vitest unit + Workers-compatible integration test harness with actual D1 semantics, Playwright browser E2E; real remote D1 and LINE device UAT before release. SQLite mock alone cannot validate production D1 behavior. Use synthetic fixtures only. Each test logs command, commit, environment, result and evidence in PROGRESS.md; failing or unavailable tests remain explicit blockers.

## Test layers
Unit: money conversion, unknown-price/signature logic, lifecycle and deadline, guest counting, permission policy, validation, formatting. Integration: Hono HTTP, real local D1 binding, migrations, session and access, mutation guards, cross-event references, privacy, atomic rollback. E2E: mobile Thai flows, login adapter mocks locally, real LIFF login/deep-link/share staging, errors and responsive/accessibility. CI runs fast tests and build on PR; remote D1 races, device tests and recovery drills gated by owner approval.

## Acceptance matrix
| ID | Scenario (PRD) | Expected result (PRD) | Verification |
|---|---|---|---|
| AC-001 | Login ผ่าน LINE สำเร็จ | เข้าสู่ Event หรือ Home ได้ | E2E real LINE staging + mocked integration |
| AC-002 | User เดิม Login อีกครั้ง | ไม่สร้าง User ซ้ำ | Integration: repeat verified subject |
| AC-003 | ผู้ใช้ที่ Login แล้วสร้าง Event (รวมถึง Participant ของ Event อื่น) | บันทึก Draft ได้และผู้สร้างเป็น Organizer ของ Event ใหม่ | Integration/E2E: participant of A creates B |
| AC-004 | Publish ข้อมูลไม่ครบ | แสดง Validation Error | Integration: missing required fields |
| AC-005 | Publish สำเร็จ | ได้ Unique Event Link | Integration: token unique + status |
| AC-006 | แชร์ Event Link | Participant เปิดและตอบรับได้ | E2E: actual LIFF shared link |
| AC-007 | เพิ่มเมนูโดยไม่ใส่ราคา | บันทึกได้ | Integration: null price |
| AC-008 | เพิ่มเมนูราคา 0 บาท | แสดง 0 บาทอย่างถูกต้อง | Integration/UI: zero vs null |
| AC-009 | Participant เลือกอาหาร | บันทึกเมนูและจำนวนได้ | E2E + integration order save |
| AC-010 | Participant เพิ่มเมนูเอง | ระบบไม่อนุญาต | Authorization integration |
| AC-011 | User หลายคน Submit พร้อมกัน | ข้อมูลทุกคนถูกบันทึก | Concurrent integration remote D1 |
| AC-012 | User Submit ซ้ำ | Update Response เดิม | Integration: same user repeated PUT |
| AC-013 | แก้ไข Response ผู้อื่น | ระบบปฏิเสธ | IDOR negative integration |
| AC-014 | ตอบรับ 2 คนและ 3 คน | Dashboard แสดง 5 คนจาก 2 บัญชี | Unit aggregate + integration |
| AC-015 | จำนวนคนเกิน Limit | ระบบไม่อนุญาต | Integration: capacity guard |
| AC-016 | เลือกอาหารที่มีราคาครบ | คำนวณยอดรวมถูกต้อง | Unit exact satang + integration |
| AC-017 | เลือกอาหารที่ไม่มีราคา | แสดงยอดไม่ครบถ้วนอย่างถูกต้อง | Unit unknown + UI |
| AC-018 | Participant เปิด Dashboard | ดูข้อมูลของกลุ่มได้ | E2E authorized non-GOING viewer |
| AC-019 | Mark as Paid | สถานะเปลี่ยนเป็น PAID | Integration own payment |
| AC-020 | Mark as Unpaid | สถานะเปลี่ยนเป็น UNPAID | Integration own payment |
| AC-021 | Mark as Paid โดยไม่มีราคา | ทำรายการได้ | Integration null-price payment |
| AC-022 | เพิ่มอาหารหลัง PAID จนยอดเปลี่ยน | Reset เป็น UNPAID | Unit signature + atomic integration |
| AC-023 | ลดอาหารหลัง PAID จนยอดเปลี่ยน | Reset เป็น UNPAID | Unit signature + atomic integration |
| AC-024 | แก้ไขหมายเหตุหลัง PAID | สถานะยังเป็น PAID | Unit signature + integration |
| AC-025 | เปลี่ยนเมนูที่มีราคาครบแต่ยอดเท่าเดิม | สถานะยังเป็น PAID | Unit equal total + integration |
| AC-026 | เปลี่ยนจำนวนเมนูที่ไม่มีราคา | Reset เป็น UNPAID | Unit unknown item qty + integration |
| AC-027 | Organizer เปลี่ยนราคาเมนู | Reset เฉพาะ Response ที่ได้รับผลกระทบ | Integration: affected vs unaffected |
| AC-028 | แก้ไข Payment Status ของคนอื่น | ระบบปฏิเสธ | IDOR negative integration |
| AC-029 | เปลี่ยน RSVP เป็น NOT_GOING | ไม่นับคน อาหาร และ Payment ใน Summary | Integration dashboard filters |
| AC-030 | ปิดรับคำตอบ | ไม่สามารถแก้ไข RSVP และ Food Orders | Integration/E2E closed |
| AC-031 | Mark as Paid หลัง CLOSED | ทำรายการได้ | Integration closed payment |
| AC-032 | หมด Response Deadline | Backend ปฏิเสธ Response Update | Clock boundary integration |
| AC-033 | Reopen Event | Participant กลับมาแก้ไขคำตอบได้ | Integration reopen future/cleared deadline |
| AC-034 | Duplicate Event | Copy ร้านและเมนูโดยไม่มี Participant เดิม | Integration duplicate deep copy |
| AC-035 | แก้ไข Event ที่ Duplicate | Event ต้นฉบับไม่เปลี่ยน | Integration duplicate isolation |
| AC-036 | Copy Summary | ได้ข้อมูลล่าสุดตามสิทธิ์ | Integration privacy + UI clipboard |
| AC-037 | Complete Event | Event กลายเป็น Read-only | Integration terminal guards |
| AC-038 | Cancel Event | แสดงสถานะ Cancelled และปิดการแก้ไข | Integration terminal guards + UI |
| AC-039 | ปิด Payment Tracking | ไม่แสดง Payment Dashboard | Integration + UI disabled section |
| AC-040 | ปิดใช้งานเมนูที่มีผู้สั่ง | รายการเดิมไม่สูญหาย | Integration historical inactive item |
| AC-041 | ราคาเปลี่ยนพร้อม Mark as Paid | ระบบไม่บันทึกสถานะจ่ายแล้วจากยอดเก่า | Concurrent remote D1 price/payment race |
| AC-042 | ผู้ใช้ไม่มี Event Access | ไม่สามารถเข้าถึง Dashboard | Authorization integration invalid token/id |
| AC-043 | Duplicate Event | ได้ Event ID และ Share Link ใหม่เมื่อ Publish | Integration fresh IDs/token after publish |
| AC-044 | เปิด / Refresh Event Deep Link บน Cloudflare | SPA โหลดหน้าที่ถูกต้องและ API ไม่ถูก SPA Fallback | E2E hard refresh and JSON 404 |
| AC-045 | Concurrent RSVP จนถึง Maximum Participants | ยอดรวมไม่เกิน Limit และ Response ที่ไม่ผ่านไม่เกิด Partial Write | Concurrent remote D1 capacity race |
| AC-046 | D1 Batch ล้มเหลวระหว่างเปลี่ยนราคาและ Reset Payment | ราคาและสถานะ Payment ทั้งหมด Rollback ร่วมกัน | Injected batch failure remote D1 |
| AC-047 | Mark as Paid ด้วย Payment Revision เก่า | Backend ปฏิเสธและให้ผู้ใช้ตรวจสอบข้อมูลล่าสุด | Integration stale payment revision |
| AC-048 | Deploy / Migration Staging หรือ Preview | ไม่เข้าถึงหรือแก้ไข Production Database | Staging deployment isolation drill |
| AC-049 | Worker Rollback / D1 Recovery Drill | กู้คืนตามขั้นตอนที่กำหนดและผ่าน Data Integrity / Smoke Tests | Staging recovery and rollback drill |
| AC-050 | เปลี่ยนราคา null / 0 หรือราคาที่มีเศษสตางค์ | เก็บและคำนวณค่าได้ถูกต้องโดยไม่ใช้ Floating-point Arithmetic | Unit satang boundaries + D1 integration |

## Critical scenarios to automate early
1. Capacity: max=5, existing GOING=3, A and B each request 2 simultaneously. Exactly one succeeds, the other gets conflict/full; final count=5, no partial response/order. Repeat with barriers and many iterations locally and remotely. Also test same-user simultaneous updates and exclusion of old own count.
2. Payment race: initial known total 80, paymentRevision=4. Concurrent price→90 and paid(rev4). If price commits first, stale paid fails; if paid commits first, price resets to unpaid. Final state never paid against stale amount. Repeat both interleavings and unknown/null transitions.
3. Batch failure: inject failing guard or CHECK after price update and before reset, assert original price/response/payment revision/guard count unchanged. Test revision mismatch, missing target row, invalid event/menu cross-reference.
4. Price table cases: 80×2=160, 0 distinct from null, null+known subtotal, all unknown, exact 0.01+0.02=0.03, large safe limits/overflow rejection. Equal known complete subtotal preserves paid; notes/guest-only preserves; unknown qty/identity or null→0 resets; GOING→MAYBE/NOT_GOING resets. Unpaid revision still advances when obligation changes.
5. Deadline: before, exactly at, after; concurrent close vs RSVP; effective CLOSED displayed even before persisted close. Payment stays allowed CLOSED. Reopen requires future or cleared deadline, terminal immutable.
6. Identity/access: fake profile/ID token/wrong channel; owner vs participant vs outsider; share grant with no RSVP; link forwarding; draft denied; response/payment owner only; organizer cannot override; sensitive notes visible only to owner/organizer; copy same filtering.
7. Recovery: migrate blank and old schema, wrong environment fail closed, staging rollback with compatible schema, D1 restore drill + integrity and smoke tests. Verify no prod credentials in CI logs/previews.

## Release checklist
- [ ] All 50 AC have pass evidence (or unresolved failure blocks release).
- [ ] All Must FR and BR traced; FR-031–033 post-MVP excluded.
- [ ] Real iOS/Android LIFF and external browser UAT.
- [ ] Remote D1 atomicity, load and high fan-out price update tested within limits; PRD latency targets measured with agreed load.
- [ ] Security/privacy review and no critical findings; data location/retention/operating ownership approved.
- [ ] Backup/restore and environment isolation tested; RPO/RTO approved.
- [ ] Product owner release approval, actual production smoke/monitoring only after deployment approval.
