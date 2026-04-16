// content.js - Monolithic Study Pet Logic
if (window.__studyPetLoaded) { throw new Error('Study Pet already loaded — ignoring duplicate injection.'); }
window.__studyPetLoaded = true;

const CHARACTERS = [
    {
        id: 'owl',
        name: 'Owl (Default)',
        elementHTML: '🦉',
        baseSize: 64,
        pokes: [
            "Hoot!",
            "I'm keeping an eye on your progress!",
            "Read on!",
            "Whoo's a good student?"
        ],
        loadingTitle: '🦉 Generating Quiz...',
        loadingText: 'Owl is consulting the AI network...',
        loadingGif: null,
        staticHTML: '🦉'
    },
    {
        id: 'ichigo',
        name: 'Ichigo Kurosaki',
        baseSize: 110,
        elementHTML: `<img src="${chrome.runtime.getURL('ichigo/move_ichigo.gif')}" style="width: 100%; height: 100%; object-fit: contain; pointer-events: none;">`,
        animations: [
            { name: "Play Animation 1", path: chrome.runtime.getURL('ichigo/anim1.gif'), duration: 2200 },
            { name: "Play Animation 2", path: chrome.runtime.getURL('ichigo/anim2.gif'), duration: 2200 }
        ],
        pokes: [
            "If you cannot understand the text, you'll just have to study harder!",
            "I'm not reading because I want to, I'm reading because I have to learn!",
            "The difficulty of this article... what about it? Do you think you should give up just because it's hard?",
            "Keep studying, not just for your grades, but for your future!",
            "Bankai! Let's crush this quiz!"
        ],
        loadingTitle: 'Bankai! Generating Quiz...',
        loadingText: 'Ichigo is focusing his spiritual pressure to generate questions...',
        loadingGif: chrome.runtime.getURL('ichigo/quiz_loader.gif'),
        staticHTML: `<img src="${chrome.runtime.getURL('ichigo/ichigo.png')}" style="width: 100%; height: 100%; object-fit: contain; pointer-events: none;">`
    }
];

let activeCharacterIdx = 0;
let activeCharacter = CHARACTERS[0];

// --- UTILITIES / DOMAIN LOGIC ---
function calculateReadingTime(wordCount, wpm = 180) {
    if (wordCount < 0) return 0;
    let readingTimeSec = (wordCount / wpm) * 60;
    if (readingTimeSec > 1800) readingTimeSec = 1800; // max 30 mins
    if (readingTimeSec < 10) readingTimeSec = 10;
    return Math.round(readingTimeSec);
}

function calculateScrollMilestone(scrollPercentage, maxScroll) {
    if (scrollPercentage > 100) scrollPercentage = 100;
    const previousMilestone = Math.floor(maxScroll / 25);
    const currentMilestone = Math.floor(scrollPercentage / 25);
    if (currentMilestone > previousMilestone && scrollPercentage > maxScroll && scrollPercentage < 95) {
        return true;
    }
    return false;
}

function extractSectionText(sectionParas) {
    let sectionText = "";
    for (let p of sectionParas) {
        if (!p || !p.innerText) continue;
        if (p.innerText.length < 50) continue;
        sectionText += p.innerText + " ";
        let words = sectionText.split(/\s+/);
        if (words.length > 200) {
            sectionText = words.slice(0, 200).join(" ");
            break;
        }
    }
    return sectionText.trim();
}

// --- EXTENSION CONTEXT GUARD ---
// After a reload, the old content script loses its chrome extension context.
// All chrome API calls must be guarded to avoid crashing the page.
function isExtensionAlive() {
    try { return !!chrome.runtime.id; } catch (_) { return false; }
}

