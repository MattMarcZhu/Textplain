export default async function handler(req, res) {
  // Nur POST erlauben
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { text, mode, strength, explainWords, outputLang } = req.body;

    if (!text || typeof text !== 'string') {
      return res.status(400).json({ error: 'No text provided' });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: 'API key not configured' });
    }

    const langName = outputLang === 'en' ? 'English' : 'Deutsch';

    let strengthInstruction = '';
    if (strength === 'light') {
      strengthInstruction = outputLang === 'en'
        ? 'Make the text a bit easier to understand.'
        : 'Mache den Text etwas leichter verständlich.';
    } else if (strength === 'medium') {
      strengthInstruction = outputLang === 'en'
        ? 'Make the text clearly simpler and easier.'
        : 'Mache den Text deutlich einfacher und klarer.';
    } else {
      strengthInstruction = outputLang === 'en'
        ? 'Write in very simple language. Short sentences. Easy words.'
        : 'Schreibe in sehr einfacher Sprache (Leichte Sprache). Kurze Sätze.';
    }

    let modeInstruction = '';
    if (mode === 'summary') {
      modeInstruction = outputLang === 'en' ? 'Write a short summary.' : 'Schreibe eine kurze Zusammenfassung.';
    } else if (mode === 'bullets') {
      modeInstruction = outputLang === 'en' ? 'Turn the text into clear bullet points.' : 'Mache klare Stichpunkte.';
    } else {
      modeInstruction = outputLang === 'en'
        ? 'Simplify paragraph by paragraph. Use this format:\n\nOriginal:\n...\n\nSimplified:\n...'
        : 'Vereinfache absatzweise. Format:\n\nOriginal:\n...\n\nVereinfacht:\n...';
    }

    const explainPart = explainWords
      ? (outputLang === 'en' ? 'Explain difficult words briefly in brackets.' : 'Erkläre schwierige Wörter kurz in Klammern.')
      : '';

    const prompt = `You are an expert in plain language.
Respond only in ${langName}.
${modeInstruction}
${strengthInstruction}
${explainPart}

Rules:
- Only output the simplified text
- Write in continuous paragraphs (not one sentence per line)
- Use normal sentence flow within paragraphs
- Only start a new line for a new paragraph
- No introduction

Text:
${text}`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 4096 },
        }),
      }
    );

    if (!response.ok) {
      const err = await response.json();
      return res.status(500).json({ error: err.error?.message || 'Gemini API error' });
    }

    const data = await response.json();
    const result = data.candidates?.[0]?.content?.parts?.[0]?.text || 'No response';

    return res.status(200).json({ result });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
}
