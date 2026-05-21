/**
 * Tum API Gateway yanitlarinin tek tip zarfi.
 * Basarili istekler TransformInterceptor, hatali istekler
 * AllExceptionsFilter tarafindan bu formata donusturulur.
 */
export interface ApiResponse<T = unknown> {
  success: boolean;
  statusCode: number;
  data?: T;
  message?: string | string[];
  error?: string;
  path?: string;
  timestamp: string;
}
