# Battlegrounds Chess — Blender MCP Gateway

A small stateless Streamable HTTP MCP endpoint for ChatGPT-compatible clients. It queues a fixed Blender task through GitHub Actions and reads job/output status from the repository.

## Safety boundaries

- No arbitrary shell, Python, or Blender script execution is exposed.
- The only initial task is `generate_starter_board`.
- GitHub credentials and the MCP bearer secret are runtime secrets; never commit them.
- The GitHub token should be fine-grained and restricted to this repository, with Actions: Read and write and Contents: Read-only. The workflow itself has the minimum repository write permission needed to commit generated outputs.
- Keep the Worker endpoint private with the shared bearer secret. Rotate secrets if they are ever exposed.

## Tools

- `blender_start_job` — dispatches the approved workflow task.
- `blender_get_recent_jobs` — reads the latest five workflow runs.
- `blender_get_outputs` — lists saved files in `blender-output/`.

Endpoint: `https://YOUR-WORKER-DOMAIN/mcp`

## Deploy

1. Create a Cloudflare Worker named `battlegrounds-blender-mcp`.
2. Deploy the contents of `worker.js` as the Worker entry point.
3. Add runtime secrets in the Worker settings:
   - `GITHUB_TOKEN`: a fine-grained GitHub token limited to `FyLexe123/Battlegrounds-Chess`, with Actions read/write and Contents read permissions.
   - `MCP_SHARED_SECRET`: a long random secret. This is the bearer password ChatGPT's MCP connection will use.
4. Deploy and verify `/health` returns JSON with `ok: true`.
5. Configure the MCP client with the HTTPS endpoint ending in `/mcp` and bearer authentication using `MCP_SHARED_SECRET`.

Do not put either secret in this repository, source code, screenshots, or chat messages.

## Local development

Use Wrangler with the secrets stored locally (not in this file). The production endpoint must use HTTPS.
