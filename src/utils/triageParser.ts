import type {
  IncidentRecord,
  ParsedSceneScanResult,
  ParsedTranslation,
  ParsedTriageResult,
  RiskLevel,
  TriageStep,
} from '../types/aegis';

/**
 * Clean markdown decoration from a single line of AI output.
 */
export function stripMarkdownDecorators(input: string): string {
  return input
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#+\s*/, '')
    .trim();
}

/**
 * Parse streamed or completed emergency triage guidance into structured checklist steps,
 * urgency notice, summary, and warnings without losing partial streamed output.
 */
export function parseTriageResponse(
  rawText: string,
  fallbackTitle = 'Emergency Triage Guidance',
  existingCompletedIds?: Set<string>
): ParsedTriageResult {
  const defaultUrgency =
    'Emergency: Dial 112 / 911 immediately for life-threatening conditions.';
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  let urgencyBanner = defaultUrgency;
  let summary = '';
  const steps: TriageStep[] = [];
  const warnings: string[] = [];
  let inWarningsSection = false;

  for (const rawLine of lines) {
    const clean = stripMarkdownDecorators(rawLine);
    if (!clean) continue;

    if (/^(urgent|urgency|call\s*112|call\s*911|emergency\s*alert)\s*:/i.test(clean)) {
      urgencyBanner = clean.replace(/^[^:]+:\s*/i, '').trim() || defaultUrgency;
      inWarningsSection = false;
      continue;
    }

    if (/^(summary|assessment|overview)\s*:/i.test(clean)) {
      summary = clean.replace(/^[^:]+:\s*/i, '').trim();
      inWarningsSection = false;
      continue;
    }

    if (/^(warning|warnings|do not|avoid|caution|red flags)\s*:?\s*$/i.test(clean)) {
      inWarningsSection = true;
      continue;
    }

    if (/^(steps|action steps|immediate actions|checklist|first[- ]aid steps)\s*:?\s*$/i.test(clean)) {
      inWarningsSection = false;
      continue;
    }

    if (/^(warning|do not|avoid|caution)\s*:/i.test(clean)) {
      const warnText = clean.replace(/^[^:]+:\s*/i, '').trim();
      if (warnText) warnings.push(warnText);
      continue;
    }

    const numberedMatch = rawLine.match(/^(?:\d+[.)]|Step\s+\d+[:.)]?)\s*(.+)$/i);
    const bulletMatch = rawLine.match(/^(?:[-*•]|\[[ xX]\])\s+(.+)$/);

    if (inWarningsSection && (bulletMatch || numberedMatch)) {
      const warnItem = stripMarkdownDecorators((bulletMatch?.[1] || numberedMatch?.[1] || '').trim());
      if (warnItem) warnings.push(warnItem);
      continue;
    }

    if (numberedMatch) {
      const stepText = stripMarkdownDecorators(numberedMatch[1]);
      if (stepText.length >= 3) {
        const id = `step-${steps.length + 1}`;
        steps.push({
          id,
          text: stepText,
          completed: existingCompletedIds?.has(id) ?? false,
        });
      }
      continue;
    }

    if (bulletMatch) {
      const itemText = stripMarkdownDecorators(bulletMatch[1]);
      if (itemText.length >= 3) {
        if (/^(do not|never|avoid)\b/i.test(itemText)) {
          warnings.push(itemText);
        } else {
          const id = `step-${steps.length + 1}`;
          steps.push({
            id,
            text: itemText,
            completed: existingCompletedIds?.has(id) ?? false,
          });
        }
      }
      continue;
    }

    if (!summary && steps.length === 0 && clean.length > 12) {
      summary = clean;
    }
  }

  // Fallback if model returned plain prose sentences without numbering
  if (steps.length === 0 && rawText.trim().length > 0) {
    const sentences = stripMarkdownDecorators(rawText)
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 8);

    sentences.slice(0, 6).forEach((sentence, index) => {
      const id = `step-${index + 1}`;
      steps.push({
        id,
        text: sentence,
        completed: existingCompletedIds?.has(id) ?? false,
      });
    });
  }

  return {
    title: fallbackTitle,
    urgencyBanner,
    summary:
      summary ||
      (steps.length > 0
        ? `Follow these ${steps.length} calm, prioritized steps while emergency assistance is coordinated.`
        : ''),
    steps,
    warnings,
    rawText,
  };
}

/**
 * Parse SOS Phrase translation output into translated text, pronunciation guide, and responder note.
 */
export function parseSosTranslation(rawText: string): ParsedTranslation {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => stripMarkdownDecorators(l))
    .filter(Boolean);

  let translatedPhrase = '';
  let pronunciation = '';
  let responderNote = '';

  for (const line of lines) {
    if (/^(translation|translated|phrase)\s*:/i.test(line)) {
      translatedPhrase = line.replace(/^[^:]+:\s*/i, '').trim();
    } else if (/^(pronunciation|phonetic|say it|how to say)\s*:/i.test(line)) {
      pronunciation = line.replace(/^[^:]+:\s*/i, '').trim();
    } else if (/^(note|context|tip|responder note)\s*:/i.test(line)) {
      responderNote = line.replace(/^[^:]+:\s*/i, '').trim();
    } else if (!translatedPhrase) {
      translatedPhrase = line;
    } else if (!pronunciation) {
      pronunciation = line;
    }
  }

  return {
    translatedPhrase: translatedPhrase || stripMarkdownDecorators(rawText).trim(),
    pronunciation: pronunciation || 'Show screen directly to nearby responders or locals.',
    responderNote,
    rawText,
  };
}

