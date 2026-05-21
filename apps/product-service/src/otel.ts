/** OpenTelemetry onyukleme - main.ts'in en basinda import edilir. */
import { initTracing } from '@app/common/observability/tracing';

initTracing('product-service');
