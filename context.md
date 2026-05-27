# Sepsense Project Context

## Overview
**Sepsense** is a web application based dashboard to enable visual monitoring of data from sensors sent via the MQTT communication protocol.


## Tech Stack
The repository is structured into three main directories, each serving a distinct purpose with its own technology stack:

### 1. Frontend (`/frontend`)
- **Framework:** Next.js (v16.1.6) with React 19.
- **Styling:** Tailwind CSS v4.
- **UI Components:** Shadcn UI.
- **Language:** JavaScript.

### 2. Backend (`/backend`)
- **Framework:** Node.js with Express.js (v5).
- **Language:** JavaScript
- **Database ORM:** Prisma Client (`@prisma/client` v7.8.0) and `@prisma/adapter-pg`.
- **Database Engine:** PostgreSQL.
- **Authentication:** `jsonwebtoken` and `bcrypt`.
- **Other features:** `web-push` for push notifications.

### 3. AI Service (`/ai`)
- **Framework:** FastAPI with Uvicorn.
- **Language:** Python (>=3.13) managed via `uv` package manager.
- **Image Processing:** Pillow (`PIL`) for handling images before passing them to the AI classification model.