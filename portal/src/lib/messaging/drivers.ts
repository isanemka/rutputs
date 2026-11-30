import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';
import { env } from '../env';

export interface SendResult {
  providerId?: string;
}

/** Skickar ett SMS. 46elks i drift, annars loggas meddelandet bara (lokalt och i tester). */
export async function sendSms(to: string, body: string): Promise<SendResult> {
  if (env.smsDriver === 'log') {
    console.info(`[sms → ${to}] ${body}`);
    return { providerId: 'log' };
  }

  const auth = Buffer.from(`${env.elksUser}:${env.elksPassword}`).toString('base64');
  const response = await fetch('https://api.46elks.com/a1/sms', {
    method: 'POST',
    headers: {
      authorization: `Basic ${auth}`,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ from: env.smsFrom, to, message: body }),
    signal: AbortSignal.timeout(10000),
  });

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`46elks svarade ${response.status}: ${text.slice(0, 300)}`);
  }
  try {
    const json = JSON.parse(text) as { id?: string };
    return { providerId: json.id };
  } catch {
    return {};
  }
}

let ses: SESClient | null = null;

export async function sendEmail(to: string, subject: string, text: string): Promise<SendResult> {
  if (env.emailDriver === 'log') {
    console.info(`[mejl → ${to}] ${subject}\n${text}`);
    return { providerId: 'log' };
  }

  ses ??= new SESClient({ region: env.awsRegion });
  const result = await ses.send(
    new SendEmailCommand({
      Source: env.sesFrom,
      Destination: { ToAddresses: [to] },
      Message: {
        Subject: { Data: subject, Charset: 'UTF-8' },
        Body: { Text: { Data: text, Charset: 'UTF-8' } },
      },
    })
  );
  return { providerId: result.MessageId };
}
