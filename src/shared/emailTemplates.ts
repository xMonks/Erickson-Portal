export interface ResourceEmailTemplate {
  id: string;
  name: string;
  subject: string;
  headerImage: string;
  headerLink?: string;
  content: string;
  category?: 'resource' | 'journey';
  isCustom?: boolean;
}

export interface EmailTemplateVariables {
  firstName?: string;
  fullName?: string;
  batchName?: string;
  batchStartDate?: string;
  batchEndDate?: string;
  mentoringStartDate?: string;
  zoomLink?: string;
  zoomMeetingId?: string;
  zoomPasscode?: string;
  mentoringZoomLink?: string;
  googleFormUrl?: string;
}

export const MENTORING_FORM_DEFAULT_URL = 'https://forms.gle/61KdXWTDTKJXCpHk9';
export const MENTORING_ZOOM_DEFAULT_URL = 'https://zoom.us/j/3191141277';

export const JOURNEY_ADVANCED_TEMPLATES: ResourceEmailTemplate[] = [
  {
    id: 'journey-mentoring-comm',
    name: 'Mentoring Journey Communication (Executive)',
    category: 'journey',
    subject: 'Welcome to Your Mentoring & Credential Development Journey — {{BATCH_NAME}}',
    headerImage: '',
    content: `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="x-apple-disable-message-reformatting" />
  <title>Mentoring Journey Communication</title>
  <style>
    html, body { margin: 0 !important; padding: 0 !important; width: 100% !important; background-color: #0b2535; font-family: 'Segoe UI', Arial, sans-serif; }
    table, td { mso-table-lspace: 0 !important; mso-table-rspace: 0 !important; border-collapse: collapse !important; }
    a { text-decoration: none; }
    @media screen and (max-width: 640px) {
      .container { width: 100% !important; max-width: 100% !important; }
      .pad-mobile { padding-left: 18px !important; padding-right: 18px !important; }
      .stack-col { display: block !important; width: 100% !important; padding-right: 0 !important; padding-bottom: 12px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#0b2535;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#0b2535;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" class="container" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background-color:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,0.35);">
          <!-- Hero Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#083b48 0%,#0f5c6e 55%,#1b4370 100%);padding:34px 36px;color:#ffffff;" class="pad-mobile">
              <table role="presentation" width="100%">
                <tr>
                  <td>
                    <span style="display:inline-block;background-color:rgba(245,158,11,0.18);border:1px solid #f59e0b;color:#fde68a;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;padding:5px 12px;border-radius:999px;">
                      Erickson Coaching India &bull; {{BATCH_NAME}}
                    </span>
                    <h1 style="margin:14px 0 8px;font-size:26px;line-height:1.25;font-weight:800;color:#ffffff;">
                      Mentoring &amp; Credential Development Journey
                    </h1>
                    <p style="margin:0;font-size:14px;line-height:1.5;color:#cbd5e1;">
                      Official onboarding, oral assessment requirements, mandatory check-in form &amp; live Zoom room credentials.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Highlight Strip -->
          <tr>
            <td style="background-color:#0a4655;padding:12px 36px;border-bottom:3px solid #f59e0b;" class="pad-mobile">
              <table role="presentation" width="100%">
                <tr>
                  <td style="font-size:12px;font-weight:700;color:#fde68a;letter-spacing:0.04em;text-transform:uppercase;">
                    Mentoring Start Window: {{MENTORING_START_DATE}}
                  </td>
                  <td align="right" style="font-size:12px;font-weight:600;color:#e2e8f0;">
                    10-Hour ICF Mentoring Pathway
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Greeting & Intro -->
          <tr>
            <td style="padding:30px 36px 18px;" class="pad-mobile">
              <p style="margin:0 0 14px;font-size:16px;font-weight:700;color:#0f172a;">Dear {{FIRST_NAME}},</p>
              <p style="margin:0 0 14px;font-size:14px;line-height:1.65;color:#334155;">
                I hope you are doing well. We are delighted to begin your <strong>Mentoring Journey</strong> for <strong>{{BATCH_NAME}}</strong>. Please find attached the schedule of your upcoming mentoring sessions—kindly review it carefully and block your calendar to ensure full availability.
              </p>
            </td>
          </tr>

          <!-- Urgent Action Required Card -->
          <tr>
            <td style="padding:0 36px 22px;" class="pad-mobile">
              <table role="presentation" width="100%" style="background-color:#fffbeb;border:1px solid #fcd34d;border-left:5px solid #d97706;border-radius:14px;">
                <tr>
                  <td style="padding:20px 22px;">
                    <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#b45309;margin-bottom:6px;">
                      Important &mdash; Action Required Before Mentoring Begins
                    </div>
                    <p style="margin:0 0 10px;font-size:13.5px;line-height:1.6;color:#78350f;">
                      Please review the attached <strong>Mentoring Journey &amp; Oral Assessment Requirements</strong> document carefully and submit the mandatory registration form <strong>at least 3 days before</strong> your mentoring start date:
                    </p>
                    <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:12px;">
                      <tr>
                        <td style="background-color:#0f172a;border-radius:10px;">
                          <a href="{{GOOGLE_FORM_URL}}" target="_blank" style="display:inline-block;padding:12px 22px;font-size:13px;font-weight:700;color:#ffffff;">
                            Complete Mandatory Check-in Form &rarr;
                          </a>
                        </td>
                      </tr>
                    </table>
                    <p style="margin:10px 0 0;font-size:11.5px;color:#92400e;">
                      Form Link: <a href="{{GOOGLE_FORM_URL}}" style="color:#b45309;text-decoration:underline;">{{GOOGLE_FORM_URL}}</a>
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- 3 Feature Pillars -->
          <tr>
            <td style="padding:0 36px 22px;" class="pad-mobile">
              <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.06em;color:#475569;margin-bottom:12px;">
                Key Program Reminders
              </div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td class="stack-col" width="32%" valign="top" style="padding-right:10px;">
                    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px;height:100%;">
                      <div style="font-size:12px;font-weight:800;color:#0a4655;margin-bottom:6px;">10 Hours Mentoring</div>
                      <p style="margin:0;font-size:12px;line-height:1.5;color:#475569;">Live coaching rounds, demo observation sessions &amp; individual performance evaluation.</p>
                    </div>
                  </td>
                  <td class="stack-col" width="32%" valign="top" style="padding-right:10px;">
                    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px;height:100%;">
                      <div style="font-size:12px;font-weight:800;color:#0a4655;margin-bottom:6px;">Mandatory Attendance</div>
                      <p style="margin:0;font-size:12px;line-height:1.5;color:#475569;">Full participation across your assigned schedule is required for credential eligibility.</p>
                    </div>
                  </td>
                  <td class="stack-col" width="36%" valign="top">
                    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px;height:100%;">
                      <div style="font-size:12px;font-weight:800;color:#0a4655;margin-bottom:6px;">Oral Assessment Prep</div>
                      <p style="margin:0;font-size:12px;line-height:1.5;color:#475569;">Submit a 25&ndash;40 min unedited audio recording + verbatim transcript 7 days prior.</p>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Handy Documents Checklist -->
          <tr>
            <td style="padding:0 36px 22px;" class="pad-mobile">
              <div style="background:#f1f5f9;border-radius:12px;padding:16px 20px;">
                <div style="font-size:12px;font-weight:800;color:#0f172a;margin-bottom:8px;">Keep Ready for Your ACC Credentialing Journey</div>
                <p style="margin:0;font-size:13px;line-height:1.6;color:#334155;">
                  &bull; <strong>Coaching Log Sheet</strong> &nbsp;&nbsp;|&nbsp;&nbsp;
                  &bull; <strong>ICF Core Competencies</strong> &nbsp;&nbsp;|&nbsp;&nbsp;
                  &bull; <strong>ICF Code of Ethics</strong>
                </p>
                <p style="margin:8px 0 0;font-size:12px;color:#64748b;">
                  The official Erickson certificate will be issued upon successful completion of your oral assessment. Calendar invites for all sessions will follow shortly.
                </p>
              </div>
            </td>
          </tr>

          <!-- Zoom Room Credentials Card -->
          <tr>
            <td style="padding:0 36px 28px;" class="pad-mobile">
              <table role="presentation" width="100%" style="background:linear-gradient(135deg,#0f172a 0%,#1e293b 100%);border-radius:14px;color:#ffffff;">
                <tr>
                  <td style="padding:20px 24px;">
                    <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#93c5fd;margin-bottom:6px;">
                      Mentoring Session Joining Details (Zoom)
                    </div>
                    <table role="presentation" width="100%">
                      <tr>
                        <td style="font-size:15px;font-weight:700;color:#ffffff;padding-top:4px;">
                          Meeting ID: <span style="color:#fde68a;font-family:monospace;font-size:16px;">319 114 1277</span>
                        </td>
                        <td align="right" style="font-size:15px;font-weight:700;color:#ffffff;padding-top:4px;">
                          Passcode: <span style="color:#fde68a;font-family:monospace;font-size:16px;">9HW1GW</span>
                        </td>
                      </tr>
                    </table>
                    <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:16px;">
                      <tr>
                        <td style="background-color:#2563eb;border-radius:10px;">
                          <a href="{{MENTORING_ZOOM_LINK}}" target="_blank" style="display:inline-block;padding:12px 22px;font-size:13.5px;font-weight:700;color:#ffffff;text-decoration:none;">
                            Join Mentoring Zoom Session &rarr;
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer Signature -->
          <tr>
            <td style="padding:20px 36px 28px;border-top:1px solid #e2e8f0;background-color:#f8fafc;" class="pad-mobile">
              <p style="margin:0 0 8px;font-size:13.5px;color:#334155;">We wish you a deeply meaningful and enriching mentoring journey. <strong>Happy Coaching!</strong></p>
              <p style="margin:12px 0 2px;font-size:14px;font-weight:800;color:#0f172a;">Savneet Kaur</p>
              <p style="margin:0;font-size:12.5px;color:#64748b;">
                +91 8879776996 &bull; <a href="mailto:savneet.kaur@xmonks.com" style="color:#2563eb;">savneet.kaur@xmonks.com</a> &bull; Erickson Coaching India
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
  },
  {
    id: 'journey-batch-welcome',
    name: 'Pre-Engagement Cohort Welcome Kit (TASC)',
    category: 'journey',
    subject: 'Welcome to {{BATCH_NAME}}: The Art & Science of Coaching (TASC Essentials)',
    headerImage: '',
    content: `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Cohort Welcome Kit</title>
  <style>
    html, body { margin: 0 !important; padding: 0 !important; width: 100% !important; background-color: #0b2535; font-family: 'Segoe UI', Arial, sans-serif; }
    a { text-decoration: none; }
    @media screen and (max-width: 640px) {
      .container { width: 100% !important; }
      .pad-mobile { padding-left: 18px !important; padding-right: 18px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#0b2535;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#0b2535;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" class="container" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background-color:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,0.35);">
          <tr>
            <td style="background:linear-gradient(135deg,#0a4655 0%,#1d4ed8 100%);padding:34px 36px;color:#ffffff;" class="pad-mobile">
              <span style="display:inline-block;background-color:rgba(255,255,255,0.16);color:#e0f2fe;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;padding:5px 12px;border-radius:999px;">
                {{BATCH_NAME}} &bull; Onboarding &amp; Classroom Access
              </span>
              <h1 style="margin:14px 0 8px;font-size:26px;line-height:1.25;font-weight:800;color:#ffffff;">
                Welcome to The Art &amp; Science of Coaching
              </h1>
              <p style="margin:0;font-size:14px;color:#dbeafe;">
                Erickson Coaching International &mdash; India Cohort &bull; Starts {{BATCH_START_DATE}}
              </p>
            </td>
          </tr>

          <tr>
            <td style="padding:28px 36px 16px;" class="pad-mobile">
              <p style="margin:0 0 12px;font-size:16px;font-weight:700;color:#0f172a;">Hi {{FIRST_NAME}},</p>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#334155;">
                We are thrilled to welcome you to <strong>{{BATCH_NAME}}</strong>! Over the coming weeks, you will experience ICF-accredited solution-focused coaching frameworks, live peer practice, and mentor guidance.
              </p>

              <table role="presentation" width="100%" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;margin-bottom:18px;">
                <tr>
                  <td style="padding:18px 20px;">
                    <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#0a4655;margin-bottom:10px;">
                      Cohort Schedule &amp; Pre-Launch Checklist
                    </div>
                    <p style="margin:0 0 6px;font-size:13.5px;color:#1e293b;"><strong>Start Date:</strong> {{BATCH_START_DATE}} &nbsp;|&nbsp; <strong>End Date:</strong> {{BATCH_END_DATE}}</p>
                    <p style="margin:0 0 6px;font-size:13.5px;color:#1e293b;"><strong>Timings:</strong> Thursday &ndash; Sunday, 6:00 PM &ndash; 9:30 PM IST</p>
                    <p style="margin:10px 0 0;font-size:12.5px;color:#475569;line-height:1.55;">
                      &bull; Accept your 16 Google Calendar session invites<br/>
                      &bull; Review Pre-Reads: ICF Code of Ethics &amp; ICF Core Competencies<br/>
                      &bull; Join the official Cohort WhatsApp Group for daily session reminders
                    </p>
                  </td>
                </tr>
              </table>

              <table role="presentation" width="100%" style="background:linear-gradient(135deg,#0f172a 0%,#1e293b 100%);border-radius:14px;color:#ffffff;">
                <tr>
                  <td style="padding:20px 22px;">
                    <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#93c5fd;margin-bottom:6px;">
                      Live Virtual Classroom (Zoom)
                    </div>
                    <p style="margin:0 0 12px;font-size:14px;color:#f8fafc;">
                      Meeting ID: <strong style="color:#fde68a;font-family:monospace;">{{ZOOM_MEETING_ID}}</strong> &nbsp;&nbsp;|&nbsp;&nbsp; Passcode: <strong style="color:#fde68a;font-family:monospace;">{{ZOOM_PASSCODE}}</strong>
                    </p>
                    <a href="{{ZOOM_LINK}}" target="_blank" style="display:inline-block;background-color:#2563eb;color:#ffffff;font-size:13px;font-weight:700;padding:11px 22px;border-radius:10px;">
                      Join Zoom Classroom &rarr;
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:20px 36px 26px;border-top:1px solid #e2e8f0;background:#f8fafc;" class="pad-mobile">
              <p style="margin:0;font-size:13px;color:#334155;">See you in session! For any schedule assistance, reach out to the Erickson India Operations team.</p>
              <p style="margin:8px 0 0;font-size:13px;font-weight:800;color:#0f172a;">Erickson Coaching India Team</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
  },
  {
    id: 'journey-thank-you-wrapup',
    name: 'Post-Training Thank-You & Next Steps',
    category: 'journey',
    subject: 'Thank You & Your Road Ahead — {{BATCH_NAME}} (Erickson Coaching India)',
    headerImage: '',
    content: `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Thank You & Next Steps</title>
</head>
<body style="margin:0;padding:0;background-color:#0b2535;font-family:'Segoe UI',Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#0b2535;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background-color:#ffffff;border-radius:18px;overflow:hidden;">
          <tr>
            <td style="background:linear-gradient(135deg,#065f46 0%,#0a4655 100%);padding:34px 36px;color:#ffffff;">
              <span style="display:inline-block;background-color:rgba(255,255,255,0.16);color:#d1fae5;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;padding:5px 12px;border-radius:999px;">
                {{BATCH_NAME}} &bull; Post-Training Milestone
              </span>
              <h1 style="margin:14px 0 6px;font-size:26px;font-weight:800;">Congratulations &amp; Thank You, {{FIRST_NAME}}!</h1>
              <p style="margin:0;font-size:14px;color:#d1fae5;">You have completed your live TASC Essentials training modules.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 36px;">
              <p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#334155;">
                Thank you for bringing depth, curiosity, and authenticity to every coaching conversation during <strong>{{BATCH_NAME}}</strong>. Here is what comes next on your journey:
              </p>
              <div style="background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #059669;border-radius:12px;padding:16px 20px;margin-bottom:16px;">
                <p style="margin:0 0 8px;font-size:13.5px;color:#0f172a;"><strong>Day 27&ndash;30:</strong> Participant materials &amp; Metaphor Diaries distribution.</p>
                <p style="margin:0 0 8px;font-size:13.5px;color:#0f172a;"><strong>Day 30 ({{MENTORING_START_DATE}}):</strong> Mentoring Journey Welcome Communication &amp; cohort confirmation.</p>
                <p style="margin:0;font-size:13.5px;color:#0f172a;"><strong>Day 46&ndash;95:</strong> 10 hours of mentoring, coaching practice &amp; ACC credential preparation.</p>
              </div>
              <p style="margin:0;font-size:13.5px;color:#475569;">We look forward to welcoming you back for your Mentoring Journey shortly!</p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 36px 26px;background:#f8fafc;border-top:1px solid #e2e8f0;">
              <p style="margin:0;font-size:13px;font-weight:800;color:#0f172a;">Erickson Coaching India</p>
              <p style="margin:4px 0 0;font-size:12px;color:#64748b;">Transforming lives through coaching excellence</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
  },
  {
    id: 'journey-mentoring-feedback',
    name: 'Mentoring Feedback & Certification Closure',
    category: 'journey',
    subject: 'Final Step: Share Your Mentoring Feedback — {{BATCH_NAME}}',
    headerImage: '',
    content: `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Mentoring Feedback</title>
</head>
<body style="margin:0;padding:0;background-color:#0b2535;font-family:'Segoe UI',Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#0b2535;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background-color:#ffffff;border-radius:18px;overflow:hidden;">
          <tr>
            <td style="background:linear-gradient(135deg,#312e81 0%,#1d4ed8 100%);padding:34px 36px;color:#ffffff;">
              <span style="display:inline-block;background-color:rgba(255,255,255,0.16);color:#e0e7ff;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;padding:5px 12px;border-radius:999px;">
                {{BATCH_NAME}} &bull; Credential &amp; Program Closure
              </span>
              <h1 style="margin:14px 0 6px;font-size:25px;font-weight:800;">Thank You for Completing Your Mentoring Sessions</h1>
              <p style="margin:0;font-size:14px;color:#c7d2fe;">Next milestones: Feedback, CKA Study Material, Certificate &amp; ACC Clinic.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 36px;">
              <p style="margin:0 0 14px;font-size:15px;font-weight:700;color:#0f172a;">Dear {{FIRST_NAME}},</p>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#334155;">
                Congratulations on reaching the final milestone of your <strong>{{BATCH_NAME}}</strong> mentoring journey! As we prepare your TASC Completion Certificate and CKA / ACC Application support clinics, we would deeply value your candid feedback on your mentoring experience.
              </p>
              <div style="background:#eef2ff;border:1px solid #c7d2fe;border-radius:12px;padding:16px 20px;margin-bottom:18px;">
                <p style="margin:0 0 6px;font-size:13px;font-weight:800;color:#312e81;">Upcoming Credential Support Milestones</p>
                <p style="margin:0;font-size:13px;line-height:1.6;color:#3730a3;">
                  &bull; <strong>CKA Study Material</strong> shared at end of mentoring (Day 95)<br/>
                  &bull; <strong>Erickson TASC Certificate Release</strong> within 30 days (Day 120)<br/>
                  &bull; <strong>ACC Application Guidance &amp; Support Clinic</strong> (Day 120+)
                </p>
              </div>
              <p style="margin:0;font-size:13.5px;color:#475569;">Please reply with your mentoring reflections or complete the cohort feedback survey shared with your group.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 36px 26px;background:#f8fafc;border-top:1px solid #e2e8f0;">
              <p style="margin:0;font-size:13.5px;font-weight:800;color:#0f172a;">Savneet Kaur &amp; Erickson Coaching India Team</p>
              <p style="margin:4px 0 0;font-size:12px;color:#64748b;">savneet.kaur@xmonks.com &bull; +91 8879776996</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
  },
  {
    id: 'journey-acc-congratulations',
    name: 'ACC Completion & Congratulations',
    category: 'journey',
    subject: 'Congratulations on Your ICF ACC Credential! — {{BATCH_NAME}}',
    headerImage: '',
    content: `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ACC Completion & Congratulations</title>
</head>
<body style="margin:0;padding:0;background-color:#0b2535;font-family:'Segoe UI',Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#0b2535;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background-color:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,0.35);">
          <tr>
            <td style="background:linear-gradient(135deg,#0f172a 0%,#1e3a8a 60%,#b45309 100%);padding:36px;color:#ffffff;">
              <span style="display:inline-block;background-color:rgba(251,191,36,0.2);border:1px solid #fbbf24;color:#fde68a;font-size:11px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;padding:5px 12px;border-radius:999px;">
                {{BATCH_NAME}} &bull; ICF ACC Credential Milestone
              </span>
              <h1 style="margin:14px 0 8px;font-size:27px;line-height:1.25;font-weight:800;color:#ffffff;">
                Heartfelt Congratulations, Coach {{FIRST_NAME}}!
              </h1>
              <p style="margin:0;font-size:14px;color:#e2e8f0;">
                Celebrating your official completion of the ACC credentialing journey with Erickson Coaching India.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 36px;">
              <p style="margin:0 0 14px;font-size:15px;font-weight:700;color:#0f172a;">Dear {{FIRST_NAME}},</p>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#334155;">
                This is a proud milestone for all of us at <strong>Erickson Coaching International India</strong>! From Day 1 of <strong>{{BATCH_NAME}}</strong> through your coaching hours, mentoring rounds, CKA preparation, and ICF ACC submission, your dedication to solution-focused coaching mastery truly shines.
              </p>
              <div style="background:#fffbeb;border:1px solid #fde68a;border-left:5px solid #d97706;border-radius:12px;padding:18px 20px;margin-bottom:18px;">
                <p style="margin:0 0 6px;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.06em;color:#b45309;">
                  What Comes Next on Your Coaching Path
                </p>
                <p style="margin:0;font-size:13px;line-height:1.65;color:#78350f;">
                  &bull; Stay connected with the Erickson &amp; xMonks alumni community<br/>
                  &bull; Join upcoming PCC Roadmap masterclasses when ready for your next credential<br/>
                  &bull; Continue empowering leaders, teams, and organizations through transformative conversations
                </p>
              </div>
              <p style="margin:0;font-size:14px;color:#334155;">
                We celebrate this achievement with you and wish you continued impact as an ICF-credentialed coach!
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 36px 26px;background:#f8fafc;border-top:1px solid #e2e8f0;">
              <p style="margin:0;font-size:13.5px;font-weight:800;color:#0f172a;">Gaurav Arora, Savneet Kaur &amp; Erickson Coaching India Team</p>
              <p style="margin:4px 0 0;font-size:12px;color:#64748b;">www.erickson.co.in &bull; www.xmonks.com</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
  },
];

export function renderTemplateSubject(
  rawSubject: string,
  vars: EmailTemplateVariables = {}
): string {
  const firstName = vars.firstName || 'Participant';
  const fullName = vars.fullName || firstName;
  const batchName = vars.batchName || 'TASC Cohort';
  return (rawSubject || '')
    .replace(/\{\{FIRST_NAME\}\}/g, firstName)
    .replace(/<Name>/g, firstName)
    .replace(/\{\{FULL_NAME\}\}/g, fullName)
    .replace(/\{\{BATCH_NAME\}\}/g, batchName)
    .replace(/\{\{BATCH_START_DATE\}\}/g, vars.batchStartDate || 'Upcoming')
    .replace(/\{\{BATCH_END_DATE\}\}/g, vars.batchEndDate || 'TBD')
    .replace(/\{\{MENTORING_START_DATE\}\}/g, vars.mentoringStartDate || 'Upcoming');
}

export function isFullHtmlTemplate(content: string): boolean {
  const trimmed = (content || '').trim().toLowerCase();
  return (
    trimmed.startsWith('<!doctype html') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<table') ||
    trimmed.startsWith('<div style=')
  );
}

export function renderTemplateVariables(
  rawHtml: string,
  vars: EmailTemplateVariables = {}
): string {
  const firstName = vars.firstName || 'Participant';
  const fullName = vars.fullName || firstName;
  const batchName = vars.batchName || 'TASC Cohort';
  const batchStartDate = vars.batchStartDate || 'To be announced';
  const batchEndDate = vars.batchEndDate || 'To be announced';
  const mentoringStartDate = vars.mentoringStartDate || '30 days post training';
  const zoomLink =
    vars.zoomLink ||
    'https://us06web.zoom.us/j/85070565878?pwd=VCLc9OaHuJAaxWnWiPrj3ybPjiH8M3.1';
  const zoomMeetingId = vars.zoomMeetingId || '850 7056 5878';
  const zoomPasscode = vars.zoomPasscode || '462023';
  const mentoringZoomLink = vars.mentoringZoomLink || MENTORING_ZOOM_DEFAULT_URL;
  const googleFormUrl = vars.googleFormUrl || MENTORING_FORM_DEFAULT_URL;

  return (rawHtml || '')
    .replace(/\{\{FIRST_NAME\}\}/g, firstName)
    .replace(/<Name>/g, firstName)
    .replace(/\{\{FULL_NAME\}\}/g, fullName)
    .replace(/\{\{BATCH_NAME\}\}/g, batchName)
    .replace(/\{\{BATCH_START_DATE\}\}/g, batchStartDate)
    .replace(/\{\{BATCH_END_DATE\}\}/g, batchEndDate)
    .replace(/\{\{MENTORING_START_DATE\}\}/g, mentoringStartDate)
    .replace(/\{\{ZOOM_LINK\}\}/g, zoomLink)
    .replace(/\{\{ZOOM_MEETING_ID\}\}/g, zoomMeetingId)
    .replace(/\{\{ZOOM_PASSCODE\}\}/g, zoomPasscode)
    .replace(/\{\{MENTORING_ZOOM_LINK\}\}/g, mentoringZoomLink)
    .replace(/\{\{GOOGLE_FORM_URL\}\}/g, googleFormUrl);
}
