/**
 * PostgreSQL Database Initialization Script
 * Run with: npm run db:init
 */
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

async function runInit() {
  console.log('--- Initializing Online Examination System PostgreSQL Database ---');
  console.log(`Target: ${process.env.DB_USER}@${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME}`);

  const pool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: process.env.DB_NAME || 'online_exam_db'
  });

  try {
    const schemaPath = path.join(__dirname, 'schema.sql');
    const sql = fs.readFileSync(schemaPath, 'utf8');

    console.log('Executing schema.sql...');
    await pool.query(sql);
    console.log('PostgreSQL Tables and Indexes created successfully!');
    await pool.end();
    process.exit(0);
  } catch (err) {
    console.error('PostgreSQL Initialization Error:', err.message);
    console.log('\nTip: If the database "online_exam_db" does not exist yet, create it using:');
    console.log('  psql -U postgres -c "CREATE DATABASE online_exam_db;"');
    console.log('Then update your password in .env and rerun "npm run db:init".');
    await pool.end();
    process.exit(1);
  }
}

runInit();
