# Feature Specification: Backend Extraction-Readiness Refactor

**Feature Branch**: `001-backend-extraction-readiness`

**Ngày tạo**: 2026-07-05

**Trạng thái**: Draft

**Input**: Mô tả từ user: "Refactor backend to prepare for service extraction, as mentioned in SAD §3.1"

> **Bản chất của feature này.** Đây là một **internal refactor giữ nguyên hành vi**
> của submodule `backend`, không phải feature hướng tới người dùng cuối. "Người dùng"
> của nó là **engineering team** và hệ thống đang chạy. Mục tiêu là làm cho NestJS
> modular monolith **rẻ hơn và an toàn hơn khi tách thành services về sau** theo
> [SAD §3.1 - Extraction-readiness discipline](../../q-broker-docs/en/architecture/sad.md),
> trong khi hôm nay sản phẩm vẫn là modular monolith (monolith-first; extract on trigger).
> **Không external API hoặc Socket.IO contract nào được thay đổi** và không client nào
> (`mini-app`, `mobile-app`) phải sửa.

## User Scenarios & Testing *(bắt buộc)*

### User Story 1 - Enforced module boundaries (Priority: P1)

Là một engineer, khi tôi thay đổi hoặc thêm code backend, cross-module coupling được chặn
tự động, để mỗi domain module vẫn có thể tách độc lập về sau.

**Vì sao priority này cao**: Boundary discipline là đòn bẩy lớn nhất để biến việc
extraction trong tương lai thành một thao tác cơ học thay vì một lần rewrite. Mọi phần
khác đều xây trên nó, và nó ngăn coupling mới tích tụ trong lúc các việc còn lại đang
được làm.

**Independent Test**: Cố tình thêm một import từ module này vào internals của module khác
(repository/schema/internal file) trên một branch; CI fail với boundary violation. Import
qua public service interface của module đích thì CI pass. Việc này tự nó đã tạo giá trị,
kể cả khi chưa story nào khác ship.

**Acceptance Scenarios**:

1. **Given** module A cần data do module B sở hữu, **When** A chỉ gọi B qua published
   service interface của B, **Then** build và boundary check pass.
2. **Given** một pull request thêm cross-module import vào repository hoặc schema của
   module khác, **When** CI chạy, **Then** boundary check fail và block merge với message
   chỉ rõ import vi phạm.
3. **Given** codebase hiện tại, **When** boundary check chạy lần đầu, **Then** mọi
   violation có sẵn hoặc được xóa, hoặc được ghi vào một waiver list rõ ràng có lý do
   (không có ngoại lệ âm thầm).

---

### User Story 2 - Repository-encapsulated data with single-owner collections (Priority: P2)

Là một engineer, toàn bộ database access của một module đi qua repository layer của module
đó, và mỗi collection có đúng một owning module, để một lần database-per-service split
trong tương lai là di chuyển data chứ không phải rewrite code.

**Vì sao priority này cao**: Data ownership là điều kiện tiên quyết thứ hai cho
extraction. Nếu không có nó, tách service nghĩa là phải gỡ rối shared collections trong
áp lực.

**Independent Test**: Search codebase để tìm controller hoặc foreign module nào reference
trực tiếp Mongoose model/schema của module khác - kết quả không có; một
collection-ownership map được document liệt kê đúng một owner cho mỗi collection.

**Acceptance Scenarios**:

1. **Given** bất kỳ module nào, **When** nó đọc hoặc ghi persistent data, **Then** nó chỉ
   làm qua repository layer của chính nó (không direct model access từ controllers hoặc
   foreign modules).
2. **Given** tập database collections, **When** ownership map được review, **Then** mỗi
   collection map tới đúng một owning module.
3. **Given** một module cần data do module khác sở hữu, **When** nó lấy data đó, **Then**
   nó dùng service interface của owner (hoặc một emitted domain event), không bao giờ query
   trực tiếp collection của owner.

---

### User Story 3 - Domain events with a transactional outbox (Priority: P3)

Là hệ thống, khi một meaningful state change xảy ra, một domain event được ghi atomic cùng
thay đổi đó và được deliver in-process tới các module quan tâm, để cùng producer đó vẫn
hoạt động không đổi khi message broker thật được đưa vào tại thời điểm extraction.

