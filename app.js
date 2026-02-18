/* ============================
   TOEFL 3800 Vocab App — Core Logic
   ============================ */

// ============ STATE ============
let state = {
    currentRank: null,
    currentSection: null,
    currentWords: [],
    quizWords: [],
    quizIndex: 0,
    quizResults: [],
    quizStartTime: null,
    cardWords: [],
    cardUnknown: [],
    cardIndex: 0,
    cardFlipped: false,
    timerInterval: null,
    timerRemaining: 3000,
    sessionSource: null, // 'section', 'unlearned', 'review', 'weak'
    previousView: 'view-home',
};

// ============ MASTERY SYSTEM ============
// Levels: 'unlearned' | 'weak' | 'vague' | 'almost' | 'perfect'
function getMasteryData() {
    try {
        return JSON.parse(localStorage.getItem('mikan_mastery') || '{}');
    } catch { return {}; }
}

function saveMasteryData(data) {
    localStorage.setItem('mikan_mastery', JSON.stringify(data));
}

function getWordMastery(word) {
    const data = getMasteryData();
    return data[word] || { level: 'unlearned', correct: 0, wrong: 0, streak: 0 };
}

function setWordMastery(word, level) {
    const data = getMasteryData();
    if (!data[word]) data[word] = { level: 'unlearned', correct: 0, wrong: 0, streak: 0 };
    data[word].level = level;
    saveMasteryData(data);
}

function updateWordMastery(word, isCorrect, responseTimeMs) {
    const data = getMasteryData();
    if (!data[word]) data[word] = { level: 'unlearned', correct: 0, wrong: 0, streak: 0 };

    const w = data[word];
    if (isCorrect) {
        w.correct++;
        w.streak++;
        // Determine level based on speed and streak
        if (w.streak >= 3 && responseTimeMs < 2000) {
            w.level = 'perfect';
        } else if (w.streak >= 2) {
            w.level = 'almost';
        } else if (w.correct > w.wrong) {
            w.level = 'vague';
        }
    } else {
        w.wrong++;
        w.streak = 0;
        if (w.wrong >= 2 || w.level === 'unlearned') {
            w.level = 'weak';
        } else {
            w.level = 'vague';
        }
    }

    saveMasteryData(data);
    return w.level;
}

// ============ STATS ============
function getStats() {
    try {
        return JSON.parse(localStorage.getItem('mikan_stats') || '{}');
    } catch { return {}; }
}

function saveStats(stats) {
    localStorage.setItem('mikan_stats', JSON.stringify(stats));
}

function updateStreak() {
    const stats = getStats();
    const today = new Date().toDateString();
    if (stats.lastStudyDate === today) return;

    const yesterday = new Date(Date.now() - 86400000).toDateString();
    if (stats.lastStudyDate === yesterday) {
        stats.streak = (stats.streak || 0) + 1;
    } else if (stats.lastStudyDate !== today) {
        stats.streak = 1;
    }
    stats.lastStudyDate = today;
    saveStats(stats);
}

function addSessionStat(wordsStudied, timeMs) {
    const stats = getStats();
    const today = new Date().toDateString();
    stats.totalSessions = (stats.totalSessions || 0) + 1;
    stats.totalTimeMs = (stats.totalTimeMs || 0) + timeMs;
    stats.todayWords = stats.todayDate === today ? (stats.todayWords || 0) + wordsStudied : wordsStudied;
    stats.todayDate = today;

    // Weekly data
    if (!stats.weekly) stats.weekly = {};
    const dayKey = new Date().toISOString().split('T')[0];
    stats.weekly[dayKey] = (stats.weekly[dayKey] || 0) + wordsStudied;

    saveStats(stats);
    updateStreak();
}

// ============ WORD HELPERS ============
function getAllWords() {
    const words = [];
    for (const rank of Object.keys(VOCAB_DATA)) {
        for (const section of Object.keys(VOCAB_DATA[rank])) {
            for (const word of VOCAB_DATA[rank][section]) {
                words.push({ ...word, rank, section });
            }
        }
    }
    return words;
}

