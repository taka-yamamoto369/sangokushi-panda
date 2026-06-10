import { useEffect, useRef } from "react";

/* ── CSS-in-JS スタイル定数 ── */
const S = {
  overlay: {
    position: 'fixed', inset: 0,
    background: 'radial-gradient(ellipse at center, #0a0805 0%, #000 100%)',
    display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center',
    zIndex: 15,
    fontFamily: '"Noto Serif SC","Noto Serif JP",serif',
  },
  starsBg: {
    position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 1,
    overflow: 'hidden',
  },
  titleWrap: { position: 'relative', textAlign: 'center' },
  titleMain: {
    fontSize: 'clamp(3rem,10vw,5.5rem)',
    fontWeight: 900,
    color: 'transparent',
    background: 'linear-gradient(180deg, #fff8ec 0%, #f0e6d0 30%, #d4a017 55%, #804800 100%)',
    WebkitBackgroundClip: 'text', backgroundClip: 'text',
    filter: 'drop-shadow(3px 4px 6px rgba(0,0,0,0.8))',
    letterSpacing: '0.12em',
    marginBottom: '0.5rem',
    position: 'relative',
    zIndex: 2,
  },
  titleShadow: {
    position: 'absolute',
    fontSize: 'clamp(3rem,10vw,5.5rem)',
    fontWeight: 900,
    color: 'rgba(10,5,0,0.5)',
    letterSpacing: '0.12em',
    top: 6, left: 5,
    filter: 'blur(5px)',
    transform: 'scaleY(0.3) translateY(95%)',
    transformOrigin: 'bottom',
    zIndex: 1,
    pointerEvents: 'none',
    whiteSpace: 'nowrap',
  },
  inkBar: {
    height: 2,
    background: 'linear-gradient(to right,transparent,#c0392b,#d4a017,transparent)',
    margin: '0.6rem auto',
    boxShadow: '0 0 8px rgba(192,57,43,0.4)',
    animation: 'inkGrow 1s ease forwards 0.3s',
    width: 0,
  },
  sub: {
    fontSize: 'clamp(0.7rem,2vw,0.9rem)',
    letterSpacing: '0.6em',
    color: '#c0392b',
    marginTop: '0.5rem',
    textShadow: '0 0 12px rgba(192,57,43,0.5)',
  },
  btn: {
    marginTop: '2.5rem',
    padding: '0.85rem 3rem',
    background: 'transparent',
    border: '2px solid #c0392b',
    color: '#f0e6d0',
    fontSize: '1rem',
    fontWeight: 700,
    letterSpacing: '0.3em',
    cursor: 'pointer',
    fontFamily: '"Noto Serif SC","Noto Serif JP",serif',
    position: 'relative',
    animation: 'sealPulse 2s ease-in-out infinite 0.8s',
    transition: 'all 0.3s',
  },
};

export default function TitleScreen({ onStart }) {
  const starsRef = useRef(null);

  /* DOM星パーティクル生成 */
  useEffect(() => {
    const bg = starsRef.current;
    if (!bg) return;
    for (let i = 0; i < 60; i++) {
      const s = document.createElement('div');
      const sz = Math.random() * 1.5 + 0.5;
      const dur = 2 + Math.random() * 4;
      const delay = -(Math.random() * 5);
      s.style.cssText = [
        `width:${sz}px`, `height:${sz}px`,
        `left:${Math.random() * 100}%`, `top:${Math.random() * 100}%`,
        'position:absolute', 'background:#d4a017', 'border-radius:50%',
        `animation:twinkle ${dur}s ease-in-out infinite ${delay}s`,
      ].join(';');
      bg.appendChild(s);
    }
    return () => { bg.innerHTML = ''; };
  }, []);

  const handleMouseEnter = e => {
    e.target.style.background = 'rgba(192,57,43,0.15)';
    e.target.style.boxShadow = '0 0 20px rgba(192,57,43,0.5)';
    e.target.style.transform = 'scale(1.04)';
    e.target.style.animation = 'none';
  };
  const handleMouseLeave = e => {
    e.target.style.background = 'transparent';
    e.target.style.boxShadow = '';
    e.target.style.transform = '';
    e.target.style.animation = 'sealPulse 2s ease-in-out infinite 0.8s';
  };

  return (
    <>
      {/* キーフレーム注入 */}
      <style>{`
        @keyframes inkGrow { to { width: min(360px,70vw); } }
        @keyframes sealPulse {
          0%,100%{box-shadow:0 0 8px rgba(192,57,43,0.3);border-color:#c0392b;}
          50%{box-shadow:0 0 22px rgba(192,57,43,0.65),0 0 45px rgba(192,57,43,0.2);border-color:#e74c3c;}
        }
        @keyframes twinkle{0%,100%{opacity:.08}50%{opacity:.6}}
      `}</style>

      {/* 星パーティクル背景 */}
      <div ref={starsRef} style={S.starsBg} />

      {/* タイトルオーバーレイ */}
      <div style={S.overlay}>
        <div style={S.titleWrap}>
          <div style={S.titleShadow}>三国パンダ</div>
          <div style={S.titleMain}>三国パンダ</div>
        </div>

        {/* インクバー */}
        <div style={S.inkBar} />

        <div style={S.sub}>S A N G O K U &nbsp; P A N D A</div>

        <button
          style={S.btn}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          onClick={onStart}
        >
          {/* 内枠装飾 */}
          <span style={{
            content: '', position: 'absolute',
            border: '1px solid rgba(192,57,43,0.35)',
            inset: 3, display: 'block', pointerEvents: 'none',
          }} />
          は &nbsp; じ &nbsp; め &nbsp; る
        </button>
      </div>
    </>
  );
}
