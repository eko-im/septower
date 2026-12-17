/** SSOT de unidades fisicas. 1 cubo = 1.0 m. */
export const PHYSICS = {
    tickHz: 120,
    dt: 1 / 120,
    gravity: -9.81,
    cellSize: 1.0,
    gridStep: 0.5,
    /** Meia aresta usada nas consultas de colisao da peca ativa (folga p/ encostar de lado). */
    queryHalfExtent: 0.48,
    /**
     * Meia aresta lateral (x/z) da mesma consulta. Menor que a vertical: blocos pousados derivam
     * alguns cm e, com 0.48, um vizinho 0.03 m fora da grade travava a peca no ar ao passar
     * do lado (medido: L parou 1.2 m acima do pedestal e caiu solta).
     */
    querySideHalfExtent: 0.4,
    baseFallSpeed: 2.0,
    softDropMultiplier: 3,
    hardDropSpeed: 30,
    /** Distancia horizontal entre pedestais na simulacao (o arco de 15 graus e so visual). */
    seatSpacing: 14,
    pedestalHalfWidth: 2,
    pedestalHalfDepth25D: 0.5,
    pedestalHalfDepth3D: 2,
    spawnClearance: 6,
    killPlaneY: -10,
    /**
     * A4 (auditoria): peca ATIVA cuja celula mais baixa passa da base do pedestal ja nao pousa em nada.
     * Antes ela caia ate o killPlaneY: ~6 s sem nada para fazer. Blocos pousados seguem no killPlaneY.
     */
    activeLostY: -1,
    baseFriction: 0.9,
    baseDensity: 1.0,
    /** Iteracoes do solver do Rapier no 3D (padrao 4). Ver Match: custo do STAFF com 7 torres. */
    solverIterations3D: 2,
    /** Ticks de espera entre repeticoes de mover/girar (Zeno reduz). */
    inputCooldownTicks: 8,
};
export const MAX_SEATS = 7;
