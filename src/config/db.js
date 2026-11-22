const { Pool } = require('pg');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');
require('dotenv').config();

let dbClient = null;
let isPostgres = false;
let driverName = 'Unknown';

// Configure PostgreSQL Pool
const pgPool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  database: process.env.DB_NAME || 'online_exam_db',
  connectionTimeoutMillis: 3000
});

/**
 * Execute a query with unified interface:
 * db.query("SELECT * FROM users WHERE email = $1", [email])
 * Returns: { rows: [...], rowCount: number }
 */
async function query(sql, params = []) {
  if (isPostgres) {
    const res = await pgPool.query(sql, params);
    return { rows: res.rows, rowCount: res.rowCount };
  } else {
    // SQLite Fallback query execution
    // Convert PostgreSQL style $1, $2 to SQLite ? placeholders
    let sqliteSql = sql.replace(/\$(\d+)/g, '?');
    
    // Normalize boolean comparisons and JSON functions if needed
    const trimmed = sqliteSql.trim().toUpperCase();
    const isSelect = trimmed.startsWith('SELECT');

    return new Promise((resolve, reject) => {
      if (isSelect) {
        dbClient.all(sqliteSql, params, (err, rows) => {
          if (err) return reject(err);
          // Parse JSON answers column if present
          const processed = (rows || []).map(r => {
            if (r && typeof r.answers === 'string') {
              try { r.answers = JSON.parse(r.answers); } catch (e) {}
            }
            if (r && r.is_published !== undefined) {
              r.is_published = Boolean(r.is_published);
            }
            if (r && r.passed !== undefined) {
              r.passed = Boolean(r.passed);
            }
            return r;
          });
          resolve({ rows: processed, rowCount: processed.length });
        });
      } else {
        dbClient.run(sqliteSql, params, function (err) {
          if (err) return reject(err);
          resolve({
            rows: [{ id: this.lastID }],
            rowCount: this.changes,
            lastID: this.lastID
          });
        });
      }
    });
  }
}

/**
 * Initialize PostgreSQL tables
 */