// --- DATA LOGIC ---
const StorageManager = {
    getPoints: () => new Promise(res => {
        if (!isExtensionAlive()) return res(0);
        try { chrome.storage.local.get(['studyPoints'], result => res((result && result.studyPoints) || 0)); }
        catch (_) { res(0); }
    }),
    savePoints: (points) => new Promise(res => {
        if (!isExtensionAlive()) return res();
        try { chrome.storage.local.set({ studyPoints: points }, () => res()); }
        catch (_) { res(); }
    }),
    addPoints: async function (amount) {
        const current = await this.getPoints();
        const total = current + amount;
        await this.savePoints(total);
        return total;
    },
    getCharacterIdx: () => new Promise(res => {
        if (!isExtensionAlive()) return res(0);
        try { chrome.storage.local.get(['studyPetCharacterIdx'], result => res((result && result.studyPetCharacterIdx) || 0)); }
        catch (_) { res(0); }
    }),
    setCharacterIdx: (idx) => new Promise(res => {
        if (!isExtensionAlive()) return res();
        try { chrome.storage.local.set({ studyPetCharacterIdx: idx }, () => res()); }
        catch (_) { res(); }
    }),
    isFrozen: () => new Promise(res => {
        if (!isExtensionAlive()) return res(false);
        try { chrome.storage.local.get(['studyPetFrozen'], result => res((result && result.studyPetFrozen) || false)); }
        catch (_) { res(false); }
    })
};

// --- UI COMPONENTS ---
class PetView {
    constructor(onAction) {
        this.onAction = onAction;
        this.petContainer = null;
        this.petElement = null;
        this.speechBubble = null;
        this.contextMenu = null;
        this.petScale = 1;
        this.isDragging = false;
        this.hasDragged = false;
        this.init();
    }

    init() {
        this.createElements();
        this.setupDragging();
        this.setupContextMenu();
        this.setupOutsideClicks();
    }

    createElements() {
        this.petContainer = document.createElement('div');
        this.petContainer.id = 'study-pet-container';
        this.speechBubble = document.createElement('div');
        this.speechBubble.id = 'study-pet-speech-bubble';
        this.speechBubble.style.display = 'none';
        this.petElement = document.createElement('div');
        this.petElement.id = 'study-pet';

        this.updatePetAppearance();

        this.petElement.title = 'Your Study Pet!';
        this.petContainer.appendChild(this.speechBubble);
        this.petContainer.appendChild(this.petElement);
        document.body.appendChild(this.petContainer);

        this.petElement.addEventListener('click', () => {
            if (this.hasDragged) return;
            const pokes = activeCharacter.pokes;
            this.showMessage(pokes[Math.floor(Math.random() * pokes.length)]);
        });
    }

    async updatePetAppearance(smooth = false) {
        if (smooth) {
            this.petElement.style.opacity = '0';
            this.petElement.style.filter = 'blur(10px)';
            await new Promise(r => setTimeout(r, 400));
        }

        const isFrozen = await StorageManager.isFrozen();
        this.petElement.innerHTML = isFrozen ? (activeCharacter.staticHTML || activeCharacter.elementHTML) : activeCharacter.elementHTML;

        const size = activeCharacter.baseSize || 64;
        this.petElement.style.width = `calc(${size}px * var(--pet-scale, 1))`;
        this.petElement.style.height = `calc(${size}px * var(--pet-scale, 1))`;
        this.petElement.style.fontSize = `calc(${size}px * var(--pet-scale, 1))`;

        if (smooth) {
            this.petElement.style.opacity = '1';
            this.petElement.style.filter = 'blur(0)';
        }

        if (this.contextMenu) {
            this.renderContextMenu();
        }
    }

    showMessage(text, duration = 3000, skipBounce = false) {
        this.speechBubble.innerText = text;
        this.speechBubble.style.display = 'block';
        if (!skipBounce) this.animateBounce();
        if (this.messageTimeout) clearTimeout(this.messageTimeout);
        this.messageTimeout = setTimeout(() => { this.speechBubble.style.display = 'none'; }, duration);
    }

    showPrompt(htmlContent, onYes, onNo) {
        if (this.messageTimeout) clearTimeout(this.messageTimeout);
        this.speechBubble.innerHTML = htmlContent;
        this.speechBubble.style.display = 'block';
        this.animateBounce();
        const yesBtn = this.speechBubble.querySelector('#study-pet-btn-yes');
        const noBtn = this.speechBubble.querySelector('#study-pet-btn-no');
        if (yesBtn) yesBtn.onclick = onYes;
        if (noBtn) noBtn.onclick = onNo;
    }

    hideSpeech() { this.speechBubble.style.display = 'none'; }