**Vì sao priority này cao**: Event-driven decoupling là thứ cho phép các extracted
services cộng tác mà không bị synchronous coupling. Làm in-process ngay bây giờ (với
outbox) rẻ và khiến broker tương lai trở thành drop-in. Flow **Exam-completed ->
points/tier** là vertical slice đầu tiên phù hợp, vì module `ranking` đã tồn tại và việc
award point của nó phải atomic.

**Independent Test**: Complete một mock exam; xác minh một row event `ExamCompleted` duy
nhất được ghi trong cùng transaction với attempt result, in-process dispatcher deliver nó
tới ranking consumer, points/tier update, và khi simulate crash giữa write và dispatch thì
restart vẫn cho exactly-once effective processing.

**Acceptance Scenarios**:

1. **Given** một qualifying state change, **When** nó được commit, **Then** domain event
   của nó được ghi vào outbox trong **cùng database transaction** (hoặc cả hai persist,
   hoặc cả hai không persist).
2. **Given** có outbox events, **When** in-process dispatcher chạy, **Then** subscribers
   nhận chúng ít nhất một lần và xử lý idempotently (không double effects).
3. **Given** outbox và dispatcher, **When** review, **Then** record shape và interface của
   chúng broker-agnostic, để external broker có thể được thêm về sau mà không đổi bất kỳ
   event producer nào.

---

### User Story 4 - Idempotent commands and end-to-end correlation ids (Priority: P4)

Là hệ thống, state-changing commands có thể retry an toàn mà không duplicate effects, và
mỗi request mang một correlation id xuyên service calls, events, và logs, để event-driven
và cross-service flows hoạt động đúng sau extraction.

**Vì sao priority này cao**: Retries và traceability là điều kiện tiên quyết cho
at-least-once event delivery và cho debugging xuyên process boundary. Correlation-id
mechanism đã tồn tại ở edge (`RequestIdMiddleware`); story này mở rộng nó và thêm
idempotency.

**Independent Test**: Gửi cùng một state-changing command hai lần với cùng idempotency key;
effect chỉ được apply một lần. Inspect logs và emitted event cho một request; correlation
id có mặt và giống hệt nhau giữa request log, downstream calls, và event payload.

**Acceptance Scenarios**:

1. **Given** một state-changing command với idempotency key, **When** nó được nhận nhiều
   hơn một lần với cùng key, **Then** effect được apply đúng một lần và cả hai responses
   nhất quán.
2. **Given** một incoming request, **When** nó được xử lý, **Then** correlation/request id
   có mặt và được propagate tới inner service calls, emitted domain events, và mọi related
   log lines.
3. **Given** một domain event, **When** consumer nhận nó nhiều hơn một lần, **Then**
   consumer deduplicate bằng event id và apply effect một lần.

---

### User Story 5 - Gateway/BFF-ready edge with unchanged contracts (Priority: P5)

Là một engineer, edge cross-cutting concerns vẫn được centralized và external contracts
vẫn giống hệt, để một API gateway thật có thể được đặt phía trước về sau mà không cần
client change.

**Vì sao priority này cao**: Giữ edge theo hình dạng gateway và freeze contracts bảo vệ
clients, đồng thời làm cho gateway tương lai trở thành một insertion trong suốt. Nó chỉ
được xếp cuối vì edge hiện tại đã khá gần hình dạng này.

**Independent Test**: Generate contract snapshot (REST + Socket.IO) trước và sau refactor;
diff rỗng. Confirm validation, response envelope, error format, auth guards, rate limiting,
và request-id vẫn centralized ở edge.

**Acceptance Scenarios**:

1. **Given** external REST và Socket.IO contracts, **When** so sánh trước và sau refactor,
   **Then** request/response shapes, status codes, và event names/payloads không đổi.
2. **Given** edge, **When** review, **Then** validation, response envelope, error
   formatting, authentication/authorization, rate limiting, và correlation-id injection
   được áp dụng centrally (không rải rác theo từng module), sẵn sàng để gateway đứng trước.

---

### Edge Cases

- **Cyclic dependency** giữa hai modules -> resolve bằng domain event hoặc shared kernel,
  không bao giờ bằng direct cross-module import.
- **Cross-module read chưa thể thành event** -> chỉ được phép qua service interface của
  owner và được ghi nhận là tech debt có owner.
- **Một collection hiện đang được nhiều modules access** -> assign một owning module duy
  nhất; các module khác migrate sang interface của owner hoặc sang events.
- **Outbox dispatcher crash giữa lúc delivery** -> at-least-once delivery cộng với
  idempotent consumers đảm bảo không mất effect hoặc double-apply effect.
