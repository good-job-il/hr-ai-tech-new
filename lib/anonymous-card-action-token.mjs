import {createCipheriv,createDecipheriv,createHmac,randomBytes} from 'node:crypto';

const lifetime = 60 * 60 * 1000;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu;

function actionKey(secret) {
  return createHmac('sha256',secret).update('hr-ai.tech:organization-anonymous-card:v1').digest();
}

export function createAnonymousCardActionToken(secret, user, candidate, now=Date.now()) {
  if (!secret || !uuid.test(user) || !uuid.test(candidate)) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm',actionKey(secret),iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify({user,candidate,expires:now+lifetime})),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),ciphertext]).toString('base64url');
}

export function readAnonymousCardActionToken(secret, token, user, now=Date.now()) {
  if (!secret || typeof token !== 'string' || !/^[A-Za-z0-9_-]{40,280}$/u.test(token)) return null;
  try {
    const packed = Buffer.from(token,'base64url');
    if (packed.toString('base64url') !== token) return null;
    const decipher = createDecipheriv('aes-256-gcm',actionKey(secret),packed.subarray(0,12));
    decipher.setAuthTag(packed.subarray(12,28));
    const data = JSON.parse(Buffer.concat([decipher.update(packed.subarray(28)),decipher.final()]).toString());
    return data.user === user && uuid.test(data.candidate) && data.expires > now ? data.candidate : null;
  } catch {
    return null;
  }
}
