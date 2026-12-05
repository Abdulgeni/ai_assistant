// Prints a development JWT for the app's DEV_AUTH_TOKEN. Usage: npm run dev-token [hours]
import { SignJWT } from 'jose';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to mint dev tokens in production.');
  process.exit(1);
}
const secret = process.env.AUTH_HS256_SECRET;
if (!secret || Buffer.byteLength(secret) < 32) {
  console.error('Set AUTH_HS256_SECRET (32+ bytes) in gateway/.env first (see .env.example).');
  process.exit(1);
}
const hours = Number(process.argv[2] ?? 12);
if (!Number.isFinite(hours) || hours <= 0 || hours > 720) {
  console.error('Hours must be a number between 0 and 720.');
  process.exit(1);
}

let jwt = new SignJWT({})
  .setProtectedHeader({ alg: 'HS256' })
  .setSubject(process.env.DEV_SUBJECT ?? 'dev-user')
  .setIssuedAt()
  .setExpirationTime(`${hours}h`);
if (process.env.AUTH_ISSUER) jwt = jwt.setIssuer(process.env.AUTH_ISSUER);
if (process.env.AUTH_AUDIENCE) jwt = jwt.setAudience(process.env.AUTH_AUDIENCE);
console.log(await jwt.sign(new TextEncoder().encode(secret)));