    animateBounce() {
        this.petElement.style.transform = 'translateY(-15px)';
        setTimeout(() => this.petElement.style.transform = 'translateY(0)', 250);
    }

    setupDragging() {
        let startX, startY, initialLeft, initialTop;
        this.petElement.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            this.isDragging = true; this.hasDragged = false;
            const rect = this.petContainer.getBoundingClientRect();
            initialLeft = rect.left; initialTop = rect.top;
            startX = e.clientX; startY = e.clientY;
            this.petContainer.style.bottom = 'auto'; this.petContainer.style.right = 'auto';
            this.petContainer.style.left = `${initialLeft}px`; this.petContainer.style.top = `${initialTop}px`;
            e.preventDefault();
        });
        document.addEventListener('mousemove', (e) => {
            if (!this.isDragging) return;
            const dx = e.clientX - startX; const dy = e.clientY - startY;
            if (Math.abs(dx) > 3 || Math.abs(dy) > 3) this.hasDragged = true;
            this.petContainer.style.left = `${initialLeft + dx}px`; this.petContainer.style.top = `${initialTop + dy}px`;
        });
        document.addEventListener('mouseup', () => this.isDragging = false);
    }

    setupContextMenu() {
        this.contextMenu = document.createElement('div');
        this.contextMenu.id = 'study-pet-context-menu';
        this.contextMenu.style.display = 'none';
        document.body.appendChild(this.contextMenu);

        this.renderContextMenu();

        this.petElement.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            this.contextMenu.style.display = 'flex';

            const menuRect = this.contextMenu.getBoundingClientRect();
            const petRect = this.petElement.getBoundingClientRect();

            let x, y;
            if (petRect.left > window.innerWidth / 2) {
                x = petRect.left - menuRect.width - 10;
            } else {
                x = petRect.right + 10;
            }

            if (petRect.top > window.innerHeight / 2) {
                y = petRect.bottom - menuRect.height;
            } else {
                y = petRect.top;
            }

            x = Math.max(10, Math.min(x, window.innerWidth - menuRect.width - 10));
            y = Math.max(10, Math.min(y, window.innerHeight - menuRect.height - 10));

            this.contextMenu.style.left = `${x}px`;
            this.contextMenu.style.top = `${y}px`;
        });
    }

    renderContextMenu() {
        this.contextMenu.innerHTML = '';
        const buttons = [
            { text: '📝 Take Quiz Now', action: 'quiz' },
            { text: '🔍 Make Bigger', action: 'bigger' },
            { text: '🔎 Make Smaller', action: 'smaller' }
        ];

        if (activeCharacter.animations) {
            activeCharacter.animations.forEach((anim, idx) => {
                buttons.splice(1 + idx, 0, { text: `🎬 ${anim.name}`, action: 'anim_' + idx });
            });
        }

        buttons.forEach(btnInfo => {
            const btn = document.createElement('div');
            btn.className = 'study-pet-menu-btn';
            btn.innerText = btnInfo.text;
            btn.onclick = () => this.handleMenuAction(btnInfo.action);
            this.contextMenu.appendChild(btn);
        });
    }

    handleMenuAction(action) {
        const keepOpen = action === 'bigger' || action === 'smaller';
        if (!keepOpen) this.contextMenu.style.display = 'none';

        if (action.startsWith('anim_')) {
            const idx = parseInt(action.replace('anim_', ''), 10);
            const anim = activeCharacter.animations[idx];
            this.playAnimation(anim.path, anim.duration || 1200);
            return;
        }

        switch (action) {
            case 'bigger': this.petScale = Math.min(this.petScale + 0.25, 2); this.petContainer.style.setProperty('--pet-scale', this.petScale); break;
            case 'smaller': this.petScale = Math.max(this.petScale - 0.25, 0.5); this.petContainer.style.setProperty('--pet-scale', this.petScale); break;
            default: if (this.onAction) this.onAction(action);
        }
    }

    async playAnimation(animPath, duration = 1200) {
        if (this.animTimeout) clearTimeout(this.animTimeout);

        this.petElement.classList.add('is-animating');
        this.petElement.style.opacity = '0';
        this.petElement.style.filter = 'blur(10px)';
        await new Promise(r => setTimeout(r, 400));

        // temporarily swap character image to gif. Cache buster makes sure GIF restarts cleanly.
        const cacheBuster = `?t=${new Date().getTime()}`;
        this.petElement.innerHTML = `<img src="${animPath}${cacheBuster}" style="width: 100%; height: 100%; object-fit: contain; pointer-events: none;">`;

        this.petElement.style.opacity = '1';
        this.petElement.style.filter = 'blur(0)';

        // The animTimeout triggers exactly when the GIF animation cycle is expected to finish.
        this.animTimeout = setTimeout(async () => {
            // Hold the frame for a moment so the user can see the finished animation.
            await new Promise(r => setTimeout(r, 1200));

            this.petElement.classList.remove('is-animating');
            // Finally, perform the smooth blur-out transition back to the default character state.
            await this.updatePetAppearance(true);
        }, duration);
    }

    setupOutsideClicks() {
        document.addEventListener('click', (e) => {
            if (e.target !== this.petElement && !this.contextMenu.contains(e.target)) {
                this.contextMenu.style.display = 'none';
            }
        });
    }
}

