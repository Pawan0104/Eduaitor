import crypto from "crypto";

const OTP_SECRET =
  process.env.PICKUP_OTP_SECRET ||
  process.env.OTP_SECRET ||
  "eduaitor-student-pickup-otp-v1";

const encryptionKey = crypto
  .createHash("sha256")
  .update(OTP_SECRET)
  .digest();

export const OTP_EXPIRY_MINUTES = 15;
export const OTP_RESEND_COOLDOWN_SECONDS = 30;
export const OTP_MAX_ATTEMPTS = 3;

export const generateOtp = () =>
  String(crypto.randomInt(0, 10000)).padStart(4, "0");

export const createOtpSalt = () => crypto.randomBytes(16).toString("hex");

export const hashOtp = (otp, salt) =>
  crypto
    .createHmac("sha256", encryptionKey)
    .update(`${salt}:${String(otp || "")}`)
    .digest("hex");

export const verifyOtpHash = (otp, salt, expectedHash) => {
  if (!otp || !salt || !expectedHash) return false;
  const actual = Buffer.from(hashOtp(otp, salt), "hex");
  const expected = Buffer.from(String(expectedHash), "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
};

/**
 * OTP must remain visible to the parent after creation, so it is encrypted at
 * rest and only decrypted for the parent API. Security endpoints never return
 * the cipher or plaintext.
 */
export const encryptOtp = (otp, requestId) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey, iv);
  cipher.setAAD(Buffer.from(String(requestId || "pickup")));
  const encrypted = Buffer.concat([
    cipher.update(String(otp || ""), "utf8"),
    cipher.final(),
  ]);

  return {
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    data: encrypted.toString("base64"),
  };
};

export const decryptOtp = (cipherValue, requestId) => {
  if (!cipherValue?.data || !cipherValue?.iv || !cipherValue?.authTag) {
    return null;
  }

  try {
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      encryptionKey,
      Buffer.from(cipherValue.iv, "base64")
    );
    decipher.setAAD(Buffer.from(String(requestId || "pickup")));
    decipher.setAuthTag(Buffer.from(cipherValue.authTag, "base64"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(cipherValue.data, "base64")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
};

export const otpExpiryDate = (from = new Date()) =>
  new Date(from.getTime() + OTP_EXPIRY_MINUTES * 60 * 1000);

export const isWithinOtpCooldown = (lastSentAt) => {
  if (!lastSentAt) return false;
  const elapsed = Date.now() - new Date(lastSentAt).getTime();
  return elapsed < OTP_RESEND_COOLDOWN_SECONDS * 1000;
};
