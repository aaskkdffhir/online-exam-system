/**
 * Student Dashboard Controller
 */

let allExams = [];
let mySubmissions = [];

async function initDashboard() {
  const user = API.getUser();
  const token = API.getToken();

  if (!token || !user) {
    API.showToast('Please log in to access the examination portal.', 'warning');
    setTimeout(() => { window.location.href = '/index.html'; }, 800);
    return;
  }

  // Update greeting
  document.getElementById('student-greeting').textContent = user.name;
  document.getElementById('student-email-tag').textContent = user.email;

  await Promise.all([loadExams(), loadMyResults()]);
  updateDashboardStats();
}

async function loadExams() {
  const container = document.getElementById('exams-list');
  try {
    container.innerHTML = '<div style="text-align: center; padding: 2rem; color: #64748b;">Loading available exams...</div>';
    const data = await API.get('/exams');
    allExams = data.exams || [];
    renderExams(allExams);
  } catch (error) {
    container.innerHTML = `<div class="card" style="text-align: center; color: #ef4444;">Failed to load exams: ${error.message}</div>`;
  }
}

async function loadMyResults() {
  const container = document.getElementById('results-tbody');
  try {
    const data = await API.get('/submissions/my-results');
    mySubmissions = data.results || [];
    renderResults(mySubmissions);
  } catch (error) {
    console.error('Failed to load submissions:', error);
  }
}

