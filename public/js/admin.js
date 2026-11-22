/**
 * Instructor & Administrator Portal Controller
 * Full CRUD for Exams & Questions, Submissions View, User List
 */

let allAdminExams = [];
let currentSelectedExamId = null;
let editingExamId = null;
let editingQuestionId = null;

async function initAdmin() {
  const user = API.getUser();
  const token = API.getToken();

  if (!token || !user) {
    API.showToast('Please sign in as instructor.', 'warning');
    setTimeout(() => { window.location.href = '/index.html'; }, 800);
    return;
  }

  if (user.role !== 'admin' && user.role !== 'instructor') {
    API.showToast('Access restricted: Instructor privileges required.', 'error');
    setTimeout(() => { window.location.href = '/dashboard.html'; }, 1000);
    return;
  }

  document.getElementById('admin-greeting').textContent = user.name;

  await loadDashboardStats();
  await loadExamsList();
  await loadAllSubmissions();
  await loadUsersList();
}

// Switch Admin Portal Tabs
function switchTab(tabId) {
  document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
  document.querySelectorAll('.tab-pane').forEach(pane => pane.classList.remove('active'));

  const activeBtn = document.querySelector(`[data-tab="${tabId}"]`);
  const activePane = document.getElementById(tabId);

  if (activeBtn) activeBtn.classList.add('active');
  if (activePane) activePane.classList.add('active');

  if (tabId === 'tab-questions' && allAdminExams.length > 0 && !currentSelectedExamId) {
    onExamDropdownChange(allAdminExams[0].id);
  }
}

// 1. Dashboard Overview Stats
async function loadDashboardStats() {
  try {
    const data = await API.get('/stats/dashboard');
    const s = data.stats;

    document.getElementById('stat-total-exams').textContent = s.totalExams;
    document.getElementById('stat-total-questions').textContent = s.totalQuestions;
    document.getElementById('stat-total-students').textContent = s.totalStudents;
    document.getElementById('stat-total-submissions').textContent = s.totalSubmissions;
    document.getElementById('stat-pass-rate').textContent = `${s.passRate}%`;
    document.getElementById('stat-db-engine').textContent = s.databaseDriver;
  } catch (error) {
    console.error('Stats error:', error);
  }
}

// 2. Exam Management (CRUD)
async function loadExamsList() {
  const container = document.getElementById('admin-exams-table-body');
  try {
    const data = await API.get('/exams');
    allAdminExams = data.exams || [];

    // Populate question exam dropdown
    const select = document.getElementById('question-exam-select');
    if (select) {
      select.innerHTML = allAdminExams.map(e => `
        <option value="${e.id}">${escapeHtml(e.title)}</option>
      `).join('');
    }

    if (allAdminExams.length === 0) {
      container.innerHTML = `<tr><td colspan="7" style="text-align: center; color: #64748b; padding: 2rem;">No examinations found. Click "Create Exam" to add one.</td></tr>`;
      return;
    }

    container.innerHTML = allAdminExams.map(exam => `
      <tr>
        <td><strong>${escapeHtml(exam.title)}</strong></td>
        <td>${exam.duration_minutes} mins</td>
        <td>${exam.question_count || 0}</td>
        <td>${exam.total_marks} (Pass: ${exam.passing_marks})</td>
        <td>
          <button onclick="toggleExamPublish(${exam.id})" class="badge ${exam.is_published ? 'badge-success' : 'badge-slate'}" style="cursor: pointer; border: none;">
            ${exam.is_published ? 'Published (Active)' : 'Draft (Hidden)'}
          </button>
        </td>
        <td><span class="badge badge-primary">${exam.submission_count || 0} attempts</span></td>
        <td>
          <div style="display: flex; gap: 0.4rem;">
            <button onclick="openManageQuestions(${exam.id})" class="btn btn-secondary btn-sm" title="Manage Questions">Questions</button>
            <button onclick="openEditExamModal(${exam.id})" class="btn btn-outline btn-sm" title="Edit Exam">Edit</button>
            <button onclick="deleteExam(${exam.id})" class="btn btn-danger btn-sm" title="Delete Exam">Delete</button>
          </div>
        </td>
      </tr>
    `).join('');

  } catch (error) {
    container.innerHTML = `<tr><td colspan="7" style="color: red; text-align: center;">Failed to load exams: ${error.message}</td></tr>`;
  }
}

