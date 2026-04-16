chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(['studyPoints'], (result) => {
    if (result.studyPoints === undefined) {
      chrome.storage.local.set({ studyPoints: 0 });
    }
  });
});

/**
 * Scans any string for the last valid quiz JSON object.
 * Uses bracket + string tracking so content with special chars is handled correctly.
 */
function extractQuizJsonFromString(str) {
  const results = [];
  let i = 0;
  while (i < str.length) {
    const start = str.indexOf('{', i);
    if (start === -1) break;
    let depth = 0, j = start, inString = false;
    while (j < str.length) {
      const ch = str[j];
      if (inString) {
        if (ch === '\\') { j++; }
        else if (ch === '"') { inString = false; }
      } else {
        if (ch === '"') { inString = true; }
        else if (ch === '{') { depth++; }
        else if (ch === '}') {
          depth--;
          if (depth === 0) {
            try {
              const obj = JSON.parse(str.substring(start, j + 1));
              if (obj && obj.question && Array.isArray(obj.options) && obj.answer) {
                results.push(obj);
              }
            } catch (_) {}
            break;
          }
        }
      }
      j++;
    }
    i = start + 1;
  }
  return results.length > 0 ? results[results.length - 1] : null;
}

/**
 * Fetches a quiz question from Pollinations AI.
 * @param {string} promptTemplate - The full prompt text.
 * @param {string} model - Model slug (e.g. 'openai', 'mistral').
 */
async function fetchQuizFromAPI(promptTemplate, model) {
  const url = `https://text.pollinations.ai/${encodeURIComponent(promptTemplate)}?model=${model}&json=true`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`API status ${res.status}`);
  const raw = await res.text();

  let quizObj = null;

  // Try direct JSON parse
  try {
    const parsed = JSON.parse(raw.replace(/^```json\s*/i, '').replace(/\s*```$/i, '').trim());

    if (parsed && parsed.question && Array.isArray(parsed.options) && parsed.answer) {
      // Direct quiz object
      quizObj = parsed;
    } else if (parsed && typeof parsed === 'object') {
      // Envelope format (e.g. reasoning model: {role, reasoning_content, content})
      if (parsed.content && typeof parsed.content === 'string' && parsed.content.trim()) {
        quizObj = extractQuizJsonFromString(parsed.content)
               || JSON.parse(parsed.content.replace(/^```json\s*/i, '').replace(/\s*```$/i, '').trim());
      }
      // If content is null/missing, this is a reasoning model with null content — signal caller to retry
      if (!quizObj && (parsed.reasoning_content !== undefined)) {
        throw new Error('REASONING_MODEL');
      }
      // Search all string fields as last resort
      if (!quizObj) {
        for (const [, val] of Object.entries(parsed)) {
          if (typeof val !== 'string') continue;
          quizObj = extractQuizJsonFromString(val);
          if (quizObj) break;
        }
      }
    }
  } catch (e) {
    if (e.message === 'REASONING_MODEL') throw e; // propagate so caller can retry
    // Not clean JSON — fall through to raw scan
  }

  // Raw string scan as final fallback
  if (!quizObj) quizObj = extractQuizJsonFromString(raw);
  if (!quizObj) throw new Error('Could not parse quiz from API response.');
  return quizObj;
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "generate_quiz") {
    const handlePollinationsRequest = async () => {
      try {
        const promptTemplate = `You are a strict educational assistant that only responds in valid JSON format.
Create a conceptual multiple-choice quiz question based ONLY on this Wikipedia section titled "${request.title}".
Text excerpt: "${request.text}"

Rules:
- Generate exactly ONE question that tests comprehension of the text above.
- Provide exactly 4 answer choices. Each choice must be a complete, realistic phrase or sentence drawn from the content — NOT generic labels.
- Do NOT use labels like "Option A", "Option A)", "A.", "A)", or any letter/number prefix in any option or answer.
- The "answer" field must be the full text of the correct option, copied exactly from the "options" array.
- Output ONLY a raw JSON object. No markdown, no code fences, no extra text.

Example of the required format (with made-up topic content — your options must reflect the actual text above):
{
  "question": "What is the primary function of chlorophyll in plants?",
  "options": ["Absorbing sunlight for photosynthesis", "Transporting water from roots to leaves", "Storing excess glucose as starch", "Protecting leaves from UV radiation"],
  "answer": "Absorbing sunlight for photosynthesis"
}`;

        let quizObj = null;

        // Try primary model (openai), fall back to mistral if a reasoning model is returned
        try {
          quizObj = await fetchQuizFromAPI(promptTemplate, 'openai');
        } catch (e) {
          if (e.message === 'REASONING_MODEL') {
            // openai slot routed to a reasoning model — retry with mistral
            quizObj = await fetchQuizFromAPI(promptTemplate, 'mistral');
          } else {
            throw e;
          }
        }

        // Accept alternative field names
        const question = quizObj.question || quizObj.Question;
        const opts = Array.isArray(quizObj.options) ? quizObj.options
                   : Array.isArray(quizObj.choices) ? quizObj.choices : [];
        const ans = (quizObj.answer || quizObj.correct_answer || '').trim();

        if (!question || opts.length < 2 || !ans) {
          throw new Error(`Incomplete quiz structure from AI.`);
        }

        const matchedOption = opts.find(o => o.trim().toLowerCase() === ans.toLowerCase());
        if (!matchedOption) throw new Error('Answer not found among options.');

        sendResponse({ success: true, data: { question, options: opts, answer: matchedOption } });

      } catch (e) {
        console.warn('Study Pet: skipping section —', e.message);
        sendResponse({ error: e.message });
      }
    };

    handlePollinationsRequest();
    return true;
  }
});
