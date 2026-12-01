// A null parent identifies the first launch. Replaying a failed attempt uses its UUID.
type RetryParent = string | null;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const memory = new Map<string, RetryParent[]>();
const volatile = new Set<string>();

export class RegimexSubmissions {
  private key: string;

  constructor(ownerId: number, simulationId: number, runId: number) {
    this.key = `trade.regimex.unconfirmed.v1.${ownerId}.${simulationId}.${runId}`;
  }

  private entries(): RetryParent[] {
    const cached = memory.get(this.key);
    if (cached) return cached;
    let parents: RetryParent[] = [];
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(this.key) ?? "[]");
      if (Array.isArray(saved)) parents = saved.filter(id => id === null || (typeof id === "string" && uuid.test(id)));
    } catch { /* Tab storage can be disabled or contain an unreadable entry. */ }
    memory.set(this.key, parents);
    return parents;
  }

  find(selected: string | null): RetryParent | undefined {
    const parents = this.entries();
    return selected === null ? parents[0] : parents.find(parent => parent === selected);
  }

  private save(parents: RetryParent[]) {
    memory.set(this.key, parents);
    try {
      if (parents.length) window.sessionStorage.setItem(this.key, JSON.stringify(parents));
      else window.sessionStorage.removeItem(this.key);
      volatile.delete(this.key);
    } catch { volatile.add(this.key); }
  }

  remember(parent: RetryParent) {
    this.save([parent, ...this.entries().filter(id => id !== parent)]);
  }

  confirm(parent: RetryParent) {
    this.save(this.entries().filter(id => id !== parent));
  }

  get memoryOnly(): boolean { return volatile.has(this.key); }
}
