import { NextResponse } from "next/server";
import crypto from "crypto";

function sign(paramsJson: string, secret: string) {
  // Transloadit signature is HMAC-SHA1 of the raw JSON `params`.
  return crypto.createHmac("sha1", secret).update(paramsJson).digest("hex");
}

export async function POST() {
  const key = process.env.TRANSLOADIT_KEY;
  const secret = process.env.TRANSLOADIT_SECRET;

  if (!key || !secret) {
    return NextResponse.json(
      { error: "TRANSLOADIT_KEY / TRANSLOADIT_SECRET are not configured" },
      { status: 500 },
    );
  }

  const templateId = process.env.TRANSLOADIT_TEMPLATE_ID;

  // Minimal: upload original file and return it as `results.original[0]`.
  // If you have a Transloadit template, prefer using it via `template_id`.
  const expires = new Date(Date.now() + 10 * 60 * 1000).toISOString(); // 10 minutes

  const paramsObj: Record<string, unknown> = templateId
    ? { auth: { key, expires }, template_id: templateId }
    : {
        auth: { key, expires },
        steps: {
          // Transloadit requires the /upload/handle step name to be ":original".
          ":original": { robot: "/upload/handle" },
        },
      };

  const params = JSON.stringify(paramsObj);
  const signature = sign(params, secret);

  return NextResponse.json({
    endpoint: "https://api2.transloadit.com/assemblies",
    params,
    signature,
  });
}