function getWordsByRank(rankName) {
    const words = [];
    const rankData = VOCAB_DATA[rankName];
    if (!rankData) return words;
    for (const section of Object.keys(rankData)) {
        for (const word of rankData[section]) {
            words.push({ ...word, rank: rankName, section });
        }
    }
    return words;
}

function getSectionWords(rankName, sectionName) {
    return (VOCAB_DATA[rankName]?.[sectionName] || []).map(w => ({ ...w, rank: rankName, section: sectionName }));
}

function countByMastery() {
    const all = getAllWords();
    const data = getMasteryData();
    const counts = { perfect: 0, almost: 0, vague: 0, weak: 0, unlearned: 0 };
    for (const word of all) {
        const m = data[word.w];
        const level = m ? m.level : 'unlearned';
        counts[level]++;
    }
    return counts;
}

// ============ VIEW MANAGEMENT ============
function showView(viewId) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const view = document.getElementById(viewId);
    if (view) {
        view.classList.add('active');
        view.scrollTop = 0;
    }

    // Show/hide tab bar
    const noTabViews = ['view-quiz', 'view-card', 'view-results', 'view-rankup'];
    const tabBar = document.getElementById('tab-bar');
    tabBar.style.display = noTabViews.includes(viewId) ? 'none' : 'flex';

    // Update tabs
    document.querySelectorAll('.tab').forEach(tab => {
        tab.classList.toggle('active', tab.dataset.view === viewId);
    });
}

function switchTab(viewId) {
    showView(viewId);
    if (viewId === 'view-home') updateHomeStats();
    if (viewId === 'view-data') updateDataView();
}

function goBackFromMode() {
    if (state.previousView) {
        showView(state.previousView);
    } else {
        showView('view-home');
    }
}

// ============ HOME VIEW ============
function updateHomeStats() {
    const all = getAllWords();
    const data = getMasteryData();
    const stats = getStats();

    let learned = 0;
    let weak = 0;
    let unlearned = 0;

    for (const word of all) {
        const m = data[word.w];
        if (!m || m.level === 'unlearned') {
            unlearned++;
        } else if (m.level === 'weak') {
            weak++;
            learned++;
        } else {
            learned++;
        }
    }

    const total = all.length;
    const masteredCount = all.filter(w => {
        const m = data[w.w];
        return m && (m.level === 'perfect' || m.level === 'almost');
    }).length;

    document.getElementById('total-learned').textContent = masteredCount;
    document.getElementById('total-words').textContent = total;
    document.getElementById('today-count').textContent = stats.todayDate === new Date().toDateString() ? (stats.todayWords || 0) : 0;

    const pct = total > 0 ? Math.round((masteredCount / total) * 100) : 0;
    document.getElementById('home-progress-fill').style.width = pct + '%';
    document.getElementById('home-progress-pct').textContent = pct + '%';

    document.getElementById('count-unlearned').textContent = unlearned;
    document.getElementById('count-review').textContent = total;
    document.getElementById('count-weak').textContent = weak;

    // Streak
    const streak = stats.streak || 0;
    document.getElementById('streak-count').textContent = streak;

    // Mascot messages
    const messages = [
        '今日も頑張ろう！💪', 'いい調子だね！🌟', '一緒に覚えよう！📚',
        'コツコツが大事！✨', 'Let\'s study! 🍊', '応援してるよ！🎉'
    ];
    document.getElementById('mascot-message').textContent = messages[Math.floor(Math.random() * messages.length)];
}

