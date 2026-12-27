const nodemailer = require('nodemailer');

/**
 * Creates and returns nodemailer transporter if credentials are set
 */
function createTransporter() {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = parseInt(process.env.SMTP_PORT || '587', 10);
  const secure = process.env.SMTP_SECURE === 'true';
  const user = process.env.SMTP_USER;
  let pass = process.env.SMTP_PASS;

  if (pass) {
    // Remove spaces from Gmail app password if present
    pass = pass.trim().replace(/\s+/g, '');
  }

  // Verify credentials exist and are not default placeholder text
  if (!user || !pass || user.includes('your-email') || pass.includes('your-app-password')) {
    console.warn(`[emailService] Skipping email dispatch. user="${user}", pass=${pass ? '***' : 'missing'}`);
    return null;
  }

  console.log(`[emailService] Creating SMTP transport for user: ${user} via ${host}:${port}`);

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: {
      user,
      pass,
    },
  });
}

/**
 * Helper to format date strings nicely
 */
function formatDate(dateStr) {
  if (!dateStr) return 'N/A';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-IN', {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch (err) {
    return dateStr;
  }
}

/**
 * Send email over HTTPS via Resend API when RESEND_API_KEY is configured.
 * Useful on Render Free tier where outbound SMTP ports (25, 465, 587) are blocked.
 */
