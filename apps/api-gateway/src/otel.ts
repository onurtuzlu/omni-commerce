/**
 * OpenTelemetry onyukleme (Dokuman 15).
 * main.ts'in EN BASINDA import edilir; boylece izleme SDK'si diger
 * moduller yuklenmeden once baslar. Yalnizca OTEL_ENABLED=true ise aktiftir.
 */
import { initTracing } from '@app/common/observability/tracing';

initTracing('api-gateway');
