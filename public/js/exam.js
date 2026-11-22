/**
 * Live Examination System Engine
 * Anti-cheat tracking, Question Palette, Countdown Timer, and Auto-Submit
 */

let examData = null;
let questions = [];
let currentIndex = 0;
let answers = {};         // { [questionId]: 'A' | 'B' | 'C' | 'D' }
let reviewFlags = {};     // { [questionId]: boolean }
let visitedQuestions = new Set();
let timerInterval = null;
let remainingSeconds = 0;
let tabSwitches = 0;
let isExamSubmitted = false;

async function initExam() {
  const urlParams = new URLSearchParams(window.location.search);
  const examId = urlParams.get('id');

  if (!examId) {
    alert('No examination ID provided.');
    window.location.href = '/dashboard.html';
    return;
  }

  const token = API.getToken();
  if (!token) {
    API.showToast('Please sign in to take the exam.', 'warning');
    setTimeout(() => { window.location.href = '/index.html'; }, 800);
    return;
  }

  try {
    // 1. Fetch Exam Meta
    const examRes = await API.get(`/exams/${examId}`);
    examData = examRes.exam;

    document.getElementById('exam-title-header').textContent = examData.title;

    // 2. Fetch Questions
    const qRes = await API.get(`/exams/${examId}/questions`);
    questions = qRes.questions || [];

    if (questions.length === 0) {
      alert('This exam currently has no questions.');
      window.location.href = '/dashboard.html';
      return;
    }

    // Initialize Timer
    remainingSeconds = (examData.duration_minutes || 30) * 60;
    startTimer();

    // Setup Anti-Cheat Listeners
    setupAntiCheat();

    // Render First Question & Palette
    renderPalette();
    loadQuestion(0);

  } catch (error) {
    alert('Error loading examination: ' + error.message);
    window.location.href = '/dashboard.html';
  }
}

// Timer Logic
function startTimer() {
  updateTimerDisplay();

  timerInterval = setInterval(() => {
    remainingSeconds--;

    if (remainingSeconds <= 0) {
      clearInterval(timerInterval);
      API.showToast('Time has expired! Submitting your examination automatically...', 'warning');
      submitExam(true);
      return;
    }

    updateTimerDisplay();
  }, 1000);
}

function updateTimerDisplay() {
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;
  const formatted = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  const timerEl = document.getElementById('timer-display');
  const timerBox = document.getElementById('timer-box');

  if (timerEl) {
    timerEl.textContent = formatted;
  }

  if (remainingSeconds < 300 && timerBox) { // Less than 5 minutes
    timerBox.classList.add('urgent');
  }
}

// Anti-Cheat Proctoring: Window blur & visibility change detection
function setupAntiCheat() {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !isExamSubmitted) {
      tabSwitches++;
      showAntiCheatWarning();
    }
  });

  window.addEventListener('blur', () => {
    if (!isExamSubmitted) {
      tabSwitches++;
      showAntiCheatWarning();
    }
  });
}

function showAntiCheatWarning() {
  const alertEl = document.getElementById('anti-cheat-alert');
  const countEl = document.getElementById('tab-switch-count');
  if (alertEl && countEl) {
    countEl.textContent = tabSwitches;
    alertEl.style.display = 'flex';
    alertEl.classList.add('danger');
    API.showToast(`Warning: Tab change detected! (Recorded: ${tabSwitches})`, 'warning');
  }
}

// Render Current Question
function loadQuestion(index) {
  if (index < 0 || index >= questions.length) return;
  currentIndex = index;

  const q = questions[currentIndex];
  visitedQuestions.add(q.id);

  // Meta indicators
  document.getElementById('current-q-index').textContent = currentIndex + 1;
  document.getElementById('total-q-count').textContent = questions.length;
  document.getElementById('q-marks-tag').textContent = `${q.marks || 1} Marks`;

  // Question Text
  document.getElementById('question-statement').textContent = q.question_text;

  // Options
  const currentSelected = answers[q.id] || null;
  const options = [
    { key: 'A', text: q.option_a },
    { key: 'B', text: q.option_b },
    { key: 'C', text: q.option_c },
    { key: 'D', text: q.option_d }
  ];

  const optionsContainer = document.getElementById('options-container');
  optionsContainer.innerHTML = options.map(opt => `
    <div class="option-item ${currentSelected === opt.key ? 'selected' : ''}" onclick="selectOption('${opt.key}')">
      <div class="option-letter">${opt.key}</div>
      <div class="option-label">${escapeHtml(opt.text)}</div>
    </div>
  `).join('');

  // Update Review button label
  const isReviewed = Boolean(reviewFlags[q.id]);
  const reviewBtn = document.getElementById('btn-review');
  if (reviewBtn) {
    reviewBtn.textContent = isReviewed ? 'Unmark Review' : 'Mark for Review';
  }

  // Update Next / Prev buttons
  const prevBtn = document.getElementById('btn-prev');
  const nextBtn = document.getElementById('btn-next');

  if (prevBtn) prevBtn.disabled = (currentIndex === 0);
  if (nextBtn) {
    if (currentIndex === questions.length - 1) {
      nextBtn.textContent = 'Review & Finish';
    } else {
      nextBtn.textContent = 'Next Question →';
    }
  }

  renderPalette();
}

// Select an option
function selectOption(key) {
  const q = questions[currentIndex];
  answers[q.id] = key;
  loadQuestion(currentIndex);
}

