import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';

export interface EmbeddedGoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  source: 'env' | 'bundled-json' | 'userdata-json' | 'settings';
}

interface RawGoogleJson {
  installed?: { client_id?: string; client_secret?: string };
  web?: { client_id?: string; client_secret?: string };
  client_id?: string;
  client_secret?: string;
  clientId?: string;
  clientSecret?: string;
}

export function parseGoogleCredentialsJson(rawText: string): {
  clientId: string;
  clientSecret: string;
} | null {
  try {
    const parsed = JSON.parse(rawText) as RawGoogleJson;
    const block = parsed.installed ?? parsed.web ?? parsed;
    const clientId = (
      (block as { client_id?: string; clientId?: string }).client_id ??
      (block as { clientId?: string }).clientId ??
      ''
    ).trim();
    const clientSecret = (
      (block as { client_secret?: string; clientSecret?: string }).client_secret ??
      (block as { clientSecret?: string }).clientSecret ??
      ''
    ).trim();

    if (!clientId) return null;
    return { clientId, clientSecret };
  } catch {
    return null;
  }
}

function getCandidateJsonPaths(): Array<{
  filePath: string;
  source: 'userdata-json' | 'bundled-json';
}> {
  const paths: Array<{ filePath: string; source: 'userdata-json' | 'bundled-json' }> = [];

  try {
    paths.push({
      filePath: path.join(app.getPath('userData'), 'chronos-data', 'google-oauth.json'),
      source: 'userdata-json',
    });
  } catch {
    // ignore if app not ready
  }

  // Project root / packaged app root (dist-electron/main/sync -> ../../../google-oauth.json)
  paths.push({
    filePath: path.resolve(__dirname, '../../../google-oauth.json'),
    source: 'bundled-json',
  });

  if (process.resourcesPath) {
    paths.push({
      filePath: path.join(process.resourcesPath, 'google-oauth.json'),
      source: 'bundled-json',
    });
  }

  return paths;
}

function loadDotEnvIfPresent(): Record<string, string> {
  const result: Record<string, string> = {};
  const envPath = path.resolve(__dirname, '../../../.env');
  if (!fs.existsSync(envPath)) return result;
  try {
    const lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      result[key] = val;
    }
  } catch {
    // ignore
  }
  return result;
}

export function resolveGoogleOAuthConfig(fallback?: {
  clientId?: string;
  clientSecret?: string;
}): EmbeddedGoogleOAuthConfig | null {
  // 1. Environment variables / .env
  const dotEnv = loadDotEnvIfPresent();
  const envClientId = (
    process.env.CHRONOS_GOOGLE_CLIENT_ID ??
    dotEnv.CHRONOS_GOOGLE_CLIENT_ID ??
    ''
  ).trim();
  const envClientSecret = (
    process.env.CHRONOS_GOOGLE_CLIENT_SECRET ??
    dotEnv.CHRONOS_GOOGLE_CLIENT_SECRET ??
    ''
  ).trim();

  if (envClientId) {
    return {
      clientId: envClientId,
      clientSecret: envClientSecret,
      source: 'env',
    };
  }

  // 2. Embedded or imported Google Cloud JSON (client_secret_*.json saved as google-oauth.json)
  for (const candidate of getCandidateJsonPaths()) {
    if (!fs.existsSync(candidate.filePath)) continue;
    try {
      const parsed = parseGoogleCredentialsJson(fs.readFileSync(candidate.filePath, 'utf-8'));
      if (parsed) {
        return {
          clientId: parsed.clientId,
          clientSecret: parsed.clientSecret,
          source: candidate.source,
        };
      }
    } catch {
      // ignore invalid file
    }
  }

  // 3. Stored settings fallback
  if (fallback?.clientId?.trim()) {
    return {
      clientId: fallback.clientId.trim(),
      clientSecret: (fallback.clientSecret ?? '').trim(),
      source: 'settings',
    };
  }

  return null;
}

export function saveBundledGoogleJson(rawContent: string): {
  ok: boolean;
  error?: string;
} {
  const parsed = parseGoogleCredentialsJson(rawContent);
  if (!parsed) {
    return {
      ok: false,
      error:
        'Arquivo JSON inválido. Use o arquivo baixado do Google Cloud Console (Credenciais OAuth 2.0 → Aplicativo para computador).',
    };
  }

  // Save in userData (works both in dev and packaged exe) and in project root if writable
  const userDataDir = path.join(app.getPath('userData'), 'chronos-data');
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.writeFileSync(path.join(userDataDir, 'google-oauth.json'), rawContent, 'utf-8');

  try {
    const projectRootJson = path.resolve(__dirname, '../../../google-oauth.json');
    fs.writeFileSync(projectRootJson, rawContent, 'utf-8');
  } catch {
    // Ignore if packaged in read-only directory
  }

  return { ok: true };
}
