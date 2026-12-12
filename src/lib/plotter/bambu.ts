import { Client } from "basic-ftp";
import mqtt, { type MqttClient } from "mqtt";
import { Readable } from "node:stream";
import { buildGcode3mf } from "./gcode-3mf";

export type BambuConnection = {
  host: string;
  accessCode: string;
  serial: string;
};

/** LAN print helpers. Only imported when local development enables /api/print. */

export function assertSafeHost(host: string) {
  const h = host.trim().toLowerCase();
  if (!h) throw new Error("Printer IP is required.");
  if (/[\\/\s@:]/.test(h)) {
    throw new Error("Invalid printer host.");
  }

  // Printer lives on the user's LAN only, never loopback or link-local.
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) {
    throw new Error("Use the printer's LAN IPv4 address (for example 192.168.1.50).");
  }
  const octets = m.slice(1).map(Number);
  if (octets.some((n) => n > 255)) throw new Error("Invalid IP address.");
  const [a, b] = octets;
  const privateLan =
    a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
  if (!privateLan) {
    throw new Error("Only private LAN IPs (10/8, 172.16-31, 192.168/16) are allowed.");
  }
}

function assertConn(conn: BambuConnection, needSerial = true) {
  assertSafeHost(conn.host);
  if (!conn.accessCode.trim()) throw new Error("Printer access code is required.");
  if (needSerial && !/^[A-Za-z0-9]{6,32}$/.test(conn.serial.trim())) {
    throw new Error("Invalid printer serial (letters and digits, shown on the printer screen).");
  }
}

export function safeRemoteName(name: string, suffix: ".gcode" | ".gcode.3mf"): string {
  const base = name
    .replace(/\.gcode(\.3mf)?$/i, "")
    .replace(/[^\w.\-]+/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 80);
  return `${base || "plotter-job"}${suffix}`;
}

/* ---------- FTPS ---------- */

export async function uploadViaFtps(
  conn: BambuConnection,
  remoteName: string,
  data: Buffer | string,
): Promise<void> {
  assertConn(conn, false);
  const client = new Client(30_000);
  client.ftp.verbose = false;
  try {
    await client.access({
      host: conn.host.trim(),
      port: 990,
      user: "bblp",
      password: conn.accessCode.trim(),
      secure: "implicit",
      // Bambu printers present a self-signed certificate on the LAN.
      secureOptions: { rejectUnauthorized: false },
    });
    await client.uploadFrom(Readable.from([data]), remoteName);
  } finally {
    client.close();
  }
}

/* ---------- MQTT ---------- */

type MqttSession = {
  client: MqttClient;
  request: (payload: unknown) => Promise<void>;
  onReport: (fn: (msg: Record<string, unknown>) => void) => void;
};