function renderExams(exams) {
  const container = document.getElementById('exams-list');
  if (!exams || exams.length === 0) {
    container.innerHTML = `
      <div class="card" style="text-align: center; padding: 3rem 1rem;">
        <div style="font-size: 2.5rem; margin-bottom: 0.5rem;">📚</div>
        <h3>No Examinations Available</h3>
        <p style="color: #64748b;">There are currently no published exams for your batch.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = exams.map(exam => {
    const isCompleted = exam.submission_id !== null && exam.submission_id !== undefined;
    const passStatus = exam.last_passed 
      ? '<span class="badge badge-success">Passed</span>' 
      : '<span class="badge badge-danger">Failed</span>';

    return `
      <div class="card" style="margin-bottom: 1.25rem;">
        <div class="card-header">
          <div>
            <span class="badge badge-primary" style="margin-bottom: 0.4rem;">${exam.question_count || 0} Questions</span>
            <h3 class="card-title">${escapeHtml(exam.title)}</h3>
          </div>
          <div>
            ${isCompleted ? passStatus : '<span class="badge badge-warning">Ready to Start</span>'}
          </div>
        </div>

        <p style="color: #64748b; font-size: 0.95rem; margin-bottom: 1.25rem;">
          ${escapeHtml(exam.description || 'No description provided.')}
        </p>

        <div style="display: flex; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.25rem; font-size: 0.88rem; color: #475569;">
          <div>⏱️ <strong>Duration:</strong> ${exam.duration_minutes} minutes</div>
          <div>🎯 <strong>Total Marks:</strong> ${exam.total_marks}</div>
          <div>✅ <strong>Passing Marks:</strong> ${exam.passing_marks}</div>
          ${isCompleted ? `<div>📊 <strong>Your Score:</strong> ${exam.last_score}/${exam.total_marks}</div>` : ''}
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 0.75rem;">
          ${isCompleted 
            ? `<button onclick="viewScorecard(${exam.submission_id})" class="btn btn-secondary btn-sm">View Result Sheet</button>
               <button onclick="confirmRetake(${exam.id}, '${escapeHtml(exam.title)}', ${exam.duration_minutes})" class="btn btn-primary btn-sm">Retake Examination</button>`
            : `<button onclick="startExamPrompt(${exam.id}, '${escapeHtml(exam.title)}', ${exam.duration_minutes}, ${exam.total_marks}, ${exam.passing_marks})" class="btn btn-primary">Start Examination →</button>`
          }
        </div>
      </div>
    `;
  }).join('');
}

function renderResults(results) {
  const tbody = document.getElementById('results-tbody');
  if (!tbody) return;

  if (results.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: #64748b; padding: 2rem;">No examination attempts recorded yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = results.map(res => `
    <tr>
      <td><strong>${escapeHtml(res.exam_title)}</strong></td>
      <td>${res.score} / ${res.total_marks}</td>
      <td><strong>${res.percentage}%</strong></td>
      <td>${res.passed 
        ? '<span class="badge badge-success">Passed</span>' 
        : '<span class="badge badge-danger">Failed</span>'}</td>
      <td>${API.formatDate(res.submitted_at)}</td>
      <td>
        <button onclick="viewScorecard(${res.id})" class="btn btn-outline btn-sm">View Scorecard</button>
      </td>
    </tr>
  `).join('');
}

function updateDashboardStats() {
  document.getElementById('stat-available-exams').textContent = allExams.length;
  document.getElementById('stat-completed-exams').textContent = mySubmissions.length;

  if (mySubmissions.length > 0) {
    const totalPct = mySubmissions.reduce((acc, curr) => acc + parseFloat(curr.percentage), 0);
    const avg = (totalPct / mySubmissions.length).toFixed(1);
    document.getElementById('stat-avg-score').textContent = `${avg}%`;
  } else {
    document.getElementById('stat-avg-score').textContent = '0%';
  }
}

// Start Exam Modal Prompt
function startExamPrompt(id, title, duration, marks, pass) {
  document.getElementById('modal-exam-title').textContent = title;
  document.getElementById('modal-exam-duration').textContent = `${duration} Minutes`;
  document.getElementById('modal-exam-marks').textContent = marks;
  document.getElementById('modal-exam-pass').textContent = pass;
  
  const startBtn = document.getElementById('modal-confirm-start-btn');
  startBtn.onclick = () => {
    window.location.href = `/exam.html?id=${id}`;
  };

  API.openModal('exam-instructions-modal');
}

function confirmRetake(id, title, duration) {
  startExamPrompt(id, title, duration);
}

// View Scorecard Modal
async function viewScorecard(submissionId) {
  try {
    const data = await API.get(`/submissions/${submissionId}`);
    const sub = data.submission;

    document.getElementById('scorecard-exam-title').textContent = sub.examTitle;
    document.getElementById('scorecard-student-name').textContent = sub.studentName;
    document.getElementById('scorecard-submitted-at').textContent = API.formatDate(sub.submittedAt);
    document.getElementById('scorecard-tab-switches').textContent = sub.tabSwitches;

    const scoreCircle = document.getElementById('scorecard-circle');
    scoreCircle.className = `score-circle ${sub.passed ? 'pass' : 'fail'}`;
    scoreCircle.innerHTML = `
      <span class="number">${sub.percentage}%</span>
      <span class="label">${sub.score}/${sub.totalMarks} Marks</span>
    `;

    document.getElementById('scorecard-badge').innerHTML = sub.passed 
      ? '<span class="badge badge-success" style="font-size: 1rem; padding: 0.4rem 1rem;">Passed</span>' 
      : '<span class="badge badge-danger" style="font-size: 1rem; padding: 0.4rem 1rem;">Failed</span>';

    // Render questions review
    const reviewContainer = document.getElementById('scorecard-review-list');
    reviewContainer.innerHTML = (sub.review || []).map((q, idx) => `
      <div class="review-item ${q.isCorrect ? 'correct' : 'incorrect'}">
        <div style="display: flex; justify-content: space-between; margin-bottom: 0.5rem;">
          <strong>Question ${idx + 1}</strong>
          <span class="badge ${q.isCorrect ? 'badge-success' : 'badge-danger'}">
            ${q.isCorrect ? `+${q.marksAwarded} Marks` : `0 / ${q.maxMarks} Marks`}
          </span>
        </div>
        <p style="font-weight: 600; margin-bottom: 0.75rem;">${escapeHtml(q.questionText)}</p>
        <div style="font-size: 0.9rem; margin-bottom: 0.5rem;">
          <div>Your Answer: <strong style="color: ${q.isCorrect ? '#10b981' : '#ef4444'}">${escapeHtml(q.studentAnswer)}</strong></div>
          <div>Correct Answer: <strong style="color: #10b981">${escapeHtml(q.correctAnswer)}</strong></div>
        </div>
        ${q.explanation ? `<div style="font-size: 0.85rem; background: #ffffff; padding: 0.5rem 0.75rem; border-radius: 6px; border: 1px dashed #cbd5e1; margin-top: 0.5rem;">💡 <strong>Explanation:</strong> ${escapeHtml(q.explanation)}</div>` : ''}
      </div>
    `).join('');

    API.openModal('scorecard-modal');
  } catch (error) {
    API.showToast('Failed to load scorecard: ' + error.message, 'error');
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

document.addEventListener('DOMContentLoaded', initDashboard);
