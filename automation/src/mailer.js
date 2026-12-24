import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import tls from 'node:tls';
import crypto from 'node:crypto';

/**
 * Sends transactional email using Resend, Brevo, SMTP (with STARTTLS / implicit TLS),
 * or local outbox mode (writes .html + .json files to automation/data/outbox/).
 */
export class Mailer {
  constructor(config, outboxDir) {
    this.config = config;
    this.outboxDir = outboxDir;
    fs.mkdirSync(this.outboxDir, { recursive: true });
  }

  async send({ to, subject, html, text, replyTo = '', headers = {} }) {
    const provider = this.config.mail.provider;
    if (provider === 'resend') {
      return this.sendViaResend({ to, subject, html, text, replyTo, headers });
    }
    if (provider === 'brevo') {
      return this.sendViaBrevo({ to, subject, html, text, replyTo });
    }
    if (provider === 'smtp') {
      return this.sendViaSmtp({ to, subject, html, text, replyTo });
    }
    return this.sendViaOutbox({ to, subject, html, text });
  }

  async sendViaOutbox({ to, subject, html, text }) {
    const id = `msg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const safeTo = String(to || 'unknown').replace(/[^a-z0-9@._-]/gi, '_');
    const htmlPath = path.join(this.outboxDir, `${id}_${safeTo}.html`);
    const jsonPath = path.join(this.outboxDir, `${id}_${safeTo}.json`);
    const meta = {
      id,
      provider: 'outbox',
      to,
      from: this.config.mail.fromEmail,
      subject,
      sentAt: new Date().toISOString(),
      htmlPath
    };
    fs.writeFileSync(htmlPath, html, 'utf8');
    fs.writeFileSync(jsonPath, JSON.stringify({ ...meta, text }, null, 2), 'utf8');
    return { ok: true, id, provider: 'outbox', htmlPath };
  }

  async sendViaResend({ to, subject, html, text, replyTo, headers }) {
    const apiKey = this.config.mail.resendApiKey;
    if (!apiKey) {
      throw new Error('MAIL_PROVIDER=resend requires RESEND_API_KEY in automation/.env');
    }
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: this.config.mail.fromEmail,
        to: [to],
        reply_to: replyTo || this.config.mail.replyTo || undefined,
        subject,
        html,
        text,
        headers
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`Resend API error (${res.status}): ${data.message || res.statusText}`);
    }
    return { ok: true, id: data.id || '', provider: 'resend' };
  }

  async sendViaBrevo({ to, subject, html, text, replyTo }) {
    const apiKey = this.config.mail.brevoApiKey;
    if (!apiKey) {
      throw new Error('MAIL_PROVIDER=brevo requires BREVO_API_KEY in automation/.env');
    }
    const parsedFrom = parseEmailAddress(this.config.mail.fromEmail);
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        sender: { name: parsedFrom.name, email: parsedFrom.email },
        replyTo: (replyTo || this.config.mail.replyTo) ? parseEmailAddress(replyTo || this.config.mail.replyTo) : undefined,
        to: [{ email: to }],
        subject,
        htmlContent: html,
        textContent: text
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`Brevo API error (${res.status}): ${data.message || res.statusText}`);
    }
    return { ok: true, id: data.messageId || '', provider: 'brevo' };
  }

  async sendViaSmtp({ to, subject, html, text, replyTo, headers = {} }) {
    const { smtpHost, smtpPort, smtpUser, smtpPass, fromEmail } = this.config.mail;
    if (!smtpHost) {
      throw new Error('MAIL_PROVIDER=smtp requires SMTP_HOST in automation/.env');
    }

    const senderAddr = parseEmailAddress(fromEmail).email;
    const replyAddr = replyTo || this.config.mail.replyTo || senderAddr;
    const boundary = `zc_${crypto.randomBytes(12).toString('hex')}`;
    const unsubUrl = headers?.Unsubscribe || headers?.['List-Unsubscribe'] || '';

    const mimeLines = [
      `From: ${fromEmail}`,
      `To: ${to}`,
      `Reply-To: ${replyAddr}`,
      `Subject: ${subject}`,
      `MIME-Version: 1.0`,
      `Content-Type: multipart/alternative; boundary="${boundary}"`
    ];
    if (unsubUrl) {
      mimeLines.push(`List-Unsubscribe: <${unsubUrl}>`);
    }
    mimeLines.push(
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset=utf-8',
      '',
      text || '',
      `--${boundary}`,
      'Content-Type: text/html; charset=utf-8',
      '',
      html || '',
      `--${boundary}--`
    );
    const rawMessage = mimeLines.join('\r\n').replace(/^\./gm, '..');

    let socket = await connectSmtpSocket(smtpHost, smtpPort);
    let buf = '';

    const readReply = () => new Promise((resolve, reject) => {
      const onData = (chunk) => {
        buf += chunk.toString('utf8');
        // Wait for a complete SMTP reply (final line: "NNN <text>\r\n", not "NNN-<text>")
        const lines = buf.split(/\r?\n/).filter((l) => l.length > 0);
        if (!lines.length) return;
        const last = lines[lines.length - 1];
        const m = last.match(/^(\d{3})\s/);
        if (!m) return;
        const code = Number(m[1]);
        const full = buf;
        buf = '';
        socket.off('data', onData);
        socket.off('error', onErr);
        resolve({ code, message: full, lines });
      };
      const onErr = (err) => {
        socket.off('data', onData);
        reject(err);
      };
      socket.on('data', onData);
      socket.once('error', onErr);
    });

    const sendCmd = async (cmd) => {
      socket.write(`${cmd}\r\n`);
      return readReply();
    };

    try {
      const greeting = await readReply();
      if (greeting.code !== 220) {
        throw new Error(`SMTP greeting failed: ${greeting.message.trim()}`);
      }

      let ehlo = await sendCmd('EHLO zoncompare.local');
      const supportsStartTls = ehlo.lines.some((l) => /STARTTLS/i.test(l));

      // Upgrade plaintext connection on port 587 (or any server advertising STARTTLS)
      if (supportsStartTls && !(socket instanceof tls.TLSSocket)) {
        const tlsReply = await sendCmd('STARTTLS');
        if (tlsReply.code !== 220) {
          throw new Error(`SMTP STARTTLS failed: ${tlsReply.message.trim()}`);
        }
        socket.removeAllListeners('data');
        socket.removeAllListeners('error');
        buf = '';
        socket = await new Promise((resolve, reject) => {
          const upgraded = tls.connect({ socket, servername: smtpHost, rejectUnauthorized: true }, () => resolve(upgraded));
          upgraded.once('error', reject);
        });
        ehlo = await sendCmd('EHLO zoncompare.local');
      }

      if (smtpUser && smtpPass) {
        const auth = await sendCmd('AUTH LOGIN');
        if (auth.code !== 334) throw new Error(`SMTP AUTH rejected: ${auth.message.trim()}`);
        const u = await sendCmd(Buffer.from(smtpUser, 'utf8').toString('base64'));
        if (u.code !== 334) throw new Error(`SMTP user rejected: ${u.message.trim()}`);
        const p = await sendCmd(Buffer.from(smtpPass, 'utf8').toString('base64'));
        if (p.code !== 235) throw new Error(`SMTP auth failed: ${p.message.trim()}`);
      }

      const mf = await sendCmd(`MAIL FROM:<${senderAddr}>`);
      if (mf.code !== 250) throw new Error(`SMTP MAIL FROM failed: ${mf.message.trim()}`);

      const rcpt = await sendCmd(`RCPT TO:<${to}>`);
      if (rcpt.code !== 250 && rcpt.code !== 251) throw new Error(`SMTP RCPT TO failed: ${rcpt.message.trim()}`);

      const dataStart = await sendCmd('DATA');
      if (dataStart.code !== 354) throw new Error(`SMTP DATA failed: ${dataStart.message.trim()}`);

      socket.write(`${rawMessage}\r\n.\r\n`);
      const sent = await readReply();
      if (sent.code !== 250) throw new Error(`SMTP message rejected: ${sent.message.trim()}`);

      await sendCmd('QUIT').catch(() => {});
      socket.end();
      return { ok: true, id: `smtp_${Date.now()}`, provider: 'smtp' };
    } catch (err) {
      socket.destroy();
      throw err;
    }
  }
}

function connectSmtpSocket(host, port) {
  return new Promise((resolve, reject) => {
    if (port === 465) {
      const s = tls.connect({ host, port, servername: host, rejectUnauthorized: true }, () => resolve(s));
      s.setTimeout(15_000, () => { s.destroy(); reject(new Error('SMTP TLS connection timed out')); });
      s.once('error', reject);
      return;
    }
    const s = net.connect({ host, port }, () => resolve(s));
    s.setTimeout(15_000, () => { s.destroy(); reject(new Error('SMTP connection timed out')); });
    s.once('error', reject);
  });
}

function parseEmailAddress(input) {
  const str = String(input || '').trim();
  const match = str.match(/^(.*?)<([^>]+)>$/);
  if (match) {
    return { name: match[1].trim() || 'ZonCompare', email: match[2].trim() };
  }
  return { name: 'ZonCompare', email: str || 'noreply@zoncompare.siraliraza008.workers.dev' };
}