// Create or Update Exam Form Handler
async function handleExamFormSubmit(event) {
  event.preventDefault();
  const title = document.getElementById('exam-title-input').value.trim();
  const description = document.getElementById('exam-desc-input').value.trim();
  const duration_minutes = parseInt(document.getElementById('exam-duration-input').value, 10);
  const total_marks = parseInt(document.getElementById('exam-marks-input').value, 10);
  const passing_marks = parseInt(document.getElementById('exam-pass-input').value, 10);
  const is_published = document.getElementById('exam-publish-check').checked;

  const payload = { title, description, duration_minutes, total_marks, passing_marks, is_published };

  try {
    if (editingExamId) {
      await API.put(`/exams/${editingExamId}`, payload);
      API.showToast('Exam updated successfully!', 'success');
    } else {
      await API.post('/exams', payload);
      API.showToast('Exam created successfully!', 'success');
    }

    API.closeModal('exam-modal');
    resetExamForm();
    await loadExamsList();
    await loadDashboardStats();
  } catch (error) {
    API.showToast(error.message, 'error');
  }
}

function openCreateExamModal() {
  editingExamId = null;
  resetExamForm();
  document.getElementById('exam-modal-title').textContent = 'Create New Examination';
  API.openModal('exam-modal');
}

function openEditExamModal(id) {
  const exam = allAdminExams.find(e => e.id === id);
  if (!exam) return;

  editingExamId = id;
  document.getElementById('exam-modal-title').textContent = 'Edit Examination';
  document.getElementById('exam-title-input').value = exam.title;
  document.getElementById('exam-desc-input').value = exam.description || '';
  document.getElementById('exam-duration-input').value = exam.duration_minutes;
  document.getElementById('exam-marks-input').value = exam.total_marks;
  document.getElementById('exam-pass-input').value = exam.passing_marks;
  document.getElementById('exam-publish-check').checked = Boolean(exam.is_published);

  API.openModal('exam-modal');
}

function resetExamForm() {
  document.getElementById('exam-form').reset();
  editingExamId = null;
}

async function toggleExamPublish(examId) {
  try {
    const res = await API.patch(`/exams/${examId}/publish`);
    API.showToast(res.message, 'success');
    await loadExamsList();
  } catch (error) {
    API.showToast('Failed to update status: ' + error.message, 'error');
  }
}

async function deleteExam(examId) {
  if (!confirm('Are you sure you want to permanently delete this exam? All associated questions and student submissions will also be deleted.')) {
    return;
  }

  try {
    const res = await API.delete(`/exams/${examId}`);
    API.showToast(res.message, 'success');
    await loadExamsList();
    await loadDashboardStats();
  } catch (error) {
    API.showToast('Delete error: ' + error.message, 'error');
  }
}

// 3. Question Bank Management (CRUD)
function openManageQuestions(examId) {
  switchTab('tab-questions');
  const select = document.getElementById('question-exam-select');
  if (select) {
    select.value = examId;
    onExamDropdownChange(examId);
  }
}

