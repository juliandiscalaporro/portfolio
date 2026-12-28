"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import type { Lang } from "@/data/portfolio";
import type { BureauApi, BureauTelemetry, BureauView } from "@/lib/bureauScene";

const FLIGHTS = ["calme", "loin", "retard"] as const;
type Flight = (typeof FLIGHTS)[number];

const TXT = {
  fr: {
    title: "L'atterrissage en 3D",
    launch: "Lancer la scène 3D",
    hint: "Fais glisser pour tourner, molette ou deux doigts pour zoomer.",
    loading: "Chargement…",
    error: "La scène 3D ne peut pas s'afficher sur cet appareil. La vidéo du vol est plus bas, dans les images.",
    flights: { calme: "Vol type", loin: "Lâcher excentré", retard: "Retard de la caméra ignoré" },
    views: { room: "Vue de la pièce", camera: "Vue de la caméra" },
    play: "Lecture", pause: "Pause", replay: "Rejouer", slow: "Ralenti ×4", time: "Temps de vol",
    phases: ["Approche", "Descente finale", "Moteur coupé"], ok: "Posée", fail: "Bureau manqué",
    h: "Hauteur", d: "Écart", v: "Vitesse", f: "Poussée",
    tags: (n: number) => (n === 0 ? "Aucun repère reconnu" : n === 1 ? "1 repère reconnu" : `${n} repères reconnus`),
    note: "Positions, orientation, poussée et nombre de repères reconnus viennent du simulateur. Le décor et le jet sont illustratifs.",
    dec: ",",
  },
  en: {
    title: "The landing in 3D",
    launch: "Start the 3D scene",
    hint: "Drag to rotate, scroll or pinch to zoom.",
    loading: "Loading…",
    error: "The 3D scene cannot be displayed on this device. The flight video is further down, among the images.",
    flights: { calme: "Typical flight", loin: "Off-centre release", retard: "Camera delay ignored" },
    views: { room: "Room view", camera: "Camera view" },
    play: "Play", pause: "Pause", replay: "Replay", slow: "Slow motion ×4", time: "Flight time",
    phases: ["Approach", "Final descent", "Engine off"], ok: "Landed", fail: "Missed the desk",
    h: "Height", d: "Offset", v: "Speed", f: "Thrust",
    tags: (n: number) => (n === 0 ? "No marker recognised" : n === 1 ? "1 marker recognised" : `${n} markers recognised`),
    note: "Position, orientation, thrust and the number of recognised markers come from the simulator. The room and the jet are illustrative.",
    dec: ".",
  },
};

