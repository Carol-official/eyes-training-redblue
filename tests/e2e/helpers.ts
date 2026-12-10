import { expect, type Page } from '@playwright/test';

/** Shared setup for the end-to-end specs. */

export const ORIGIN = 'http://localhost:4173';

/** Local calendar day key, offset by whole days from today. */
export function dayKey(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** A calibration for a 96 PPI screen at 60 cm with the 7Δ base-in offset on the left eye. */
export function calibration(overrides: { balanceRatio?: number } = {}) {
  return {
    id: 'cal_e2e',
    name: 'E2E profile',
    createdAt: '2026-09-01T10:00:00.000Z',
    updatedAt: '2026-09-01T10:00:00.000Z',
    device: { ppi: 96, cardWidthPx: 323.5, dpr: 1, screenWidth: 1280, screenHeight: 720 },
    viewingDistanceCm: 60,
    channels: { left: { channel: 'red', gain: 1, gamma: 1 }, right: { channel: 'blue', gain: 1, gamma: 1 } },
    backgroundGray: 0,
    // Printed-card look: each eye sees its own colour as a bright field and its picture as a
    // hole in it. That is the app's default, so the pixel checks below model it.
    polarity: 'field' as const,
    monocular: { leftVisible: true, rightVisible: true },
    worthFourDot: { result: 'left-suppression', dotsSeen: 3, notes: '' },
    clinicalPrism: {
      amountDelta: 7,
      base: 'in',
      range: 'distance',
      measuredOn: '2026-08-01',
      fusionWithPrism: 'fused',
      notes: '',
    },
    offset: {
      left: { dx: -158.7, dy: 0, rotationDeg: 0 },
      right: { dx: 0, dy: 0, rotationDeg: 0 },
      seededFromClinical: true,
      splitMode: 'left',
    },
    contrastBalance: { dominantEye: 'right', balanceRatio: overrides.balanceRatio ?? 0.5, trials: 6 },
    postureNote: '',
  };
}

export const LEFT_EYE_OFFSET_PX = -158.7;

export function bundle(
  extra: {
    sessions?: unknown[];
    symptomChecks?: unknown[];
    settings?: Record<string, unknown>;
    balanceRatio?: number;
  } = {},
) {
  return {
    app: 'eyes-training',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    settings: {
      activeCalibrationId: 'cal_e2e',
      ergonomicsAcknowledgedAt: '2026-09-01T10:00:00.000Z',
      ...(extra.settings ?? {}),
    },
    calibrations: [calibration({ balanceRatio: extra.balanceRatio })],
    sessions: extra.sessions ?? [],
    symptomChecks: extra.symptomChecks ?? [],
    safetyEvents: [],
  };
}

/**
 * Six comfortable L1/L2 sessions (with post-session checks) over the last three days: enough
 * to unlock L3–L5 and video (L4 also needs clinician agreement in settings).
 */
export function unlockedHistory(): { sessions: unknown[]; symptomChecks: unknown[] } {
  const sessions = [];
  const checks = [];
  for (const [i, off] of [-3, -3, -2, -2, -1, -1].entries()) {
    const day = dayKey(off);
    const id = `s${i}`;
    const moduleId = i % 2 === 0 ? 'l1' : 'l2';
    sessions.push({
      id,
      moduleId,
      calibrationId: 'cal_e2e',
      rendererId: 'anaglyph-canvas2d',
      startedAt: `${day}T0${i}:00:00.000Z`,
      endedAt: `${day}T0${i}:04:00.000Z`,
      day,
      plannedMinutes: 4,
      actualMinutes: 4,
      intensityTier: 'low',
      intensityValue: moduleId === 'l1' ? 0.6 : 0,
      intensityMetric: moduleId === 'l1' ? 'dominantContrastRatio' : 'offsetRemovedPercent',
      gameDifficulty: 1,
      viewingDistanceCm: 60,
      postureNote: '',
      status: 'completed',
      preCheckId: null,
      postCheckId: `c${i}`,
      events: [],
      metrics:
        moduleId === 'l2' ? { alignments: 8, meanResidualDelta: 1.2 + i * 0.1 } : { timeInCageFraction: 0.7 },
      notes: '',
    });
    checks.push({
      id: `c${i}`,
      sessionId: id,
      phase: 'post',
      at: `${day}T0${i}:05:00.000Z`,
      diplopia: 0,
      headache: 0,
      nausea: 0,
      eyestrain: i === 3 ? 1 : 0,
      confusion: 0,
      notes: '',
    });
  }
  return { sessions, symptomChecks: checks };
}

export async function acceptDisclaimer(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('accept-disclaimer')).toBeDisabled();
  for (const id of ['ack-1', 'ack-2', 'ack-3', 'ack-4']) await page.getByTestId(id).check();
  await page.getByTestId('accept-disclaimer').click();
  await expect(page.getByRole('heading', { name: "Today's training" })).toBeVisible();
}

