// Excecoes do card: onde uma regra (rules.ts) muda o efeito de um personagem num modo e dificuldade, o card diz.
// Lido de DIFFICULTIES, como o sim (sim.ts createSeat, light/dark): o texto acompanha o numero sem copia a mao.
import { DIFFICULTIES, resolveModifiers, SUPREME, type DifficultyId } from './shared.js';
import type { CharacterId } from '@septower/shared/view';

type Mods = ReturnType<typeof resolveModifiers>;

const LABEL: Readonly<Record<DifficultyId, string>> = { INTERN: 'INTERN', PLENO: 'PLENO', STAFF: 'STAFF', FRIDAY_18H: 'Sexta 18h' };
const pct = (mul: number): number => Math.round(Math.abs(mul - 1) * 100);
const secs = (s: number): string => `${String(s).replace('.', ',')}\u00a0s`;

/**
 * Frase de cada modificador que uma regra troca. Chave sem frase devolve undefined: o teste
 * (controller/test/exceptions.test.ts) falha, para quem trocar um modificador novo escrever a frase.
 */
export function modPhrase<K extends keyof Mods>(key: K, value: Mods[K], base: Mods): string | null | undefined {
  switch (key) {
    case 'hardDropMul': {
      const v = value as number;
      return `hard drop ${pct(v)}% mais ${v < 1 ? 'lento' : 'rápido'}`;
    }
    case 'megaPieceEvery': {
      const v = value as number;
      return v > 0 ? `a peça acoplada vem a cada ${v} peças` : 'sem peça acoplada';
    }
    case 'finishHoldExtraSeconds': {
      const v = value as number;
      return v === 0 ? 'chega sem a estabilidade extra' : `precisa de +${secs(v)} de estabilidade na chegada`;
    }
    case 'layoutShift': return (value as number) === 0 ? 'a peça não pula ao levar magia' : 'a peça pula ao levar magia';
    case 'rivalLasso': return value ? null : 'o laço da suprema não puxa a peça do rival';
    case 'selfShield': return value ? null : 'a Planta Aprovada não dá escudo';
    case 'gridSnap': {
      const v = value as Mods['gridSnap'];
      const b = base.gridSnap;
      if (!v || !b) return v ? null : 'sem Snap to Grid';
      const parts: string[] = [];
      if (v.tremorSeconds !== b.tremorSeconds) parts.push(v.tremorSeconds === 0 ? 'o encaixe torto não treme' : `o encaixe torto treme por ${secs(v.tremorSeconds)}`);
      if (v.frictionMul !== b.frictionMul) parts.push(`o encaixe alinhado ganha +${pct(v.frictionMul)}% de atrito`);
      if (v.tolerance !== b.tolerance) parts.push(`a folga do encaixe é ${v.tolerance > b.tolerance ? 'maior' : 'menor'}`);
      return parts.length ? parts.join(' e ') : null;
    }
    default: return undefined;
  }
}

/** Frases das regras por personagem: [onde, frase]. Frase undefined = modificador sem texto (o teste pega). */
export function ruleChanges(id: CharacterId): { where: string; phrase: string | null | undefined }[] {
  const base = resolveModifiers(id);
  const out: { where: string; phrase: string | null | undefined }[] = [];
  const mods = (where: string, m: Readonly<Partial<Mods>> | undefined) => {
    if (!m) return;
    for (const k of Object.keys(m) as (keyof Mods)[]) out.push({ where, phrase: modPhrase(k, m[k] as never, base) });
  };
  for (const d of Object.values(DIFFICULTIES)) {
    const at = LABEL[d.id];
    mods(`RACE ${at}`, d.raceCharacterMods?.[id]);
    mods(`SURVIVAL ${at} com 6 vagas`, d.survivalCharacterMods6p?.[id]);
    if (id === 'emilson') {
      if (d.puzzleSwarmFix === false) out.push({ where: `PUZZLE ${at}`, phrase: 'a Orquestração Swarm não corrige bloco' });
      if (d.survivalSwarmFix === false) out.push({ where: `SURVIVAL ${at}`, phrase: 'a Orquestração Swarm não corrige bloco' });
    }
    if (id === 'aurelio') {
      for (const [mode, n] of [['PUZZLE', d.puzzleQualityGateBlocks], ['SURVIVAL', d.survivalQualityGateBlocks]] as const) {
        if (n === undefined || n === SUPREME.aurelio.qualityGateBlocks) continue;
        out.push({ where: `${mode} ${at}`, phrase: `o Quality Gate perdoa ${n} ${n === 1 ? 'perda' : 'perdas'}, não ${SUPREME.aurelio.qualityGateBlocks}` });
      }
    }
    if (id === 'nelcael') {
      if (d.puzzleBridgeSeconds === 0) out.push({ where: `PUZZLE ${at}`, phrase: 'o Conserto Relâmpago não faz ponte' });
      if (d.survivalBridgeSeconds === 0) out.push({ where: `SURVIVAL ${at}`, phrase: 'o Conserto Relâmpago não faz ponte' });
    }
  }
  return out;
}

/**
 * Linhas "Exceção" do card: uma por lugar; lugares com as mesmas frases juntam numa linha. Lugar com contagem de vagas
 * ("com 6 vagas") fica em linha própria: junto de outro ("Na RACE INTERN e SURVIVAL Sexta 18h com 6 vagas") as vagas
 * pareciam valer também para o outro lugar (review #142).
 */
export function cardExceptions(id: CharacterId): string[] {
  const byWhere = new Map<string, string[]>();
  for (const { where, phrase } of ruleChanges(id)) {
    if (!phrase) continue;
    const list = byWhere.get(where) ?? [];
    if (!list.includes(phrase)) list.push(phrase);
    byWhere.set(where, list);
  }
  const byText = new Map<string, string[]>();
  for (const [where, list] of byWhere) {
    const text = list.join('; ');
    const key = / vagas$/.test(where) ? `${where}\n${text}` : text;
    byText.set(key, [...(byText.get(key) ?? []), where]);
  }
  return [...byText].map(([key, wheres]) => `Na ${joinWheres(wheres)}: ${key.slice(key.indexOf('\n') + 1)}.`);
}

/** "a", "a e b", "a, b e c". */
function joinWheres(wheres: string[]): string {
  return wheres.length > 1 ? `${wheres.slice(0, -1).join(', ')} e ${wheres[wheres.length - 1]}` : wheres[0] ?? '';
}
