import crypto from "crypto";
import { db } from "@/db";
import { botMessages, users } from "@/db/schema";
import { eq } from "drizzle-orm";

export interface TelegramParsedUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

const DEMO_TELEGRAM_ID = 774210985;

/**
 * Validates Telegram WebApp `initData` strictly per Telegram Bot API documentation:
 * secret_key = HMAC-SHA256("WebAppData", bot_token)
 * calculated_hash = hex(HMAC-SHA256(secret_key, sorted_data_check_string))
 */
export function verifyTelegramInitData(
  initData: string,
  botToken = process.env.TELEGRAM_BOT_TOKEN
): { valid: boolean; user?: TelegramParsedUser; reason?: string } {
  if (!initData || !initData.trim()) {
    return { valid: false, reason: "missing_init_data" };
  }
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  const userJson = params.get("user");

  if (!hash || !userJson) {
    return { valid: false, reason: "malformed_init_data" };
  }

  let parsedUser: TelegramParsedUser;
  try {
    parsedUser = JSON.parse(userJson) as TelegramParsedUser;
    if (!parsedUser || typeof parsedUser.id !== "number") {
      return { valid: false, reason: "invalid_user_payload" };
    }
  } catch {
    return { valid: false, reason: "invalid_user_json" };
  }

  if (!botToken) {
    return { valid: false, reason: "bot_token_not_configured" };
  }

  const authDate = Number(params.get("auth_date") || 0);
  const maxAgeSec = 24 * 60 * 60;
  if (authDate > 0 && Math.floor(Date.now() / 1000) - authDate > maxAgeSec) {
    return { valid: false, reason: "init_data_expired" };
  }

  const pairs: string[] = [];
  params.forEach((value, key) => {
    if (key !== "hash") {
      pairs.push(`${key}=${value}`);
    }
  });
  pairs.sort();
  const dataCheckString = pairs.join("\n");

  const secretKey = crypto
    .createHmac("sha256", "WebAppData")
    .update(botToken)
    .digest();
  const calculatedHash = crypto
    .createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest("hex");

  const bufA = Buffer.from(calculatedHash, "utf8");
  const bufB = Buffer.from(hash, "utf8");
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return { valid: false, reason: "invalid_signature" };
  }

  return { valid: true, user: parsedUser };
}

export function isAdminTelegramId(telegramId: number): boolean {
  const envAdmins = (process.env.ADMIN_TELEGRAM_IDS || String(DEMO_TELEGRAM_ID))
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n));
  return envAdmins.includes(telegramId);
}

/**
 * Resolves the authenticated Telegram user from `x-telegram-init-data` or falls back
 * cleanly to the seeded sandbox master account when opened outside Telegram WebApp.
 */
export async function resolveRequestUser(request?: Request) {
  const initData =
    request?.headers.get("x-telegram-init-data")?.trim() || "";

  if (initData) {
    const verified = verifyTelegramInitData(initData);
    if (verified.valid && verified.user) {
      const tg = verified.user;
      const role = isAdminTelegramId(tg.id) ? "admin" : "buyer";
      const existing = await db
        .select()
        .from(users)
        .where(eq(users.telegramId, tg.id))
        .limit(1);

      if (existing[0]) {
        const [updated] = await db
          .update(users)
          .set({
            username: tg.username ?? existing[0].username,
            firstName: tg.first_name || existing[0].firstName,
            lastName: tg.last_name ?? null,
            languageCode: tg.language_code ?? "ru",
            isTelegramVerified: true,
            lastSeenAt: new Date(),
          })
          .where(eq(users.id, existing[0].id))
          .returning();
        return updated;
      }

      const [created] = await db
        .insert(users)
        .values({
          telegramId: tg.id,
          username: tg.username ?? null,
          firstName: tg.first_name || "Мастер",
          lastName: tg.last_name ?? null,
          languageCode: tg.language_code ?? "ru",
          role,
          isTelegramVerified: true,
        })
        .returning();
      return created;
    }

    // Strict mode rejection if bot token is set in production and forged initData was sent
    if (process.env.STRICT_TELEGRAM_AUTH === "true") {
      throw new Error(`Ошибка проверки подписи Telegram initData: ${verified.reason}`);
    }
  }

  const demoRows = await db
    .select()
    .from(users)
    .where(eq(users.telegramId, DEMO_TELEGRAM_ID))
    .limit(1);

  if (demoRows[0]) {
    return demoRows[0];
  }

  const [demoCreated] = await db
    .insert(users)
    .values({
      telegramId: DEMO_TELEGRAM_ID,
      username: "master_diag_77",
      firstName: "Алексей",
      lastName: "Морозов",
      languageCode: "ru",
      role: "admin",
      isTelegramVerified: false,
    })
    .returning();
  return demoCreated;
}

/**
 * Dispatches a notification to either the buyer's Telegram DM or the silent admin chat.
 * Persists the message in `bot_messages` so the in-app Bot Inbox displays real receipts,
 * and delivers directly via Telegram Bot API if `TELEGRAM_BOT_TOKEN` is configured.
 */
export async function dispatchBotMessage(params: {
  recipientType: "user_dm" | "admin_chat";
  telegramChatId?: number | string | null;
  userId?: number | null;
  orderId?: number | null;
  requestId?: number | null;
  title: string;
  body: string;
  actionUrl?: string | null;
  actionLabel?: string | null;
}) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const targetChat =
    params.recipientType === "admin_chat"
      ? process.env.TELEGRAM_ADMIN_CHAT_ID
      : params.telegramChatId;

  let deliveryStatus: "sent" | "simulated" | "failed" = "simulated";

  if (botToken && targetChat) {
    try {
      const replyMarkup =
        params.actionUrl &&
        params.actionLabel &&
        /^https?:\/\//i.test(params.actionUrl)
          ? {
              inline_keyboard: [
                [{ text: params.actionLabel, url: params.actionUrl }],
              ],
            }
          : undefined;

      const res = await fetch(
        `https://api.telegram.org/bot${botToken}/sendMessage`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: targetChat,
            text: `${params.title}\n\n${params.body}`,
            parse_mode: "HTML",
            reply_markup: replyMarkup,
            disable_notification: params.recipientType === "admin_chat",
          }),
        }
      );
      deliveryStatus = res.ok ? "sent" : "failed";
    } catch {
      deliveryStatus = "failed";
    }
  }

  const [saved] = await db
    .insert(botMessages)
    .values({
      recipientType: params.recipientType,
      userId: params.userId ?? null,
      orderId: params.orderId ?? null,
      requestId: params.requestId ?? null,
      title: params.title,
      body: params.body,
      actionUrl: params.actionUrl ?? null,
      actionLabel: params.actionLabel ?? null,
      deliveryStatus,
    })
    .returning();

  return saved;
}
