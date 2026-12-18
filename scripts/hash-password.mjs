import { scryptSync, randomBytes } from "node:crypto";
const pw = process.argv[2];
if (!pw) {
  console.error("usage: node scripts/hash-password.mjs <password>");
  process.exit(1);
}
const salt = randomBytes(16);
const hash = scryptSync(pw, salt, 64);
console.log(`AUTH_PASSWORD_HASH=scrypt$${salt.toString("hex")}$${hash.toString("hex")}`);