async function initPgTables() {
  await pgPool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      email VARCHAR(150) UNIQUE NOT NULL,
      password VARCHAR(255) NOT NULL,
      role VARCHAR(20) NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin', 'instructor')),
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS exams (
      id SERIAL PRIMARY KEY,
      title VARCHAR(200) NOT NULL,
      description TEXT,
      duration_minutes INTEGER NOT NULL DEFAULT 30,
      total_marks INTEGER NOT NULL DEFAULT 100,
      passing_marks INTEGER NOT NULL DEFAULT 40,
      is_published BOOLEAN NOT NULL DEFAULT FALSE,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS questions (
      id SERIAL PRIMARY KEY,
      exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      question_text TEXT NOT NULL,
      option_a TEXT NOT NULL,
      option_b TEXT NOT NULL,
      option_c TEXT NOT NULL,
      option_d TEXT NOT NULL,
      correct_option VARCHAR(1) NOT NULL CHECK (correct_option IN ('A', 'B', 'C', 'D')),
      marks INTEGER NOT NULL DEFAULT 1,
      explanation TEXT,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS submissions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      score INTEGER NOT NULL DEFAULT 0,
      total_marks INTEGER NOT NULL DEFAULT 0,
      percentage NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
      passed BOOLEAN NOT NULL DEFAULT FALSE,
      tab_switches INTEGER NOT NULL DEFAULT 0,
      answers JSONB DEFAULT '{}'::jsonb,
      started_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      submitted_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

/**
 * Initialize SQLite tables
 */
function initSqliteTables() {
  return new Promise((resolve, reject) => {
    dbClient.serialize(() => {
      dbClient.run(`
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          email TEXT UNIQUE NOT NULL,
          password TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'student',
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      dbClient.run(`
        CREATE TABLE IF NOT EXISTS exams (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          description TEXT,
          duration_minutes INTEGER NOT NULL DEFAULT 30,
          total_marks INTEGER NOT NULL DEFAULT 100,
          passing_marks INTEGER NOT NULL DEFAULT 40,
          is_published INTEGER NOT NULL DEFAULT 0,
          created_by INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY(created_by) REFERENCES users(id)
        )
      `);

      dbClient.run(`
        CREATE TABLE IF NOT EXISTS questions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          exam_id INTEGER NOT NULL,
          question_text TEXT NOT NULL,
          option_a TEXT NOT NULL,
          option_b TEXT NOT NULL,
          option_c TEXT NOT NULL,
          option_d TEXT NOT NULL,
          correct_option TEXT NOT NULL,
          marks INTEGER NOT NULL DEFAULT 1,
          explanation TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY(exam_id) REFERENCES exams(id) ON DELETE CASCADE
        )
      `);

      dbClient.run(`
        CREATE TABLE IF NOT EXISTS submissions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL,
          exam_id INTEGER NOT NULL,
          score INTEGER NOT NULL DEFAULT 0,
          total_marks INTEGER NOT NULL DEFAULT 0,
          percentage REAL NOT NULL DEFAULT 0.00,
          passed INTEGER NOT NULL DEFAULT 0,
          tab_switches INTEGER NOT NULL DEFAULT 0,
          answers TEXT DEFAULT '{}',
          started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY(exam_id) REFERENCES exams(id) ON DELETE CASCADE
        )
      `, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  });
}

/**
 * Seed initial administrative & student accounts and demo exams
 */
async function seedDefaultData() {
  // Check if users already exist
  const existingUsers = await query("SELECT COUNT(*) as count FROM users");
  const count = parseInt(existingUsers.rows[0].count || existingUsers.rows[0]['COUNT(*)'] || '0', 10);
  
  if (count > 0) {
    return; // Already seeded
  }

  console.log('Seeding initial demo data for Online Examination Management System...');

  const adminHash = await bcrypt.hash('admin123', 10);
  const studentHash = await bcrypt.hash('student123', 10);

  // Insert Admin & Student
  await query(
    `INSERT INTO users (name, email, password, role) VALUES ($1, $2, $3, $4)`,
    ['Prof. Alexander Wright (Admin)', 'admin@exam.com', adminHash, 'admin']
  );
  await query(
    `INSERT INTO users (name, email, password, role) VALUES ($1, $2, $3, $4)`,
    ['Emma Watson (Student)', 'student@exam.com', studentHash, 'student']
  );

  // Get Admin ID
  const adminRes = await query("SELECT id FROM users WHERE email = $1", ['admin@exam.com']);
  const adminId = adminRes.rows[0].id;

  // Insert Exam 1: Full-Stack Web Development Fundamentals
  const exam1 = await query(
    `INSERT INTO exams (title, description, duration_minutes, total_marks, passing_marks, is_published, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7) ${isPostgres ? 'RETURNING id' : ''}`,
    [
      'Full-Stack Web Development (HTML5, CSS3, JS & Node.js)',
      'Comprehensive assessment covering responsive design, JavaScript ES6+, REST API principles, and Express.js architecture.',
      15, // 15 minutes
      50,
      20,
      isPostgres ? true : 1,
      adminId
    ]
  );
  const exam1Id = isPostgres ? exam1.rows[0].id : exam1.rows[0].id;

  // Insert Questions for Exam 1
  const questions1 = [
    {
      text: 'Which HTML5 semantic element is most suitable for encapsulating self-contained blog posts or syndicated news articles?',
      a: '<section>',
      b: '<article>',
      c: '<main>',
      d: '<aside>',
      correct: 'B',
      marks: 10,
      exp: '<article> is designed for self-contained compositions in a document, page, or site intended to be independently distributable.'
    },
    {
      text: 'In CSS3 Flexbox layout, which property defines the alignment of flex items along the cross axis?',
      a: 'justify-content',
      b: 'align-items',
      c: 'flex-direction',
      d: 'align-content',
      correct: 'B',
      marks: 10,
      exp: '"align-items" aligns flex items along the cross axis, whereas "justify-content" aligns along the main axis.'
    },
    {
      text: 'Which status code should a RESTful API return when a new resource is successfully created via a POST request?',
      a: '200 OK',
      b: '201 Created',
      c: '204 No Content',
      d: '202 Accepted',
      correct: 'B',
      marks: 10,
      exp: 'HTTP 201 Created is the standard response indicating that the request has succeeded and led to resource creation.'
    },
    {
      text: 'How does JSON Web Token (JWT) encode its payload to be safely transmitted across URLs and HTTP headers?',
      a: 'Base64Url encoding',
      b: 'SHA-256 Hashing',
      c: 'AES-256 Symmetric Encryption',
      d: 'Hexadecimal formatting',
      correct: 'A',
      marks: 10,
      exp: 'JWT parts (header, payload, signature) are Base64Url-encoded strings separated by dots.'
    },
    {
      text: 'In Express.js, what is the role of the "next()" parameter in middleware functions?',
      a: 'It sends the response immediately to the client',
      b: 'It passes control to the next middleware or route handler in the execution pipeline',
      c: 'It restarts the Express HTTP server process',
      d: 'It closes the PostgreSQL database connection',
      correct: 'B',
      marks: 10,
      exp: 'Calling next() invokes the next middleware function in the app stack.'
    }
  ];

  for (const q of questions1) {
    await query(
      `INSERT INTO questions (exam_id, question_text, option_a, option_b, option_c, option_d, correct_option, marks, explanation)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [exam1Id, q.text, q.a, q.b, q.c, q.d, q.correct, q.marks, q.exp]
    );
  }

  // Insert Exam 2: PostgreSQL & Relational Database Mastery
  const exam2 = await query(
    `INSERT INTO exams (title, description, duration_minutes, total_marks, passing_marks, is_published, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7) ${isPostgres ? 'RETURNING id' : ''}`,
    [
      'PostgreSQL & Database Engineering Essentials',
      'Test your knowledge on ACID transactions, indexing strategies, primary/foreign keys, and SQL queries.',
      10, // 10 minutes
      40,
      20,
      isPostgres ? true : 1,
      adminId
    ]
  );
  const exam2Id = isPostgres ? exam2.rows[0].id : exam2.rows[0].id;

  const questions2 = [
    {
      text: 'Which constraint ensures that no duplicate values are entered in specific columns of a PostgreSQL table?',
      a: 'FOREIGN KEY',
      b: 'UNIQUE',
      c: 'CHECK',
      d: 'NOT NULL',
      correct: 'B',
      marks: 10,
      exp: 'The UNIQUE constraint ensures that all values in a column or set of columns are distinct.'
    },
    {
      text: 'Which ACID property guarantees that database transactions are fully committed or completely rolled back if an error occurs?',
      a: 'Atomicity',
      b: 'Consistency',
      c: 'Isolation',
      d: 'Durability',
      correct: 'A',
      marks: 10,
      exp: 'Atomicity guarantees that all operations within a transaction succeed together or none of them are applied.'
    },
    {
      text: 'What default index type does PostgreSQL create when you define a PRIMARY KEY on a table?',
      a: 'Hash Index',
      b: 'B-tree Index',
      c: 'GIN Index',
      d: 'BRIN Index',
      correct: 'B',
      marks: 10,
      exp: 'PostgreSQL automatically creates a B-tree index for primary key and unique constraints.'
    },
    {
      text: 'What is the purpose of connection pooling (e.g. pg.Pool) in Node.js PostgreSQL applications?',
      a: 'To store cached HTML pages in the database',
      b: 'To reuse existing database connections rather than opening and closing connections on every HTTP request',
      c: 'To encrypt table records on disk',
      d: 'To convert SQL queries into JavaScript objects',
      correct: 'B',
      marks: 10,
      exp: 'Connection pooling reuses an active set of database connections, drastically cutting connection overhead.'
    }
  ];

  for (const q of questions2) {
    await query(
      `INSERT INTO questions (exam_id, question_text, option_a, option_b, option_c, option_d, correct_option, marks, explanation)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [exam2Id, q.text, q.a, q.b, q.c, q.d, q.correct, q.marks, q.exp]
    );
  }

  console.log('Demo exams, questions, and accounts seeded successfully!');
}

/**
 * Initialize Database Connection
 */
async function initDB() {
  try {
    // Attempt connecting to PostgreSQL
    const testRes = await pgPool.query('SELECT NOW()');
    isPostgres = true;
    driverName = 'PostgreSQL';
    console.log(`[Database] Connected to PostgreSQL successfully at ${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME}`);
    await initPgTables();
    await seedDefaultData();
    return { driver: driverName, isPostgres: true };
  } catch (pgError) {
    console.warn(`[Database] PostgreSQL connection failed (${pgError.message}).`);
    console.warn(`[Database] Switching to embedded SQLite fallback engine to ensure immediate functionality.`);

    return new Promise((resolve, reject) => {
      const dbPath = path.resolve(__dirname, '../../online_exam.sqlite');
      dbClient = new sqlite3.Database(dbPath, async (err) => {
        if (err) {
          console.error('[Database] Failed to open SQLite fallback database:', err);
          return reject(err);
        }
        isPostgres = false;
        driverName = 'SQLite (Zero-Config Fallback)';
        console.log(`[Database] Connected to SQLite local storage at: ${dbPath}`);
        try {
          await initSqliteTables();
          await seedDefaultData();
          resolve({ driver: driverName, isPostgres: false });
        } catch (initErr) {
          reject(initErr);
        }
      });
    });
  }
}

module.exports = {
  query,
  initDB,
  getDriverName: () => driverName,
  getIsPostgres: () => isPostgres,
  pgPool
};
