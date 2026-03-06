/**
 * Ed25519 keypair utilities for identity management.
 * Public key = user identity (future: wallet address)
 * Private key = signing capability (never leaves the device)
 */

/**
 * Generate a new Ed25519 keypair.
 * Returns hex-encoded public and private keys.
 */
export async function generateKeypair(): Promise<{
  publicKey: string;
  privateKey: string;
}> {
  const keyPair = await crypto.subtle.generateKey(
    { name: "Ed25519" },
    true, // extractable
    ["sign", "verify"],
  );

  const publicKeyBuffer = await crypto.subtle.exportKey("raw", keyPair.publicKey);
  const privateKeyBuffer = await crypto.subtle.exportKey("pkcs8", keyPair.privateKey);

  return {
    publicKey: bufferToHex(publicKeyBuffer),
    privateKey: bufferToHex(privateKeyBuffer),
  };
}

/**
 * Sign a message with a private key.
 * Returns hex-encoded signature.
 */
export async function sign(message: string, privateKeyHex: string): Promise<string> {
  const privateKeyBuffer = hexToBuffer(privateKeyHex);
  const key = await crypto.subtle.importKey(
    "pkcs8",
    privateKeyBuffer,
    { name: "Ed25519" },
    false,
    ["sign"],
  );

  const data = new TextEncoder().encode(message);
  const signature = await crypto.subtle.sign("Ed25519", key, data);
  return bufferToHex(signature);
}

/**
 * Verify a signature with a public key.
 */
export async function verify(
  message: string,
  signatureHex: string,
  publicKeyHex: string,
): Promise<boolean> {
  const publicKeyBuffer = hexToBuffer(publicKeyHex);
  const key = await crypto.subtle.importKey(
    "raw",
    publicKeyBuffer,
    { name: "Ed25519" },
    false,
    ["verify"],
  );

  const data = new TextEncoder().encode(message);
  const signatureBuffer = hexToBuffer(signatureHex);
  return crypto.subtle.verify("Ed25519", key, signatureBuffer, data);
}

// Hex encoding helpers
function bufferToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function hexToBuffer(hex: string): ArrayBuffer {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
  }
  return bytes.buffer;
}
