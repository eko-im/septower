// shortcut: @septower/shared nao exporta roster/rules sem levar o sim (Rapier). Estes dois arquivos nao importam nada,
// entao o caminho relativo e seguro no navegador. Trocar por '@septower/shared/roster' quando o pacote exportar.
export { ROSTER, type Character, type CharacterId } from '../../../packages/shared/src/roster.js';
export { DIFFICULTIES, type DifficultyId } from '../../../packages/shared/src/rules.js';
export { PHYSICS } from '../../../packages/shared/src/constants.js';
