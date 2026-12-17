/**
 * Ids base de efeito (docs/0002). O cliente faz `switch` exaustivo em `EffectBase`: id novo
 * sem desenho quebra o `tsc`. `stress` vem como `stress:<idDoCorpo>`.
 */
export const EFFECT_IDS = [
    // round 2 (passivos e deficiencias)
    'json-terminal', 'crisis', 'pixel-tremor', 'adr-review', 'stress',
    // round 3 (supremos e magia recebida)
    'rotation-lock', 'fake-preview', 'low-contrast', 'z-index', 'bridge', 'cors', 'laser',
    'status-modal', 'context-switch', 'quality-gate', 'jelly',
];
/** `stress:12` -> `stress`; o resto e o proprio id. */
export const effectBase = (id) => (id.startsWith('stress:') ? 'stress' : id);
