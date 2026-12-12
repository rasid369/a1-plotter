import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  published: [] as Array<{ topic: string; payload: Record<string, unknown> }>,
  subscribed: [] as string[],
  connectUrls: [] as string[],
  connectOptions: [] as Array<Record<string, unknown>>,
  uploads: [] as Array<{ name: string; bytes: number }>,
  ftpAccess: [] as Array<Record<string, unknown>>,
  /** Messages the fake printer sends back after the first publish. */
  reply: null as null | Record<string, unknown>,
}));

vi.mock("mqtt", async () => {
  const { EventEmitter } = await import("node:events");

  class FakeClient extends EventEmitter {
    subscribe(topic: string, _opts: unknown, cb: (err: Error | null) => void) {
      state.subscribed.push(topic);
      cb(null);
    }
    publish(
      topic: string,
      payload: string,
      _opts: unknown,
      cb: (err: Error | null) => void,
    ) {
      state.published.push({ topic, payload: JSON.parse(payload) });
      cb(null);
      if (state.reply) {
        const reply = state.reply;
        queueMicrotask(() =>
          this.emit("message", topic.replace("/request", "/report"), Buffer.from(JSON.stringify(reply))),
        );
      }
    }
    end(_force: boolean, _opts?: unknown, cb?: () => void) {
      cb?.();
    }
  }

  return {
    default: {
      connect(url: string, options: Record<string, unknown>) {
        state.connectUrls.push(url);
        state.connectOptions.push(options);
        const client = new FakeClient();
        setTimeout(() => client.emit("connect"), 0);
        return client;
      },
    },
  };
});

vi.mock("basic-ftp", () => ({
  Client: class {
    ftp = { verbose: false };
    async access(options: Record<string, unknown>) {
      state.ftpAccess.push(options);
    }
    async uploadFrom(stream: AsyncIterable<Buffer | string>, name: string) {
      let bytes = 0;
      for await (const chunk of stream) bytes += chunk.length;
      state.uploads.push({ name, bytes });
    }
    close() {}
  },
}));

import {
  assertSafeHost,
  fetchPrinterStatus,
  safeRemoteName,
  sendControl,
  sendJob,
} from "../bambu";

const conn = { host: "192.168.1.50", accessCode: "12345678", serial: "01P00A000000000" };

beforeEach(() => {
  state.published.length = 0;
  state.subscribed.length = 0;
  state.connectUrls.length = 0;
  state.connectOptions.length = 0;
  state.uploads.length = 0;
  state.ftpAccess.length = 0;
  state.reply = null;
});

describe("assertSafeHost", () => {
  it.each(["192.168.1.50", "10.0.0.2", "172.16.5.4", "172.31.255.1", " 192.168.0.1 "])(
    "accepts private LAN address %s",
    (host) => {
      expect(() => assertSafeHost(host)).not.toThrow();
    },
  );

  it.each([
    "",
    "   ",
    "localhost",
    "printer.local",
    "127.0.0.1",
    "169.254.1.1",
    "8.8.8.8",
    "172.15.0.1",
    "172.32.0.1",
    "192.169.0.1",
    "192.168.1.300",
    "192.168.1.50:8883",
    "192.168.1.50/path",
    "user@192.168.1.50",
    "192.168.1",
    "::1",
  ])("rejects %j", (host) => {
    expect(() => assertSafeHost(host)).toThrow();
  });
});

describe("safeRemoteName", () => {
  it("adds the requested suffix and strips an existing one", () => {
    expect(safeRemoteName("job", ".gcode.3mf")).toBe("job.gcode.3mf");
    expect(safeRemoteName("job.gcode.3mf", ".gcode.3mf")).toBe("job.gcode.3mf");
    expect(safeRemoteName("job.gcode", ".gcode")).toBe("job.gcode");
  });

  it("replaces unsafe characters", () => {
    expect(safeRemoteName("my job/../x y", ".gcode")).not.toMatch(/[\\/\s]/);
  });

  it("never starts with a dot", () => {
    expect(safeRemoteName("..hidden", ".gcode")).not.toMatch(/^\./);
  });

  it("falls back to a default name and caps the length", () => {
    expect(safeRemoteName("", ".gcode")).toBe("plotter-job.gcode");
    expect(safeRemoteName("///", ".gcode")).toBe("_.gcode");
    expect(safeRemoteName("a".repeat(500), ".gcode").length).toBe(80 + ".gcode".length);
  });
});

