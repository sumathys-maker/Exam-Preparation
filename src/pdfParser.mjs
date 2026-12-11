import { inflateSync } from 'node:zlib';

/**
 * Extracts readable text from uploaded syllabus or question paper files
 * (.txt, .md, .csv, .json, and text-based .pdf including FlateDecode streams).
 */
export function parseUploadedDocument(filename, buffer) {
  const lower = String(filename || '').toLowerCase();

  if (lower.endsWith('.pdf')) {
    return extractPdfText(buffer);
  }

  const text = buffer.toString('utf8').replace(/\r\n/g, '\n').trim();
  if (!text) {
    return { text: '', warning: 'The uploaded file appears to be empty.' };
  }
  return { text, warning: null };
}

function unescapePdfString(str) {
  return str
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, ' ')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

function extractTextOperators(content) {
  const chunks = [];

  // Match TJ arrays: [(Hello) -20 (World)] TJ
  const tjArrayRe = /\[(.*?)\]\s*TJ/gs;
  for (const match of content.matchAll(tjArrayRe)) {
    const inner = match[1];
    const parts = [];
    for (const strMatch of inner.matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g)) {
      parts.push(unescapePdfString(strMatch[1]));
    }
    if (parts.length) chunks.push(parts.join(''));
  }

  // Match single string Tj / ' operators: (Text here) Tj
  const tjSingleRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*(?:Tj|'|")/g;
  for (const match of content.matchAll(tjSingleRe)) {
    chunks.push(unescapePdfString(match[1]));
  }

  return chunks;
}

export function extractPdfText(buffer) {
  const latin1 = buffer.toString('latin1');
  const collected = [];

  // Scan stream ... endstream blocks
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  for (const match of latin1.matchAll(streamRe)) {
    const rawStream = match[1];
    const rawBytes = Buffer.from(rawStream, 'latin1');

    let decoded = null;
    try {
      decoded = inflateSync(rawBytes).toString('latin1');
    } catch {
      // Not FlateDecode compressed or partial stream; inspect raw text directly
      decoded = rawStream;
    }

    const lines = extractTextOperators(decoded);
    if (lines.length) {
      collected.push(lines.join(' '));
    }
  }

  // Fallback scan across entire PDF if streams yielded nothing
  if (!collected.length) {
    const fallbackLines = extractTextOperators(latin1);
    if (fallbackLines.length) collected.push(fallbackLines.join(' '));
  }

  const text = collected
    .join('\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (text.replace(/[^a-zA-Z0-9]/g, '').length < 25) {
    return {
      text: '',
      warning:
        'This PDF appears to be scanned (image-only) or uses custom font encoding. Please copy/paste the text or upload a text-selectable PDF/.txt/.csv file.',
    };
  }

  return { text, warning: null };
}
