'use client';
import { useEffect, useRef } from 'react';

const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
  6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};

/** Which way to turn the cube so the given number faces the player. */
const FACE_TURN: Record<number, [number, number]> = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };
/** Where each number sits on the cube (opposite faces add up to 7). */
const FACE_PLACE: Record<number, string> = { 1: 'rotateY(0deg)', 6: 'rotateY(180deg)', 2: 'rotateY(90deg)', 5: 'rotateY(-90deg)', 3: 'rotateX(90deg)', 4: 'rotateX(-90deg)' };

interface Skin { face: string; pip: string; glow: string }

/**
 * A real 3D die. Rolling tumbles the whole cube through several turns and lands on the final face, using only GPU transforms
 * (no re-render per frame), so it stays smooth on a phone. While `rolling` the value may still change (the server's answer can
 * arrive after the tap): the cube just keeps turning toward the new face.
 */
export function Dice({ value, rolling, canRoll, color, onRoll, size = 80, flat = false, skin = { face: '#ffffff', pip: '#111827', glow: '#ffffff' } }: {
  value: number | null; rolling: boolean; canRoll: boolean; color: string; onRoll: () => void; size?: number;
  /** Drop the glow/outline so the die can sit inside a coloured pad. */
  flat?: boolean;
  skin?: Skin;
}) {
  const edge = size * 0.74;
  const shown = value ?? 1;
  const spins = useRef(0);
  const wasRolling = useRef(false);
  // Each roll adds whole extra turns, so the cube always tumbles forward and ends on the right face.
  if (rolling && !wasRolling.current) spins.current += 1;
  useEffect(() => { wasRolling.current = rolling; }, [rolling]);

  const [rx, ry] = FACE_TURN[shown];
  const extra = spins.current * 360;
  const turn = `rotateX(${rx + extra * 2}deg) rotateY(${ry + extra * 3}deg)`;
  const pip = size * 0.13;

  return (
    <button
      type="button"
      aria-label={canRoll ? 'Roll dice' : value ? `Dice showing ${value}` : 'Dice'}
      disabled={!canRoll}
      onClick={onRoll}
      className={`relative grid shrink-0 place-items-center disabled:cursor-default ${canRoll && !rolling ? 'dice-ready' : ''} ${rolling ? 'dice-hop' : ''}`}
      style={{
        width: size, height: size, perspective: size * 5, borderRadius: size * 0.2,
        boxShadow: flat ? undefined : canRoll ? `0 0 0 4px ${color}, 0 10px 30px ${color}88` : undefined,
      }}
    >
      {/* soft shadow on the "table" that shrinks while the die is in the air */}
      <span aria-hidden="true" className="dice-shadow absolute bottom-[4%] left-1/2 h-[10%] w-[60%] -translate-x-1/2 rounded-full bg-black/40 blur-[3px]" />
      <span
        className="relative block"
        style={{
          width: edge, height: edge, transformStyle: 'preserve-3d', willChange: 'transform',
          transform: `${turn}`,
          transition: rolling ? 'transform 640ms cubic-bezier(.2,.7,.25,1)' : 'transform 220ms ease-out',
        }}
      >
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <span
            key={n}
            aria-hidden="true"
            className="absolute inset-0 grid grid-cols-3 grid-rows-3"
            style={{
              transform: `${FACE_PLACE[n]} translateZ(${edge / 2}px)`, backfaceVisibility: 'hidden', padding: edge * 0.14, borderRadius: edge * 0.2,
              background: `linear-gradient(145deg, ${skin.face}, ${skin.face} 60%, rgba(0,0,0,.14))`,
              boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.12), inset 0 -3px 6px rgba(0,0,0,.12)',
            }}
          >
            {Array.from({ length: 9 }, (_, i) => {
              const on = PIPS[n].some(([px, py]) => px === i % 3 && py === Math.floor(i / 3));
              return <span key={i} className="m-auto rounded-full" style={{ width: pip, height: pip, background: on ? skin.pip : 'transparent', boxShadow: on ? 'inset 0 1px 2px rgba(0,0,0,.35)' : undefined }} />;
            })}
          </span>
        ))}
      </span>
    </button>
  );
}
