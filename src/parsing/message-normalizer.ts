/**
 * Message normalizer — converts raw JSONL records into SessionMessage objects.
 *
 * Handles four message types from the OpenCode session format:
 * "message" (user/assistant text), "tool_use", "tool_result", and "thinking".
 * Returns null for records that lack the required fields for their type.
 */
export interface SessionMessage {
  type: "message" | "tool_use" | "tool_result" | "thinking";
  timestamp: number;
  role?: "user" | "assistant" | "system";
  content: string;
  metadata?: Record<string, unknown>;
}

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

export class MessageNormalizer {
  normalize(data: JSONLMessage): SessionMessage | null {
    const timestamp = data.info?.timestamp ?? Date.now();

    switch (data.type) {
      case "message":
        return this.normalizeUserMessage(data, timestamp);
      case "tool_use":
        return this.normalizeToolUse(data, timestamp);
      case "tool_result":
        return this.normalizeToolResult(data, timestamp);
      case "thinking":
        return this.normalizeThinking(data, timestamp);
      default:
        return null;
    }
  }

  private normalizeUserMessage(data: JSONLMessage, timestamp: number): SessionMessage | null {
    const role = (data.info?.role as "user" | "assistant" | "system" | undefined) ?? "user";

    if (!data.parts || data.parts.length === 0) {
      return null;
    }

    const textParts = data.parts.filter(p => p.type === "text" && p.text);
    if (textParts.length === 0) {
      return null;
    }

    const content = textParts.map(p => p.text).join("\n");

    return {
      type: "message",
      timestamp,
      role,
      content,
      metadata: { id: data.info?.id },
    };
  }

  private normalizeToolUse(data: JSONLMessage, timestamp: number): SessionMessage | null {
    if (!data.state) {
      return null;
    }

    const toolName = data.info?.name ?? "unknown";
    const status = data.state?.status ?? "unknown";
    const input = data.state?.input ?? {};
    const output = data.state.output;

    let content = `[Tool: ${toolName}] Status: ${status}\n`;

    if (Object.keys(input).length > 0) {
      content += `Input: ${JSON.stringify(input, null, 2)}\n`;
    }

    if (output !== undefined && output !== null) {
      if (typeof output === "string") {
        content += `Output: ${output}`;
      } else {
        content += `Output: ${JSON.stringify(output, null, 2)}`;
      }
    }

    return {
      type: "tool_use",
      timestamp,
      role: "assistant",
      content,
      metadata: {
        id: data.info?.id,
        toolName,
        status,
      },
    };
  }

  private normalizeToolResult(data: JSONLMessage, timestamp: number): SessionMessage | null {
    if (!data.state || data.state.output === undefined || data.state.output === null) {
      return null;
    }

    const output = typeof data.state.output === "string"
      ? data.state.output
      : JSON.stringify(data.state.output, null, 2);

    return {
      type: "tool_result",
      timestamp,
      role: "system",
      content: output,
      metadata: { id: data.info?.id },
    };
  }

  private normalizeThinking(data: JSONLMessage, timestamp: number): SessionMessage | null {
    if (!data.parts || data.parts.length === 0) {
      return null;
    }

    const textParts = data.parts.filter(p => p.type === "text" && p.text);
    if (textParts.length === 0) {
      return null;
    }

    const content = textParts.map(p => p.text).join("\n");

    return {
      type: "thinking",
      timestamp,
      role: "assistant",
      content,
      metadata: { id: data.info?.id },
    };
  }
}
