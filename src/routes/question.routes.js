const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { verifyToken, requireRole } = require('../middleware/auth');

/**
 * @route   GET /api/exams/:examId/questions
 * @desc    Get questions for an exam.
 *          Students DO NOT receive the correct_option or explanation (Anti-cheat).
 *          Admins receive all fields.
 */
router.get('/exams/:examId/questions', verifyToken, async (req, res) => {
  try {
    const examId = req.params.examId;
    const isStudent = req.user.role === 'student';

    let sql;
    if (isStudent) {
      // Secure student projection: hide answers & explanations
      sql = `
        SELECT id, exam_id, question_text, option_a, option_b, option_c, option_d, marks
        FROM questions 
        WHERE exam_id = $1 
        ORDER BY id ASC
      `;
    } else {
      // Admin projection: full details
      sql = `
        SELECT id, exam_id, question_text, option_a, option_b, option_c, option_d, correct_option, marks, explanation, created_at
        FROM questions 
        WHERE exam_id = $1 
        ORDER BY id ASC
      `;
    }

    const result = await db.query(sql, [examId]);
    return res.json({ success: true, count: result.rows.length, questions: result.rows });
  } catch (error) {
    console.error('Fetch Questions Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve questions.' });
  }
});

/**
 * @route   POST /api/exams/:examId/questions
 * @desc    Add a new question to an exam (Admin only)
 */
router.post('/exams/:examId/questions', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const examId = req.params.examId;
    const { question_text, option_a, option_b, option_c, option_d, correct_option, marks, explanation } = req.body;

    if (!question_text || !option_a || !option_b || !option_c || !option_d || !correct_option) {
      return res.status(400).json({
        success: false,
        message: 'Question text, 4 options, and correct option are required.'
      });
    }

    const validOption = correct_option.toUpperCase();
    if (!['A', 'B', 'C', 'D'].includes(validOption)) {
      return res.status(400).json({ success: false, message: 'Correct option must be A, B, C, or D.' });
    }

    const qMarks = parseInt(marks, 10) || 1;

    // Verify exam exists
    const examCheck = await db.query('SELECT id FROM exams WHERE id = $1', [examId]);
    if (examCheck.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Exam not found.' });
    }

    const insertSql = `
      INSERT INTO questions (exam_id, question_text, option_a, option_b, option_c, option_d, correct_option, marks, explanation)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ${db.getIsPostgres() ? 'RETURNING *' : ''}
    `;

    const insertRes = await db.query(insertSql, [
      examId,
      question_text.trim(),
      option_a.trim(),
      option_b.trim(),
      option_c.trim(),
      option_d.trim(),
      validOption,
      qMarks,
      explanation ? explanation.trim() : ''
    ]);

    let createdQ;
    if (db.getIsPostgres()) {
      createdQ = insertRes.rows[0];
    } else {
      const fetchQ = await db.query('SELECT * FROM questions WHERE id = $1', [insertRes.rows[0].id]);
      createdQ = fetchQ.rows[0];
    }

    // Auto-update exam's total_marks by summing all question marks
    const sumResult = await db.query('SELECT SUM(marks) as total FROM questions WHERE exam_id = $1', [examId]);
    const totalExamMarks = parseInt(sumResult.rows[0].total || '0', 10);
    if (totalExamMarks > 0) {
      await db.query('UPDATE exams SET total_marks = $1 WHERE id = $2', [totalExamMarks, examId]);
    }

    return res.status(201).json({
      success: true,
      message: 'Question added successfully!',
      question: createdQ
    });
  } catch (error) {
    console.error('Add Question Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to add question.' });
  }
});

/**
 * @route   PUT /api/questions/:id
 * @desc    Update question details (Admin only)
 */
router.put('/questions/:id', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const questionId = req.params.id;
    const { question_text, option_a, option_b, option_c, option_d, correct_option, marks, explanation } = req.body;

    const check = await db.query('SELECT id, exam_id FROM questions WHERE id = $1', [questionId]);
    if (check.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Question not found.' });
    }

    const examId = check.rows[0].exam_id;
    const validOption = (correct_option || 'A').toUpperCase();
    const qMarks = parseInt(marks, 10) || 1;

    await db.query(`
      UPDATE questions 
      SET question_text = $1, option_a = $2, option_b = $3, option_c = $4, option_d = $5, correct_option = $6, marks = $7, explanation = $8
      WHERE id = $9
    `, [question_text, option_a, option_b, option_c, option_d, validOption, qMarks, explanation || '', questionId]);

    // Recalculate exam total marks
    const sumResult = await db.query('SELECT SUM(marks) as total FROM questions WHERE exam_id = $1', [examId]);
    const totalExamMarks = parseInt(sumResult.rows[0].total || '0', 10);
    if (totalExamMarks > 0) {
      await db.query('UPDATE exams SET total_marks = $1 WHERE id = $2', [totalExamMarks, examId]);
    }

    const updated = await db.query('SELECT * FROM questions WHERE id = $1', [questionId]);

    return res.json({
      success: true,
      message: 'Question updated successfully!',
      question: updated.rows[0]
    });
  } catch (error) {
    console.error('Update Question Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update question.' });
  }
});

/**
 * @route   DELETE /api/questions/:id
 * @desc    Delete question (Admin only)
 */
router.delete('/questions/:id', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const questionId = req.params.id;
    const check = await db.query('SELECT id, exam_id FROM questions WHERE id = $1', [questionId]);

    if (check.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Question not found.' });
    }

    const examId = check.rows[0].exam_id;
    await db.query('DELETE FROM questions WHERE id = $1', [questionId]);

    // Recalculate exam total marks
    const sumResult = await db.query('SELECT SUM(marks) as total FROM questions WHERE exam_id = $1', [examId]);
    const totalExamMarks = parseInt(sumResult.rows[0].total || '0', 10);
    await db.query('UPDATE exams SET total_marks = $1 WHERE id = $2', [totalExamMarks, examId]);

    return res.json({
      success: true,
      message: 'Question deleted successfully.'
    });
  } catch (error) {
    console.error('Delete Question Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete question.' });
  }
});

module.exports = router;
