import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeFirestoreTimestamp,
  normalizeIncidentDoc,
  parseSceneScanResponse,
  parseSosTranslation,
  parseTriageResponse,
} from './triageParser';

test('parseTriageResponse extracts urgency, numbered steps, and warnings cleanly', () => {
  const sample = `
URGENCY: Call 112 or 911 immediately if bleeding does not slow within 5 minutes.
SUMMARY: Apply steady direct pressure to slow blood loss.
STEPS:
1. **Expose the wound** and press a clean cloth firmly onto the bleeding site.
2. Maintain continuous firm pressure for at least 10 minutes without lifting.
3. Elevate the injured limb above heart level if no fracture is suspected.
WARNINGS:
- Do not remove soaked dressings; add fresh layers on top.
- Avoid applying unsterile materials directly to open tissue.
`;

  const parsed = parseTriageResponse(sample, 'Severe Bleeding', new Set(['step-2']));
  assert.equal(parsed.title, 'Severe Bleeding');
  assert.match(parsed.urgencyBanner, /Call 112 or 911/i);
  assert.equal(parsed.steps.length, 3);
  assert.equal(parsed.steps[0].text, 'Expose the wound and press a clean cloth firmly onto the bleeding site.');
  assert.equal(parsed.steps[1].completed, true);
  assert.equal(parsed.warnings.length, 2);
});

test('parseSosTranslation extracts translated phrase and phonetic pronunciation', () => {
  const sample = `
Translation: Necesito un médico de inmediato.
Pronunciation: neh-seh-SEE-toh oon MEH-dee-koh deh een-meh-dee-AH-toh
Note: Point to the injured area if unable to speak.
`;
  const parsed = parseSosTranslation(sample);
  assert.equal(parsed.translatedPhrase, 'Necesito un médico de inmediato.');
  assert.match(parsed.pronunciation, /neh-seh-SEE-toh/);
  assert.match(parsed.responderNote, /Point to the injured area/);
});

test('parseSceneScanResponse parses risk level, findings, and immediate actions', () => {
  const sample = `
RISK LEVEL: HIGH
HEADLINE: Standing water near exposed power strip poses severe electrocution risk.
KEY FINDINGS:
- Pooled water is within inches of an active multi-outlet strip.
- Insulation appears frayed near the plug neck.
IMMEDIATE ACTIONS:
1. Do not step into the standing water.
2. Shut off power at the main breaker panel if dry and safe to reach.
`;
  const parsed = parseSceneScanResponse(sample);
  assert.equal(parsed.riskLevel, 'HIGH');
  assert.equal(parsed.keyFindings.length, 2);
  assert.equal(parsed.immediateActions.length, 2);
});

test('normalizeFirestoreTimestamp and normalizeIncidentDoc handle Android and Web records safely', () => {
  const androidSecondsTs = { seconds: 1735689600 };
  assert.equal(normalizeFirestoreTimestamp(androidSecondsTs), 1735689600 * 1000);

  const webMillisTs = 1735689600123;
  assert.equal(normalizeFirestoreTimestamp(webMillisTs), 1735689600123);

  const androidDoc = normalizeIncidentDoc(
    'inc-android-1',
    {
      title: 'Earthquake Check',
      category: 'Seismic Safety',
      summary: 'Inspected hallway cracks.',
      severity: 'high',
      inferenceSource: 'ON_DEVICE',
      latencyMs: 412,
      timestamp: { seconds: 1735689600 },
    },
    false
  );
  assert.equal(androidDoc.platform, 'ANDROID');
  assert.equal(androidDoc.severity, 'HIGH');
  assert.equal(androidDoc.latencyMs, 412);
  assert.equal(androidDoc.createdAtMs, 1735689600000);

  const webDoc = normalizeIncidentDoc(
    'inc-web-1',
    {
      title: 'Burns & Scalds',
      category: 'Thermal Injury',
      summary: 'Cooled forearm burn with cool running water.',
      severity: 'HIGH',
      inferenceSource: 'IN_CLOUD',
      latencyMs: 895.6,
      platform: 'WEB',
      createdAt: { toMillis: () => 1735700000000 },
    },
    true
  );
  assert.equal(webDoc.platform, 'WEB');
  assert.equal(webDoc.latencyMs, 896);
  assert.equal(webDoc.hasPendingWrites, true);
});
