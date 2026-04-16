/**
 * popup.js
 * Handles the dashboard display.
 */

document.addEventListener('DOMContentLoaded', async () => {
    const pointsElement = document.getElementById('exp-display');
    const quoteElement = document.getElementById('motivation-text');
    const avatarDisplay = document.getElementById('pet-avatar-display');
    const characterSelect = document.getElementById('character-select');
    const toggleDisableBtn = document.getElementById('toggle-disable-btn');
    const toggleFreezeBtn = document.getElementById('toggle-freeze-btn');

    chrome.storage.local.get(['studyPoints'], (result) => {
        pointsElement.innerText = result.studyPoints || 0;
    });

    // The dashboard avatars should always remain animated for a better preview experience
    const avatars = [
        '🦉',
        '<img src="ichigo/move_ichigo.gif" style="width:56px; height:56px; object-fit:contain;">'
    ];

    chrome.storage.local.get(['studyPetCharacterIdx', 'studyPetDisabled', 'studyPetFrozen'], (result) => {
        let idx = result.studyPetCharacterIdx || 0;
        let isFrozen = result.studyPetFrozen || false;
        
        characterSelect.value = idx;
        avatarDisplay.innerHTML = avatars[idx];
        toggleFreezeBtn.innerText = isFrozen ? 'Unfreeze Pet' : 'Freeze Pet';

        let disabled = result.studyPetDisabled || false;
        toggleDisableBtn.innerText = disabled ? 'Enable Pet' : 'Disable Pet';
        avatarDisplay.style.opacity = disabled ? '0.3' : '1';
    });

    characterSelect.addEventListener('change', (e) => {
        const newIdx = parseInt(e.target.value, 10);
        chrome.storage.local.set({ studyPetCharacterIdx: newIdx });
        avatarDisplay.innerHTML = avatars[newIdx];
    });

    toggleFreezeBtn.addEventListener('click', () => {
        chrome.storage.local.get(['studyPetFrozen'], (result) => {
            let frozen = !(result.studyPetFrozen || false);
            chrome.storage.local.set({ studyPetFrozen: frozen });
            toggleFreezeBtn.innerText = frozen ? 'Unfreeze Pet' : 'Freeze Pet';
            // Note: We do NOT update the dashboard avatarDisplay here, so it stays animated.
        });
    });

    toggleDisableBtn.addEventListener('click', () => {
        chrome.storage.local.get(['studyPetDisabled'], (result) => {
            let disabled = !(result.studyPetDisabled || false);
            chrome.storage.local.set({ studyPetDisabled: disabled });
            toggleDisableBtn.innerText = disabled ? 'Enable Pet' : 'Disable Pet';
            avatarDisplay.style.opacity = disabled ? '0.3' : '1';
        });
    });

    const quotes = [
        "Knowledge is power!",
        "The expert in anything was once a beginner.",
        "Your future depends on what you do today.",
        "Learning never exhausts the mind.",
        "Keep hooting, keep learning!"
    ];

    const quote = quotes[Math.floor(Math.random() * quotes.length)];
    quoteElement.innerText = `"${quote}"`;
});