// ============ COURSE SELECT ============
function renderCourses() {
    const list = document.getElementById('courses-list');
    const data = getMasteryData();
    list.innerHTML = '';

    const rankLabels = {
        'Rank 1': '基礎 (Foundation)',
        'Rank 2': '標準 (Standard)',
        'Rank 3': '上級 (Advanced)',
        'Rank 4': '超上級 (Super Advanced)'
    };

    for (const rank of Object.keys(VOCAB_DATA)) {
        const words = getWordsByRank(rank);
        const mastered = words.filter(w => {
            const m = data[w.w];
            return m && (m.level === 'perfect' || m.level === 'almost');
        }).length;
        const pct = words.length > 0 ? Math.round((mastered / words.length) * 100) : 0;

        const card = document.createElement('div');
        card.className = 'course-card';
        card.innerHTML = `
      <div class="course-name">${rank} — ${rankLabels[rank] || ''}</div>
      <div class="course-meta">
        <span class="course-word-count">${words.length} 語</span>
        <div class="course-progress-mini">
          <div class="course-progress-bar"><div class="fill" style="width:${pct}%"></div></div>
          <span class="course-pct">${pct}%</span>
        </div>
      </div>
    `;
        card.onclick = () => {
            state.currentRank = rank;
            renderSections(rank);
            showView('view-sections');
        };
        list.appendChild(card);
    }
}

// ============ SECTION SELECT ============
function renderSections(rankName) {
    document.getElementById('sections-title').textContent = rankName;
    const list = document.getElementById('sections-list');
    const data = getMasteryData();
    list.innerHTML = '';

    const sections = Object.keys(VOCAB_DATA[rankName] || {});

    sections.forEach((sectionName, idx) => {
        const words = VOCAB_DATA[rankName][sectionName];
        const mastered = words.filter(w => {
            const m = data[w.w];
            return m && (m.level === 'perfect' || m.level === 'almost');
        }).length;
        const isComplete = mastered === words.length && words.length > 0;

        const card = document.createElement('div');
        card.className = 'section-card';

        // Generate mastery dots (sample first 10 words)
        const dotsSample = words.slice(0, 10).map(w => {
            const m = data[w.w];
            const level = m ? m.level : 'unlearned';
            return `<div class="mastery-dot ${level}"></div>`;
        }).join('');

        const sectionNum = sectionName.replace('Section ', '');

        card.innerHTML = `
      <div class="section-left">
        <div class="section-num ${isComplete ? 'completed' : ''}">${isComplete ? '✓' : sectionNum}</div>
        <div class="section-info">
          <h4>${sectionName}</h4>
          <span class="section-word-count">${words.length}語 · ${mastered}/${words.length} 覚えた</span>
        </div>
      </div>
      <div class="section-right">
        <div class="section-mastery-dots">${dotsSample}</div>
        <span class="section-arrow">›</span>
      </div>
    `;
        card.onclick = () => {
            state.currentSection = sectionName;
            state.currentWords = getSectionWords(rankName, sectionName);
            state.previousView = 'view-sections';
            state.sessionSource = 'section';
            showModeSelect();
        };
        list.appendChild(card);
    });
}

// ============ MODE SELECT ============
function showModeSelect() {
    const info = document.getElementById('mode-info');
    const wordCount = state.currentWords.length;
    info.innerHTML = `<h3>${state.currentRank} — ${state.currentSection}</h3><p>${wordCount}語</p>`;
    showView('view-mode');
}

function startMode(mode) {
    if (mode === 'quiz') {
        startQuiz(state.currentWords);
    } else if (mode === 'card') {
        startCardFlip(state.currentWords);
    }
}

// ============ QUICK SESSION ============
function startQuickSession(type) {
    const all = getAllWords();
    const data = getMasteryData();
    let filtered = [];

    if (type === 'unlearned') {
        filtered = all.filter(w => {
            const m = data[w.w];
            return !m || m.level === 'unlearned';
        });
    } else if (type === 'weak') {
        filtered = all.filter(w => {
            const m = data[w.w];
            return m && m.level === 'weak';
        });
    } else if (type === 'review') {
        filtered = shuffleArray([...all]);
    }

    if (filtered.length === 0) {
        alert(type === 'unlearned' ? '未学習の単語がありません！🎉' : type === 'weak' ? '苦手な単語がありません！🎉' : '単語がありません');
        return;
    }

    // Take up to 10 words
    state.currentWords = filtered.slice(0, Math.min(filtered.length, 10));
    state.sessionSource = type;
    state.previousView = 'view-home';
    showModeSelect();
}

