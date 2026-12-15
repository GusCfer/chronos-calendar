import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import type {
  TerminalCreateInput,
  TerminalExitEvent,
  TerminalOutputEvent,
  TerminalSessionInfo,
} from '../../shared/types';

interface ManagedSession {
  id: string;
  shell: 'powershell' | 'cmd';
  cwd: string;
  proc: ChildProcessWithoutNullStreams;
}

export class TerminalManager {
  private sessions = new Map<string, ManagedSession>();

  constructor(
    private readonly onOutput: (ev: TerminalOutputEvent) => void,
    private readonly onExit: (ev: TerminalExitEvent) => void
  ) {}

  create(input?: TerminalCreateInput): TerminalSessionInfo {
    const id = crypto.randomUUID();
    const shell = input?.shell ?? 'powershell';
    let cwd = input?.cwd?.trim() || os.homedir();
    if (!fs.existsSync(cwd)) {
      cwd = os.homedir();
    }

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      TERM: 'xterm-256color',
      FORCE_COLOR: '1',
    };

    const proc =
      shell === 'cmd'
        ? spawn('cmd.exe', ['/K', 'chcp 65001 > nul'], {
            cwd,
            env,
            windowsHide: true,
          })
        : spawn(
            'powershell.exe',
            [
              '-NoLogo',
              '-NoExit',
              '-NoProfile',
              '-ExecutionPolicy',
              'Bypass',
              '-Command',
              '-',
            ],
            {
              cwd,
              env,
              windowsHide: true,
            }
          );

    const session: ManagedSession = { id, shell, cwd, proc };
    this.sessions.set(id, session);

    if (shell === 'powershell') {
      // Configure UTF-8 output encoding silently so accents render cleanly
      proc.stdin.write(
        '[Console]::InputEncoding = [System.Text.Encoding]::UTF8; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8\r\n'
      );
      this.onOutput({
        id,
        stream: 'system',
        data: `PowerShell iniciado em ${cwd}\n`,
      });
    } else {
      this.onOutput({
        id,
        stream: 'system',
        data: `Prompt de Comando (CMD) iniciado em ${cwd}\n`,
      });
    }

    proc.stdout.setEncoding('utf8');
    proc.stderr.setEncoding('utf8');

    proc.stdout.on('data', (chunk: string) => {
      this.onOutput({ id, stream: 'stdout', data: chunk });
    });

    proc.stderr.on('data', (chunk: string) => {
      this.onOutput({ id, stream: 'stderr', data: chunk });
    });

    proc.on('close', (code) => {
      this.sessions.delete(id);
      this.onExit({ id, code });
    });

    proc.on('error', (err) => {
      this.onOutput({
        id,
        stream: 'stderr',
        data: `\n[Erro no terminal]: ${err.message}\n`,
      });
    });

    return {
      id,
      shell,
      cwd,
      pid: proc.pid,
    };
  }

  write(id: string, input: string): boolean {
    const session = this.sessions.get(id);
    if (!session || session.proc.killed || !session.proc.stdin.writable) {
      return false;
    }
    session.proc.stdin.write(input);
    return true;
  }

  interrupt(id: string): boolean {
    const session = this.sessions.get(id);
    if (!session || session.proc.killed) return false;
    try {
      session.proc.stdin.write('\x03');
      return true;
    } catch {
      return false;
    }
  }

  kill(id: string): boolean {
    const session = this.sessions.get(id);
    if (!session) return false;
    this.sessions.delete(id);
    try {
      if (process.platform === 'win32' && session.proc.pid) {
        spawn('taskkill', ['/PID', String(session.proc.pid), '/T', '/F'], {
          windowsHide: true,
        });
      } else {
        session.proc.kill('SIGTERM');
      }
    } catch {
      // ignore
    }
    return true;
  }

  killAll(): void {
    for (const id of Array.from(this.sessions.keys())) {
      this.kill(id);
    }
  }
}
