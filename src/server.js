const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const path = require('path');
require('dotenv').config();

const db = require('./config/db');

// Import Route Handlers
const authRoutes = require('./routes/auth.routes');
const examRoutes = require('./routes/exam.routes');
const questionRoutes = require('./routes/question.routes');
const submissionRoutes = require('./routes/submission.routes');
const statsRoutes = require('./routes/stats.routes');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));

// Serve Front-End Static Files from 'public' directory
app.use(express.static(path.join(__dirname, '../public')));

// REST API Health Check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ONLINE',
    service: 'Online Examination Management System API',
    database: db.getDriverName(),
    timestamp: new Date().toISOString()
  });
});

// Mount REST API Endpoints
app.use('/api/auth', authRoutes);
app.use('/api/exams', examRoutes);
app.use('/api', questionRoutes);
app.use('/api/submissions', submissionRoutes);
app.use('/api', submissionRoutes); // for /api/exams/:examId/submit
app.use('/api/stats', statsRoutes);

// 404 handler for unknown API routes
app.use('/api', (req, res) => {
  res.status(404).json({ success: false, message: `API route ${req.originalUrl} not found.` });
});

// Fallback to index.html for unknown web page routes
app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.startsWith('/api')) {
    return res.sendFile(path.join(__dirname, '../public/index.html'));
  }
  next();
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('Unhandled Application Error:', err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal server error occurred.'
  });
});

// Start Server after Database Initialization
async function startServer() {
  try {
    console.log('Connecting to database...');
    const dbInfo = await db.initDB();
    console.log(`Database initialized using: [${dbInfo.driver}]`);

    app.listen(PORT, () => {
      console.log(`=======================================================`);
      console.log(`  ONLINE EXAMINATION MANAGEMENT SYSTEM SERVER RUNNING   `);
      console.log(`  Port: http://localhost:${PORT}                         `);
      console.log(`  Database Engine: ${db.getDriverName()}                `);
      console.log(`  REST API Health: http://localhost:${PORT}/api/health   `);
      console.log(`=======================================================`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

startServer();
