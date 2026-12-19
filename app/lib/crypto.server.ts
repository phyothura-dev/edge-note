import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Compares two strings in constant time using hashes to prevent length leaks.
 * This function is intended for server-side use only.
 */
export function safeCompare(a: string, b: string) {
    // Prevent potential DoS by setting a reasonable max length (512 chars)
    // before performing CPU-intensive hashing.
    if ((a || "").length > 512 || (b || "").length > 512) {
        return false;
    }

    // Using a hash ensures we always compare buffers of the same length,
    // which prevents leaking the length of the secret via timing.
    const aHash = createHash("sha256").update(a || "").digest();
    const bHash = createHash("sha256").update(b || "").digest();

    return timingSafeEqual(aHash, bHash);
}

const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_KEY_BITS = 256;

function bytesToHex(bytes: Uint8Array): string {
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string): Uint8Array | null {
    if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
        return null;
    }
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < hex.length; i += 2) {
        bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16);
    }
    return bytes;
}

async function derivePbkdf2Hex(
    password: string,
    salt: Uint8Array,
    iterations: number
): Promise<string> {
    const encoder = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
        "raw",
        encoder.encode(password),
        "PBKDF2",
        false,
        ["deriveBits"]
    );
    const derivedBits = await crypto.subtle.deriveBits(
        {
            name: "PBKDF2",
            salt: salt as BufferSource,
            iterations,
            hash: "SHA-256",
        },
        keyMaterial,
        PBKDF2_KEY_BITS
    );
    return bytesToHex(new Uint8Array(derivedBits));
}

/**
 * Hashes a share password using Web Crypto PBKDF2-SHA256 with a random 16-byte salt.
 */
export async function hashSharePassword(password: string): Promise<string> {
    const salt = new Uint8Array(16);
    crypto.getRandomValues(salt);
    const hashHex = await derivePbkdf2Hex(password, salt, PBKDF2_ITERATIONS);
    return `pbkdf2:${PBKDF2_ITERATIONS}:${bytesToHex(salt)}:${hashHex}`;
}

/**
 * Verifies a plaintext share password against a stored PBKDF2 hash in constant time.
 */
export async function verifySharePassword(
    password: string,
    storedHash: string
): Promise<boolean> {
    if (!password || !storedHash || password.length > 512) {
        return false;
    }

    const parts = storedHash.split(":");
    if (parts.length !== 4 || parts[0] !== "pbkdf2") {
        return false;
    }

    const iterations = parseInt(parts[1], 10);
    const salt = hexToBytes(parts[2]);
    const expectedHex = parts[3];

    if (
        !Number.isFinite(iterations) ||
        iterations <= 0 ||
        iterations > 100_000 ||
        !salt ||
        !expectedHex
    ) {
        return false;
    }

    const actualHex = await derivePbkdf2Hex(password, salt, iterations);
    return safeCompare(actualHex, expectedHex);
}

/**
 * Returns a short fingerprint of the stored password hash so changing or removing
 * the password automatically invalidates existing unlock cookies.
 */
export function getPasswordFingerprint(storedHash: string): string {
    return createHash("sha256").update(storedHash).digest("hex").slice(0, 24);
}
