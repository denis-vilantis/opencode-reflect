/**
 * Mock Anthropic Messages API server for integration tests.
 * 
 * Implements SSE streaming format and tool use patterns to test
 * opencode-reflect without hitting the real Anthropic API.
 */

export interface MockServer {
  server: ReturnType<typeof Bun.serve>
  port: number
  url: string
  stop: () => void
  requestLog: Array<{ method: string; path: string; body: unknown }>
}

interface Message {
  role: string
  content: string | Array<{ type: string; text?: string; tool_use_id?: string; content?: string; [key: string]: unknown }>
}

interface RequestBody {
  model: string
  messages: Message[]
  system?: string | Array<{ type: string; text?: string; [key: string]: unknown }>
  tools?: Array<{ name: string; [key: string]: unknown }>
  max_tokens?: number
  stream?: boolean
}

/**
 * Analyze request to determine appropriate response.
 */
function routeResponse(body: RequestBody): { type: "text"; text: string } | { type: "tool_use"; name: string; input: object } {
  const messages = body.messages || []
  const systemPrompt = typeof body.system === "string" 
    ? body.system 
    : Array.isArray(body.system)
      ? body.system.filter(s => s.type === "text").map(s => s.text).join(" ")
      : ""
  
  const availableTools = body.tools?.map(t => t.name) || []
  const hasTools = availableTools.length > 0
  
  // Check if this is a tool_result follow-up (agent already got tool output, needs to produce final text)
  const hasToolResult = messages.some(m => 
    Array.isArray(m.content) && m.content.some(c => c.type === "tool_result")
  )
  
  if (hasToolResult) {
    return { type: "text", text: "Based on the queue contents, I'll help you consolidate these learnings." }
  }
  
  // Get the last user message
  const lastUserMessage = messages.filter(m => m.role === "user").pop()
  const userText = typeof lastUserMessage?.content === "string" 
    ? lastUserMessage.content 
    : Array.isArray(lastUserMessage?.content)
      ? lastUserMessage.content.filter(c => c.type === "text").map(c => c.text).join(" ")
      : ""
  
  // Only respond with tool_use if tools are available in the request
  if (!hasTools) {
    return { type: "text", text: "Understood. I'll help with that." }
  }
  
  const combined = `${systemPrompt} ${userText}`.toLowerCase()
  
  // Check for /reflect command FIRST (before other checks)
  if (combined.includes("/reflect") || combined.includes("consolidate learnings")) {
    if (availableTools.includes("reflect_queue")) {
      return { type: "tool_use", name: "reflect_queue", input: { action: "read" } }
    }
  }
  
  // Check for /view-queue command
  if (combined.includes("view-queue") || (userText.trim() === "" && combined.includes("queue"))) {
    if (availableTools.includes("reflect_queue")) {
      return { type: "tool_use", name: "reflect_queue", input: { action: "read" } }
    }
  }
  
  // Check for /skip-reflect command
  if (combined.includes("skip-reflect") || userText.includes("clear the queue")) {
    if (availableTools.includes("reflect_queue")) {
      return { type: "tool_use", name: "reflect_queue", input: { action: "clear" } }
    }
  }
  
  // Check for git commit command
  if (userText.includes("git commit") || userText.includes("Run this exact command")) {
    if (availableTools.includes("bash")) {
      return { type: "tool_use", name: "bash", input: { command: "git commit --allow-empty -m 'test: mock integration check'", description: "Run git commit" } }
    }
  }
  
  // Check for learning patterns (remember:, always, etc.)
  if (userText.match(/\bremember\s*:/i) || userText.match(/\balways\s+(?:use|do|prefer)/i)) {
    return { type: "text", text: "I'll remember that for future sessions." }
  }
  
  // Default: simple acknowledgment
  return { type: "text", text: "Understood. I'll help with that." }
}

/**
 * Create SSE text response.
 */
export function sseTextResponse(text: string): Response {
  const events = [
    {
      event: "message_start",
      data: {
        type: "message_start",
        message: {
          id: "msg_mock_001",
          type: "message",
          role: "assistant",
          content: [],
          model: "claude-sonnet-4-5-20250514",
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 100, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }
        }
      }
    },
    {
      event: "content_block_start",
      data: { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }
    },
    {
      event: "ping",
      data: { type: "ping" }
    },
    {
      event: "content_block_delta",
      data: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } }
    },
    {
      event: "content_block_stop",
      data: { type: "content_block_stop", index: 0 }
    },
    {
      event: "message_delta",
      data: { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 15 } }
    },
    {
      event: "message_stop",
      data: { type: "message_stop" }
    }
  ]
  
  const stream = events.map(e => `event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`).join("")
  
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive"
    }
  })
}

/**
 * Create SSE tool_use response.
 */
export function sseToolUseResponse(toolName: string, toolInput: object): Response {
  const toolId = `toolu_mock_${Date.now()}`
  const inputJson = JSON.stringify(toolInput)
  
  const events = [
    {
      event: "message_start",
      data: {
        type: "message_start",
        message: {
          id: "msg_mock_001",
          type: "message",
          role: "assistant",
          content: [],
          model: "claude-sonnet-4-5-20250514",
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 100, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }
        }
      }
    },
    {
      event: "content_block_start",
      data: { 
        type: "content_block_start", 
        index: 0, 
        content_block: { type: "tool_use", id: toolId, name: toolName, input: {} } 
      }
    },
    {
      event: "ping",
      data: { type: "ping" }
    },
    {
      event: "content_block_delta",
      data: { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: inputJson } }
    },
    {
      event: "content_block_stop",
      data: { type: "content_block_stop", index: 0 }
    },
    {
      event: "message_delta",
      data: { type: "message_delta", delta: { stop_reason: "tool_use", stop_sequence: null }, usage: { output_tokens: 20 } }
    },
    {
      event: "message_stop",
      data: { type: "message_stop" }
    }
  ]
  
  const stream = events.map(e => `event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`).join("")
  
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive"
    }
  })
}

/**
 * Start mock Anthropic API server.
 */
export function startMockAnthropic(): MockServer {
  const requestLog: Array<{ method: string; path: string; body: unknown }> = []
  
  const server = Bun.serve({
    port: 0, // OS-assigned port
    fetch(req) {
      const url = new URL(req.url)
      const method = req.method
      const path = url.pathname
      
      // Handle GET /v1/models
      if (method === "GET" && path === "/v1/models") {
        requestLog.push({ method, path, body: null })
        return Response.json({
          data: [
            { id: "claude-sonnet-4-5-20250514", type: "model" },
            { id: "claude-3-5-sonnet-20241022", type: "model" }
          ]
        })
      }
      
      // Handle POST /messages (OpenCode strips /v1 prefix)
      if (method === "POST" && path === "/messages") {
        return req.json().then((body: RequestBody) => {
          requestLog.push({ method, path, body })
          
          const response = routeResponse(body)
          
          if (response.type === "text") {
            return sseTextResponse(response.text)
          } else {
            return sseToolUseResponse(response.name, response.input)
          }
        })
      }
      
      // 404 for unknown paths
      return new Response("Not Found", { status: 404 })
    }
  })
  
  const port = server.port
  const url = `http://localhost:${port}`
  
  return {
    server,
    port,
    url,
    stop: () => server.stop(),
    requestLog
  }
}
