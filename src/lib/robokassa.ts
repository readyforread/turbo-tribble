import crypto from "crypto";

const MERCHANT_LOGIN = process.env.ROBOKASSA_MERCHANT_LOGIN || "flashvault_demo";
const PASSWORD_1 = process.env.ROBOKASSA_PASSWORD_1 || "FlashVault_TestPass1_2026";
const PASSWORD_2 = process.env.ROBOKASSA_PASSWORD_2 || "FlashVault_TestPass2_2026";
const IS_TEST = (process.env.ROBOKASSA_IS_TEST ?? "1") !== "0";

export function isRobokassaSandbox(): boolean {
  return IS_TEST || MERCHANT_LOGIN === "flashvault_demo";
}

export function formatOutSum(amountRub: number): string {
  return amountRub.toFixed(2);
}

/**
 * Generates Robokassa payment redirect SignatureValue (SHA-256):
 * SHA256(MerchantLogin:OutSum:InvId:Password#1)
 */
export function buildPaymentSignature(outSum: string, invId: number): string {
  const payload = `${MERCHANT_LOGIN}:${outSum}:${invId}:${PASSWORD_1}`;
  return crypto.createHash("sha256").update(payload).digest("hex").toUpperCase();
}

/**
 * Generates Robokassa ResultURL webhook SignatureValue (SHA-256):
 * SHA256(OutSum:InvId:Password#2)
 */
export function buildResultSignature(outSum: string, invId: number): string {
  const payload = `${outSum}:${invId}:${PASSWORD_2}`;
  return crypto.createHash("sha256").update(payload).digest("hex").toUpperCase();
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a.trim().toUpperCase(), "utf8");
  const bufB = Buffer.from(b.trim().toUpperCase(), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Constant-time verification of Robokassa ResultURL SignatureValue.
 * Supports both SHA-256 (recommended) and MD5 hashes with raw OutSum string.
 */
export function verifyResultSignature(
  outSum: string,
  invId: number,
  receivedSignature: string
): boolean {
  if (!receivedSignature) return false;
  const expectedSha256 = crypto
    .createHash("sha256")
    .update(`${outSum}:${invId}:${PASSWORD_2}`)
    .digest("hex")
    .toUpperCase();
  if (safeEqualHex(expectedSha256, receivedSignature)) {
    return true;
  }
  const expectedMd5 = crypto
    .createHash("md5")
    .update(`${outSum}:${invId}:${PASSWORD_2}`)
    .digest("hex")
    .toUpperCase();
  return safeEqualHex(expectedMd5, receivedSignature);
}

export function createRobokassaPaymentUrl(params: {
  invId: number;
  amountRub: number;
  description: string;
}): { url: string; signature: string; outSum: string; isTest: boolean } {
  const outSum = formatOutSum(params.amountRub);
  const signature = buildPaymentSignature(outSum, params.invId);
  const query = new URLSearchParams({
    MerchantLogin: MERCHANT_LOGIN,
    OutSum: outSum,
    InvId: String(params.invId),
    Description: params.description.slice(0, 100),
    SignatureValue: signature,
    Culture: "ru",
    Encoding: "utf-8",
  });
  if (IS_TEST) {
    query.set("IsTest", "1");
  }
  return {
    url: `https://auth.robokassa.ru/Merchant/Index.aspx?${query.toString()}`,
    signature,
    outSum,
    isTest: IS_TEST,
  };
}