async function sendViaResend({ to, subject, html }) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return null;

  const from = process.env.RESEND_FROM?.trim() || 'Appayan Guest House <onboarding@resend.dev>';
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from, to: [to], subject, html }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Resend API error (${response.status}): ${errorBody}`);
  }

  return response.json();
}

/**
 * Send booking enquiry email notification to admin & guest confirmation
 */
async function sendBookingEnquiryNotification(enquiry) {
  const { name, phone, email, check_in, check_out, room_type, message } = enquiry;
  const hasResend = Boolean(process.env.RESEND_API_KEY?.trim());
  const transporter = hasResend ? null : createTransporter();

  if (!hasResend && !transporter) {
    console.warn('[emailService] Neither RESEND_API_KEY nor SMTP credentials are configured. Skipping email dispatch.');
    return { success: false, reason: 'Email transport not configured' };
  }

  const adminEmail = process.env.ADMIN_EMAIL || process.env.SMTP_USER;
  const checkInFormatted = formatDate(check_in);
  const checkOutFormatted = formatDate(check_out);
  const submittedAt = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  // 1. Admin Email Template
  const adminHtml = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f4f6f8; margin: 0; padding: 20px; color: #333; }
        .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.08); }
        .header { background: linear-gradient(135deg, #1e3c72 0%, #2a5298 100%); color: #ffffff; padding: 25px 30px; text-align: center; }
        .header h1 { margin: 0; font-size: 22px; font-weight: 600; letter-spacing: 0.5px; }
        .header p { margin: 6px 0 0 0; opacity: 0.9; font-size: 14px; }
        .content { padding: 30px; }
        .badge { display: inline-block; background: #e3f2fd; color: #0d47a1; padding: 6px 12px; border-radius: 20px; font-weight: 600; font-size: 13px; margin-bottom: 20px; }
        .detail-card { background: #fafafa; border: 1px solid #eaeaea; border-radius: 8px; padding: 18px 20px; margin-bottom: 20px; }
        .detail-row { display: flex; border-bottom: 1px dashed #e0e0e0; padding: 10px 0; font-size: 14px; }
        .detail-row:last-child { border-bottom: none; }
        .label { font-weight: 600; color: #555; width: 140px; flex-shrink: 0; }
        .value { color: #111; flex-grow: 1; word-break: break-word; }
        .message-box { background: #fffde7; border-left: 4px solid #fbc02d; padding: 12px 15px; margin-top: 15px; border-radius: 4px; font-size: 14px; color: #444; }
        .action-btns { margin-top: 25px; text-align: center; }
        .btn { display: inline-block; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: 600; font-size: 14px; margin: 0 5px; }
        .btn-call { background: #2e7d32; color: #ffffff; }
        .btn-email { background: #1565c0; color: #ffffff; }
        .footer { background: #f8f9fa; padding: 15px 30px; text-align: center; font-size: 12px; color: #777; border-top: 1px solid #eeeeee; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Appayan Guest House</h1>
          <p>New Booking Enquiry Notification</p>
        </div>
        <div class="content">
          <span class="badge">🔔 New Enquiry Received</span>
          <p style="font-size: 15px; margin-top: 0;">You have received a new booking enquiry with the following details:</p>
          
          <div class="detail-card">
            <div class="detail-row">
              <div class="label">Guest Name:</div>
              <div class="value"><strong>${name}</strong></div>
            </div>
            <div class="detail-row">
              <div class="label">Phone Number:</div>
              <div class="value"><a href="tel:${phone}" style="color: #1565c0; text-decoration: none;">+91 ${phone}</a></div>
            </div>
            <div class="detail-row">
              <div class="label">Email Address:</div>
              <div class="value">${email ? `<a href="mailto:${email}" style="color: #1565c0; text-decoration: none;">${email}</a>` : '<em>Not provided</em>'}</div>
            </div>
            <div class="detail-row">
              <div class="label">Requested Room:</div>
              <div class="value"><strong>${room_type || 'General Enquiry'}</strong></div>
            </div>
            <div class="detail-row">
              <div class="label">Check-In Date:</div>
              <div class="value">${checkInFormatted}</div>
            </div>
            <div class="detail-row">
              <div class="label">Check-Out Date:</div>
              <div class="value">${checkOutFormatted}</div>
            </div>
            <div class="detail-row">
              <div class="label">Submitted At:</div>
              <div class="value">${submittedAt}</div>
            </div>
          </div>

          ${message ? `
            <div class="label" style="margin-top: 15px;">Guest Message / Special Request:</div>
            <div class="message-box">"${message}"</div>
          ` : ''}

          <div class="action-btns">
            <a href="tel:${phone}" class="btn btn-call">📞 Call Guest (+91 ${phone})</a>
            ${email ? `<a href="mailto:${email}" class="btn btn-email">✉️ Email Guest</a>` : ''}
          </div>
        </div>
        <div class="footer">
          Appayan Guest House Automated Notification System
        </div>
      </div>
    </body>
    </html>
  `;

  // Guest Confirmation Email Template (Sent ONLY to the person who fills out the form)
  const guestHtml = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f4f6f8; margin: 0; padding: 20px; color: #333; }
        .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.08); }
        .header { background: linear-gradient(135deg, #1e3c72 0%, #2a5298 100%); color: #ffffff; padding: 25px 30px; text-align: center; }
        .header h1 { margin: 0; font-size: 22px; font-weight: 600; }
        .header p { margin: 6px 0 0 0; opacity: 0.9; font-size: 14px; }
        .content { padding: 30px; }
        .detail-card { background: #fafafa; border: 1px solid #eaeaea; border-radius: 8px; padding: 18px 20px; margin: 20px 0; }
        .detail-row { display: flex; border-bottom: 1px dashed #e0e0e0; padding: 8px 0; font-size: 14px; }
        .detail-row:last-child { border-bottom: none; }
        .label { font-weight: 600; color: #555; width: 140px; flex-shrink: 0; }
        .value { color: #111; flex-grow: 1; }
        .message-box { background: #fffde7; border-left: 4px solid #fbc02d; padding: 12px 15px; margin-top: 15px; border-radius: 4px; font-size: 14px; color: #444; }
        .footer { background: #f8f9fa; padding: 15px 30px; text-align: center; font-size: 12px; color: #777; border-top: 1px solid #eeeeee; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Appayan Guest House</h1>
          <p>Booking Enquiry Received</p>
        </div>
        <div class="content">
          <p style="font-size: 16px;">Dear <strong>${name}</strong>,</p>
          <p>Thank you for reaching out to Appayan Guest House. We have received your booking enquiry and our team will review availability and contact you shortly at <strong>+91 ${phone}</strong>.</p>

          <div class="detail-card">
            <div class="detail-row"><div class="label">Name:</div><div class="value"><strong>${name}</strong></div></div>
            <div class="detail-row"><div class="label">Phone:</div><div class="value">+91 ${phone}</div></div>
            <div class="detail-row"><div class="label">Email:</div><div class="value">${email}</div></div>
            <div class="detail-row"><div class="label">Requested Room:</div><div class="value"><strong>${room_type || 'Standard'}</strong></div></div>
            <div class="detail-row"><div class="label">Check-In:</div><div class="value">${checkInFormatted}</div></div>
            <div class="detail-row"><div class="label">Check-Out:</div><div class="value">${checkOutFormatted}</div></div>
          </div>

          ${message ? `
            <div class="label" style="margin-top: 10px;">Your Message / Request:</div>
            <div class="message-box">"${message}"</div>
          ` : ''}

          <p style="margin-top: 20px;">If you have urgent questions, please feel free to call us directly at <strong>+91 82502 11126</strong>.</p>
          <p style="margin-top: 25px;">Warm regards,<br><strong>Appayan Guest House Management</strong></p>
        </div>
        <div class="footer">
          Appayan Guest House | Phone: +91 82502 11126
        </div>
      </div>
    </body>
    </html>
  `;

  try {
    if (!email || !email.includes('@')) {
      console.log('[emailService] Form submitted without guest email address. Skipping email dispatch.');
      return { success: true, reason: 'No guest email provided' };
    }

    const subject = `Booking Enquiry Confirmation - Appayan Guest House`;

    if (hasResend) {
      const resendResult = await sendViaResend({ to: email, subject, html: guestHtml });
      console.log(`[emailService] Email sent via Resend to form submitter (${email}):`, resendResult?.id);
      return { success: true };
    }

    // Send email ONLY to the person who fills out the form
    const mailOptions = {
      from: `"Appayan Guest House" <${process.env.SMTP_USER}>`,
      to: email,
      subject,
      html: guestHtml,
    };

    const result = await transporter.sendMail(mailOptions);
    console.log(`[emailService] Email sent ONLY to form submitter (${email}):`, result.messageId);

    return { success: true };
  } catch (err) {
    console.error('[emailService] Error sending email to form submitter:', err.message);
    return { success: false, error: err.message };
  }
}

module.exports = {
  sendBookingEnquiryNotification,
};
