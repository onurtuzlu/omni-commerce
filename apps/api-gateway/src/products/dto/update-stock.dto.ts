import { IsInt, Min } from 'class-validator';

export class UpdateStockDto {
  @IsInt({ message: 'Stok tam sayi olmalidir' })
  @Min(0)
  stock: number;
}
