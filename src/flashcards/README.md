# Flashcards Module

## Overview

This module implements the Flashcard APIs for the CCMG Zalo Mini App, migrating from Firebase Firestore (Collection 5: `flashcards`) to NestJS + Mongoose + MongoDB.

It provides REST endpoints for:

- Fetching all cards in a flashcard set (ordered alphabetically by question)
- Adding a new card to a set
- Updating a user's learning progress per card (isMarked, isCompleted)
- Toggling save/unsave a flashcard set per user

Real-time updates (Firebase `.snapshots()`) are replaced by standard REST polling.

---

## Firebase → REST Migration Mapping

| #   | Firebase Operation                                | REST Endpoint                     | Method | Notes                                         |
| --- | ------------------------------------------------- | --------------------------------- | ------ | --------------------------------------------- |
| 1   | `.where('setId').orderBy('question').snapshots()` | `/v1/flashcards?setId=:setId`     | GET    | Sort by question ASC, polling replaces stream |
| 2   | `.collection('flashcards').add({...})`            | `/v1/flashcards/:setId/cards`     | POST   | creatorId from JWT, never from body           |
| 3   | `users/{uid}/progress/{cardId}.set({...}, merge)` | `/v1/flashcards/:cardId/progress` | PATCH  | Upsert pattern, userId from JWT               |
| 4   | `users/{uid}/saved_sets/{setId}` toggle           | `/v1/flashcards/sets/:setId/save` | POST   | Toggle: exists→delete, !exists→create         |

---

## API Endpoints

All endpoints require JWT authentication (`Authorization: Bearer <token>`).

### 1. Get Cards by Set

```
GET /v1/flashcards?setId=<setId>
```

**Query Parameters:**

- `setId` (string, required) — The ID of the flashcard set

**Response 200:**

```json
{
  "statusCode": 200,
  "success": true,
  "message": "Lấy danh sách thẻ thành công",
  "data": [
    {
      "_id": "...",
      "setId": "...",
      "question": "What is polymorphism?",
      "answer": "...",
      "hint": "Think about OOP",
      "creatorId": "...",
      "createdAt": "2024-01-01T00:00:00.000Z",
      "updatedAt": "2024-01-01T00:00:00.000Z"
    }
  ],
  "timestamp": "...",
  "path": "/v1/flashcards?setId=..."
}
```

**Errors:** 400 (missing/invalid setId), 401 (unauthorized)

---

### 2. Add Card

```
POST /v1/flashcards/<setId>/cards
```

**Body:**

```json
{
  "question": "What is polymorphism?",
  "answer": "The ability of objects to take many forms.",
  "hint": "optional"
}
```

**Response 201:**

```json
{
  "statusCode": 201,
  "success": true,
  "message": "Thêm thẻ thành công",
  "data": {
    "_id": "...",
    "setId": "...",
    "question": "...",
    "answer": "...",
    "hint": "...",
    "creatorId": "...",
    "createdAt": "..."
  },
  "timestamp": "...",
  "path": "/v1/flashcards/.../cards"
}
```

**Errors:** 400 (missing question/answer, invalid setId), 401 (unauthorized)

---

### 3. Update Progress

```
PATCH /v1/flashcards/<cardId>/progress
```

**Body** (at least one field required):

```json
{
  "isMarked": true,
  "isCompleted": false
}
```

**Response 200:**

```json
{
  "statusCode": 200,
  "success": true,
  "message": "Cập nhật tiến độ thành công",
  "data": {
    "_id": "...",
    "userId": "...",
    "cardId": "...",
    "isMarked": true,
    "isCompleted": false,
    "updatedAt": "..."
  },
  "timestamp": "...",
  "path": "/v1/flashcards/.../progress"
}
```

**Errors:** 400 (empty body, invalid cardId), 401 (unauthorized), 404 (card not found)

---

### 4. Toggle Save Set

```
POST /v1/flashcards/sets/<setId>/save
```

No request body needed.

**Response 200:**

```json
{
  "statusCode": 200,
  "success": true,
  "message": "Lưu bộ thẻ thành công",
  "data": { "saved": true },
  "timestamp": "...",
  "path": "/v1/flashcards/sets/.../save"
}
```

**Errors:** 400 (invalid setId), 401 (unauthorized)

---

## Data Schemas

### Flashcard (collection: `flashcards`)

| Field     | Type                         | Required | Index | Description          |
| --------- | ---------------------------- | -------- | ----- | -------------------- |
| setId     | ObjectId (ref: FlashcardSet) | Yes      | Yes   | Belongs to which set |
| question  | string                       | Yes      | -     | Card question        |
| answer    | string                       | Yes      | -     | Card answer          |
| hint      | string                       | No       | -     | Optional hint        |
| creatorId | ObjectId (ref: User)         | Yes      | Yes   | Who created the card |
| createdAt | Date                         | Auto     | -     | Mongoose timestamps  |
| updatedAt | Date                         | Auto     | -     | Mongoose timestamps  |

### UserCardProgress (collection: `user_card_progress`)

| Field       | Type                      | Required            | Index | Description              |
| ----------- | ------------------------- | ------------------- | ----- | ------------------------ |
| userId      | ObjectId (ref: User)      | Yes                 | Yes   | The learner              |
| cardId      | ObjectId (ref: Flashcard) | Yes                 | Yes   | Which card               |
| isMarked    | boolean                   | No (default: false) | -     | User marked this card    |
| isCompleted | boolean                   | No (default: false) | -     | User completed this card |

**Unique compound index:** `{ userId: 1, cardId: 1 }`

### UserSavedSet (collection: `user_saved_sets`)

| Field     | Type                         | Required | Index | Description     |
| --------- | ---------------------------- | -------- | ----- | --------------- |
| userId    | ObjectId (ref: User)         | Yes      | Yes   | Who saved       |
| setId     | ObjectId (ref: FlashcardSet) | Yes      | Yes   | Which set       |
| createdAt | Date                         | Auto     | -     | Acts as savedAt |

**Unique compound index:** `{ userId: 1, setId: 1 }`

---

## File Structure

```
src/flashcards/
  ├── schemas/
  │   ├── flashcard.schema.ts
  │   ├── user-card-progress.schema.ts
  │   └── user-saved-set.schema.ts
  ├── repositories/
  │   ├── flashcard.repository.ts
  │   ├── user-card-progress.repository.ts
  │   └── user-saved-set.repository.ts
  ├── dto/
  │   └── request/
  │       ├── create-flashcard.request.dto.ts
  │       ├── update-flashcard.request.dto.ts
  │       └── update-progress.request.dto.ts
  ├── services/
  │   └── flashcard.service.ts
  ├── flashcard.controller.ts
  ├── flashcard.module.ts
  └── README.md
```

---

## Notes

- **Authentication:** All endpoints require JWT. User ID is always extracted from the token (`req['user'].sub`), never from request body.
- **Real-time:** Firebase `.snapshots()` streams are replaced by REST GET endpoints. Client-side polling is recommended for MVP. WebSocket/SSE support may be added later.
- **Progress upsert:** Uses MongoDB `findOneAndUpdate` with `{ upsert: true }` to mimic Firebase's `SetOptions(merge: true)`.
- **Toggle save:** Atomic operation — tries `findOneAndDelete` first; if nothing was deleted, creates a new record.
