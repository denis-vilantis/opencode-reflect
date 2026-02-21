/**
 * Session parser — streams a single JSONL session file line-by-line.
 *
 * Validates each line via MessageValidator and normalizes it via
 * MessageNormalizer. Yields only valid, normalized SessionMessage objects.
 * Use BatchParser to process multiple sessions concurrently.
 */
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { MessageNormalizer, type SessionMessage } from "./message-normalizer";
import { MessageValidator } from "./message-validator";

export type { SessionMessage };

export class SessionParser {
  private normalizer = new MessageNormalizer();
  private validator = new MessageValidator();

  async *parse(filePath: string): AsyncGenerator<SessionMessage> {
    const fileStream = createReadStream(filePath, { encoding: "utf-8" });
    const rl = createInterface({
      input: fileStream,
      crlfDelay: Infinity,
    });

    for await (const line of rl) {
      if (!line.trim()) {
        continue;
      }

      const message = this.parseLine(line);
      if (message) {
        yield message;
      }
    }
  }

  parseLine(line: string): SessionMessage | null {
    const data = this.tryParse(line);
    if (!data) return null;
    if (!this.validator.validate(data)) return null;
    return this.normalizer.normalize(data);
  }

  validate(line: string): boolean {
    const data = this.tryParse(line);
    return data !== null && this.validator.validate(data);
  }

  private tryParse(line: string): unknown {
    if (!line.trim()) return null;
    try {
      return JSON.parse(line);
    } catch {
      return null;
    }
  }
}
