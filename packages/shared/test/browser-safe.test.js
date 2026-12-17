import { describe, expect, it, vi } from 'vitest';
// Se algum import abaixo puxar o Rapier, esta fabrica roda e o import falha.
vi.mock('@dimforge/rapier3d-deterministic-compat', () => {
    throw new Error('Rapier carregado');
});
describe('exports para o navegador (review #8)', () => {
    it('./view e ./protocol nao carregam o Rapier', async () => {
        await expect(import('@septower/shared/view')).resolves.toBeDefined();
        const protocol = await import('@septower/shared/protocol');
        expect(protocol.parseCommand({ t: 'hard' })).toEqual({ t: 'hard' });
    });
    it('controle: "." carrega o Rapier (o mock acima pega)', async () => {
        // O Vitest embrulha o erro da fabrica; a causa prova que foi o NOSSO mock do Rapier.
        await expect(import('@septower/shared')).rejects.toMatchObject({ cause: { message: 'Rapier carregado' } });
    });
});
