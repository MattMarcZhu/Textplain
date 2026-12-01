import { useState, useEffect } from 'react';

type Lang = 'de' | 'en';

function App() {
  const [screen, setScreen] = useState('home');
  const [inputType, setInputType] = useState<'text' | 'pdf' | null>(null);
  const [text, setText] = useState('');
  const [mode, setMode] = useState('summary');
  const [strength, setStrength] = useState('medium');
  const [explainWords, setExplainWords] = useState(false);
  const [uiLang, setUiLang] = useState<Lang>('de');
  const [outputLang, setOutputLang] = useState<Lang>('de');
  const [detectedLang, setDetectedLang] = useState('');
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setOutputLang(uiLang);
  }, [uiLang]);

  function detectLanguage(input: string): Lang {
    const sample = input.slice(0, 500).toLowerCase();
    const germanWords = ['und', 'der', 'die', 'das', 'ist', 'nicht', 'für', 'mit', 'auf', 'eine', 'werden', 'auch', 'sich'];
    const englishWords = ['the', 'and', 'is', 'not', 'for', 'with', 'on', 'a', 'to', 'of', 'in', 'that', 'this'];
    let deScore = 0;
    let enScore = 0;
    germanWords.forEach((w) => {
      if (sample.includes(` ${w} `) || sample.startsWith(w + ' ')) deScore++;
    });
    englishWords.forEach((w) => {
      if (sample.includes(` ${w} `) || sample.startsWith(w + ' ')) enScore++;
    });
    if (/[äöüß]/.test(sample)) deScore += 3;
    return deScore >= enScore ? 'de' : 'en';
  }

  function simplifyLocally(input: string, strength: string, outLang: Lang): string {
    let t = input;
    if (outLang === 'de') {
      const replacements: [RegExp, string][] = [
        [/\bWirtschaftsgut(er|es|en)?\b/gi, 'Gegenstand'],
        [/\bBetriebsvermögen\b/gi, 'Vermögen des Betriebs'],
        [/\bSteuerpflichtige[rn]?\b/gi, 'Person'],
        [/\bEntnahme[n]?\b/gi, 'Herausnahme'],
        [/\bEinlage[n]?\b/gi, 'Einzahlung'],
        [/\bhinsichtlich\b/gi, 'wegen'],
        [/\binsbesondere\b/gi, 'vor allem'],
        [/\bVeräußerung\b/gi, 'Verkauf'],
        [/\bBesteuerung\b/gi, 'Steuer'],
        [/\bBetriebsstätte\b/gi, 'Standort'],
        [/\bGewinnermittlung\b/gi, 'Berechnung des Gewinns'],
        [/\bWirtschaftsjahr\b/gi, 'Jahr'],
        [/\bUnterschiedsbetrag\b/gi, 'Unterschied'],
        [/\bvermehrt um\b/gi, 'plus'],
        [/\bvermindert um\b/gi, 'minus'],
      ];
      replacements.forEach(([regex, replacement]) => {
        t = t.replace(regex, replacement);
      });
    }
    if (strength === 'easy' || strength === 'medium') {
      t = t
        .replace(/,\s*die\s+/gi, '. Die ')
        .replace(/,\s*der\s+/gi, '. Der ')
        .replace(/,\s*das\s+/gi, '. Das ');
    }
    if (strength === 'easy') {
      const sentences = t.split(/(?<=[.!?])\s+/);
      t = sentences.slice(0, Math.min(6, sentences.length)).join(' ');
    }
    return t.trim();
  }

  useEffect(() => {
    if (screen === 'processing') {
      processText();
    }
  }, [screen]);

  async function processText() {
    setProgress(10);
    setError('');
    const detected = detectLanguage(text);
    setDetectedLang(detected);

    try {
      setProgress(30);

      const response = await fetch('/api/simplify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          mode,
          strength,
          explainWords,
          outputLang,
        }),
      });

      setProgress(70);

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || 'Server error');
      }

      const data = await response.json();
      setProgress(100);
      setResult(data.result || '');
      setScreen('result');
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Something went wrong');
      setResult(createDemoResult(text, mode, strength, outputLang));
      setScreen('result');
    }
  }

  function createDemoResult(original: string, mode: string, strength: string, outLang: Lang) {
    if (!original || original.startsWith('[PDF]')) {
      return outLang === 'de'
        ? 'Bitte füge einen Text per Copy & Paste ein.\n(PDF-Texterkennung kommt später.)'
        : 'Please paste text via Copy & Paste.';
    }

    const simplified = simplifyLocally(original, strength, outLang);
    const paragraphs = original
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    if (mode === 'summary') {
      return outLang === 'de'
        ? `Zusammenfassung:\n\n${simplified.slice(0, 500)}${simplified.length > 500 ? '...' : ''}`
        : `Summary:\n\n${simplified.slice(0, 500)}${simplified.length > 500 ? '...' : ''}`;
    }

    if (mode === 'bullets') {
      const points = paragraphs.slice(0, 5).map((p) => {
        const short = simplifyLocally(p, strength, outLang).slice(0, 110);
        return `• ${short}${p.length > 110 ? '...' : ''}`;
      });
      return (outLang === 'de' ? 'Stichpunkte:\n\n' : 'Bullet points:\n\n') + points.join('\n\n');
    }

    let out = '';
    paragraphs.slice(0, 4).forEach((p) => {
      const simp = simplifyLocally(p, strength, outLang);
      out += `Original:\n${p}\n\n`;
      out += `Vereinfacht:\n${simp}\n\n`;
      out += '────────────────────\n\n';
    });
    return out;
  }

  function downloadResult() {
  const textContent = (result || 'Kein Inhalt').replace(/\r\n/g, '\n');

  // Umlaute & Sonderzeichen für PDF (WinAnsi)
  function encodeWinAnsi(str: string): string {
    const map: Record<string, string> = {
      'Ä': '\\304', 'Ö': '\\326', 'Ü': '\\334',
      'ä': '\\344', 'ö': '\\366', 'ü': '\\374', 'ß': '\\337',
      '€': '\\200', '§': '\\247', '°': '\\260',
      '–': '-', '—': '-', '„': '"', '“': '"', '”': '"', '‚': "'", '‘': "'",
    };
    let out = '';
    for (const ch of str) {
      if (map[ch]) {
        out += map[ch];
      } else if (ch === '\\') {
        out += '\\\\';
      } else if (ch === '(') {
        out += '\\(';
      } else if (ch === ')') {
        out += '\\)';
      } else if (ch.charCodeAt(0) > 127) {
        out += '?';
      } else {
        out += ch;
      }
    }
    return out;
  }

  // Zeilen umbrechen
  function wrapLines(text: string, maxLen: number): string[] {
    const raw = text.split('\n');
    const lines: string[] = [];
    raw.forEach((line) => {
      if (line.length <= maxLen) {
        lines.push(line);
      } else {
        let rest = line;
        while (rest.length > maxLen) {
          let breakAt = rest.lastIndexOf(' ', maxLen);
          if (breakAt < maxLen * 0.5) breakAt = maxLen;
          lines.push(rest.slice(0, breakAt));
          rest = rest.slice(breakAt).trimStart();
        }
        if (rest) lines.push(rest);
      }
    });
    return lines;
  }

  const allLines = wrapLines(textContent, 88);
  const linesPerPage = 50;
  const pages: string[][] = [];
  for (let i = 0; i < allLines.length; i += linesPerPage) {
    pages.push(allLines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push(['']);

  const objects: string[] = [];
  const contentStreams: string[] = [];

  pages.forEach((pageLines, pageIndex) => {
    const pdfLines: string[] = [];
    pdfLines.push('BT');
    pdfLines.push('/F1 10 Tf');
    pdfLines.push('50 800 Td');
    pdfLines.push('13 TL');

    if (pageIndex === 0) {
      pdfLines.push(`(${encodeWinAnsi('TextPlain')}) Tj`);
      pdfLines.push('T*');
      pdfLines.push('T*');
    }

    pageLines.forEach((line) => {
      pdfLines.push(`(${encodeWinAnsi(line)}) Tj`);
      pdfLines.push('T*');
    });

    pdfLines.push('ET');
    contentStreams.push(pdfLines.join('\n'));
  });

  const pageStart = 3;
  const contentStart = pageStart + pages.length;
  const fontObj = contentStart + pages.length;

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  const kids = pages.map((_, i) => `${pageStart + i} 0 R`).join(' ');
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>\nendobj\n`);

  pages.forEach((_, i) => {
    objects.push(
      `${pageStart + i} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${contentStart + i} 0 R /Resources << /Font << /F1 ${fontObj} 0 R >> >> >>\nendobj\n`
    );
  });

  contentStreams.forEach((stream, i) => {
    objects.push(
      `${contentStart + i} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  });

  // Font mit WinAnsiEncoding → Umlaute funktionieren
  objects.push(
    `${fontObj} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`
  );

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  objects.forEach((obj) => {
    offsets.push(pdf.length);
    pdf += obj;
  });

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += offsets[i].toString().padStart(10, '0') + ' 00000 n \n';
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`;
  pdf += `startxref\n${xrefStart}\n%%EOF`;

  const blob = new Blob([pdf], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'TextPlain-Ergebnis.pdf';
  a.click();
  URL.revokeObjectURL(url);
}
      }
    });

    const linesPerPage = 52;
    const pages: string[][] = [];
    for (let i = 0; i < allLines.length; i += linesPerPage) {
      pages.push(allLines.slice(i, i + linesPerPage));
    }
    if (pages.length === 0) pages.push(['']);

    function escapePdf(str: string) {
      return str
        .replace(/\\/g, '\\\\')
        .replace(/\(/g, '\\(')
        .replace(/\)/g, '\\)')
        .replace(/[^\x20-\x7EäöüÄÖÜß]/g, ' ');
    }

    const objects: string[] = [];
    const contentStreams: string[] = [];

    pages.forEach((pageLines, pageIndex) => {
      const pdfLines: string[] = [];
      pdfLines.push('BT');
      pdfLines.push('/F1 10 Tf');
      pdfLines.push('50 800 Td');
      pdfLines.push('13 TL');
      if (pageIndex === 0) {
        pdfLines.push('(TextPlain) Tj');
        pdfLines.push('T*');
        pdfLines.push('T*');
      }
      pageLines.forEach((line) => {
        pdfLines.push(`(${escapePdf(line)}) Tj`);
        pdfLines.push('T*');
      });
      pdfLines.push('ET');
      contentStreams.push(pdfLines.join('\n'));
    });

    const pageStart = 3;
    const contentStart = pageStart + pages.length;
    const fontObj = contentStart + pages.length;

    objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    const kids = pages.map((_, i) => `${pageStart + i} 0 R`).join(' ');
    objects.push(`2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>\nendobj\n`);

    pages.forEach((_, i) => {
      objects.push(
        `${pageStart + i} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${contentStart + i} 0 R /Resources << /Font << /F1 ${fontObj} 0 R >> >> >>\nendobj\n`
      );
    });

    contentStreams.forEach((stream, i) => {
      objects.push(
        `${contentStart + i} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`
      );
    });

    objects.push(`${fontObj} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`);

    let pdf = '%PDF-1.4\n';
    const offsets: number[] = [0];
    objects.forEach((obj) => {
      offsets.push(pdf.length);
      pdf += obj;
    });

    const xrefStart = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n`;
    pdf += '0000000000 65535 f \n';
    for (let i = 1; i < offsets.length; i++) {
      pdf += offsets[i].toString().padStart(10, '0') + ' 00000 n \n';
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`;
    pdf += `startxref\n${xrefStart}\n%%EOF`;

    const blob = new Blob([pdf], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'TextPlain-Ergebnis.pdf';
    a.click();
    URL.revokeObjectURL(url);
  }

  function renderResult() {
    if (!result) return null;

    if (
      mode === 'paragraphs' &&
      (result.includes('Original:') || result.includes('Vereinfacht:') || result.includes('Simplified:'))
    ) {
      const parts = result.split(/(?=Original:)/i).filter((p) => p.trim());
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {parts.map((part, idx) => {
            const originalMatch = part.match(/Original:\s*([\s\S]*?)(?=Vereinfacht:|Simplified:|$)/i);
            const simplifiedMatch = part.match(/(?:Vereinfacht:|Simplified:)\s*([\s\S]*)/i);
            const original = originalMatch?.[1]?.trim() || '';
            const simplified = simplifiedMatch?.[1]?.trim() || '';
            if (!original && !simplified) return null;

            return (
              <div key={idx} style={styles.resultCard}>
                {original && (
                  <>
                    <div style={styles.originalLabel}>Original</div>
                    <div style={styles.originalText}>{original}</div>
                  </>
                )}
                {simplified && (
                  <>
                    <div style={styles.simplifiedLabel}>{uiLang === 'de' ? 'Vereinfacht' : 'Simplified'}</div>
                    <div style={styles.simplifiedText}>{simplified}</div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      );
    }

    return (
      <div style={styles.resultCard}>
        <pre style={styles.resultText}>{result}</pre>
      </div>
    );
  }

  const t = {
    de: {
      title: 'TextPlain',
      subtitle: 'Schwierige Texte einfach verstehen',
      start: 'Text vereinfachen',
      inputTitle: 'Text eingeben',
      inputSub: 'Wie möchtest du den Text einfügen?',
      paste: 'Text einfügen',
      pasteSub: 'Per Copy & Paste',
      pdf: 'PDF hochladen',
      pdfSub: 'Datei auswählen',
      back: '← Zurück',
      pasteTitle: 'Text einfügen',
      pasteSub2: 'Füge deinen Text hier ein',
      next: 'Weiter',
      settings: 'Einstellungen',
      modeTitle: 'Art der Vereinfachung',
      summary: 'Gesamte Zusammenfassung',
      paragraphs: 'Absatzweise (Original + Vereinfachung)',
      bullets: 'Stichpunkte',
      strengthTitle: 'Stärke der Vereinfachung',
      light: 'Leicht vereinfacht',
      medium: 'Deutlich vereinfacht',
      easy: 'Sehr einfach (Leichte Sprache)',
      explain: 'Schwierige Wörter erklären',
      outputLang: 'Ausgabe-Sprache',
      startProcess: 'Vereinfachen starten',
      processing: 'Wird verarbeitet...',
      result: 'Ergebnis',
      download: 'Als PDF speichern',
      restart: 'Neu starten',
    },
    en: {
      title: 'TextPlain',
      subtitle: 'Make difficult texts easy to understand',
      start: 'Simplify text',
      inputTitle: 'Enter text',
      inputSub: 'How would you like to add the text?',
      paste: 'Paste text',
      pasteSub: 'Copy & Paste',
      pdf: 'Upload PDF',
      pdfSub: 'Select file',
      back: '← Back',
      pasteTitle: 'Paste text',
      pasteSub2: 'Paste your text here',
      next: 'Next',
      settings: 'Settings',
      modeTitle: 'Type of simplification',
      summary: 'Full summary',
      paragraphs: 'Paragraph by paragraph',
      bullets: 'Bullet points',
      strengthTitle: 'Simplification strength',
      light: 'Slightly simplified',
      medium: 'Clearly simplified',
      easy: 'Very simple language',
      explain: 'Explain difficult words',
      outputLang: 'Output language',
      startProcess: 'Start simplification',
      processing: 'Processing...',
      result: 'Result',
      download: 'Save as PDF',
      restart: 'Start over',
    },
  }[uiLang];

  if (screen === 'home') {
    return (
      <div style={styles.page}>
        <div style={styles.langSwitcher}>
          <button
            onClick={() => setUiLang('de')}
            style={{ ...styles.flagBtn, ...(uiLang === 'de' ? styles.flagActive : {}) }}
          >
            🇩🇪
          </button>
          <button
            onClick={() => setUiLang('en')}
            style={{ ...styles.flagBtn, ...(uiLang === 'en' ? styles.flagActive : {}) }}
          >
            🇬🇧
          </button>
        </div>
        <div style={styles.hero}>
          <div style={styles.logoCircle}>TP</div>
          <h1 style={styles.heroTitle}>{t.title}</h1>
          <p style={styles.heroSub}>{t.subtitle}</p>
          <button style={styles.primaryBtn} onClick={() => setScreen('input')}>
            {t.start}
          </button>
        </div>
      </div>
    );
  }

  if (screen === 'input') {
    return (
      <div style={styles.page}>
        <h2 style={styles.pageTitle}>{t.inputTitle}</h2>
        <p style={styles.pageSub}>{t.inputSub}</p>
        <div style={styles.choiceGrid}>
          <button
            style={styles.choiceCard}
            onClick={() => {
              setInputType('text');
              setScreen('textInput');
            }}
          >
            <div style={styles.choiceIcon}>📋</div>
            <div style={styles.choiceTitle}>{t.paste}</div>
            <div style={styles.choiceSub}>{t.pasteSub}</div>
          </button>
          <button
            style={styles.choiceCard}
            onClick={() => {
              setInputType('pdf');
              setScreen('pdfInput');
            }}
          >
            <div style={styles.choiceIcon}>📄</div>
            <div style={styles.choiceTitle}>{t.pdf}</div>
            <div style={styles.choiceSub}>{t.pdfSub}</div>
          </button>
        </div>
        <button style={styles.backLink} onClick={() => setScreen('home')}>
          {t.back}
        </button>
      </div>
    );
  }

  if (screen === 'textInput') {
    return (
      <div style={{ ...styles.page, justifyContent: 'flex-start', paddingTop: 48 }}>
        <h2 style={styles.pageTitle}>{t.pasteTitle}</h2>
        <p style={styles.pageSub}>{t.pasteSub2}</p>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="..."
          style={styles.textarea}
        />
        <button
          style={{
            ...styles.primaryBtn,
            width: '100%',
            maxWidth: 520,
            marginTop: 20,
            opacity: text.trim() ? 1 : 0.5,
          }}
          disabled={!text.trim()}
          onClick={() => setScreen('settings')}
        >
          {t.next}
        </button>
        <button style={styles.backLink} onClick={() => setScreen('input')}>
          {t.back}
        </button>
      </div>
    );
  }

  if (screen === 'pdfInput') {
    return (
      <div style={styles.page}>
        <h2 style={styles.pageTitle}>{t.pdf}</h2>
        <p style={styles.pageSub}>{t.pdfSub}</p>
        <label style={styles.uploadBox}>
          <div style={{ fontSize: 32, marginBottom: 8 }}>📁</div>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>
            {uiLang === 'de' ? 'PDF auswählen' : 'Select PDF'}
          </div>
          <div style={{ fontSize: 13, color: '#64748b' }}>
            {uiLang === 'de' ? 'Klicken zum Auswählen' : 'Click to choose'}
          </div>
          <input
            type="file"
            accept=".pdf"
            style={{ display: 'none' }}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;

              try {
                // @ts-ignore
                const pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/+esm');
                pdfjs.GlobalWorkerOptions.workerSrc =
                  'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs';

                const arrayBuffer = await file.arrayBuffer();
                const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise;

                let fullText = '';
                for (let i = 1; i <= pdf.numPages; i++) {
                  const page = await pdf.getPage(i);
                  const content = await page.getTextContent();
                  const pageText = content.items.map((item: any) => item.str).join(' ');
                  fullText += pageText + '\n\n';
                }

                const extracted = fullText.trim();
                if (!extracted) {
                  alert(
                    uiLang === 'de'
                      ? 'In dieser PDF wurde kein Text gefunden (evtl. nur Bilder).'
                      : 'No text found in this PDF (maybe image-only).'
                  );
                  return;
                }

                setText(extracted);
                setScreen('settings');
              } catch (err) {
                console.error(err);
                alert(
                  uiLang === 'de'
                    ? 'PDF konnte nicht gelesen werden. Bitte versuche Copy & Paste.'
                    : 'Could not read PDF. Please try Copy & Paste.'
                );
              }
            }}
          />
        </label>
        <button style={styles.backLink} onClick={() => setScreen('input')}>
          {t.back}
        </button>
      </div>
    );
  }

  if (screen === 'settings') {
    return (
      <div style={{ ...styles.page, justifyContent: 'flex-start', paddingTop: 40 }}>
        <h2 style={styles.pageTitle}>{t.settings}</h2>

        <div style={styles.card}>
          <div style={styles.cardTitle}>{t.modeTitle}</div>
          {[
            { value: 'summary', label: t.summary },
            { value: 'paragraphs', label: t.paragraphs },
            { value: 'bullets', label: t.bullets },
          ].map((opt) => (
            <label key={opt.value} style={styles.radioRow}>
              <input type="radio" checked={mode === opt.value} onChange={() => setMode(opt.value)} />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>

        <div style={styles.card}>
          <div style={styles.cardTitle}>{t.strengthTitle}</div>
          {[
            { value: 'light', label: t.light },
            { value: 'medium', label: t.medium },
            { value: 'easy', label: t.easy },
          ].map((opt) => (
            <label key={opt.value} style={styles.radioRow}>
              <input
                type="radio"
                checked={strength === opt.value}
                onChange={() => setStrength(opt.value)}
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>

        <div style={styles.card}>
          <label style={styles.radioRow}>
            <input
              type="checkbox"
              checked={explainWords}
              onChange={(e) => setExplainWords(e.target.checked)}
            />
            <span>{t.explain}</span>
          </label>
        </div>

        <div style={styles.card}>
          <div style={styles.cardTitle}>{t.outputLang}</div>
          <label style={styles.radioRow}>
            <input type="radio" checked={outputLang === 'de'} onChange={() => setOutputLang('de')} />
            <span>🇩🇪 Deutsch</span>
          </label>
          <label style={styles.radioRow}>
            <input type="radio" checked={outputLang === 'en'} onChange={() => setOutputLang('en')} />
            <span>🇬🇧 English</span>
          </label>
        </div>

        <button
          style={{ ...styles.primaryBtn, width: '100%', maxWidth: 420, marginTop: 12 }}
          onClick={() => setScreen('processing')}
        >
          {t.startProcess}
        </button>
        <button
          style={styles.backLink}
          onClick={() => setScreen(inputType === 'text' ? 'textInput' : 'pdfInput')}
        >
          {t.back}
        </button>
      </div>
    );
  }

  if (screen === 'processing') {
    return (
      <div style={styles.page}>
        <h2 style={styles.pageTitle}>{t.processing}</h2>
        <div style={styles.progressTrack}>
          <div style={{ ...styles.progressFill, width: `${progress}%` }} />
        </div>
        <p style={{ marginTop: 12, color: '#64748b', fontWeight: 500 }}>{progress}%</p>
      </div>
    );
  }

  return (
    <div style={{ ...styles.page, justifyContent: 'flex-start', paddingTop: 40 }}>
      <h2 style={styles.pageTitle}>{t.result}</h2>
      {detectedLang && (
        <p style={{ color: '#64748b', marginBottom: 12, fontSize: 14 }}>
          {uiLang === 'de' ? 'Erkannte Sprache' : 'Detected language'}:{' '}
          {detectedLang === 'de' ? 'Deutsch' : 'English'}
        </p>
      )}
      {error && <p style={{ color: '#dc2626', marginBottom: 12 }}>{error}</p>}
      <div style={{ width: '100%', maxWidth: 640 }}>{renderResult()}</div>
      <div style={{ display: 'flex', gap: 12, marginTop: 28, flexWrap: 'wrap', justifyContent: 'center' }}>
        <button style={styles.primaryBtn} onClick={downloadResult}>
          {t.download}
        </button>
        <button
          style={styles.secondaryBtn}
          onClick={() => {
            setText('');
            setResult('');
            setError('');
            setScreen('home');
          }}
        >
          {t.restart}
        </button>
      </div>
    </div>
  );
}

const styles: any = {
  page: {
    minHeight: '100vh',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'linear-gradient(160deg, #f0f7ff 0%, #f8fafc 40%, #f1f5f9 100%)',
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    padding: '24px 16px',
    position: 'relative',
  },
  langSwitcher: { position: 'absolute', top: 20, right: 20, display: 'flex', gap: 8 },
  flagBtn: {
    background: 'white',
    border: '2px solid transparent',
    borderRadius: 10,
    padding: '6px 10px',
    fontSize: 22,
    cursor: 'pointer',
    boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
  },
  flagActive: { border: '2px solid #2563eb', boxShadow: '0 0 0 3px rgba(37,99,235,0.15)' },
  hero: { textAlign: 'center', maxWidth: 420 },
  logoCircle: {
    width: 72,
    height: 72,
    borderRadius: '50%',
    background: 'linear-gradient(135deg, #2563eb, #3b82f6)',
    color: 'white',
    fontSize: 24,
    fontWeight: 700,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    margin: '0 auto 20px',
    boxShadow: '0 8px 24px rgba(37,99,235,0.25)',
  },
  heroTitle: {
    fontSize: '2.6rem',
    fontWeight: 800,
    color: '#0f172a',
    margin: '0 0 10px',
    letterSpacing: '-0.03em',
  },
  heroSub: { fontSize: '1.15rem', color: '#64748b', marginBottom: 32, lineHeight: 1.5 },
  pageTitle: { fontSize: '1.75rem', fontWeight: 700, color: '#0f172a', margin: '0 0 6px' },
  pageSub: { fontSize: '1.05rem', color: '#64748b', marginBottom: 28, textAlign: 'center' },
  primaryBtn: {
    background: 'linear-gradient(135deg, #2563eb, #3b82f6)',
    color: 'white',
    border: 'none',
    padding: '15px 36px',
    fontSize: '1.05rem',
    borderRadius: 14,
    cursor: 'pointer',
    fontWeight: 600,
    boxShadow: '0 6px 20px rgba(37,99,235,0.3)',
  },
  secondaryBtn: {
    background: '#e2e8f0',
    color: '#334155',
    border: 'none',
    padding: '15px 28px',
    fontSize: '1.05rem',
    borderRadius: 14,
    cursor: 'pointer',
    fontWeight: 600,
  },
  choiceGrid: { display: 'flex', flexDirection: 'column', gap: 14, width: '100%', maxWidth: 400 },
  choiceCard: {
    background: 'white',
    border: '1px solid #e2e8f0',
    borderRadius: 18,
    padding: '22px 20px',
    cursor: 'pointer',
    textAlign: 'center',
    boxShadow: '0 4px 16px rgba(0,0,0,0.04)',
  },
  choiceIcon: { fontSize: 28, marginBottom: 10 },
  choiceTitle: { fontWeight: 700, fontSize: '1.05rem', color: '#0f172a', marginBottom: 4 },
  choiceSub: { fontSize: 13, color: '#94a3b8' },
  backLink: {
    marginTop: 28,
    background: 'none',
    border: 'none',
    color: '#64748b',
    cursor: 'pointer',
    fontSize: 15,
  },
  textarea: {
    width: '100%',
    maxWidth: 520,
    height: 230,
    padding: 18,
    fontSize: 15,
    borderRadius: 16,
    border: '1px solid #e2e8f0',
    background: 'white',
    resize: 'vertical',
    fontFamily: 'inherit',
    boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
    lineHeight: 1.5,
  },
  uploadBox: {
    width: '100%',
    maxWidth: 360,
    background: 'white',
    border: '2px dashed #cbd5e1',
    borderRadius: 18,
    padding: '40px 20px',
    textAlign: 'center',
    cursor: 'pointer',
    color: '#0f172a',
  },
  card: {
    width: '100%',
    maxWidth: 420,
    background: 'white',
    borderRadius: 16,
    padding: '18px 20px',
    marginBottom: 14,
    border: '1px solid #e2e8f0',
    boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
  },
  cardTitle: { fontSize: 14, fontWeight: 700, color: '#0f172a', marginBottom: 12 },
  radioRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
    cursor: 'pointer',
    fontSize: 14.5,
    color: '#334155',
  },
  progressTrack: {
    width: '100%',
    maxWidth: 300,
    height: 10,
    background: '#e2e8f0',
    borderRadius: 20,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    background: 'linear-gradient(90deg, #2563eb, #60a5fa)',
    transition: 'width 0.3s ease',
    borderRadius: 20,
  },
  resultCard: {
    background: 'white',
    borderRadius: 16,
    padding: 20,
    border: '1px solid #e2e8f0',
    boxShadow: '0 2px 12px rgba(0,0,0,0.04)',
  },
  originalLabel: {
    fontSize: 11,
    fontWeight: 700,
    color: '#94a3b8',
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    marginBottom: 6,
  },
  originalText: {
    fontSize: 14,
    color: '#64748b',
    lineHeight: 1.55,
    marginBottom: 16,
    whiteSpace: 'pre-wrap',
  },
  simplifiedLabel: {
    fontSize: 11,
    fontWeight: 700,
    color: '#2563eb',
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    marginBottom: 6,
  },
  simplifiedText: {
    fontSize: 15.5,
    color: '#0f172a',
    lineHeight: 1.6,
    whiteSpace: 'pre-wrap',
    fontWeight: 500,
  },
  resultText: {
    margin: 0,
    whiteSpace: 'pre-wrap',
    fontFamily: 'inherit',
    fontSize: 15,
    lineHeight: 1.6,
    color: '#0f172a',
  },
};

export default App;
