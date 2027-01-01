// The contracts an optional application signs to join the platform (#389). They hold types only.

export type Id<Kind extends string> = string & { readonly __kind: Kind };

export type FailureCode = 'INVALID_INPUT' | 'NOT_FOUND' | 'CONFLICT' | 'FORBIDDEN' | 'MODULE_UNAVAILABLE';

export type Failure = { readonly ok: false; readonly error: { readonly code: FailureCode; readonly message: string; readonly field?: string } };
export type Result<T> = { readonly ok: true; readonly value: T } | Failure;

export interface ModuleManifest {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly kind: 'app';
  readonly requires: readonly string[];
  // The page that opens the application, relative to the site root.
  readonly entry: string;
  // A Lucide icon name registered in icons.js.
  readonly icon: string;
  readonly enabledByDefault: boolean;
}

// `unsupported` is data from a newer version of the module: it must be left alone, not repaired.
export type Decoded<T> =
  | { readonly kind: 'valid'; readonly value: T }
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'invalid'; readonly reason: string };

export interface Hlc {
  readonly wallTime: number;
  readonly counter: number;
  readonly nodeId: string;
}

// The platform has checked everything but `type` and the contents of `payload` before a module sees it.
export interface EventEnvelope {
  readonly id: string;
  readonly type: string;
  readonly hlc: Hlc;
  readonly at: string;
  readonly actor: { readonly type: string; readonly id: string | null };
  readonly scope: string;
  readonly board_id: null;
  readonly entity_id: string;
  readonly payload: Readonly<Record<string, unknown>>;
}

export interface Projection<State, DomainEvent extends EventEnvelope = EventEnvelope> {
  readonly scope: string;
  readonly snapshotKey: string;
  // kv key of the read model.
  readonly persistKey: string;
  // `local-only` events never leave the device: older clients read an unknown snapshot key as a board id (#389).
  readonly sync: 'local-only' | 'synced';
  initialState(): State;
  // Returns the event with unknown fields dropped and values normalised.
  decodeEvent(event: EventEnvelope): Decoded<DomainEvent>;
  decodeState(raw: unknown): Decoded<State>;
  // Pure; returns the same reference when the event changes nothing.
  reduce(state: State, event: DomainEvent): State;
}
