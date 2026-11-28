# 🎓 Online Examination Management System

A full-stack, enterprise-grade **Online Examination Management System** designed and built with modern web technologies: **HTML5**, **CSS3**, **JavaScript (ES6+)**, **Node.js**, **Express.js**, **PostgreSQL**, **RESTful API Architecture**, **JWT Authentication**, and **Responsive Web Design**.

![System Architecture](https://img.shields.io/badge/Architecture-Client--Server-blue)
![Database](https://img.shields.io/badge/Database-PostgreSQL-336791?logo=postgresql)
![Authentication](https://img.shields.io/badge/Security-JWT%20Bearer-black)
![Frontend](https://img.shields.io/badge/UI-HTML5%20%26%20CSS3-orange)
![Backend](https://img.shields.io/badge/Backend-Node.js%20%2F%20Express-green)

---

## 🌟 Key Features

### 👤 Role-Based Access Control (RBAC)
- **Student Role**:
  - Browse published examinations with time limits and passing criteria.
  - Interactive live examination room with real-time countdown timer.
  - Question Palette (Answered, Visited, Marked for Review, Unvisited).
  - Anti-cheat tracking (monitors window defocus and tab switches).
  - Automated exam submission on timer expiration.
  - Instant scorecard evaluation with question-by-question breakdown, explanations, and printable result certificate.
- **Instructor / Administrator Role**:
  - Full **CRUD Operations** for Examinations (Create, Read, Update, Delete, Toggle Publish/Draft).
  - Full **CRUD Operations** for Question Banks (Multiple Choice Questions, Options A-D, Points, Explanations).
  - Submissions & Analytics Console (View all student attempts, scores, percentage, pass/fail status, and detailed answer sheets).
  - User Directory Management.

### 🛡️ Anti-Cheat & Security
- **Secure Question Projection**: Students receive question options without correct answers or explanations prior to submitting.
- **Proctoring Tracker**: Window blur and tab switching events are actively logged and displayed in the instructor's submission report.
- **JWT Authentication**: Passwords hashed using `bcryptjs` (salt rounds: 10), state protected with signed JSON Web Tokens.

### 💾 Dual Database Architecture (PostgreSQL + Smart Fallback)
- **Primary Engine**: Native **PostgreSQL** (`pg` connection pool with relational schema, foreign keys, and indexes).
- **Zero-Config Fallback**: Automatic local SQLite fallback so the system runs out of the box even before configuring your PostgreSQL password!

---

## 🏗️ System Architecture & Database Schema

### Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ EXAMS : "creates"
    USERS ||--o{ SUBMISSIONS : "takes"
    EXAMS ||--o{ QUESTIONS : "contains"
    EXAMS ||--o{ SUBMISSIONS : "records"

    USERS {
        int id PK
        string name
        string email UK
        string password
        string role "student | admin"
        timestamp created_at
    }

    EXAMS {
        int id PK
        string title
        text description
        int duration_minutes
        int total_marks
        int passing_marks
        boolean is_published
        int created_by FK
        timestamp created_at
    }

    QUESTIONS {
        int id PK
        int exam_id FK
        text question_text
        text option_a
        text option_b
        text option_c
        text option_d
        string correct_option "A | B | C | D"
        int marks
        text explanation
    }

    SUBMISSIONS {
        int id PK
        int user_id FK
        int exam_id FK
        int score
        int total_marks
        numeric percentage
        boolean passed
        int tab_switches
        json answers
        timestamp submitted_at
    }
```

---

## 📁 Project Directory Structure

```
online-exam-system/
├── .env.example              # Sample environment configuration
├── .env                      # Active environment configuration
├── .gitignore                # Git ignore rules
├── package.json              # NPM dependencies & scripts
├── README.md                 # Full documentation
├── database/
│   ├── schema.sql            # PostgreSQL DDL table definitions & indexes
│   └── init-db.js            # PostgreSQL schema migration runner
├── src/
│   ├── config/
│   │   └── db.js             # Dual-engine database driver (PostgreSQL + SQLite)
│   ├── middleware/
│   │   └── auth.js           # JWT verification & RBAC authorization
│   ├── routes/
│   │   ├── auth.routes.js    # Register, Login, Profile endpoints
│   │   ├── exam.routes.js    # CRUD Exams & Publish state endpoints
│   │   ├── question.routes.js# CRUD Question bank endpoints
│   │   ├── submission.routes.js # Submit attempt, evaluate & scorecard review
│   │   └── stats.routes.js   # Analytics & dashboard metrics
│   └── server.js             # Express.js server entry point
└── public/
    ├── index.html            # Landing page + Auth modal + Demo logins
    ├── dashboard.html        # Student portal + History scorecard viewer
    ├── exam.html             # Live exam hall + Timer + Question palette
    ├── admin.html            # Instructor management console
    ├── css/
    │   └── style.css         # Modern, responsive CSS3 design
    └── js/
        ├── api.js            # Central API fetch client & JWT token manager
        ├── auth.js           # Login & registration handler
        ├── dashboard.js      # Student dashboard logic
        ├── exam.js           # Live examination engine
        └── admin.js          # Instructor CRUD & analytics logic
```

---

## 🚀 Quick Start Guide

### 1. Prerequisites
- **Node.js** (v18.0.0 or higher)
- **PostgreSQL** (Installed and running, or use automatic local fallback)

### 2. Installation
Clone or navigate to the project root directory:
```bash
cd online-exam-system
npm install
```

### 3. PostgreSQL Database Setup (Recommended)
1. Open PostgreSQL command line (`psql`) or pgAdmin and create the database:
   ```sql
   CREATE DATABASE online_exam_db;
   ```
2. Update `.env` with your PostgreSQL password:
   ```env
   DB_HOST=localhost
   DB_PORT=5432
   DB_USER=postgres
   DB_PASSWORD=your_actual_password
   DB_NAME=online_exam_db
   ```
3. Initialize tables:
   ```bash
   npm run db:init
   ```

*(Note: If PostgreSQL credentials are not configured, the system automatically runs on local embedded SQLite so you can test immediately without any downtime!)*

### 4. Run the Application
```bash
npm start
```
Or for auto-reloading development mode:
```bash
npm run dev
```

Open your browser at: **`http://localhost:5000`**

---

## 🔑 Pre-Seeded Demo Accounts

You can click the **"Quick One-Click Demo Logins"** buttons directly on the landing page or use:

| Role | Email | Password | Access Level |
| :--- | :--- | :--- | :--- |
| **Instructor / Admin** | `admin@exam.com` | `admin123` | Full CRUD for exams, questions, results review |
| **Student** | `student@exam.com` | `student123` | Take live exams, instant scorecard, result history |

---

## 📡 REST API Reference

### 🔐 Authentication (`/api/auth`)
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Register student or instructor | Public |
| `POST` | `/api/auth/login` | Sign in & receive JWT token | Public |
| `GET` | `/api/auth/me` | Fetch current authenticated user | Authenticated |
| `GET` | `/api/auth/users` | List all registered users | Admin only |

### 📝 Examinations (`/api/exams`)
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/exams` | Get published exams (Student) or all exams (Admin) | Authenticated |
| `GET` | `/api/exams/:id` | Get exam details | Authenticated |
| `POST` | `/api/exams` | Create a new examination | Admin only |
| `PUT` | `/api/exams/:id` | Update examination details | Admin only |
| `DELETE` | `/api/exams/:id` | Delete examination (cascading) | Admin only |
| `PATCH` | `/api/exams/:id/publish` | Toggle publish / draft status | Admin only |

### ❓ Question Bank (`/api`)
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/exams/:examId/questions` | Get questions for exam (Student answers hidden) | Authenticated |
| `POST` | `/api/exams/:examId/questions` | Add question to exam | Admin only |
| `PUT` | `/api/questions/:id` | Update question | Admin only |
| `DELETE` | `/api/questions/:id` | Delete question | Admin only |

### 📊 Submissions & Results (`/api`)
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/exams/:examId/submit` | Submit answers & compute grade | Student |
| `GET` | `/api/submissions/my-results` | View current student's exam history | Student |
| `GET` | `/api/submissions/:id` | View detailed scorecard breakdown | Authenticated |
| `GET` | `/api/submissions/exam/:examId`| View all student attempts for exam | Admin only |

### 📈 System Statistics (`/api/stats`)
| Method | Endpoint | Description | Access |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/stats/dashboard` | Key performance indicators & pass rates | Admin only |

---

## 🐙 Git & GitHub Integration

To publish this project to your GitHub repository:

```bash
# 1. Check git status
git status

# 2. Stage all files
git add .

# 3. Create your initial commit
git commit -m "feat: complete online examination management system with PostgreSQL, JWT & REST API"

# 4. Link to your remote GitHub repository
git remote add origin https://github.com/<your-username>/online-examination-system.git

# 5. Push to main branch
git push -u origin main
```

---

## 📄 License
This project is open-source and available under the **MIT License**.
#   o n l i n e - e x a m - s y s t e m  
 