- **State-changing command đến mà không có idempotency key** -> behavior phải explicit và
  documented (required cho designated critical commands; safe default cho phần còn lại).
- **Legacy endpoint dựa vào cross-module database join** -> refactor sang service call;
  nếu performance-critical thì trade-off được document, không để lại hidden cross-module
  query.

## Requirements *(bắt buộc)*

### Functional Requirements

**Module boundaries (Story 1)**

- **FR-001**: Backend modules MUST chỉ tương tác qua **published public interface** của
  module (service/API surface của nó); cấm import repository, schema, hoặc internal files
  của module khác.
- **FR-002**: Mỗi module MUST expose một explicit public surface để module khác consume;
  internal implementation MUST NOT reachable từ ngoài module.
- **FR-003**: Một **automated boundary check** MUST chạy trong CI và fail build khi một
  cross-module boundary violation được đưa vào.
- **FR-004**: Mọi boundary violation có sẵn MUST hoặc được xóa, hoặc được ghi vào một
  waiver list rõ ràng có lý do; không được còn undocumented exceptions.

**Data ownership (Story 2)**

- **FR-005**: Toàn bộ persistent data access MUST đi qua repository layer của owning
  module; controllers và foreign modules MUST NOT reference trực tiếp data model/schema
  của module khác.
- **FR-006**: Mỗi database collection MUST có đúng **một owning module**, được ghi trong
  documented collection-ownership map.
- **FR-007**: Cross-module data needs MUST được đáp ứng qua service interface của owner
  hoặc một emitted domain event - không bao giờ direct query vào collection mà module
  không sở hữu.

**Domain events + outbox (Story 3)**

- **FR-008**: Meaningful state changes MUST emit named **domain events** (bắt đầu bằng một
  initial set đã định nghĩa, aligned với SAD event catalogue, ví dụ `ExamCompleted`,
  `PointsAwarded`, `TierChanged`).
- **FR-009**: Một domain event MUST được persist vào **transactional outbox trong cùng
  database transaction** với state change mà nó mô tả (atomic - cả hai commit hoặc không
  cái nào commit).
- **FR-010**: Một **in-process dispatcher** MUST deliver outbox events tới in-process
  subscribers với **at-least-once** delivery; subscribers MUST handle events idempotently.
- **FR-011**: Outbox record shape và dispatcher interface MUST **broker-agnostic**, để một
  external message broker có thể được đưa vào về sau mà không đổi event producers.

**Idempotency + correlation (Story 4)**

- **FR-012**: State-changing commands MUST accept và honor một **idempotency key** để
  repeated delivery với cùng key apply effect đúng một lần.
- **FR-013**: Một **correlation/request id** MUST được generate ở edge và propagate qua
  inner service calls, emitted domain events, và mọi related log entries. (`RequestIdMiddleware`
  hiện có đáp ứng edge generation; requirement này bao phủ propagation và inclusion trong
  events.)
- **FR-014**: Event consumers MUST **deduplicate by event id** để redelivery không
  double-apply effects.

**Edge & contract preservation (Story 5, cross-cutting)**

- **FR-015**: Refactor MUST **behavior-preserving**: external REST request/response shapes
  và status codes, cùng Socket.IO event names/payloads, MUST giữ nguyên; không client
  change nào được yêu cầu.
- **FR-016**: Edge cross-cutting concerns (input validation, response envelope, error
  format, authentication/authorization guards, rate limiting, correlation-id injection)
  MUST vẫn **centralized** và gateway-frontable.

**Quality gates (cross-cutting, theo Constitution)**

- **FR-017**: TypeScript strictness và runtime validation tại boundaries MUST được giữ
  nguyên (Constitution §II); refactor không được làm lỏng chúng.
- **FR-018**: Automated test coverage trên touched modules MUST NOT regress; boundary,
  outbox-atomicity, idempotency, và contract-snapshot behaviors MUST được cover bằng tests
  (Constitution §IV).
- **FR-019**: Refactor MUST NOT đưa vào message broker, API gateway product, hoặc physical
  database split lúc này; các việc đó deferred tới extraction time (SAD ADR-002/003/004).

### Key Entities *(conceptual - chưa phải implementation)*

- **Module**: Một bounded domain unit có một published public interface, internal
  implementation, và một tập owned collections.
- **Public service interface**: Cách duy nhất được chấp nhận để một module invoke module
  khác.
