const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { verifyToken, requireRole } = require('../middleware/auth');

/**
 * @route   GET /api/exams
 * @desc    Get exams list.
 *          Students only see published exams (with their submission status).
 *          Admins see all exams with question counts & stats.
 */
router.get('/', verifyToken, async (req, res) => {
  try {
    const isStudent = req.user.role === 'student';

    if (isStudent) {
      // Get published exams + check if current student attempted
      const examsQuery = `
        SELECT 
          e.id, 
          e.title, 
          e.description, 
          e.duration_minutes, 
          e.total_marks, 
          e.passing_marks, 
          e.is_published, 
          e.created_at,
          (SELECT COUNT(*) FROM questions q WHERE q.exam_id = e.id) as question_count,
          s.id as submission_id,
          s.score as last_score,
          s.passed as last_passed,
          s.submitted_at as last_submitted_at
        FROM exams e
        LEFT JOIN submissions s ON s.exam_id = e.id AND s.user_id = $1
        WHERE e.is_published = true OR e.is_published = 1
        ORDER BY e.created_at DESC
      `;
      const result = await db.query(examsQuery, [req.user.id]);
      return res.json({ success: true, exams: result.rows });
    } else {
      // Admin sees all exams with counts
      const adminExamsQuery = `
        SELECT 
          e.*,
          u.name as creator_name,
          (SELECT COUNT(*) FROM questions q WHERE q.exam_id = e.id) as question_count,
          (SELECT COUNT(*) FROM submissions s WHERE s.exam_id = e.id) as submission_count
        FROM exams e
        LEFT JOIN users u ON e.created_by = u.id
        ORDER BY e.created_at DESC
      `;
      const result = await db.query(adminExamsQuery);
      return res.json({ success: true, exams: result.rows });
    }
  } catch (error) {
    console.error('Fetch Exams Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve exams.' });
  }
});

/**
 * @route   GET /api/exams/:id
 * @desc    Get single exam details
 */
router.get('/:id', verifyToken, async (req, res) => {
  try {
    const examId = req.params.id;
    const examResult = await db.query(
      `SELECT e.*, (SELECT COUNT(*) FROM questions WHERE exam_id = e.id) as question_count
       FROM exams e WHERE e.id = $1`,
      [examId]
    );

    if (examResult.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Exam not found.' });
    }

    const exam = examResult.rows[0];

    // If student and exam is unpublished, deny
    if (req.user.role === 'student' && !exam.is_published) {
      return res.status(403).json({ success: false, message: 'This exam is not currently available.' });
    }

    // Check if student has already completed
    let lastSubmission = null;
    if (req.user.role === 'student') {
      const subRes = await db.query(
        'SELECT * FROM submissions WHERE exam_id = $1 AND user_id = $2 ORDER BY submitted_at DESC LIMIT 1',
        [examId, req.user.id]
      );
      if (subRes.rows.length > 0) {
        lastSubmission = subRes.rows[0];
      }
    }

    return res.json({
      success: true,
      exam,
      lastSubmission
    });
  } catch (error) {
    console.error('Get Exam By ID Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve exam details.' });
  }
});

/**
 * @route   POST /api/exams
 * @desc    Create a new exam (Admin only)
 */
router.post('/', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const { title, description, duration_minutes, total_marks, passing_marks, is_published } = req.body;

    if (!title) {
      return res.status(400).json({ success: false, message: 'Exam title is required.' });
    }

    const duration = parseInt(duration_minutes, 10) || 30;
    const marks = parseInt(total_marks, 10) || 100;
    const pass = parseInt(passing_marks, 10) || 40;
    const published = is_published ? (db.getIsPostgres() ? true : 1) : (db.getIsPostgres() ? false : 0);

    const insertRes = await db.query(
      `INSERT INTO exams (title, description, duration_minutes, total_marks, passing_marks, is_published, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ${db.getIsPostgres() ? 'RETURNING *' : ''}`,
      [title.trim(), description || '', duration, marks, pass, published, req.user.id]
    );

    let createdExam;
    if (db.getIsPostgres()) {
      createdExam = insertRes.rows[0];
    } else {
      const fetchCreated = await db.query('SELECT * FROM exams WHERE id = $1', [insertRes.rows[0].id]);
      createdExam = fetchCreated.rows[0];
    }

    return res.status(201).json({
      success: true,
      message: 'Exam created successfully!',
      exam: createdExam
    });
  } catch (error) {
    console.error('Create Exam Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create exam.' });
  }
});

/**
 * @route   PUT /api/exams/:id
 * @desc    Update exam details (Admin only)
 */
router.put('/:id', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const examId = req.params.id;
    const { title, description, duration_minutes, total_marks, passing_marks, is_published } = req.body;

    const check = await db.query('SELECT id FROM exams WHERE id = $1', [examId]);
    if (check.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Exam not found.' });
    }

    const duration = parseInt(duration_minutes, 10) || 30;
    const marks = parseInt(total_marks, 10) || 100;
    const pass = parseInt(passing_marks, 10) || 40;
    const published = is_published ? (db.getIsPostgres() ? true : 1) : (db.getIsPostgres() ? false : 0);

    await db.query(
      `UPDATE exams 
       SET title = $1, description = $2, duration_minutes = $3, total_marks = $4, passing_marks = $5, is_published = $6, updated_at = CURRENT_TIMESTAMP
       WHERE id = $7`,
      [title, description, duration, marks, pass, published, examId]
    );

    const updated = await db.query('SELECT * FROM exams WHERE id = $1', [examId]);

    return res.json({
      success: true,
      message: 'Exam updated successfully!',
      exam: updated.rows[0]
    });
  } catch (error) {
    console.error('Update Exam Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update exam.' });
  }
});

/**
 * @route   PATCH /api/exams/:id/publish
 * @desc    Toggle publish status (Admin only)
 */
router.patch('/:id/publish', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const examId = req.params.id;
    const examRes = await db.query('SELECT id, is_published FROM exams WHERE id = $1', [examId]);

    if (examRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Exam not found.' });
    }

    const currentStatus = Boolean(examRes.rows[0].is_published);
    const newStatus = !currentStatus;
    const statusVal = db.getIsPostgres() ? newStatus : (newStatus ? 1 : 0);

    await db.query('UPDATE exams SET is_published = $1 WHERE id = $2', [statusVal, examId]);

    return res.json({
      success: true,
      message: `Exam has been ${newStatus ? 'published' : 'unpublished'}.`,
      is_published: newStatus
    });
  } catch (error) {
    console.error('Publish Toggle Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to change publish status.' });
  }
});

/**
 * @route   DELETE /api/exams/:id
 * @desc    Delete exam and all cascading questions/submissions (Admin only)
 */
router.delete('/:id', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const examId = req.params.id;
    const check = await db.query('SELECT id, title FROM exams WHERE id = $1', [examId]);

    if (check.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Exam not found.' });
    }

    await db.query('DELETE FROM exams WHERE id = $1', [examId]);

    return res.json({
      success: true,
      message: `Exam "${check.rows[0].title}" deleted successfully.`
    });
  } catch (error) {
    console.error('Delete Exam Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete exam.' });
  }
});

module.exports = router;
