/**
 * popup.js
 * Handles the dashboard display.
 */

document.addEventListener('DOMContentLoaded', async () => {
    const pointsElement = document.getElementById('exp-display');
    const quoteElement = document.getElementById('motivation-text');

    chrome.storage.local.get(['studyPoints'], (result) => {
        pointsElement.innerText = result.studyPoints || 0;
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
