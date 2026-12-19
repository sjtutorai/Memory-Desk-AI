import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import { HindsightClient } from '@vectorize-io/hindsight-client';

const DEFAULT_LOCAL_URL = 'http://127.0.0.1:8888';
const HINDSIGHT_BIN = '/opt/hindsight-venv/bin/hindsight-api';
const HINDSIGHT_PYTHON = '/opt/hindsight-venv/bin/python';
const HINDSIGHT_DATA_DIR = process.env.HINDSIGHT_DATA_DIR || '/var/lib/hindsight/pg0';

let childProcess: ChildProcess | null = null;
let startPromise: Promise<boolean> | null = null;
let cachedClient: HindsightClient | null = null;
let lastStartupError: string | null = null;

export function getHindsightBaseUrl(): string {
  return (process.env.HINDSIGHT_API_URL || DEFAULT_LOCAL_URL).replace(/\/$/, '');
}

export function getHindsightClient(): HindsightClient {
  if (!cachedClient) {
    const baseUrl = getHindsightBaseUrl();
    const apiKey = process.env.HINDSIGHT_API_KEY || undefined;
    cachedClient = new HindsightClient({
      baseUrl,
      apiKey,
      maxAttempts: 2,
    });
  }
  return cachedClient;
}

export async function checkHindsightHealth(): Promise<{
  healthy: boolean;
  baseUrl: string;
  mode: 'external' | 'embedded';
  version?: string;
  error?: string;
}> {
  const baseUrl = getHindsightBaseUrl();
  const mode = process.env.HINDSIGHT_API_URL ? 'external' : 'embedded';
  try {
    const res = await fetch(`${baseUrl}/health`, {
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) {
      return {
        healthy: false,
        baseUrl,
        mode,
        error: `HTTP ${res.status}`,
      };
    }
    let version = '1.3.2';
    try {
      const verRes = await fetch(`${baseUrl}/version`, {
        signal: AbortSignal.timeout(2000),
      });
      if (verRes.ok) {
        const verJson = (await verRes.json()) as { api_version?: string; version?: string };
        version = verJson.api_version || verJson.version || version;
      }
    } catch {
      // Version endpoint optional
    }
    return { healthy: true, baseUrl, mode, version };
  } catch (err) {
    return {
      healthy: false,
      baseUrl,
      mode,
      error: lastStartupError || (err instanceof Error ? err.message : 'Unreachable'),
    };
  }
}

export async function ensureHindsightRunning(): Promise<boolean> {
  const current = await checkHindsightHealth();
  if (current.healthy) {
    return true;
  }

  // If external HINDSIGHT_API_URL is configured, do not spawn local daemon
  if (process.env.HINDSIGHT_API_URL) {
    lastStartupError = `External Hindsight server at ${process.env.HINDSIGHT_API_URL} is not reachable.`;
    return false;
  }

  if (startPromise) {
    return startPromise;
  }

  startPromise = (async () => {
    try {
      if (!fs.existsSync(HINDSIGHT_BIN)) {
        lastStartupError = 'Embedded Hindsight binary not found at /opt/hindsight-venv/bin/hindsight-api';
        return false;
      }

      const geminiKey = process.env.GEMINI_API_KEY || '';
      const llmModel = process.env.HINDSIGHT_LLM_MODEL || 'gemini-3.5-flash-lite';

      if (!geminiKey) {
        lastStartupError = 'GEMINI_API_KEY is required to run the Hindsight memory engine.';
        return false;
      }

      const envVars: Record<string, string> = {
        HINDSIGHT_API_DATABASE_URL: 'pg0://hindsight:hindsight@memorydesk',
        HINDSIGHT_API_LLM_PROVIDER: 'gemini',
        HINDSIGHT_API_LLM_API_KEY: geminiKey,
        HINDSIGHT_API_LLM_MODEL: llmModel,
        HINDSIGHT_API_LLM_MAX_CONCURRENT: '2',
        HINDSIGHT_API_LLM_MAX_RETRIES: '5',
        HINDSIGHT_API_LLM_INITIAL_BACKOFF: '2.0',
        HINDSIGHT_API_LLM_MAX_BACKOFF: '16.0',
        HINDSIGHT_API_EMBEDDINGS_PROVIDER: 'google',
        HINDSIGHT_API_EMBEDDINGS_GEMINI_API_KEY: geminiKey,
        HINDSIGHT_API_RERANKER_PROVIDER: 'rrf',
        HINDSIGHT_API_HOST: '127.0.0.1',
        HINDSIGHT_API_PORT: '8888',
        HINDSIGHT_API_LOG_LEVEL: 'info',
      };

      const envAssignments = Object.entries(envVars)
        .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
        .join(' ');

      const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
      if (isRoot) {
        childProcess = spawn(
          'su',
          ['-s', '/bin/bash', 'hindsight', '-c', `env ${envAssignments} ${HINDSIGHT_BIN}`],
          { stdio: ['ignore', 'pipe', 'pipe'] }
        );
      } else {
        childProcess = spawn(HINDSIGHT_BIN, [], {
          env: { ...process.env, ...envVars },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      }

      childProcess.stdout?.on('data', (chunk: Buffer) => {
        const line = chunk.toString().trim();
        if (line && !line.includes('GET /health')) {
          console.log(`[hindsight] ${line.slice(0, 300)}`);
        }
      });

      childProcess.stderr?.on('data', (chunk: Buffer) => {
        const line = chunk.toString().trim();
        if (line) {
          console.warn(`[hindsight:err] ${line.slice(0, 300)}`);
        }
      });

      childProcess.on('exit', (code) => {
        console.warn(`[hindsight] process exited with code ${code}`);
        childProcess = null;
        startPromise = null;
      });

      // Wait up to 90 seconds for pg0 + Alembic migrations + FastAPI startup
      const deadline = Date.now() + 90_000;
      while (Date.now() < deadline) {
        const health = await checkHindsightHealth();
        if (health.healthy) {
          lastStartupError = null;
          console.log(`[hindsight] Connected to official Hindsight API v${health.version} at ${health.baseUrl}`);
          return true;
        }
        await new Promise((r) => setTimeout(r, 1000));
      }

      lastStartupError = 'Timed out waiting for Hindsight API /health endpoint.';
      return false;
    } catch (err) {
      lastStartupError = err instanceof Error ? err.message : 'Failed to start Hindsight API';
      return false;
    }
  })();

  return startPromise;
}

export async function stopHindsightServer(): Promise<void> {
  if (childProcess) {
    try {
      childProcess.kill('SIGTERM');
    } catch {
      // ignore
    }
    childProcess = null;
  }
  if (!process.env.HINDSIGHT_API_URL && fs.existsSync(HINDSIGHT_PYTHON)) {
    const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
    const stopCmd = `${HINDSIGHT_PYTHON} -c "import pg0; pg0.Pg0(name='memorydesk').stop()"`;
    try {
      const stopper = isRoot
        ? spawn('su', ['-s', '/bin/bash', 'hindsight', '-c', stopCmd], { stdio: 'ignore' })
        : spawn(HINDSIGHT_PYTHON, ['-c', "import pg0; pg0.Pg0(name='memorydesk').stop()"], { stdio: 'ignore' });
      await new Promise<void>((resolve) => {
        stopper.on('exit', () => resolve());
        setTimeout(resolve, 3000);
      });
    } catch {
      // ignore
    }
  }
}