describe("sendControl", () => {
  it.each(["pause", "resume", "stop"] as const)("publishes %s to the printer request topic", async (action) => {
    await sendControl(conn, action);
    expect(state.connectUrls).toEqual(["mqtts://192.168.1.50:8883"]);
    expect(state.subscribed).toEqual([`device/${conn.serial}/report`]);
    expect(state.published).toHaveLength(1);
    expect(state.published[0].topic).toBe(`device/${conn.serial}/request`);
    expect(state.published[0].payload).toEqual({
      print: { sequence_id: "0", command: action, param: "" },
    });
  });

  it("authenticates as bblp with the access code", async () => {
    await sendControl(conn, "pause");
    expect(state.connectOptions[0]).toMatchObject({ username: "bblp", password: "12345678" });
  });

  it("refuses a non-LAN host before connecting", async () => {
    await expect(sendControl({ ...conn, host: "8.8.8.8" }, "stop")).rejects.toThrow();
    expect(state.connectUrls).toHaveLength(0);
  });

  it("refuses a missing access code or an invalid serial", async () => {
    await expect(sendControl({ ...conn, accessCode: " " }, "stop")).rejects.toThrow();
    await expect(sendControl({ ...conn, serial: "bad serial!" }, "stop")).rejects.toThrow();
    expect(state.connectUrls).toHaveLength(0);
  });
});

describe("sendJob", () => {
  const gcode = "; HEADER_BLOCK_START\n; EXECUTABLE_BLOCK_START\nG1 X10 Y10 E.1\nG1 X20 Y10 E.1\n";

  it("uploads a .gcode.3mf over implicit FTPS, then starts it over MQTT", async () => {
    const remote = await sendJob(conn, { gcode, filename: "my plot", format: "3mf", bedSize: 256 });
    expect(remote).toBe("my_plot.gcode.3mf");

    expect(state.ftpAccess).toHaveLength(1);
    expect(state.ftpAccess[0]).toMatchObject({
      host: "192.168.1.50",
      port: 990,
      user: "bblp",
      password: "12345678",
      secure: "implicit",
    });
    expect(state.uploads).toHaveLength(1);
    expect(state.uploads[0].name).toBe("my_plot.gcode.3mf");
    expect(state.uploads[0].bytes).toBeGreaterThan(gcode.length);

    expect(state.published).toHaveLength(1);
    const { print } = state.published[0].payload as { print: Record<string, unknown> };
    expect(print).toMatchObject({
      command: "project_file",
      param: "Metadata/plate_1.gcode",
      subtask_name: "my_plot",
      url: "ftp:///my_plot.gcode.3mf",
      bed_leveling: false,
      timelapse: false,
      use_ams: false,
    });
  });

  it("only uploads raw G-code and does not start a print", async () => {
    const remote = await sendJob(conn, { gcode, filename: "raw.gcode", format: "gcode", bedSize: 256 });
    expect(remote).toBe("raw.gcode");
    expect(state.uploads).toEqual([{ name: "raw.gcode", bytes: Buffer.byteLength(gcode) }]);
    expect(state.published).toHaveLength(0);
    expect(state.connectUrls).toHaveLength(0);
  });

  it("does not touch the network for an invalid host", async () => {
    await expect(
      sendJob({ ...conn, host: "example.com" }, { gcode, filename: "x", format: "3mf", bedSize: 256 }),
    ).rejects.toThrow();
    expect(state.ftpAccess).toHaveLength(0);
    expect(state.connectUrls).toHaveLength(0);
  });
});

describe("fetchPrinterStatus", () => {
  it("requests pushall and summarizes the report", async () => {
    state.reply = {
      print: {
        gcode_state: "RUNNING",
        mc_percent: 42,
        mc_remaining_time: 12,
        layer_num: 1,
        total_layer_num: 1,
        subtask_name: "my_plot",
        gcode_file: "my_plot.gcode.3mf",
        nozzle_temper: 25.5,
        bed_temper: 24,
        wifi_signal: "-50dBm",
        print_error: 0,
        hms: [{}, {}],
      },
    };
    const status = await fetchPrinterStatus(conn);
    expect(state.published[0].payload).toEqual({
      pushing: { sequence_id: "1", command: "pushall" },
    });
    expect(status).toEqual({
      state: "RUNNING",
      percent: 42,
      remainingMin: 12,
      layer: 1,
      totalLayers: 1,
      jobName: "my_plot",
      gcodeFile: "my_plot.gcode.3mf",
      nozzleTemp: 25.5,
      bedTemp: 24,
      wifiSignal: "-50dBm",
      errorCode: 0,
      hmsCount: 2,
    });
  });

  it("falls back to safe defaults for missing fields", async () => {
    state.reply = { print: { gcode_state: "IDLE", bed_temper: 20 } };
    const status = await fetchPrinterStatus(conn);
    expect(status).toMatchObject({
      state: "IDLE",
      percent: null,
      remainingMin: null,
      jobName: "",
      errorCode: 0,
      hmsCount: 0,
    });
  });
});