/**
 * Parse multimodal Scene Scan output into structured Risk Level, Findings, and Immediate Actions.
 */
export function parseSceneScanResponse(rawText: string): ParsedSceneScanResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let riskLevel: RiskLevel = 'UNKNOWN';
  let headline = '';
  const keyFindings: string[] = [];
  const immediateActions: string[] = [];
  let section: 'none' | 'findings' | 'actions' = 'none';

  for (const rawLine of lines) {
    const clean = stripMarkdownDecorators(rawLine);
    if (!clean) continue;

    if (/^risk\s*level\s*:/i.test(clean)) {
      const value = clean.replace(/^risk\s*level\s*:/i, '').trim().toUpperCase();
      if (value.includes('CRITICAL') || value.includes('SEVERE')) riskLevel = 'CRITICAL';
      else if (value.includes('HIGH')) riskLevel = 'HIGH';
      else if (value.includes('MODERATE') || value.includes('MEDIUM')) riskLevel = 'MODERATE';
      else if (value.includes('LOW') || value.includes('SAFE')) riskLevel = 'LOW';
      continue;
    }

    if (/^(headline|summary|assessment|subject)\s*:/i.test(clean)) {
      headline = clean.replace(/^[^:]+:\s*/i, '').trim();
      continue;
    }

    if (/^(key findings|findings|observations|visual analysis|label details)\s*:?\s*$/i.test(clean)) {
      section = 'findings';
      continue;
    }

    if (/^(immediate actions|actions|recommended actions|next steps|safety steps)\s*:?\s*$/i.test(clean)) {
      section = 'actions';
      continue;
    }

    const listMatch = rawLine.match(/^(?:\d+[.)]|[-*•])\s+(.+)$/);
    if (listMatch) {
      const item = stripMarkdownDecorators(listMatch[1]);
      if (section === 'actions') {
        immediateActions.push(item);
      } else {
        keyFindings.push(item);
      }
      continue;
    }

    if (!headline && clean.length > 8) {
      headline = clean;
    } else if (section === 'actions') {
      immediateActions.push(clean);
    } else if (section === 'findings') {
      keyFindings.push(clean);
    }
  }

  if (riskLevel === 'UNKNOWN') {
    const upper = rawText.toUpperCase();
    if (/\bCRITICAL\b|\bLIFE[- ]THREATENING\b/.test(upper)) riskLevel = 'CRITICAL';
    else if (/\bHIGH RISK\b|\bDANGER\b|\bHAZARDOUS\b/.test(upper)) riskLevel = 'HIGH';
    else if (/\bMODERATE\b|\bCAUTION\b/.test(upper)) riskLevel = 'MODERATE';
    else if (/\bLOW RISK\b|\bSAFE\b/.test(upper)) riskLevel = 'LOW';
  }

  return {
    riskLevel,
    headline: headline || 'Visual inspection complete.',
    keyFindings,
    immediateActions,
    rawText,
  };
}

/**
 * Safely convert mixed Android/Web Firestore timestamp representations
 * (Firestore Timestamp, {seconds}, epoch ms, epoch seconds, ISO string) to epoch milliseconds.
 */
export function normalizeFirestoreTimestamp(value: unknown, fallbackMs = Date.now()): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    // Handle Android seconds vs milliseconds cleanly
    return value < 1e12 ? value * 1000 : value;
  }

  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return parsed;
  }

  if (value && typeof value === 'object') {
    const maybeTs = value as { toMillis?: () => number; seconds?: number; _seconds?: number };
    if (typeof maybeTs.toMillis === 'function') {
      return maybeTs.toMillis();
    }
    if (typeof maybeTs.seconds === 'number') {
      return maybeTs.seconds * 1000;
    }
    if (typeof maybeTs._seconds === 'number') {
      return maybeTs._seconds * 1000;
    }
  }

  return fallbackMs;
}

/**
 * Normalize an incident document coming from either AegisPulse Android or AegisPulse Web
 * so shared Firestore records always render safely without crashing on field differences.
 */
export function normalizeIncidentDoc(
  id: string,
  data: Record<string, unknown>,
  hasPendingWrites: boolean
): IncidentRecord {
  const rawPlatform = String(data.platform ?? data.sourcePlatform ?? 'ANDROID').toUpperCase();
  const platform: 'ANDROID' | 'WEB' = rawPlatform === 'WEB' ? 'WEB' : 'ANDROID';

  const rawTime = data.createdAt ?? data.timestamp ?? data.updatedAt;
  const createdAtMs = normalizeFirestoreTimestamp(rawTime, Date.now());

  const latencyNum = Number(data.latencyMs ?? data.latency ?? 0);

  return {
    id,
    title: String(data.title ?? data.heading ?? 'Field Incident'),
    category: String(data.category ?? data.type ?? 'Triage'),
    summary: String(data.summary ?? data.notes ?? data.guidance ?? ''),
    severity: String(data.severity ?? data.riskLevel ?? 'MODERATE').toUpperCase(),
    inferenceSource: String(data.inferenceSource ?? data.engine ?? 'IN_CLOUD'),
    latencyMs: Number.isFinite(latencyNum) ? Math.max(0, Math.round(latencyNum)) : 0,
    platform,
    createdAtMs,
    hasPendingWrites,
  };
}