export default function BureauScene({ lang, poster }: { lang: Lang; poster: string }) {
  const t = TXT[lang];
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<BureauApi | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [flight, setFlight] = useState<Flight>("calme");
  const [view, setView] = useState<BureauView>("room");
  const [playing, setPlaying] = useState(false);
  const [slow, setSlow] = useState(false);
  const [tm, setTm] = useState<BureauTelemetry | null>(null);

  useEffect(() => () => api.current?.dispose(), []);

  const start = useCallback(async () => {
    setState("loading");
    try {
      const [mod, ...f] = await Promise.all([
        import("@/lib/bureauScene"),
        ...FLIGHTS.map((n) => fetch(`/data/fusee-bureau/${n}.json`).then((x) => x.json())),
      ]);
      if (!host.current) return;
      const data = Object.fromEntries(FLIGHTS.map((n, i) => [n, f[i]]));
      api.current = await mod.createBureauScene(host.current, data, { onTick: setTm, onPlaying: setPlaying });
      setState("ready");
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) api.current.play();
    } catch (e) {
      console.error(e);
      setState("error");
    }
  }, []);

  const num = (x: number, d = 0) => x.toFixed(d).replace(".", t.dec);
  const ended = tm ? tm.time >= tm.end - 0.02 : false;
  const chip = (on: boolean) =>
    `rounded-full border px-3 py-1 text-[0.85rem] transition-colors ${on ? "border-star text-star" : "border-line text-muted hover:border-star hover:text-star"}`;

  return (
    <section className="mt-14" aria-label={t.title}>
      <div className="relative h-[58vh] sm:h-[70vh] min-h-[24rem] max-h-[46rem] overflow-hidden rounded-[3px] bg-raised">
        <div ref={host} className="absolute inset-0 touch-none" />
        {state !== "ready" && (
          <>
            <Image src={poster} alt="" fill priority sizes="100vw" className="object-cover opacity-60" />
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-night/40 px-6 text-center">
              {state === "error" ? (
                <p className="max-w-prose text-paper">{t.error}</p>
              ) : (
                <>
                  <button type="button" onClick={start} disabled={state === "loading"} className="btn-primary">
                    {state === "loading" ? t.loading : t.launch}
                  </button>
                  <p className="text-[0.9rem] text-paper/80">{t.hint}</p>
                </>
              )}
            </div>
          </>
        )}
        {state === "ready" && <div className="pointer-events-none absolute left-0 top-0 h-40 w-72 bg-[radial-gradient(ellipse_at_top_left,rgba(12,18,32,0.9),transparent_72%)]" />}
        {state === "ready" && tm && (
          <div className="pointer-events-none absolute left-4 top-4 tabular-nums sm:left-6 sm:top-5">
            <p className="font-serif text-[1.5rem] leading-none sm:text-[1.9rem]">T+ {num(tm.time, 1)} s</p>
            <p className="mt-2 text-star">{ended ? (tm.ok ? t.ok : t.fail) : t.phases[tm.phase]}</p>
            <p className="mt-1 text-[0.85rem] text-paper/80">{t.tags(tm.tags)}</p>
          </div>
        )}
        {state === "ready" && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-night/85 to-transparent" />}
        {state === "ready" && tm && (
          <dl className="pointer-events-none absolute bottom-3 left-4 right-4 grid grid-cols-4 gap-2 tabular-nums sm:bottom-5 sm:left-6 sm:right-auto sm:gap-8">
            {[
              [t.h, `${num(tm.h * 100)} cm`],
              [t.d, `${num(tm.d * 100, 1)} cm`],
              [t.v, `${num(tm.v, 2)} m/s`],
              [t.f, `${num(tm.f, 1)} N`],
            ].map(([a, b]) => (
              <div key={a}>
                <dt className="text-[0.75rem] text-paper/70">{a}</dt>
                <dd className="text-[0.92rem] sm:text-[1.05rem]">{b}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      {state === "ready" && tm && (
        <div className="mt-4 space-y-4">
          <div className="flex items-center gap-4">
            <button type="button" className="btn min-w-[7.5rem] justify-center" onClick={() => (playing ? api.current?.pause() : api.current?.play())}>
              {playing ? t.pause : ended ? t.replay : t.play}
            </button>
            <input
              type="range" min={0} max={tm.end} step={0.02} value={tm.time} aria-label={t.time} aria-valuetext={`${num(tm.time, 1)} s`}
              onChange={(e) => api.current?.seek(Number(e.target.value))}
              className="h-6 w-full min-w-0 cursor-pointer accent-star"
            />
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <div className="flex flex-wrap gap-2">
              {FLIGHTS.map((f) => (
                <button key={f} type="button" aria-pressed={flight === f} className={chip(flight === f)} onClick={() => { setFlight(f); api.current?.setFlight(f); api.current?.play(); }}>{t.flights[f]}</button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {(["room", "camera"] as BureauView[]).map((v) => (
                <button key={v} type="button" aria-pressed={view === v} className={chip(view === v)} onClick={() => { setView(v); api.current?.setView(v); }}>{t.views[v]}</button>
              ))}
              <button type="button" aria-pressed={slow} className={chip(slow)} onClick={() => { setSlow(!slow); api.current?.setSlow(!slow); }}>{t.slow}</button>
            </div>
          </div>
        </div>
      )}
      <p className="mt-3 max-w-[60rem] text-[0.85rem] text-faint">{state === "ready" ? `${t.hint} ${t.note}` : t.note}</p>
    </section>
  );
}