class QuizView {
    constructor(onAnswer, onClose) {
        this.onAnswer = onAnswer;
        this.onClose = onClose;
        this.modal = null;
        this.init();
    }

    init() {
        this.modal = document.getElementById('study-pet-quiz-modal');
        if (!this.modal) {
            this.modal = document.createElement('div');
            this.modal.id = 'study-pet-quiz-modal';
            document.body.appendChild(this.modal);
        }
    }

    showLoading(onCancel) {
        // Use a natural flow with a responsive image. This ensures the FULL gif is visible
        // and the content below is pushed down by exactly the height of the image.
        const gifUrl = activeCharacter.loadingGif;
        
        this.modal.innerHTML = `
            <div id="study-pet-isolated-loader" style="all: initial; display: block; position: relative; background: #fff; width: 480px; max-width: 90%; border-radius: 16px; overflow: hidden; box-shadow: 0 25px 55px rgba(0,0,0,0.35); font-family: 'Segoe UI', system-ui, sans-serif; text-align: center; animation: studyPetPopIn 0.3s ease-out;">
                ${gifUrl ? `<img src="${gifUrl}" style="all: initial; display: block; width: 100%; height: auto; margin: 0; padding: 0; border: none;">` : ''}
                <div style="display: block !important; padding: 35px 30px !important; background: #ffffff !important; text-align: center !important;">
                    <h2 style="all: initial; display: block; color: #ffb347; font-size: 26px; font-weight: 900; margin-bottom: 20px; font-family: inherit; letter-spacing: -0.5px; text-align: center;">${activeCharacter.loadingTitle}</h2>
                    <p id="study-pet-spiritual-text" style="all: initial; display: block; color: #ff00ff; font-size: 18px; font-weight: 800; margin-bottom: 15px; line-height: 1.4; font-family: inherit; text-shadow: 0 0 10px rgba(255, 0, 255, 0.3); letter-spacing: 0.5px; text-align: center;">${activeCharacter.loadingText}</p>
                    <p style="all: initial; display: block; color: #555; font-size: 14px; font-weight: 600; margin-bottom: 30px; line-height: 1.5; font-family: inherit; text-align: center;">Generating unique questions for you.<br>The process usually takes 10&ndash;20 seconds.</p>
                    <div style="display: block !important; text-align: center !important; margin: 0 auto !important; width: 100% !important;">
                        <button id="study-pet-quiz-cancel" style="all: initial; display: inline-block; cursor: pointer; padding: 11px 32px; background: #fdfdfd; border: 1.5px solid #ddd; border-radius: 10px; color: #333; font-size: 14px; font-weight: 700; font-family: inherit; transition: all 0.2s; text-align: center;">Cancel Generation</button>
                    </div>
                </div>
                <style>
                    @keyframes studyPetPopIn {
                        from { opacity: 0; transform: scale(0.94) translateY(12px); }
                        to { opacity: 1; transform: scale(1) translateY(0); }
                    }
                    #study-pet-quiz-cancel:hover { background: #eee !important; border-color: #ccc !important; }
                </style>
            </div>`;
        this.modal.style.display = 'flex';
        
        const cancelBtn = this.modal.querySelector('#study-pet-quiz-cancel');
        if (cancelBtn && onCancel) {
            cancelBtn.onclick = onCancel;
        }
    }


