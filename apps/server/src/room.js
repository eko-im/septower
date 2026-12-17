// Uma sala: lobby, vagas, partida e bots. Nao sabe de sockets: fala com `Peer`.
import { randomInt } from 'node:crypto';
import { Match, MAX_SEATS, PHYSICS, ROSTER, Rng, SERIES_BREAK_SECONDS, SNAPSHOT_EVERY_TICKS, DEFAULT_ROOM_CONFIG, seriesEpisodes, placerCommand } from '@septower/shared';
/**
 * Comandos do bot neste tick (chamar todo tick): o bot de encaixe do shared escolhe giro e
 * coluna e manda 1 comando por vez, como um celular. Junto do hard drop, com carga, um supremo
 * (30% light, senao dark num alvo valido sorteado pelo Rng do bot). Exportado para o teste de
 * balanceamento usar a mesma regra.
 */
export function botTurn(match, bot) {
    const cmd = placerCommand(match, bot);
    const out = cmd ? [cmd] : [];
    const castTick = bot.castAfterTicks !== undefined && bot.bornTick !== undefined && match.tick - bot.bornTick === bot.castAfterTicks;
    if ((cmd?.t === 'hard' || castTick) && match.seats[bot.matchIndex].charge > 0) {
        const targets = match.targetsOf(bot.matchIndex);
        const darkOnly = match.seats[bot.matchIndex].character === 'dorval'; // Dorval nao tem light
        const light = !darkOnly && (bot.rng.next() < 0.3 || targets.length === 0);
        if (light)
            out.push({ t: 'magic', side: 'light' });
        else if (targets.length > 0)
            out.push({ t: 'magic', side: 'dark', target: targets[bot.rng.int(targets.length)] });
    }
    return out;
}
/**
 * R11: teto da serie, em s do start ao placar final. Igual ao topo da faixa da sessao
 * (tools/sim-playtest/kpi.ts SESSION_DURATION). Se o proximo episodio, na media dos ja jogados,
 * passaria do teto, a serie para no episodio atual. Medido: RACE Sexta 18h tem episodios de 40-60 s,
 * entao 4 + 3 intervalos davam 202-302 s.
 */