// ============ 4-CHOICE QUIZ ============
function startQuiz(words) {
    state.quizWords = shuffleArray([...words]);
    state.quizIndex = 0;
    state.quizResults = [];
    state.quizStartTime = Date.now();

    showView('view-quiz');
    document.getElementById('quiz-total').textContent = state.quizWords.length;
    showQuizWord();
}

function showQuizWord() {
    if (state.quizIndex >= state.quizWords.length) {
        endQuiz();
        return;
    }

    const word = state.quizWords[state.quizIndex];
    document.getElementById('quiz-current').textContent = state.quizIndex + 1;
    document.getElementById('quiz-word').textContent = word.w;
    document.getElementById('quiz-word').style.animation = 'none';
    requestAnimationFrame(() => {
        document.getElementById('quiz-word').style.animation = 'wordIn 0.3s ease';
    });

    // Generate 4 options
    const allWords = getAllWords();
    const wrongOptions = shuffleArray(allWords.filter(w => w.m !== word.m)).slice(0, 3);
    const options = shuffleArray([word, ...wrongOptions]);

    const optionsEl = document.getElementById('quiz-options');
    optionsEl.innerHTML = '';
    options.forEach(opt => {
        const btn = document.createElement('button');
        btn.className = 'quiz-option';
        btn.textContent = opt.m;
        btn.onclick = () => handleQuizAnswer(btn, opt.m === word.m, word);
        optionsEl.appendChild(btn);
    });

    document.getElementById('btn-skip').style.display = '';

    // Start timer
    startQuizTimer();
}

function startQuizTimer() {
    clearInterval(state.timerInterval);
    const duration = 3000;
    state.timerRemaining = duration;
    const timerFill = document.getElementById('quiz-timer-fill');
    timerFill.style.transition = 'none';
    timerFill.style.width = '100%';
    timerFill.classList.remove('warning');

    requestAnimationFrame(() => {
        timerFill.style.transition = `width ${duration}ms linear`;
        timerFill.style.width = '0%';
    });

    state.timerStart = Date.now();
    state.timerInterval = setTimeout(() => {
        // Time's up — auto-skip as wrong
        handleTimeUp();
    }, duration);
}

function handleTimeUp() {
    const word = state.quizWords[state.quizIndex];
    const responseTime = 3000;
    updateWordMastery(word.w, false, responseTime);
    state.quizResults.push({ word: word, correct: false, responseTime });

    // Highlight correct answer
    const options = document.querySelectorAll('.quiz-option');
    options.forEach(opt => {
        opt.classList.add('disabled');
        if (opt.textContent === word.m) {
            opt.classList.add('reveal');
        }
    });
    document.getElementById('btn-skip').style.display = 'none';

    setTimeout(() => {
        state.quizIndex++;
        showQuizWord();
    }, 1000);
}

function handleQuizAnswer(btn, isCorrect, word) {
    clearTimeout(state.timerInterval);
    const responseTime = Date.now() - state.timerStart;

    const newLevel = updateWordMastery(word.w, isCorrect, responseTime);
    state.quizResults.push({ word, correct: isCorrect, responseTime, level: newLevel });

    // Visual feedback
    const options = document.querySelectorAll('.quiz-option');
    options.forEach(opt => {
        opt.classList.add('disabled');
        if (opt.textContent === word.m) {
            opt.classList.add(isCorrect ? 'correct' : 'reveal');
        }
    });

    if (!isCorrect) {
        btn.classList.add('wrong');
    }

    document.getElementById('btn-skip').style.display = 'none';

    setTimeout(() => {
        state.quizIndex++;
        showQuizWord();
    }, isCorrect ? 600 : 1200);
}

function skipWord() {
    clearTimeout(state.timerInterval);
    const word = state.quizWords[state.quizIndex];

    // Skip = mark as weak
    setWordMastery(word.w, 'weak');
    state.quizResults.push({ word, correct: false, responseTime: 0, skipped: true });

    state.quizIndex++;
    showQuizWord();
}

