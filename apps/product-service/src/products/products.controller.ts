import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  CheckStockRequest,
  PRODUCT_PATTERNS,
  StockMutationRequest,
} from '@app/common';
import { CreateProductDto } from './dto/create-product.dto';
import { ProductsService } from './products.service';

/**
 * Product Service TCP arayuzu (Dokuman 11/15 - senkron iletisim).
 * Tum uclar @MessagePattern ile istek/yanit modelinde calisir.
 */
@Controller()
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @MessagePattern(PRODUCT_PATTERNS.CREATE)
  create(@Payload() dto: CreateProductDto) {
    return this.productsService.create(dto);
  }

  @MessagePattern(PRODUCT_PATTERNS.FIND_ALL)
  findAll() {
    return this.productsService.findAll();
  }

  @MessagePattern(PRODUCT_PATTERNS.FIND_ONE)
  findOne(@Payload() payload: { id: number }) {
    return this.productsService.findOne(payload.id);
  }

  @MessagePattern(PRODUCT_PATTERNS.UPDATE_STOCK)
  updateStock(@Payload() payload: { id: number; stock: number }) {
    return this.productsService.updateStock(payload.id, payload.stock);
  }

  /** Saga 1. adim */
  @MessagePattern(PRODUCT_PATTERNS.CHECK_STOCK)
  checkStock(@Payload() payload: CheckStockRequest) {
    return this.productsService.checkStock(payload);
  }

  /** Saga 3. adim */
  @MessagePattern(PRODUCT_PATTERNS.DECREMENT_STOCK)
  decrementStock(@Payload() payload: StockMutationRequest) {
    return this.productsService.decrementStock(payload);
  }

  /** Saga telafi islemi */
  @MessagePattern(PRODUCT_PATTERNS.RELEASE_STOCK)
  releaseStock(@Payload() payload: StockMutationRequest) {
    return this.productsService.releaseStock(payload);
  }
}
