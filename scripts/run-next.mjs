import { spawn } from "node:child_process";
import { createWriteStream, cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
const standaloneDir = path.join(root, ".next", "standalone");
const serverFile = path.join(standaloneDir, "server.js");
const requested = process.argv.slice(2);
const mode = requested[0] === "next" ? requested[1] : requested[0];
let port = String(process.env.PORT || 3000);

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!["dev", "build", "start"].includes(mode)) {
  fail("Usage: node scripts/run-next.mjs next <dev|build|start>");
}

if (!existsSync(nextBin)) {
  fail("Next.js is not installed. Run npm install first.");
}

function run(command, args, { env = process.env, logFile } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [command, ...args], {
      cwd: root,
      env,
      stdio: logFile ? ["inherit", "pipe", "pipe"] : "inherit",
    });

    const log = logFile ? createWriteStream(path.join(root, logFile), { flags: "w" }) : null;
    if (log) {
      log.on("error", () => {});
      child.stdout.on("data", (chunk) => {
        process.stdout.write(chunk);
        log.write(chunk);
      });
      child.stderr.on("data", (chunk) => {
        process.stderr.write(chunk);
        log.write(chunk);
      });
    }

    let stopping = false;
    const forward = (signal) => {
      if (stopping) {
        child.kill("SIGKILL");
        return;
      }
      stopping = true;
      child.kill(signal);
    };
    const onSigint = () => forward("SIGINT");
    const onSigterm = () => forward("SIGTERM");
    process.on("SIGINT", onSigint);
    process.on("SIGTERM", onSigterm);

    let settled = false;
    const settle = async (code, signal) => {
      if (settled) return;
      settled = true;
      process.off("SIGINT", onSigint);
      process.off("SIGTERM", onSigterm);
      if (log) await new Promise((done) => log.end(done));
      resolve({ code, signal });
    };

    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      process.off("SIGINT", onSigint);
      process.off("SIGTERM", onSigterm);
      if (log) log.end();
      reject(error);
    });
    child.on("close", (code, signal) => {
      void settle(code, signal);
    });
  });
}

function copyStandaloneAssets() {
  if (!existsSync(standaloneDir)) return;

  const copies = [
    [path.join(root, ".next", "static"), path.join(standaloneDir, ".next", "static")],
    [path.join(root, "public"), path.join(standaloneDir, "public")],
  ];

  for (const [source, target] of copies) {
    if (!existsSync(source)) continue;
    rmSync(target, { recursive: true, force: true });
    mkdirSync(path.dirname(target), { recursive: true });
    cpSync(source, target, { recursive: true });
  }
}

function fileUrlForStandalone(raw) {
  if (!raw.startsWith("file:")) return raw;

  const queryIndex = raw.indexOf("?");
  const pathPart = queryIndex === -1 ? raw.slice(5) : raw.slice(5, queryIndex);
  const suffix = queryIndex === -1 ? "" : raw.slice(queryIndex);
  if (!pathPart || pathPart.startsWith("/") || pathPart.startsWith("//") || /^[A-Za-z]:[\\/]/.test(pathPart)) {
    return raw;
  }

  const target = path.resolve(path.join(root, "prisma"), pathPart);
  const schemaDir = path.join(standaloneDir, "prisma");
  const relative = path.relative(schemaDir, target);
  if (!relative || path.isAbsolute(relative)) {
    return `file:${target.replace(/\\/g, "/")}${suffix}`;
  }
  return `file:${relative.replace(/\\/g, "/")}${suffix}`;
}

function loadRootEnv() {
  const { loadEnvConfig } = nextEnv;
  loadEnvConfig(root, false, { info() {}, error: (message) => console.error(message) });
  port = String(process.env.PORT || 3000);

  if (process.env.DATABASE_URL) {
    process.env.DATABASE_URL = fileUrlForStandalone(process.env.DATABASE_URL.trim());
  }
  const vaultRoot = (process.env.VAULT_ROOT ?? "").trim();
  process.env.VAULT_ROOT = vaultRoot ? path.resolve(root, vaultRoot) : path.join(root, "vault");
}

let nextEnv;
let result;
try {
  if (mode === "dev") {
    result = await run(nextBin, ["dev", "-p", port], { logFile: "dev.log" });
  } else if (mode === "build") {
    result = await run(nextBin, ["build"], { env: { ...process.env, NODE_ENV: "production" } });
    if (result.code === 0) copyStandaloneAssets();
  } else {
    if (!existsSync(serverFile)) {
      fail("No production build found. Run npm run build first.");
    }
    nextEnv = (await import("@next/env")).default;
    loadRootEnv();
    const host = process.env.HOST || "127.0.0.1";
    console.log(`Starting production server at http://${host === "0.0.0.0" ? "localhost" : host}:${port}`);
    result = await run(serverFile, [], {
      env: { ...process.env, NODE_ENV: "production", PORT: port, HOSTNAME: host },
      logFile: "server.log",
    });
  }
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}

if (result.signal) {
  process.exitCode = result.signal === "SIGINT" ? 130 : result.signal === "SIGTERM" ? 143 : 1;
} else {
  process.exitCode = result.code ?? 0;
}
