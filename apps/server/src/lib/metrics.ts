import client from 'prom-client';

/** Prometheus metrics on a private registry (so tests can create many apps without name clashes). */
export function createMetrics() {
  const registry = new client.Registry();
  client.collectDefaultMetrics({ register: registry });

  const http = new client.Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request duration by method, route pattern and status',
    labelNames: ['method', 'route', 'status'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [registry],
  });

  const clientErrors = new client.Counter({
    name: 'client_errors_total',
    help: 'Unhandled errors reported by browsers',
    registers: [registry],
  });

  /** A gauge whose value is read on every scrape. */
  const gauge = (name: string, help: string, read: () => number | Promise<number>) =>
    new client.Gauge({
      name,
      help,
      registers: [registry],
      async collect() {
        try {
          this.set(await read());
        } catch {
          // a failing reader must not break the whole scrape
        }
      },
    });

  return { registry, http, clientErrors, gauge };
}

export type Metrics = ReturnType<typeof createMetrics>;
