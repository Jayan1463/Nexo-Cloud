#!/usr/bin/env node
const fs = require('fs');
const os = require('os');
const net = require('net');
const zlib = require('zlib');
const { execFile } = require('child_process');

const API_URL = process.env.NEXO_API_URL || 'https://nexo-cloud.vercel.app';
const API_KEY = process.env.NEXO_API_KEY;
const SERVER_ID = process.env.NEXO_SERVER_ID || os.hostname();
const INTERVAL_MS = Number(process.env.NEXO_INTERVAL_MS || 15000);

if (!API_KEY) {
  console.error('NEXO_API_KEY is required.');
  process.exit(1);
}

function run(command, args) {
  return new Promise((resolve) => {
    execFile(command, args, { timeout: 5000 }, (error, stdout) => {
      if (error) return resolve('');
      resolve(String(stdout || '').trim());
    });
  });
}

function cpuSnapshot() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total += Object.values(cpu.times).reduce((sum, value) => sum + value, 0);
  }
  return { idle, total };
}

let lastCpu = cpuSnapshot();
let lastNetwork = null;
let lastDisk = null;

async function diskUsage() {
  if (process.platform === 'win32') {
    const output = await run('wmic', ['logicaldisk', 'get', 'size,freespace,caption']);
    const rows = output.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(1);
    const first = rows.map(line => line.split(/\s+/)).find(parts => parts.length >= 3);
    if (!first) return { diskPercent: 0 };
    const free = Number(first[1]);
    const size = Number(first[2]);
    return { diskPercent: size ? Math.max(0, Math.min(100, ((size - free) / size) * 100)) : 0 };
  }
  const output = await run('df', ['-kP', '/']);
  const row = output.split(/\r?\n/)[1];
  if (!row) return { diskPercent: 0 };
  const parts = row.trim().split(/\s+/);
  return { diskPercent: Number(String(parts[4] || '0').replace('%', '')) || 0 };
}

async function diskCounters() {
  if (process.platform === 'linux') {
    const stat = await fs.promises.readFile('/proc/diskstats', 'utf8').catch(() => '');
    const totals = stat.split('\n').reduce((acc, line) => {
      const p = line.trim().split(/\s+/);
      if (p.length < 14 || /loop|ram/.test(p[2])) return acc;
      acc.read += Number(p[5] || 0) * 512;
      acc.write += Number(p[9] || 0) * 512;
      acc.ioMs += Number(p[12] || 0);
      return acc;
    }, { read: 0, write: 0, ioMs: 0 });
    const now = Date.now();
    const previous = lastDisk;
    lastDisk = { ...totals, now };
    if (!previous) return { diskRead: 0, diskWrite: 0, diskLatency: 0, diskIops: 0 };
    const seconds = Math.max((now - previous.now) / 1000, 1);
    return {
      diskRead: Math.max(0, (totals.read - previous.read) / seconds / 1024 / 1024),
      diskWrite: Math.max(0, (totals.write - previous.write) / seconds / 1024 / 1024),
      diskLatency: Math.max(0, (totals.ioMs - previous.ioMs) / seconds),
      diskIops: 0,
    };
  }
  return { diskRead: 0, diskWrite: 0, diskLatency: 0, diskIops: 0 };
}

async function networkCounters() {
  const interfaces = os.networkInterfaces();
  const names = Object.keys(interfaces).filter(name => !interfaces[name]?.some(addr => addr.internal));
  let rx = 0;
  let tx = 0;
  if (process.platform === 'linux') {
    const dev = await fs.promises.readFile('/proc/net/dev', 'utf8').catch(() => '');
    for (const line of dev.split('\n')) {
      const [namePart, dataPart] = line.split(':');
      if (!namePart || !dataPart) continue;
      const name = namePart.trim();
      if (!names.includes(name)) continue;
      const fields = dataPart.trim().split(/\s+/).map(Number);
      rx += fields[0] || 0;
      tx += fields[8] || 0;
    }
  }
  const now = Date.now();
  const previous = lastNetwork;
  lastNetwork = { rx, tx, now };
  if (!previous) return { networkIn: 0, networkOut: 0 };
  const seconds = Math.max((now - previous.now) / 1000, 1);
  return {
    networkIn: Math.max(0, (rx - previous.rx) / seconds / 1024 / 1024),
    networkOut: Math.max(0, (tx - previous.tx) / seconds / 1024 / 1024),
  };
}

