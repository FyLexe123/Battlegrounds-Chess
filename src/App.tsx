import { useEffect, useMemo, useRef, useState } from 'react'
import { AudioEngine, type MusicMode } from './audio'
import { Chess, type Move, type Square } from 'chess.js'
import Board3D from './Board3D'

const glyphs: Record<string, string> = {
  wk: '♔', wq: '♕', wr: '♖', wb: '♗', wn: '♘', wp: '♙',
  bk: '♚', bq: '♛', br: '♜', bb: '♝', bn: '♞', bp: '♟',
}

export default function App() {
  const [game, setGame] = useState(() => new Chess())
  const [selected, setSelected] = useState<Square | null>(null)
  const [legalTargets, setLegalTargets] = useState<Square[]>([])
  const [notice, setNotice] = useState('Beyazın sırası')
  const [orientation, setOrientation] = useState<'white' | 'black'>('white')
  const [boardMode, setBoardMode] = useState<'2d' | '3d'>('2d')
  const [cameraReset, setCameraReset] = useState(0)
  const [cameraMode, setCameraMode] = useState<'free' | 'follow' | 'cinematic'>('follow')
  const [lastMove, setLastMove] = useState<Move | null>(null)
  const [duelMove, setDuelMove] = useState<Move | null>(null)
  const [duelMessage, setDuelMessage] = useState('Rakip taşla karşı karşıyasın.')
  const audioRef = useRef<AudioEngine | null>(null)
  const [audioEnabled, setAudioEnabled] = useState(false)
  const [audioPanelOpen, setAudioPanelOpen] = useState(false)
  const [audioMuted, setAudioMuted] = useState(false)
  const [masterVolume, setMasterVolume] = useState(0.72)
  const [musicVolume, setMusicVolume] = useState(0.34)
  const [effectsVolume, setEffectsVolume] = useState(0.62)
  const [musicMode, setMusicMode] = useState<MusicMode>('match')
  const [theme, setTheme] = useState<'light' | 'dark'>(() => window.localStorage.getItem('battlegrounds-theme') === 'dark' ? 'dark' : 'light')

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    window.localStorage.setItem('battlegrounds-theme', theme)
  }, [theme])

  useEffect(() => () => audioRef.current?.dispose(), [])

  async function activateAudio() {
    if (!audioRef.current) audioRef.current = new AudioEngine()
    try {
      await audioRef.current.enable()
      audioRef.current.setMasterVolume(masterVolume)
      audioRef.current.setMusicVolume(musicVolume)
      audioRef.current.setEffectsVolume(effectsVolume)
      audioRef.current.setMuted(audioMuted)
      audioRef.current.setMode(musicMode)
      setAudioEnabled(true)
      setAudioPanelOpen(true)
    } catch {
      setNotice('Ses sistemi başlatılamadı. Tarayıcı ses iznini kontrol et.')
    }
  }

  function changeMusicMode(mode: MusicMode) {
    setMusicMode(mode)
    audioRef.current?.setMode(mode)
  }

  const pieces = useMemo(() => game.board().flatMap((row, rowIndex) => row.flatMap((piece, colIndex) => piece ? [{ square: (String.fromCharCode(97 + colIndex) + (8 - rowIndex)) as Square, type: piece.type, color: piece.color }] : [])), [game])

  const files = useMemo(() => orientation === 'white'
    ? ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
    : ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'], [orientation])
  const ranks = orientation === 'white'
    ? [8, 7, 6, 5, 4, 3, 2, 1]
    : [1, 2, 3, 4, 5, 6, 7, 8]

  function chooseSquare(square: Square) {
    if (game.isGameOver()) return
    const piece = game.get(square)

    if (selected && legalTargets.includes(square)) {
      try {
        const candidate = game.moves({ square: selected, verbose: true }).find(move => move.to === square)
        if (candidate?.captured) {
          setDuelMove(candidate)
          setDuelMessage('Rakip taşla karşı karşıyasın. Düelloyu kazan ve kareyi ele geçir!')
          setSelected(null)
          setLegalTargets([])
          return
        }
        const playedMove = game.move({ from: selected, to: square, promotion: 'q' })
        setLastMove(playedMove)
        setCameraMode(playedMove.captured || game.isCheck() ? 'cinematic' : 'follow')
        audioRef.current?.playMove(Boolean(playedMove.captured))
        if (game.isCheck()) {
          audioRef.current?.setMode('battle')
          audioRef.current?.playCheck()
          setMusicMode('battle')
        } else {
          audioRef.current?.setMode('match')
          setMusicMode('match')
        }
        setGame(new Chess(game.fen()))
        setSelected(null)
        setLegalTargets([])
        setNotice(game.isCheckmate() ? 'Şah mat!' : game.isDraw() ? 'Berabere!' : game.isCheck() ? 'Şah!' : game.turn() === 'w' ? 'Beyazın sırası' : 'Siyahın sırası')
        return
      } catch {
        setNotice('Bu hamle gerçekleştirilemiyor.')
      }
    }

    if (piece && piece.color === game.turn()) {
      setSelected(square)
      setLegalTargets(game.moves({ square, verbose: true }).map(move => move.to))
      setNotice(square.toUpperCase() + ' karesi seçildi · Hedef kareyi seç')
    } else {
      setSelected(null)
      setLegalTargets([])
    }
  }

  function resolveDuel(won: boolean) {
    if (!duelMove) return
    if (!won) {
      setDuelMessage('Düello kaybedildi. Rakip kareyi korudu.')
      window.setTimeout(() => { setDuelMove(null); setNotice('Düello kaybedildi · Hamle iptal edildi') }, 1100)
      return
    }
    const playedMove = game.move({ from: duelMove.from, to: duelMove.to, promotion: 'q' })
    setLastMove(playedMove)
    setGame(new Chess(game.fen()))
    setDuelMove(null)
    setNotice('Düello kazanıldı · ' + playedMove.san)
    audioRef.current?.playMove(true)
  }

  function resetGame() {
    setGame(new Chess())
    setDuelMove(null)
    setLastMove(null)
    setCameraMode('follow')
    audioRef.current?.setMode('match')
    setMusicMode('match')
    setSelected(null)
    setLegalTargets([])
    setNotice('Yeni maç · Beyazın sırası')
    setOrientation('white')
  }

  const turnLabel = game.turn() === 'w' ? 'BEYAZ' : 'SİYAH'
  const status = game.isCheckmate() ? 'ŞAH MAT' : game.isDraw() ? 'BERABERE' : game.isCheck() ? 'ŞAH' : 'OYUN DEVAM EDİYOR'

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Battlegrounds Chess ana sayfa">
          <span className="brand-mark">♜</span>
          <span><strong>BATTLEGROUNDS</strong><small>CHESS</small></span>
        </a>
        <div className="top-actions"><button className="theme-toggle" onClick={() => setTheme(value => value === 'light' ? 'dark' : 'light')} aria-label={theme === 'light' ? 'Koyu temaya geç' : 'Açık temaya geç'}>{theme === 'light' ? '☾ KOYU TEMA' : '☀ AÇIK TEMA'}</button><button className="audio-toggle" onClick={() => audioEnabled ? setAudioPanelOpen(value => !value) : void activateAudio()}>{audioEnabled ? '♫ SES AYARLARI' : '♫ SESİ ETKİNLEŞTİR'}</button><span className="online-dot" /> <span>PROTOTİP 0.3</span></div>
      </header>

      {audioPanelOpen && <section className="audio-console" aria-label="Ses ayarları">
        <div className="audio-console-head"><div><span className="panel-label">AUDIO IDENTITY</span><strong>Sinematik ses sistemi</strong></div><button className="audio-close" onClick={() => setAudioPanelOpen(false)} aria-label="Ses ayarlarını kapat">×</button></div>
        {!audioEnabled ? <button className="primary-button" onClick={() => void activateAudio()}>Sesi etkinleştir</button> : <>
          <div className="audio-mode-row"><span className="audio-caption">MÜZİK SAHNESİ</span><div className="audio-mode-buttons">{(['menu','match','battle'] as MusicMode[]).map(mode => <button key={mode} className={musicMode === mode ? 'audio-mode active' : 'audio-mode'} onClick={() => changeMusicMode(mode)}>{mode === 'menu' ? 'MENÜ' : mode === 'match' ? 'MAÇ' : 'SAVAŞ'}</button>)}</div></div>
          <label className="audio-slider"><span>Genel ses <b>{Math.round(masterVolume * 100)}%</b></span><input type="range" min="0" max="1" step="0.01" value={masterVolume} onChange={event => { const value = Number(event.target.value); setMasterVolume(value); audioRef.current?.setMasterVolume(value) }} /></label>
          <label className="audio-slider"><span>Müzik <b>{Math.round(musicVolume * 100)}%</b></span><input type="range" min="0" max="1" step="0.01" value={musicVolume} onChange={event => { const value = Number(event.target.value); setMusicVolume(value); audioRef.current?.setMusicVolume(value) }} /></label>
          <label className="audio-slider"><span>Efektler <b>{Math.round(effectsVolume * 100)}%</b></span><input type="range" min="0" max="1" step="0.01" value={effectsVolume} onChange={event => { const value = Number(event.target.value); setEffectsVolume(value); audioRef.current?.setEffectsVolume(value) }} /></label>
          <button className="secondary-button audio-mute" onClick={() => { const value = !audioMuted; setAudioMuted(value); audioRef.current?.setMuted(value) }}>{audioMuted ? '♫ Sesi aç' : '⌁ Tüm sesleri kapat'}</button>
        </>}
      </section>}

      <section className="intro">
        <div className="eyebrow">STRATEJİ · TAKTİK · HÂKİMİYET</div>
        <h1>Tahtaya <em>hükmet.</em></h1>
        <p>Klasik satrancın temeli. Yepyeni bir savaş alanı.</p>
      </section>

      <section className="game-layout">
        <aside className="side-panel">
          <div className="panel-label">MAÇ DURUMU</div>
          <div className="turn-card">
            <span className={game.turn() === 'w' ? 'turn-piece white-piece' : 'turn-piece black-piece'}>{game.turn() === 'w' ? '♔' : '♚'}</span>
            <div><small>HAMLE SIRASI</small><strong>{turnLabel}</strong></div>
            <span className="turn-pulse" />
          </div>
          <div className="status-row"><span>Durum</span><strong>{status}</strong></div>
          <div className="status-row"><span>Hamle</span><strong>{game.moveNumber()}</strong></div>
          <div className="status-row"><span>Kontrol</span><strong>Dokunmatik + Fare</strong></div>
          <div className="divider" />
          <div className="panel-label">KONTROLLER</div>
          <p className="hint">Bir taş seç, ardından gitmesini istediğin kareye dokun veya tıkla.</p>
          <p className="hint">Mavi noktalar geçerli hamleleri gösterir.</p>
          <button className="secondary-button" onClick={() => setOrientation(value => value === 'white' ? 'black' : 'white')}>⇄ Tahtayı çevir</button>
          <button className="primary-button" onClick={resetGame}>＋ Yeni maç</button>
        </aside>

        <div className="board-column">
          <div className="board-heading">
            <span>ARENA 01</span>
            <div className="board-mode-switch" role="group" aria-label="Tahta görünümü">
              <button className={boardMode === '2d' ? 'mode-button active' : 'mode-button'} onClick={() => setBoardMode('2d')}>2D</button>
              <button className={boardMode === '3d' ? 'mode-button active' : 'mode-button'} onClick={() => setBoardMode('3d')}>3D ARENA</button>
            </div>
            <span>KLASİK SATRANÇ</span>
          </div>
          {boardMode === '3d' ? (
            <div className="board-frame board-frame-3d">
              <Board3D theme={theme} resetKey={cameraReset} cameraMode={cameraMode} focusSquare={selected ?? lastMove?.to ?? 'e4'} onCameraModeChange={setCameraMode} pieces={pieces} selected={selected} legalTargets={legalTargets} lastMove={lastMove} checkSquare={game.isCheck() ? pieces.find(piece => piece.type === 'k' && piece.color === game.turn())?.square ?? null : null} onSquareClick={chooseSquare} />
              <button className="camera-reset" onClick={() => setCameraReset(value => value + 1)}>◎ Kamerayı sıfırla</button>
            </div>
          ) : (
            <div className="board-frame">
              <div className="board" role="grid" aria-label="Satranç tahtası">
                {ranks.map((rank, rowIndex) => files.map((file, colIndex) => {
                  const square = (file + rank) as Square
                  const piece = game.get(square)
                  const isLight = (rowIndex + colIndex) % 2 === 0
                  const isSelected = selected === square
                  const isTarget = legalTargets.includes(square)
                  const isLastMove = game.history({ verbose: true }).slice(-1).some(move => move.from === square || move.to === square)
                  return (
                    <button
                      key={square}
                      role="gridcell"
                      aria-label={square + ', ' + (piece ? (piece.color === 'w' ? 'beyaz ' : 'siyah ') + piece.type : 'boş')}
                      className={'square ' + (isLight ? 'light' : 'dark') + (isSelected ? ' selected' : '') + (isTarget ? ' target' : '') + (isLastMove ? ' last-move' : '')}
                      onPointerDown={(event) => { event.preventDefault(); chooseSquare(square) }}
                    >
                      {colIndex === 0 && <span className="rank-label">{rank}</span>}
                      {rowIndex === 7 && <span className="file-label">{file}</span>}
                      {piece && <span className={'piece ' + (piece.color === 'w' ? 'piece-white' : 'piece-black')}>{glyphs[piece.color + piece.type]}</span>}
                      {isTarget && !piece && <span className="move-dot" />}
                      {isTarget && piece && <span className="capture-ring" />}
                    </button>
                  )
                }))}
              </div>
            </div>
          )}
          <div className="board-footer"><span className="live-indicator" /> {boardMode === '3d' ? '3D arena · Fareyle veya dokunarak kamerayı döndür' : notice}</div>
        </div>
      </section>

      {duelMove && <section className="fps-duel" role="dialog" aria-modal="true" aria-label="Taş düellosu">
        <div className="duel-hud"><span>FPS CHESS · DUEL</span><span>HEDEF: {duelMove.to.toUpperCase()}</span></div>
        <div className="duel-scene"><div className="duel-opponent"><span className="duel-piece">{glyphs[(duelMove.color === 'w' ? 'b' : 'w') + (duelMove.captured ?? 'p')]}</span><span className="duel-label">RAKİP TAŞ</span></div><div className="duel-crosshair">+</div><div className="duel-weapon"/><div className="duel-floor"/></div>
        <div className="duel-panel"><strong>TAŞ DÜELLOSU</strong><p>{duelMessage}</p><div className="duel-actions"><button className="primary-button" onClick={() => resolveDuel(true)}>DÜELLOYU KAZAN · HAMLE YAP</button><button className="secondary-button" onClick={() => resolveDuel(false)}>GERİ ÇEKİL</button></div><small>İLK PROTOTİP · FPS KONTROLLERİ GELİŞTİRİLECEK</small></div>
      </section>}

      <footer className="footer"><span> BATTLEGROUNDS CHESS</span><span>KLASİK SATRANÇ KURALLARI · HER TUR TEK TAŞ</span></footer>
    </main>
  )
}