function endQuiz() {
    clearTimeout(state.timerInterval);
    const totalTime = Date.now() - state.quizStartTime;
    const correct = state.quizResults.filter(r => r.correct).length;
    const total = state.quizResults.length;

    addSessionStat(total, totalTime);
    showResults(correct, total, totalTime, state.quizResults);
}

function confirmExitQuiz() {
    if (confirm('学習を終了しますか？')) {
        clearTimeout(state.timerInterval);
        showView('view-home');
        updateHomeStats();
    }
}

// ============ CARD FLIP ============
function startCardFlip(words) {
    state.cardWords = shuffleArray([...words]);
    state.cardUnknown = [];
    state.cardIndex = 0;
    state.cardFlipped = false;
    state.quizStartTime = Date.now();
    state.quizResults = [];

    showView('view-card');
    document.getElementById('card-total').textContent = state.cardWords.length;
    showCardWord();
}

function showCardWord() {
    if (state.cardIndex >= state.cardWords.length) {
        // Re-queue unknown words
        if (state.cardUnknown.length > 0) {
            state.cardWords = shuffleArray([...state.cardUnknown]);
            state.cardUnknown = [];
            state.cardIndex = 0;
            showCardWord();
            return;
        }
        endCardFlip();
        return;
    }

    const word = state.cardWords[state.cardIndex];
    document.getElementById('card-current').textContent = state.cardIndex + 1;
    document.getElementById('card-remaining-count').textContent = state.cardWords.length - state.cardIndex;
    document.getElementById('card-word').textContent = word.w;
    document.getElementById('card-meaning').textContent = word.m;

    // Reset flip
    state.cardFlipped = false;
    document.getElementById('flip-card-inner').classList.remove('flipped');
}

function flipCard() {
    state.cardFlipped = !state.cardFlipped;
    document.getElementById('flip-card-inner').classList.toggle('flipped', state.cardFlipped);
}

function cardAnswer(known) {
    const word = state.cardWords[state.cardIndex];

    if (known) {
        updateWordMastery(word.w, true, 1500);
        state.quizResults.push({ word, correct: true, responseTime: 0 });
    } else {
        state.cardUnknown.push(word);
        updateWordMastery(word.w, false, 3000);
        state.quizResults.push({ word, correct: false, responseTime: 0 });
    }

    state.cardIndex++;
    showCardWord();
}

function endCardFlip() {
    const totalTime = Date.now() - state.quizStartTime;
    const correct = state.quizResults.filter(r => r.correct).length;
    const total = state.quizResults.length;

    addSessionStat(total, totalTime);
    showResults(correct, total, totalTime, state.quizResults);
}

// ============ RESULTS ============
function showResults(correct, total, timeMs, results) {
    showView('view-results');

    const pct = total > 0 ? Math.round((correct / total) * 100) : 0;

    // Praise messages
    let praise = 'もう少し頑張ろう！💪';
    if (pct >= 90) praise = 'すごい！完璧だね！🎉';
    else if (pct >= 70) praise = 'いい調子！あと少し！✨';
    else if (pct >= 50) praise = 'よくできました！🌟';

    document.getElementById('results-praise').textContent = praise;
    document.getElementById('result-correct').textContent = correct;
    document.getElementById('result-wrong').textContent = total - correct;
    document.getElementById('result-time').textContent = Math.round(timeMs / 1000) + 's';
    document.getElementById('score-text').textContent = pct + '%';

    // Animate score ring
    const circumference = 2 * Math.PI * 52;
    const ring = document.getElementById('score-ring-fill');
    ring.style.strokeDashoffset = circumference;
    requestAnimationFrame(() => {
        ring.style.strokeDashoffset = circumference - (circumference * pct / 100);
    });

    // Word list
    const listEl = document.getElementById('results-word-list');
    listEl.innerHTML = '';

    // Deduplicate results (in case of card re-queuing)
    const seen = new Set();
    const uniqueResults = results.filter(r => {
        if (seen.has(r.word.w)) return false;
        seen.add(r.word.w);
        return true;
    });

    const data = getMasteryData();
    uniqueResults.forEach(r => {
        const m = data[r.word.w] || { level: 'unlearned' };
        const item = document.createElement('div');
        item.className = 'result-word-item';

        const badgeClass = `badge-${m.level}`;
        const levelLabels = {
            perfect: '完璧', almost: 'ほぼ覚えた', vague: 'うろ覚え', weak: '苦手', unlearned: '未学習'
        };

        item.innerHTML = `
      <span class="result-word-en">${r.word.w}</span>
      <span class="result-word-jp">${r.word.m}</span>
      <span class="result-mastery-badge ${badgeClass}" data-word="${r.word.w}" onclick="cycleMastery(this)">${levelLabels[m.level]}</span>
    `;
        listEl.appendChild(item);
    });

    // Confetti for high score
    if (pct >= 80) {
        launchConfetti();
    }
}

