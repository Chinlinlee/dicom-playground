// 部署 webhook：GitHub push 後 pull + pnpm install + build + 重啟 systemd service。
// 零依賴、不用 shell 字串串接（execFile 參數陣列）。需設定：
//   WEBHOOK_SECRET（比對 header X-Webhook-Secret）、REPO_DIR、SERVICE_NAME
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.WEBHOOK_PORT ?? 4324);
const HOST = process.env.HOST ?? '127.0.0.1';
const SECRET = process.env.WEBHOOK_SECRET ?? '';
const REPO_DIR = process.env.REPO_DIR ?? '/opt/dicom-playground';
const SERVICE_NAME = process.env.SERVICE_NAME ?? 'dicom-playground';

let deploying = false;

async function run(cmd, args) {
  console.log(`[deploy] ${cmd} ${args.join(' ')}`);
  const { stdout, stderr } = await execFileAsync(cmd, args, { cwd: REPO_DIR, maxBuffer: 10 * 1024 * 1024 });
  if (stdout) console.log(stdout.slice(-2000));
  if (stderr) console.error(stderr.slice(-2000));
}

async function deploy() {
  if (deploying) throw new Error('部署進行中，略過本次觸發');
  deploying = true;
  try {
    await run('git', ['pull', '--ff-only']);
    await run('pnpm', ['install', '--frozen-lockfile']);
    await run('pnpm', ['run', 'build']);
    await run('sudo', ['-n', 'systemctl', 'restart', SERVICE_NAME]);
    console.log('[deploy] done');
  } finally {
    deploying = false;
  }
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (req.method !== 'POST' || url.pathname !== '/webhook') {
    res.writeHead(404).end();
    return;
  }
  if (!SECRET || req.headers['x-webhook-secret'] !== SECRET) {
    res.writeHead(401).end();
    return;
  }
  res.writeHead(202, { 'content-type': 'application/json' });
  res.end('{"status":"accepted"}');
  deploy().catch((error) => console.error('[deploy] failed', error));
});

server.listen(PORT, HOST, () => {
  console.log(`dicom-playground webhook listening on ${HOST}:${PORT}`);
});
