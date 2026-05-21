/**
 * OpenTelemetry dagitik izleme baslatici (Dokuman 15).
 *
 * Agir OTel paketleri webpack bundle'ina girmesin diye dinamik `require`
 * ile yuklenir (runtime'da node_modules'tan cozulur). Izleme yalnizca
 * OTEL_ENABLED=true oldugunda aktiftir; bu sayede yerel gelistirmede
 * collector zorunlu degildir.
 *
 * main.ts'in EN BASINDA, diger importlardan once cagrilmalidir.
 */

let sdkRef: { shutdown: () => Promise<void> } | null = null;

export function initTracing(serviceName: string): void {
  if (process.env.OTEL_ENABLED !== 'true') {
    return;
  }

  try {
    // webpack'in bundle etmemesi icin dinamik require
    const req = eval('require') as NodeRequire;
    const { NodeSDK } = req('@opentelemetry/sdk-node');
    const { getNodeAutoInstrumentations } = req(
      '@opentelemetry/auto-instrumentations-node',
    );
    const { OTLPTraceExporter } = req(
      '@opentelemetry/exporter-trace-otlp-http',
    );
    const { Resource } = req('@opentelemetry/resources');

    const endpoint =
      process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? 'http://localhost:4318';

    const sdk = new NodeSDK({
      resource: new Resource({ 'service.name': serviceName }),
      traceExporter: new OTLPTraceExporter({ url: `${endpoint}/v1/traces` }),
      instrumentations: [getNodeAutoInstrumentations()],
    });

    sdk.start();
    sdkRef = sdk;
    // eslint-disable-next-line no-console
    console.log(`[otel] tracing aktif: ${serviceName} -> ${endpoint}`);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn(
      `[otel] tracing baslatilamadi: ${(err as Error).message}`,
    );
  }
}

export async function shutdownTracing(): Promise<void> {
  try {
    await sdkRef?.shutdown();
  } catch {
    /* kapanis hatasi yoksayilir */
  }
}