// Clear selected option
function clearAnswer() {
  const q = questions[currentIndex];
  delete answers[q.id];
  loadQuestion(currentIndex);
}

// Toggle Mark for Review
function toggleReview() {
  const q = questions[currentIndex];
  reviewFlags[q.id] = !reviewFlags[q.id];
  loadQuestion(currentIndex);
}

function nextQuestion() {
  if (currentIndex < questions.length - 1) {
    loadQuestion(currentIndex + 1);
  } else {
    promptSubmitConfirmation();
  }
}

function prevQuestion() {
  if (currentIndex > 0) {
    loadQuestion(currentIndex - 1);
  }
}

// Render Question Palette Grid
function renderPalette() {
  const paletteGrid = document.getElementById('palette-grid');
  if (!paletteGrid) return;

  paletteGrid.innerHTML = questions.map((q, idx) => {
    let statusClass = '';
    const isCurrent = (idx === currentIndex);
    const isAnswered = Boolean(answers[q.id]);
    const isReviewed = Boolean(reviewFlags[q.id]);
    const isVisited = visitedQuestions.has(q.id);

    if (isReviewed) {
      statusClass = 'review';
    } else if (isAnswered) {
      statusClass = 'answered';
    } else if (isVisited) {
      statusClass = 'visited';
    }

    return `
      <button 
        class="palette-btn ${statusClass} ${isCurrent ? 'current' : ''}" 
        onclick="loadQuestion(${idx})"
        title="Question ${idx + 1}"
      >
        ${idx + 1}
      </button>
    `;
  }).join('');
}

// Submit Confirmation Modal
function promptSubmitConfirmation() {
  const answeredCount = Object.keys(answers).length;
  const unansweredCount = questions.length - answeredCount;
  const reviewedCount = Object.values(reviewFlags).filter(Boolean).length;

  document.getElementById('confirm-answered-count').textContent = answeredCount;
  document.getElementById('confirm-unanswered-count').textContent = unansweredCount;
  document.getElementById('confirm-reviewed-count').textContent = reviewedCount;

  API.openModal('submit-confirm-modal');
}

// Final Submit API Call
async function submitExam(isForced = false) {
  if (isExamSubmitted) return;
  isExamSubmitted = true;

  if (timerInterval) clearInterval(timerInterval);
  API.closeModal('submit-confirm-modal');

  const submitBtn = document.getElementById('final-submit-btn');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Evaluating Answers...';
  }

  try {
    const payload = {
      answers,
      tab_switches: tabSwitches
    };

    const data = await API.post(`/exams/${examData.id}/submit`, payload);
    showResultScreen(data.result);
  } catch (error) {
    alert('Submission failed: ' + error.message);
    isExamSubmitted = false;
  }
}

// Show Post-Exam Scorecard View
function showResultScreen(result) {
  const examLayout = document.getElementById('exam-main-layout');
  const resultCard = document.getElementById('post-exam-result');

  if (examLayout) examLayout.style.display = 'none';
  if (resultCard) resultCard.style.display = 'block';

  document.getElementById('res-exam-title').textContent = result.examTitle;
  document.getElementById('res-score').textContent = `${result.score} / ${result.totalMarks}`;
  document.getElementById('res-percentage').textContent = `${result.percentage}%`;
  document.getElementById('res-status').innerHTML = result.passed 
    ? '<span class="badge badge-success" style="font-size: 1.1rem; padding: 0.4rem 1.25rem;">PASSED</span>'
    : '<span class="badge badge-danger" style="font-size: 1.1rem; padding: 0.4rem 1.25rem;">FAILED</span>';

  document.getElementById('res-tab-switches').textContent = result.tabSwitches;

  // Render question-by-question review
  const reviewContainer = document.getElementById('res-questions-breakdown');
  if (reviewContainer) {
    reviewContainer.innerHTML = (result.review || []).map((q, idx) => `
      <div class="review-item ${q.isCorrect ? 'correct' : 'incorrect'}">
        <div style="display: flex; justify-content: space-between; margin-bottom: 0.5rem;">
          <strong>Question ${idx + 1}</strong>
          <span class="badge ${q.isCorrect ? 'badge-success' : 'badge-danger'}">
            ${q.isCorrect ? `Correct (+${q.marksAwarded} Marks)` : `Incorrect (0 / ${q.maxMarks} Marks)`}
          </span>
        </div>
        <p style="font-weight: 600; margin-bottom: 0.75rem;">${escapeHtml(q.questionText)}</p>
        <div style="font-size: 0.9rem; margin-bottom: 0.5rem; display: flex; flex-direction: column; gap: 0.25rem;">
          <div>Your Answer: <strong style="color: ${q.isCorrect ? '#10b981' : '#ef4444'}">${escapeHtml(q.studentAnswer)}</strong></div>
          <div>Correct Answer: <strong style="color: #10b981">${escapeHtml(q.correctAnswer)}</strong></div>
        </div>
        ${q.explanation ? `<div style="font-size: 0.85rem; background: #ffffff; padding: 0.6rem 0.85rem; border-radius: 6px; border: 1px dashed #cbd5e1; margin-top: 0.5rem;">💡 <strong>Explanation:</strong> ${escapeHtml(q.explanation)}</div>` : ''}
      </div>
    `).join('');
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

document.addEventListener('DOMContentLoaded', initExam);