async function onExamDropdownChange(examId) {
  currentSelectedExamId = examId;
  const container = document.getElementById('admin-questions-list');
  try {
    container.innerHTML = '<div style="text-align: center; color: #64748b; padding: 2rem;">Loading questions...</div>';
    const data = await API.get(`/exams/${examId}/questions`);
    const questions = data.questions || [];

    document.getElementById('q-counter-badge').textContent = `${questions.length} Questions`;

    if (questions.length === 0) {
      container.innerHTML = `
        <div class="card" style="text-align: center; padding: 2rem;">
          <p style="color: #64748b; margin-bottom: 1rem;">No questions have been added to this exam yet.</p>
          <button onclick="openAddQuestionModal()" class="btn btn-primary btn-sm">+ Add First Question</button>
        </div>
      `;
      return;
    }

    container.innerHTML = questions.map((q, idx) => `
      <div class="card" style="margin-bottom: 1rem;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 0.75rem;">
          <div>
            <span class="badge badge-primary">Q${idx + 1} (${q.marks} Marks)</span>
            <span class="badge badge-success">Correct Option: ${q.correct_option}</span>
          </div>
          <div style="display: flex; gap: 0.4rem;">
            <button onclick="openEditQuestionModal(${JSON.stringify(q).replace(/"/g, '&quot;')})" class="btn btn-outline btn-sm">Edit</button>
            <button onclick="deleteQuestion(${q.id})" class="btn btn-danger btn-sm">Delete</button>
          </div>
        </div>

        <p style="font-weight: 600; font-size: 1.05rem; margin-bottom: 1rem;">${escapeHtml(q.question_text)}</p>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; font-size: 0.9rem; margin-bottom: 0.75rem;">
          <div style="padding: 0.5rem; background: ${q.correct_option === 'A' ? '#ecfdf5' : '#f8fafc'}; border: 1px solid ${q.correct_option === 'A' ? '#10b981' : '#e2e8f0'}; border-radius: 6px;">
            <strong>A:</strong> ${escapeHtml(q.option_a)}
          </div>
          <div style="padding: 0.5rem; background: ${q.correct_option === 'B' ? '#ecfdf5' : '#f8fafc'}; border: 1px solid ${q.correct_option === 'B' ? '#10b981' : '#e2e8f0'}; border-radius: 6px;">
            <strong>B:</strong> ${escapeHtml(q.option_b)}
          </div>
          <div style="padding: 0.5rem; background: ${q.correct_option === 'C' ? '#ecfdf5' : '#f8fafc'}; border: 1px solid ${q.correct_option === 'C' ? '#10b981' : '#e2e8f0'}; border-radius: 6px;">
            <strong>C:</strong> ${escapeHtml(q.option_c)}
          </div>
          <div style="padding: 0.5rem; background: ${q.correct_option === 'D' ? '#ecfdf5' : '#f8fafc'}; border: 1px solid ${q.correct_option === 'D' ? '#10b981' : '#e2e8f0'}; border-radius: 6px;">
            <strong>D:</strong> ${escapeHtml(q.option_d)}
          </div>
        </div>

        ${q.explanation ? `<div style="font-size: 0.85rem; color: #475569; background: #f1f5f9; padding: 0.5rem 0.75rem; border-radius: 6px;">💡 <strong>Explanation:</strong> ${escapeHtml(q.explanation)}</div>` : ''}
      </div>
    `).join('');

  } catch (error) {
    container.innerHTML = `<div style="color: red; padding: 1rem;">Error: ${error.message}</div>`;
  }
}

function openAddQuestionModal() {
  if (!currentSelectedExamId) {
    API.showToast('Please select an exam first.', 'warning');
    return;
  }
  editingQuestionId = null;
  document.getElementById('question-form').reset();
  document.getElementById('question-modal-title').textContent = 'Add New Question';
  API.openModal('question-modal');
}

function openEditQuestionModal(q) {
  editingQuestionId = q.id;
  document.getElementById('question-modal-title').textContent = 'Edit Question';
  document.getElementById('q-text-input').value = q.question_text;
  document.getElementById('q-opt-a').value = q.option_a;
  document.getElementById('q-opt-b').value = q.option_b;
  document.getElementById('q-opt-c').value = q.option_c;
  document.getElementById('q-opt-d').value = q.option_d;
  document.getElementById('q-correct-select').value = q.correct_option;
  document.getElementById('q-marks-input').value = q.marks;
  document.getElementById('q-exp-input').value = q.explanation || '';

  API.openModal('question-modal');
}

async function handleQuestionFormSubmit(event) {
  event.preventDefault();
  const question_text = document.getElementById('q-text-input').value.trim();
  const option_a = document.getElementById('q-opt-a').value.trim();
  const option_b = document.getElementById('q-opt-b').value.trim();
  const option_c = document.getElementById('q-opt-c').value.trim();
  const option_d = document.getElementById('q-opt-d').value.trim();
  const correct_option = document.getElementById('q-correct-select').value;
  const marks = parseInt(document.getElementById('q-marks-input').value, 10);
  const explanation = document.getElementById('q-exp-input').value.trim();

  const payload = { question_text, option_a, option_b, option_c, option_d, correct_option, marks, explanation };

  try {
    if (editingQuestionId) {
      await API.put(`/questions/${editingQuestionId}`, payload);
      API.showToast('Question updated successfully!', 'success');
    } else {
      await API.post(`/exams/${currentSelectedExamId}/questions`, payload);
      API.showToast('Question added successfully!', 'success');
    }

    API.closeModal('question-modal');
    await onExamDropdownChange(currentSelectedExamId);
    await loadExamsList();
    await loadDashboardStats();
  } catch (error) {
    API.showToast(error.message, 'error');
  }
}

