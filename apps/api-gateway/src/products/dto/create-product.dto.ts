import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateProductDto {
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Fiyat gecerli bir sayi olmalidir' })
  @Min(0)
  price: number;

  @IsInt({ message: 'Stok tam sayi olmalidir' })
  @Min(0)
  stock: number;
}
