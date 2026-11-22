const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { verifyToken, requireRole } = require('../middleware/auth');

/**
 * @route   GET /api/stats/dashboard
 * @desc    Get system-wide summary metrics for instructor dashboard
 */
router.get('/dashboard', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const examsCount = await db.query('SELECT COUNT(*) as count FROM exams');
    const questionsCount = await db.query('SELECT COUNT(*) as count FROM questions');
    const studentsCount = await db.query("SELECT COUNT(*) as count FROM users WHERE role = 'student'");
    const submissionsCount = await db.query('SELECT COUNT(*) as count FROM submissions');

    const subStats = await db.query(`
      SELECT 
        AVG(percentage) as avg_percentage,
        SUM(CASE WHEN passed = true OR passed = 1 THEN 1 ELSE 0 END) as passed_count,
        COUNT(*) as total_attempts
      FROM submissions
    `);

    const recentSubmissions = await db.query(`
      SELECT 
        s.id, 
        s.score, 
        s.total_marks, 
        s.percentage, 
        s.passed, 
        s.submitted_at,
        u.name as student_name,
        e.title as exam_title
      FROM submissions s
      JOIN users u ON s.user_id = u.id
      JOIN exams e ON s.exam_id = e.id
      ORDER BY s.submitted_at DESC
      LIMIT 5
    `);

    const totalAttempts = parseInt(subStats.rows[0].total_attempts || '0', 10);
    const passedCount = parseInt(subStats.rows[0].passed_count || '0', 10);
    const passRate = totalAttempts > 0 ? parseFloat(((passedCount / totalAttempts) * 100).toFixed(1)) : 0;
    const avgPercentage = parseFloat(subStats.rows[0].avg_percentage || '0').toFixed(1);

    return res.json({
      success: true,
      stats: {
        totalExams: parseInt(examsCount.rows[0].count || examsCount.rows[0]['COUNT(*)'] || '0', 10),
        totalQuestions: parseInt(questionsCount.rows[0].count || questionsCount.rows[0]['COUNT(*)'] || '0', 10),
        totalStudents: parseInt(studentsCount.rows[0].count || studentsCount.rows[0]['COUNT(*)'] || '0', 10),
        totalSubmissions: parseInt(submissionsCount.rows[0].count || submissionsCount.rows[0]['COUNT(*)'] || '0', 10),
        averagePercentage: parseFloat(avgPercentage),
        passRate: parseFloat(passRate),
        databaseDriver: db.getDriverName(),
        isPostgres: db.getIsPostgres()
      },
      recentSubmissions: recentSubmissions.rows
    });
  } catch (error) {
    console.error('Stats Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve stats.' });
  }
});

module.exports = router;