- **Collection-ownership map**: Mapping được document từ mỗi database collection tới single
  owning module của nó.
- **Domain event**: Một record có tên của meaningful state change, được module khác consume.
- **Outbox record**: Broker-agnostic representation đã persist của một domain event, được
  ghi atomic với state change của nó và chờ dispatch.
- **Idempotency key**: Token do client/command cung cấp để state-changing command có thể
  repeat an toàn.
- **Correlation id**: Identifier theo request, được propagate xuyên calls, events, và logs.
- **Boundary waiver**: Exception rõ ràng, có lý do, time-boxed cho một boundary rule.

## Success Criteria *(bắt buộc)*

### Measurable Outcomes

- **SC-001**: **Zero** cross-module boundary violations còn unaddressed - CI report 0
  violations ngoài explicit waiver list.
- **SC-002**: **100%** database collections có đúng một documented owning module.
- **SC-003**: **Zero** client-visible contract changes - before/after REST + Socket.IO
  contract snapshot diff rỗng và mọi API/e2e tests hiện có pass mà không sửa.
- **SC-004**: Một repeated state-changing command với cùng idempotency key tạo ra một
  single effect trong **100%** tested critical commands (không duplicate side effects).
- **SC-005**: Với qualifying state changes, **100%** persist domain event của chúng
  atomically qua outbox, với **không event nào bị mất** khi simulate crash giữa state write
  và dispatch.
- **SC-006**: Correlation id có mặt trong **100%** request logs cho exercised flows và
  xuất hiện giống hệt trong emitted events tương ứng.
- **SC-007**: Một pilot "extraction dry-run" của một seam (ví dụ Notification, Media, hoặc
  module `ranking`) có thể scope như configuration + data movement với **không cần rewrite
  business logic** - chứng minh extraction cost được tính bằng ngày, không phải tuần.
- **SC-008**: Test coverage trên mọi touched module **bằng hoặc cao hơn** coverage trước
  refactor.

## Assumptions

- **Behavior-preserving, no new features.** Refactor này không thêm capability người dùng
  cuối; giá trị của nó là extraction-readiness, maintainability, và preserved behavior.
- **Scope chỉ là submodule `backend`.** `mini-app` và `mobile-app` không bị ảnh hưởng vì
  contracts không đổi (Constitution §III).
- **Correlation id đã tồn tại một phần.** Backend đã có `RequestIdMiddleware`
  (edge-level correlation id); scope tập trung vào propagation vào events, idempotency,
  outbox, boundaries, và data ownership.
- **Không external broker hoặc gateway lúc này.** Domain events chạy qua in-process
  dispatcher cộng với transactional outbox; broker/gateway thật deferred tới extraction
  time theo SAD ADR-003/004.
- **Starting point tốt.** Modules đã nằm dưới `src/modules/<module>` với layering
  controller / service / repository / schema và typed `src/config/`; refactor này harden
  và enforce cấu trúc đó thay vì giới thiệu nó từ đầu.
- **Incremental rollout là chấp nhận được.** Shared building blocks (boundary check,
  collection-ownership map, outbox + in-process dispatcher, idempotency + correlation
  utilities) được thiết lập trước; boundary và repository rules sau đó được enforce
  repo-wide, và adoption event/outbox/idempotency bắt đầu từ vertical slice giá trị cao
  nhất - flow **Exam-completed -> points/tier** (module `ranking` đã tồn tại).
- **Enforcement mechanism được chọn ở planning time.** Requirement là boundary check phải
  automated trong CI; tooling cụ thể là quyết định của `/speckit-plan`.

## Dependencies

- **SAD §3.1** (nguồn của feature này) và **§4.4/§4.5** (target event + outbox shape),
  **§8** (extraction order) - [architecture doc](../../q-broker-docs/en/architecture/sad.md).
- **Constitution**: §I (module/submodule boundaries), §II (TypeScript strictness + runtime
  validation), §III (contract-first - no breaking changes), §IV (test discipline), §V
  (quality gates).

## Out of Scope

- Thực sự tách monolith thành microservices, hoặc dựng message broker thật hay API gateway
  product thật.
- Physically splitting database (database-per-service) hoặc migrate collections qua
  clusters.
- Bất kỳ thay đổi nào với client applications, external API/Socket.IO contracts, hoặc
  product behavior.
- Product features mới, và performance optimization ngoài việc giữ parity hiện tại.

