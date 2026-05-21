import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/** JWT payload'indan cozulen kullanici bilgisi (request.user). */
export interface AuthUser {
  userId: number;
  email: string;
}

/**
 * Controller'larda dogrulanmis kullaniciya erismek icin param decorator.
 * Ornek: `@CurrentUser() user: AuthUser` veya `@CurrentUser('userId') id: number`
 */
export const CurrentUser = createParamDecorator(
  (data: keyof AuthUser | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user: AuthUser | undefined = request.user;
    return data ? user?.[data] : user;
  },
);
