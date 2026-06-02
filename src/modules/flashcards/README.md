# Flashcards Module

## Overview

Module Flashcard cho CCMG Zalo Mini App, migrate từ Firebase Firestore sang NestJS + Mongoose + MongoDB.

Chức năng:

- **Flashcard Sets (Bộ thẻ):** CRUD bộ thẻ, lưu/bỏ lưu bộ thẻ
- **Flashcard Cards (Thẻ):** Thêm thẻ vào bộ, lấy danh sách thẻ
- **User Progress:** Đánh dấu tiến độ học từng thẻ, xem tiến độ theo bộ

---

## Firebase → REST Migration Mapping

| #   | Firebase Operation                                          | REST Endpoint                         | Method | Notes                   |
| --- | ----------------------------------------------------------- | ------------------------------------- | ------ | ----------------------- |
| 1   | `flashcard_sets.add({...})`                                 | `/v1/flashcards/sets`                 | POST   | creatorId from JWT      |
| 2   | `flashcard_sets.where('creatorId').snapshots()`             | `/v1/flashcards/sets/me`              | GET    | Polling replaces stream |
| 3   | `flashcard_sets.where(id, whereIn: ids).get()`              | `/v1/flashcards/sets/saved`           | GET    | Load saved sets         |
| 4   | `flashcard_sets.doc(id).get()`                              | `/v1/flashcards/sets/:setId`          | GET    | —                       |
| 5   | `flashcard_sets.doc(id).update({...})`                      | `/v1/flashcards/sets/:setId`          | PATCH  | Owner only              |
| 6   | `flashcard_sets.doc(id).delete()`                           | `/v1/flashcards/sets/:setId`          | DELETE | Cascade delete cards    |
| 7   | `users/{uid}/saved_sets/{setId}` toggle                     | `/v1/flashcards/sets/:setId/save`     | POST   | Toggle save/unsave      |
| 8   | `flashcards.where('setId').orderBy('question').snapshots()` | `/v1/flashcards?setId=`               | GET    | Sort A-Z, cached        |
| 9   | `flashcards.add({...})`                                     | `/v1/flashcards/:setId/cards`         | POST   | Validates set exists    |
| 10  | `users/{uid}/progress/{cardId}.set({...}, merge)`           | `/v1/flashcards/:cardId/progress`     | PATCH  | Upsert pattern          |
| 11  | — (new)                                                     | `/v1/flashcards/sets/:setId/progress` | GET    | Progress per set        |

---

## API Endpoints

All endpoints require JWT (`Authorization: Bearer <token>`).
Swagger UI: `http://localhost:8001/api-docs` → tag **Flashcards**.

### Flashcard Sets

#### 1. Create Set

```
POST /v1/flashcards/sets
```

**Body:**

```json
{
  "title": "IELTS Vocabulary",
  "subtitle": "Band 7+ words",
  "difficulty": "medium",
  "isPublic": false
}
```

| Field      | Type    | Required | Notes                                        |
| ---------- | ------- | -------- | -------------------------------------------- |
| title      | string  | Yes      | Tên bộ thẻ                                   |
| subtitle   | string  | No       | Mô tả ngắn                                   |
| difficulty | enum    | No       | `easy` / `medium` / `hard` (default: medium) |
| isPublic   | boolean | No       | Default: false                               |

**Response 201:**

```json
{
  "statusCode": 201,
  "success": true,
  "message": "Tạo bộ thẻ thành công",
  "data": {
    "_id": "69d724e9...",
    "title": "IELTS Vocabulary",
    "subtitle": "Band 7+ words",
    "difficulty": "medium",
    "creatorId": "69d5f184...",
    "isPublic": false,
    "createdAt": "...",
    "updatedAt": "..."
  }
}
```

---

#### 2. Get My Sets

```
GET /v1/flashcards/sets/me
```

Trả về các bộ thẻ do user tạo, sắp xếp mới nhất trước.

**Response 200:** `data: FlashcardSet[]`

---

#### 3. Get Saved Sets

```
GET /v1/flashcards/sets/saved
```

Trả về các bộ thẻ user đã bookmark (full info, không chỉ ID).

**Response 200:** `data: FlashcardSet[]`

---

#### 4. Get Set by ID

```
GET /v1/flashcards/sets/<setId>
```

**Errors:** 400 (invalid setId), 404 (not found)

---

#### 5. Update Set

```
PATCH /v1/flashcards/sets/<setId>
```

Chỉ chủ sở hữu (`creatorId`) mới được sửa.

**Body:** Partial — bất kỳ field nào của Create Set.

**Errors:** 400, 403 (not owner), 404

---

#### 6. Delete Set (Cascade)

```
DELETE /v1/flashcards/sets/<setId>
```

Xoá bộ thẻ **+ tất cả thẻ con**. Chỉ chủ sở hữu.

**Response 200:** `data: null`

**Errors:** 400, 403 (not owner), 404

---

#### 7. Toggle Save Set

```
POST /v1/flashcards/sets/<setId>/save
```

Gọi lần 1 → lưu. Gọi lần 2 → bỏ lưu.

**Response 200:**

```json
{ "data": { "saved": true } }
```

---

### Flashcard Cards

#### 8. Get Cards by Set

```
GET /v1/flashcards?setId=<setId>
```

Trả về tất cả thẻ trong bộ, sắp xếp A→Z theo `question`. Có cache.

**Response 200:** `data: Flashcard[]`

**Errors:** 400 (missing/invalid setId)

---

