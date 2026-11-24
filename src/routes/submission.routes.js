const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { verifyToken, requireRole } = require('../middleware/auth');

/**
 * @route   POST /api/exams/:examId/submit
 * @desc    Submit an exam attempt, evaluate score, save result, and return performance breakdown
 */
router.post('/exams/:examId/submit', verifyToken, async (req, res) => {
  try {
    const examId = req.params.examId;
    const userId = req.user.id;
    const { answers = {}, tab_switches = 0, tabSwitches = 0 } = req.body;
    const tabSwitchCount = parseInt(tab_switches || tabSwitches, 10) || 0;

    // 1. Fetch exam details
    const examRes = await db.query('SELECT * FROM exams WHERE id = $1', [examId]);
    if (examRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Exam not found.' });
    }
    const exam = examRes.rows[0];

    // 2. Fetch all questions with correct answers
    const qRes = await db.query(
      'SELECT id, question_text, option_a, option_b, option_c, option_d, correct_option, marks, explanation FROM questions WHERE exam_id = $1 ORDER BY id ASC',
      [examId]
    );
    const questions = qRes.rows;

    if (questions.length === 0) {
      return res.status(400).json({ success: false, message: 'This exam has no questions.' });
    }

    // 3. Compute score and build review breakdown
    let totalScore = 0;
    let maxMarks = 0;
    const reviewDetails = [];

    for (const q of questions) {
      const qIdStr = String(q.id);
      const studentAnswer = (answers[qIdStr] || answers[q.id] || null);
      const isCorrect = studentAnswer !== null && studentAnswer.toUpperCase() === q.correct_option.toUpperCase();
      const questionMarks = parseInt(q.marks, 10) || 1;

      maxMarks += questionMarks;
      if (isCorrect) {
        totalScore += questionMarks;
      }

      reviewDetails.push({
        questionId: q.id,
        questionText: q.question_text,
        options: {
          A: q.option_a,
          B: q.option_b,
          C: q.option_c,
          D: q.option_d
        },
        studentAnswer: studentAnswer ? studentAnswer.toUpperCase() : 'Not Answered',
        correctAnswer: q.correct_option.toUpperCase(),
        isCorrect,
        marksAwarded: isCorrect ? questionMarks : 0,
        maxMarks: questionMarks,
        explanation: q.explanation || ''
      });
    }

    const percentage = maxMarks > 0 ? parseFloat(((totalScore / maxMarks) * 100).toFixed(2)) : 0.00;
    const passed = totalScore >= exam.passing_marks;
    const answersJson = JSON.stringify(answers);

    // 4. Save into database
    const insertRes = await db.query(
      `INSERT INTO submissions (user_id, exam_id, score, total_marks, percentage, passed, tab_switches, answers, submitted_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP)
       ${db.getIsPostgres() ? 'RETURNING id, submitted_at' : ''}`,
      [
        userId,
        examId,
        totalScore,
        maxMarks,
        percentage,
        db.getIsPostgres() ? passed : (passed ? 1 : 0),
        tabSwitchCount,
        answersJson
      ]
    );

    const submissionId = isPostgresId(insertRes);

    return res.status(201).json({
      success: true,
      message: 'Exam submitted and evaluated successfully!',
      result: {
        submissionId,
        examTitle: exam.title,
        score: totalScore,
        totalMarks: maxMarks,
        passingMarks: exam.passing_marks,
        percentage,
        passed,
        tabSwitches: tabSwitchCount,
        review: reviewDetails
      }
    });
  } catch (error) {
    console.error('Submit Exam Error:', error);
    return res.status(500).json({ success: false, message: 'Server error evaluating exam submission.' });
  }
});

function isPostgresId(insertRes) {
  if (db.getIsPostgres()) {
    return insertRes.rows[0].id;
  }
  return insertRes.rows[0].id || insertRes.lastID;
}

/**
 * @route   GET /api/submissions/my-results
 * @desc    Get all exam submissions of current student
 */
