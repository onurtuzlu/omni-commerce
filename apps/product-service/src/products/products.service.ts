import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  CheckStockRequest,
  CheckStockResponse,
  StockMutationRequest,
  StockMutationResponse,
} from '@app/common';
import { RedisService } from '../redis/redis.service';
import { CreateProductDto } from './dto/create-product.dto';
import { Product } from './entities/product.entity';

/**
 * Urun is mantigi: CRUD + Redis cache + Saga stok operasyonlari.
 */
@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);
  private static readonly LIST_CACHE_KEY = 'products:all';

  constructor(
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    private readonly redis: RedisService,
  ) {}

  /** Yeni urun ekler ve liste cache'ini gecersiz kilar. */
  async create(dto: CreateProductDto): Promise<Product> {
    const product = await this.products.save(this.products.create(dto));
    await this.invalidateListCache();
    this.logger.log(`Urun olusturuldu: #${product.id} ${product.name}`);
    return product;
  }

  /** Tum urunler - once Redis cache, miss durumunda DB (Dokuman 2/4). */
  async findAll(): Promise<Product[]> {
    const cached = await this.redis.get<Product[]>(
      ProductsService.LIST_CACHE_KEY,
    );
    if (cached) {
      this.logger.log('Urun listesi: cache HIT');
      return cached;
    }
    const list = await this.products.find({ order: { id: 'ASC' } });
    await this.redis.set(ProductsService.LIST_CACHE_KEY, list);
    this.logger.log(`Urun listesi: cache MISS - DB'den ${list.length} kayit`);
    return list;
  }

  /** Tek urun - yoksa 404. */
  async findOne(id: number): Promise<Product> {
    const product = await this.products.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException(`Urun bulunamadi: #${id}`);
    }
    return product;
  }

  /** Stok degerini mutlak olarak gunceller. */
  async updateStock(id: number, stock: number): Promise<Product> {
    const product = await this.findOne(id);
    product.stock = stock;
    const saved = await this.products.save(product);
    await this.invalidateListCache();
    this.logger.log(`Stok guncellendi: #${id} -> ${stock}`);
    return saved;
  }

  /** Saga 1. adim: stok kontrolu (yan etkisiz). */
  async checkStock(req: CheckStockRequest): Promise<CheckStockResponse> {
    const product = await this.findOne(req.productId);
    return {
      productId: product.id,
      name: product.name,
      available: product.stock >= req.quantity,
      currentStock: product.stock,
      price: Number(product.price),
    };
  }

  /**
   * Saga 3. adim: stok dusumu.
   * Atomik UPDATE - yarista kalan stok yetersizse 0 satir etkilenir
   * ve ConflictException firlatilir (Saga telafiyi tetikler).
   */
  async decrementStock(
    req: StockMutationRequest,
  ): Promise<StockMutationResponse> {
    const quantity = Number(req.quantity);
    const result = await this.products
      .createQueryBuilder()
      .update(Product)
      .set({ stock: () => `stock - ${quantity}` })
      .where('id = :id AND stock >= :quantity', {
        id: req.productId,
        quantity,
      })
      .execute();

    if (!result.affected) {
      const product = await this.products.findOne({
        where: { id: req.productId },
      });
      if (!product) {
        throw new NotFoundException(`Urun bulunamadi: #${req.productId}`);
      }
      throw new ConflictException(
        `Yetersiz stok: ${product.name} (mevcut ${product.stock}, istenen ${quantity})`,
      );
    }

    await this.invalidateListCache();
    const updated = await this.findOne(req.productId);
    this.logger.log(
      `Stok dusuldu: #${req.productId} -${quantity} -> ${updated.stock}`,
    );
    return { productId: updated.id, stock: updated.stock };
  }

  /**
   * Telafi edici islem (Compensating Transaction):
   * dusulmus stogu geri yukler.
   */
  async releaseStock(
    req: StockMutationRequest,
  ): Promise<StockMutationResponse> {
    const quantity = Number(req.quantity);
    await this.products
      .createQueryBuilder()
      .update(Product)
      .set({ stock: () => `stock + ${quantity}` })
      .where('id = :id', { id: req.productId })
      .execute();

    await this.invalidateListCache();
    const updated = await this.findOne(req.productId);
    this.logger.warn(
      `TELAFI - stok geri yuklendi: #${req.productId} +${quantity} -> ${updated.stock}`,
    );
    return { productId: updated.id, stock: updated.stock };
  }

  private async invalidateListCache(): Promise<void> {
    await this.redis.del(ProductsService.LIST_CACHE_KEY);
  }
}
