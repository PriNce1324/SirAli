import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

/**
 * Pluggable email delivery adapters with zero external dependencies:
 *  - outbox (default): writes rendered .html, .txt, and .json previews into data/outbox/
 *  - resend: sends via https://api.resend.com/emails
 *  - brevo: sends via https://api.brevo.com/v3/smtp/email
 *  - smtp: sends via standard SMTP (STARTTLS on 587 or implicit TLS on 465)
 */
export async function sendEmail(message, config, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const provider = (config.mail?.provider || 'outbox').toLowerCase();

  if (provider === 'resend') {
    return sendViaResend(message, config, fetchImpl);
  }
  if (provider === 'brevo') {
    return sendViaBrevo(message, config, fetchImpl);
  }
  if (provider === 'smtp') {
    return sendViaSmtp(message, config);
  }
  return sendViaOutbox(message, config, options.outboxDir);
}

function sendViaOutbox(message, config, customOutboxDir) {
  const outboxDir = customOutboxDir || path.join(config.dataDir, 'outbox');
  fs.mkdirSync(outboxDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeTo = String(message.to || 'buyer').replace(/[^a-z0-9@._-]/gi, '_');
  const safeStep = String(message.step || 'email').replace(/[^a-z0-9_-]/gi, '_');
  const baseName = `${stamp}_${safeStep}_${safeTo}`;

  const htmlPath = path.join(outboxDir, `${baseName}.html`);
  const txtPath = path.join(outboxDir, `${baseName}.txt`);
  const metaPath = path.join(outboxDir, `${baseName}.json`);

  fs.writeFileSync(htmlPath, message.html, 'utf8');
  fs.writeFileSync(txtPath, message.text, 'utf8');
  fs.writeFileSync(
    metaPath,
    JSON.stringify(
      {
        id: baseName,
        sentAt: new Date().toISOString(),
        provider: 'outbox',
        from: config.mail.fromEmail,
        to: message.to,
        subject: message.subject,
        step: message.step,
        meta: message.meta,
        htmlFile: htmlPath,
        txtFile: txtPath
      },
      null,
      2
    ),
    'utf8'
  );

  return {
    provider: 'outbox',
    delivered: true,
    id: baseName,
    htmlFile: htmlPath,
    txtFile: txtPath
  };
}

async function sendViaResend(message, config, fetchImpl) {
  if (!config.mail.resendApiKey) {
    throw new Error('MAIL_PROVIDER=resend requires RESEND_API_KEY.');
  }
  const res = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.mail.resendApiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: config.mail.fromEmail,
      to: [message.to],
      reply_to: config.mail.replyTo || undefined,
      subject: message.subject,
      html: message.html,
      text: message.text
    })
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Resend error (${res.status}): ${JSON.stringify(body)}`);
  return { provider: 'resend', delivered: true, id: body.id || '' };
}

async function sendViaBrevo(message, config, fetchImpl) {
  if (!config.mail.brevoApiKey) {
    throw new Error('MAIL_PROVIDER=brevo requires BREVO_API_KEY.');
  }
  const fromMatch = String(config.mail.fromEmail).match(/^(.*)<([^>]+)>$/);
  const sender = fromMatch
    ? { name: fromMatch[1].trim() || 'ZonCompare', email: fromMatch[2].trim() }
    : { name: 'ZonCompare', email: config.mail.fromEmail };

  const res = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': config.mail.brevoApiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      sender,
      to: [{ email: message.to }],
      replyTo: config.mail.replyTo ? { email: config.mail.replyTo } : undefined,
      subject: message.subject,
      htmlContent: message.html,
      textContent: message.text
    })
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Brevo error (${res.status}): ${JSON.stringify(body)}`);
  return { provider: 'brevo', delivered: true, id: body.messageId || '' };
}

// Minimal built-in SMTP sender (implicit TLS 465 or plain/STARTTLS 587)
async function sendViaSmtp(message, config) {
  const { smtpHost, smtpPort, smtpUser, smtpPass, fromEmail } = config.mail;
  if (!smtpHost) throw new Error('MAIL_PROVIDER=smtp requires SMTP_HOST.');

  const tls = await import('node:tls');
  const socket = smtpPort === 465
    ? tls.connect({ host: smtpHost, port: smtpPort, servername: smtpHost })
    : net.createConnection({ host: smtpHost, port: smtpPort });

  const fromAddr = (String(fromEmail).match(/<([^>]+)>/) || [null, fromEmail])[1].trim();
  const b64User = Buffer.from(smtpUser || '').toString('base64');
  const b64Pass = Buffer.from(smtpPass || '').toString('base64');
  const boundary = `zc_${Date.now()}_${Math.random().toString(16).slice(2)}`;

  const mime = [
    `From: ${fromEmail}`,
    `To: ${message.to}`,
    `Subject: ${message.subject}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=utf-8',
    '',
    message.text,
    `--${boundary}`,
    'Content-Type: text/html; charset=utf-8',
    '',
    message.html,
    `--${boundary}--`,
    ''
  ].join('\r\n');

  return new Promise((resolve, reject) => {
    let buffer = '';
    const commands = [
      'EHLO zoncompare.local',
      ...(smtpUser && smtpPass ? ['AUTH LOGIN', b64User, b64Pass] : []),
      `MAIL FROM:<${fromAddr}>`,
      `RCPT TO:<${message.to}>`,
      'DATA',
      `${mime}\r\n.`,
      'QUIT'
    ];
    let idx = 0;

    const fail = (err) => {
      socket.destroy();
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    socket.setEncoding('utf8');
    socket.setTimeout(15000, () => fail(new Error('SMTP timeout')));
    socket.on('error', fail);
    socket.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split('\r\n').filter(Boolean);
      const last = lines[lines.length - 1] || '';
      if (/^\d{3} /.test(last)) {
        const code = Number(last.slice(0, 3));
        buffer = '';
        if (code >= 400) return fail(new Error(`SMTP server error: ${last}`));
        if (idx < commands.length) {
          socket.write(commands[idx++] + '\r\n');
        } else {
          socket.end();
          resolve({ provider: 'smtp', delivered: true, id: `smtp-${Date.now()}` });
        }
      }
    });
  });
}