router.get('/my-results', verifyToken, async (req, res) => {
  try {
    const sql = `
      SELECT 
        s.id, 
        s.exam_id, 
        s.score, 
        s.total_marks, 
        s.percentage, 
        s.passed, 
        s.tab_switches, 
        s.submitted_at,
        e.title as exam_title,
        e.duration_minutes,
        e.passing_marks
      FROM submissions s
      JOIN exams e ON s.exam_id = e.id
      WHERE s.user_id = $1
      ORDER BY s.submitted_at DESC
    `;
    const result = await db.query(sql, [req.user.id]);
    return res.json({ success: true, count: result.rows.length, results: result.rows });
  } catch (error) {
    console.error('Fetch My Results Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve results history.' });
  }
});

/**
 * @route   GET /api/submissions/:id
 * @desc    Get detailed submission scorecard & answer review
 */
router.get('/:id', verifyToken, async (req, res) => {
  try {
    const subId = req.params.id;
    const subRes = await db.query(`
      SELECT 
        s.*, 
        u.name as student_name, 
        u.email as student_email,
        e.title as exam_title,
        e.passing_marks,
        e.duration_minutes
      FROM submissions s
      JOIN users u ON s.user_id = u.id
      JOIN exams e ON s.exam_id = e.id
      WHERE s.id = $1
    `, [subId]);

    if (subRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Submission not found.' });
    }

    const submission = subRes.rows[0];

    // Check ownership: students can only view their own submissions
    if (req.user.role === 'student' && submission.user_id !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Access denied to this submission.' });
    }

    // Fetch questions to build review
    const qRes = await db.query(
      'SELECT id, question_text, option_a, option_b, option_c, option_d, correct_option, marks, explanation FROM questions WHERE exam_id = $1 ORDER BY id ASC',
      [submission.exam_id]
    );

    let parsedAnswers = {};
    if (typeof submission.answers === 'string') {
      try { parsedAnswers = JSON.parse(submission.answers); } catch (e) {}
    } else if (typeof submission.answers === 'object' && submission.answers !== null) {
      parsedAnswers = submission.answers;
    }

    const reviewDetails = qRes.rows.map(q => {
      const qIdStr = String(q.id);
      const studentAnswer = (parsedAnswers[qIdStr] || parsedAnswers[q.id] || null);
      const isCorrect = studentAnswer !== null && studentAnswer.toUpperCase() === q.correct_option.toUpperCase();
      const questionMarks = parseInt(q.marks, 10) || 1;

      return {
        questionId: q.id,
        questionText: q.question_text,
        options: {
          A: q.option_a,
          B: q.option_b,
          C: q.option_c,
          D: q.option_d
        },
        studentAnswer: studentAnswer ? studentAnswer.toUpperCase() : 'Not Answered',
        correctAnswer: q.correct_option.toUpperCase(),
        isCorrect,
        marksAwarded: isCorrect ? questionMarks : 0,
        maxMarks: questionMarks,
        explanation: q.explanation || ''
      };
    });

    return res.json({
      success: true,
      submission: {
        id: submission.id,
        examId: submission.exam_id,
        examTitle: submission.exam_title,
        studentName: submission.student_name,
        studentEmail: submission.student_email,
        score: submission.score,
        totalMarks: submission.total_marks,
        passingMarks: submission.passing_marks,
        percentage: submission.percentage,
        passed: submission.passed,
        tabSwitches: submission.tab_switches,
        submittedAt: submission.submitted_at,
        review: reviewDetails
      }
    });
  } catch (error) {
    console.error('Get Submission Detail Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve submission details.' });
  }
});

/**
 * @route   GET /api/submissions/exam/:examId
 * @desc    Get all student attempts for a specific exam (Admin only)
 */
router.get('/exam/:examId', verifyToken, requireRole('admin'), async (req, res) => {
  try {
    const examId = req.params.examId;
    const sql = `
      SELECT 
        s.id,
        s.user_id,
        s.score,
        s.total_marks,
        s.percentage,
        s.passed,
        s.tab_switches,
        s.submitted_at,
        u.name as student_name,
        u.email as student_email
      FROM submissions s
      JOIN users u ON s.user_id = u.id
      WHERE s.exam_id = $1
      ORDER BY s.submitted_at DESC
    `;
    const result = await db.query(sql, [examId]);
    return res.json({ success: true, count: result.rows.length, submissions: result.rows });
  } catch (error) {
    console.error('Fetch Exam Submissions Error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve exam attempts.' });
  }
});

module.exports = router;