async function deleteQuestion(questionId) {
  if (!confirm('Are you sure you want to remove this question?')) return;

  try {
    await API.delete(`/questions/${questionId}`);
    API.showToast('Question deleted.', 'success');
    await onExamDropdownChange(currentSelectedExamId);
    await loadExamsList();
    await loadDashboardStats();
  } catch (error) {
    API.showToast(error.message, 'error');
  }
}

// 4. Submissions & Results
async function loadAllSubmissions() {
  const tbody = document.getElementById('admin-submissions-tbody');
  try {
    const data = await API.get('/stats/dashboard');
    const recent = data.recentSubmissions || [];

    if (recent.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: #64748b; padding: 2rem;">No student attempts recorded yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = recent.map(sub => `
      <tr>
        <td><strong>${escapeHtml(sub.student_name)}</strong></td>
        <td>${escapeHtml(sub.exam_title)}</td>
        <td>${sub.score} / ${sub.total_marks}</td>
        <td><strong>${sub.percentage}%</strong></td>
        <td>${sub.passed 
          ? '<span class="badge badge-success">Passed</span>' 
          : '<span class="badge badge-danger">Failed</span>'}</td>
        <td>${API.formatDate(sub.submitted_at)}</td>
        <td>
          <button onclick="viewStudentAnswerSheet(${sub.id})" class="btn btn-secondary btn-sm">Answer Sheet</button>
        </td>
      </tr>
    `).join('');
  } catch (error) {
    console.error('Submissions error:', error);
  }
}

async function viewStudentAnswerSheet(submissionId) {
  try {
    const data = await API.get(`/submissions/${submissionId}`);
    const sub = data.submission;

    document.getElementById('sheet-student-name').textContent = `${sub.studentName} (${sub.studentEmail})`;
    document.getElementById('sheet-exam-title').textContent = sub.examTitle;
    document.getElementById('sheet-score').textContent = `${sub.score}/${sub.totalMarks} (${sub.percentage}%)`;
    document.getElementById('sheet-status').innerHTML = sub.passed ? '<span class="badge badge-success">PASSED</span>' : '<span class="badge badge-danger">FAILED</span>';
    document.getElementById('sheet-tab-switches').textContent = sub.tabSwitches;

    const listContainer = document.getElementById('sheet-questions-list');
    listContainer.innerHTML = (sub.review || []).map((q, idx) => `
      <div class="review-item ${q.isCorrect ? 'correct' : 'incorrect'}">
        <div style="display: flex; justify-content: space-between; margin-bottom: 0.4rem;">
          <strong>Question ${idx + 1}</strong>
          <span class="badge ${q.isCorrect ? 'badge-success' : 'badge-danger'}">
            ${q.isCorrect ? `+${q.marksAwarded} Marks` : `0 / ${q.maxMarks} Marks`}
          </span>
        </div>
        <p style="font-weight: 600; margin-bottom: 0.5rem;">${escapeHtml(q.questionText)}</p>
        <div style="font-size: 0.9rem;">
          <div>Student Answer: <strong style="color: ${q.isCorrect ? '#10b981' : '#ef4444'}">${escapeHtml(q.studentAnswer)}</strong></div>
          <div>Correct Option: <strong style="color: #10b981">${escapeHtml(q.correctAnswer)}</strong></div>
        </div>
      </div>
    `).join('');

    API.openModal('answer-sheet-modal');
  } catch (error) {
    API.showToast('Failed to load answer sheet: ' + error.message, 'error');
  }
}

// 5. Users List
async function loadUsersList() {
  const tbody = document.getElementById('admin-users-tbody');
  try {
    const data = await API.get('/auth/users');
    const users = data.users || [];

    tbody.innerHTML = users.map(u => `
      <tr>
        <td>#${u.id}</td>
        <td><strong>${escapeHtml(u.name)}</strong></td>
        <td>${escapeHtml(u.email)}</td>
        <td><span class="user-role-pill ${u.role === 'admin' ? 'admin' : 'student'}">${u.role}</span></td>
        <td>${API.formatDate(u.created_at)}</td>
      </tr>
    `).join('');
  } catch (error) {
    console.error('Users error:', error);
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

document.addEventListener('DOMContentLoaded', () => {
  initAdmin();

  const examForm = document.getElementById('exam-form');
  if (examForm) examForm.addEventListener('submit', handleExamFormSubmit);

  const questionForm = document.getElementById('question-form');
  if (questionForm) questionForm.addEventListener('submit', handleQuestionFormSubmit);
});