export async function importBundle(page: Page, data: unknown) {
  await page.goto('/#/settings');
  await page.getByLabel('Import JSON (merge)').setInputFiles({
    name: 'bundle.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await expect(page.getByText(/Imported/)).toBeVisible();
}

export type Probe = Record<string, { x: number; y: number; eye: 'left' | 'right' }>;

/**
 * Page coordinates of the running module's key objects, from the test hook that only
 * e2e builds include (see TrainingCanvas.tsx). Null until a training canvas is mounted.
 */
export async function probe(page: Page): Promise<Probe | null> {
  return page.evaluate(() => {
    const w = window as Window & { __bvProbe?: () => Probe };
    return w.__bvProbe ? w.__bvProbe() : null;
  });
}

/** Wait until the module reports an object with this name. Works with a real or fake clock. */
export async function probePoint(page: Page, name: string): Promise<{ x: number; y: number }> {
  let point: { x: number; y: number } | undefined;
  await expect
    .poll(async () => {
      point = (await probe(page))?.[name];
      return point !== undefined;
    })
    .toBe(true);
  return point!;
}

/**
 * Centroid (page px) of one eye's picture, as the field polarity draws it: the left eye's
 * field is red and the right eye's is blue, and a picture belonging to an eye is cut out of
 * its own field (a hole the wearer sees through that lens as a dark shape). So the left
 * eye's subject shows up as a red-channel hole, the right eye's as a blue-channel one.
 *
 * Returns null when that eye has nothing here — which is how the specs check that one eye's
 * picture never reaches the other eye's channel. Only the field polarity is modelled; the
 * e2e profile is pinned to it in `calibration()`.
 *
 * The reported point is the centre of the hole's bounding box, not its centroid: the shapes
 * used by the modules (star, diamond, hollow ring, open tray) are symmetric about their own
 * centre but carry unequal ink, and anti-aliased edges would drag a centroid off it.
 *
 * Pass `object` (a probe name) when the target moves: the object's position and the pixels
 * are then read in the same page tick, so a fast falling stimulus cannot drift in between.
 * The position that was actually used comes back as `at`.
 */
export async function eyeFigure(
  page: Page,
  at: { x: number; y: number },
  radius: number,
  eye: 'left' | 'right',
  object?: string,
): Promise<{ x: number; y: number; n: number; at: { x: number; y: number } } | null> {
  return page.evaluate(
    ({ at: given, radius, eye, object }) => {
      const probe = (window as Window & { __bvProbe?: () => Record<string, { x: number; y: number }> })
        .__bvProbe;
      const live = object && probe ? probe()[object as string] : undefined;
      const at = live ?? given;
      if (!at) return null;
      const c = document.querySelector<HTMLCanvasElement>('[data-testid=training-canvas]');
      const ctx = c?.getContext('2d');
      if (!c || !ctx) return null;
      const rect = c.getBoundingClientRect();
      const sx = c.width / rect.width;
      const sy = c.height / rect.height;
      const x0 = Math.max(0, Math.floor((at.x - rect.left - radius) * sx));
      const y0 = Math.max(0, Math.floor((at.y - rect.top - radius) * sy));
      const x1 = Math.min(c.width, Math.ceil((at.x - rect.left + radius) * sx));
      const y1 = Math.min(c.height, Math.ceil((at.y - rect.top + radius) * sy));
      if (x1 <= x0 || y1 <= y0) return null;
      const d = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
      const w = x1 - x0;
      // Red channel belongs to the left eye, blue to the right one; green is unused.
      const self = (i: number) => (eye === 'left' ? d[i]! : d[i + 2]!);
      // This eye's field level: the brightest its own channel gets in the box. A hole is
      // measured against it rather than against 255, so a dimmed eye still reads correctly.
      let level = 0;
      for (let i = 0; i < d.length; i += 4) if (self(i) > level) level = self(i);
      if (level < 100) return null;
      const hole = level * 0.75;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (self(i) <= hole) {
          const p = i / 4;
          const px = p % w;
          const py = Math.floor(p / w);
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
          n++;
        }
      }
      if (!n) return null;
      return {
        x: rect.left + (x0 + (minX + maxX + 1) / 2) / sx,
        y: rect.top + (y0 + (minY + maxY + 1) / 2) / sy,
        n,
        at,
      };
    },
    { at, radius, eye, object },
  );
}
