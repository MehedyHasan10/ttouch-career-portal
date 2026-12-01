import { Router } from "express";
import { origin, wrap, z } from "../core/shared.js";
import { HttpError } from "../core/errors.js";

// "Contact Us" form: messages are posted to the team's Discord channel. The
// webhook URL stays on the server (DISCORD_CONTACT_WEBHOOK_URL) so it can't be
// copied from the website and abused.

const router = Router();

const DISCORD_TIMEOUT_MS = 10_000;
const UNAVAILABLE = "Your message couldn't be sent right now. Please call, WhatsApp or email us instead.";

const contactInput = z.object({
  name: z.string().trim().min(2, "Enter your name").max(100, "Name is too long"),
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(200, "Email is too long"),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9\s\-()]{7,20}$/, "Enter a valid phone number"),
  message: z
    .string()
    .trim()
    .min(10, "Write at least 10 characters")
    .max(2000, "Keep your message under 2,000 characters"),
  // Hidden from people; bots that fill every field give themselves away.
  website: z.string().max(500).optional(),
});

/** Stops "@everyone"/"@here" in visitor text from pinging the channel. */
const quiet = (text: string) => text.replace(/@(everyone|here)/gi, "@​$1");

router.post(
  "/api/contact",

  wrap(async (req, res) => {
    const d = contactInput.parse(req.body);

    // Pretend success to bots so they don't retry.
    if (d.website?.trim()) return res.json({ message: "Message sent" });

    const webhook = process.env.DISCORD_CONTACT_WEBHOOK_URL?.trim();
    if (!webhook) {
      console.error("[contact] DISCORD_CONTACT_WEBHOOK_URL is not set");
      throw new HttpError(503, UNAVAILABLE);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DISCORD_TIMEOUT_MS);
    try {
      const response = await fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          username: "TTouch Careers",
          // Never ping anyone, whatever the visitor typed.
          allowed_mentions: { parse: [] },
          embeds: [
            {
              title: "📩 New Contact Us message",
              color: 0x4f46e5,
              description: quiet(d.message),
              fields: [
                { name: "Name", value: quiet(d.name), inline: true },
                { name: "Email", value: d.email, inline: true },
                { name: "Phone", value: d.phone, inline: true },
              ],
              footer: { text: `${new URL(origin).host} · Contact Us` },
              timestamp: new Date().toISOString(),
            },
          ],
        }),
      });
      if (!response.ok) {
        console.error(`[contact] Discord webhook returned ${response.status}`);
        throw new HttpError(502, UNAVAILABLE);
      }
    } catch (error) {
      if (error instanceof HttpError) throw error;
      console.error("[contact] could not reach Discord:", error instanceof Error ? error.message : error);
      throw new HttpError(502, UNAVAILABLE);
    } finally {
      clearTimeout(timer);
    }

    res.json({ message: "Message sent" });
  }),
);

export default router;