    hide() { this.modal.style.display = 'none'; }

    renderQuestion(q, index, total, score) {
        const progressText = `Question ${index + 1} of ${total}`;
        const scoreText = `Score: ${score}/${index}`;
        this.modal.innerHTML = `
            <div class="study-pet-quiz-content">
                <div class="study-pet-quiz-header">
                    <span>${progressText}</span>
                    <span id="study-pet-quiz-score" style="font-weight:bold; color:#ffb347;">${index > 0 ? scoreText : ''}</span>
                    <span id="study-pet-quiz-close-top" style="cursor: pointer; font-size: 1.2rem;">&times;</span>
                </div>
                <p class="study-pet-quiz-text">"${q.question}"</p>
                <div class="study-pet-quiz-options">
                    ${q.options.map((opt, i) => `<button class="study-pet-quiz-opt" data-opt="${i}">${opt}</button>`).join('')}
                </div>
                <div id="study-pet-quiz-result" style="display:none; margin-top:14px; padding:10px 16px; border-radius:10px; font-weight:bold; font-size:15px; text-align:center;"></div>
            </div>`;
        this.modal.style.display = 'flex';
        this.modal.querySelector('#study-pet-quiz-close-top').onclick = () => this.hide();
        const buttons = this.modal.querySelectorAll('.study-pet-quiz-opt');
        const resultEl = this.modal.querySelector('#study-pet-quiz-result');
        buttons.forEach(btn => {
            btn.onclick = (e) => {
                const selected = e.target.innerText;
                const isCorrect = (selected === q.answer);
                // Always highlight the correct answer green
                buttons.forEach(b => {
                    if (b.innerText === q.answer) {
                        b.style.background = '#4CAF50';
                        b.style.color = 'white';
                        b.style.border = '2px solid #2e7d32';
                    }
                });
                // If wrong, also highlight the chosen answer red
                if (!isCorrect) {
                    e.target.style.background = '#f44336';
                    e.target.style.color = 'white';
                    e.target.style.border = '2px solid #b71c1c';
                }
                buttons.forEach(b => b.disabled = true);
                // Show result banner
                resultEl.style.display = 'block';
                if (isCorrect) {
                    resultEl.style.background = 'rgba(76,175,80,0.18)';
                    resultEl.style.color = '#4CAF50';
                    resultEl.style.border = '1.5px solid #4CAF50';
                    resultEl.innerText = '✅ Correct!';
                } else {
                    resultEl.style.background = 'rgba(244,67,54,0.13)';
                    resultEl.style.color = '#f44336';
                    resultEl.style.border = '1.5px solid #f44336';
                    resultEl.innerText = `❌ Wrong! The correct answer was: "${q.answer}"`;
                }
                this.onAnswer(selected, q.answer, isCorrect);
            };
        });
    }

    renderCompletion(score, total) {
        const pct = total > 0 ? Math.round((score / total) * 100) : 0;
        const emoji = pct === 100 ? '🏆' : pct >= 66 ? '🎉' : pct >= 33 ? '📚' : '💪';
        const remark = pct === 100 ? 'Perfect score!' : pct >= 66 ? 'Great job!' : pct >= 33 ? 'Keep studying!' : 'Don\'t give up!';
        this.modal.innerHTML = `
            <div class="study-pet-quiz-content">
                <h2 style="margin:0; color:#ffb347;">Quiz Complete! ${emoji}</h2>
                <div style="margin:18px 0 6px; font-size:42px; font-weight:bold; color:#ffb347;">${score} / ${total}</div>
                <div style="font-size:15px; color:#000; font-weight:700; margin-bottom:4px;">questions correct</div>
                <div style="font-size:16px; margin:10px 0 18px; font-weight:600;">${remark}</div>
                <div style="width:100%; height:12px; background:rgba(255,255,255,0.1); border-radius:8px; overflow:hidden; margin-bottom:20px;">
                    <div style="height:100%; width:${pct}%; background: linear-gradient(90deg,#ffb347,#ff7f7f); border-radius:8px; transition:width 0.6s ease;"></div>
                </div>
                <button id="study-pet-quiz-close" class="study-pet-quiz-btn" style="background:#ffb347; color:#fff; font-weight:bold;">Close</button>
            </div>`;
        this.modal.querySelector('#study-pet-quiz-close').onclick = () => {
            this.hide(); if (this.onClose) this.onClose();
        };
    }
}

