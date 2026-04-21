/**
 * Batch parser — processes multiple session files concurrently.
 *
 * Wraps SessionParser with a concurrency-limited pool (default 10 parallel
 * files). Filters messages through shouldIncludeMessage and detectPatterns,
 * returning only entries that matched at least one learning pattern.
 */
import type { SessionFile } from "./session-discovery";
import type { QueueEntry } from "../storage/queue";
import { SessionParser } from "./session-parser";
import { generateId } from "../utils/id-gen";
import { detectPatterns, shouldIncludeMessage } from "../detection/patterns";

const DEFAULT_CONCURRENCY = 10;

export interface BatchParseOptions {
  concurrency?: number;
  onProgress?: (current: number, total: number) => void;
  onError?: (sessionId: string, error: Error) => void;
}

export class BatchParser {
  private parser: SessionParser;

  constructor() {
    this.parser = new SessionParser();
  }

  async parse(sessions: SessionFile[], options: BatchParseOptions = {}): Promise<QueueEntry[]> {
    const concurrency = options.concurrency || DEFAULT_CONCURRENCY;
    const allEntries: QueueEntry[] = [];
    
    let completed = 0;
    const total = sessions.length;

    const processBatch = async (batch: SessionFile[]): Promise<void> => {
      const promises = batch.map(async (session) => {
        try {
          const entries = await this.parseSession(session);
          allEntries.push(...entries);
          
          completed++;
          if (options.onProgress) {
            options.onProgress(completed, total);
          }
        } catch (error) {
          if (options.onError) {
            const err = error instanceof Error ? error : new Error(String(error));
            options.onError(session.sessionId, err);
          }
          
          completed++;
          if (options.onProgress) {
            options.onProgress(completed, total);
          }
        }
      });

      await Promise.all(promises);
    };

    for (let i = 0; i < sessions.length; i += concurrency) {
      const batch = sessions.slice(i, i + concurrency);
      await processBatch(batch);
    }

    return allEntries;
  }

  private async parseSession(session: SessionFile): Promise<QueueEntry[]> {
    const entries: QueueEntry[] = [];

    for await (const message of this.parser.parse(session.filePath)) {
      if (message.role !== "user") continue;
      if (!shouldIncludeMessage(message.content)) continue;

      const matches = detectPatterns(message.content);
      if (matches.length === 0) continue;

      const hasFrustration = matches.some(m => m.type === "frustration");
      const hasPositive = matches.some(m => m.type === "positive");

      entries.push({
        id: generateId(),
        timestamp: message.timestamp,
        sessionId: session.sessionId,
        projectPath: "",
        sentiment: hasFrustration ? "frustration" : hasPositive ? "positive" : "correction",
        matches,
        text: message.content,
      });
    }

    return entries;
  }
}