function cycleMastery(badge) {
    const word = badge.dataset.word;
    const levels = ['weak', 'vague', 'almost', 'perfect'];
    const labels = { weak: '苦手', vague: 'うろ覚え', almost: 'ほぼ覚えた', perfect: '完璧' };
    const classes = { weak: 'badge-weak', vague: 'badge-vague', almost: 'badge-almost', perfect: 'badge-perfect' };

    const current = getWordMastery(word).level;
    const currentIdx = levels.indexOf(current);
    const nextIdx = (currentIdx + 1) % levels.length;
    const nextLevel = levels[nextIdx];

    setWordMastery(word, nextLevel);
    badge.textContent = labels[nextLevel];
    badge.className = `result-mastery-badge ${classes[nextLevel]}`;
}

// ============ SESSION ACTIONS ============
function retrySession() {
    if (state.sessionSource === 'section') {
        startQuiz(getSectionWords(state.currentRank, state.currentSection));
    } else {
        startQuickSession(state.sessionSource);
    }
}

function reviewWeak() {
    const results = state.quizResults.filter(r => !r.correct);
    if (results.length === 0) {
        alert('苦手な単語がありません！🎉');
        return;
    }
    const weakWords = results.map(r => r.word);
    state.currentWords = weakWords;
    state.sessionSource = 'weak';
    showModeSelect();
}

function nextSection() {
    if (!state.currentRank) {
        showView('view-home');
        updateHomeStats();
        return;
    }

    const sections = Object.keys(VOCAB_DATA[state.currentRank] || {});
    const currentIdx = sections.indexOf(state.currentSection);

    if (currentIdx < sections.length - 1) {
        state.currentSection = sections[currentIdx + 1];
        state.currentWords = getSectionWords(state.currentRank, state.currentSection);
        state.sessionSource = 'section';
        showModeSelect();
    } else {
        // End of rank — check for next rank
        const ranks = Object.keys(VOCAB_DATA);
        const rankIdx = ranks.indexOf(state.currentRank);
        if (rankIdx < ranks.length - 1) {
            state.currentRank = ranks[rankIdx + 1];
            const nextSections = Object.keys(VOCAB_DATA[state.currentRank]);
            state.currentSection = nextSections[0];
            state.currentWords = getSectionWords(state.currentRank, state.currentSection);
            state.sessionSource = 'section';
            showModeSelect();
        } else {
            alert('全セクション完了！🎉おめでとう！');
            showView('view-home');
            updateHomeStats();
        }
    }
}

