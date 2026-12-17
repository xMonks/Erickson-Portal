import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import type { MentoringGroup, MentoringPairRow } from '../components/MentoringSetupModal';
import { XMONKS_LOGO_DATA_URI } from './xmonksLogoData';
import { ERICKSON_LOGO_DATA_URI } from './ericksonLogoData';

export interface MentoringSessionSlot {
  sessionNumber: number;
  sessionLabel: string; // First, Second, ... Ninth
  date: string; // YYYY-MM-DD
  timeRange: string;
  kind: 'intro' | 'pairs' | 'demo';
  topicLabel?: string; // Introduction | Demo Session Discussion
}

export type WeekendCadence = 'sat_sun' | 'saturday' | 'sunday';

export interface MentoringScheduleSettings {
  mentorName?: string;
  coordinatorEmail?: string;
  weekendCadence?: WeekendCadence;
  submissionDeadlineDate?: string; // YYYY-MM-DD
  oralAssessmentDate?: string; // YYYY-MM-DD
  sessions?: MentoringSessionSlot[];
}

function parseYmdUtc(ymd?: string): Date | null {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd.trim())) return null;
  const [y, m, d] = ymd.trim().split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function toYmdUtc(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysYmd(ymd: string, days: number): string {
  const dt = parseYmdUtc(ymd);
  if (!dt) return ymd;
  dt.setUTCDate(dt.getUTCDate() + days);
  return toYmdUtc(dt);
}

export function getWeekdayName(ymd?: string): string {
  const dt = parseYmdUtc(ymd);
  if (!dt) return '';
  return new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' }).format(dt);
}

export function formatOrdinalDate(ymd?: string): string {
  const dt = parseYmdUtc(ymd);
  if (!dt) return 'TBD';
  const day = dt.getUTCDate();
  const suffix =
    day % 10 === 1 && day !== 11
      ? 'st'
      : day % 10 === 2 && day !== 12
      ? 'nd'
      : day % 10 === 3 && day !== 13
      ? 'rd'
      : 'th';
  const month = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(dt);
  const year = dt.getUTCFullYear();
  return `${day}${suffix} ${month} ${year}`;
}

function nextWeekdayOnOrAfter(ymd: string | undefined, targetDow: number): string {
  const base = parseYmdUtc(ymd) || new Date();
  const utc = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate()));
  const dow = utc.getUTCDay(); // 0=Sun..6=Sat
  const delta = (targetDow - dow + 7) % 7;
  utc.setUTCDate(utc.getUTCDate() + delta);
  return toYmdUtc(utc);
}

function getAnchorSaturday(mentoringStartYmd?: string, existingFirstDate?: string): string {
  if (mentoringStartYmd) {
    return nextWeekdayOnOrAfter(mentoringStartYmd, 6);
  }
  const dt = parseYmdUtc(existingFirstDate);
  if (dt) {
    const dow = dt.getUTCDay();
    if (dow === 0) return addDaysYmd(toYmdUtc(dt), -1); // Sunday -> same weekend's Saturday
    return nextWeekdayOnOrAfter(toYmdUtc(dt), 6);
  }
  return nextWeekdayOnOrAfter(undefined, 6);
}

export function computeSessionDatesForCadence(
  anchorSaturday: string,
  cadence: WeekendCadence,
  count: number = 9
): string[] {
  if (cadence === 'saturday') {
    return Array.from({ length: count }, (_, idx) => addDaysYmd(anchorSaturday, idx * 7));
  }
  if (cadence === 'sunday') {
    const firstSunday = addDaysYmd(anchorSaturday, 1);
    return Array.from({ length: count }, (_, idx) => addDaysYmd(firstSunday, idx * 7));
  }
  // 'sat_sun': Wk1 Sat (Intro), then Wk2..Wk5 Sat+Sun pairs (9 total)
  const w1Sat = anchorSaturday;
  const w2Sat = addDaysYmd(w1Sat, 7);
  const w2Sun = addDaysYmd(w2Sat, 1);
  const w3Sat = addDaysYmd(w2Sat, 7);
  const w3Sun = addDaysYmd(w3Sat, 1);
  const w4Sat = addDaysYmd(w3Sat, 7);
  const w4Sun = addDaysYmd(w4Sat, 1);
  const w5Sat = addDaysYmd(w4Sat, 7);
  const w5Sun = addDaysYmd(w5Sat, 1);
  const pattern = [w1Sat, w2Sat, w2Sun, w3Sat, w3Sun, w4Sat, w4Sun, w5Sat, w5Sun];
  if (count <= pattern.length) return pattern.slice(0, count);
  return pattern;
}

