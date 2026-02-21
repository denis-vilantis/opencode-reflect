import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { log } from "../utils/log";
import { getErrorMessage } from "../utils/error";
import { DEFAULT_PATHS } from "../config/paths";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface SessionFile {
  sessionId: string;
  projectHash: string;
  filePath: string;
  /** Last modification time — represents when the session was last active */
  lastModified: number;
  size: number;
}

export interface DiscoveryOptions {
  since?: Date;
  until?: Date;
  projectHash?: string;
}

export class SessionDiscovery {
  private readonly sessionDir: string;

  constructor(sessionDir?: string) {
    this.sessionDir = sessionDir || DEFAULT_PATHS.SESSION_DIR;
  }

  async find(options: DiscoveryOptions = {}): Promise<SessionFile[]> {
    const sessions: SessionFile[] = [];

    try {
      const projectDirs = await readdir(this.sessionDir);

      for (const projectHash of projectDirs) {
        if (options.projectHash && projectHash !== options.projectHash) {
          continue;
        }

        const projectPath = join(this.sessionDir, projectHash);
        
        try {
          const projectStat = await stat(projectPath);
          if (!projectStat.isDirectory()) {
            continue;
          }

          const sessionFiles = await this.findSessionsInProject(projectPath, projectHash);
          sessions.push(...sessionFiles);
        } catch (err) {
          log.debug(`Failed to stat project ${projectHash}: ${getErrorMessage(err)}`);
          continue;
        }
      }
    } catch (err) {
      log.debug(`Failed to read session directory: ${getErrorMessage(err)}`);
      return [];
    }

    let filtered = sessions;

    if (options.since) {
      const sinceMs = options.since.getTime();
      filtered = filtered.filter(s => s.lastModified >= sinceMs);
    }

    if (options.until) {
      const untilMs = options.until.getTime();
      filtered = filtered.filter(s => s.lastModified <= untilMs);
    }

    return filtered.sort((a, b) => a.lastModified - b.lastModified);
  }

  private async findSessionsInProject(projectPath: string, projectHash: string): Promise<SessionFile[]> {
    const sessions: SessionFile[] = [];

    try {
      const files = await readdir(projectPath);

      for (const file of files) {
        if (!file.endsWith(".jsonl")) {
          continue;
        }

        const filePath = join(projectPath, file);
        
        try {
          const fileStat = await stat(filePath);
          
          if (!fileStat.isFile()) {
            continue;
          }

          const sessionId = file.replace(/\.jsonl$/, "");

          sessions.push({
            sessionId,
            projectHash,
            filePath,
            lastModified: fileStat.mtimeMs,
            size: fileStat.size,
          });
        } catch (err) {
          log.debug(`Failed to stat session file ${file}: ${getErrorMessage(err)}`);
          continue;
        }
      }
    } catch (err) {
      log.debug(`Failed to read project directory: ${getErrorMessage(err)}`);
      return [];
    }

    return sessions;
  }
}

export interface DateRangeOptions {
  scanHistory?: number;
  since?: string | Date;
  until?: string | Date;
}

export function parseDateRange(options: DateRangeOptions): { since: Date; until: Date } {
  const now = new Date();
  let since: Date;
  let until: Date = now;

  if (options.scanHistory) {
    const daysAgo = options.scanHistory;
    since = new Date(now.getTime() - daysAgo * MS_PER_DAY);
  } else if (options.since) {
    since = typeof options.since === "string" ? parseDate(options.since) : options.since;
  } else {
    since = new Date(0);
  }

  if (options.until) {
    until = typeof options.until === "string" ? parseDate(options.until) : options.until;
  }

  return { since, until };
}

function parseDate(dateStr: string): Date {
  const date = new Date(dateStr);
  
  if (isNaN(date.getTime())) {
    throw new Error(`Invalid date format: ${dateStr}`);
  }
  
  return date;
}
