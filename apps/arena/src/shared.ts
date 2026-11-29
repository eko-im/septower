// Valores (nao tipos) do pacote shared que a arena le. Nenhum destes arquivos importa o Rapier.
// Tipos vem de '@septower/shared/view'.
// shortcut: caminho relativo porque o package.json do shared so exporta ".", view, protocol e net;
// trocar por '@septower/shared/rules' etc. quando o dono do shared exportar esses caminhos.
export { MODES, EPISODES, DIFFICULTIES, matchRules } from '../../../packages/shared/src/rules.js';
export type { ThemeId, ModeId, DifficultyId, EpisodeId } from '../../../packages/shared/src/rules.js';
export { ROSTER, resolveModifiers, SUPREME } from '../../../packages/shared/src/roster.js';
export { PHYSICS, MAX_SEATS } from '../../../packages/shared/src/constants.js';
export { PIECE_CELLS } from '../../../packages/shared/src/pieces.js';
