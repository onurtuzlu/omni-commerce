import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { PRODUCT_PATTERNS, PRODUCT_SERVICE } from '@app/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateStockDto } from './dto/update-stock.dto';

/**
 * Product Service'e TCP uzerinden proxy yapan Gateway controller'i.
 * Tum uclar JWT ile korunur.
 */
@Controller('products')
@UseGuards(JwtAuthGuard)
export class ProductsController {
  constructor(
    @Inject(PRODUCT_SERVICE) private readonly productClient: ClientProxy,
  ) {}

  /** POST /products - yeni urun ekler. */
  @Post()
  create(@Body() dto: CreateProductDto) {
    return this.productClient.send(PRODUCT_PATTERNS.CREATE, dto);
  }

  /** GET /products - tum urunleri listeler (Redis cache'li). */
  @Get()
  findAll() {
    return this.productClient.send(PRODUCT_PATTERNS.FIND_ALL, {});
  }

  /** GET /products/:id - tek urun. */
  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.productClient.send(PRODUCT_PATTERNS.FIND_ONE, { id });
  }

  /** PATCH /products/:id/stock - stok gunceller. */
  @Patch(':id/stock')
  updateStock(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateStockDto,
  ) {
    return this.productClient.send(PRODUCT_PATTERNS.UPDATE_STOCK, {
      id,
      stock: dto.stock,
    });
  }
}