const SESSION_ORDINALS = [
  'First',
  'Second',
  'Third',
  'Fourth',
  'Fifth',
  'Sixth',
  'Seventh',
  'Eighth',
  'Ninth',
];

const DEFAULT_SESSION_TEMPLATES: Array<Omit<MentoringSessionSlot, 'date'>> = [
  { sessionNumber: 1, sessionLabel: SESSION_ORDINALS[0], timeRange: '09:30 AM to 11:00 AM', kind: 'intro', topicLabel: 'Introduction' },
  { sessionNumber: 2, sessionLabel: SESSION_ORDINALS[1], timeRange: '10:00 AM to 11:30 AM', kind: 'pairs' },
  { sessionNumber: 3, sessionLabel: SESSION_ORDINALS[2], timeRange: '10:00 AM to 11:30 AM', kind: 'pairs' },
  { sessionNumber: 4, sessionLabel: SESSION_ORDINALS[3], timeRange: '10:00 AM to 11:00 AM', kind: 'demo', topicLabel: 'Demo Session Discussion' },
  { sessionNumber: 5, sessionLabel: SESSION_ORDINALS[4], timeRange: '10:00 AM to 11:30 AM', kind: 'pairs' },
  { sessionNumber: 6, sessionLabel: SESSION_ORDINALS[5], timeRange: '10:00 AM to 11:30 AM', kind: 'pairs' },
  { sessionNumber: 7, sessionLabel: SESSION_ORDINALS[6], timeRange: '10:00 AM to 11:00 AM', kind: 'demo', topicLabel: 'Demo Session Discussion' },
  { sessionNumber: 8, sessionLabel: SESSION_ORDINALS[7], timeRange: '10:00 AM to 11:30 AM', kind: 'pairs' },
  { sessionNumber: 9, sessionLabel: SESSION_ORDINALS[8], timeRange: '10:00 AM to 11:00 AM', kind: 'pairs' },
];

export function buildDefaultScheduleSettings(
  mentoringStartYmd?: string,
  existing?: MentoringScheduleSettings
): MentoringScheduleSettings {
  const cadence: WeekendCadence = existing?.weekendCadence || 'sat_sun';
  const anchorSat = getAnchorSaturday(mentoringStartYmd, existing?.sessions?.[0]?.date);
  const dates = computeSessionDatesForCadence(anchorSat, cadence, 9);

  const defaultSessions: MentoringSessionSlot[] = DEFAULT_SESSION_TEMPLATES.map((tpl, idx) => ({
    ...tpl,
    date: dates[idx],
  }));

  const sessions = existing?.sessions?.length === 9 ? existing.sessions : defaultSessions;
  const lastSessionDate = sessions[sessions.length - 1]?.date || dates[dates.length - 1];
  const defaultSubmit = addDaysYmd(lastSessionDate, 6);
  const defaultOral = addDaysYmd(defaultSubmit, 7);

  return {
    mentorName: existing?.mentorName ?? '',
    coordinatorEmail: existing?.coordinatorEmail || 'savneet.kaur@xmonks.com',
    weekendCadence: cadence,
    submissionDeadlineDate: existing?.submissionDeadlineDate || defaultSubmit,
    oralAssessmentDate: existing?.oralAssessmentDate || defaultOral,
    sessions,
  };
}

