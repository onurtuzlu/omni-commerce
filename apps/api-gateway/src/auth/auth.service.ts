import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { Repository } from 'typeorm';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { User } from './entities/user.entity';

export interface AuthResponse {
  accessToken: string;
  user: { id: number; email: string; fullName: string };
}

/**
 * Kimlik dogrulama servisi (Dokuman 5).
 * Sifreler bcrypt ile hashlenir, oturum JWT ile yonetilir.
 */
@Injectable()
export class AuthService {
  private static readonly SALT_ROUNDS = 10;

  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly jwt: JwtService,
  ) {}

  /** Yeni kullanici kaydi - e-posta benzersiz olmalidir. */
  async register(dto: RegisterDto): Promise<AuthResponse> {
    const existing = await this.users.findOne({
      where: { email: dto.email },
    });
    if (existing) {
      throw new ConflictException('Bu e-posta adresi zaten kayitli');
    }

    const passwordHash = await bcrypt.hash(
      dto.password,
      AuthService.SALT_ROUNDS,
    );
    const user = await this.users.save(
      this.users.create({
        email: dto.email,
        fullName: dto.fullName,
        password: passwordHash,
      }),
    );

    return this.buildAuthResponse(user);
  }

  /** E-posta + sifre dogrulamasi ve JWT uretimi. */
  async login(dto: LoginDto): Promise<AuthResponse> {
    const user = await this.users.findOne({ where: { email: dto.email } });
    if (!user) {
      throw new UnauthorizedException('E-posta veya sifre hatali');
    }

    const passwordValid = await bcrypt.compare(dto.password, user.password);
    if (!passwordValid) {
      throw new UnauthorizedException('E-posta veya sifre hatali');
    }

    return this.buildAuthResponse(user);
  }

  private buildAuthResponse(user: User): AuthResponse {
    const payload = { sub: user.id, email: user.email };
    return {
      accessToken: this.jwt.sign(payload),
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
      },
    };
  }
}
