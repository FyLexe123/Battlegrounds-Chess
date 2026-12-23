# Battlegrounds Chess

Browser-first chess battleground prototype built for phones, desktops, tablets and interactive smartboards.

## Stack
- React + TypeScript + Vite
- chess.js for legal chess move validation
- Babylon.js dependency reserved for the 3D arena layer
- Supabase integration planned for accounts, persistence and online play
- Blender headless asset generation through GitHub Actions

## Universal rules
- Every game mode includes a chessboard.
- Each player moves exactly one piece per turn.
- Pieces always retain their classic chess movement rules.
- Board layout may adapt to player count and mode without changing piece movement rules.

## Current foundation
- Responsive 8x8 chessboard
- Legal move validation and destination highlighting
- Tap/click to select, tap/click to move
- Pointer Events for touch and mouse, including smartboards identified as desktop PCs
- Board orientation toggle, new game and check/checkmate/draw status

## Development
```bash
npm install
npm run dev
npm run build
```

## Blender cloud workflow and persistence
The `Blender persistent asset pipeline` workflow runs on demand or when Blender source files change on the main branch. It installs Blender in a temporary GitHub-hosted runner, generates both an editable `.blend` project and a web-ready `.glb` asset, then commits successful outputs into `blender-output/`. The same run also creates a separate `chess-pieces.glb` containing six detailed white and black chess-piece designs for the Babylon.js runtime.

Generated files committed to the repository remain in Git history. The uploaded Actions artifact is an additional 30-day convenience backup, not the only copy. The runner itself is temporary and does not stay online between jobs.

To run it manually:
1. Open the repository's **Actions** tab.
2. Select **Blender persistent asset pipeline**.
3. Press **Run workflow** on the `main` branch.
4. Check the run result and the `blender-output/` folder for saved files.

## Roadmap
1. Validate chess interaction foundation on touch and desktop.
2. Add Babylon.js 3D board, camera and 2D/3D switching.
3. Expand the persistent Blender asset pipeline.
4. Add mode architecture, profiles and online services.
5. Add audio, effects, accessibility and performance settings.

## Blender MCP gateway

A remote, stateless MCP gateway source is available in `mcp/blender-gateway/`. It exposes a deliberately limited set of tools to queue the approved Blender starter-board job, inspect recent Actions runs, and list saved outputs. The gateway does not execute arbitrary scripts.

Deployment and secret configuration instructions are in [mcp/blender-gateway/README.md](mcp/blender-gateway/README.md). A public HTTPS Worker endpoint and runtime secrets must be configured before an MCP client can connect. ChatGPT custom MCP availability depends on the account plan and supported client surface.