export function applyWeekendCadenceToSchedule(
  schedule: MentoringScheduleSettings,
  cadence: WeekendCadence,
  mentoringStartYmd?: string
): MentoringScheduleSettings {
  const anchorSat = getAnchorSaturday(mentoringStartYmd, schedule.sessions?.[0]?.date);
  const currentSessions =
    schedule.sessions?.length === 9
      ? schedule.sessions
      : DEFAULT_SESSION_TEMPLATES.map((tpl) => ({ ...tpl, date: anchorSat }));
  const dates = computeSessionDatesForCadence(anchorSat, cadence, currentSessions.length);
  const nextSessions = currentSessions.map((sess, idx) => ({
    ...sess,
    date: dates[idx] || sess.date,
  }));
  const lastDate = nextSessions[nextSessions.length - 1]?.date || anchorSat;
  const nextSubmit = addDaysYmd(lastDate, 6);
  const nextOral = addDaysYmd(nextSubmit, 7);

  return {
    ...schedule,
    weekendCadence: cadence,
    sessions: nextSessions,
    submissionDeadlineDate: nextSubmit,
    oralAssessmentDate: nextOral,
  };
}

export function allocatePairsAcrossSessions(
  pairs: MentoringPairRow[],
  pairSessionCount: number = 6
): MentoringPairRow[][] {
  const buckets: MentoringPairRow[][] = Array.from({ length: pairSessionCount }, () => []);
  if (pairs.length === 0) return buckets;

  // Fill 2 pairs per session starting from the first observation slot, or distribute evenly if > 12 pairs
  if (pairs.length <= pairSessionCount * 2) {
    // Spread cleanly so every slot gets at least 1 if pairs >= 6, and top slots get 2
    if (pairs.length >= pairSessionCount) {
      const base = Math.floor(pairs.length / pairSessionCount);
      const rem = pairs.length % pairSessionCount;
      let cursor = 0;
      for (let i = 0; i < pairSessionCount; i++) {
        const count = base + (i < rem ? 1 : 0);
        buckets[i] = pairs.slice(cursor, cursor + count);
        cursor += count;
      }
      return buckets;
    }
    pairs.forEach((p, idx) => {
      buckets[idx].push(p);
    });
    return buckets;
  }

  const base = Math.floor(pairs.length / pairSessionCount);
  const rem = pairs.length % pairSessionCount;
  let cursor = 0;
  for (let i = 0; i < pairSessionCount; i++) {
    const count = base + (i < rem ? 1 : 0);
    buckets[i] = pairs.slice(cursor, cursor + count);
    cursor += count;
  }
  return buckets;
}

function drawStationeryPageChrome(doc: jsPDF) {
  const pageW = 210;
  const pageH = 297;

  // Top Header Dark Slate Band
  doc.setFillColor(16, 39, 54);
  doc.rect(0, 0, pageW, 29, 'F');

  // Subtle decorative gold corner circle top-left
  doc.setFillColor(153, 128, 56);
  doc.circle(16, 6, 17, 'F');
  // Re-clip overlay edge cleanly inside header
  doc.setFillColor(16, 39, 54);
  doc.rect(0, 29, pageW, 6, 'F');
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 29, pageW, 6, 'F');

  // Decorative blue lines top-left below banner
  doc.setDrawColor(115, 165, 200);
  doc.setLineWidth(0.35);
  for (let i = 0; i < 6; i++) {
    doc.line(0, 27 + i * 2.2, 22, 31 + i * 1.4);
  }

  // Title: "The Art & Science of Coaching"
  doc.setFont('times', 'bolditalic');
  doc.setFontSize(22);
  doc.setTextColor(218, 188, 92);
  doc.text('The Art & Science of Coaching', 20, 18);

  // Right Branding: Official Erickson Coaching International India PNG Logo (442x125, ratio 3.536)
  doc.addImage(ERICKSON_LOGO_DATA_URI, 'PNG', 138.1, 5.75, 61.88, 17.5, undefined, 'FAST');

  // Bottom Footer Band (matches Erickson/xMonks stationery footer)
  doc.setFillColor(242, 242, 242);
  doc.rect(0, pageH - 19, pageW, 19, 'F');

  // Subtle decorative pastel sky-blue circle bottom-right
  doc.setFillColor(169, 214, 229);
  doc.circle(pageW - 8, pageH - 0.5, 14.5, 'F');

  // Diagonal warm terracotta lines slanted top-right -> bottom-left (/)
  doc.setDrawColor(217, 130, 82);
  doc.setLineWidth(0.35);
  for (let i = 0; i < 8; i++) {
    const startX = 197 + i * 2.4;
    const startY = pageH - 22.5;
    const len = 16;
    const rawX1 = startX;
    const rawY1 = startY;
    const rawX2 = startX - len;
    const rawY2 = startY + len;
    // Clip to right page edge (x <= pageW)
    const x1 = Math.min(rawX1, pageW);
    const y1 = rawX1 > pageW ? rawY1 + (rawX1 - pageW) : rawY1;
    const x2 = Math.min(rawX2, pageW);
    const y2 = rawY2;
    if (y1 < pageH) {
      doc.line(x1, y1, x2, Math.min(y2, pageH));
    }
  }

  // Left xMonks Official Brand Logo (1024x307 aspect ratio 3.3355 -> 35mm x 10.5mm)
  doc.addImage(XMONKS_LOGO_DATA_URI, 'PNG', 11, pageH - 14.8, 35, 10.5, undefined, 'FAST');

  // Address & URLs centered between logo and corner graphic
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  doc.setTextColor(30, 41, 59);
  doc.text(
    '137- 1st Floor, DLF Star Tower, Sec 30, NH-8, Opposite 32 Milestone, Gurugram, India - 122001',
    118,
    pageH - 11.2,
    { align: 'center' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);
  doc.text('www.erickson.co.in  |  www.xmonks.com', 118, pageH - 6.0, { align: 'center' });
}

