const REPO = "FyLexe123/Battlegrounds-Chess";
const WORKFLOW = "blender-assets.yml";
const API = "https://api.github.com";

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...extra },
  });
}

function rpc(id, result) {
  return json({ jsonrpc: "2.0", id, result });
}

function rpcError(id, code, message) {
  return json({ jsonrpc: "2.0", id, error: { code, message } }, 400);
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function github(env, path, options = {}) {
  const response = await fetch(API + path, {
    ...options,
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${env.GITHUB_TOKEN}`,
      "x-github-api-version": "2022-11-28",
      "content-type": "application/json",
      ...(options.headers || {}),
    },
  });
  const body = await response.text();
  let data;
  try { data = body ? JSON.parse(body) : {}; } catch { data = { message: body }; }
  if (!response.ok) {
    throw new Error(`GitHub API ${response.status}: ${data.message || "request failed"}`);
  }
  return data;
}

const TOOLS = [
  {
    name: "blender_start_job",
    description: "Starts the approved Blender starter-board generation workflow in GitHub Actions. It does not accept arbitrary shell commands or scripts.",
    inputSchema: {
      type: "object",
      properties: {
        task: { type: "string", enum: ["generate_starter_board"], description: "The approved Blender task." },
        request_id: { type: "string", maxLength: 80, description: "Optional label to identify this run." },
      },
      required: ["task"],
      additionalProperties: false,
    },
  },
  {
    name: "blender_get_recent_jobs",
    description: "Returns the five most recent Blender cloud workflow runs and their status.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "blender_get_outputs",
    description: "Lists files currently saved in the repository's blender-output folder.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
];

async function callTool(name, args, env) {
  if (name === "blender_start_job") {
    if (args.task !== "generate_starter_board") throw new Error("Unsupported Blender task.");
    const requestId = typeof args.request_id === "string" && args.request_id.trim()
      ? args.request_id.trim().slice(0, 80)
      : crypto.randomUUID();
    await github(env, `/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
      method: "POST",
      body: JSON.stringify({
        ref: "main",
        inputs: { task: "generate_starter_board", request_id: requestId },
      }),
    });
    return {
      content: [{ type: "text", text: `Blender job queued. Request ID: ${requestId}. Check blender_get_recent_jobs for its status.` }],
    };
  }

  if (name === "blender_get_recent_jobs") {
    const data = await github(env, `/repos/${REPO}/actions/workflows/${WORKFLOW}/runs?per_page=5`);
    const runs = (data.workflow_runs || []).map((run) => ({
      id: run.id,
      status: run.status,
      conclusion: run.conclusion,
      created_at: run.created_at,
      url: run.html_url,
      commit: run.head_sha,
    }));
    return { content: [{ type: "text", text: JSON.stringify(runs, null, 2) }] };
  }

  if (name === "blender_get_outputs") {
    try {
      const items = await github(env, `/repos/${REPO}/contents/blender-output?ref=main`);
      const files = (Array.isArray(items) ? items : []).map((item) => ({
        name: item.name,
        type: item.type,
        size: item.size,
        url: item.html_url,
        download_url: item.download_url,
      }));
      return { content: [{ type: "text", text: JSON.stringify(files, null, 2) }] };
    } catch (error) {
      if (String(error.message).includes("404")) {
        return { content: [{ type: "text", text: "Henüz blender-output klasöründe kayıtlı çıktı yok. Önce blender_start_job çağır." }] };
      }
      throw error;
    }
  }

  throw new Error(`Unknown tool: ${name}`);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") return json({ ok: true, service: "battlegrounds-blender-mcp" });
    if (url.pathname !== "/mcp") return json({ error: "Not found" }, 404);
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });

    if (!env.MCP_SHARED_SECRET || !env.GITHUB_TOKEN) {
      return json({ error: "Server secrets are not configured." }, 503);
    }
    const auth = request.headers.get("authorization") || "";
    const supplied = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!safeEqual(supplied, env.MCP_SHARED_SECRET)) {
      return json({ error: "Unauthorized" }, 401);
    }

    let message;
    try {
      const length = Number(request.headers.get("content-length") || 0);
      if (length > 65536) return json({ error: "Request too large" }, 413);
      message = await request.json();
    } catch {
      return json({ error: "Invalid JSON body" }, 400);
    }

    if (!message || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
      return rpcError(message?.id ?? null, -32600, "Invalid JSON-RPC request");
    }

    if (message.method === "notifications/initialized" || message.method === "notifications/cancelled") {
      return new Response(null, { status: 202 });
    }

    if (message.method === "initialize") {
      return rpc(message.id, {
        protocolVersion: message.params?.protocolVersion || "2025-03-26",
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "battlegrounds-blender-mcp", version: "0.1.0" },
        instructions: "This server queues a fixed Blender task on GitHub Actions. It never executes arbitrary user-supplied code.",
      });
    }

    if (message.method === "ping") return rpc(message.id, {});

    if (message.method === "tools/list") {
      return rpc(message.id, { tools: TOOLS });
    }

    if (message.method === "tools/call") {
      const name = message.params?.name;
      const args = message.params?.arguments || {};
      try {
        const result = await callTool(name, args, env);
        return rpc(message.id, result);
      } catch (error) {
        return rpc(message.id, {
          content: [{ type: "text", text: error.message || "Tool failed." }],
          isError: true,
        });
      }
    }

    if (message.id === undefined) return new Response(null, { status: 202 });
    return rpcError(message.id, -32601, "Method not found");
  },
};