#### 9. Add Card

```
POST /v1/flashcards/<setId>/cards
```

**Body:**

```json
{
  "question": "What is polymorphism?",
  "answer": "The ability of objects to take many forms.",
  "hint": "OOP concept"
}
```

| Field    | Type   | Required |
| -------- | ------ | -------- |
| question | string | Yes      |
| answer   | string | Yes      |
| hint     | string | No       |

**Response 201:** `data: Flashcard`

**Errors:** 400 (validation), 404 (set not found)

---

### User Progress

#### 10. Update Progress

```
PATCH /v1/flashcards/<cardId>/progress
```

**Body** (ít nhất 1 field):

```json
{
  "isMarked": true,
  "isCompleted": false
}
```

Upsert — tạo mới nếu chưa có, merge nếu đã có.

**Response 200:**

```json
{
  "data": {
    "cardId": "69d7253c...",
    "isMarked": true,
    "isCompleted": false
  }
}
```

**Errors:** 400 (invalid cardId, empty body), 404 (card not found)

---

#### 11. Get Progress by Set

```
GET /v1/flashcards/sets/<setId>/progress
```

Trả về tiến độ của user cho tất cả thẻ trong bộ.

**Response 200:**

```json
{
  "data": {
    "69d7253c...": { "isMarked": true, "isCompleted": false },
    "69d7253d...": { "isMarked": false, "isCompleted": true }
  }
}
```

---

## Data Schemas (3 collections)

### FlashcardSet (collection: `flashcardsets`)

| Field      | Type                 | Required | Index | Description          |
| ---------- | -------------------- | -------- | ----- | -------------------- |
| title      | string               | Yes      | -     | Tên bộ thẻ           |
| subtitle   | string               | No       | -     | Mô tả ngắn           |
| difficulty | enum                 | No       | -     | easy / medium / hard |
| creatorId  | ObjectId (ref: User) | Yes      | Yes   | Người tạo            |
| isPublic   | boolean              | No       | -     | Công khai            |
| createdAt  | Date                 | Auto     | -     | timestamps           |
| updatedAt  | Date                 | Auto     | -     | timestamps           |

### Flashcard (collection: `flashcards`)

| Field     | Type                         | Required | Index | Description   |
| --------- | ---------------------------- | -------- | ----- | ------------- |
| setId     | ObjectId (ref: FlashcardSet) | Yes      | Yes   | Thuộc bộ nào  |
| question  | string                       | Yes      | -     | Câu hỏi       |
| answer    | string                       | Yes      | -     | Câu trả lời   |
| hint      | string                       | No       | -     | Gợi ý         |
| creatorId | ObjectId (ref: User)         | Yes      | Yes   | Người tạo thẻ |
| createdAt | Date                         | Auto     | -     | timestamps    |
| updatedAt | Date                         | Auto     | -     | timestamps    |

### UserFlashcardData (collection: `userflashcarddatas`)

1 document duy nhất per user — chứa toàn bộ progress + saved sets.

| Field        | Type                                   | Required | Index  | Description        |
| ------------ | -------------------------------------- | -------- | ------ | ------------------ |
| userId       | ObjectId (ref: User)                   | Yes      | Unique | 1 doc / 1 user     |
| cardProgress | Map\<cardId, {isMarked, isCompleted}\> | No       | -      | Tiến độ từng thẻ   |
| savedSets    | ObjectId[] (ref: FlashcardSet)         | No       | -      | Bộ thẻ đã bookmark |
| createdAt    | Date                                   | Auto     | -      | timestamps         |
| updatedAt    | Date                                   | Auto     | -      | timestamps         |

---

## File Structure

```
src/flashcards/
├── flashcard.controller.ts          # 11 HTTP endpoints
├── flashcard.module.ts              # Module registration
├── FLASHCARD_FLOW.md                # Chi tiết luồng code
├── README.md                        # Tài liệu API (file này)
├── schemas/
│   ├── flashcard-set.schema.ts      # Collection: flashcardsets
│   ├── flashcard.schema.ts          # Collection: flashcards
│   └── user-flashcard-data.schema.ts # Collection: userflashcarddatas
├── repositories/
│   ├── flashcard-set.repository.ts  # CRUD bộ thẻ
│   ├── flashcard.repository.ts      # CRUD thẻ
│   └── user-flashcard-data.repository.ts # Progress + Save
├── dto/
│   └── request/
│       ├── create-flashcard-set.request.dto.ts
│       ├── update-flashcard-set.request.dto.ts
│       ├── create-flashcard.request.dto.ts
│       ├── update-flashcard.request.dto.ts
│       └── update-progress.request.dto.ts
└── services/
    ├── flashcard.service.ts         # Business logic
    └── flashcard.service.spec.ts    # Unit tests
```

---

## Notes

- **Authentication:** Tất cả endpoint yêu cầu JWT. userId luôn từ token (`req['user'].sub`), không bao giờ từ body.
- **Authorization:** Update/Delete set chỉ cho phép chủ sở hữu (so sánh `creatorId`).
- **Cascade Delete:** Xoá bộ thẻ → tự động xoá tất cả thẻ con.
- **Upsert Pattern:** Progress dùng 2-step upsert để đảm bảo document + card entry tồn tại trước khi update.
- **Real-time:** Firebase streams được thay bằng REST polling. WebSocket/SSE có thể thêm sau.
- **Swagger:** Tag `Flashcards` với `@ApiOperation`, `@ApiParam`, `@ApiQuery` cho tất cả endpoints.
