# Battlegrounds Chess

Browser-first chess battleground prototype built for phones, desktops, tablets and interactive smartboards.

## Stack
- React + TypeScript + Vite
- chess.js for legal chess move validation
- Babylon.js dependency reserved for the 3D arena layer
- Supabase integration planned for accounts, persistence and online play
- Blender headless asset pipeline planned through GitHub Actions

## Universal rules
- Every game mode includes a chessboard.
- Each player moves exactly one piece per turn.
- Pieces always retain their classic chess movement rules.
- Board layout may adapt to player count and mode without changing piece movement rules.

## Current foundation
- Responsive 8×8 chessboard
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

## Roadmap
1. Validate chess interaction foundation on touch and desktop.
2. Add Babylon.js 3D board, camera and 2D/3D switching.
3. Add Blender headless asset generation with GitHub Actions.
4. Add mode architecture, profiles and online services.
5. Add audio, effects, accessibility and performance settings.
