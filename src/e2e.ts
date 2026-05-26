import nacl from "tweetnacl";
import util from "tweetnacl-util";

// Both vaultId (backend locator) and the encryption key are derived from the user's
// password, so Spectacles only needs the password — no separate code. Same derivation
// must run in the Lens (tweetnacl nacl.hash = SHA-512, available there too).
//
// Iterated hashing is a poor-man's KDF: not bcrypt/scrypt-grade, but the iteration
// count makes brute-forcing a captured ciphertext meaningfully expensive. It runs once
// (at sync / at decrypt), never per-frame.
const KEY_ROUNDS = 20000;
const ID_ROUNDS = 4000;

function deriveBytes(input: string, rounds: number): Uint8Array {
  let h = util.decodeUTF8(input);
  for (let i = 0; i < rounds; i++) {
    h = nacl.hash(h); // SHA-512 → 64 bytes
  }
  return h;
}

export function deriveKey(password: string): Uint8Array {
  return deriveBytes("osv-key|" + password, KEY_ROUNDS).slice(0, nacl.secretbox.keyLength);
}

export function deriveVaultId(password: string): string {
  return toHex(deriveBytes("osv-id|" + password, ID_ROUNDS).slice(0, 16));
}

export interface Envelope {
  nonce: string;
  ciphertext: string;
}

export function encryptJson(plaintext: string, key: Uint8Array): Envelope {
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
  const box = nacl.secretbox(util.decodeUTF8(plaintext), nonce, key);
  return {
    nonce: util.encodeBase64(nonce),
    ciphertext: util.encodeBase64(box),
  };
}

function toHex(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) {
    s += (bytes[i] >> 4).toString(16) + (bytes[i] & 15).toString(16);
  }
  return s;
}