// --- MAIN ORCHESTRATION ---
let maxScroll = 0; let activeTimeSec = 0; let isArticleFinished = false;
let requiredReadingTimeSec = 0; let quizData = []; let currentQuizIdx = 0; let quizScore = 0;
let petView = null; let quizView = null;
let isQuizCancelled = false;

async function init() {
    activeCharacterIdx = await StorageManager.getCharacterIdx();
    if (activeCharacterIdx < 0 || activeCharacterIdx >= CHARACTERS.length) activeCharacterIdx = 0;
    activeCharacter = CHARACTERS[activeCharacterIdx];

    const bodyContent = document.getElementById('bodyContent') || document.body;
    if (bodyContent) {
        const text = bodyContent.innerText || "";
        const wordCount = text.split(/\s+/).filter(word => word.length > 0).length;
        requiredReadingTimeSec = calculateReadingTime(wordCount);
    }
    petView = new PetView((action) => { if (action === 'quiz') { isArticleFinished = true; startQuizFlow(); } });
    quizView = new QuizView(handleQuizAnswer, async () => {
        // Wait for the modal fade/blur to clear
        await new Promise(r => setTimeout(r, 600));

        if (quizScore === quizData.length) {
            petView.showMessage(`Incredible! A perfect score of ${quizScore}/${quizData.length}! You've truly mastered this one.`);
        } else if (quizScore >= quizData.length / 2) {
            petView.showMessage(`Well done! ${quizScore}/${quizData.length} correct. You've got a great grasp of the material!`);
        } else {
            petView.showMessage(`Quiz complete! You got ${quizScore}/${quizData.length}. Keep studying, you'll get it next time!`);
        }
    });

    // Check initial disable state
    try {
        if (isExtensionAlive()) {
            chrome.storage.local.get(['studyPetDisabled'], result => {
                if (result && result.studyPetDisabled) petView.petContainer.style.display = 'none';
            });
        }
    } catch (_) { }

    // Listen for cross-frame or popup changes
    try {
        if (isExtensionAlive()) {
            chrome.storage.onChanged.addListener((changes, area) => {
                if (!isExtensionAlive()) return;
                try {
                    if (area === 'local' && changes.studyPetCharacterIdx) {
                        let freshIdx = changes.studyPetCharacterIdx.newValue;
                        if (freshIdx >= 0 && freshIdx < CHARACTERS.length) {
                            activeCharacterIdx = freshIdx;
                            activeCharacter = CHARACTERS[activeCharacterIdx];
                            petView.updatePetAppearance(false);
                            petView.showMessage(`Switched to ${activeCharacter.name}!`, 3000, true);
                        }
                    }
                    if (area === 'local' && changes.studyPetFrozen) {
                        petView.updatePetAppearance(false);
                    }
                    if (area === 'local' && changes.studyPetDisabled) {
                        petView.petContainer.style.display = changes.studyPetDisabled.newValue ? 'none' : 'flex';
                    }
                } catch (_) { }
            });
        }
    } catch (_) { }

    setupScrollTracking(); setupActiveTimer();
}

function setupScrollTracking() {
    let ticking = false;
    window.addEventListener('scroll', () => {
        if (!ticking) {
            window.requestAnimationFrame(() => {
                const currentScroll = window.scrollY;
                const maxDocHeight = Math.max(document.body.scrollHeight, document.documentElement.scrollHeight, document.body.offsetHeight, document.documentElement.offsetHeight, document.body.clientHeight, document.documentElement.clientHeight) - window.innerHeight;
                if (maxDocHeight > 0) {
                    const scrollPercentage = Math.round((currentScroll / maxDocHeight) * 100);
                    if (calculateScrollMilestone(scrollPercentage, maxScroll)) { StorageManager.addPoints(5); petView.showMessage("Great progress! (+5 exp)"); }
                    if (scrollPercentage > maxScroll) { maxScroll = scrollPercentage; checkCompletion(); }
                }
                ticking = false;
            }); ticking = true;
        }
    });
}