function renderGroupSchedulePage(
  doc: jsPDF,
  params: {
    batchName: string;
    group: MentoringGroup;
    totalGroups: number;
    schedule: MentoringScheduleSettings;
  }
) {
  const { batchName, group, totalGroups, schedule } = params;
  drawStationeryPageChrome(doc);

  const pageW = 210;
  const marginX = 14;
  const contentW = pageW - marginX * 2;

  const sessions = schedule.sessions || buildDefaultScheduleSettings().sessions!;
  const pairSlotsCount = sessions.filter((s) => s.kind === 'pairs').length;
  const pairBuckets = allocatePairsAcrossSessions(group.pairs, pairSlotsCount);

  const groupSuffix = totalGroups > 1 ? ` (${group.name})` : '';
  const mentorSuffix = schedule.mentorName?.trim() ? ` - ${schedule.mentorName.trim()}` : '';
  const bannerTitle = `Mentoring Schedule ${batchName}${groupSuffix}${mentorSuffix}`;

  // Build autoTable body rows with rowSpan / colSpan matching Batch 83 PDF
  const bodyRows: any[] = [];
  let pairBucketCursor = 0;

  sessions.forEach((sess) => {
    const formattedDate = formatOrdinalDate(sess.date);
    const weekday = getWeekdayName(sess.date);

    if (sess.kind !== 'pairs') {
      bodyRows.push([
        { content: String(sess.sessionNumber), styles: { halign: 'center', valign: 'middle' } },
        { content: sess.sessionLabel, styles: { halign: 'center', valign: 'middle' } },
        { content: formattedDate, styles: { halign: 'center', valign: 'middle' } },
        { content: weekday, styles: { halign: 'center', valign: 'middle' } },
        { content: sess.timeRange, styles: { halign: 'center', valign: 'middle' } },
        {
          content: sess.topicLabel || (sess.kind === 'intro' ? 'Introduction' : 'Demo Session Discussion'),
          colSpan: 2,
          styles: { halign: 'center', valign: 'middle', fontStyle: 'bold' },
        },
      ]);
      return;
    }

    const slotPairs = pairBuckets[pairBucketCursor] || [];
    pairBucketCursor += 1;

    if (slotPairs.length === 0) {
      bodyRows.push([
        { content: String(sess.sessionNumber), styles: { halign: 'center', valign: 'middle' } },
        { content: sess.sessionLabel, styles: { halign: 'center', valign: 'middle' } },
        { content: formattedDate, styles: { halign: 'center', valign: 'middle' } },
        { content: weekday, styles: { halign: 'center', valign: 'middle' } },
        { content: sess.timeRange, styles: { halign: 'center', valign: 'middle' } },
        { content: 'Open', styles: { halign: 'center', valign: 'middle', textColor: [100, 116, 139] } },
        { content: 'Open', styles: { halign: 'center', valign: 'middle', textColor: [100, 116, 139] } },
      ]);
      return;
    }

    slotPairs.forEach((pair, pIdx) => {
      if (pIdx === 0) {
        bodyRows.push([
          {
            content: String(sess.sessionNumber),
            rowSpan: slotPairs.length,
            styles: { halign: 'center', valign: 'middle' },
          },
          {
            content: sess.sessionLabel,
            rowSpan: slotPairs.length,
            styles: { halign: 'center', valign: 'middle' },
          },
          {
            content: formattedDate,
            rowSpan: slotPairs.length,
            styles: { halign: 'center', valign: 'middle' },
          },
          {
            content: weekday,
            rowSpan: slotPairs.length,
            styles: { halign: 'center', valign: 'middle' },
          },
          {
            content: sess.timeRange,
            rowSpan: slotPairs.length,
            styles: { halign: 'center', valign: 'middle' },
          },
          { content: pair.coachName, styles: { halign: 'center', valign: 'middle' } },
          { content: pair.coacheeName, styles: { halign: 'center', valign: 'middle' } },
        ]);
      } else {
        bodyRows.push([
          { content: pair.coachName, styles: { halign: 'center', valign: 'middle' } },
          { content: pair.coacheeName, styles: { halign: 'center', valign: 'middle' } },
        ]);
      }
    });
  });

  autoTable(doc, {
    startY: 39,
    margin: { left: marginX, right: marginX },
    tableWidth: contentW,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.6,
      cellPadding: { top: 1.6, bottom: 1.6, left: 2, right: 2 },
      lineColor: [15, 23, 42],
      lineWidth: 0.3,
      textColor: [15, 23, 42],
      halign: 'center',
      valign: 'middle',
      overflow: 'linebreak',
    },
    head: [
      [
        {
          content: bannerTitle,
          colSpan: 7,
          styles: {
            fillColor: [223, 121, 68],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 9.5,
            halign: 'center',
            cellPadding: { top: 2, bottom: 2, left: 3, right: 3 },
          },
        },
      ],
      [
        { content: 'S.No.', styles: { fillColor: [248, 250, 252], fontStyle: 'bold' } },
        { content: 'SESSION NO.', styles: { fillColor: [248, 250, 252], fontStyle: 'bold' } },
        { content: 'DATE', styles: { fillColor: [248, 250, 252], fontStyle: 'bold' } },
        { content: 'Day', styles: { fillColor: [248, 250, 252], fontStyle: 'bold' } },
        { content: 'TIME (IST)', styles: { fillColor: [248, 250, 252], fontStyle: 'bold' } },
        { content: 'COACH', styles: { fillColor: [248, 250, 252], fontStyle: 'bold' } },
        { content: 'COACHEE', styles: { fillColor: [248, 250, 252], fontStyle: 'bold' } },
      ],
    ],
    body: bodyRows,
    columnStyles: {
      0: { cellWidth: 12 },
      1: { cellWidth: 23 },
      2: { cellWidth: 26 },
      3: { cellWidth: 21 },
      4: { cellWidth: 34 },
      5: { cellWidth: 33 },
      6: { cellWidth: 33 },
    },
  });

  const tableEndY = (doc as any).lastAutoTable?.finalY || 152;
  let curY = Math.min(tableEndY + 7.5, 172);

  // Oral Assessment Heading & Subtext
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.2);
  doc.setTextColor(15, 23, 42);
  doc.text('Final Mentoring Session \u2013 Oral Assessment / Performance Evaluation', pageW / 2, curY, {
    align: 'center',
  });

  curY += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(30, 41, 59);
  doc.text(
    'The final session will be a one-on-one oral assessment with your mentor to evaluate your coaching proficiency.',
    pageW / 2,
    curY,
    { align: 'center' }
  );

  curY += 5.2;
  doc.text(
    'You are required to submit an audio recording (25\u201340 minutes) of a coaching session along with a full transcript.',
    pageW / 2,
    curY,
    { align: 'center' }
  );

  // Submission Guidelines Box
  curY += 6.5;
  const guideBoxH = 49;
  doc.setFillColor(232, 239, 244);
  doc.roundedRect(marginX, curY, contentW, guideBoxH, 2.5, 2.5, 'F');

  doc.setFillColor(223, 121, 68);
  doc.roundedRect(marginX, curY, contentW, 8.5, 2.5, 2.5, 'F');
  doc.rect(marginX, curY + 5, contentW, 3.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text('Submission Guidelines (ICF-Mandated)', pageW / 2, curY + 5.8, { align: 'center' });

  const col1X = marginX + 10;
  const col2X = marginX + contentW / 2 + 4;
  let itemY = curY + 15;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Audio Recording', col1X, itemY);
  doc.text('Transcript', col2X, itemY);

  const audioBullets = [
    'Duration: 25\u201340 minutes (ideally 30 minutes).',
    'Must be unedited, audible, and of good quality.',
    'Formats: MP3, WMA, MP4, M4A.',
    'Only one complete file will be accepted.',
    'A video recording is not required.',
  ];
  const transcriptBullets = [
    'Word-for-word (verbatim), unedited.',
    'Clearly identify Coach and Client.',
    'Present dialogue in separate lines.',
    'Include timestamps for each speaker change.',
    'Submit only in Word format (.doc / .docx).',
  ];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(30, 41, 59);
  for (let i = 0; i < audioBullets.length; i++) {
    const lineY = itemY + 6.2 + i * 5.8;
    doc.setTextColor(200, 100, 48);
    doc.text('\u00bb', col1X - 4, lineY);
    doc.text('\u00bb', col2X - 4, lineY);
    doc.setTextColor(30, 41, 59);
    doc.text(audioBullets[i], col1X + 1, lineY);
    doc.text(transcriptBullets[i], col2X + 1, lineY);
  }

  // Cream Callout Box
  curY += guideBoxH + 5.5;
  const creamBoxH = 35;
  doc.setFillColor(239, 230, 207);
  doc.roundedRect(marginX, curY, contentW, creamBoxH, 2.5, 2.5, 'F');

  const deadlineText = formatOrdinalDate(schedule.submissionDeadlineDate);
  const oralDateText = formatOrdinalDate(schedule.oralAssessmentDate);
  const coordEmail = (schedule.coordinatorEmail || 'savneet.kaur@xmonks.com').trim();

  doc.setFontSize(8.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Please submit your audio recording along with the transcript by ${deadlineText} for your oral assessment.`,
    pageW / 2,
    curY + 8,
    { align: 'center' }
  );

  doc.setFont('helvetica', 'bold');
  doc.text(`Send it via email to me at ${coordEmail}`, pageW / 2, curY + 13.2, { align: 'center' });

  doc.setDrawColor(102, 163, 189);
  doc.setLineWidth(0.35);
  doc.line(marginX + 18, curY + 17.5, pageW - marginX - 18, curY + 17.5);

  doc.setFont('helvetica', 'normal');
  doc.text(
    `On ${oralDateText}, the day of oral assessments, the mentor will call between 6:00 PM - 8:00 PM to share the results.`,
    pageW / 2,
    curY + 23.2,
    { align: 'center' }
  );
  doc.setFont('helvetica', 'bold');
  doc.text(
    'Your Erickson Certificate will be issued only upon successful completion of this session.',
    pageW / 2,
    curY + 28.5,
    { align: 'center' }
  );
}

export function exportMentoringSchedulePdf(params: {
  batchName: string;
  groups: MentoringGroup[];
  schedule: MentoringScheduleSettings;
  onlyGroupIndex?: number;
}) {
  const { batchName, groups, schedule, onlyGroupIndex } = params;
  const targetGroups =
    onlyGroupIndex !== undefined && groups[onlyGroupIndex] ? [groups[onlyGroupIndex]] : groups;
  if (targetGroups.length === 0) return;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  targetGroups.forEach((group, idx) => {
    if (idx > 0) doc.addPage();
    renderGroupSchedulePage(doc, {
      batchName,
      group,
      totalGroups: groups.length,
      schedule,
    });
  });

  const groupSlug =
    onlyGroupIndex !== undefined && groups.length > 1
      ? `_${groups[onlyGroupIndex].name.replace(/\s+/g, '_')}`
      : '';
  const safeBatch = batchName.replace(/\s+/g, '_');
  doc.save(`Mentoring_Schedule_${safeBatch}${groupSlug}.pdf`);
}
