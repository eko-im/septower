/** PRNG deterministico (mulberry32). Nunca usar Math.random na simulacao. */
export class Rng {
    s;
    constructor(seed) {
        this.s = seed >>> 0;
    }
    next() {
        this.s = (this.s + 0x6d2b79f5) >>> 0;
        let t = this.s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    int(maxExclusive) {
        return Math.floor(this.next() * maxExclusive);
    }
}
