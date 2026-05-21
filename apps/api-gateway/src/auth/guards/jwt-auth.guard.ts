import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/** Korumali route'larda JWT dogrulamasini zorunlu kilan guard. */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}
