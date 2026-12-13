import { NextResponse } from "next/server";
import { buildGcode3mf } from "@/lib/plotter/gcode-3mf";

const MAX_GCODE_BYTES = 64 * 1024 * 1024;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 20;
const recentCalls: number[] = [];

function rateLimited(): boolean {
  const now = Date.now();
  while (recentCalls.length && now - recentCalls[0] > RATE_WINDOW_MS) {
    recentCalls.shift();
  }
  if (recentCalls.length >= RATE_MAX) return true;
  recentCalls.push(now);
  return false;
}

export async function POST(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return NextResponse.json(
      { error: "Cross-site request rejected." },
      { status: 403 },
    );
  }

  if (rateLimited()) {
    return NextResponse.json(
      { error: "Too many requests. Try again in a moment." },
      { status: 429 },
    );
  }

  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_GCODE_BYTES * 1.1) {
    return NextResponse.json({ error: "G-code is too large." }, { status: 413 });
  }

  let body: { gcode?: unknown; bedSize?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Request body is not valid JSON." }, { status: 400 });
  }

  if (typeof body.gcode !== "string" || !body.gcode.includes("EXECUTABLE_BLOCK_START")) {
    return NextResponse.json(
      { error: "Invalid G-code. Generate G-code from this app first." },
      { status: 400 },
    );
  }
  if (Buffer.byteLength(body.gcode, "utf8") > MAX_GCODE_BYTES) {
    return NextResponse.json({ error: "G-code is too large." }, { status: 413 });
  }

  const bedSize =
    typeof body.bedSize === "number" && body.bedSize >= 50 && body.bedSize <= 1000
      ? body.bedSize
      : 256;

  const zip = buildGcode3mf({ gcode: body.gcode, bedSize });
  return new Response(zip as BodyInit, {
    headers: {
      "Content-Type": "application/vnd.ms-package.3dmanufacturing-3dmodel+xml",
      "Content-Disposition": 'attachment; filename="plotter.gcode.3mf"',
      "Cache-Control": "no-store",
    },
  });
}
