import { Engine } from './engine';
import type { Request } from './protocol';

const engine = new Engine();

self.onmessage = (event: MessageEvent<{ id: number; request: Request }>) => {
  const { id, request } = event.data;
  try {
    self.postMessage({ id, ok: engine.handle(request) });
  } catch (error) {
    self.postMessage({ id, error: (error as Error).message });
  }
};
