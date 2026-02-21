/**
 * Message validator — type guard for raw JSONL records.
 *
 * Only checks structural minimum (object with a string `type` field).
 * Semantic validation (required fields per type) is handled by MessageNormalizer.
 */
interface JSONLMessage {
  type: string;
  info?: {
    id?: string;
    timestamp?: number;
    role?: string;
    name?: string;
  };
  parts?: Array<{ type: string; text?: string }>;
  state?: {
    status?: string;
    input?: Record<string, unknown>;
    output?: string | unknown;
  };
}

export class MessageValidator {
  validate(data: unknown): data is JSONLMessage {
    if (typeof data !== "object" || data === null) {
      return false;
    }

    const obj = data as Record<string, unknown>;
    return typeof obj.type === "string";
  }
}
