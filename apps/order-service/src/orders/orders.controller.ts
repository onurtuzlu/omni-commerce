import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { ORDER_PATTERNS } from '@app/common';
import { OrderSagaOrchestrator } from '../saga/order-saga.orchestrator';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrdersService } from './orders.service';

/**
 * Order Service TCP arayuzu.
 * order.create -> Saga orchestrator'i tetikler.
 */
@Controller()
export class OrdersController {
  constructor(
    private readonly orchestrator: OrderSagaOrchestrator,
    private readonly ordersService: OrdersService,
  ) {}

  /** Saga akisini baslatir (Stok -> Odeme -> Stok Dusumu). */
  @MessagePattern(ORDER_PATTERNS.CREATE)
  create(@Payload() dto: CreateOrderDto) {
    return this.orchestrator.execute(dto.userId, dto.items);
  }

  @MessagePattern(ORDER_PATTERNS.FIND_ALL)
  findAll(@Payload() payload: { userId: number }) {
    return this.ordersService.findAllByUser(payload.userId);
  }

  @MessagePattern(ORDER_PATTERNS.FIND_ONE)
  findOne(@Payload() payload: { id: number; userId: number }) {
    return this.ordersService.findOneForUser(payload.id, payload.userId);
  }
}
