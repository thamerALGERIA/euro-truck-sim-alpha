type Listener<T> = (payload: T) => void;

export class EventBus<MapT extends Record<string, unknown>> {
  private listeners = new Map<keyof MapT, Set<Listener<unknown>>>();

  on<K extends keyof MapT>(event: K, listener: Listener<MapT[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as Listener<unknown>);
    return () => {
      set?.delete(listener as Listener<unknown>);
    };
  }

  emit<K extends keyof MapT>(event: K, payload: MapT[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      (fn as Listener<MapT[K]>)(payload);
    }
  }
}
