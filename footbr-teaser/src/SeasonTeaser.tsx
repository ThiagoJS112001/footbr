import { Audio } from "@remotion/media";
import { TransitionSeries } from "@remotion/transitions";
import {
  AbsoluteFill, Easing, Img, Interactive, Sequence, Track, interpolate,
  staticFile, useCurrentFrame, useVideoConfig,
} from "remotion";
import "./season-teaser.css";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

function Stadium({ cover = false }: { cover?: boolean }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return <AbsoluteFill className={cover ? "season20-stadium is-cover" : "season20-stadium"}>
    <Img src={staticFile("footbr-20/estadio.webp")} style={{
      scale: interpolate(frame, [0, 5 * fps], [1.03, 1.13], clamp),
    }} />
  </AbsoluteFill>;
}

function Title({ first, accent }: { first: string; accent: string }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return <Interactive.Div name="Título da cena" className="season20-title" style={{
    opacity: interpolate(frame, [0, 0.24 * fps], [0.62, 1], clamp),
    translate: interpolate(frame, [0, 0.5 * fps], ["0px 35px", "0px 0px"], {
      ...clamp, easing: Easing.out(Easing.cubic),
    }),
  }}>
    <span>{first}</span>
    <span className="season20-accent">{accent}</span>
  </Interactive.Div>;
}

function Opening() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return <>
    <Stadium cover />
    <div className="season20-opening">
      <div className="season20-brand">
        <Img src={staticFile("footbr-20/escudo.png")} />
        <Interactive.Div name="Marca">Foot<span>BR</span> 2027</Interactive.Div>
      </div>
      <div className="season20-opening-copy">
        <Title first="Da Série D" accent="à Série A." />
      </div>
      <Interactive.Div name="Trajetória entre divisões" className="season20-path" style={{
        opacity: interpolate(frame, [0.3 * fps, 0.86 * fps], [0, 1], clamp),
        translate: interpolate(frame, [0.3 * fps, 0.86 * fps], ["0px 20px", "0px 0px"], clamp),
      }}>
        <span>D</span><b>→</b><span>C</span><b>→</b><span>B</span><b>→</b><span>A</span>
      </Interactive.Div>
    </div>
  </>;
}

function Feature({ first, accent, file, variant, note }: {
  first: string; accent: string; file: string; variant: "tactics" | "league"; note: string;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return <>
    <Stadium />
    <div className={`season20-feature season20-${variant}`}>
      <Title first={first} accent={accent} />
      <Interactive.Div name="Captura do jogo" className="season20-game-shot" style={{
        opacity: interpolate(frame, [0, 0.36 * fps], [0.4, 1], clamp),
        translate: interpolate(frame, [0, 0.6 * fps], ["0px 48px", "0px 0px"], {
          ...clamp, easing: Easing.out(Easing.cubic),
        }),
        scale: interpolate(frame, [0.6 * fps, 4 * fps], [1, 1.035], clamp),
      }}>
        <Img src={staticFile(file)} />
      </Interactive.Div>
      <Interactive.Div name="Legenda da captura" className="season20-feature-note">{note}</Interactive.Div>
    </div>
  </>;
}

function GoalSignal() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return <Interactive.Div name="Sinal do gol" className="season20-goal" style={{
    opacity: interpolate(frame, [0, 0.1 * fps, 0.5 * fps, 0.9 * fps], [0, 1, 1, 0], clamp),
    translate: interpolate(frame, [0, 0.24 * fps], ["0px 12px", "0px 0px"], clamp),
  }}>GOL!</Interactive.Div>;
}

function Matchday() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return <>
    <Stadium />
    <div className="season20-feature season20-match">
      <Title first="Rodada" accent="ao vivo." />
      <Interactive.Div name="Jogos da rodada" className="season20-game-shot" style={{
        opacity: interpolate(frame, [0, 0.34 * fps], [0.4, 1], clamp),
        translate: interpolate(frame, [0, 0.55 * fps], ["0px 36px", "0px 0px"], {
          ...clamp, easing: Easing.out(Easing.cubic),
        }),
        scale: interpolate(frame, [0.55 * fps, 4 * fps], [1, 1.035], clamp),
      }}>
        <Sequence name="Placar aos 19 minutos" durationInFrames={2 * fps} layout="none">
          <Img src={staticFile("footbr-20/placar-antes.jpg")} />
        </Sequence>
        <Sequence name="Placar atualizado após o gol" from={2 * fps} durationInFrames={2 * fps} layout="none">
          <Img src={staticFile("footbr-20/placar-depois.jpg")} />
        </Sequence>
      </Interactive.Div>
      <Sequence name="Gol no seu jogo" from={2 * fps} durationInFrames={fps} layout="none">
        <GoalSignal />
      </Sequence>
      <Interactive.Div name="Legenda da rodada" className="season20-feature-note">
        Seu jogo e os outros placares da rodada
      </Interactive.Div>
    </div>
  </>;
}

function EndCard() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return <>
    <Stadium cover />
    <div className="season20-end">
      <Interactive.Div name="Escudo FootBR" className="season20-end-mark" style={{
        scale: interpolate(frame, [0, 0.46 * fps], [0.85, 1], {
          ...clamp, easing: Easing.out(Easing.cubic),
        }),
      }}>
        <Img src={staticFile("footbr-20/escudo.png")} />
      </Interactive.Div>
      <Interactive.Div name="FootBR 2027" className="season20-end-name">Foot<span>BR</span></Interactive.Div>
      <Interactive.Div name="Edição" className="season20-end-year">2027</Interactive.Div>
      <Interactive.Div name="Gênero do jogo" className="season20-end-note">Manager de futebol</Interactive.Div>
    </div>
  </>;
}

export function SeasonTeaser() {
  const { fps } = useVideoConfig();
  return <AbsoluteFill className="season20">
    <TransitionSeries name="Teaser FootBR 2027">
      <TransitionSeries.Sequence name="Da Série D à Série A" durationInFrames={5 * fps}>
        <Opening />
      </TransitionSeries.Sequence>
      <TransitionSeries.Sequence name="Escalação e tática" durationInFrames={4 * fps}>
        <Feature first="A escalação" accent="é sua." file="footbr-20/tatica.jpg" variant="tactics" note="Escolha os titulares e ajuste a tática" />
      </TransitionSeries.Sequence>
      <TransitionSeries.Sequence name="Rodada ao vivo" durationInFrames={4 * fps}>
        <Matchday />
      </TransitionSeries.Sequence>
      <TransitionSeries.Sequence name="Pirâmide brasileira" durationInFrames={4 * fps}>
        <Feature first="160 clubes" accent="no Brasil." file="footbr-20/serie-d.jpg" variant="league" note="Séries A, B, C e D na temporada de 2027" />
      </TransitionSeries.Sequence>
      <TransitionSeries.Sequence name="Assinatura FootBR" durationInFrames={3 * fps}>
        <EndCard />
      </TransitionSeries.Sequence>
    </TransitionSeries>
    <Track name="Trilha do teaser">
      <Audio name="Brazilian Dança Phonk · trecho de 00:15 a 00:35"
        src={staticFile("footbr-20/trilha-phonk-15s.wav")} durationInFrames={20 * fps}
        volume={(frame) => interpolate(frame, [0, 0.1 * fps, 19.5 * fps, 20 * fps - 1], [0.103, 0.206, 0.206, 0], clamp)} />
    </Track>
  </AbsoluteFill>;
}
