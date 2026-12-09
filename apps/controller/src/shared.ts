// shortcut: @septower/shared nao exporta roster/rules/constants sem levar o sim (Rapier). Estes arquivos nao importam nada,
// entao o caminho relativo e seguro no navegador. Trocar por '@septower/shared/roster' quando o pacote exportar.
export { resolveModifiers, ROSTER, SUPREME, type Character } from '../../../packages/shared/src/roster.js';
export { DIFFICULTIES, MAGIC, type DifficultyId } from '../../../packages/shared/src/rules.js';
export { PHYSICS } from '../../../packages/shared/src/constants.js';