async function openPorts() {
  const command = process.platform === 'win32' ? 'netstat' : 'ss';
  const args = process.platform === 'win32' ? ['-ano'] : ['-tuln'];
  const output = await run(command, args);
  const ports = new Set();
  for (const match of output.matchAll(/[:.](\d+)\s/g)) {
    const port = Number(match[1]);
    if (port > 0 && port < 65536) ports.add(port);
  }
  return Array.from(ports).slice(0, 200);
}

async function runningServices() {
  if (process.platform === 'win32') {
    const output = await run('powershell.exe', ['-NoProfile', '-Command', 'Get-Service | Where-Object {$_.Status -eq "Running"} | Select-Object -ExpandProperty Name']);
    return output.split(/\r?\n/).filter(Boolean).slice(0, 200);
  }
  const output = await run('systemctl', ['list-units', '--type=service', '--state=running', '--no-legend', '--no-pager']);
  return output.split(/\r?\n/).map(line => line.split(/\s+/)[0]).filter(Boolean).slice(0, 200);
}

async function activeConnections() {
  const output = await run(process.platform === 'win32' ? 'netstat' : 'ss', process.platform === 'win32' ? ['-ano'] : ['-tan']);
  return output.split(/\r?\n/).filter(line => /ESTABLISHED/i.test(line)).length;
}

async function processCount() {
  if (process.platform === 'win32') {
    const output = await run('wmic', ['process', 'get', 'processid']);
    return Math.max(0, output.split(/\r?\n/).filter(line => /^\d+$/.test(line.trim())).length);
  }
  const output = await run('ps', ['-e', '-o', 'pid=']);
  return output.split(/\r?\n/).filter(Boolean).length;
}

async function collectMetrics() {
  const currentCpu = cpuSnapshot();
  const idleDelta = currentCpu.idle - lastCpu.idle;
  const totalDelta = currentCpu.total - lastCpu.total;
  lastCpu = currentCpu;

  const memTotal = os.totalmem();
  const memFree = os.freemem();
  const [disk, diskIo, network, ports, services, connections, processes] = await Promise.all([
    diskUsage(),
    diskCounters(),
    networkCounters(),
    openPorts(),
    runningServices(),
    activeConnections(),
    processCount(),
  ]);

  return {
    serverId: SERVER_ID,
    cpuPercent: totalDelta ? Math.max(0, Math.min(100, 100 - (idleDelta / totalDelta) * 100)) : 0,
    memoryPercent: memTotal ? ((memTotal - memFree) / memTotal) * 100 : 0,
    ...disk,
    ...diskIo,
    ...network,
    activeConnections: connections,
    processCount: processes,
    uptime: os.uptime(),
    loadAverage: os.loadavg(),
    openPorts: ports,
    runningServices: services,
    agent: {
      id: SERVER_ID,
      platform: process.platform,
      hostname: os.hostname(),
      version: '1.0.0',
    },
    timestamp: new Date().toISOString(),
  };
}

async function postJson(path, payload, attempts = 3) {
  const body = zlib.gzipSync(Buffer.from(JSON.stringify(payload)));
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(`${API_URL.replace(/\/$/, '')}${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${API_KEY}`,
          'Content-Type': 'application/json',
          'Content-Encoding': 'gzip',
        },
        body,
      });
      if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
      return await response.json();
    } catch (error) {
      lastError = error;
      await new Promise(resolve => setTimeout(resolve, attempt * 1500));
    }
  }
  throw lastError;
}

async function tick() {
  const metrics = await collectMetrics();
  await postJson('/api/metrics', metrics);
  console.log(`[${new Date().toISOString()}] sent cpu=${metrics.cpuPercent.toFixed(1)} memory=${metrics.memoryPercent.toFixed(1)}`);
}

tick().catch(error => console.error('initial telemetry failed', error.message));
setInterval(() => tick().catch(error => console.error('telemetry failed', error.message)), INTERVAL_MS);