async function withMqtt<T>(
  conn: BambuConnection,
  run: (s: MqttSession) => Promise<T>,
  timeoutMs = 15_000,
): Promise<T> {
  assertConn(conn);
  const serial = conn.serial.trim();
  const client = mqtt.connect(`mqtts://${conn.host.trim()}:8883`, {
    username: "bblp",
    password: conn.accessCode.trim(),
    rejectUnauthorized: false,
    connectTimeout: 10_000,
    reconnectPeriod: 0,
    protocolVersion: 4,
    clientId: `a1-plotter-${Math.random().toString(16).slice(2, 10)}`,
  });

  client.on("error", () => {});

  const listeners: Array<(msg: Record<string, unknown>) => void> = [];
  client.on("message", (_topic, payload) => {
    try {
      const parsed = JSON.parse(payload.toString()) as Record<string, unknown>;
      listeners.forEach((l) => l(parsed));
    } catch {
      /* ignore malformed frames */
    }
  });

  const session: MqttSession = {
    client,
    onReport: (fn) => listeners.push(fn),
    request: (payload) =>
      new Promise<void>((resolve, reject) => {
        client.publish(`device/${serial}/request`, JSON.stringify(payload), { qos: 0 }, (err) =>
          err ? reject(err) : resolve(),
        );
      }),
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("MQTT connection to the printer timed out.")), timeoutMs);
      client.once("error", (err) => reject(err instanceof Error ? err : new Error(String(err))));
      client.once("connect", () => {
        client.subscribe(`device/${serial}/report`, { qos: 0 }, (err) =>
          err ? reject(err) : resolve(),
        );
      });
    });
    return await Promise.race([
      run(session),
      new Promise<never>((_, reject) => {
        clearTimeout(timer);
        timer = setTimeout(() => reject(new Error("The printer did not acknowledge the command. Check the printer screen: the file may already be uploaded and the print started")), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    await new Promise<void>((resolve) => {
      const guard = setTimeout(() => {
        client.end(true);
        resolve();
      }, 1_500);
      client.end(false, {}, () => {
        clearTimeout(guard);
        resolve();
      });
    });
  }
}

/* ---------- status ---------- */

export type PrinterStatus = {
  state: string;
  percent: number | null;
  remainingMin: number | null;
  layer: number | null;
  totalLayers: number | null;
  jobName: string;
  gcodeFile: string;
  nozzleTemp: number | null;
  bedTemp: number | null;
  wifiSignal: string;
  errorCode: number;
  hmsCount: number;
};

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function summarize(print: Record<string, unknown>): PrinterStatus {
  return {
    state: typeof print.gcode_state === "string" ? print.gcode_state : "UNKNOWN",
    percent: num(print.mc_percent),
    remainingMin: num(print.mc_remaining_time),
    layer: num(print.layer_num),
    totalLayers: num(print.total_layer_num),
    jobName: typeof print.subtask_name === "string" ? print.subtask_name : "",
    gcodeFile: typeof print.gcode_file === "string" ? print.gcode_file : "",
    nozzleTemp: num(print.nozzle_temper),
    bedTemp: num(print.bed_temper),
    wifiSignal: typeof print.wifi_signal === "string" ? print.wifi_signal : "",
    errorCode: num(print.print_error) ?? 0,
    hmsCount: Array.isArray(print.hms) ? print.hms.length : 0,
  };
}

export async function fetchPrinterStatus(conn: BambuConnection): Promise<PrinterStatus> {
  return withMqtt(
    conn,
    (s) =>
      new Promise<PrinterStatus>((resolve, reject) => {
        const merged: Record<string, unknown> = {};
        let settle: ReturnType<typeof setTimeout> | undefined;
        const finish = () => {
          clearTimeout(settle);
          if (typeof merged.gcode_state === "string") resolve(summarize(merged));
          else reject(new Error("The printer sent no status. Check the serial and access code."));
        };
        s.onReport((msg) => {
          const print = msg.print;
          if (print && typeof print === "object") {
            Object.assign(merged, print);
            if (typeof merged.gcode_state === "string" && merged.bed_temper !== undefined) {
              clearTimeout(settle);
              settle = setTimeout(finish, 250);
            }
          }
        });
        s.request({ pushing: { sequence_id: "1", command: "pushall" } }).catch(reject);
        settle = setTimeout(finish, 7_000);
      }),
    10_000,
  );
}

/* ---------- commands ---------- */

export type PrintControl = "pause" | "resume" | "stop";

export async function sendControl(conn: BambuConnection, action: PrintControl): Promise<void> {
  await withMqtt(conn, (s) =>
    s.request({ print: { sequence_id: "0", command: action, param: "" } }),
  );
}

export type SendJobOptions = {
  gcode: string;
  filename: string;
  format: "3mf" | "gcode";
  bedSize: number;
};

/**
 * Uploads the job over FTPS. A .gcode.3mf is then started over MQTT; raw G-code is only stored
 * on the printer and has to be started from its screen. Returns the remote file name.
 */
export async function sendJob(conn: BambuConnection, opts: SendJobOptions): Promise<string> {
  assertConn(conn);
  if (opts.format === "3mf") {
    const remote = safeRemoteName(opts.filename, ".gcode.3mf");
    const data = Buffer.from(buildGcode3mf({ gcode: opts.gcode, bedSize: opts.bedSize }));
    await uploadViaFtps(conn, remote, data);
    await withMqtt(conn, (s) =>
      s.request({
        print: {
          sequence_id: "0",
          command: "project_file",
          param: "Metadata/plate_1.gcode",
          project_id: "0",
          profile_id: "0",
          task_id: "0",
          subtask_id: "0",
          subtask_name: remote.replace(/\.gcode\.3mf$/, ""),
          url: `ftp:///${remote}`,
          md5: "",
          timelapse: false,
          bed_type: "auto",
          bed_leveling: false,
          flow_cali: false,
          vibration_cali: false,
          layer_inspect: false,
          use_ams: false,
        },
      }),
    );
    return remote;
  }
  const remote = safeRemoteName(opts.filename, ".gcode");
  await uploadViaFtps(conn, remote, opts.gcode);
  return remote;
}
