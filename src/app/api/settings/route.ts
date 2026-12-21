/**
 * GET /api/settings — read editable portal settings (singleton doc).
 * PATCH /api/settings — update editable portal settings.
 *
 * Only values that need no external provisioning are stored here: company
 * branding, currency display and notification toggles. Integrations that
 * require external accounts (QuickBooks, email, payments, object storage)
 * are deliberately NOT writable from here and remain owner decisions.
 *
 * Requires settings.manage.
 */

import { NextResponse } from "next/server";
import { withAuth, type AuthedRequest } from "@/middleware/auth";
import { collection } from "@/lib/db";

const SETTINGS_ID = "global";

/** Fields safe to persist without external provisioning. */
const ALLOWED: Record<string, "string" | "boolean"> = {
  companyName: "string",
  currency: "string",
  emailNotifications: "boolean",
  smsNotifications: "boolean",
};

function emptySettings() {
  return {
    companyName: "Skills Connect",
    currency: "AUD",
    emailNotifications: true,
    smsNotifications: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export const GET = withAuth(
  "settings.manage",
  async (req: AuthedRequest) => {
    const settings = await collection("settings");
    const doc = await settings.findOne({ _id: SETTINGS_ID });
    return NextResponse.json({ settings: doc ?? emptySettings() });
  },
);

export const PATCH = withAuth(
  "settings.manage",
  async (req: AuthedRequest) => {
    const settings = await collection("settings");
    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { error: { code: "BAD_REQUEST", message: "Invalid request body." } },
        { status: 400 },
      );
    }

    const update: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    for (const [key, type] of Object.entries(ALLOWED)) {
      if (key in body) {
        const value = body[key];
        if (type === "string" && typeof value !== "string") {
          return NextResponse.json(
            { error: { code: "BAD_REQUEST", message: `${key} must be a string.` } },
            { status: 400 },
          );
        }
        if (type === "boolean" && typeof value !== "boolean") {
          return NextResponse.json(
            { error: { code: "BAD_REQUEST", message: `${key} must be a boolean.` } },
            { status: 400 },
          );
        }
        update[key] = value;
      }
    }

    if (Object.keys(update).length === 1) {
      return NextResponse.json({ settings: await settings.findOne({ _id: SETTINGS_ID }) ?? emptySettings() });
    }

    await settings.updateOne(
      { _id: SETTINGS_ID },
      { $set: update, $setOnInsert: { _id: SETTINGS_ID, createdAt: new Date().toISOString() } },
      { upsert: true },
    );

    const doc = await settings.findOne({ _id: SETTINGS_ID });
    return NextResponse.json({ ok: true, settings: doc ?? emptySettings() });
  },
);
