"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import type { Lang } from "@/data/portfolio";
import type { SceneApi, Telemetry, View } from "@/lib/boosterScene";

const TXT = {
  fr: {
    title: "Le vol en 3D",
    launch: "Lancer la scène 3D",
    hint: "Fais glisser pour tourner, molette ou deux doigts pour zoomer.",
    loading: "Chargement…",
    error: "La scène 3D ne peut pas s'afficher sur cet appareil. La vidéo du vol est plus bas, dans les images.",
    missions: { rtls: "Retour au pas de tir", asds: "Barge en mer" },
    views: { follow: "Suivre le booster", overview: "Toute la trajectoire" },
    play: "Lecture", pause: "Pause", replay: "Rejouer", real: "Temps réel", time: "Temps de vol",
    phases: ["Montée", "Séparation", "Flip", "Boostback", "Phase balistique", "Entry burn", "Descente aérodynamique", "Landing burn"],
    down: "Posé", alt: "Altitude", speed: "Vitesse", q: "Pression dyn.", thrust: "Poussée",
    note: "Positions, orientation et poussée sont calculées par le modèle, sans vent. Le dessin du booster, des flammes, des pieds et de la barge est illustratif.",
    dec: ",",
  },
  en: {
    title: "The flight in 3D",
    launch: "Start the 3D scene",
    hint: "Drag to rotate, scroll or pinch to zoom.",
    loading: "Loading…",
    error: "The 3D scene cannot be displayed on this device. The flight video is further down, among the images.",
    missions: { rtls: "Return to launch site", asds: "Barge at sea" },
    views: { follow: "Follow the booster", overview: "Whole trajectory" },
    play: "Play", pause: "Pause", replay: "Replay", real: "Real time", time: "Flight time",
    phases: ["Ascent", "Separation", "Flip", "Boostback", "Coast", "Entry burn", "Aerodynamic descent", "Landing burn"],
    down: "Landed", alt: "Altitude", speed: "Speed", q: "Dyn. pressure", thrust: "Thrust",
    note: "Position, orientation and thrust are computed by the model, without wind. The drawing of the booster, flames, legs and barge is illustrative.",
    dec: ".",
  },
};

type Mission = "rtls" | "asds";

export default function BoosterScene({ lang, poster }: { lang: Lang; poster: string }) {
  const t = TXT[lang];
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<SceneApi | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [mission, setMission] = useState<Mission>("rtls");
  const [view, setView] = useState<View>("follow");
  const [playing, setPlaying] = useState(false);
  const [real, setReal] = useState(false);
  const [tm, setTm] = useState<Telemetry | null>(null);

  useEffect(() => () => api.current?.dispose(), []);

  const start = useCallback(async () => {
    setState("loading");
    try {
      const [mod, r, a] = await Promise.all([
        import("@/lib/boosterScene"),
        fetch("/data/booster/rtls.json").then((x) => x.json()),
        fetch("/data/booster/asds.json").then((x) => x.json()),
      ]);
      if (!host.current) return;
      api.current = mod.createBoosterScene(host.current, { rtls: r, asds: a }, { onTick: setTm, onPlaying: setPlaying });
      setState("ready");
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) api.current.play();
    } catch (e) {
      console.error(e);
      setState("error");
    }
  }, []);

  const num = (x: number, d = 0) => x.toFixed(d).replace(".", t.dec);
  const ended = tm ? tm.time >= tm.end - 0.06 : false;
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
        {state === "ready" && tm && (
          <div className="pointer-events-none absolute left-4 top-4 tabular-nums sm:left-6 sm:top-5">
            <p className="font-serif text-[1.5rem] leading-none sm:text-[1.9rem]">T+ {num(tm.time, 1)} s</p>
            <p className="mt-2 text-star">{ended ? t.down : t.phases[tm.phase - 1]}</p>
          </div>
        )}
        {state === "ready" && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-night/85 to-transparent" />}
        {state === "ready" && tm && (
          <dl className="pointer-events-none absolute bottom-3 left-4 right-4 grid grid-cols-4 gap-2 tabular-nums sm:bottom-5 sm:left-6 sm:right-auto sm:gap-8">
            {[
              [t.alt, tm.h >= 2000 ? `${num(tm.h / 1000, 1)} km` : `${num(tm.h)} m`],
              [t.speed, `${num(ended ? 0 : tm.v)} m/s`],
              [t.q, `${num(tm.q, 1)} kPa`],
              [t.thrust, `${num(ended ? 0 : tm.f)} kN`],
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
              type="range" min={0} max={tm.end} step={0.1} value={tm.time} aria-label={t.time} aria-valuetext={`${num(tm.time, 1)} s`}
              onChange={(e) => api.current?.seek(Number(e.target.value))}
              className="h-6 w-full min-w-0 cursor-pointer accent-star"
            />
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <div className="flex flex-wrap gap-2">
              {(["rtls", "asds"] as Mission[]).map((m) => (
                <button key={m} type="button" aria-pressed={mission === m} className={chip(mission === m)} onClick={() => { setMission(m); api.current?.setMission(m); }}>{t.missions[m]}</button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {(["follow", "overview"] as View[]).map((v) => (
                <button key={v} type="button" aria-pressed={view === v} className={chip(view === v)} onClick={() => { setView(v); api.current?.setView(v); }}>{t.views[v]}</button>
              ))}
              <button type="button" aria-pressed={real} className={chip(real)} onClick={() => { setReal(!real); api.current?.setRealTime(!real); }}>{t.real}</button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {tm.starts.map((s) => (
              <button key={s.phase} type="button" className={chip(tm.phase === s.phase)} onClick={() => api.current?.seek(s.t)}>{t.phases[s.phase - 1]}</button>
            ))}
          </div>
        </div>
      )}
      <p className="mt-3 max-w-[60rem] text-[0.85rem] text-faint">{state === "ready" ? `${t.hint} ${t.note}` : t.note}</p>
    </section>
  );
}