function setupActiveTimer() {
    setInterval(() => { if (document.visibilityState === 'visible' && !isArticleFinished) { activeTimeSec++; checkCompletion(); } }, 1000);
}

function checkCompletion() {
    if (isArticleFinished) return;
    if (maxScroll >= 95 && activeTimeSec >= requiredReadingTimeSec) { isArticleFinished = true; showFinishPrompt(); }
}

function showFinishPrompt() {
    petView.showPrompt(`<div style="margin-bottom: 8px;">Have you finished reading the article?</div><div style="display: flex; justify-content: center; gap: 8px;"><button id="study-pet-btn-yes" class="study-pet-menu-btn" style="padding: 6px 12px; margin:0; font-size: 13px;">Yes</button><button id="study-pet-btn-no" class="study-pet-menu-btn" style="padding: 6px 12px; margin:0; font-size: 13px; background: #eee;">No</button></div>`,
        async () => { petView.hideSpeech(); await StorageManager.addPoints(10); petView.showMessage("Awesome! (+10 exp) Let's see what you remember!"); setTimeout(startQuizFlow, 2500); },
        () => { petView.hideSpeech(); petView.showMessage("Take your time!"); }
    );
}

async function startQuizFlow() {
    isQuizCancelled = false;
    quizView.showLoading(() => {
        isQuizCancelled = true;
        quizView.hide();
        petView.showMessage("Quiz generation cancelled.");
    });

    quizData = await generateQuizDataAsync();

    if (isQuizCancelled) return;

    if (!quizData || quizData.length === 0) {
        quizView.hide();
        petView.showMessage("Hmm, there's not enough material here for a quiz.");
        return;
    }
    quizData.forEach(q => q.options.sort(() => 0.5 - Math.random()));
    currentQuizIdx = 0; quizScore = 0;
    quizView.renderQuestion(quizData[currentQuizIdx], currentQuizIdx, quizData.length, quizScore);
}

async function handleQuizAnswer(selected, correct, isCorrect) {
    if (isCorrect) { quizScore++; await StorageManager.addPoints(15); }
    setTimeout(() => {
        currentQuizIdx++;
        if (currentQuizIdx < quizData.length) {
            quizView.renderQuestion(quizData[currentQuizIdx], currentQuizIdx, quizData.length, quizScore);
        } else {
            quizView.renderCompletion(quizScore, quizData.length);
        }
    }, 2000);
}