// ============ LEARNING DATA VIEW ============
function updateDataView() {
    const stats = getStats();
    const counts = countByMastery();
    const total = Object.values(counts).reduce((a, b) => a + b, 0);

    document.getElementById('data-streak').textContent = stats.streak || 0;
    document.getElementById('data-total-learned').textContent = counts.perfect + counts.almost;
    document.getElementById('data-sessions').textContent = stats.totalSessions || 0;

    const totalMinutes = Math.round((stats.totalTimeMs || 0) / 60000);
    document.getElementById('data-time').textContent = totalMinutes >= 60
        ? Math.floor(totalMinutes / 60) + '時間' + (totalMinutes % 60) + '分'
        : totalMinutes + '分';

    // Mastery bars
    const barsEl = document.getElementById('mastery-bars');
    barsEl.innerHTML = '';

    const levels = [
        { key: 'perfect', label: '完璧に覚えた', cls: 'fill-perfect' },
        { key: 'almost', label: 'ほぼ覚えた', cls: 'fill-almost' },
        { key: 'vague', label: 'うろ覚え', cls: 'fill-vague' },
        { key: 'weak', label: '苦手', cls: 'fill-weak' },
        { key: 'unlearned', label: '未学習', cls: 'fill-unlearned' },
    ];

    levels.forEach(l => {
        const pct = total > 0 ? (counts[l.key] / total * 100) : 0;
        const row = document.createElement('div');
        row.className = 'mastery-bar-row';
        row.innerHTML = `
      <span class="mastery-bar-label">${l.label}</span>
      <div class="mastery-bar-track">
        <div class="mastery-bar-fill ${l.cls}" style="width:${pct}%"></div>
      </div>
      <span class="mastery-bar-count">${counts[l.key]}</span>
    `;
        barsEl.appendChild(row);
    });

    // Weekly chart
    const weeklyEl = document.getElementById('weekly-chart');
    weeklyEl.innerHTML = '';
    const days = ['日', '月', '火', '水', '木', '金', '土'];
    const today = new Date();
    let maxWords = 1;

    const weekData = [];
    for (let i = 6; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(d.getDate() - i);
        const key = d.toISOString().split('T')[0];
        const count = (stats.weekly || {})[key] || 0;
        if (count > maxWords) maxWords = count;
        weekData.push({ day: days[d.getDay()], count, isToday: i === 0 });
    }

    weekData.forEach(d => {
        const height = Math.max(2, (d.count / maxWords) * 80);
        const bar = document.createElement('div');
        bar.className = 'weekly-bar';
        bar.innerHTML = `
      <span class="weekly-bar-value">${d.count || ''}</span>
      <div class="weekly-bar-fill" style="height:${height}px; ${d.isToday ? 'background:var(--orange);' : ''}"></div>
      <span class="weekly-bar-label" style="${d.isToday ? 'color:var(--orange);font-weight:700;' : ''}">${d.day}</span>
    `;
        weeklyEl.appendChild(bar);
    });
}

// ============ SETTINGS ============
function resetProgress() {
    if (confirm('全ての学習データをリセットしますか？\nこの操作は元に戻せません。')) {
        localStorage.removeItem('mikan_mastery');
        localStorage.removeItem('mikan_stats');
        updateHomeStats();
        alert('リセットしました');
    }
}

// ============ CONFETTI ============
function launchConfetti() {
    const container = document.getElementById('confetti-container');
    const colors = ['#FF6D00', '#FF9E40', '#66BB6A', '#42A5F5', '#FFC107', '#FF5252'];

    for (let i = 0; i < 50; i++) {
        const piece = document.createElement('div');
        piece.className = 'confetti-piece';
        piece.style.left = Math.random() * 100 + '%';
        piece.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
        piece.style.animationDelay = Math.random() * 0.5 + 's';
        piece.style.animationDuration = (1.5 + Math.random()) + 's';
        piece.style.width = (6 + Math.random() * 8) + 'px';
        piece.style.height = (6 + Math.random() * 8) + 'px';
        piece.style.borderRadius = Math.random() > 0.5 ? '50%' : '2px';
        container.appendChild(piece);
    }

    setTimeout(() => {
        container.innerHTML = '';
    }, 3000);
}

// ============ UTILITY ============
function shuffleArray(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

// ============ INIT ============
document.addEventListener('DOMContentLoaded', () => {
    renderCourses();
    updateHomeStats();
});
