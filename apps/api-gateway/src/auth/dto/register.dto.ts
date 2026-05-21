import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
  @IsEmail({}, { message: 'Gecerli bir e-posta adresi giriniz' })
  email: string;

  @IsString()
  @MinLength(2, { message: 'Ad en az 2 karakter olmalidir' })
  @MaxLength(100)
  fullName: string;

  @IsString()
  @MinLength(6, { message: 'Sifre en az 6 karakter olmalidir' })
  @MaxLength(64)
  password: string;
}
