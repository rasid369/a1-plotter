import { NextResponse } from "next/server";

/**
 * LAN print is off by default. It is enabled in development and in the local
 * desktop bundle (whose launcher sets A1_LAN_PRINT=1). Hosted builds never open
 * outbound FTPS/MQTT to user-supplied hosts.
 */
function lanPrintEnabled(): boolean {
  return process.env.NODE_ENV === "development" || process.env.A1_LAN_PRINT === "1";
}

function refuseCrossSite(req: Request): NextResponse | null {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return NextResponse.json({ error: "Cross-site request rejected." }, { status: 403 });
  }
  return null;
}

function makeLimiter(windowMs: number, max: number) {
  const calls: number[] = [];
  return () => {
    const now = Date.now();
    while (calls.length && now - calls[0] > windowMs) calls.shift();
    if (calls.length >= max) return true;
    calls.push(now);
    return false;
  };
}

const sendLimited = makeLimiter(60_000, 3);
const controlLimited = makeLimiter(60_000, 12);
const statusLimited = makeLimiter(60_000, 40);

export async function GET() {
  return NextResponse.json({
    lanPrintEnabled: lanPrintEnabled(),
    message: lanPrintEnabled()
      ? "LAN print is enabled (local mode)."
      : "LAN print is disabled in hosted/production builds. Download the file, or run npm run dev on a PC on the same LAN as the A1.",
  });
}

type Body = {
  action?: "status" | "send" | "pause" | "resume" | "stop";
  host?: string;
  accessCode?: string;
  serial?: string;
  filename?: string;
  gcode?: string;
  format?: "3mf" | "gcode";
  bedWidth?: number;
};

export async function POST(req: Request) {
  const blocked = refuseCrossSite(req);
  if (blocked) return blocked;

  if (!lanPrintEnabled()) {
    return NextResponse.json(
      {
        error:
          "LAN print is not available in the hosted app. Download the file, then run npm run dev on a computer on the same network as the A1 to send the print.",
      },
      { status: 403 },
    );
  }

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const action = body.action ?? "send";
  const limited =
    action === "send" ? sendLimited() : action === "status" ? statusLimited() : controlLimited();
  if (limited) {
    return NextResponse.json(
      { error: "Too many printer requests. Try again in a moment." },
      { status: 429 },
    );
  }

  const conn = {
    host: body.host?.trim() || "",
    accessCode: body.accessCode?.trim() || "",
    serial: body.serial?.trim() || "",
  };
  if (!conn.host || !conn.accessCode || !conn.serial) {
    return NextResponse.json(
      { error: "Printer IP, access code and serial are required." },
      { status: 400 },
    );
  }

  try {
    const bambu = await import("@/lib/plotter/bambu");

    if (action === "status") {
      return NextResponse.json({ ok: true, status: await bambu.fetchPrinterStatus(conn) });
    }

    if (action === "pause" || action === "resume" || action === "stop") {
      await bambu.sendControl(conn, action);
      const label = { pause: "Paused", resume: "Resumed", stop: "Cancelled" }[action];
      return NextResponse.json({ ok: true, message: `${label}: command sent to the printer.` });
    }

    const gcode = body.gcode || "";
    if (!gcode.includes("G1")) {
      return NextResponse.json({ error: "G-code is empty or invalid." }, { status: 400 });
    }
    if (gcode.length > 64 * 1024 * 1024) {
      return NextResponse.json({ error: "G-code is too large." }, { status: 400 });
    }
    const bedWidth = Number(body.bedWidth) > 0 ? Number(body.bedWidth) : 256;
    const remote = await bambu.sendJob(conn, {
      gcode,
      filename: body.filename?.trim() || "plotter-job",
      format: body.format === "gcode" ? "gcode" : "3mf",
      bedSize: bedWidth,
    });
    const startsPrint = body.format !== "gcode";
    return NextResponse.json({
      ok: true,
      remote,
      message: startsPrint
        ? `File ${remote} uploaded and the print command was sent to the A1.`
        : `File ${remote} saved to the printer storage. Select it on the printer screen and press Print.`,
    });
  } catch (err) {
    const message = (err instanceof Error ? err.message : String(err)).replace(/\.+$/, "");
    return NextResponse.json(
      {
        error: `Failed: ${message}. Make sure the app is running with npm run dev on a PC on the same LAN as the A1 (LAN mode enabled).`,
      },
      { status: 500 },
    );
  }
}