async function generateQuizDataAsync() {
    const SKIP_IDS = new Set([
        'mw-content-text', 'see_also', 'notes', 'references',
        'external_links', 'further_reading', 'bibliography', 'footnotes'
    ]);

    // ── Step 1: Build ordered section list from the TOC ──────────────────────
    // Wikipedia renders every section (and subsection) as:
    //   <li id="toc-{SectionId}" class="vector-toc-list-item ...">
    // The id attribute after stripping "toc-" matches the <h2>/<h3> id in the body.
    const tocItems = Array.from(
        document.querySelectorAll('li[id^="toc-"]')
    );

    // Build a flat ordered list of {sectionId, label} skipping boilerplate
    const sections = tocItems
        .map(li => {
            const rawId = li.id.replace(/^toc-/, '');
            const sectionId = rawId.toLowerCase();
            if (SKIP_IDS.has(sectionId)) return null;
            // Label from the toc link text (strip leading number)
            const linkEl = li.querySelector('.vector-toc-text');
            const label = linkEl ? linkEl.textContent.replace(/^\d[\d.]*\s*/, '').trim() : rawId.replace(/_/g, ' ');
            if (!label || label === '(Top)') return null;
            return { rawId, label };
        })
        .filter(Boolean);

    if (sections.length === 0) {
        // Fallback: no TOC found — use headings directly
        return generateQuizDataFallback();
    }

    // ── Step 2: For each section, find its heading div and collect paragraphs ─
    // Each section heading lives inside:  <div class="mw-heading mw-heading2/3"><h2 id="rawId">…</h2></div>
    const contentNode = document.querySelector('.mw-parser-output') || document.body;
    // All heading wrapper divs in document order
    const allHeadingDivs = Array.from(
        contentNode.querySelectorAll('div.mw-heading')
    );

    const results = [];
    let requestCount = 0;

    for (const { rawId, label } of sections) {
        if (isQuizCancelled) return [];

        // Find the wrapper div that contains a heading with matching id
        const headingDiv = allHeadingDivs.find(div => {
            const h = div.querySelector('h2[id], h3[id], h4[id]');
            return h && h.id === rawId;
        });
        if (!headingDiv) continue;

        // Find the index of this heading div among all heading divs
        const divIdx = allHeadingDivs.indexOf(headingDiv);
        const nextHeadingDiv = allHeadingDivs[divIdx + 1] || null;

        // ── Step 3: Collect <p> elements between this heading div and the next ─
        // Walk siblings of headingDiv's parent until we hit nextHeadingDiv
        const paragraphs = [];
        let node = headingDiv.nextElementSibling;
        while (node) {
            if (nextHeadingDiv && node === nextHeadingDiv) break;
            // Also stop if we hit another mw-heading (defensive)
            if (node.classList && node.classList.contains('mw-heading')) break;
            // Collect all <p> inside this sibling
            const ps = Array.from(node.tagName === 'P' ? [node] : node.querySelectorAll('p'));
            paragraphs.push(...ps);
            node = node.nextElementSibling;
        }

        const sectionText = extractSectionText(paragraphs);
        if (sectionText.length < 100) continue;

        // ── Step 4: Request a quiz question for this section ─────────────────
        if (requestCount > 0) await new Promise(r => setTimeout(r, 1200));
        requestCount++;

        const result = await new Promise(resolve => {
            if (!isExtensionAlive()) { resolve(null); return; }
            try {
                chrome.runtime.sendMessage(
                    { action: "generate_quiz", title: label, text: sectionText },
                    response => {
                        if (chrome.runtime.lastError) {
                            console.warn('Study Pet messaging error:', chrome.runtime.lastError.message);
                            resolve(null);
                            return;
                        }
                        resolve((response && response.success) ? response.data : null);
                    }
                );
            } catch (_) { resolve(null); }
        });

        if (result) results.push(result);
    }
    return results;
}

// Fallback for pages without the vector TOC (e.g. mobile, old skin)
async function generateQuizDataFallback() {
    const SKIP_WORDS = ['see also', 'references', 'external links', 'notes', 'bibliography', 'further reading'];
    const contentNode = document.querySelector('.mw-parser-output') || document.querySelector('#bodyContent') || document.body;
    const headings = Array.from(contentNode.querySelectorAll('h2, h3'));
    const paragraphs = Array.from(contentNode.querySelectorAll('p'));
    const results = [];
    let requestCount = 0;

    for (let idx = 0; idx < headings.length; idx++) {
        if (isQuizCancelled) return [];

        const heading = headings[idx];
        const title = (heading.textContent || heading.innerText || '').toLowerCase().trim();
        if (title.length < 3 || SKIP_WORDS.some(w => title.includes(w))) continue;

        const nextHeading = headings[idx + 1];
        const sectionParas = paragraphs.filter(p => {
            const afterThis = (heading.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING);
            const beforeNext = nextHeading ? (nextHeading.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_PRECEDING) : true;
            return afterThis && beforeNext;
        });
        const sectionText = extractSectionText(sectionParas);
        if (sectionText.length < 100) continue;

        if (requestCount > 0) await new Promise(r => setTimeout(r, 1200));
        requestCount++;

        const result = await new Promise(resolve => {
            if (!isExtensionAlive()) { resolve(null); return; }
            try {
                chrome.runtime.sendMessage(
                    { action: "generate_quiz", title: heading.innerText.trim(), text: sectionText },
                    response => {
                        if (chrome.runtime.lastError) { resolve(null); return; }
                        resolve((response && response.success) ? response.data : null);
                    }
                );
            } catch (_) { resolve(null); }
        });

        if (result) results.push(result);
    }
    return results;
}


init();