export const SERIES_MAX_SECONDS = 180;
/** #77: depois do ultimo socket sair, a partida ainda conta como em curso por este tempo. */
export const LIVE_GRACE_MS = 60_000;
/** Auditoria 2 G1: pecas seguidas sem nenhum toque ate a pessoa sair da partida (~15 s no INTERN). */
export const AFK_PIECES = 4;
export class Room {
    code;
    opts;
    phase = 'lobby';
    config = { ...DEFAULT_ROOM_CONFIG };
    host = null;
    /** A primeira arena (a do `create`) e o unico host da sala; ninguem herda o papel (#78). */
    hostTaken = false;
    arenas = new Set();
    seats = Array.from({ length: MAX_SEATS }, () => null);
    match = null;
    bots = [];
    /** matchIndex da pessoa -> piecesSpawned no ultimo comando (G1, AFK). */
    lastInput = new Map();
    series = null;
    finalResults = null;
    bySeatPeer = new Map();
    lastActive = Date.now();
    /** Ultima saida de socket (#77): queda de Wi-Fi da sala inteira ainda conta como partida em curso por LIVE_GRACE_MS. */
    lastSeen = 0;
    constructor(code, opts) {
        this.code = code;
        this.opts = opts;
    }
    /** Celulares ligados agora (vagas humanas com socket). */
    get players() {
        return this.bySeatPeer.size;
    }
    get connected() {
        return this.arenas.size + this.bySeatPeer.size;
    }
    state() {
        const seats = [];
        for (const s of this.seats) {
            if (!s)
                continue;
            seats.push({
                index: s.index, name: s.name, character: s.character, ready: s.ready,
                connected: s.peer !== null, bot: s.bot, matchIndex: s.matchIndex,
            });
        }
        return {
            code: this.code, phase: this.phase, config: this.config, joinUrl: `${this.opts.joinUrl}${this.opts.joinUrl.includes('?') ? '&' : '?'}room=${this.code}`, seats,
            ...(this.series ? { series: this.seriesState(this.series) } : {}),
        };
    }
    seriesState(sr) {
        const totals = [...sr.totals.values()].sort((a, b) => b.wins - a.wins || b.height - a.height || a.lostBlocks - b.lostBlocks || a.matchIndex - b.matchIndex);
        const done = this.phase === 'results' && sr.at === sr.episodes.length - 1;
        return {
            episode: sr.episodes[sr.at], index: sr.at + 1, of: sr.episodes.length, totals: totals.map((t) => ({ ...t, height: +t.height.toFixed(2) })),
            nextInSeconds: sr.breakTicks > 0 ? Math.ceil(sr.breakTicks / PHYSICS.tickHz) : null, done,
        };
    }
    everyone() {
        return [...this.arenas, ...this.bySeatPeer.keys()];
    }
    broadcastState() {
        const data = JSON.stringify({ t: 'room', state: this.state() });
        for (const p of this.everyone())
            p.sendRaw(data);
    }
    replayResults(peer) {
        if (this.finalResults !== null)
            peer.sendRaw(this.finalResults);
    }
    // ---- arena ----
    addArena(peer) {
        this.arenas.add(peer);
        // #78: `watch` com codigo adivinhado nunca vira host, nem com a TV fora. So a conexao do create e host.
        if (!this.hostTaken) {
            this.host = peer;
            this.hostTaken = true;
        }
        peer.send({ t: 'role', role: this.host === peer ? 'host' : 'spectator' });
        peer.send({ t: 'room', state: this.state() });
        this.replayResults(peer);
        if (this.match) {
            peer.send({ t: 'shapes', shapes: this.match.allShapes() });
            peer.send({ t: 'snapshot', snap: this.match.snapshot(false) });
        }
    }
    // ---- controle ----
    /** Vaga livre mais baixa, so no lobby. */
    join(peer, name, token) {
        if (this.phase !== 'lobby')
            return 'wrong_phase';
        const index = this.seats.findIndex((s) => s === null);
        if (index < 0)
            return 'room_full';
        const seat = { index, name, character: null, ready: false, token, peer, bot: false, matchIndex: null };
        this.seats[index] = seat;
        this.bySeatPeer.set(peer, seat);
        return seat;
    }
    /** O token ja foi achado pelo servidor; aqui so religa o socket. O socket velho e fechado. */
    resume(peer, seatIndex) {
        const seat = this.seats[seatIndex];
        if (!seat || seat.bot)
            return null;
        if (seat.peer && seat.peer !== peer) {
            this.bySeatPeer.delete(seat.peer);
            seat.peer.close(4001, 'seat resumed elsewhere');
        }
        seat.peer = peer;
        this.bySeatPeer.set(peer, seat);
        return seat;
    }
    /** Socket caiu: arena sai; vaga humana fica guardada para o resume. */
    drop(peer) {
        this.lastSeen = Date.now();
        if (this.arenas.delete(peer)) {
            if (this.host === peer)
                this.host = null; // #78: sem heranca; a sala segue, sem host
            return;
        }
        const seat = this.bySeatPeer.get(peer);
        if (seat) {
            this.bySeatPeer.delete(peer);
            seat.peer = null;
            // Soft drop segurado quando a rede cai nao fica ligado ate o resume (o 'soltar' do celular nunca chega).
            if (this.match && seat.matchIndex !== null)
                this.match.push(seat.matchIndex, { t: 'soft', on: false });
            this.broadcastState();
        }
    }
    /** Mensagem de um socket ja ligado a esta sala. */
    handle(peer, msg) {
        this.lastActive = Date.now();
        const seat = this.bySeatPeer.get(peer);
        const isHost = this.host === peer;
        switch (msg.t) {
            case 'config':
                if (!isHost)
                    return 'not_host';
                if (this.phase !== 'lobby')
                    return 'wrong_phase';
                this.config = msg.config;
                this.broadcastState();
                return null;
            case 'start':
                if (!isHost)
                    return 'not_host';
                if (this.opts.draining?.())
                    return 'server_full';
                return this.start();
            case 'end':
                if (!isHost)
                    return 'not_host';
                if (this.phase !== 'playing' || !this.match)
                    return 'wrong_phase';
                this.match.endNow();
                this.sendSnapshots(this.match);
                this.finish(this.match);
                return null;
            case 'again':
                if (!isHost)
                    return 'not_host';
                if (this.phase !== 'results')
                    return 'wrong_phase';
                this.toLobby();
                return null;
            case 'pick': {
                if (!seat)
                    return 'not_seated';
                if (this.phase !== 'lobby')
                    return 'wrong_phase';
                if (this.seats.some((s) => s && s !== seat && s.character === msg.character))
                    return 'character_taken';
                seat.character = msg.character;
                this.broadcastState();
                return null;
            }
            case 'ready':
                if (!seat)
                    return 'not_seated';
                if (this.phase !== 'lobby')
                    return 'wrong_phase';
                if (msg.on && !seat.character)
                    return 'not_ready';
                seat.ready = msg.on;
                this.broadcastState();
                return null;
            case 'cmd':
                if (!seat)
                    return 'not_seated';
                // Fora da partida, comando e ignorado em silencio (toque atrasado no celular nao e erro).
                if (this.phase === 'playing' && this.match && seat.matchIndex !== null) {
                    const cmd = msg.cmd;
                    // Alvo fora de self.targets: avisa o celular em vez de descartar calado (review r3 #6).
                    if (cmd.t === 'magic' && cmd.side === 'dark' && !this.match.targetsOf(seat.matchIndex).includes(cmd.target)) {
                        return 'bad_target';
                    }
                    this.match.push(seat.matchIndex, cmd);
                    this.lastInput.set(seat.matchIndex, this.match.seats[seat.matchIndex].piecesSpawned);
                }
                return null;
            default:
                // create/watch/join/resume sao tratados pelo servidor antes de chegar aqui.
                return 'wrong_phase';
        }
    }
    start() {
        if (this.phase !== 'lobby')
            return 'wrong_phase';
        const humans = this.seats.filter((s) => s !== null);
        if (humans.some((s) => s.peer && !s.ready))
            return 'not_ready';
        const seed = this.opts.matchSeed ?? randomInt(2 ** 31);
        const rng = new Rng(seed);
        const free = this.seats.map((s, i) => (s ? -1 : i)).filter((i) => i >= 0);
        const taken = new Set(humans.map((s) => s.character));
        const pool = ROSTER.map((c) => c.id).filter((id) => !taken.has(id));
        for (const index of free.slice(0, this.config.bots)) {
            const character = pool.splice(rng.int(pool.length), 1)[0] ?? null;
            this.seats[index] = { index, name: `bot ${index + 1}`, character, ready: true, token: null, peer: null, bot: true, matchIndex: null };
        }
        const playing = this.seats.filter((s) => s !== null);
        if (playing.length === 0)
            return 'no_seats';
        playing.forEach((s, i) => { s.matchIndex = i; });
        this.series = this.config.series
            ? { seed, episodes: seriesEpisodes(this.config.difficulty), at: 0, totals: new Map(playing.map((s) => [s.matchIndex, { matchIndex: s.matchIndex, wins: 0, height: 0, lostBlocks: 0 }])), breakTicks: 0, playedTicks: 0 }
            : null;
        this.play(seed, this.series ? this.series.episodes[0] : this.config.episode);
        return null;
    }
    /** Uma partida com as vagas ja sentadas (start, ou o proximo episodio da serie). */
    play(seed, episode) {
        const playing = this.seats.filter((s) => s !== null && s.matchIndex !== null);
        const match = new Match({
            seed,
            seats: playing.map((s) => ({ character: s.character })),
            mode: this.config.mode,
            difficulty: this.config.difficulty,
            episode,
            theme: this.config.theme,
        });
        const dev = this.opts.devGoalHeight;
        if (dev !== undefined && Number.isFinite(match.mode.goalHeight)) {
            // shortcut: Match.mode e readonly e rules.ts/sim.ts nao sao deste PR; so dev/E2E usa isto.
            // Trocar por um campo goalHeight no MatchConfig quando o dono do sim expor.
            match.mode = { ...match.mode, goalHeight: dev };
        }
        this.match = match;
        // Auditoria 2 G1: so pessoas contam como AFK; a peca 0 e a de antes da primeira.
        this.lastInput = new Map(playing.filter((s) => !s.bot).map((s) => [s.matchIndex, 0]));
        // CA-04: com humano na sala o bot solta no ritmo de gente; so bots mantem o ritmo dos playtests.
        const fast = this.opts.botEveryTicks;
        const pace = playing.some((s) => !s.bot) ? (this.opts.humanBotEveryTicks ?? fast) : fast;
        // Cada bot tem seu Rng derivado da seed da partida: replay identico, nunca Math.random.
        this.bots = playing.filter((s) => s.bot).map((s) => ({
            matchIndex: s.matchIndex, paceTicks: pace, rng: new Rng((seed ^ Math.imul(0x9e3779b9, s.index + 1)) >>> 0),
            ...(pace > fast ? { castAfterTicks: fast } : {}),
        }));
        this.phase = 'playing';
        this.broadcastState();
        const shapes = JSON.stringify({ t: 'shapes', shapes: match.shapes() });
        for (const a of this.arenas)
            a.sendRaw(shapes);
    }
    /** Soma os segmentos desta sala no passo do agendador; true inclusive no passo que manda os resultados. */
    step(parts) {
        const sr = this.series;
        if (sr && sr.breakTicks > 0) {
            // Intervalo da serie (so existe em results): conta em ticks do agendador (o relogio manual do teste e do sim anda igual).
            if (--sr.breakTicks === 0) {
                sr.at++;
                this.finalResults = null;
                this.play((sr.seed + sr.at) >>> 0, sr.episodes[sr.at]);
            }
            return false;
        }
        const match = this.match;
        if (this.phase !== 'playing' || !match)
            return false;
        const botStart = this.bots.length ? performance.now() : 0;
        for (const bot of this.bots)
            for (const cmd of botTurn(match, bot))
                match.push(bot.matchIndex, cmd);
        const physicsStart = performance.now();
        match.step();
        // R13 (#33): a media dos episodios ja jogados nao segura um episodio que sozinho vai a 180 s
        // (RACE Sexta sem ninguem na meta, bot antigo e novo: 3-4 de 40). Do ep. 2 em diante, o teto da serie
        // fecha o episodio como o Encerrar da TV. O ep. 1 nunca e cortado (a serie nunca fica sem episodio).
        if (sr && sr.at > 0 && sr.playedTicks + sr.at * SERIES_BREAK_SECONDS * PHYSICS.tickHz + match.tick >= SERIES_MAX_SECONDS * PHYSICS.tickHz)
            match.endNow();
        parts.physicsMs += performance.now() - physicsStart;
        this.dropAfk(match);
        if (this.bots.length)
            parts.botMs += physicsStart - botStart;
        const over = match.winner !== null || match.seats.every((s) => s.finished || s.eliminated);
        if (over || match.tick % SNAPSHOT_EVERY_TICKS === 0)
            this.sendSnapshots(match);
        if (over)
            this.finish(match);
        return true;
    }
    /**
     * Auditoria 2 G1: parado, a peca cai reto no meio e a torre sobe sozinha. Contra 1 bot no ritmo de
     * gente (INTERN ep. 1, seeds 1-6) a pessoa parada vencia 1 de 6 na SURVIVAL e 2 de 6 na RACE. Pessoa que
     * deixa AFK_PIECES pecas seguidas cair sem nenhum toque sai da partida. R36 (auditoria A1): vale tambem
     * com uma vaga so; antes a pessoa parada sozinha vencia a RACE no tempo-limite.
     */
    dropAfk(match) {
        for (const [i, at] of this.lastInput) {
            if (match.seats[i].piecesSpawned - at > AFK_PIECES) {
                match.forfeit(i);
                this.lastInput.delete(i);
            }
        }
    }
    sendSnapshots(match) {
        const shapes = match.shapes();
        const snap = match.snapshot();
        if (this.arenas.size) {
            const shapesData = shapes.length ? JSON.stringify({ t: 'shapes', shapes }) : null;
            const data = JSON.stringify({ t: 'snapshot', snap });
            for (const a of this.arenas) {
                if (shapesData)
                    a.sendRaw(shapesData);
                a.sendRaw(data);
            }
        }
        for (const [peer, seat] of this.bySeatPeer) {
            const s = seat.matchIndex === null ? undefined : snap.seats[seat.matchIndex];
            if (!s)
                continue;
            const { bodies: _bodies, ...own } = s;
            peer.send({ t: 'self', tick: snap.tick, winner: snap.winner, seat: { ...own, targets: match.targetsOf(seat.matchIndex) } });
        }
    }
    finish(match) {
        const snap = match.snapshot();
        const rows = [];
        for (const seat of this.seats) {
            if (!seat || seat.matchIndex === null)
                continue;
            const s = snap.seats[seat.matchIndex];
            rows.push({
                matchIndex: seat.matchIndex, name: seat.name, character: seat.character, bot: seat.bot,
                height: s.height, lostBlocks: s.lostBlocks, finished: s.finished, eliminated: s.eliminated,
                magicCast: match.seats[seat.matchIndex].casts, magicTaken: match.seats[seat.matchIndex].hitsTaken,
            });
        }
        const sr = this.series;
        if (sr) {
            for (const r of rows) {
                const t = sr.totals.get(r.matchIndex);
                if (!t)
                    continue;
                if (r.matchIndex === snap.winner)
                    t.wins++;
                t.height += r.height;
                t.lostBlocks += r.lostBlocks;
            }
            sr.playedTicks += match.tick;
            const brk = SERIES_BREAK_SECONDS * PHYSICS.tickHz;
            const elapsed = sr.playedTicks + sr.at * brk;
            const projected = elapsed + brk + sr.playedTicks / (sr.at + 1);
            // Sem o proximo episodio cabendo no teto, este vira o ultimo (index/of/done do estado seguem a lista).
            if (projected > SERIES_MAX_SECONDS * PHYSICS.tickHz)
                sr.episodes.length = sr.at + 1;
            sr.breakTicks = sr.at < sr.episodes.length - 1 ? brk : 0;
        }
        this.phase = 'results';
        this.broadcastState();
        this.finalResults = JSON.stringify({ t: 'results', winner: snap.winner, rows });
        for (const p of this.everyone())
            p.sendRaw(this.finalResults);
        match.free();
        this.match = null;
        this.bots = [];
    }
    toLobby() {
        // Sair no meio da serie tambem cai aqui ('again' no intervalo): a serie acaba, nada fica contando.
        this.series = null;
        this.finalResults = null;
        for (const [i, s] of this.seats.entries()) {
            if (!s)
                continue;
            if (s.bot)
                this.seats[i] = null;
            else {
                s.ready = false;
                s.matchIndex = null;
            }
        }
        this.phase = 'lobby';
        this.broadcastState();
    }
    /** Tokens das vagas humanas (o servidor apaga do indice quando a sala some). */
    tokens() {
        return this.seats.flatMap((s) => (s?.token ? [s.token] : []));
    }
    /** Partida em curso com alguem conectado (ou que saiu ha menos de LIVE_GRACE_MS): jogando, ou no intervalo de uma serie com episodio pela frente (#77: deploy espera isto zerar). */
    get live() {
        // Sem ninguem conectado ha LIVE_GRACE_MS ninguem assiste: nao segura deploy nem dreno (a sala some pelo sweep).
        // A folga cobre a queda curta do Wi-Fi da sala: celulares e TV voltam pelo resume com backoff de ate 5 s.
        const watched = this.connected > 0 || Date.now() - this.lastSeen < LIVE_GRACE_MS;
        return watched && (this.phase === 'playing' || (this.phase === 'results' && (this.series?.breakTicks ?? 0) > 0));
    }
    /** 4000 = sala expirou; 1012 = servidor reiniciando (deploy), o cliente reconecta e entra de novo. */
    dispose(code = 4000, reason = 'room expired') {
        this.match?.free();
        this.match = null;
        for (const p of this.everyone())
            p.close(code, reason);
    }
}
