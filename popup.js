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

    chrome.storage.local.get(['studyPoints'], (result) => {
        pointsElement.innerText = result.studyPoints || 0;
    });

    const avatars = [
        '🦉', 
        '<img src="ichigo/ichigo.png" style="width:56px; height:56px; object-fit:contain;">'
    ];

    chrome.storage.local.get(['studyPetCharacterIdx', 'studyPetDisabled'], (result) => {
        let idx = result.studyPetCharacterIdx || 0;
        characterSelect.value = idx;
        avatarDisplay.innerHTML = avatars[idx];
        
        let disabled = result.studyPetDisabled || false;
        toggleDisableBtn.innerText = disabled ? 'Enable Pet' : 'Disable Pet';
        avatarDisplay.style.opacity = disabled ? '0.3' : '1';
    });

    characterSelect.addEventListener('change', (e) => {
        const newIdx = parseInt(e.target.value, 10);
        chrome.storage.local.set({ studyPetCharacterIdx: newIdx });
        avatarDisplay.innerHTML = avatars[newIdx];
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
